from __future__ import annotations

from datetime import datetime, timedelta, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.database import get_db
from app.deps import (
    USER_REFRESH_COOKIE,
    clear_auth_cookies,
    get_client_ip,
    get_current_user,
    set_auth_cookies,
)
from app.models import EventOrganizer, Participant, User
from app.schemas import (
    AuthResponse,
    DeleteAccountIn,
    ForgotPasswordIn,
    LoginIn,
    RegisterIn,
    ResetPasswordIn,
    UpdateProfileIn,
    UserOut,
    VerifyEmailIn,
)
from app.security import (
    create_user_access_token,
    create_user_refresh_token,
    decode_jwt,
    generate_otp_6,
    hash_secret,
    rate_limiter,
    verify_secret,
)
from app.services.notifications import enqueue_notification, render_email_html

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _to_user_out(user: User) -> UserOut:
    return UserOut(
        id=user.id,
        name=user.name,
        email=user.email,
        email_verified=user.email_verified_at is not None,
        phone_e164=user.phone_e164,
        created_at=user.created_at,
    )


async def _send_email_verification(db: AsyncSession, user: User) -> None:
    now = datetime.now(timezone.utc)
    code = generate_otp_6()
    user.email_verify_code_hash = hash_secret(code)
    user.email_verify_expires_at = now + timedelta(minutes=15)
    user.email_verify_last_sent_at = now

    body_text = (
        f"Olá {user.name}! Use o código abaixo para confirmar seu e-mail no Adivinha?:\n\n"
        f"{code}\n\nValidade: 15 minutos."
    )
    body_html = render_email_html(
        heading="Confirme seu e-mail no Adivinha?",
        paragraphs=[f"Olá {user.name}, informe o código de 6 dígitos abaixo para verificar sua conta:"],
        highlight_box={"label": "CÓDIGO DE VERIFICAÇÃO", "value": code},
    )
    await enqueue_notification(
        db,
        idempotency_key=f"email_verify:{user.id}:{int(now.timestamp())}",
        channel="email",
        recipient=user.email,
        subject="[Adivinha?] Confirme seu e-mail",
        body_text=body_text,
        body_html=body_html,
        priority=1,
    )


async def _send_password_reset_code(db: AsyncSession, user: User) -> None:
    """Generate a 6-digit OTP and enqueue the password reset email."""
    now = datetime.now(timezone.utc)
    code = generate_otp_6()
    user.password_reset_code_hash = hash_secret(code)
    user.password_reset_expires_at = now + timedelta(minutes=15)
    user.password_reset_attempts = 0
    user.password_reset_last_sent_at = now

    settings = get_settings()
    reset_url = f"{settings.PUBLIC_BASE_URL.rstrip('/')}/entrar?recuperar=1"
    body_text = (
        f"Olá {user.name}! Recebemos um pedido para redefinir a senha da sua conta no Adivinha?.\n\n"
        f"Código de recuperação: {code}\n"
        f"Validade: 15 minutos.\n\n"
        f"Informe este código em: {reset_url}\n\n"
        f"Se você não solicitou, ignore este e-mail."
    )
    body_html = render_email_html(
        heading="Redefina sua senha no Adivinha?",
        paragraphs=[
            f"Olá {user.name}, recebemos um pedido para redefinir a senha da sua conta.",
            "Use o código de 6 dígitos abaixo. Se você não solicitou, basta ignorar este e-mail — sua senha continua protegida.",
        ],
        highlight_box={
            "label": "CÓDIGO DE RECUPERAÇÃO",
            "value": code,
            "subtext": "Validade: 15 minutos",
        },
        cta_url=reset_url,
        cta_label="Abrir tela de redefinição",
    )
    await enqueue_notification(
        db,
        idempotency_key=f"pw_reset:{user.id}:{int(now.timestamp() * 1_000_000)}",
        channel="email",
        recipient=user.email,
        subject="[Adivinha?] Código para redefinir sua senha",
        body_text=body_text,
        body_html=body_html,
        priority=1,
    )


