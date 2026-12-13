import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { BauhausButton } from "../ui/BauhausButton";
import { BauhausCard } from "../ui/BauhausCard";
import { BauhausSectionHeader } from "../ui/BauhausSectionHeader";
import { CodeInput4, normalizeCodeChar } from "../ui/CodeInput4";

export function QuickAccessCodeWidget() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [eventCode, setEventCode] = useState("");
  const [accessCode, setAccessCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const ev = normalizeCodeChar(eventCode);
    const p = normalizeCodeChar(accessCode);
    if (ev.length !== 4) {
      setError("Informe os 4 caracteres do código do evento.");
      return;
    }
    setError(null);
    if (!user && p.length === 4) {
      navigate(`/e/${ev}/p`, { state: { prefilledAccessCode: p } });
    } else {
      navigate(`/e/${ev}`);
    }
  };

  return (
    <BauhausCard tone="surface">
      <BauhausSectionHeader
        shape="circle"
        eyebrow={user ? "ACESSO RÁPIDO" : "ACESSO RÁPIDO SEM SENHA"}
        title={user ? "Acessar um Evento" : "Entrar com Códigos"}
        subtitle={
          user
            ? "Informe apenas o código de 4 dígitos do evento para entrar com sua conta."
            : "Use o código de 4 dígitos do evento (e o seu código pessoal, se já tiver)."
        }
      />
      <form onSubmit={handleSubmit} className="bh-stack">
        <CodeInput4
          label="Código do Evento"
          value={eventCode}
          onChange={setEventCode}
          helpText="Ex: A7K9 — permite ver o evento ou se cadastrar"
        />
        {!user && (
          <CodeInput4
            label="Seu Código de Participante (opcional)"
            value={accessCode}
            onChange={setAccessCode}
            helpText="Preencha para ir direto ao seu sorteio e dicas"
          />
        )}
        {error && (
          <p className="bh-error-text" role="alert">
            {error}
          </p>
        )}
        <div className="bh-row">
          <BauhausButton type="submit" variant="secondary">
            Acessar Evento →
          </BauhausButton>
        </div>
      </form>
    </BauhausCard>
  );
}
