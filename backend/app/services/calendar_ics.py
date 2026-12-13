from __future__ import annotations

from datetime import datetime, timedelta, timezone

from app.models import Event


def _escape_ics(value: str) -> str:
    return (
        value.replace("\\", "\\\\")
        .replace(";", "\\;")
        .replace(",", "\\,")
        .replace("\r\n", "\\n")
        .replace("\n", "\\n")
    )


def _format_utc(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime("%Y%m%dT%H%M%SZ")


def _format_price_range(event: Event) -> str:
    def fmt(cents: int) -> str:
        val = cents / 100
        return f"R$ {val:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")

    if event.price_min_cents is not None and event.price_max_cents is not None:
        return f"{fmt(event.price_min_cents)} a {fmt(event.price_max_cents)}"
    if event.price_max_cents is not None:
        return f"Até {fmt(event.price_max_cents)}"
    if event.price_min_cents is not None:
        return f"A partir de {fmt(event.price_min_cents)}"
    return "Livre"


def generate_event_ics(event: Event, public_base_url: str) -> str:
    url = f"{public_base_url.rstrip('/')}/e/{event.code}"
    dt_start = _format_utc(event.event_at)
    dt_end = _format_utc(event.event_at + timedelta(hours=2))
    dt_stamp = _format_utc(datetime.now(timezone.utc))

    desc_parts = [
        f"Adivinha? — Amigo Oculto ({event.category})",
        f"Código do evento: {event.code}",
        f"Faixa de presente: {_format_price_range(event)}",
    ]
    if event.location:
        desc_parts.append(f"Local: {event.location}")
    if event.description:
        desc_parts.append(event.description)
    desc_parts.append(f"Acesse em: {url}")
    description = _escape_ics("\n".join(desc_parts))
    summary = _escape_ics(f"Adivinha?: {event.title}")

    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Curio//Advinha Secret Santa//PT-BR",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        "BEGIN:VEVENT",
        f"UID:advinha-{event.id}@curio.ia.br",
        f"DTSTAMP:{dt_stamp}",
        f"DTSTART:{dt_start}",
        f"DTEND:{dt_end}",
        f"SUMMARY:{summary}",
        *([f"LOCATION:{_escape_ics(event.location)}"] if event.location else []),
        f"DESCRIPTION:{description}",
        f"URL:{url}",
        "BEGIN:VALARM",
        "TRIGGER:-P1D",
        "ACTION:DISPLAY",
        f"DESCRIPTION:{_escape_ics(f'Lembrete: amanhã é o amigo oculto {event.title}!')}",
        "END:VALARM",
        "END:VEVENT",
        "END:VCALENDAR",
    ]
    return "\r\n".join(lines) + "\r\n"
