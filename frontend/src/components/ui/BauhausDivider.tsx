import React from "react";

export function BauhausDivider() {
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "1fr 48px 1fr",
        alignItems: "center",
        margin: "18px 0",
        gap: 8,
      }}
      aria-hidden="true"
    >
      <div style={{ height: 2.5, background: "var(--ink)" }} />
      <div style={{ display: "flex", justifyContent: "center", gap: 6 }}>
        <span style={{ width: 10, height: 10, borderRadius: "9999px", background: "var(--blue)", border: "1.5px solid #121212" }} />
        <span style={{ width: 10, height: 10, background: "var(--red)", border: "1.5px solid #121212" }} />
        <span style={{ width: 10, height: 10, background: "var(--yellow)", border: "1.5px solid #121212" }} />
      </div>
      <div style={{ height: 2.5, background: "var(--ink)" }} />
    </div>
  );
}
