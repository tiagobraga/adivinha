from datetime import datetime, timedelta, timezone

from sqlalchemy import select, update

from app.database import get_session_factory
from app.models import NotificationOutbox, Participant
from app.services.notifications import AdapterRegistry
from app.services.scheduler import run_scheduler_tick
from tests.test_lifecycle_and_privacy import _register_verified_user


class FakeAdapter:
    def __init__(self, outcome: str = "SENT"):
        self.outcome = outcome
        self.calls: list[tuple[str, str | None, str]] = []

    async def send(self, recipient: str, subject: str | None, body_text: str, body_html: str | None) -> str:
        self.calls.append((recipient, subject, body_text))
        return self.outcome


async def test_draw_notifications_include_match_name_and_respect_hourly_throttle(client, db_session):
    token = await _register_verified_user(client, db_session, "org-notif@curio.ia.br", name="Tiago")
    now = datetime.now(timezone.utc)

    ev_res = await client.post(
        "/api/events",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "title": "Amigo da Firma",
            "description": "Levar embrulhado",
            "category": "SERVICO",
            "price_min_cents": 4000,
            "price_max_cents": 8000,
            "event_at": (now + timedelta(days=10)).isoformat(),
            "registration_mode": "CLOSED_LIST",
            "include_organizer_as_participant": True,
            "participants": [
                {"display_name": "Bia", "email": "bia@external.com", "phone": "61998880001", "gift_hints": "Caneca térmica"},
                {"display_name": "Caio", "email": "caio@external.com", "phone": "61998880002", "gift_hints": "Livro de ficção"},
                {"display_name": "Duda", "email": "duda@external.com", "phone": "61998880003", "gift_hints": "Chocolate 70%"},
            ],
        },
    )
    assert ev_res.status_code == 201
    ev = ev_res.json()
    ev_id = ev["id"]
    ev_code = ev["code"]

    # Clear initial email verification outbox item so we inspect draw notifications cleanly
    await db_session.execute(update(NotificationOutbox).values(status="SENT", sent_at=now - timedelta(hours=2)))
    await db_session.commit()

    # Force draw all -> should enqueue email & WhatsApp containing drawn person's name + hints
    force_res = await client.post(
        f"/api/events/{ev_id}/force-draw-all",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert force_res.status_code == 200

    email_adapter = FakeAdapter("SENT")
    wa_adapter = FakeAdapter("SENT")
    sms_adapter = FakeAdapter("SKIPPED")
    adapters = AdapterRegistry(email=email_adapter, whatsapp=wa_adapter, sms=sms_adapter)

    await run_scheduler_tick(get_session_factory(), adapters=adapters, now_override=datetime.now(timezone.utc) + timedelta(seconds=2))

    assert len(email_adapter.calls) == 4
    assert len(wa_adapter.calls) == 3  # organizer had no phone, 3 participants had phones
    for _, _, body in email_adapter.calls + wa_adapter.calls:
        assert "Você tirou:" in body
        assert "America/Sao_Paulo" not in body

    # Create a scheduled alert and verify idempotent dispatch
    alert_res = await client.post(
        f"/api/events/{ev_id}/alerts",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "title": "Lembrete Final",
            "message": "Não esqueça o presente amanhã!",
            "scheduled_for": (now + timedelta(minutes=10)).isoformat(),
            "channels": ["email", "whatsapp"],
        },
    )
    assert alert_res.status_code == 201

    email_adapter.calls.clear()
    wa_adapter.calls.clear()
    await run_scheduler_tick(get_session_factory(), adapters=adapters, now_override=now + timedelta(minutes=15))
    assert len(email_adapter.calls) == 4
    assert len(wa_adapter.calls) == 3

    # Running again MUST NOT duplicate
    email_adapter.calls.clear()
    await run_scheduler_tick(get_session_factory(), adapters=adapters, now_override=now + timedelta(minutes=16))
    assert len(email_adapter.calls) == 0

    # Test debounced wishlist update notification (30 min debounce)
    bia = await db_session.scalar(select(Participant).where(Participant.display_name == "Bia"))
    await db_session.execute(
        update(Participant)
        .where(Participant.id == bia.id)
        .values(gift_hints="Atualizei: prefiro fone bluetooth", hints_updated_at=now + timedelta(minutes=20))
    )
    await db_session.commit()

    # At +25m (only 5m since edit), should NOT notify yet
    await run_scheduler_tick(get_session_factory(), adapters=adapters, now_override=now + timedelta(minutes=25))
    assert len(email_adapter.calls) == 0

    # At +51m (>=30m since edit), MUST notify giver
    await run_scheduler_tick(get_session_factory(), adapters=adapters, now_override=now + timedelta(minutes=51))
    assert len(email_adapter.calls) == 1
    assert "Atualizei: prefiro fone bluetooth" in email_adapter.calls[0][2]

    # Verify ICS calendar export
    ics = await client.get(f"/api/public/events/{ev_code}/calendar.ics")
    assert ics.status_code == 200
    assert "BEGIN:VCALENDAR" in ics.text
    assert "Amigo da Firma" in ics.text


async def test_external_smtp_hourly_cap_defers_overflow_but_allows_internal(db_session):
    from app.services.notifications import enqueue_notification

    now = datetime.now(timezone.utc)
    # Seed 35 already SENT external emails in last hour
    for i in range(35):
        db_session.add(
            NotificationOutbox(
                priority=2,
                idempotency_key=f"cap-seed-{i}",
                channel="email",
                recipient=f"user{i}@gmail.com",
                subject="Seed",
                body_text="Seed",
                status="SENT",
                attempts=1,
                next_attempt_at=now - timedelta(minutes=10),
                sent_at=now - timedelta(minutes=10),
                created_at=now - timedelta(minutes=10),
            )
        )
    await db_session.commit()

    await enqueue_notification(
        db_session,
        idempotency_key="cap-ext-overflow",
        channel="email",
        recipient="overflow@gmail.com",
        subject="Ext",
        body_text="Ext",
        priority=2,
    )
    await enqueue_notification(
        db_session,
        idempotency_key="cap-internal-ok",
        channel="email",
        recipient="tiago@curio.ia.br",
        subject="Int",
        body_text="Int",
        priority=2,
    )
    await db_session.commit()

    email_adapter = FakeAdapter("SENT")
    adapters = AdapterRegistry(
        email=email_adapter,
        whatsapp=FakeAdapter("SENT"),
        sms=FakeAdapter("SKIPPED"),
    )
    await run_scheduler_tick(get_session_factory(), adapters=adapters, now_override=datetime.now(timezone.utc) + timedelta(seconds=2))

    sent_recipients = [r for r, _, _ in email_adapter.calls]
    assert "tiago@curio.ia.br" in sent_recipients
    assert "overflow@gmail.com" not in sent_recipients

    ext_row = await db_session.scalar(
        select(NotificationOutbox).where(NotificationOutbox.idempotency_key == "cap-ext-overflow")
    )
    assert ext_row.status == "PENDING"
    assert ext_row.next_attempt_at > now

