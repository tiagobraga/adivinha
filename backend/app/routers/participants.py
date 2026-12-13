from __future__ import annotations

from datetime import datetime, timedelta, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.deps import (
    clear_participant_cookie,
    get_client_ip,
    get_current_participant,
    get_current_user,
    get_optional_user,
    set_participant_cookie,
)
from app.models import Draw, Event, Participant, SecretQuestion, User
from app.schemas import (
    ClaimParticipantIn,
    ForgotCodeIn,
    MatchOut,
    ParticipantAccessIn,
    ParticipantAccessOut,
    ParticipantMeOut,
    PinRecoverConfirmIn,
    PinRecoverRequestIn,
    PinSetupIn,
    PinVerifyIn,
    SecretMailOut,
    SecretQuestionAnswerIn,
    SecretQuestionAskIn,
    SecretQuestionOut,
    WishlistItemSchema,
    WishlistUpdateIn,
)
from app.security import (
    create_participant_session_token,
    create_participant_step_token,
    decode_jwt,
    generate_otp_6,
    hash_secret,
    normalize_phone_e164,
    rate_limiter,
    verify_secret,
)
from app.services.code_generator import normalize_code
from app.services.draw_engine import MIN_PARTICIPANTS, draw_for_participant
from app.services.notifications import (
    enqueue_draw_result_notifications,
    enqueue_participant_welcome_or_open,
    enqueue_pin_or_otp_notification,
    enqueue_secret_mail_notification,
)

router = APIRouter(prefix="/api/participants", tags=["participants"])

MAX_SECRET_QUESTIONS_PER_DRAW = 10


def _ensure_not_expired(event: Event, now: datetime) -> None:
    if now >= event.public_reveal_at or event.status == "PUBLIC_REVEALED":
        raise HTTPException(
            status_code=status.HTTP_410_GONE,
            detail="Os códigos deste evento expiraram. Consulte o mural público de revelação!",
        )


def _to_wishlist_items(raw: list[dict] | None) -> list[WishlistItemSchema]:
    items = []
    for entry in raw or []:
        try:
            items.append(WishlistItemSchema(**entry))
        except Exception:
            continue
    return items[:5]


@router.post("/access", response_model=ParticipantAccessOut)
async def access_with_codes(
    payload: ParticipantAccessIn,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> ParticipantAccessOut:
    ip = get_client_ip(request)
    ev_code = normalize_code(payload.event_code)
    p_code = normalize_code(payload.access_code)

    if rate_limiter.is_limited(f"code_ip:{ip}", max_hits=15, window_seconds=3600) or rate_limiter.is_limited(
        f"code_ev:{ip}:{ev_code}", max_hits=5, window_seconds=300
    ):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Muitas tentativas inválidas. Aguarde alguns minutos.",
        )

    event = await db.scalar(select(Event).where(Event.code == ev_code))
    participant = (
        await db.scalar(
            select(Participant).where(
                Participant.event_id == event.id,
                Participant.access_code == p_code,
            )
        )
        if event is not None
        else None
    )

    if event is None or participant is None:
        rate_limiter.record(f"code_ip:{ip}", 3600)
        rate_limiter.record(f"code_ev:{ip}:{ev_code}", 300)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Código do evento ou código do participante inválido.",
        )

    now = datetime.now(timezone.utc)
    _ensure_not_expired(event, now)

    token = create_participant_session_token(
        event.id, participant.id, event.public_reveal_at, remember_me=payload.remember_me
    )
    set_participant_cookie(
        response, request, token, event.public_reveal_at, remember_me=payload.remember_me
    )
    return ParticipantAccessOut(
        step="AUTHENTICATED",
        step_token=None,
        participant_token=token,
        event_code=event.code,
        participant_name=participant.display_name,
        event_title=event.title,
    )


