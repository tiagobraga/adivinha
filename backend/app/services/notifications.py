from __future__ import annotations

import logging
from dataclasses import dataclass
from datetime import datetime, timezone
from email.message import EmailMessage
from typing import Protocol
from uuid import UUID
from zoneinfo import ZoneInfo

import aiosmtplib
import httpx
from jinja2 import Environment, select_autoescape
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.models import Draw, Event, EventAlert, NotificationOutbox, Participant, SecretQuestion

logger = logging.getLogger(__name__)

_jinja = Environment(autoescape=select_autoescape(["html", "xml"]))

_EMAIL_TEMPLATE = _jinja.from_string(
    """<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:24px 12px;background-color:#F6F2E9;font-family:'Helvetica Neue',Arial,sans-serif;color:#121212;">
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:560px;margin:0 auto;background:#FFFFFF;border:3px solid #121212;box-shadow:6px 6px 0 #121212;">
    <tr>
      <td style="padding:0;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
          <tr>
            <td width="34%" height="10" style="background:#D92B2B;"></td>
            <td width="33%" height="10" style="background:#F2C116;"></td>
            <td width="33%" height="10" style="background:#1B4D9E;"></td>
          </tr>
        </table>
      </td>
    </tr>
    <tr>
      <td style="padding:24px 24px 12px 24px;">
        <div style="font-size:12px;font-weight:800;letter-spacing:2px;text-transform:uppercase;color:#1B4D9E;margin-bottom:6px;">
          ● ■ ▲ ADIVINHA? — AMIGO OCULTO
        </div>
        <h1 style="margin:0 0 12px 0;font-size:24px;line-height:1.2;font-weight:800;color:#121212;">{{ heading }}</h1>
        {% if event_title %}
        <div style="display:inline-block;background:#F2C116;border:2px solid #121212;padding:4px 10px;font-size:13px;font-weight:700;margin-bottom:16px;">
          {{ event_title }}
        </div>
        {% endif %}
      </td>
    </tr>
    <tr>
      <td style="padding:0 24px 16px 24px;font-size:15px;line-height:1.55;color:#121212;">
        {% for para in paragraphs %}
          <p style="margin:0 0 12px 0;">{{ para }}</p>
        {% endfor %}

        {% if highlight_box %}
        <div style="margin:18px 0;padding:16px;background:#F6F2E9;border:2.5px solid #121212;box-shadow:3px 3px 0 #121212;">
          <div style="font-size:11px;font-weight:800;letter-spacing:1.5px;text-transform:uppercase;color:#D92B2B;margin-bottom:4px;">
            {{ highlight_box.label }}
          </div>
          <div style="font-size:22px;font-weight:900;font-family:'Courier New',monospace;letter-spacing:2px;color:#121212;">
            {{ highlight_box.value }}
          </div>
          {% if highlight_box.subtext %}
          <div style="margin-top:8px;font-size:13px;color:#333333;white-space:pre-line;">{{ highlight_box.subtext }}</div>
          {% endif %}
        </div>
        {% endif %}

        {% if code_pair %}
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:16px 0;">
          <tr>
            <td width="48%" style="background:#1B4D9E;color:#FFFFFF;border:2.5px solid #121212;padding:12px;text-align:center;">
              <div style="font-size:11px;font-weight:700;letter-spacing:1px;text-transform:uppercase;">CÓDIGO DO EVENTO</div>
              <div style="font-size:26px;font-weight:900;font-family:'Courier New',monospace;letter-spacing:4px;margin-top:4px;">{{ code_pair.event_code }}</div>
            </td>
            <td width="4%"></td>
            <td width="48%" style="background:#D92B2B;color:#FFFFFF;border:2.5px solid #121212;padding:12px;text-align:center;">
              <div style="font-size:11px;font-weight:700;letter-spacing:1px;text-transform:uppercase;">SEU CÓDIGO</div>
              <div style="font-size:26px;font-weight:900;font-family:'Courier New',monospace;letter-spacing:4px;margin-top:4px;">{{ code_pair.access_code }}</div>
            </td>
          </tr>
        </table>
        {% endif %}

        {% if cta_url %}
        <div style="margin:20px 0 8px 0;">
          <a href="{{ cta_url }}" style="display:inline-block;background:#121212;color:#FFFFFF;text-decoration:none;font-weight:800;font-size:15px;padding:12px 22px;border:2.5px solid #121212;">
            {{ cta_label or 'Abrir no Adivinha?' }} →
          </a>
        </div>
        {% endif %}
      </td>
    </tr>
    <tr>
      <td style="padding:14px 24px;border-top:2px solid #121212;background:#F6F2E9;font-size:12px;color:#444444;">
        Enviado automaticamente por <strong>Adivinha?</strong> ({{ public_url }}). Guarde seus códigos em local seguro.
      </td>
    </tr>
  </table>
</body>
</html>"""
)


