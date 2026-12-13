import React from "react";

export type BadgeTone = "neutral" | "red" | "blue" | "yellow" | "green";

export function BauhausBadge({
  tone = "neutral",
  children,
}: {
  tone?: BadgeTone;
  children: React.ReactNode;
}) {
  const toneCls = tone === "neutral" ? "" : `bh-badge--${tone}`;
  return <span className={`bh-badge ${toneCls}`.trim()}>{children}</span>;
}