@router.post("/pin/setup")
async def setup_pin(
    payload: PinSetupIn,
    request: Request,
    response: Response,
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    data = decode_jwt(payload.step_token, "participant_step")
    if data.get("purpose") != "SETUP_PIN":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Etapa de PIN inválida.")

    event = await db.scalar(select(Event).where(Event.id == UUID(data["event_id"])))
    participant = await db.scalar(
        select(Participant).where(
            Participant.id == UUID(data["participant_id"]),
            Participant.event_id == UUID(data["event_id"]),
        )
    )
    if event is None or participant is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Participante não encontrado.")

    now = datetime.now(timezone.utc)
    _ensure_not_expired(event, now)
    if participant.pin_hash is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Este participante já possui um PIN configurado.",
        )

    participant.pin_hash = hash_secret(payload.pin)
    participant.pin_failed_attempts = 0
    participant.pin_locked_until = None
    if payload.link_to_account and user is not None and participant.user_id is None:
        participant.user_id = user.id

    await db.commit()
    token = create_participant_session_token(
        event.id, participant.id, event.public_reveal_at, remember_me=payload.remember_me
    )
    set_participant_cookie(response, request, token, event.public_reveal_at, remember_me=payload.remember_me)
    return {"participant_token": token, "event_code": event.code}


@router.post("/pin/verify")
async def verify_pin(
    payload: PinVerifyIn,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    data = decode_jwt(payload.step_token, "participant_step")
    if data.get("purpose") != "VERIFY_PIN":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Etapa de verificação inválida.")

    event = await db.scalar(select(Event).where(Event.id == UUID(data["event_id"])))
    participant = await db.scalar(
        select(Participant).where(
            Participant.id == UUID(data["participant_id"]),
            Participant.event_id == UUID(data["event_id"]),
        )
    )
    if event is None or participant is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Participante não encontrado.")

    now = datetime.now(timezone.utc)
    _ensure_not_expired(event, now)

    if participant.pin_locked_until and now < participant.pin_locked_until:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="PIN temporariamente bloqueado por tentativas incorretas. Use 'Esqueci meu PIN' ou aguarde 15 minutos.",
        )

    if not verify_secret(participant.pin_hash, payload.pin):
        participant.pin_failed_attempts += 1
        if participant.pin_failed_attempts >= 5:
            participant.pin_locked_until = now + timedelta(minutes=15)
        await db.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="PIN incorreto.")

    participant.pin_failed_attempts = 0
    participant.pin_locked_until = None
    await db.commit()

    token = create_participant_session_token(
        event.id, participant.id, event.public_reveal_at, remember_me=payload.remember_me
    )
    set_participant_cookie(response, request, token, event.public_reveal_at, remember_me=payload.remember_me)
    return {"participant_token": token, "event_code": event.code}


@router.post("/pin/recover-request")
async def recover_pin_request(
    payload: PinRecoverRequestIn,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    ip = get_client_ip(request)
    ev_code = normalize_code(payload.event_code)
    p_code = normalize_code(payload.access_code)
    rate_limiter.check_and_record(f"otp_req:{ip}:{ev_code}", max_hits=5, window_seconds=300)

    event = await db.scalar(select(Event).where(Event.code == ev_code))
    if event is not None:
        now = datetime.now(timezone.utc)
        _ensure_not_expired(event, now)
        p = await db.scalar(
            select(Participant).where(
                Participant.event_id == event.id,
                Participant.access_code == p_code,
            )
        )
        if p is not None:
            if not p.email and not p.phone_e164:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Este participante não possui e-mail nem WhatsApp cadastrado. Peça ao organizador para gerar um novo PIN.",
                )
            if p.otp_last_sent_at and (now - p.otp_last_sent_at) < timedelta(seconds=60):
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Aguarde 60 segundos antes de solicitar outro código.",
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

    return {"detail": "Se os códigos estiverem corretos, enviamos um OTP de recuperação para o seu contato."}


@router.post("/pin/recover-confirm")
async def recover_pin_confirm(
    payload: PinRecoverConfirmIn,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    ev_code = normalize_code(payload.event_code)
    p_code = normalize_code(payload.access_code)
    event = await db.scalar(select(Event).where(Event.code == ev_code))
    if event is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Código inválido.")

    now = datetime.now(timezone.utc)
    _ensure_not_expired(event, now)

    p = await db.scalar(
        select(Participant).where(Participant.event_id == event.id, Participant.access_code == p_code)
    )
    if (
        p is None
        or not p.otp_hash
        or not p.otp_expires_at
        or now > p.otp_expires_at
        or p.otp_attempts >= 3
    ):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="OTP inválido ou expirado.")

    if not verify_secret(p.otp_hash, payload.otp.strip()):
        p.otp_attempts += 1
        await db.commit()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="OTP inválido.")

    p.pin_hash = hash_secret(payload.new_pin)
    p.pin_failed_attempts = 0
    p.pin_locked_until = None
    p.otp_hash = None
    p.otp_expires_at = None
    p.otp_attempts = 0
    await db.commit()

    token = create_participant_session_token(
        event.id, p.id, event.public_reveal_at, remember_me=payload.remember_me
    )
    set_participant_cookie(response, request, token, event.public_reveal_at, remember_me=payload.remember_me)
    return {"participant_token": token, "event_code": event.code}


