import React, { useEffect, useState } from "react";

export function CountdownTimer({ targetIso, label }: { targetIso: string; label: string }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const diffMs = new Date(targetIso).getTime() - now;
  if (diffMs <= 0) {
    return (
      <span className="bh-badge bh-badge--red">
        ▲ {label}: prazo encerrado
      </span>
    );
  }

  const totalMin = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMin / (60 * 24));
  const hours = Math.floor((totalMin % (60 * 24)) / 60);
  const mins = totalMin % 60;

  const text =
    days > 0 ? `${days}d ${hours}h restantes` : hours > 0 ? `${hours}h ${mins}min restantes` : `${mins}min restantes`;

  return (
    <span className="bh-badge bh-badge--yellow">
      ▲ {label}: {text}
    </span>
  );
}