async def _link_verified_participations(db: AsyncSession, user: User) -> None:
    if user.email_verified_at is None:
        return
    unlinked = list(
        (
            await db.scalars(
                select(Participant).where(
                    func.lower(Participant.email) == user.email.lower(),
                    Participant.user_id.is_(None),
                )
            )
        ).all()
    )
    for p in unlinked:
        p.user_id = user.id


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
async def register(
    payload: RegisterIn,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> AuthResponse:
    ip = get_client_ip(request)
    rate_limiter.check_and_record(f"auth_register:{ip}", max_hits=10, window_seconds=3600)

    existing = await db.scalar(select(User).where(User.email == payload.email))
    if existing is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Este e-mail já está cadastrado.")

    user = User(
        name=payload.name,
        email=payload.email,
        phone_e164=payload.phone,
        password_hash=hash_secret(payload.password),
        is_active=True,
    )
    db.add(user)
    await db.flush()
    await _send_email_verification(db, user)
    await db.commit()
    await db.refresh(user)

    access = create_user_access_token(user.id)
    refresh = create_user_refresh_token(user.id, remember_me=payload.remember_me)
    set_auth_cookies(response, request, access, refresh, remember_me=payload.remember_me)
    return AuthResponse(user=_to_user_out(user), access_token=access, refresh_token=refresh)


@router.post("/forgot-password")
async def forgot_password(
    payload: ForgotPasswordIn,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    """Send a 6-digit password reset code without revealing account existence."""
    ip = get_client_ip(request)
    rate_limiter.check_and_record(f"auth_forgot:{ip}", max_hits=10, window_seconds=900)

    generic_msg = (
        "Se existir uma conta cadastrada com este e-mail, enviaremos um código "
        "de 6 dígitos para redefinir sua senha."
    )
    user = await db.scalar(select(User).where(User.email == payload.email, User.is_active.is_(True)))
    if user is not None:
        now = datetime.now(timezone.utc)
        in_cooldown = (
            user.password_reset_last_sent_at is not None
            and (now - user.password_reset_last_sent_at) < timedelta(seconds=60)
        )
        if not in_cooldown:
            await _send_password_reset_code(db, user)
            await db.commit()

    return {"detail": generic_msg}


@router.post("/reset-password")
async def reset_password(
    payload: ResetPasswordIn,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    """Validate 6-digit reset OTP and update the user's password."""
    ip = get_client_ip(request)
    rate_limiter.check_and_record(f"auth_reset:{ip}", max_hits=15, window_seconds=900)

    user = await db.scalar(select(User).where(User.email == payload.email, User.is_active.is_(True)))
    now = datetime.now(timezone.utc)
    if (
        user is None
        or not user.password_reset_code_hash
        or not user.password_reset_expires_at
        or now > user.password_reset_expires_at
    ):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Código inválido ou expirado.")

    if user.password_reset_attempts >= 5:
        user.password_reset_code_hash = None
        user.password_reset_expires_at = None
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Código expirado por excesso de tentativas. Solicite um novo código.",
        )

    if not verify_secret(user.password_reset_code_hash, payload.code.strip()):
        user.password_reset_attempts += 1
        if user.password_reset_attempts >= 5:
            user.password_reset_code_hash = None
            user.password_reset_expires_at = None
        await db.commit()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Código inválido ou expirado.")

    user.password_hash = hash_secret(payload.new_password)
    user.password_reset_code_hash = None
    user.password_reset_expires_at = None
    user.password_reset_attempts = 0
    if user.email_verified_at is None:
        user.email_verified_at = now
        user.email_verify_code_hash = None
        user.email_verify_expires_at = None
        await _link_verified_participations(db, user)
    await db.commit()
    return {"detail": "Senha redefinida com sucesso! Agora faça login com sua nova senha."}


@router.post("/verify-email", response_model=UserOut)
async def verify_email(
    payload: VerifyEmailIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserOut:
    if user.email_verified_at is not None:
        return _to_user_out(user)
    now = datetime.now(timezone.utc)
    if (
        not user.email_verify_code_hash
        or not user.email_verify_expires_at
        or now > user.email_verify_expires_at
        or not verify_secret(user.email_verify_code_hash, payload.code.strip())
    ):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Código inválido ou expirado.")

    user.email_verified_at = now
    user.email_verify_code_hash = None
    user.email_verify_expires_at = None
    await _link_verified_participations(db, user)
    await db.commit()
    await db.refresh(user)
    return _to_user_out(user)


@router.post("/resend-verification")
async def resend_verification(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    if user.email_verified_at is not None:
        return {"detail": "E-mail já verificado."}
    now = datetime.now(timezone.utc)
    if user.email_verify_last_sent_at and (now - user.email_verify_last_sent_at) < timedelta(seconds=60):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Aguarde 60 segundos antes de solicitar um novo código.",
        )
    await _send_email_verification(db, user)
    await db.commit()
    return {"detail": "Código de verificação reenviado para seu e-mail."}


@router.post("/login", response_model=AuthResponse)
async def login(
    payload: LoginIn,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> AuthResponse:
    ip = get_client_ip(request)
    if rate_limiter.is_limited(f"auth_login:{ip}", max_hits=12, window_seconds=300):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Muitas tentativas de login. Aguarde alguns minutos.",
        )

    user = await db.scalar(select(User).where(User.email == payload.email, User.is_active.is_(True)))
    if user is None or not verify_secret(user.password_hash, payload.password):
        rate_limiter.record(f"auth_login:{ip}", window_seconds=300)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="E-mail ou senha inválidos.")

    access = create_user_access_token(user.id)
    refresh = create_user_refresh_token(user.id, remember_me=payload.remember_me)
    set_auth_cookies(response, request, access, refresh, remember_me=payload.remember_me)
    return AuthResponse(user=_to_user_out(user), access_token=access, refresh_token=refresh)


@router.post("/forgot-password")
async def forgot_password(
    payload: ForgotPasswordIn,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    """Send a 6-digit password reset code without revealing account existence."""
    ip = get_client_ip(request)
    rate_limiter.check_and_record(f"auth_forgot:{ip}", max_hits=10, window_seconds=900)

    generic_msg = (
        "Se existir uma conta cadastrada com este e-mail, enviaremos um código "
        "de 6 dígitos para redefinir sua senha."
    )
    user = await db.scalar(select(User).where(User.email == payload.email, User.is_active.is_(True)))
    if user is not None:
        now = datetime.now(timezone.utc)
        in_cooldown = (
            user.password_reset_last_sent_at is not None
            and (now - user.password_reset_last_sent_at) < timedelta(seconds=60)
        )
        if not in_cooldown:
            await _send_password_reset_code(db, user)
            await db.commit()

    return {"detail": generic_msg}


@router.post("/reset-password")
async def reset_password(
    payload: ResetPasswordIn,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    """Validate 6-digit reset OTP and update the user's password."""
    ip = get_client_ip(request)
    rate_limiter.check_and_record(f"auth_reset:{ip}", max_hits=15, window_seconds=900)

    user = await db.scalar(select(User).where(User.email == payload.email, User.is_active.is_(True)))
    now = datetime.now(timezone.utc)
    if (
        user is None
        or not user.password_reset_code_hash
        or not user.password_reset_expires_at
        or now > user.password_reset_expires_at
    ):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Código inválido ou expirado.")

    if user.password_reset_attempts >= 5:
        user.password_reset_code_hash = None
        user.password_reset_expires_at = None
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Código expirado por excesso de tentativas. Solicite um novo código.",
        )

    if not verify_secret(user.password_reset_code_hash, payload.code.strip()):
        user.password_reset_attempts += 1
        if user.password_reset_attempts >= 5:
            user.password_reset_code_hash = None
            user.password_reset_expires_at = None
        await db.commit()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Código inválido ou expirado.")

    user.password_hash = hash_secret(payload.new_password)
    user.password_reset_code_hash = None
    user.password_reset_expires_at = None
    user.password_reset_attempts = 0
    if user.email_verified_at is None:
        user.email_verified_at = now
        user.email_verify_code_hash = None
        user.email_verify_expires_at = None
        await _link_verified_participations(db, user)
    await db.commit()
    return {"detail": "Senha redefinida com sucesso! Agora faça login com sua nova senha."}


@router.post("/refresh", response_model=AuthResponse)
async def refresh_session(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> AuthResponse:
    body_token = None
    try:
        data = await request.json()
        if isinstance(data, dict):
            body_token = data.get("refresh_token")
    except Exception:
        pass
    token = body_token or request.cookies.get(USER_REFRESH_COOKIE)
    if not token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token ausente.")
    payload = decode_jwt(token, "user_refresh")
    user_id = UUID(payload["sub"])
    remember_me = bool(payload.get("rm", True))
    user = await db.scalar(select(User).where(User.id == user_id, User.is_active.is_(True)))
    if user is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Conta inválida.")

    access = create_user_access_token(user.id)
    new_refresh = create_user_refresh_token(user.id, remember_me=remember_me)
    set_auth_cookies(response, request, access, new_refresh, remember_me=remember_me)
    return AuthResponse(user=_to_user_out(user), access_token=access, refresh_token=new_refresh)


@router.post("/logout")
async def logout(response: Response) -> dict[str, str]:
    clear_auth_cookies(response)
    return {"detail": "Sessão encerrada."}


@router.get("/me", response_model=UserOut)
async def get_me(user: User = Depends(get_current_user)) -> UserOut:
    return _to_user_out(user)


@router.patch("/me", response_model=UserOut)
async def update_me(
    payload: UpdateProfileIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserOut:
    if payload.name is not None:
        user.name = payload.name
    if payload.phone is not None:
        user.phone_e164 = payload.phone
    await db.commit()
    await db.refresh(user)
    return _to_user_out(user)


@router.delete("/me")
async def delete_me(
    payload: DeleteAccountIn,
    response: Response,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    """
    Account deletion & anonymization (Apple App Store & Google Play requirement).
    Preserves draw integrity without touching the immutable `draws` table.
    """
    if not verify_secret(user.password_hash, payload.password):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Senha incorreta.")

    linked_participants = list(
        (await db.scalars(select(Participant).where(Participant.user_id == user.id))).all()
    )
    for p in linked_participants:
        p.user_id = None

    await db.execute(delete(EventOrganizer).where(EventOrganizer.user_id == user.id))

    user.is_active = False
    user.name = "Conta removida"
    user.email = f"deleted-{user.id}@deleted.invalid"
    user.phone_e164 = None
    user.password_hash = hash_secret(generate_otp_6() + str(user.id))
    user.email_verify_code_hash = None
    user.password_reset_code_hash = None
    user.password_reset_expires_at = None
    await db.commit()
    clear_auth_cookies(response)
    return {"detail": "Conta removida e desvinculada com sucesso."}
