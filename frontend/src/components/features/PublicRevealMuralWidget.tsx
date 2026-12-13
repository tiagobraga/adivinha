import React from "react";
import type { PublicEventOut } from "../../api/types";
import { BauhausAlert } from "../ui/BauhausAlert";
import { BauhausBadge } from "../ui/BauhausBadge";
import { BauhausCard } from "../ui/BauhausCard";
import { BauhausSectionHeader } from "../ui/BauhausSectionHeader";
import { CycleGraphSvg } from "./CycleGraphSvg";

export function PublicRevealMuralWidget({ event }: { event: PublicEventOut }) {
  if (!event.public_reveal) return null;
  const { is_complete, chains, entries } = event.public_reveal;

  return (
    <div className="bh-stack" style={{ gap: 20 }}>
      <BauhausCard tone="yellow">
        <BauhausSectionHeader
          shape="circle"
          eyebrow="REVELAÇÃO PÚBLICA (+7 DIAS)"
          title={is_complete ? "Ciclo Completo Revelado!" : "Resultado Público do Evento"}
          subtitle="Os códigos individuais expiraram. Veja quem tirou quem e os pedidos feitos."
        />
        {!is_complete && (
          <BauhausAlert tone="warning">
            Alguns participantes não chegaram a realizar o sorteio antes do encerramento. Exibindo as combinações registradas.
          </BauhausAlert>
        )}
        <CycleGraphSvg chains={chains} isComplete={is_complete} />
      </BauhausCard>

      <div className="bh-grid-2">
        {entries.map((entry, idx) => (
          <BauhausCard key={`${entry.giver_name}-${idx}`} tone="surface">
            <div className="bh-stack" style={{ gap: 8 }}>
              <div className="bh-row-between">
                <span className="bh-badge bh-badge--blue">● {entry.giver_name}</span>
                <span style={{ fontWeight: 900 }}>tirou →</span>
                <span className="bh-badge bh-badge--red">
                  ■ {entry.receiver_name || "Não sorteou"}
                </span>
              </div>

              {entry.gift_hints && (
                <p style={{ margin: 0, fontSize: "0.94rem" }}>
                  <strong>O que havia pedido:</strong> {entry.gift_hints}
                </p>
              )}

              {(entry.clothing_size || entry.shoe_size) && (
                <div className="bh-row">
                  {entry.clothing_size && <BauhausBadge>Roupa: {entry.clothing_size}</BauhausBadge>}
                  {entry.shoe_size && <BauhausBadge>Calçado: {entry.shoe_size}</BauhausBadge>}
                </div>
              )}

              {entry.wishlist_items.length > 0 && (
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: "0.9rem" }}>
                  {entry.wishlist_items.map((w, i) => (
                    <li key={i}>
                      {w.title}
                      {w.url && (
                        <>
                          {" "}
                          <a href={w.url} target="_blank" rel="noopener noreferrer">
                            (link ↗)
                          </a>
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              )}

              {entry.avoid_gifts && (
                <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--red)", fontWeight: 700 }}>
                  Não queria ganhar: {entry.avoid_gifts}
                </p>
              )}
            </div>
          </BauhausCard>
        ))}
      </div>
    </div>
  );
}