def render_email_html(
    *,
    heading: str,
    paragraphs: list[str],
    event_title: str | None = None,
    highlight_box: dict[str, str] | None = None,
    code_pair: dict[str, str] | None = None,
    cta_url: str | None = None,
    cta_label: str | None = None,
) -> str:
    settings = get_settings()
    return _EMAIL_TEMPLATE.render(
        heading=heading,
        paragraphs=paragraphs,
        event_title=event_title,
        highlight_box=highlight_box,
        code_pair=code_pair,
        cta_url=cta_url,
        cta_label=cta_label,
        public_url=settings.PUBLIC_BASE_URL,
    )


def format_event_dt(dt: datetime, tz_name: str) -> str:
    try:
        local = dt.astimezone(ZoneInfo(tz_name))
    except Exception:
        local = dt.astimezone(timezone.utc)
    return local.strftime("%d/%m/%Y às %H:%M")


def format_wishlist_summary(p: Participant) -> str:
    lines: list[str] = []
    if p.gift_hints and p.gift_hints.strip():
        lines.append(f"Dicas gerais: {p.gift_hints.strip()}")
    if p.wishlist_items:
        lines.append("Sugestões desejadas:")
        for item in p.wishlist_items[:5]:
            title = item.get("title", "")
            url = item.get("url")
            notes = item.get("notes")
            entry = f"• {title}"
            if notes:
                entry += f" ({notes})"
            if url:
                entry += f" — {url}"
            lines.append(entry)
    sizes: list[str] = []
    if p.clothing_size:
        sizes.append(f"Roupa: {p.clothing_size}")
    if p.shoe_size:
        sizes.append(f"Calçado: {p.shoe_size}")
    if sizes:
        lines.append("Tamanhos: " + " | ".join(sizes))
    if p.avoid_gifts and p.avoid_gifts.strip():
        lines.append(f"Prefere NÃO ganhar / Restrições: {p.avoid_gifts.strip()}")
    return "\n".join(lines) if lines else "Ainda não informou dicas de presentes."


async def enqueue_notification(
    db: AsyncSession,
    *,
    idempotency_key: str,
    channel: str,
    recipient: str,
    body_text: str,
    subject: str | None = None,
    body_html: str | None = None,
    priority: int = 2,
    event_id: UUID | None = None,
    participant_id: UUID | None = None,
    alert_id: UUID | None = None,
) -> None:
    now = datetime.now(timezone.utc)
    stmt = (
        pg_insert(NotificationOutbox)
        .values(
            event_id=event_id,
            participant_id=participant_id,
            alert_id=alert_id,
            priority=priority,
            idempotency_key=idempotency_key,
            channel=channel,
            recipient=recipient,
            subject=subject,
            body_text=body_text,
            body_html=body_html,
            status="PENDING",
            attempts=0,
            next_attempt_at=now,
            created_at=now,
        )
        .on_conflict_do_nothing(index_elements=["idempotency_key"])
    )
    await db.execute(stmt)


