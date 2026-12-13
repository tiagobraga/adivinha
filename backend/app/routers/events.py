from __future__ import annotations

import secrets
from datetime import datetime, timedelta, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import delete, func, or_, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.database import get_db
from app.deps import get_current_user
from app.models import Draw, Event, EventAlert, EventOrganizer, NotificationOutbox, Participant, User
from app.schemas import (
    AdminDrawsResponse,
    AlertCreateIn,
    AlertOut,
    CycleNodeOut,
    EventCreateIn,
    EventOut,
    EventUpdateIn,
    OutboxEntryOut,
    ParticipantAdminOut,
    ParticipantCreateIn,
    ParticipantUpdateIn,
    PartyMarkIn,
    PartyStateOut,
    PinManageIn,
    SetParticipantOrganizerIn,
)
from app.security import generate_otp_6, generate_random_pin_4, hash_secret
from app.services.code_generator import (
    generate_unique_event_code,
    generate_unique_participant_code,
)
from app.services.draw_engine import (
    MIN_PARTICIPANTS,
    build_ordered_cycle,
    force_draw_all,
)
from app.services.notifications import (
    enqueue_draw_result_notifications,
    enqueue_notification,
    enqueue_participant_welcome_or_open,
    enqueue_pin_or_otp_notification,
    render_email_html,
)

router = APIRouter(prefix="/api/events", tags=["events"])


async def _get_organizer_user_ids(db: AsyncSession, event: Event) -> set[UUID]:
    co_ids = list(
        (
            await db.scalars(
                select(EventOrganizer.user_id).where(EventOrganizer.event_id == event.id)
            )
        ).all()
    )
    return {event.organizer_user_id, *co_ids}


async def _is_event_organizer(db: AsyncSession, event: Event, user_id: UUID) -> bool:
    if event.organizer_user_id == user_id:
        return True
    co_id = await db.scalar(
        select(EventOrganizer.user_id).where(
            EventOrganizer.event_id == event.id,
            EventOrganizer.user_id == user_id,
        )
    )
    return co_id is not None


async def _resolve_participant_users_map(
    db: AsyncSession,
    participants: list[Participant],
) -> dict[UUID, User | None]:
    user_ids = {p.user_id for p in participants if p.user_id is not None}
    emails = {p.email.strip().lower() for p in participants if p.email}
    conditions = []
    if user_ids:
        conditions.append(User.id.in_(user_ids))
    if emails:
        conditions.append(func.lower(User.email).in_(emails))

    users: list[User] = []
    if conditions:
        users = list(
            (await db.scalars(select(User).where(User.is_active.is_(True), or_(*conditions)))).all()
        )
    by_uid = {u.id: u for u in users}
    by_email = {u.email.lower(): u for u in users if u.email}

    resolved: dict[UUID, User | None] = {}
    for p in participants:
        u = by_uid.get(p.user_id) if p.user_id is not None else None
        if u is None and p.email:
            u = by_email.get(p.email.strip().lower())
        resolved[p.id] = u
    return resolved


async def _resolve_participant_user(db: AsyncSession, participant: Participant) -> User | None:
    if participant.user_id is not None:
        u = await db.scalar(
            select(User).where(User.id == participant.user_id, User.is_active.is_(True))
        )
        if u is not None:
            return u
    if participant.email:
        return await db.scalar(
            select(User).where(
                func.lower(User.email) == participant.email.strip().lower(),
                User.is_active.is_(True),
            )
        )
    return None


def _build_participant_admin_out(
    p: Participant,
    *,
    matched_user: User | None,
    organizer_user_ids: set[UUID],
    creator_user_id: UUID,
    has_drawn: bool,
    latest_outbox: NotificationOutbox | None = None,
) -> ParticipantAdminOut:
    has_hints = bool(
        (p.gift_hints and p.gift_hints.strip())
        or p.wishlist_items
        or p.clothing_size
        or p.shoe_size
        or (p.avoid_gifts and p.avoid_gifts.strip())
    )
    return ParticipantAdminOut(
        id=p.id,
        display_name=p.display_name,
        email=p.email,
        phone_e164=p.phone_e164,
        access_code=p.access_code,
        has_pin=p.pin_hash is not None,
        has_drawn=has_drawn,
        has_hints=has_hints,
        has_user_account=matched_user is not None,
        is_organizer=matched_user is not None and matched_user.id in organizer_user_ids,
        is_event_creator=matched_user is not None and matched_user.id == creator_user_id,
        code_sent_at=p.code_sent_at,
        last_notification_status=latest_outbox.status if latest_outbox else None,
        last_notification_error=latest_outbox.last_error if latest_outbox else None,
    )


