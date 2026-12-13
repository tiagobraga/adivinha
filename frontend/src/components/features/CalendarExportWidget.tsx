import React from "react";
import { buildAbsoluteUrl } from "../../api/client";

export function CalendarExportWidget({ eventCode }: { eventCode: string }) {
  const href = buildAbsoluteUrl(`/api/public/events/${encodeURIComponent(eventCode)}/calendar.ics`);
  return (
    <a
      href={href}
      download={`adivinha-${eventCode}.ics`}
      className="bh-btn bh-btn--yellow bh-btn--sm"
    >
      ▲ Adicionar ao Calendário (.ics)
    </a>
  );
}
