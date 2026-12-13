import asyncio
import secrets
import uuid
from datetime import datetime, timedelta, timezone

import pytest
from fastapi import HTTPException
from sqlalchemy import select, text
from sqlalchemy.exc import DBAPIError

from app.database import get_session_factory
from app.models import Draw, Event, Participant, User
from app.security import hash_secret
from app.services.draw_engine import (
    MIN_PARTICIPANTS,
    draw_for_participant,
    force_draw_all,
    pick_next_receiver,
    verify_single_cycle,
)


def test_single_cycle_500_randomized_trials():
    """500 randomized trials for N in [4, 5, 10, 25, 50] must ALWAYS yield 1 cycle of length N."""
    rng = secrets.SystemRandom()
    for n in (4, 5, 10, 25, 50):
        for _ in range(100):
            pids = [uuid.uuid4() for _ in range(n)]
            order = list(pids)
            rng.shuffle(order)
            edges: list[tuple[uuid.UUID, uuid.UUID]] = []
            for giver in order:
                recv = pick_next_receiver(pids, edges, giver)
                edges.append((giver, recv))
            verify_single_cycle(pids, edges)


def test_rejects_fewer_than_4_participants():
    for n in (2, 3):
        pids = [uuid.uuid4() for _ in range(n)]
        with pytest.raises(ValueError, match=str(MIN_PARTICIPANTS)):
            pick_next_receiver(pids, [], pids[0])


async def _create_event_with_participants(db_session, n: int) -> tuple[Event, list[Participant]]:
    now = datetime.now(timezone.utc)
    user = User(
        name="Organizador Teste",
        email=f"org-{uuid.uuid4().hex[:8]}@curio.ia.br",
        email_verified_at=now,
        password_hash=hash_secret("SenhaForte123"),
    )
    db_session.add(user)
    await db_session.flush()

    ev = Event(
        code=uuid.uuid4().hex[:4].upper(),
        organizer_user_id=user.id,
        title="Amigo Oculto Teste",
        description="Teste",
        category="FAMILIA",
        event_at=now + timedelta(days=5),
        public_reveal_at=now + timedelta(days=12),
        registration_mode="CLOSED_LIST",
        status="DRAWING",
        locked_at=now,
    )
    db_session.add(ev)
    await db_session.flush()

    parts = []
    for i in range(n):
        p = Participant(
            event_id=ev.id,
            display_name=f"Pessoa {i+1}",
            email=f"p{i+1}-{uuid.uuid4().hex[:6]}@example.com",
            access_code=f"P{i+1:03d}"[:4],
        )
        db_session.add(p)
        parts.append(p)
    await db_session.commit()
    return ev, parts


async def test_hybrid_partial_then_force_draw_preserves_prior_draws(db_session):
    ev, parts = await _create_event_with_participants(db_session, 10)

    # First 4 participants draw individually
    prior_map: dict[uuid.UUID, uuid.UUID] = {}
    for p in parts[:4]:
        d, created = await draw_for_participant(db_session, ev.id, p.id)
        assert created is True
        prior_map[d.giver_participant_id] = d.receiver_participant_id
    await db_session.commit()

    # Organizer forces remaining 6
    _, all_draws, newly_created = await force_draw_all(db_session, ev.id)
    await db_session.commit()

    assert len(newly_created) == 6
    assert len(all_draws) == 10
    for d in all_draws:
        if d.giver_participant_id in prior_map:
            assert d.receiver_participant_id == prior_map[d.giver_participant_id]
            assert d.drawn_by_mode == "SELF"
        else:
            assert d.drawn_by_mode == "FORCED_BY_ADMIN"

    verify_single_cycle([p.id for p in parts], [(d.giver_participant_id, d.receiver_participant_id) for d in all_draws])


async def test_concurrent_draws_for_all_participants(db_session):
    ev, parts = await _create_event_with_participants(db_session, 10)
    factory = get_session_factory()

    async def worker(pid: uuid.UUID):
        async with factory() as s:
            d, _ = await draw_for_participant(s, ev.id, pid)
            await s.commit()
            return d

    results = await asyncio.gather(*(worker(p.id) for p in parts))
    assert len(results) == 10
    verify_single_cycle([p.id for p in parts], [(d.giver_participant_id, d.receiver_participant_id) for d in results])


async def test_draws_table_immutable_trigger(db_session):
    ev, parts = await _create_event_with_participants(db_session, 4)
    await force_draw_all(db_session, ev.id)
    await db_session.commit()

    draw = await db_session.scalar(select(Draw).where(Draw.event_id == ev.id))
    assert draw is not None
    draw_id = draw.id

    with pytest.raises(DBAPIError, match="imutáveis"):
        await db_session.execute(
            text("UPDATE draws SET drawn_by_mode = 'HACKED' WHERE id = :id"),
            {"id": draw_id},
        )
    await db_session.rollback()

    with pytest.raises(DBAPIError, match="imutáveis"):
        await db_session.execute(
            text("DELETE FROM draws WHERE id = :id"),
            {"id": draw_id},
        )
    await db_session.rollback()


async def test_api_rejects_draw_with_3_participants(db_session):
    ev, parts = await _create_event_with_participants(db_session, 3)
    with pytest.raises(HTTPException) as exc_info:
        await force_draw_all(db_session, ev.id)
    assert exc_info.value.status_code == 409