async def enqueue_for_participant_channels(
    db: AsyncSession,
    participant: Participant,
    *,
    key_prefix: str,
    subject: str,
    body_text: str,
    body_html: str | None,
    priority: int = 2,
    event_id: UUID | None = None,
    alert_id: UUID | None = None,
    channels: list[str] | None = None,
) -> None:
    wanted = set(channels or ["email", "whatsapp", "sms"])
    if "email" in wanted and participant.email:
        await enqueue_notification(
            db,
            idempotency_key=f"{key_prefix}:email",
            channel="email",
            recipient=participant.email,
            subject=subject,
            body_text=body_text,
            body_html=body_html,
            priority=priority,
            event_id=event_id,
            participant_id=participant.id,
            alert_id=alert_id,
        )
    if "whatsapp" in wanted and participant.phone_e164:
        await enqueue_notification(
            db,
            idempotency_key=f"{key_prefix}:whatsapp",
            channel="whatsapp",
            recipient=participant.phone_e164,
            subject=None,
            body_text=body_text,
            body_html=None,
            priority=priority,
            event_id=event_id,
            participant_id=participant.id,
            alert_id=alert_id,
        )
    settings = get_settings()
    if "sms" in wanted and participant.phone_e164 and settings.SMS_PROVIDER != "none":
        await enqueue_notification(
            db,
            idempotency_key=f"{key_prefix}:sms",
            channel="sms",
            recipient=participant.phone_e164,
            subject=None,
            body_text=body_text,
            body_html=None,
            priority=priority,
            event_id=event_id,
            participant_id=participant.id,
            alert_id=alert_id,
        )


async def enqueue_participant_welcome_or_open(
    db: AsyncSession,
    event: Event,
    participant: Participant,
    *,
    reason: str = "open",
    suffix: str = "",
) -> None:
    settings = get_settings()
    portal_url = f"{settings.PUBLIC_BASE_URL.rstrip('/')}/e/{event.code}/p"
    when = format_event_dt(event.event_at, event.timezone)

    if reason == "registered":
        heading = "Inscrição confirmada!"
        intro = (
            f"Olá {participant.display_name}, sua inscrição no amigo oculto \"{event.title}\" "
            f"(data: {when}) foi confirmada."
        )
    elif reason == "forgot":
        heading = "Aqui está seu código de acesso!"
        intro = (
            f"Olá {participant.display_name}, você solicitou o reenvio do seu código de acesso "
            f"para o amigo oculto \"{event.title}\" (data: {when})."
        )
    else:
        heading = "Hora do sorteio no Adivinha?!"
        intro = (
            f"Olá {participant.display_name}, o sorteio do amigo oculto \"{event.title}\" "
            f"(data: {when}) está aberto!"
        )

    body_text = (
        f"{intro}\n\n"
        f"Código do Evento: {event.code}\n"
        f"Seu Código de Participante: {participant.access_code}\n\n"
        f"Acesse com os dois códigos para cadastrar suas dicas e realizar seu sorteio:\n{portal_url}"
    )
    body_html = render_email_html(
        heading=heading,
        event_title=event.title,
        paragraphs=[intro, f"Data do evento: {when}."],
        code_pair={"event_code": event.code, "access_code": participant.access_code},
        cta_url=portal_url,
        cta_label="Acessar meu Amigo Oculto",
    )
    await enqueue_for_participant_channels(
        db,
        participant,
        key_prefix=f"code_{reason}:{participant.id}{suffix}",
        subject=f"[Adivinha?] {event.title} — Seus códigos de acesso",
        body_text=body_text,
        body_html=body_html,
        priority=2,
        event_id=event.id,
    )
    if participant.email or participant.phone_e164:
        participant.code_sent_at = datetime.now(timezone.utc)


