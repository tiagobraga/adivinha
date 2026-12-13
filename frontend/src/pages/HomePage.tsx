import React from "react";
import { Link } from "react-router-dom";
import { QuickAccessCodeWidget } from "../components/features/QuickAccessCodeWidget";
import { ComponentBoundary } from "../components/resilience/ComponentBoundary";
import { BauhausCard } from "../components/ui/BauhausCard";
import { BauhausSectionHeader } from "../components/ui/BauhausSectionHeader";
import { GeometricMark } from "../components/ui/GeometricMark";
import { useAuth } from "../context/AuthContext";

export function HomePage() {
  const { user } = useAuth();

  return (
    <div className="bh-stack" style={{ gap: 24 }}>
      <BauhausCard tone="yellow">
        <div className="bh-row-between">
          <div className="bh-stack" style={{ maxWidth: 640, gap: 10 }}>
            <div className="bh-row">
              <GeometricMark size={28} />
              <span className="bh-eyebrow">GESTÃO SIMPLIFICADA DE AMIGO OCULTO</span>
            </div>
            <h1 className="bh-h1">Adivinha?</h1>
            <p style={{ margin: 0, fontSize: "1.08rem", fontWeight: 500 }}>
              Crie amigos ocultos da família ou do trabalho de forma simples e sem demora. Acesso com conta ou com códigos compartilhados.
            </p>
          </div>
          <div className="bh-stack" style={{ gap: 8, minWidth: 210 }}>
            <div className="bh-badge bh-badge--blue">● Acesso via código ou cadastro</div>
            <div className="bh-badge bh-badge--red">■ Sorteio disponível no WhatsApp, e-mail ou App</div>
            <div className="bh-badge">▲ Sem ciclos fechados e página pública do evento</div>
          </div>
        </div>
      </BauhausCard>

      <div className="bh-grid-2 bh-grid-asymmetric">
        <ComponentBoundary title="Entrar com Códigos">
          <QuickAccessCodeWidget />
        </ComponentBoundary>

        <ComponentBoundary title="Organizar um Amigo Oculto">
          <BauhausCard tone="blue">
            <BauhausSectionHeader
              shape="square"
              eyebrow="PARA ORGANIZADORES"
              title="Crie seu Evento em 1 Minuto"
              subtitle="Lista fechada, cadastro aberto, data limite, faixa de valor, dicas, alertas automáticos e Modo Dia da Festa."
            />
            <div className="bh-stack" style={{ gap: 12 }}>
              <ul style={{ margin: 0, paddingLeft: 18, color: "#FFFFFF" }}>
                <li>Mínimo de 4 participantes para garantir sigilo real</li>
                <li>Sorteio individual ou disparado pelo organizador</li>
                <li>Correio Secreto anônimo e lista de desejos estruturada</li>
              </ul>
              <div className="bh-row" style={{ marginTop: 8 }}>
                {user ? (
                  <>
                    <Link to="/criar" className="bh-btn bh-btn--yellow">
                      + Criar Novo Evento
                    </Link>
                    <Link to="/painel" className="bh-btn bh-btn--outline">
                      Meus Eventos
                    </Link>
                  </>
                ) : (
                  <Link to="/entrar" className="bh-btn bh-btn--yellow">
                    Entrar ou Criar Conta →
                  </Link>
                )}
              </div>
            </div>
          </BauhausCard>
        </ComponentBoundary>
      </div>
    </div>
  );
}
