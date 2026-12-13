import React from "react";

export function BauhausEmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="bh-card bh-card--paper bh-stack" style={{ alignItems: "flex-start" }}>
      <div className="bh-eyebrow" style={{ color: "var(--blue)" }}>
        ● VAZIO
      </div>
      <h3 className="bh-h3">{title}</h3>
      <p className="bh-muted" style={{ margin: 0 }}>
        {description}
      </p>
      {action}
    </div>
  );
}
