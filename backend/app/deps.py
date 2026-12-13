from __future__ import annotations

from datetime import datetime, timezone
from uuid import UUID

from fastapi import Depends, HTTPException, Request, Response, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.database import get_db
from app.models import Event, Participant, User
from app.security import decode_jwt
from app.services.code_generator import normalize_code

USER_ACCESS_COOKIE = "advinha_access"
USER_REFRESH_COOKIE = "advinha_refresh"
PARTICIPANT_COOKIE = "advinha_participant"


def is_https_request(request: Request) -> bool:
    settings = get_settings()
    if settings.COOKIE_SECURE:
        return True
    proto = request.headers.get("x-forwarded-proto", "")
    return request.url.scheme == "https" or proto == "https"


def set_auth_cookies(
    response: Response,
    request: Request,
    access_token: str,
    refresh_token: str,
    remember_me: bool = True,
) -> None:
    secure = is_https_request(request)
    response.set_cookie(
        USER_ACCESS_COOKIE,
        access_token,
        httponly=True,
        secure=secure,
        samesite="lax",
        max_age=7200 if remember_me else None,
        path="/",
    )
    response.set_cookie(
        USER_REFRESH_COOKIE,
        refresh_token,
        httponly=True,
        secure=secure,
        samesite="lax",
        max_age=(90 * 86400) if remember_me else None,
        path="/api/auth",
    )


def clear_auth_cookies(response: Response) -> None:
    response.delete_cookie(USER_ACCESS_COOKIE, path="/")
    response.delete_cookie(USER_REFRESH_COOKIE, path="/api/auth")


def set_participant_cookie(
    response: Response,
    request: Request,
    token: str,
    public_reveal_at: datetime,
    remember_me: bool = True,
) -> None:
    now = datetime.now(timezone.utc)
    max_age: int | None = None
    if remember_me:
        max_age = max(int((public_reveal_at - now).total_seconds()), 60)
        max_age = min(max_age, 30 * 86400)
    response.set_cookie(
        PARTICIPANT_COOKIE,
        token,
        httponly=True,
        secure=is_https_request(request),
        samesite="lax",
        max_age=max_age,
        path="/api/participants",
    )


def clear_participant_cookie(response: Response) -> None:
    response.delete_cookie(PARTICIPANT_COOKIE, path="/api/participants")


def _extract_bearer(request: Request) -> str | None:
    auth_header = request.headers.get("Authorization", "")
    if auth_header.lower().startswith("bearer "):
        return auth_header[7:].strip() or None
    return None


async def get_optional_user(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> User | None:
    token = _extract_bearer(request) or request.cookies.get(USER_ACCESS_COOKIE)
    if not token:
        return None
    try:
        payload = decode_jwt(token, "user_access")
    except HTTPException:
        return None
    user_id = UUID(payload["sub"])
    user = await db.scalar(select(User).where(User.id == user_id, User.is_active.is_(True)))
    return user


async def get_current_user(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> User:
    token = _extract_bearer(request) or request.cookies.get(USER_ACCESS_COOKIE)
    if not token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Autenticação necessária.")
    payload = decode_jwt(token, "user_access")
    user_id = UUID(payload["sub"])
    user = await db.scalar(select(User).where(User.id == user_id, User.is_active.is_(True)))
    if user is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Usuário não encontrado.")
    return user


async def get_current_participant(
    request: Request,
    event_code: str | None = None,
    db: AsyncSession = Depends(get_db),
) -> tuple[Participant, Event]:
    """
    Authenticates a participant either via `participant_session` token
    (cookie / X-Participant-Token / Bearer) OR via logged-in User linked to
    a participant in `event_code`.
    """
    p_token = request.headers.get("X-Participant-Token") or request.cookies.get(PARTICIPANT_COOKIE)
    bearer = _extract_bearer(request)

    participant_id: UUID | None = None
    token_event_id: UUID | None = None

    for candidate in (p_token, bearer):
        if not candidate:
            continue
        try:
            data = decode_jwt(candidate, "participant_session")
            if data.get("pin_verified") is True:
                participant_id = UUID(data["participant_id"])
                token_event_id = UUID(data["event_id"])
                break
        except HTTPException:
            continue

    if participant_id is not None and token_event_id is not None:
        participant = await db.scalar(
            select(Participant).where(
                Participant.id == participant_id,
                Participant.event_id == token_event_id,
            )
        )
        event = await db.scalar(select(Event).where(Event.id == token_event_id))
        if participant is None or event is None:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Sessão do participante inválida.")
        if event_code and normalize_code(event_code) != event.code:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Código do evento não corresponde à sessão.")
        return participant, event

    # Fallback: logged-in user linked to participant in requested event_code
    user = await get_optional_user(request, db)
    if user is not None and event_code:
        norm_code = normalize_code(event_code)
        event = await db.scalar(select(Event).where(Event.code == norm_code))
        if event is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evento não encontrado.")
        participant = await db.scalar(
            select(Participant).where(
                Participant.event_id == event.id,
                Participant.user_id == user.id,
            )
        )
        if participant is None and user.email_verified_at is not None:
            participant = await db.scalar(
                select(Participant).where(
                    Participant.event_id == event.id,
                    Participant.user_id.is_(None),
                    func.lower(Participant.email) == user.email.lower(),
                )
            )
            if participant is not None:
                participant.user_id = user.id
                await db.commit()
        if participant is not None:
            return participant, event

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Informe o código do evento, seu código de participante e seu PIN.",
    )


def get_client_ip(request: Request) -> str:
    fwd = request.headers.get("cf-connecting-ip") or request.headers.get("x-forwarded-for")
    if fwd:
        return fwd.split(",")[0].strip()
    return request.client.host if request.client else "unknown"