async def _get_owned_event(db: AsyncSession, event_id: UUID, user: User) -> Event:
    event = await db.scalar(select(Event).where(Event.id == event_id))
    if event is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evento não encontrado.")
    if not await _is_event_organizer(db, event, user.id):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Apenas organizadores podem gerenciar este evento.")
    return event


async def _serialize_event(
    db: AsyncSession,
    event: Event,
    user: User,
    include_details: bool = False,
) -> EventOut:
    participants = list(
        (
            await db.scalars(
                select(Participant)
                .where(Participant.event_id == event.id)
                .order_by(Participant.created_at)
            )
        ).all()
    )
    draws = list((await db.scalars(select(Draw).where(Draw.event_id == event.id))).all())
    drawn_givers = {d.giver_participant_id for d in draws}
    my_participant = next((p for p in participants if p.user_id == user.id), None)
    organizer_user_ids = await _get_organizer_user_ids(db, event)
    is_org = user.id in organizer_user_ids

    participants_out: list[ParticipantAdminOut] | None = None
    alerts_out: list[AlertOut] | None = None

    if include_details and is_org:
        outbox_rows = list(
            (
                await db.scalars(
                    select(NotificationOutbox)
                    .where(NotificationOutbox.event_id == event.id)
                    .order_by(NotificationOutbox.created_at.desc())
                )
            ).all()
        )
        latest_by_p: dict[UUID, NotificationOutbox] = {}
        for ob in outbox_rows:
            if ob.participant_id and ob.participant_id not in latest_by_p:
                latest_by_p[ob.participant_id] = ob

        matched_users = await _resolve_participant_users_map(db, participants)
        participants_out = [
            _build_participant_admin_out(
                p,
                matched_user=matched_users.get(p.id),
                organizer_user_ids=organizer_user_ids,
                creator_user_id=event.organizer_user_id,
                has_drawn=p.id in drawn_givers,
                latest_outbox=latest_by_p.get(p.id),
            )
            for p in participants
        ]
        alerts = list(
            (
                await db.scalars(
                    select(EventAlert)
                    .where(EventAlert.event_id == event.id)
                    .order_by(EventAlert.scheduled_for)
                )
            ).all()
        )
        alerts_out = [
            AlertOut(
                id=a.id,
                title=a.title,
                message=a.message,
                scheduled_for=a.scheduled_for,
                channels=list(a.channels or []),
                status=a.status,
                dispatched_at=a.dispatched_at,
            )
            for a in alerts
        ]

    return EventOut(
        id=event.id,
        code=event.code,
        organizer_user_id=event.organizer_user_id,
        title=event.title,
        location=event.location,
        description=event.description,
        category=event.category,
        price_min_cents=event.price_min_cents,
        price_max_cents=event.price_max_cents,
        currency=event.currency,
        timezone=event.timezone,
        event_at=event.event_at,
        public_reveal_at=event.public_reveal_at,
        registration_mode=event.registration_mode,
        registration_closes_at=event.registration_closes_at,
        status=event.status,
        locked_at=event.locked_at,
        forced_draw_at=event.forced_draw_at,
        is_archived=event.is_archived,
        participant_count=len(participants),
        drawn_count=len(draws),
        is_organizer=is_org,
        is_event_creator=(event.organizer_user_id == user.id),
        my_participant_id=my_participant.id if my_participant else None,
        participants=participants_out,
        alerts=alerts_out,
    )


