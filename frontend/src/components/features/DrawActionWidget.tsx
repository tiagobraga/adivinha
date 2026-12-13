import React, { useState } from "react";
import { api, ApiError } from "../../api/client";
import type { MatchOut } from "../../api/types";
import { BauhausAlert } from "../ui/BauhausAlert";
import { BauhausButton } from "../ui/BauhausButton";
import { BauhausCard } from "../ui/BauhausCard";
import { BauhausSectionHeader } from "../ui/BauhausSectionHeader";

export function DrawActionWidget({
  eventCode,
  onDrawn,
}: {
  eventCode: string;
  onDrawn: (match: MatchOut) => void;
}) {
  const [drawing, setDrawing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleDraw = async () => {
    setDrawing(true);
    setError(null);
    try {
      const [match] = await Promise.all([
        api.drawMyMatch(eventCode),
        new Promise((r) => window.setTimeout(r, 650)),
      ]);
      onDrawn(match);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Erro ao realizar sorteio.");
    } finally {
      setDrawing(false);
    }
  };

  return (
    <BauhausCard tone="yellow">
      <BauhausSectionHeader
        shape="square"
        eyebrow="SEU MOMENTO"
        title="Sortear meu Amigo Oculto"
        subtitle="O sorteio garante um único ciclo fechado: ninguém fica em grupinhos isolados e ninguém tira a si mesmo."
      />
      <div className="bh-stack" style={{ alignItems: "flex-start" }}>
        {drawing && (
          <div className="bh-row" aria-live="polite">
            <svg width="40" height="40" viewBox="0 0 40 40" className="bh-anim-spin" aria-hidden="true">
              <circle cx="20" cy="20" r="14" fill="#1B4D9E" stroke="#121212" strokeWidth="3" />
              <rect x="13" y="13" width="14" height="14" fill="#D92B2B" stroke="#121212" strokeWidth="2.5" />
            </svg>
            <strong>Embaralhando o ciclo geométrico...</strong>
          </div>
        )}
        {error && <BauhausAlert tone="error">{error}</BauhausAlert>}
        <BauhausButton variant="primary" loading={drawing} onClick={handleDraw}>
          ■ Sortear Agora
        </BauhausButton>
      </div>
    </BauhausCard>
  );
}
