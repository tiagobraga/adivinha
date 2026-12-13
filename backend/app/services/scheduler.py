from __future__ import annotations

import asyncio
import logging
import random
from datetime import datetime, timedelta, timezone

from sqlalchemy import and_, func, or_, select, text
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

from app.config import get_settings
from app.models import Draw, Event, EventAlert, EventOrganizer, NotificationOutbox, Participant, User
from app.services.draw_engine import MIN_PARTICIPANTS
from app.services.notifications import (
    AdapterRegistry,
    default_adapters,
    enqueue_event_alert_notifications,
    enqueue_notification,
    enqueue_participant_welcome_or_open,
    enqueue_wishlist_updated_notification,
    render_email_html,
)

logger = logging.getLogger(__name__)

ADVISORY_LOCK_KEY = 80962026
RETRY_DELAYS_MINUTES = [1, 5, 15, 60, 180]


async def _get_active_organizers(db: AsyncSession, event: Event) -> list[User]:
    co_ids = list(
        (await db.scalars(select(EventOrganizer.user_id).where(EventOrganizer.event_id == event.id))).all()
    )
    all_ids = {event.organizer_user_id, *co_ids}
    return list(
        (await db.scalars(select(User).where(User.id.in_(all_ids), User.is_active.is_(True)))).all()
    )


async def _process_registration_deadlines(db: AsyncSession, now: datetime) -> None:
    events = list(
        (
            await db.scalars(
                select(Event).where(
                    Event.status == "OPEN_REGISTRATION",
                    Event.registration_closes_at.is_not(None),
                    Event.registration_closes_at <= now,
                )
            )
        ).all()
    )
    for event in events:
        participants = list(
            (
                await db.scalars(
                    select(Participant)
                    .where(Participant.event_id == event.id)
                    .order_by(Participant.created_at)
                )
            ).all()
        )
        event.locked_at = event.locked_at or now
        if len(participants) >= MIN_PARTICIPANTS:
            event.status = "DRAWING"
            for p in participants:
                await enqueue_participant_welcome_or_open(db, event, p, reason="open")
        else:
            event.status = "REGISTRATION_CLOSED_INSUFFICIENT"
            organizers = await _get_active_organizers(db, event)
            for organizer in organizers:
                if not organizer.email:
                    continue
                msg = (
                    f"O prazo de inscrição para \"{event.title}\" ({event.code}) encerrou com "
                    f"apenas {len(participants)} participante(s). São necessários pelo menos {MIN_PARTICIPANTS}. "
                    f"Você pode adicionar pessoas manualmente ou estender o prazo antes da data do evento."
                )
                await enqueue_notification(
                    db,
                    idempotency_key=f"insufficient_reg:{event.id}:{organizer.id}:{int(event.registration_closes_at.timestamp())}",  # type: ignore[union-attr]
                    channel="email",
                    recipient=organizer.email,
                    subject=f"[Adivinha?] Faltam participantes — {event.title}",
                    body_text=msg,
                    body_html=render_email_html(
                        heading="Prazo encerrado com poucos participantes",
                        event_title=event.title,
                        paragraphs=[msg],
                        cta_url=f"{get_settings().PUBLIC_BASE_URL.rstrip('/')}/organizar/{event.id}",
                        cta_label="Gerenciar participantes",
                    ),
                    priority=2,
                    event_id=event.id,
                )


async def _process_public_reveals(db: AsyncSession, now: datetime) -> None:
    events = list(
        (
            await db.scalars(
                select(Event).where(
                    Event.status.in_(["DRAWING", "DRAWN_COMPLETE"]),
                    Event.public_reveal_at <= now,
                )
            )
        ).all()
    )
    for event in events:
        event.status = "PUBLIC_REVEALED"