@router.get("", response_model=list[EventOut])
async def list_my_events(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[EventOut]:
    co_org_event_ids = list(
        (
            await db.scalars(
                select(EventOrganizer.event_id).where(EventOrganizer.user_id == user.id)
            )
        ).all()
    )
    org_cond = (
        or_(Event.organizer_user_id == user.id, Event.id.in_(co_org_event_ids))
        if co_org_event_ids
        else (Event.organizer_user_id == user.id)
    )
    org_events = list(
        (
            await db.scalars(
                select(Event)
                .where(org_cond)
                .order_by(Event.event_at.desc())
            )
        ).all()
    )
    part_event_ids = list(
        (
            await db.scalars(
                select(Participant.event_id).where(Participant.user_id == user.id)
            )
        ).all()
    )
    seen = {e.id for e in org_events}
    extra_events = []
    if part_event_ids:
        extra_events = list(
            (
                await db.scalars(
                    select(Event)
                    .where(Event.id.in_(part_event_ids))
                    .order_by(Event.event_at.desc())
                )
            ).all()
        )
    all_events = org_events + [e for e in extra_events if e.id not in seen]
    all_events.sort(key=lambda ev: ev.event_at, reverse=True)
    return [await _serialize_event(db, ev, user, include_details=False) for ev in all_events]


@router.post("", response_model=EventOut, status_code=status.HTTP_201_CREATED)
async def create_event(
    payload: EventCreateIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> EventOut:
    code = await generate_unique_event_code(db)
    public_reveal_at = payload.event_at + timedelta(days=7)
    initial_status = "OPEN_REGISTRATION" if payload.registration_mode == "OPEN_REGISTRATION" else "DRAFT"

    event = Event(
        code=code,
        organizer_user_id=user.id,
        title=payload.title,
        location=payload.location,
        description=payload.description,
        category=payload.category,
        price_min_cents=payload.price_min_cents,
        price_max_cents=payload.price_max_cents,
        timezone=payload.timezone,
        event_at=payload.event_at,
        public_reveal_at=public_reveal_at,
        registration_mode=payload.registration_mode,
        registration_closes_at=payload.registration_closes_at,
        status=initial_status,
    )
    db.add(event)
    await db.flush()

    reserved_codes: set[str] = set()
    if payload.include_organizer_as_participant:
        org_code = await generate_unique_participant_code(db, event.id, reserved_codes)
        db.add(
            Participant(
                event_id=event.id,
                user_id=user.id,
                display_name=user.name,
                email=user.email,
                phone_e164=user.phone_e164,
                access_code=org_code,
                gift_hints=payload.organizer_gift_hints.strip(),
            )
        )

    for p_in in payload.participants:
        # Skip duplicate if organizer already added themselves with same email
        if (
            payload.include_organizer_as_participant
            and p_in.email
            and p_in.email.lower() == user.email.lower()
        ):
            continue
        p_code = await generate_unique_participant_code(db, event.id, reserved_codes)
        matched_user = None
        if p_in.email:
            matched_user = await db.scalar(
                select(User).where(
                    User.email == p_in.email.lower(),
                    User.email_verified_at.is_not(None),
                    User.is_active.is_(True),
                )
            )
        db.add(
            Participant(
                event_id=event.id,
                user_id=matched_user.id if matched_user else None,
                display_name=p_in.display_name,
                email=p_in.email,
                phone_e164=p_in.phone,
                access_code=p_code,
                gift_hints=p_in.gift_hints.strip(),
            )
        )

    for a_in in payload.alerts:
        db.add(
            EventAlert(
                event_id=event.id,
                title=a_in.title.strip(),
                message=a_in.message.strip(),
                scheduled_for=a_in.scheduled_for,
                channels=list(a_in.channels),
                status="PENDING",
            )
        )

    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Participante duplicado (e-mail ou telefone repetido na lista).",
        ) from exc

    await db.refresh(event)
    return await _serialize_event(db, event, user, include_details=True)


@router.get("/{event_id}", response_model=EventOut)
async def get_event_detail(
    event_id: UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> EventOut:
    event = await db.scalar(select(Event).where(Event.id == event_id))
    if event is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evento não encontrado.")
    is_org = await _is_event_organizer(db, event, user.id)
    is_participant = await db.scalar(
        select(Participant.id).where(Participant.event_id == event.id, Participant.user_id == user.id)
    )
    if not is_org and is_participant is None:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Sem permissão para este evento.")
    return await _serialize_event(db, event, user, include_details=is_org)


@router.patch("/{event_id}", response_model=EventOut)
async def update_event(
    event_id: UUID,
    payload: EventUpdateIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> EventOut:
    event = await _get_owned_event(db, event_id, user)
    if event.status == "PUBLIC_REVEALED":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Evento já revelado publicamente.")

    if payload.title is not None:
        event.title = payload.title.strip()
    if payload.location is not None:
        event.location = payload.location.strip()
    if payload.description is not None:
        event.description = payload.description.strip()
    if payload.category is not None:
        event.category = payload.category
    if payload.price_min_cents is not None:
        event.price_min_cents = payload.price_min_cents
    if payload.price_max_cents is not None:
        event.price_max_cents = payload.price_max_cents
    if event.price_min_cents is not None and event.price_max_cents is not None:
        if event.price_min_cents > event.price_max_cents:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Faixa de valor inválida.")

    if payload.event_at is not None:
        event.event_at = payload.event_at
        event.public_reveal_at = payload.event_at + timedelta(days=7)
    if payload.registration_closes_at is not None:
        event.registration_closes_at = payload.registration_closes_at

    if event.registration_mode == "OPEN_REGISTRATION":
        if not event.registration_closes_at or event.registration_closes_at >= event.event_at:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="O prazo de cadastro deve ser anterior à data e hora do evento.",
            )
        if (
            event.status == "REGISTRATION_CLOSED_INSUFFICIENT"
            and event.registration_closes_at > datetime.now(timezone.utc)
        ):
            event.status = "OPEN_REGISTRATION"

    await db.commit()
    await db.refresh(event)
    return await _serialize_event(db, event, user, include_details=True)


@router.post("/{event_id}/archive", response_model=EventOut)
async def toggle_archive_event(
    event_id: UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> EventOut:
    event = await _get_owned_event(db, event_id, user)
    event.is_archived = not event.is_archived
    await db.commit()
    await db.refresh(event)
    return await _serialize_event(db, event, user, include_details=True)


@router.delete("/{event_id}")
async def delete_event(
    event_id: UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    """Permanently delete an event and cascade child records; restricted to its creator."""
    event = await db.scalar(select(Event).where(Event.id == event_id))
    if event is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Evento não encontrado.",
        )
    if event.organizer_user_id != user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Apenas o criador do evento pode excluí-lo.",
        )

    # Delegate cascade deletes directly to PostgreSQL to avoid AsyncSession lazy-load MissingGreenlet.
    await db.execute(delete(Event).where(Event.id == event.id))
    await db.commit()
    return {"detail": "Evento excluído permanentemente."}


@router.post("/{event_id}/participants", response_model=ParticipantAdminOut, status_code=status.HTTP_201_CREATED)
async def add_participant(
    event_id: UUID,
    payload: ParticipantCreateIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ParticipantAdminOut:
    event = await _get_owned_event(db, event_id, user)
    if event.status in ("DRAWING", "DRAWN_COMPLETE", "PUBLIC_REVEALED"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Não é possível adicionar participantes após o início dos sorteios.",
        )

    code = await generate_unique_participant_code(db, event.id)
    matched_user = None
    if payload.email:
        matched_user = await db.scalar(
            select(User).where(
                User.email == payload.email.lower(),
                User.email_verified_at.is_not(None),
                User.is_active.is_(True),
            )
        )
    participant = Participant(
        event_id=event.id,
        user_id=matched_user.id if matched_user else None,
        display_name=payload.display_name,
        email=payload.email,
        phone_e164=payload.phone,
        access_code=code,
        gift_hints=payload.gift_hints.strip(),
    )
    db.add(participant)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Já existe um participante com este e-mail ou WhatsApp neste evento.",
        ) from exc

    await db.refresh(participant)
    resolved_user = await _resolve_participant_user(db, participant)
    organizer_user_ids = await _get_organizer_user_ids(db, event)
    return _build_participant_admin_out(
        participant,
        matched_user=resolved_user,
        organizer_user_ids=organizer_user_ids,
        creator_user_id=event.organizer_user_id,
        has_drawn=False,
    )


@router.patch("/{event_id}/participants/{pid}", response_model=ParticipantAdminOut)
async def update_participant_contact(
    event_id: UUID,
    pid: UUID,
    payload: ParticipantUpdateIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ParticipantAdminOut:
    """Allows fixing typos in participant name/email/phone even after the draw starts."""
    event = await _get_owned_event(db, event_id, user)
    p = await db.scalar(select(Participant).where(Participant.id == pid, Participant.event_id == event.id))
    if p is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Participante não encontrado.")

    if payload.display_name is not None:
        p.display_name = payload.display_name
    if "email" in payload.model_fields_set:
        p.email = payload.email
    if "phone" in payload.model_fields_set:
        p.phone_e164 = payload.phone

    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Contato duplicado com outro participante deste evento.",
        ) from exc
    await db.refresh(p)
    has_drawn = await db.scalar(select(Draw.id).where(Draw.giver_participant_id == p.id)) is not None
    resolved_user = await _resolve_participant_user(db, p)
    organizer_user_ids = await _get_organizer_user_ids(db, event)
    return _build_participant_admin_out(
        p,
        matched_user=resolved_user,
        organizer_user_ids=organizer_user_ids,
        creator_user_id=event.organizer_user_id,
        has_drawn=has_drawn,
    )


@router.delete("/{event_id}/participants/{pid}")
async def remove_participant(
    event_id: UUID,
    pid: UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    event = await _get_owned_event(db, event_id, user)
    locked_event = await db.scalar(select(Event).where(Event.id == event.id).with_for_update())
    assert locked_event is not None
    event = locked_event

    drawn_count = await db.scalar(select(func.count(Draw.id)).where(Draw.event_id == event.id)) or 0
    if drawn_count > 0 or event.status in ("DRAWN_COMPLETE", "PUBLIC_REVEALED"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Não é possível excluir participantes após o início do sorteio.",
        )

    p = await db.scalar(select(Participant).where(Participant.id == pid, Participant.event_id == event.id))
    if p is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Participante não encontrado.")
    resolved_user = await _resolve_participant_user(db, p)
    if resolved_user is not None and resolved_user.id != event.organizer_user_id:
        await db.execute(
            delete(EventOrganizer).where(
                EventOrganizer.event_id == event.id,
                EventOrganizer.user_id == resolved_user.id,
            )
        )
    await db.delete(p)
    await db.flush()

    if event.status == "DRAWING":
        remaining = await db.scalar(select(func.count(Participant.id)).where(Participant.event_id == event.id)) or 0
        if remaining < MIN_PARTICIPANTS:
            event.locked_at = None
            if event.registration_mode == "OPEN_REGISTRATION":
                if event.registration_closes_at and datetime.now(timezone.utc) < event.registration_closes_at:
                    event.status = "OPEN_REGISTRATION"
                else:
                    event.status = "REGISTRATION_CLOSED_INSUFFICIENT"
            else:
                event.status = "DRAFT"

    await db.commit()
    return {"detail": "Participante excluído."}


@router.put("/{event_id}/participants/{pid}/organizer", response_model=ParticipantAdminOut)
async def set_participant_organizer(
    event_id: UUID,
    pid: UUID,
    payload: SetParticipantOrganizerIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ParticipantAdminOut:
    """Grant or revoke co-organizer role for a participant with a registered user account."""
    event = await _get_owned_event(db, event_id, user)
    if event.status == "PUBLIC_REVEALED":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Evento já revelado publicamente.")

    p = await db.scalar(select(Participant).where(Participant.id == pid, Participant.event_id == event.id))
    if p is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Participante não encontrado.")

    target_user = await _resolve_participant_user(db, p)

    if payload.is_organizer:
        if target_user is None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Este participante ainda não possui usuário cadastrado no Adivinha?. Só é possível atribuir o papel de organizador a quem tem conta cadastrada.",
            )
        if p.user_id is None:
            other_linked = await db.scalar(
                select(Participant.id).where(
                    Participant.event_id == event.id,
                    Participant.user_id == target_user.id,
                    Participant.id != p.id,
                )
            )
            if other_linked is None:
                p.user_id = target_user.id

        already_org = await _is_event_organizer(db, event, target_user.id)
        now = datetime.now(timezone.utc)
        if target_user.id != event.organizer_user_id:
            await db.execute(
                pg_insert(EventOrganizer)
                .values(
                    event_id=event.id,
                    user_id=target_user.id,
                    granted_by_user_id=user.id,
                    created_at=now,
                )
                .on_conflict_do_nothing(index_elements=["event_id", "user_id"])
            )
        if not already_org and target_user.email:
            manage_url = f"{get_settings().PUBLIC_BASE_URL.rstrip('/')}/organizar/{event.id}"
            body_text = (
                f"Olá {target_user.name}! {user.name} atribuiu a você o papel de "
                f"organizador(a) do amigo oculto \"{event.title}\" ({event.code}).\n\n"
                f"Agora você pode gerenciar participantes, alertas e configurações em:\n{manage_url}"
            )
            body_html = render_email_html(
                heading="Você agora é organizador(a) do evento!",
                event_title=event.title,
                paragraphs=[
                    f"Olá {target_user.name}, {user.name} atribuiu a você permissões de organizador(a) no evento \"{event.title}\" ({event.code}).",
                    "Agora você pode gerenciar participantes, códigos, alertas e acompanhar os sorteios pelo painel administrativo.",
                ],
                cta_url=manage_url,
                cta_label="Gerenciar evento",
            )
            await enqueue_notification(
                db,
                idempotency_key=f"org_grant:{event.id}:{target_user.id}:{int(now.timestamp() * 1_000_000)}",
                channel="email",
                recipient=target_user.email,
                subject=f"[Adivinha?] Você agora é organizador(a) — {event.title}",
                body_text=body_text,
                body_html=body_html,
                priority=2,
                event_id=event.id,
                participant_id=p.id,
            )
    else:
        if target_user is not None and target_user.id == event.organizer_user_id:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Não é possível remover o papel de organizador do criador original do evento.",
            )
        if target_user is not None:
            await db.execute(
                delete(EventOrganizer).where(
                    EventOrganizer.event_id == event.id,
                    EventOrganizer.user_id == target_user.id,
                )
            )

    await db.commit()
    await db.refresh(p)
    has_drawn = await db.scalar(select(Draw.id).where(Draw.giver_participant_id == p.id)) is not None
    organizer_user_ids = await _get_organizer_user_ids(db, event)
    return _build_participant_admin_out(
        p,
        matched_user=target_user,
        organizer_user_ids=organizer_user_ids,
        creator_user_id=event.organizer_user_id,
        has_drawn=has_drawn,
    )


@router.post("/{event_id}/participants/{pid}/pin")
async def manage_participant_pin(
    event_id: UUID,
    pid: UUID,
    payload: PinManageIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str | None]:
    event = await _get_owned_event(db, event_id, user)
    p = await db.scalar(select(Participant).where(Participant.id == pid, Participant.event_id == event.id))
    if p is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Participante não encontrado.")

    pin_value = payload.pin if payload.mode == "SET" else generate_random_pin_4()
    assert pin_value is not None
    p.pin_hash = hash_secret(pin_value)
    p.pin_failed_attempts = 0
    p.pin_locked_until = None

    if payload.notify_participant:
        await enqueue_pin_or_otp_notification(
            db,
            event,
            p,
            kind="set",
            secret_code=pin_value,
            suffix=str(int(datetime.now(timezone.utc).timestamp())),
        )
    await db.commit()
    return {
        "detail": "PIN atualizado com sucesso.",
        "generated_pin": pin_value if payload.mode == "GENERATE" else None,
    }


@router.post("/{event_id}/participants/{pid}/send-otp")
async def organizer_send_otp(
    event_id: UUID,
    pid: UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    event = await _get_owned_event(db, event_id, user)
    p = await db.scalar(select(Participant).where(Participant.id == pid, Participant.event_id == event.id))
    if p is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Participante não encontrado.")
    if not p.email and not p.phone_e164:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Este participante não possui e-mail nem WhatsApp cadastrado. Defina ou gere um PIN manualmente.",
        )
    otp = generate_otp_6()
    p.otp_hash = hash_secret(otp)
    p.otp_expires_at = now + timedelta(minutes=10)
    p.otp_attempts = 0
    p.otp_last_sent_at = now

    await enqueue_pin_or_otp_notification(
        db,
        event,
        p,
        kind="otp",
        secret_code=otp,
        suffix=str(int(now.timestamp())),
    )
    await db.commit()
    return {"detail": f"Código de recuperação enviado para {p.display_name}."}


@router.post("/{event_id}/participants/{pid}/resend")
async def organizer_resend_notification(
    event_id: UUID,
    pid: UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    """Resends access code or draw result WITHOUT revealing the match on screen."""
    event = await _get_owned_event(db, event_id, user)
    p = await db.scalar(select(Participant).where(Participant.id == pid, Participant.event_id == event.id))
    if p is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Participante não encontrado.")
    if not p.email and not p.phone_e164:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Este participante não possui e-mail nem WhatsApp cadastrado. Compartilhe o código de 4 dígitos diretamente com ele.",
        )
    draw = await db.scalar(select(Draw).where(Draw.giver_participant_id == p.id))
    if draw is not None:
        receiver = await db.scalar(select(Participant).where(Participant.id == draw.receiver_participant_id))
        if receiver is not None:
            await enqueue_draw_result_notifications(db, event, p, receiver, draw, suffix=now_tag)
    else:
        await enqueue_participant_welcome_or_open(db, event, p, reason="open", suffix=now_tag)
    await db.commit()
    return {"detail": f"Notificação reenfileirada para {p.display_name}."}


@router.post("/{event_id}/lock-and-open-draw", response_model=EventOut)
async def lock_and_open_draw(
    event_id: UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> EventOut:
    event = await _get_owned_event(db, event_id, user)
    if event.status in ("DRAWN_COMPLETE", "PUBLIC_REVEALED"):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Este evento já concluiu o sorteio.")
    if event.status == "DRAWING":
        return await _serialize_event(db, event, user, include_details=True)

    participants = list(
        (await db.scalars(select(Participant).where(Participant.event_id == event.id))).all()
    )
    if len(participants) < MIN_PARTICIPANTS:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"São necessários pelo menos {MIN_PARTICIPANTS} participantes para liberar o sorteio.",
        )

    now = datetime.now(timezone.utc)
    event.status = "DRAWING"
    event.locked_at = event.locked_at or now
    for p in participants:
        await enqueue_participant_welcome_or_open(db, event, p, reason="open")

    await db.commit()
    await db.refresh(event)
    return await _serialize_event(db, event, user, include_details=True)


@router.post("/{event_id}/force-draw-all", response_model=EventOut)
async def admin_force_draw_all(
    event_id: UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> EventOut:
    await _get_owned_event(db, event_id, user)
    event, all_draws, newly_created = await force_draw_all(db, event_id)

    participants = list(
        (await db.scalars(select(Participant).where(Participant.event_id == event.id))).all()
    )
    by_id = {p.id: p for p in participants}
    for d in all_draws:
        giver = by_id.get(d.giver_participant_id)
        receiver = by_id.get(d.receiver_participant_id)
        if giver and receiver:
            await enqueue_draw_result_notifications(db, event, giver, receiver, d)

    await db.commit()
    await db.refresh(event)
    return await _serialize_event(db, event, user, include_details=True)


@router.post("/{event_id}/remind-pending")
async def remind_pending_participants(
    event_id: UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, int]:
    event = await _get_owned_event(db, event_id, user)
    if event.status != "DRAWING":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="O evento não está em fase de sorteio.")

    participants = list(
        (await db.scalars(select(Participant).where(Participant.event_id == event.id))).all()
    )
    drawn_givers = set(
        (await db.scalars(select(Draw.giver_participant_id).where(Draw.event_id == event.id))).all()
    )
    pending = [p for p in participants if p.id not in drawn_givers]
    tag = f":remind:{int(datetime.now(timezone.utc).timestamp())}"
    for p in pending:
        await enqueue_participant_welcome_or_open(db, event, p, reason="open", suffix=tag)
    await db.commit()
    return {"reminded_count": len(pending)}


@router.get("/{event_id}/admin/draws", response_model=AdminDrawsResponse)
async def get_admin_draws(
    event_id: UUID,
    reveal: bool = Query(default=False),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> AdminDrawsResponse:
    event = await _get_owned_event(db, event_id, user)
    participants = list(
        (
            await db.scalars(
                select(Participant)
                .where(Participant.event_id == event.id)
                .order_by(Participant.created_at)
            )
        ).all()
    )
    draws = list((await db.scalars(select(Draw).where(Draw.event_id == event.id))).all())
    org_participates = any(p.user_id == user.id for p in participants)

    if not reveal:
        return AdminDrawsResponse(
            event_id=event.id,
            total_participants=len(participants),
            drawn_count=len(draws),
            is_complete=len(participants) >= MIN_PARTICIPANTS and len(draws) == len(participants),
            revealed=False,
            organizer_also_participates=org_participates,
            chains=[],
        )

    cycle_data = build_ordered_cycle(participants, draws)
    return AdminDrawsResponse(
        event_id=event.id,
        total_participants=len(participants),
        drawn_count=len(draws),
        is_complete=cycle_data["is_complete"],
        revealed=True,
        organizer_also_participates=org_participates,
        chains=[[CycleNodeOut(**node) for node in chain] for chain in cycle_data["chains"]],
    )


@router.get("/{event_id}/admin/draws/{pid}")
async def get_single_admin_draw(
    event_id: UUID,
    pid: UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str | None]:
    """Reveals just one participant's match so an organizer can help them without spoiling others."""
    event = await _get_owned_event(db, event_id, user)
    giver = await db.scalar(select(Participant).where(Participant.id == pid, Participant.event_id == event.id))
    if giver is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Participante não encontrado.")
    draw = await db.scalar(select(Draw).where(Draw.giver_participant_id == giver.id))
    if draw is None:
        return {"giver_name": giver.display_name, "receiver_name": None, "drawn_by_mode": None}
    receiver = await db.scalar(select(Participant).where(Participant.id == draw.receiver_participant_id))
    return {
        "giver_name": giver.display_name,
        "receiver_name": receiver.display_name if receiver else None,
        "drawn_by_mode": draw.drawn_by_mode,
    }


@router.get("/{event_id}/admin/notifications", response_model=list[OutboxEntryOut])
async def get_notification_log(
    event_id: UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[OutboxEntryOut]:
    event = await _get_owned_event(db, event_id, user)
    participants = {
        p.id: p.display_name
        for p in (await db.scalars(select(Participant).where(Participant.event_id == event.id))).all()
    }
    rows = list(
        (
            await db.scalars(
                select(NotificationOutbox)
                .where(NotificationOutbox.event_id == event.id)
                .order_by(NotificationOutbox.created_at.desc())
                .limit(200)
            )
        ).all()
    )
    return [
        OutboxEntryOut(
            id=r.id,
            participant_id=r.participant_id,
            participant_name=participants.get(r.participant_id) if r.participant_id else None,
            channel=r.channel,
            recipient=r.recipient,
            subject=r.subject,
            status=r.status,
            attempts=r.attempts,
            last_error=r.last_error,
            sent_at=r.sent_at,
            created_at=r.created_at,
        )
        for r in rows
    ]


@router.get("/{event_id}/alerts", response_model=list[AlertOut])
async def list_alerts(
    event_id: UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[AlertOut]:
    event = await _get_owned_event(db, event_id, user)
    rows = list(
        (
            await db.scalars(
                select(EventAlert)
                .where(EventAlert.event_id == event.id)
                .order_by(EventAlert.scheduled_for)
            )
        ).all()
    )
    return [
        AlertOut(
            id=a.id,
            title=a.title,
            message=a.message,
            scheduled_for=a.scheduled_for,
            channels=list(a.channels or []),
            status=a.status,
            dispatched_at=a.dispatched_at,
        )
        for a in rows
    ]


@router.post("/{event_id}/alerts", response_model=AlertOut, status_code=status.HTTP_201_CREATED)
async def create_alert(
    event_id: UUID,
    payload: AlertCreateIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> AlertOut:
    event = await _get_owned_event(db, event_id, user)
    alert = EventAlert(
        event_id=event.id,
        title=payload.title.strip(),
        message=payload.message.strip(),
        scheduled_for=payload.scheduled_for,
        channels=list(payload.channels),
        status="PENDING",
    )
    db.add(alert)
    await db.commit()
    await db.refresh(alert)
    return AlertOut(
        id=alert.id,
        title=alert.title,
        message=alert.message,
        scheduled_for=alert.scheduled_for,
        channels=list(alert.channels or []),
        status=alert.status,
        dispatched_at=alert.dispatched_at,
    )


@router.delete("/{event_id}/alerts/{alert_id}")
async def delete_alert(
    event_id: UUID,
    alert_id: UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    event = await _get_owned_event(db, event_id, user)
    alert = await db.scalar(select(EventAlert).where(EventAlert.id == alert_id, EventAlert.event_id == event.id))
    if alert is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Alerta não encontrado.")
    if alert.status == "DISPATCHED":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Este alerta já foi enviado.")
    await db.delete(alert)
    await db.commit()
    return {"detail": "Alerta removido."}


# ---------------- MODO DIA DA FESTA (SEM SPOILERS) ----------------
def _build_party_state(event: Event, participants: list[Participant]) -> PartyStateOut:
    state = event.party_state or {}
    starter_raw = state.get("starter_participant_id")
    visited_raw = state.get("visited_participant_ids") or []
    by_id = {str(p.id): p for p in participants}

    starter_uuid = UUID(starter_raw) if starter_raw and starter_raw in by_id else None
    visited_uuids = [UUID(pid) for pid in visited_raw if pid in by_id]
    return PartyStateOut(
        started=bool(state.get("started")) and starter_uuid is not None,
        starter_participant_id=starter_uuid,
        starter_name=by_id[str(starter_uuid)].display_name if starter_uuid else None,
        visited_participant_ids=visited_uuids,
        completed=len(visited_uuids) >= len(participants) and len(participants) > 0,
        total_participants=len(participants),
        participants=[{"id": str(p.id), "display_name": p.display_name} for p in participants],
    )


@router.get("/{event_id}/party", response_model=PartyStateOut)
async def get_party_state(
    event_id: UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PartyStateOut:
    event = await _get_owned_event(db, event_id, user)
    participants = list(
        (
            await db.scalars(
                select(Participant).where(Participant.event_id == event.id).order_by(Participant.display_name)
            )
        ).all()
    )
    return _build_party_state(event, participants)


@router.post("/{event_id}/party/start", response_model=PartyStateOut)
async def start_party_mode(
    event_id: UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PartyStateOut:
    event = await _get_owned_event(db, event_id, user)
    participants = list(
        (
            await db.scalars(
                select(Participant).where(Participant.event_id == event.id).order_by(Participant.display_name)
            )
        ).all()
    )
    if len(participants) < MIN_PARTICIPANTS:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"São necessários pelo menos {MIN_PARTICIPANTS} participantes.",
        )
    starter = secrets.choice(participants)
    event.party_state = {
        "started": True,
        "starter_participant_id": str(starter.id),
        "visited_participant_ids": [str(starter.id)],
    }
    await db.commit()
    await db.refresh(event)
    return _build_party_state(event, participants)


@router.post("/{event_id}/party/mark", response_model=PartyStateOut)
async def mark_party_participant(
    event_id: UUID,
    payload: PartyMarkIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PartyStateOut:
    event = await _get_owned_event(db, event_id, user)
    participants = list(
        (
            await db.scalars(
                select(Participant).where(Participant.event_id == event.id).order_by(Participant.display_name)
            )
        ).all()
    )
    valid_ids = {p.id for p in participants}
    if payload.participant_id not in valid_ids:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Participante inválido.")
    state = dict(event.party_state or {"started": True, "starter_participant_id": str(payload.participant_id), "visited_participant_ids": []})
    visited = list(state.get("visited_participant_ids") or [])
    pid_str = str(payload.participant_id)
    if pid_str not in visited:
        visited.append(pid_str)
    state["started"] = True
    state["visited_participant_ids"] = visited
    event.party_state = state
    await db.commit()
    await db.refresh(event)
    return _build_party_state(event, participants)


@router.post("/{event_id}/party/reset", response_model=PartyStateOut)
async def reset_party_mode(
    event_id: UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PartyStateOut:
    event = await _get_owned_event(db, event_id, user)
    event.party_state = None
    await db.commit()
    await db.refresh(event)
    participants = list(
        (
            await db.scalars(
                select(Participant).where(Participant.event_id == event.id).order_by(Participant.display_name)
            )
        ).all()
    )
    return _build_party_state(event, participants)
