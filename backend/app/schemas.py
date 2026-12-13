from __future__ import annotations

from datetime import datetime
from typing import Literal
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator

from app.security import normalize_phone_e164, validate_pin_format, validate_safe_http_url

EventCategory = Literal["FAMILIA", "SERVICO", "AMIGOS", "OUTRO"]
RegistrationMode = Literal["CLOSED_LIST", "OPEN_REGISTRATION"]
NotificationChannel = Literal["email", "whatsapp", "sms"]


def _normalize_email(value: str | None) -> str | None:
    if value is None:
        return None
    v = value.strip().lower()
    return v or None


def _ensure_tz_aware(dt: datetime | None, tz_name: str) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=ZoneInfo(tz_name))
    return dt


class WishlistItemSchema(BaseModel):
    title: str = Field(..., min_length=1, max_length=120)
    url: str | None = Field(default=None, max_length=500)
    notes: str | None = Field(default=None, max_length=240)

    @field_validator("title")
    @classmethod
    def clean_title(cls, v: str) -> str:
        s = v.strip()
        if not s:
            raise ValueError("Título do item é obrigatório.")
        return s

    @field_validator("url")
    @classmethod
    def check_url(cls, v: str | None) -> str | None:
        return validate_safe_http_url(v)

    @field_validator("notes")
    @classmethod
    def clean_notes(cls, v: str | None) -> str | None:
        if v is None:
            return None
        s = v.strip()
        return s or None