@router.post("/logout")
async def participant_logout(response: Response) -> dict[str, str]:
    clear_participant_cookie(response)
    return {"detail": "Acesso do participante encerrado."}


@router.post("/forgot-code")
async def forgot_participant_code(
    payload: ForgotCodeIn,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    ip = get_client_ip(request)
    rate_limiter.check_and_record(f"forgot_code:{ip}", max_hits=5, window_seconds=300)

    ev_code = normalize_code(payload.event_code)
    event = await db.scalar(select(Event).where(Event.code == ev_code))
    now = datetime.now(timezone.utc)

    if event is not None and now < event.public_reveal_at and event.status != "PUBLIC_REVEALED":
        contact_raw = payload.contact.strip()
        p: Participant | None = None
        if "@" in contact_raw:
            p = await db.scalar(
                select(Participant).where(
                    Participant.event_id == event.id,
                    func.lower(Participant.email) == contact_raw.lower(),
                )
            )
        else:
            try:
                phone = normalize_phone_e164(contact_raw)
            except ValueError:
                phone = None
            if phone:
                p = await db.scalar(
                    select(Participant).where(
                        Participant.event_id == event.id,
                        Participant.phone_e164 == phone,
                    )
                )

        if p is not None:
            await enqueue_participant_welcome_or_open(
                db,
                event,
                p,
                reason="forgot",
                suffix=f":forgot:{int(now.timestamp() * 1_000_000)}",
            )
            await db.commit()

    return {
        "detail": "Se o contato estiver cadastrado neste evento, reenviamos o código de acesso privadamente."
    }


@router.post("/claim")
async def claim_participant_to_account(
    payload: ClaimParticipantIn,
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    ip = get_client_ip(request)
    ev_code = normalize_code(payload.event_code)
    p_code = normalize_code(payload.access_code)
    rate_limiter.check_and_record(f"claim:{ip}:{ev_code}", max_hits=5, window_seconds=300)

    event = await db.scalar(select(Event).where(Event.code == ev_code))
    p = (
        await db.scalar(
            select(Participant).where(
                Participant.event_id == event.id,
                Participant.access_code == p_code,
            )
        )
        if event
        else None
    )
    if event is None or p is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Códigos inválidos.")
    if p.user_id is not None and p.user_id != user.id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Este participante já está vinculado a outra conta.",
        )
    p.user_id = user.id
    await db.commit()
    return {"detail": "Participação vinculada à sua conta.", "event_code": event.code}


def _build_participant_me(
    participant: Participant,
    event: Event,
    has_drawn: bool,
    participant_count: int,
    now: datetime,
) -> ParticipantMeOut:
    can_draw = (
        not has_drawn
        and event.status == "DRAWING"
        and participant_count >= MIN_PARTICIPANTS
        and now < event.public_reveal_at
    )
    can_edit_hints = now < event.event_at and event.status != "PUBLIC_REVEALED"
    return ParticipantMeOut(
        participant_id=participant.id,
        event_id=event.id,
        event_code=event.code,
        event_title=event.title,
        event_location=event.location,
        event_description=event.description,
        event_category=event.category,
        price_min_cents=event.price_min_cents,
        price_max_cents=event.price_max_cents,
        currency=event.currency,
        timezone=event.timezone,
        event_at=event.event_at,
        public_reveal_at=event.public_reveal_at,
        event_status=event.status,
        display_name=participant.display_name,
        email=participant.email,
        phone_e164=participant.phone_e164,
        access_code=participant.access_code,
        gift_hints=participant.gift_hints,
        wishlist_items=_to_wishlist_items(participant.wishlist_items),
        clothing_size=participant.clothing_size,
        shoe_size=participant.shoe_size,
        avoid_gifts=participant.avoid_gifts,
        has_drawn=has_drawn,
        can_draw=can_draw,
        can_edit_hints=can_edit_hints,
    )


@router.get("/me", response_model=ParticipantMeOut)
async def get_participant_me(
    request: Request,
    event_code: str | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
) -> ParticipantMeOut:
    participant, event = await get_current_participant(request, event_code=event_code, db=db)
    now = datetime.now(timezone.utc)
    _ensure_not_expired(event, now)

    has_drawn = (
        await db.scalar(select(Draw.id).where(Draw.giver_participant_id == participant.id))
        is not None
    )
    participant_count = (
        await db.scalar(select(func.count(Participant.id)).where(Participant.event_id == event.id))
        or 0
    )
    return _build_participant_me(participant, event, has_drawn, participant_count, now)


@router.patch("/me/wishlist", response_model=ParticipantMeOut)
async def update_my_wishlist(
    payload: WishlistUpdateIn,
    request: Request,
    event_code: str | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
) -> ParticipantMeOut:
    participant, event = await get_current_participant(request, event_code=event_code, db=db)
    now = datetime.now(timezone.utc)
    _ensure_not_expired(event, now)
    if now >= event.event_at:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Não é possível alterar dicas após a data e hora do evento.",
        )

    participant.gift_hints = payload.gift_hints.strip()
    participant.wishlist_items = [item.model_dump() for item in payload.wishlist_items]
    participant.clothing_size = payload.clothing_size
    participant.shoe_size = payload.shoe_size
    participant.avoid_gifts = payload.avoid_gifts.strip()
    participant.hints_updated_at = now

    await db.commit()
    await db.refresh(participant)

    has_drawn = (
        await db.scalar(select(Draw.id).where(Draw.giver_participant_id == participant.id))
        is not None
    )
    participant_count = (
        await db.scalar(select(func.count(Participant.id)).where(Participant.event_id == event.id))
        or 0
    )
    return _build_participant_me(participant, event, has_drawn, participant_count, now)