async def enqueue_draw_result_notifications(
    db: AsyncSession,
    event: Event,
    giver: Participant,
    receiver: Participant,
    draw: Draw,
    *,
    suffix: str = "",
) -> None:
    settings = get_settings()
    portal_url = f"{settings.PUBLIC_BASE_URL.rstrip('/')}/e/{event.code}/p"
    when = format_event_dt(event.event_at, event.timezone)
    hints_summary = format_wishlist_summary(receiver)

    body_text = (
        f"Olá {giver.display_name}! Seu sorteio em \"{event.title}\" ({when}) foi realizado.\n\n"
        f"Você tirou: {receiver.display_name}\n\n"
        f"{hints_summary}\n\n"
        f"Seus códigos para acessar o app, enviar perguntas anônimas ou atualizar suas próprias dicas:\n"
        f"Código do Evento: {event.code} | Seu Código: {giver.access_code}\n"
        f"Acesse: {portal_url}"
    )
    body_html = render_email_html(
        heading="Seu amigo oculto foi sorteado!",
        event_title=event.title,
        paragraphs=[
            f"Olá {giver.display_name}! O sorteio foi concluído para o evento em {when}.",
        ],
        highlight_box={
            "label": "VOCÊ TIROU",
            "value": receiver.display_name,
            "subtext": hints_summary,
        },
        code_pair={"event_code": event.code, "access_code": giver.access_code},
        cta_url=portal_url,
        cta_label="Ver dicas e Correio Secreto",
    )
    await enqueue_for_participant_channels(
        db,
        giver,
        key_prefix=f"draw_result:{draw.id}{suffix}",
        subject=f"[Adivinha?] Resultado do sorteio — {event.title}",
        body_text=body_text,
        body_html=body_html,
        priority=2,
        event_id=event.id,
    )
    giver.code_sent_at = datetime.now(timezone.utc)


async def enqueue_pin_or_otp_notification(
    db: AsyncSession,
    event: Event,
    participant: Participant,
    *,
    kind: str,
    secret_code: str,
    suffix: str = "",
) -> None:
    settings = get_settings()
    portal_url = f"{settings.PUBLIC_BASE_URL.rstrip('/')}/e/{event.code}/p"
    if kind == "otp":
        heading = "Código de recuperação de PIN"
        label = "CÓDIGO TEMPORÁRIO (VALIDADE 10 MIN)"
        intro = f"Olá {participant.display_name}, use o código abaixo para definir um novo PIN no evento \"{event.title}\":"
        subj = f"[Adivinha?] Código de recuperação — {event.title}"
    else:
        heading = "Seu PIN de acesso foi definido"
        label = "SEU PIN PESSOAL"
        intro = f"Olá {participant.display_name}, o organizador do evento \"{event.title}\" definiu um PIN para o seu acesso:"
        subj = f"[Adivinha?] Seu PIN — {event.title}"

    body_text = (
        f"{intro}\n\n{label}: {secret_code}\n\n"
        f"Código do Evento: {event.code} | Seu Código: {participant.access_code}\n"
        f"Acesse: {portal_url}"
    )
    body_html = render_email_html(
        heading=heading,
        event_title=event.title,
        paragraphs=[intro],
        highlight_box={"label": label, "value": secret_code},
        code_pair={"event_code": event.code, "access_code": participant.access_code},
        cta_url=portal_url,
        cta_label="Acessar evento",
    )
    await enqueue_for_participant_channels(
        db,
        participant,
        key_prefix=f"pin_{kind}:{participant.id}:{suffix}",
        subject=subj,
        body_text=body_text,
        body_html=body_html,
        priority=1,
        event_id=event.id,
    )


async def enqueue_wishlist_updated_notification(
    db: AsyncSession,
    event: Event,
    giver: Participant,
    receiver: Participant,
    bucket_tag: str,
) -> None:
    settings = get_settings()
    portal_url = f"{settings.PUBLIC_BASE_URL.rstrip('/')}/e/{event.code}/p"
    hints_summary = format_wishlist_summary(receiver)

    body_text = (
        f"Olá {giver.display_name}! {receiver.display_name} atualizou as dicas de presente em \"{event.title}\":\n\n"
        f"{hints_summary}\n\n"
        f"Acesse com os códigos {event.code} / {giver.access_code}: {portal_url}"
    )
    body_html = render_email_html(
        heading="Seu amigo oculto atualizou a lista de desejos!",
        event_title=event.title,
        paragraphs=[f"Olá {giver.display_name}, confira as novidades que {receiver.display_name} adicionou:"],
        highlight_box={"label": receiver.display_name, "value": "Lista atualizada", "subtext": hints_summary},
        code_pair={"event_code": event.code, "access_code": giver.access_code},
        cta_url=portal_url,
        cta_label="Ver dicas atualizadas",
    )
    await enqueue_for_participant_channels(
        db,
        giver,
        key_prefix=f"wishlist_upd:{receiver.id}:{bucket_tag}",
        subject=f"[Adivinha?] Novas dicas de presente — {event.title}",
        body_text=body_text,
        body_html=body_html,
        priority=2,
        event_id=event.id,
    )


