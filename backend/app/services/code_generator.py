from __future__ import annotations

import re
import secrets
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Event, Participant

ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"
CODE_LENGTH = 4


def normalize_code(raw: str) -> str:
    return re.sub(r"[^A-Z0-9]", "", raw.strip().upper())


def random_code_4() -> str:
    return "".join(secrets.choice(ALPHABET) for _ in range(CODE_LENGTH))


async def generate_unique_event_code(db: AsyncSession) -> str:
    for _ in range(50):
        candidate = random_code_4()
        exists = await db.scalar(select(Event.id).where(Event.code == candidate))
        if exists is None:
            return candidate
    raise RuntimeError("Não foi possível gerar um código de evento único.")


async def generate_unique_participant_code(
    db: AsyncSession,
    event_id: UUID,
    reserved_codes: set[str] | None = None,
) -> str:
    existing_rows = await db.scalars(
        select(Participant.access_code).where(Participant.event_id == event_id)
    )
    used = set(existing_rows.all())
    if reserved_codes:
        used |= reserved_codes

    for _ in range(100):
        candidate = random_code_4()
        if candidate not in used:
            if reserved_codes is not None:
                reserved_codes.add(candidate)
            return candidate
    raise RuntimeError("Não foi possível gerar um código de participante único.")
