from __future__ import annotations

from datetime import datetime, timezone

import httpx
from fastapi import APIRouter, Depends, HTTPException, Response, status
from fastapi.responses import JSONResponse, PlainTextResponse
from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.database import get_db
from app.deps import get_optional_user
from app.models import Draw, Event, EventOrganizer, Participant, User
from app.schemas import (
    CycleNodeOut,
    ParticipantAdminOut,
    PublicEventOut,
    PublicRegisterIn,
    PublicRevealEntryOut,
    PublicRevealOut,
    WishlistItemSchema,
)
from app.services.calendar_ics import generate_event_ics
from app.services.code_generator import generate_unique_participant_code, normalize_code
from app.services.draw_engine import build_ordered_cycle
from app.services.notifications import enqueue_participant_welcome_or_open

router = APIRouter(tags=["public"])


def _safe_wishlist(raw: list[dict] | None) -> list[WishlistItemSchema]:
    out = []
    for item in raw or []:
        try:
            out.append(WishlistItemSchema(**item))
        except Exception:
            continue
    return out[:5]


@router.get("/api/public/events/{event_code}", response_model=PublicEventOut)
async def get_public_event(
    event_code: str,
    response: Response,
    db: AsyncSession = Depends(get_db),
    user: User | None = Depends(get_optional_user),
) -> PublicEventOut:
    norm_code = normalize_code(event_code)
    event = await db.scalar(select(Event).where(Event.code == norm_code))
    if event is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evento não encontrado.")

    now = datetime.now(timezone.utc)
    participants = list(
        (
            await db.scalars(
                select(Participant)
                .where(Participant.event_id == event.id)
                .order_by(Participant.created_at)
            )
        ).all()
    )

    is_revealed_time = now >= event.public_reveal_at or event.status == "PUBLIC_REVEALED"
    effective_status = "PUBLIC_REVEALED" if is_revealed_time else event.status
    if (
        event.status == "OPEN_REGISTRATION"
        and event.registration_closes_at is not None
        and now >= event.registration_closes_at
    ):
        can_register = False
    else:
        can_register = (
            event.registration_mode == "OPEN_REGISTRATION"
            and event.status == "OPEN_REGISTRATION"
            and not is_revealed_time
        )

    is_public_revealed = is_revealed_time and not event.is_archived
    public_reveal: PublicRevealOut | None = None

    if is_public_revealed:
        draws = list((await db.scalars(select(Draw).where(Draw.event_id == event.id))).all())
        cycle_data = build_ordered_cycle(participants, draws)
        by_id = {p.id: p for p in participants}
        draw_by_giver = {d.giver_participant_id: d for d in draws}

        entries: list[PublicRevealEntryOut] = []
        ordered_ids = [node["participant_id"] for chain in cycle_data["chains"] for node in chain]
        for pid in ordered_ids:
            p = by_id[pid]
            d = draw_by_giver.get(pid)
            recv = by_id.get(d.receiver_participant_id) if d else None
            entries.append(
                PublicRevealEntryOut(
                    giver_name=p.display_name,
                    receiver_name=recv.display_name if recv else None,
                    drawn_by_mode=d.drawn_by_mode if d else None,
                    gift_hints=p.gift_hints,
                    wishlist_items=_safe_wishlist(p.wishlist_items),
                    clothing_size=p.clothing_size,
                    shoe_size=p.shoe_size,
                    avoid_gifts=p.avoid_gifts,
                )
            )
        public_reveal = PublicRevealOut(
            is_complete=cycle_data["is_complete"],
            chains=[[CycleNodeOut(**n) for n in ch] for ch in cycle_data["chains"]],
            entries=entries,
        )

    is_viewer_organizer = False
    is_viewer_participant = False
    if user is not None:
        if event.organizer_user_id == user.id:
            is_viewer_organizer = True
        else:
            co_org = await db.scalar(
                select(EventOrganizer.user_id).where(
                    EventOrganizer.event_id == event.id,
                    EventOrganizer.user_id == user.id,
                )
            )
            is_viewer_organizer = co_org is not None

        viewer_participant = next((p for p in participants if p.user_id == user.id), None)
        if viewer_participant is None and user.email_verified_at is not None:
            user_email = user.email.lower()
            matching = next(
                (p for p in participants if p.user_id is None and p.email and p.email.lower() == user_email),
                None,
            )
            if matching is not None:
                matching.user_id = user.id
                await db.commit()
                viewer_participant = matching
        is_viewer_participant = viewer_participant is not None

    response.headers["X-Robots-Tag"] = "noindex, nofollow"
    return PublicEventOut(
        code=event.code,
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
        status=effective_status,
        can_register=can_register,
        is_public_revealed=is_public_revealed,
        is_archived=event.is_archived,
        participant_count=len(participants),
        participant_names=[p.display_name for p in participants],
        public_reveal=public_reveal,
        is_viewer_participant=is_viewer_participant,
        is_viewer_organizer=is_viewer_organizer,
        viewer_event_id=event.id if is_viewer_organizer else None,
    )