# ---------------- AUTH ----------------
class RegisterIn(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    email: EmailStr
    phone: str | None = None
    password: str = Field(..., min_length=8, max_length=128)
    remember_me: bool = True

    @field_validator("name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        return v.strip()

    @field_validator("email")
    @classmethod
    def clean_email(cls, v: EmailStr) -> str:
        return str(v).strip().lower()

    @field_validator("phone")
    @classmethod
    def clean_phone(cls, v: str | None) -> str | None:
        return normalize_phone_e164(v)


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)
    remember_me: bool = True

    @field_validator("email")
    @classmethod
    def clean_email(cls, v: EmailStr) -> str:
        return str(v).strip().lower()


class VerifyEmailIn(BaseModel):
    code: str = Field(..., min_length=6, max_length=6)


class ForgotPasswordIn(BaseModel):
    email: EmailStr

    @field_validator("email")
    @classmethod
    def clean_email(cls, v: EmailStr) -> str:
        return str(v).strip().lower()


class ResetPasswordIn(BaseModel):
    email: EmailStr
    code: str = Field(..., min_length=6, max_length=6)
    new_password: str = Field(..., min_length=8, max_length=128)

    @field_validator("email")
    @classmethod
    def clean_email(cls, v: EmailStr) -> str:
        return str(v).strip().lower()

    @field_validator("code")
    @classmethod
    def clean_code(cls, v: str) -> str:
        return v.strip()


class UpdateProfileIn(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    phone: str | None = None

    @field_validator("name")
    @classmethod
    def clean_name(cls, v: str | None) -> str | None:
        return v.strip() if v is not None else None

    @field_validator("phone")
    @classmethod
    def clean_phone(cls, v: str | None) -> str | None:
        return normalize_phone_e164(v)


class DeleteAccountIn(BaseModel):
    password: str = Field(..., min_length=1, max_length=128)


class UserOut(BaseModel):
    id: UUID
    name: str
    email: str
    email_verified: bool
    phone_e164: str | None
    created_at: datetime


class AuthResponse(BaseModel):
    user: UserOut
    access_token: str
    refresh_token: str


# ---------------- PARTICIPANTS & EVENTS ----------------
class ParticipantCreateIn(BaseModel):
    display_name: str = Field(..., min_length=2, max_length=120)
    email: EmailStr | None = None
    phone: str | None = None
    gift_hints: str = Field(default="", max_length=2000)

    @field_validator("display_name")
    @classmethod
    def clean_display_name(cls, v: str) -> str:
        s = v.strip()
        if len(s) < 2:
            raise ValueError("Nome deve ter pelo menos 2 caracteres.")
        return s

    @field_validator("email")
    @classmethod
    def clean_email(cls, v: EmailStr | None) -> str | None:
        return _normalize_email(str(v) if v is not None else None)

    @field_validator("phone")
    @classmethod
    def clean_phone(cls, v: str | None) -> str | None:
        return normalize_phone_e164(v)


class ParticipantUpdateIn(BaseModel):
    display_name: str | None = Field(default=None, min_length=2, max_length=120)
    email: EmailStr | None = None
    phone: str | None = None

    @field_validator("display_name")
    @classmethod
    def clean_display_name(cls, v: str | None) -> str | None:
        return v.strip() if v is not None else None

    @field_validator("email")
    @classmethod
    def clean_email(cls, v: EmailStr | None) -> str | None:
        return _normalize_email(str(v) if v is not None else None)

    @field_validator("phone")
    @classmethod
    def clean_phone(cls, v: str | None) -> str | None:
        return normalize_phone_e164(v)


class AlertCreateIn(BaseModel):
    title: str = Field(..., min_length=2, max_length=160)
    message: str = Field(..., min_length=2, max_length=2000)
    scheduled_for: datetime
    channels: list[NotificationChannel] = Field(default_factory=lambda: ["email", "whatsapp"], min_length=1)


class EventCreateIn(BaseModel):
    title: str = Field(..., min_length=3, max_length=160)
    location: str = Field(default="", max_length=240)
    description: str = Field(default="", max_length=4000)
    category: EventCategory = "FAMILIA"
    price_min_cents: int | None = Field(default=None, ge=0, le=100_000_000)
    price_max_cents: int | None = Field(default=None, ge=0, le=100_000_000)
    timezone: str = "America/Sao_Paulo"
    event_at: datetime
    registration_mode: RegistrationMode = "CLOSED_LIST"
    registration_closes_at: datetime | None = None
    include_organizer_as_participant: bool = True
    organizer_gift_hints: str = Field(default="", max_length=2000)
    participants: list[ParticipantCreateIn] = Field(default_factory=list, max_length=200)
    alerts: list[AlertCreateIn] = Field(default_factory=list, max_length=20)

    @field_validator("title", "location", "description")
    @classmethod
    def strip_text(cls, v: str) -> str:
        return v.strip()

    @field_validator("timezone")
    @classmethod
    def valid_tz(cls, v: str) -> str:
        try:
            ZoneInfo(v)
        except ZoneInfoNotFoundError as exc:
            raise ValueError(f"Fuso horário inválido: {v}") from exc
        return v

    @model_validator(mode="after")
    def validate_dates_and_prices(self) -> "EventCreateIn":
        self.event_at = _ensure_tz_aware(self.event_at, self.timezone)  # type: ignore[assignment]
        if self.registration_closes_at is not None:
            self.registration_closes_at = _ensure_tz_aware(self.registration_closes_at, self.timezone)
        if self.price_min_cents is not None and self.price_max_cents is not None:
            if self.price_min_cents > self.price_max_cents:
                raise ValueError("Valor mínimo não pode ser maior que o máximo.")
        if self.registration_mode == "OPEN_REGISTRATION":
            if self.registration_closes_at is None:
                raise ValueError("Informe a data e hora limite para novos cadastros.")
            if self.registration_closes_at >= self.event_at:
                raise ValueError("O prazo de cadastro deve ser anterior à data e hora do evento.")
        return self


class EventUpdateIn(BaseModel):
    title: str | None = Field(default=None, min_length=3, max_length=160)
    location: str | None = Field(default=None, max_length=240)
    description: str | None = Field(default=None, max_length=4000)
    category: EventCategory | None = None
    price_min_cents: int | None = Field(default=None, ge=0, le=100_000_000)
    price_max_cents: int | None = Field(default=None, ge=0, le=100_000_000)
    event_at: datetime | None = None
    registration_closes_at: datetime | None = None


class PinManageIn(BaseModel):
    mode: Literal["SET", "GENERATE"] = "SET"
    pin: str | None = None
    notify_participant: bool = True

    @model_validator(mode="after")
    def validate_pin(self) -> "PinManageIn":
        if self.mode == "SET":
            if not self.pin:
                raise ValueError("Informe o PIN de 4 a 6 dígitos.")
            self.pin = validate_pin_format(self.pin)
        return self


class SetParticipantOrganizerIn(BaseModel):
    is_organizer: bool


class ParticipantAdminOut(BaseModel):
    id: UUID
    display_name: str
    email: str | None
    phone_e164: str | None
    access_code: str
    has_pin: bool
    has_drawn: bool
    has_hints: bool
    has_user_account: bool = False
    is_organizer: bool = False
    is_event_creator: bool = False
    code_sent_at: datetime | None
    last_notification_status: str | None = None
    last_notification_error: str | None = None


class AlertOut(BaseModel):
    id: UUID
    title: str
    message: str
    scheduled_for: datetime
    channels: list[str]
    status: str
    dispatched_at: datetime | None


class EventOut(BaseModel):
    id: UUID
    code: str
    organizer_user_id: UUID
    title: str
    location: str = ""
    description: str
    category: str
    price_min_cents: int | None
    price_max_cents: int | None
    currency: str
    timezone: str
    event_at: datetime
    public_reveal_at: datetime
    registration_mode: str
    registration_closes_at: datetime | None
    status: str
    locked_at: datetime | None
    forced_draw_at: datetime | None
    is_archived: bool
    participant_count: int
    drawn_count: int
    is_organizer: bool = False
    is_event_creator: bool = False
    my_participant_id: UUID | None = None
    participants: list[ParticipantAdminOut] | None = None
    alerts: list[AlertOut] | None = None


class CycleNodeOut(BaseModel):
    participant_id: UUID
    display_name: str
    receiver_id: UUID | None = None
    receiver_name: str | None = None
    drawn_by_mode: str | None = None
    drawn_at: datetime | None = None


class AdminDrawsResponse(BaseModel):
    event_id: UUID
    total_participants: int
    drawn_count: int
    is_complete: bool
    revealed: bool
    organizer_also_participates: bool
    chains: list[list[CycleNodeOut]]


class PartyStateOut(BaseModel):
    started: bool = False
    starter_participant_id: UUID | None = None
    starter_name: str | None = None
    visited_participant_ids: list[UUID] = Field(default_factory=list)
    completed: bool = False
    total_participants: int = 0
    participants: list[dict[str, str]] = Field(default_factory=list)


class PartyMarkIn(BaseModel):
    participant_id: UUID


# ---------------- PORTAL DO PARTICIPANTE ----------------
class ParticipantAccessIn(BaseModel):
    event_code: str = Field(..., min_length=4, max_length=12)
    access_code: str = Field(..., min_length=4, max_length=12)
    remember_me: bool = True


class ParticipantAccessOut(BaseModel):
    step: Literal["AUTHENTICATED", "SETUP_PIN", "VERIFY_PIN"]
    step_token: str | None = None
    participant_token: str | None = None
    event_code: str
    participant_name: str
    event_title: str


class PinSetupIn(BaseModel):
    step_token: str
    pin: str
    link_to_account: bool = False
    remember_me: bool = True

    @field_validator("pin")
    @classmethod
    def check_pin(cls, v: str) -> str:
        return validate_pin_format(v)


class PinVerifyIn(BaseModel):
    step_token: str
    pin: str
    remember_me: bool = True

    @field_validator("pin")
    @classmethod
    def check_pin(cls, v: str) -> str:
        return validate_pin_format(v)


class PinRecoverRequestIn(BaseModel):
    event_code: str = Field(..., min_length=4, max_length=12)
    access_code: str = Field(..., min_length=4, max_length=12)


class PinRecoverConfirmIn(BaseModel):
    event_code: str = Field(..., min_length=4, max_length=12)
    access_code: str = Field(..., min_length=4, max_length=12)
    otp: str = Field(..., min_length=6, max_length=6)
    new_pin: str
    remember_me: bool = True

    @field_validator("new_pin")
    @classmethod
    def check_pin(cls, v: str) -> str:
        return validate_pin_format(v)


class ForgotCodeIn(BaseModel):
    event_code: str = Field(..., min_length=4, max_length=12)
    contact: str = Field(..., min_length=4, max_length=255)


class ClaimParticipantIn(BaseModel):
    event_code: str = Field(..., min_length=4, max_length=12)
    access_code: str = Field(..., min_length=4, max_length=12)


class WishlistUpdateIn(BaseModel):
    gift_hints: str = Field(default="", max_length=2000)
    wishlist_items: list[WishlistItemSchema] = Field(default_factory=list, max_length=5)
    clothing_size: str | None = Field(default=None, max_length=40)
    shoe_size: str | None = Field(default=None, max_length=24)
    avoid_gifts: str = Field(default="", max_length=1000)

    @field_validator("clothing_size", "shoe_size")
    @classmethod
    def clean_sizes(cls, v: str | None) -> str | None:
        if v is None:
            return None
        s = v.strip()
        return s or None


class ParticipantMeOut(BaseModel):
    participant_id: UUID
    event_id: UUID
    event_code: str
    event_title: str
    event_location: str = ""
    event_description: str
    event_category: str
    price_min_cents: int | None
    price_max_cents: int | None
    currency: str
    timezone: str
    event_at: datetime
    public_reveal_at: datetime
    event_status: str
    display_name: str
    email: str | None
    phone_e164: str | None
    access_code: str
    gift_hints: str
    wishlist_items: list[WishlistItemSchema]
    clothing_size: str | None
    shoe_size: str | None
    avoid_gifts: str
    has_drawn: bool
    can_draw: bool
    can_edit_hints: bool


class MatchOut(BaseModel):
    receiver_name: str
    gift_hints: str
    wishlist_items: list[WishlistItemSchema]
    clothing_size: str | None
    shoe_size: str | None
    avoid_gifts: str
    drawn_at: datetime
    drawn_by_mode: str


class SecretQuestionAskIn(BaseModel):
    question_text: str = Field(..., min_length=3, max_length=500)

    @field_validator("question_text")
    @classmethod
    def clean_q(cls, v: str) -> str:
        s = v.strip()
        if len(s) < 3:
            raise ValueError("Escreva uma pergunta com pelo menos 3 caracteres.")
        return s


class SecretQuestionAnswerIn(BaseModel):
    answer_text: str = Field(..., min_length=1, max_length=500)

    @field_validator("answer_text")
    @classmethod
    def clean_a(cls, v: str) -> str:
        s = v.strip()
        if not s:
            raise ValueError("A resposta não pode estar vazia.")
        return s


class SecretQuestionOut(BaseModel):
    id: UUID
    question_text: str
    answer_text: str | None
    asked_at: datetime
    answered_at: datetime | None


class SecretMailOut(BaseModel):
    can_ask: bool
    sent_questions: list[SecretQuestionOut]
    received_questions: list[SecretQuestionOut]


# ---------------- PÚBLICO ----------------
class PublicRegisterIn(BaseModel):
    display_name: str = Field(..., min_length=2, max_length=120)
    email: EmailStr | None = None
    phone: str | None = None
    gift_hints: str = Field(default="", max_length=2000)
    wishlist_items: list[WishlistItemSchema] = Field(default_factory=list, max_length=5)
    clothing_size: str | None = Field(default=None, max_length=40)
    shoe_size: str | None = Field(default=None, max_length=24)
    avoid_gifts: str = Field(default="", max_length=1000)

    @field_validator("display_name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        return v.strip()

    @field_validator("email")
    @classmethod
    def clean_email(cls, v: EmailStr | None) -> str | None:
        return _normalize_email(str(v) if v is not None else None)

    @field_validator("phone")
    @classmethod
    def clean_phone(cls, v: str | None) -> str | None:
        return normalize_phone_e164(v)


class PublicRevealEntryOut(BaseModel):
    giver_name: str
    receiver_name: str | None
    drawn_by_mode: str | None
    gift_hints: str
    wishlist_items: list[WishlistItemSchema]
    clothing_size: str | None
    shoe_size: str | None
    avoid_gifts: str


class PublicRevealOut(BaseModel):
    is_complete: bool
    chains: list[list[CycleNodeOut]]
    entries: list[PublicRevealEntryOut]


class PublicEventOut(BaseModel):
    code: str
    title: str
    location: str = ""
    description: str
    category: str
    price_min_cents: int | None
    price_max_cents: int | None
    currency: str
    timezone: str
    event_at: datetime
    public_reveal_at: datetime
    registration_mode: str
    registration_closes_at: datetime | None
    status: str
    can_register: bool
    is_public_revealed: bool
    is_archived: bool
    participant_count: int
    participant_names: list[str]
    public_reveal: PublicRevealOut | None = None
    is_viewer_participant: bool = False
    is_viewer_organizer: bool = False
    viewer_event_id: UUID | None = None


class OutboxEntryOut(BaseModel):
    id: UUID
    participant_id: UUID | None
    participant_name: str | None
    channel: str
    recipient: str
    subject: str | None
    status: str
    attempts: int
    last_error: str | None
    sent_at: datetime | None
    created_at: datetime