@router.post("/me/draw", response_model=MatchOut)
async def draw_my_match(
    request: Request,
    response: Response,
    event_code: str | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
) -> MatchOut:
    participant, event = await get_current_participant(request, event_code=event_code, db=db)
    draw, created_now = await draw_for_participant(db, event.id, participant.id)
    receiver = await db.scalar(select(Participant).where(Participant.id == draw.receiver_participant_id))
    if receiver is None:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Sorteado ausente.")

    if created_now:
        await enqueue_draw_result_notifications(db, event, participant, receiver, draw)
    await db.commit()

    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, private"
    response.headers["Pragma"] = "no-cache"
    return MatchOut(
        receiver_name=receiver.display_name,
        gift_hints=receiver.gift_hints,
        wishlist_items=_to_wishlist_items(receiver.wishlist_items),
        clothing_size=receiver.clothing_size,
        shoe_size=receiver.shoe_size,
        avoid_gifts=receiver.avoid_gifts,
        drawn_at=draw.drawn_at,
        drawn_by_mode=draw.drawn_by_mode,
    )


@router.get("/me/match", response_model=MatchOut)
async def get_my_match(
    request: Request,
    response: Response,
    event_code: str | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
) -> MatchOut:
    participant, event = await get_current_participant(request, event_code=event_code, db=db)
    now = datetime.now(timezone.utc)
    _ensure_not_expired(event, now)

    draw = await db.scalar(select(Draw).where(Draw.giver_participant_id == participant.id))
    if draw is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Você ainda não realizou seu sorteio.")
    receiver = await db.scalar(select(Participant).where(Participant.id == draw.receiver_participant_id))
    if receiver is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Sorteado não encontrado.")

    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, private"
    response.headers["Pragma"] = "no-cache"
    return MatchOut(
        receiver_name=receiver.display_name,
        gift_hints=receiver.gift_hints,
        wishlist_items=_to_wishlist_items(receiver.wishlist_items),
        clothing_size=receiver.clothing_size,
        shoe_size=receiver.shoe_size,
        avoid_gifts=receiver.avoid_gifts,
        drawn_at=draw.drawn_at,
        drawn_by_mode=draw.drawn_by_mode,
    )


