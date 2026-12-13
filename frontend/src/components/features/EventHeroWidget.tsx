import React from "react";
import type { PublicEventOut } from "../../api/types";
import { formatDateTimeInZone } from "../../utils/dates";
import { BauhausBadge } from "../ui/BauhausBadge";
import { BauhausCard } from "../ui/BauhausCard";
import { CountdownTimer } from "../ui/CountdownTimer";
import { PriceRangeTag } from "../ui/PriceRangeTag";

const STATUS_LABELS: Record<string, { label: string; tone: "neutral" | "red" | "blue" | "yellow" | "green" }> = {
  DRAFT: { label: "Preparando lista", tone: "neutral" },
  OPEN_REGISTRATION: { label: "Inscrições abertas", tone: "green" },
  REGISTRATION_CLOSED_INSUFFICIENT: { label: "Inscrições encerradas (< 4 pessoas)", tone: "red" },
  DRAWING: { label: "Sorteio liberado", tone: "blue" },
  DRAWN_COMPLETE: { label: "Todos sorteados", tone: "yellow" },
  PUBLIC_REVEALED: { label: "Mural público (+7 dias)", tone: "yellow" },
};

export function EventHeroWidget({ event }: { event: PublicEventOut }) {
  const st = STATUS_LABELS[event.status] || { label: event.status, tone: "neutral" };

  return (
    <BauhausCard tone="surface">
      <div className="bh-stack">
        <div className="bh-row">
          <BauhausBadge tone="blue">● {event.category}</BauhausBadge>
          <BauhausBadge tone={st.tone}>{st.label}</BauhausBadge>
          <PriceRangeTag minCents={event.price_min_cents} maxCents={event.price_max_cents} />
          <span className="bh-badge bh-mono">CÓDIGO: {event.code}</span>
        </div>

        <h1 className="bh-h1">{event.title}</h1>

        {event.description && (
          <p style={{ margin: 0, whiteSpace: "pre-line", fontSize: "1.05rem" }}>{event.description}</p>
        )}

        <div className="bh-grid-2" style={{ gap: 12 }}>
          <div className="bh-card bh-card--paper bh-stack" style={{ padding: 12, boxShadow: "var(--shadow-sm)", gap: 4 }}>
            <div className="bh-eyebrow" style={{ color: "var(--red)" }}>
              ■ DATA DO EVENTO
            </div>
            <strong>{formatDateTimeInZone(event.event_at, event.timezone)}</strong>
          </div>

          <div className="bh-card bh-card--paper bh-stack" style={{ padding: 12, boxShadow: "var(--shadow-sm)", gap: 4 }}>
            <div className="bh-eyebrow" style={{ color: "var(--blue)" }}>
              ● PARTICIPANTES ({event.participant_count})
            </div>
            <div className="bh-row" style={{ gap: 6 }}>
              {event.participant_names.length > 0 ? (
                event.participant_names.map((name, idx) => (
                  <span key={`${name}-${idx}`} className="bh-badge">
                    {name}
                  </span>
                ))
              ) : (
                <span className="bh-muted">Nenhum inscrito ainda</span>
              )}
            </div>
          </div>
        </div>

        {event.location && (
          <div className="bh-card bh-card--paper bh-stack" style={{ padding: 12, boxShadow: "var(--shadow-sm)", gap: 4 }}>
            <div className="bh-eyebrow" style={{ color: "var(--green)" }}>
              ▲ LOCAL DO EVENTO
            </div>
            <strong>{event.location}</strong>
          </div>
        )}

        {event.can_register && event.registration_closes_at && (
          <div>
            <CountdownTimer targetIso={event.registration_closes_at} label="Inscrições encerram" />
          </div>
        )}
      </div>
    </BauhausCard>
  );
}
