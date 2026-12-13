from __future__ import annotations

import re
import secrets
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from threading import Lock
from typing import Any
from urllib.parse import urlparse
from uuid import UUID

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from fastapi import HTTPException, status

from app.config import get_settings

_ph = PasswordHasher()


def hash_secret(plain: str) -> str:
    return _ph.hash(plain)


def verify_secret(hashed: str | None, plain: str) -> bool:
    if not hashed or not plain:
        return False
    try:
        return _ph.verify(hashed, plain)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def generate_otp_6() -> str:
    return f"{secrets.randbelow(1_000_000):06d}"


def generate_random_pin_4() -> str:
    return f"{secrets.randbelow(10_000):04d}"


def create_jwt(payload: dict[str, Any], expires_delta: timedelta) -> str:
    settings = get_settings()
    now = datetime.now(timezone.utc)
    claims = {
        **payload,
        "iat": int(now.timestamp()),
        "exp": int((now + expires_delta).timestamp()),
    }
    return jwt.encode(claims, settings.JWT_SECRET, algorithm="HS256")


def create_user_access_token(user_id: UUID) -> str:
    return create_jwt({"sub": str(user_id), "typ": "user_access"}, timedelta(hours=2))


def create_user_refresh_token(user_id: UUID, remember_me: bool = True) -> str:
    delta = timedelta(days=90) if remember_me else timedelta(hours=12)
    return create_jwt({"sub": str(user_id), "typ": "user_refresh", "rm": remember_me}, delta)


def create_participant_step_token(event_id: UUID, participant_id: UUID, purpose: str) -> str:
    return create_jwt(
        {
            "typ": "participant_step",
            "event_id": str(event_id),
            "participant_id": str(participant_id),
            "purpose": purpose,
        },
        timedelta(minutes=10),
    )


def create_participant_session_token(
    event_id: UUID,
    participant_id: UUID,
    public_reveal_at: datetime,
    remember_me: bool = True,
) -> str:
    now = datetime.now(timezone.utc)
    ttl = timedelta(days=30) if remember_me else timedelta(hours=12)
    max_exp = min(now + ttl, public_reveal_at)
    delta = max(max_exp - now, timedelta(seconds=60))
    return create_jwt(
        {
            "typ": "participant_session",
            "event_id": str(event_id),
            "participant_id": str(participant_id),
            "pin_verified": True,
        },
        delta,
    )


def decode_jwt(token: str, expected_type: str) -> dict[str, Any]:
    settings = get_settings()
    try:
        data = jwt.decode(token, settings.JWT_SECRET, algorithms=["HS256"])
    except jwt.PyJWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Sessão inválida ou expirada.",
        ) from exc
    if data.get("typ") != expected_type:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Tipo de token inválido.",
        )
    return data


class SlidingWindowRateLimiter:
    """In-memory sliding window rate limiter safe for async & threaded FastAPI workers."""

    def __init__(self) -> None:
        self._lock = Lock()
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def _prune(self, key: str, window_seconds: int, now: float) -> deque[float]:
        dq = self._hits[key]
        cutoff = now - window_seconds
        while dq and dq[0] < cutoff:
            dq.popleft()
        return dq

    def is_limited(self, key: str, max_hits: int, window_seconds: int) -> bool:
        now = time.monotonic()
        with self._lock:
            dq = self._prune(key, window_seconds, now)
            return len(dq) >= max_hits

    def record(self, key: str, window_seconds: int) -> int:
        now = time.monotonic()
        with self._lock:
            dq = self._prune(key, window_seconds, now)
            dq.append(now)
            return len(dq)

    def check_and_record(self, key: str, max_hits: int, window_seconds: int) -> None:
        now = time.monotonic()
        with self._lock:
            dq = self._prune(key, window_seconds, now)
            if len(dq) >= max_hits:
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Muitas tentativas. Aguarde alguns minutos antes de tentar novamente.",
                )
            dq.append(now)

    def clear(self) -> None:
        with self._lock:
            self._hits.clear()


rate_limiter = SlidingWindowRateLimiter()


def normalize_phone_e164(raw: str | None) -> str | None:
    if raw is None:
        return None
    cleaned = raw.strip()
    if not cleaned:
        return None
    has_plus = cleaned.startswith("+")
    digits = re.sub(r"\D", "", cleaned)
    if not digits:
        return None
    if cleaned.startswith("00") and not has_plus:
        digits = digits[2:]
        has_plus = True
    if not has_plus and len(digits) in (10, 11):
        digits = f"55{digits}"
    if len(digits) < 10 or len(digits) > 15:
        raise ValueError("Número de WhatsApp/telefone inválido. Informe DDD + número.")
    return f"+{digits}"


def validate_safe_http_url(raw: str | None) -> str | None:
    if raw is None:
        return None
    cleaned = raw.strip()
    if not cleaned:
        return None
    parsed = urlparse(cleaned)
    if parsed.scheme.lower() not in ("http", "https") or not parsed.netloc:
        raise ValueError("URL inválida: utilize apenas links http:// ou https://.")
    if len(cleaned) > 500:
        raise ValueError("Link muito longo (máx. 500 caracteres).")
    return cleaned


def validate_pin_format(pin: str) -> str:
    cleaned = pin.strip()
    if not re.fullmatch(r"\d{4,6}", cleaned):
        raise ValueError("O PIN deve ter de 4 a 6 dígitos numéricos.")
    return cleaned
