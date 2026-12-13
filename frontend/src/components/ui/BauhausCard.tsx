import React from "react";

export type CardTone = "surface" | "paper" | "yellow" | "blue" | "red" | "dark";

interface BauhausCardProps extends React.HTMLAttributes<HTMLDivElement> {
  tone?: CardTone;
}

export function BauhausCard({ tone = "surface", className = "", children, ...rest }: BauhausCardProps) {
  const toneClass = tone === "surface" ? "" : `bh-card--${tone}`;
  return (
    <div className={`bh-card ${toneClass} ${className}`.trim()} {...rest}>
      {children}
    </div>
  );
}