# ---------------- CORREIO SECRETO (PERGUNTAS ANÔNIMAS) ----------------
@router.get("/me/secret-mail", response_model=SecretMailOut)
async def get_my_secret_mail(
    request: Request,
    event_code: str | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
) -> SecretMailOut:
    participant, event = await get_current_participant(request, event_code=event_code, db=db)
    now = datetime.now(timezone.utc)
    _ensure_not_expired(event, now)

    outgoing_draw = await db.scalar(select(Draw).where(Draw.giver_participant_id == participant.id))
    incoming_draw = await db.scalar(select(Draw).where(Draw.receiver_participant_id == participant.id))

    sent: list[SecretQuestionOut] = []
    if outgoing_draw is not None:
        rows = list(
            (
                await db.scalars(
                    select(SecretQuestion)
                    .where(SecretQuestion.draw_id == outgoing_draw.id)
                    .order_by(SecretQuestion.asked_at.desc())
                )
            ).all()
        )
        sent = [
            SecretQuestionOut(
                id=q.id,
                question_text=q.question_text,
                answer_text=q.answer_text,
                asked_at=q.asked_at,
                answered_at=q.answered_at,
            )
            for q in rows
        ]

    received: list[SecretQuestionOut] = []
    if incoming_draw is not None:
        rows = list(
            (
                await db.scalars(
                    select(SecretQuestion)
                    .where(SecretQuestion.draw_id == incoming_draw.id)
                    .order_by(SecretQuestion.asked_at.desc())
                )
            ).all()
        )
        received = [
            SecretQuestionOut(
                id=q.id,
                question_text=q.question_text,
                answer_text=q.answer_text,
                asked_at=q.asked_at,
                answered_at=q.answered_at,
            )
            for q in rows
        ]

    return SecretMailOut(
        can_ask=outgoing_draw is not None and len(sent) < MAX_SECRET_QUESTIONS_PER_DRAW,
        sent_questions=sent,
        received_questions=received,
    )


@router.post("/me/secret-mail/ask", response_model=SecretQuestionOut, status_code=status.HTTP_201_CREATED)
async def ask_secret_question(
    payload: SecretQuestionAskIn,
    request: Request,
    event_code: str | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
) -> SecretQuestionOut:
    participant, event = await get_current_participant(request, event_code=event_code, db=db)
    now = datetime.now(timezone.utc)
    _ensure_not_expired(event, now)

    outgoing_draw = await db.scalar(select(Draw).where(Draw.giver_participant_id == participant.id))
    if outgoing_draw is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Realize o sorteio antes de enviar perguntas anônimas.",
        )

    existing_count = (
        await db.scalar(select(func.count(SecretQuestion.id)).where(SecretQuestion.draw_id == outgoing_draw.id))
        or 0
    )
    if existing_count >= MAX_SECRET_QUESTIONS_PER_DRAW:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Limite de {MAX_SECRET_QUESTIONS_PER_DRAW} perguntas anônimas atingido.",
        )

    receiver = await db.scalar(select(Participant).where(Participant.id == outgoing_draw.receiver_participant_id))
    q = SecretQuestion(
        event_id=event.id,
        draw_id=outgoing_draw.id,
        question_text=payload.question_text,
        asked_at=now,
    )
    db.add(q)
    await db.flush()
    if receiver is not None:
        await enqueue_secret_mail_notification(db, event, receiver, q, is_answer=False)
    await db.commit()
    await db.refresh(q)
    return SecretQuestionOut(
        id=q.id,
        question_text=q.question_text,
        answer_text=q.answer_text,
        asked_at=q.asked_at,
        answered_at=q.answered_at,
    )


@router.post("/me/secret-mail/{question_id}/answer", response_model=SecretQuestionOut)
async def answer_secret_question(
    question_id: UUID,
    payload: SecretQuestionAnswerIn,
    request: Request,
    event_code: str | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
) -> SecretQuestionOut:
    participant, event = await get_current_participant(request, event_code=event_code, db=db)
    now = datetime.now(timezone.utc)
    _ensure_not_expired(event, now)

    incoming_draw = await db.scalar(select(Draw).where(Draw.receiver_participant_id == participant.id))
    if incoming_draw is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pergunta não encontrada.")

    q = await db.scalar(
        select(SecretQuestion).where(
            SecretQuestion.id == question_id,
            SecretQuestion.draw_id == incoming_draw.id,
        )
    )
    if q is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pergunta não encontrada.")

    q.answer_text = payload.answer_text
    q.answered_at = now
    giver = await db.scalar(select(Participant).where(Participant.id == incoming_draw.giver_participant_id))
    if giver is not None:
        await enqueue_secret_mail_notification(db, event, giver, q, is_answer=True)
    await db.commit()
    await db.refresh(q)
    return SecretQuestionOut(
        id=q.id,
        question_text=q.question_text,
        answer_text=q.answer_text,
        asked_at=q.asked_at,
        answered_at=q.answered_at,
    )