@router.post("/api/public/events/{event_code}/register", status_code=status.HTTP_201_CREATED)
async def public_self_register(
    event_code: str,
    payload: PublicRegisterIn,
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    norm_code = normalize_code(event_code)
    event = await db.scalar(select(Event).where(Event.code == norm_code))
    if event is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evento não encontrado.")

    now = datetime.now(timezone.utc)
    if (
        event.registration_mode != "OPEN_REGISTRATION"
        or event.status != "OPEN_REGISTRATION"
        or event.registration_closes_at is None
        or now >= event.registration_closes_at
        or now >= event.event_at
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="O cadastro aberto para este evento já encerrou.",
        )

    access_code = await generate_unique_participant_code(db, event.id)
    linked_user_id = None
    if user is not None and (not payload.email or payload.email.lower() == user.email.lower()):
        already_linked = await db.scalar(
            select(Participant.id).where(
                Participant.event_id == event.id,
                Participant.user_id == user.id,
            )
        )
        if already_linked is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Sua conta já está cadastrada neste evento.",
            )
        linked_user_id = user.id
    if linked_user_id is None and payload.email:
        matched_user = await db.scalar(
            select(User).where(
                func.lower(User.email) == payload.email.lower(),
                User.email_verified_at.is_not(None),
                User.is_active.is_(True),
            )
        )
        if matched_user is not None:
            already_linked = await db.scalar(
                select(Participant.id).where(
                    Participant.event_id == event.id,
                    Participant.user_id == matched_user.id,
                )
            )
            if already_linked is None:
                linked_user_id = matched_user.id

    participant = Participant(
        event_id=event.id,
        user_id=linked_user_id,
        display_name=payload.display_name,
        email=payload.email,
        phone_e164=payload.phone,
        access_code=access_code,
        gift_hints=payload.gift_hints.strip(),
        wishlist_items=[item.model_dump() for item in payload.wishlist_items],
        clothing_size=payload.clothing_size.strip() if payload.clothing_size else None,
        shoe_size=payload.shoe_size.strip() if payload.shoe_size else None,
        avoid_gifts=payload.avoid_gifts.strip(),
        hints_updated_at=now if (payload.gift_hints or payload.wishlist_items or payload.avoid_gifts) else None,
    )
    db.add(participant)
    try:
        await db.flush()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Este e-mail ou telefone já está inscrito neste evento.",
        ) from exc

    await enqueue_participant_welcome_or_open(db, event, participant, reason="registered")
    await db.commit()
    return {
        "detail": "Cadastro realizado! Guarde o seu código de 4 dígitos.",
        "event_code": event.code,
        "access_code": participant.access_code,
        "display_name": participant.display_name,
    }


@router.get("/api/public/events/{event_code}/calendar.ics")
async def download_event_ics(
    event_code: str,
    db: AsyncSession = Depends(get_db),
) -> Response:
    norm_code = normalize_code(event_code)
    event = await db.scalar(select(Event).where(Event.code == norm_code))
    if event is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evento não encontrado.")

    settings = get_settings()
    ics = generate_event_ics(event, settings.PUBLIC_BASE_URL)
    return Response(
        content=ics,
        media_type="text/calendar; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="adivinha-{event.code}.ics"'},
    )


@router.get("/api/health")
async def health_check(db: AsyncSession = Depends(get_db)) -> dict[str, str]:
    await db.execute(text("SELECT 1"))
    settings = get_settings()
    wa_status = "unknown"
    if settings.EVOLUTION_API_KEY and not settings.IS_TESTING:
        try:
            async with httpx.AsyncClient(timeout=1.5) as client:
                r = await client.get(
                    f"{settings.EVOLUTION_API_URL.rstrip('/')}/instance/connectionState/{settings.EVOLUTION_INSTANCE}",
                    headers={"apikey": settings.EVOLUTION_API_KEY},
                )
                if r.status_code == 200:
                    data = r.json()
                    wa_status = data.get("instance", {}).get("state", "ok")
                else:
                    wa_status = f"http_{r.status_code}"
        except Exception:
            wa_status = "unreachable"
    return {
        "status": "ok",
        "db": "ok",
        "whatsapp_instance": settings.EVOLUTION_INSTANCE,
        "whatsapp_state": wa_status,
    }


@router.get("/robots.txt", response_class=PlainTextResponse)
async def robots_txt() -> str:
    return "User-agent: *\nDisallow: /e/\nDisallow: /organizar/\nDisallow: /api/\n"


@router.get("/.well-known/apple-app-site-association")
async def apple_app_site_association() -> JSONResponse:
    settings = get_settings()
    app_id = (
        f"{settings.APPLE_TEAM_ID}.br.ia.curio.adivinha"
        if settings.APPLE_TEAM_ID
        else "TEAMID.br.ia.curio.adivinha"
    )
    return JSONResponse(
        {
            "applinks": {
                "apps": [],
                "details": [
                    {
                        "appID": app_id,
                        "paths": ["/e/*", "/organizar/*"],
                    }
                ],
            }
        }
    )


@router.get("/.well-known/assetlinks.json")
async def android_asset_links() -> JSONResponse:
    settings = get_settings()
    fps = [fp.strip() for fp in settings.ANDROID_SHA256_FINGERPRINT.split(",") if fp.strip()]
    return JSONResponse(
        [
            {
                "relation": ["delegate_permission/common.handle_all_urls"],
                "target": {
                    "namespace": "android_app",
                    "package_name": "br.ia.curio.adivinha",
                    "sha256_cert_fingerprints": fps,
                },
            }
        ]
    )
