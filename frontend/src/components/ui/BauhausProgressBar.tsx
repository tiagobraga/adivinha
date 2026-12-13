import React from "react";

export function BauhausProgressBar({
  current,
  total,
  label,
}: {
  current: number;
  total: number;
  label?: string;
}) {
  const pct = total > 0 ? Math.min(100, Math.round((current / total) * 100)) : 0;
  return (
    <div className="bh-stack" style={{ gap: 6 }}>
      {label && (
        <div className="bh-row-between" style={{ fontSize: "0.85rem", fontWeight: 800 }}>
          <span>{label}</span>
          <span className="bh-mono">
            {current}/{total} ({pct}%)
          </span>
        </div>
      )}
      <div
        className="bh-progress-track"
        role="progressbar"
        aria-valuenow={current}
        aria-valuemin={0}
        aria-valuemax={total}
      >
        <div className="bh-progress-fill" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
