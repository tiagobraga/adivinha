import React from "react";
import { Link } from "react-router-dom";
import { EmailVerificationBannerWidget } from "../features/EmailVerificationBannerWidget";
import { BauhausBottomNav } from "./BauhausBottomNav";
import { BauhausHeader } from "./BauhausHeader";

export function BauhausShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="bh-shell">
      <BauhausHeader />
      <main className="bh-main">
        <EmailVerificationBannerWidget />
        {children}
      </main>
      <footer
        style={{
          maxWidth: 1120,
          width: "100%",
          margin: "0 auto",
          padding: "16px 24px",
          borderTop: "2px solid #121212",
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          gap: 12,
          fontSize: "0.85rem",
        }}
      >
        <span>
          <strong>Adivinha?</strong> — Amigo Oculto
        </span>
        <div className="bh-row">
          <Link to="/sobre">Sobre</Link>
          <Link to="/privacidade">Privacidade</Link>
          <Link to="/termos">Termos de Uso</Link>
        </div>
      </footer>
      <BauhausBottomNav />
    </div>
  );
}
