import React from "react";
import { BauhausBadge } from "./BauhausBadge";

export function formatCurrencyBRL(cents: number): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
}

export function PriceRangeTag({
  minCents,
  maxCents,
}: {
  minCents: number | null;
  maxCents: number | null;
}) {
  let label = "Valor livre";
  if (minCents !== null && maxCents !== null) {
    label = `${formatCurrencyBRL(minCents)} – ${formatCurrencyBRL(maxCents)}`;
  } else if (maxCents !== null) {
    label = `Até ${formatCurrencyBRL(maxCents)}`;
  } else if (minCents !== null) {
    label = `A partir de ${formatCurrencyBRL(minCents)}`;
  }
  return <BauhausBadge tone="yellow">▲ {label}</BauhausBadge>;
}
