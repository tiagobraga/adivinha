import React from "react";

export function BauhausSkeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className="bh-stack" aria-busy="true" aria-label="Carregando conteúdo">
      {Array.from({ length: lines }).map((_, idx) => (
        <div
          key={idx}
          className="bh-skeleton"
          style={{ height: idx === 0 ? 28 : 18, width: idx === lines - 1 ? "65%" : "100%" }}
        />
      ))}
    </div>
  );
}