async def _process_organizer_pending_24h(db: AsyncSession, now: datetime) -> None:
    horizon = now + timedelta(hours=24)
    events = list(
        (
            await db.scalars(
                select(Event).where(
                    Event.status == "DRAWING",
                    Event.event_at > now,
                    Event.event_at <= horizon,
                )
            )
        ).all()
    )
    for event in events:
        participants = list(
            (await db.scalars(select(Participant).where(Participant.event_id == event.id))).all()
        )
        drawn_givers = set(
            (await db.scalars(select(Draw.giver_participant_id).where(Draw.event_id == event.id))).all()
        )
        pending = [p.display_name for p in participants if p.id not in drawn_givers]
        if not pending:
            continue
        organizers = await _get_active_organizers(db, event)
        pending_list = ", ".join(pending)
        msg = (
            f"Faltam menos de 24h para \"{event.title}\" ({event.code}) e {len(pending)} "
            f"participante(s) ainda não realizaram seu sorteio: {pending_list}. "
            f"Você pode enviar um lembrete ou forçar o sorteio dos restantes pelo painel."
        )
        for organizer in organizers:
            if not organizer.email:
                continue
            await enqueue_notification(
                db,
                idempotency_key=f"org_pending_24h:{event.id}:{organizer.id}",
                channel="email",
                recipient=organizer.email,
                subject=f"[Adivinha?] Lembrete: sorteios pendentes em {event.title}",
                body_text=msg,
                body_html=render_email_html(
                    heading="Participantes ainda não sortearam",
                    event_title=event.title,
                    paragraphs=[msg],
                    cta_url=f"{get_settings().PUBLIC_BASE_URL.rstrip('/')}/organizar/{event.id}",
                    cta_label="Abrir painel do organizador",
                ),
                priority=2,
                event_id=event.id,
            )


async def _process_debounced_wishlist_updates(db: AsyncSession, now: datetime) -> None:
    debounce_cutoff = now - timedelta(minutes=30)
    rows = (
        await db.execute(
            select(Participant, Draw, Event)
            .join(Draw, Draw.receiver_participant_id == Participant.id)
            .join(Event, Event.id == Participant.event_id)
            .where(
                Participant.hints_updated_at.is_not(None),
                Participant.hints_updated_at <= debounce_cutoff,
                (
                    Participant.hints_notified_at.is_(None)
                    | (Participant.hints_updated_at > Participant.hints_notified_at)
                ),
                Event.status != "PUBLIC_REVEALED",
                Event.public_reveal_at > now,
            )
        )
    ).all()

    for receiver, draw, event in rows:
        giver = await db.scalar(select(Participant).where(Participant.id == draw.giver_participant_id))
        if giver is not None:
            bucket = str(int(receiver.hints_updated_at.timestamp()))
            await enqueue_wishlist_updated_notification(db, event, giver, receiver, bucket)
        receiver.hints_notified_at = now


async def _process_due_alerts(db: AsyncSession, now: datetime) -> None:
    alerts = list(
        (
            await db.scalars(
                select(EventAlert).where(
                    EventAlert.status == "PENDING",
                    EventAlert.scheduled_for <= now,
                )
            )
        ).all()
    )
    for alert in alerts:
        event = await db.scalar(select(Event).where(Event.id == alert.event_id))
        if event is None:
            alert.status = "CANCELLED"
            continue
        participants = list(
            (await db.scalars(select(Participant).where(Participant.event_id == event.id))).all()
        )
        await enqueue_event_alert_notifications(db, event, alert, participants)
        alert.status = "DISPATCHED"
        alert.dispatched_at = now