async def enqueue_secret_mail_notification(
    db: AsyncSession,
    event: Event,
    recipient_participant: Participant,
    question: SecretQuestion,
    *,
    is_answer: bool,
) -> None:
    settings = get_settings()
    portal_url = f"{settings.PUBLIC_BASE_URL.rstrip('/')}/e/{event.code}/p"
    if is_answer:
        heading = "Resposta no Correio Secreto!"
        intro = f"Olá {recipient_participant.display_name}, quem você tirou respondeu sua pergunta anônima em \"{event.title}\":"
        box = {
            "label": "RESPOSTA RECEBIDA",
            "value": question.answer_text or "",
            "subtext": f"Sua pergunta: \"{question.question_text}\"",
        }
        subj = f"[Adivinha?] Resposta no Correio Secreto — {event.title}"
        prefix = f"secret_ans:{question.id}"
    else:
        heading = "Você recebeu uma pergunta anônima!"
        intro = f"Olá {recipient_participant.display_name}, a pessoa que tirou você enviou uma pergunta no Correio Secreto de \"{event.title}\":"
        box = {
            "label": "PERGUNTA ANÔNIMA",
            "value": question.question_text,
            "subtext": "Responda pelo app sem saber quem perguntou.",
        }
        subj = f"[Adivinha?] Nova pergunta anônima — {event.title}"
        prefix = f"secret_ask:{question.id}"

    body_text = (
        f"{intro}\n\n{box['value']}\n\n"
        f"Códigos: {event.code} / {recipient_participant.access_code}\nAcesse: {portal_url}"
    )
    body_html = render_email_html(
        heading=heading,
        event_title=event.title,
        paragraphs=[intro],
        highlight_box=box,
        code_pair={"event_code": event.code, "access_code": recipient_participant.access_code},
        cta_url=portal_url,
        cta_label="Abrir Correio Secreto",
    )
    await enqueue_for_participant_channels(
        db,
        recipient_participant,
        key_prefix=prefix,
        subject=subj,
        body_text=body_text,
        body_html=body_html,
        priority=2,
        event_id=event.id,
    )


async def enqueue_event_alert_notifications(
    db: AsyncSession,
    event: Event,
    alert: EventAlert,
    participants: list[Participant],
) -> None:
    settings = get_settings()
    public_url = f"{settings.PUBLIC_BASE_URL.rstrip('/')}/e/{event.code}"
    when = format_event_dt(event.event_at, event.timezone)

    for p in participants:
        body_text = (
            f"Lembrete de \"{event.title}\" ({when})\n"
            f"{alert.title}\n\n"
            f"{alert.message}\n\n"
            f"Evento: {event.code} | Seu Código: {p.access_code}\n"
            f"Acesse: {public_url}"
        )
        body_html = render_email_html(
            heading=alert.title,
            event_title=event.title,
            paragraphs=[f"Olá {p.display_name},", alert.message, f"Data do evento: {when}."],
            code_pair={"event_code": event.code, "access_code": p.access_code},
            cta_url=public_url,
            cta_label="Ver página do evento",
        )
        await enqueue_for_participant_channels(
            db,
            p,
            key_prefix=f"alert:{alert.id}:{p.id}",
            subject=f"[Adivinha?] {alert.title} — {event.title}",
            body_text=body_text,
            body_html=body_html,
            priority=3,
            event_id=event.id,
            alert_id=alert.id,
            channels=list(alert.channels or ["email", "whatsapp"]),
        )


# ---------------- ADAPTERS ----------------
class DeliveryAdapter(Protocol):
    async def send(self, recipient: str, subject: str | None, body_text: str, body_html: str | None) -> str:
        """Returns 'SENT' or 'SKIPPED', or raises on failure."""


