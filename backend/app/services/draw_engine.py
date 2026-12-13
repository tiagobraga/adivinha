from __future__ import annotations

import secrets
from datetime import datetime, timezone
from typing import Any, Sequence
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Draw, Event, Participant

MIN_PARTICIPANTS = 4


def pick_next_receiver(
    participant_ids: Sequence[UUID],
    existing_edges: Sequence[tuple[UUID, UUID]],
    giver_id: UUID,
) -> UUID:
    """
    Incremental Hamiltonian cycle construction via path merging.

    Invariant: Before the final edge, existing_edges is a set of disjoint
    simple directed paths. Picking an undrawn receiver (in-degree == 0) that
    is NOT the head of giver_id's current path guarantees zero sub-cycles.
    On the final edge (remaining == 1), the sole remaining undrawn receiver is
    necessarily `head`, closing one single N-cycle uniformly at random (1/(N-1)!).
    """
    if len(participant_ids) < MIN_PARTICIPANTS:
        raise ValueError(f"O sorteio exige no mínimo {MIN_PARTICIPANTS} participantes.")

    participant_set = set(participant_ids)
    if giver_id not in participant_set:
        raise ValueError("Participante não pertence ao evento.")

    outgoing = {g: r for g, r in existing_edges}
    if giver_id in outgoing:
        raise ValueError("Participante já realizou o sorteio.")

    incoming = {r: g for g, r in existing_edges}
    undrawn_receivers = participant_set - set(incoming.keys())
    remaining = len(participant_ids) - len(existing_edges)

    # Walk backwards from giver_id to find the head of its chain
    head = giver_id
    visited = {head}
    while head in incoming:
        head = incoming[head]
        if head in visited:
            raise RuntimeError("Estado inválido: subciclo detectado antes do fechamento.")
        visited.add(head)

    if remaining == 1:
        if undrawn_receivers != {head}:
            raise RuntimeError("Invariante de ciclo único violada no fechamento.")
        return head

    candidates = sorted((undrawn_receivers - {head}), key=str)
    if not candidates:
        raise RuntimeError("Nenhum candidato válido disponível para fechar ciclo único.")
    return secrets.choice(candidates)


def verify_single_cycle(
    participant_ids: Sequence[UUID],
    edges: Sequence[tuple[UUID, UUID]],
) -> None:
    n = len(participant_ids)
    if n < MIN_PARTICIPANTS:
        raise ValueError(f"Mínimo de {MIN_PARTICIPANTS} participantes não atingido.")
    if len(edges) != n:
        raise ValueError(f"Esperadas {n} arestas, encontradas {len(edges)}.")

    participant_set = set(participant_ids)
    next_map: dict[UUID, UUID] = {}
    receivers: set[UUID] = set()
    for g, r in edges:
        if g == r:
            raise ValueError("Auto-sorteio detectado.")
        if g not in participant_set or r not in participant_set:
            raise ValueError("Aresta referencia participante fora do evento.")
        if g in next_map:
            raise ValueError("Participante sorteou mais de uma vez.")
        if r in receivers:
            raise ValueError("Participante foi sorteado mais de uma vez.")
        next_map[g] = r
        receivers.add(r)

    start = participant_ids[0]
    curr = start
    visited: set[UUID] = set()
    for _ in range(n):
        if curr in visited:
            raise ValueError("Subciclo menor detectado.")
        visited.add(curr)
        curr = next_map[curr]

    if curr != start or len(visited) != n:
        raise ValueError("O sorteio não fechou um único ciclo com todos os participantes.")


def build_ordered_cycle(
    participants: Sequence[Participant],
    draws: Sequence[Draw],
) -> dict[str, Any]:
    """
    Orders participants along directed draw chains/cycles so both complete
    single cycles and incomplete events render cleanly without loops.
    """
    by_id = {p.id: p for p in participants}
    outgoing = {d.giver_participant_id: d for d in draws}
    incoming = {d.receiver_participant_id: d.giver_participant_id for d in draws}

    visited: set[UUID] = set()
    chains: list[list[dict[str, Any]]] = []

    def build_chain(start_id: UUID) -> list[dict[str, Any]]:
        chain: list[dict[str, Any]] = []
        curr: UUID | None = start_id
        while curr is not None and curr not in visited:
            visited.add(curr)
            p = by_id[curr]
            draw = outgoing.get(curr)
            recv = by_id.get(draw.receiver_participant_id) if draw else None
            chain.append(
                {
                    "participant_id": p.id,
                    "display_name": p.display_name,
                    "receiver_id": recv.id if recv else None,
                    "receiver_name": recv.display_name if recv else None,
                    "drawn_by_mode": draw.drawn_by_mode if draw else None,
                    "drawn_at": draw.drawn_at if draw else None,
                }
            )
            curr = draw.receiver_participant_id if draw else None
        return chain

    # 1. Start with open chains (nodes with no incoming edge but with outgoing)
    for p in participants:
        if p.id not in visited and p.id not in incoming and p.id in outgoing:
            chains.append(build_chain(p.id))

    # 2. Closed cycle(s)
    for p in participants:
        if p.id not in visited and p.id in outgoing:
            chains.append(build_chain(p.id))

    # 3. Remaining isolated nodes
    for p in participants:
        if p.id not in visited:
            chains.append(build_chain(p.id))

    is_complete = (
        len(participants) >= MIN_PARTICIPANTS
        and len(draws) == len(participants)
        and len(chains) == 1
        and len(chains[0]) == len(participants)
    )
    return {"is_complete": is_complete, "chains": chains}