async def _process_outbox(db: AsyncSession, adapters: AdapterRegistry, now: datetime) -> None:
    settings = get_settings()
    items = list(
        (
            await db.scalars(
                select(NotificationOutbox)
                .where(
                    NotificationOutbox.status == "PENDING",
                    NotificationOutbox.next_attempt_at <= now,
                )
                .order_by(NotificationOutbox.priority.asc(), NotificationOutbox.created_at.asc())
                .limit(20)
            )
        ).all()
    )
    if not items:
        return

    one_hour_ago = now - timedelta(hours=1)
    ext_sent_count = (
        await db.scalar(
            select(func.count(NotificationOutbox.id)).where(
                and_(
                    NotificationOutbox.channel == "email",
                    NotificationOutbox.status == "SENT",
                    NotificationOutbox.sent_at >= one_hour_ago,
                    ~NotificationOutbox.recipient.ilike("%@curio.ia.br"),
                )
            )
        )
        or 0
    )

    whatsapp_sent_in_batch = False

    for item in items:
        if item.channel == "email" and not item.recipient.lower().endswith("@curio.ia.br"):
            if ext_sent_count >= settings.SMTP_EXTERNAL_HOURLY_LIMIT:
                item.next_attempt_at = now + timedelta(minutes=5)
                continue

        if item.channel == "whatsapp" and whatsapp_sent_in_batch and not settings.IS_TESTING:
            await asyncio.sleep(random.uniform(2.0, 4.0))

        adapter = (
            adapters.email
            if item.channel == "email"
            else adapters.whatsapp
            if item.channel == "whatsapp"
            else adapters.sms
        )

        item.attempts += 1
        try:
            outcome = await adapter.send(item.recipient, item.subject, item.body_text, item.body_html)
            if outcome == "SKIPPED":
                item.status = "SKIPPED"
                item.last_error = "Provedor desativado."
            else:
                item.status = "SENT"
                item.sent_at = datetime.now(timezone.utc)
                item.last_error = None
                if item.channel == "email" and not item.recipient.lower().endswith("@curio.ia.br"):
                    ext_sent_count += 1
                if item.channel == "whatsapp":
                    whatsapp_sent_in_batch = True
        except Exception as exc:
            err_msg = str(exc)[:500]
            item.last_error = err_msg
            if item.attempts >= 5:
                item.status = "FAILED"
            else:
                delay_min = RETRY_DELAYS_MINUTES[min(item.attempts - 1, len(RETRY_DELAYS_MINUTES) - 1)]
                item.next_attempt_at = now + timedelta(minutes=delay_min)
            logger.warning("Outbox %s (%s) falhou: %s", item.id, item.channel, err_msg)


async def run_scheduler_tick(
    session_factory: async_sessionmaker[AsyncSession],
    adapters: AdapterRegistry | None = None,
    *,
    now_override: datetime | None = None,
    lock_engine: AsyncEngine | None = None,
) -> bool:
    """
    Runs one atomic scheduler sweep under a PostgreSQL advisory lock.
    Returns True if lock acquired and tick executed, False if another worker holds the lock.
    """
    adapters = adapters or default_adapters()
    now = now_override or datetime.now(timezone.utc)

    async def _run() -> None:
        async with session_factory() as db:
            async with db.begin():
                await _process_registration_deadlines(db, now)
                await _process_public_reveals(db, now)
                await _process_organizer_pending_24h(db, now)
                await _process_debounced_wishlist_updates(db, now)
                await _process_due_alerts(db, now)
        async with session_factory() as db:
            async with db.begin():
                await _process_outbox(db, adapters, now)

    if lock_engine is None:
        await _run()
        return True

    async with lock_engine.connect() as conn:
        acquired = await conn.scalar(text("SELECT pg_try_advisory_lock(:k)"), {"k": ADVISORY_LOCK_KEY})
        if not acquired:
            return False
        try:
            await _run()
        finally:
            await conn.execute(text("SELECT pg_advisory_unlock(:k)"), {"k": ADVISORY_LOCK_KEY})
    return True


class SchedulerRunner:
    def __init__(
        self,
        session_factory: async_sessionmaker[AsyncSession],
        engine: AsyncEngine,
        interval_seconds: int = 30,
    ) -> None:
        self._session_factory = session_factory
        self._engine = engine
        self._interval = interval_seconds
        self._stop_event = asyncio.Event()
        self._task: asyncio.Task[None] | None = None

    def start(self) -> None:
        if self._task is None:
            self._task = asyncio.create_task(self._loop(), name="advinha-scheduler")

    async def stop(self) -> None:
        if self._task is not None:
            self._stop_event.set()
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
            self._task = None

    async def _loop(self) -> None:
        while not self._stop_event.is_set():
            try:
                await run_scheduler_tick(
                    self._session_factory,
                    lock_engine=self._engine,
                )
            except asyncio.CancelledError:
                raise
            except Exception:
                logger.exception("Erro no ciclo do scheduler Adivinha?")
            try:
                await asyncio.wait_for(self._stop_event.wait(), timeout=self._interval)
            except asyncio.TimeoutError:
                continue