@dataclass
class EmailAdapter:
    async def send(self, recipient: str, subject: str | None, body_text: str, body_html: str | None) -> str:
        settings = get_settings()
        if not settings.SMTP_PASSWORD and settings.SMTP_USERNAME:
            raise RuntimeError("SMTP_PASSWORD não configurado para envio de e-mails.")

        msg = EmailMessage()
        msg["From"] = f"{settings.SMTP_FROM_NAME} <{settings.SMTP_FROM_EMAIL}>"
        msg["To"] = recipient
        msg["Subject"] = subject or "Adivinha? — Amigo Oculto"
        msg.set_content(body_text)
        if body_html:
            msg.add_alternative(body_html, subtype="html")

        await aiosmtplib.send(
            msg,
            hostname=settings.SMTP_HOST,
            port=settings.SMTP_PORT,
            username=settings.SMTP_USERNAME or None,
            password=settings.SMTP_PASSWORD or None,
            use_tls=settings.SMTP_USE_TLS,
            start_tls=settings.SMTP_START_TLS,
            timeout=15,
        )
        return "SENT"


@dataclass
class WhatsAppAdapter:
    async def send(self, recipient: str, subject: str | None, body_text: str, body_html: str | None) -> str:
        settings = get_settings()
        if not settings.EVOLUTION_API_KEY:
            raise RuntimeError("EVOLUTION_API_KEY não configurada.")

        url = (
            f"{settings.EVOLUTION_API_URL.rstrip('/')}"
            f"/message/sendText/{settings.EVOLUTION_INSTANCE}"
        )
        number = recipient.lstrip("+")
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(
                url,
                headers={"apikey": settings.EVOLUTION_API_KEY},
                json={"number": number, "text": body_text},
            )
            if resp.status_code >= 400:
                detail = resp.text[:300]
                raise RuntimeError(f"Evolution API HTTP {resp.status_code}: {detail}")
        return "SENT"


@dataclass
class SmsAdapter:
    async def send(self, recipient: str, subject: str | None, body_text: str, body_html: str | None) -> str:
        settings = get_settings()
        provider = (settings.SMS_PROVIDER or "none").lower()
        if provider == "none":
            return "SKIPPED"
        if provider == "twilio":
            if not (settings.TWILIO_ACCOUNT_SID and settings.TWILIO_AUTH_TOKEN and settings.TWILIO_FROM_NUMBER):
                raise RuntimeError("Credenciais Twilio incompletas.")
            url = f"https://api.twilio.com/2010-04-01/Accounts/{settings.TWILIO_ACCOUNT_SID}/Messages.json"
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.post(
                    url,
                    auth=(settings.TWILIO_ACCOUNT_SID, settings.TWILIO_AUTH_TOKEN),
                    data={
                        "To": recipient,
                        "From": settings.TWILIO_FROM_NUMBER,
                        "Body": body_text[:1500],
                    },
                )
                if resp.status_code >= 400:
                    raise RuntimeError(f"Twilio HTTP {resp.status_code}: {resp.text[:300]}")
            return "SENT"
        if provider == "webhook":
            if not settings.SMS_WEBHOOK_URL:
                raise RuntimeError("SMS_WEBHOOK_URL não configurado.")
            headers = {}
            if settings.SMS_WEBHOOK_TOKEN:
                headers["Authorization"] = f"Bearer {settings.SMS_WEBHOOK_TOKEN}"
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.post(
                    settings.SMS_WEBHOOK_URL,
                    headers=headers,
                    json={"to": recipient, "text": body_text},
                )
                if resp.status_code >= 400:
                    raise RuntimeError(f"SMS Webhook HTTP {resp.status_code}: {resp.text[:300]}")
            return "SENT"
        raise RuntimeError(f"Provedor SMS desconhecido: {provider}")


@dataclass
class AdapterRegistry:
    email: DeliveryAdapter
    whatsapp: DeliveryAdapter
    sms: DeliveryAdapter


def default_adapters() -> AdapterRegistry:
    return AdapterRegistry(
        email=EmailAdapter(),
        whatsapp=WhatsAppAdapter(),
        sms=SmsAdapter(),
    )