async def draw_for_participant(
    db: AsyncSession,
    event_id: UUID,
    participant_id: UUID,
) -> tuple[Draw, bool]:
    """
    Executes an on-demand draw for one participant under row lock.
    Returns (Draw, created_now).
    """
    now = datetime.now(timezone.utc)
    event = await db.scalar(select(Event).where(Event.id == event_id).with_for_update())
    if event is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evento não encontrado.")

    if now >= event.public_reveal_at or event.status == "PUBLIC_REVEALED":
        raise HTTPException(
            status_code=status.HTTP_410_GONE,
            detail="Este evento já encerrou e entrou no mural público.",
        )

    existing_draws = list(
        (await db.scalars(select(Draw).where(Draw.event_id == event_id))).all()
    )
    for d in existing_draws:
        if d.giver_participant_id == participant_id:
            return d, False

    if event.status != "DRAWING":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="O sorteio ainda não foi liberado pelo organizador.",
        )

    participants = list(
        (
            await db.scalars(
                select(Participant)
                .where(Participant.event_id == event_id)
                .order_by(Participant.created_at)
            )
        ).all()
    )
    if len(participants) < MIN_PARTICIPANTS:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"O sorteio exige pelo menos {MIN_PARTICIPANTS} participantes.",
        )

    participant_ids = [p.id for p in participants]
    edges = [(d.giver_participant_id, d.receiver_participant_id) for d in existing_draws]
    receiver_id = pick_next_receiver(participant_ids, edges, participant_id)

    draw = Draw(
        event_id=event_id,
        giver_participant_id=participant_id,
        receiver_participant_id=receiver_id,
        drawn_by_mode="SELF",
        drawn_at=now,
    )
    db.add(draw)
    await db.flush()

    edges.append((participant_id, receiver_id))
    if len(edges) == len(participant_ids):
        verify_single_cycle(participant_ids, edges)
        event.status = "DRAWN_COMPLETE"

    return draw, True


async def force_draw_all(
    db: AsyncSession,
    event_id: UUID,
) -> tuple[Event, list[Draw], list[Draw]]:
    """
    Locks the event and completes all remaining draws without altering any
    already-completed draws. Returns (event, all_draws, newly_created_draws).
    """
    now = datetime.now(timezone.utc)
    event = await db.scalar(select(Event).where(Event.id == event_id).with_for_update())
    if event is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evento não encontrado.")

    if now >= event.public_reveal_at or event.status == "PUBLIC_REVEALED":
        raise HTTPException(
            status_code=status.HTTP_410_GONE,
            detail="Este evento já atingiu a data de revelação pública.",
        )

    participants = list(
        (
            await db.scalars(
                select(Participant)
                .where(Participant.event_id == event_id)
                .order_by(Participant.created_at)
            )
        ).all()
    )
    if len(participants) < MIN_PARTICIPANTS:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"São necessários pelo menos {MIN_PARTICIPANTS} participantes para sortear.",
        )

    existing_draws = list(
        (await db.scalars(select(Draw).where(Draw.event_id == event_id))).all()
    )
    already_givers = {d.giver_participant_id for d in existing_draws}
    participant_ids = [p.id for p in participants]
    edges = [(d.giver_participant_id, d.receiver_participant_id) for d in existing_draws]

    if event.locked_at is None:
        event.locked_at = now

    remaining_givers = [pid for pid in participant_ids if pid not in already_givers]
    secrets.SystemRandom().shuffle(remaining_givers)

    newly_created: list[Draw] = []
    for giver_id in remaining_givers:
        receiver_id = pick_next_receiver(participant_ids, edges, giver_id)
        draw = Draw(
            event_id=event_id,
            giver_participant_id=giver_id,
            receiver_participant_id=receiver_id,
            drawn_by_mode="FORCED_BY_ADMIN",
            drawn_at=now,
        )
        db.add(draw)
        newly_created.append(draw)
        edges.append((giver_id, receiver_id))

    verify_single_cycle(participant_ids, edges)
    event.status = "DRAWN_COMPLETE"
    event.forced_draw_at = now
    await db.flush()

    return event, existing_draws + newly_created, newly_created
