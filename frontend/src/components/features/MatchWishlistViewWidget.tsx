import React from "react";
import type { MatchOut } from "../../api/types";
import { BauhausAlert } from "../ui/BauhausAlert";
import { BauhausBadge } from "../ui/BauhausBadge";

export function MatchWishlistViewWidget({ match }: { match: MatchOut }) {
  const hasAnything =
    Boolean(match.gift_hints.trim()) ||
    match.wishlist_items.length > 0 ||
    Boolean(match.clothing_size) ||
    Boolean(match.shoe_size) ||
    Boolean(match.avoid_gifts.trim());

  if (!hasAnything) {
    return (
      <p style={{ margin: 0, fontWeight: 600 }}>
        Esta pessoa ainda não preencheu dicas de presente. Você pode enviar uma pergunta anônima pelo Correio Secreto abaixo!
      </p>
    );
  }

  return (
    <div className="bh-stack" style={{ gap: 10 }}>
      {match.gift_hints.trim() && (
        <div>
          <div className="bh-eyebrow">● DICAS E GOSTOS</div>
          <p style={{ margin: "4px 0 0 0", whiteSpace: "pre-line", fontWeight: 600 }}>
            {match.gift_hints}
          </p>
        </div>
      )}

      {(match.clothing_size || match.shoe_size) && (
        <div className="bh-row">
          {match.clothing_size && <BauhausBadge>Roupa: {match.clothing_size}</BauhausBadge>}
          {match.shoe_size && <BauhausBadge>Calçado: {match.shoe_size}</BauhausBadge>}
        </div>
      )}

      {match.wishlist_items.length > 0 && (
        <div>
          <div className="bh-eyebrow">▲ SUGESTÕES DE PRESENTE</div>
          <ul style={{ margin: "6px 0 0 0", paddingLeft: 18 }}>
            {match.wishlist_items.map((item, idx) => (
              <li key={idx} style={{ marginBottom: 4 }}>
                <strong>{item.title}</strong>
                {item.notes ? ` — ${item.notes}` : ""}
                {item.url && (
                  <>
                    {" "}
                    <a href={item.url} target="_blank" rel="noopener noreferrer">
                      Ver link ↗
                    </a>
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {match.avoid_gifts.trim() && (
        <BauhausAlert tone="error" title="■ Prefere NÃO ganhar / Restrições">
          {match.avoid_gifts}
        </BauhausAlert>
      )}
    </div>
  );
}
