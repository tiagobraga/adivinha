import React from "react";

interface BauhausSectionHeaderProps {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  shape?: "circle" | "square" | "triangle";
  actions?: React.ReactNode;
}

export function BauhausSectionHeader({
  eyebrow,
  title,
  subtitle,
  shape = "square",
  actions,
}: BauhausSectionHeaderProps) {
  const symbol = shape === "circle" ? "●" : shape === "triangle" ? "▲" : "■";

  return (
    <div className="bh-row-between" style={{ marginBottom: 14 }}>
      <div>
        {eyebrow && (
          <div className={`bh-eyebrow bh-eyebrow--${shape}`}>
            <span aria-hidden="true">{symbol}</span> {eyebrow}
          </div>
        )}
        <h2 className="bh-h2">{title}</h2>
        {subtitle && (
          <p className="bh-muted" style={{ margin: "4px 0 0 0", fontSize: "0.92rem" }}>
            {subtitle}
          </p>
        )}
      </div>
      {actions && <div className="bh-row">{actions}</div>}
    </div>
  );
}
