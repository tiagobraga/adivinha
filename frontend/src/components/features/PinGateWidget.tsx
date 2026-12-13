import React, { useEffect, useState } from "react";
import { api, ApiError } from "../../api/client";
import { BauhausAlert } from "../ui/BauhausAlert";
import { BauhausButton } from "../ui/BauhausButton";
import { BauhausCard } from "../ui/BauhausCard";
import { BauhausCheckbox } from "../ui/BauhausCheckbox";
import { BauhausSectionHeader } from "../ui/BauhausSectionHeader";
import { CodeInput4, normalizeCodeChar } from "../ui/CodeInput4";

interface PinGateWidgetProps {
  eventCode: string;
  initialAccessCode?: string;
  onUnlocked: () => void;
}

export function PinGateWidget({ eventCode, initialAccessCode = "", onUnlocked }: PinGateWidgetProps) {
  const [accessCode, setAccessCode] = useState(normalizeCodeChar(initialAccessCode).slice(0, 4));
  const [rememberDevice, setRememberDevice] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const checkAccessCode = async (codeToCheck: string) => {
    const clean = normalizeCodeChar(codeToCheck);
    if (clean.length !== 4) {
      setError("Informe os 4 caracteres do seu código único.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await api.participantAccess(eventCode, clean, rememberDevice);
      onUnlocked();
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Não foi possível validar o código único.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialAccessCode && normalizeCodeChar(initialAccessCode).length === 4) {
      void checkAccessCode(initialAccessCode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialAccessCode]);

  return (
    <BauhausCard tone="surface">
      <BauhausSectionHeader
        shape="circle"
        eyebrow={`EVENTO ${eventCode}`}
        title="Digite seu código único"
        subtitle="Seu código único de 4 dígitos dá acesso direto ao seu sorteio e às suas dicas."
      />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void checkAccessCode(accessCode);
        }}
        className="bh-stack"
      >
        <CodeInput4 label="Seu Código Único (4 dígitos)" value={accessCode} onChange={setAccessCode} />
        <BauhausCheckbox
          label="Manter acesso salvo neste dispositivo"
          checked={rememberDevice}
          onChange={(e) => setRememberDevice(e.target.checked)}
        />
        {error && <BauhausAlert tone="error">{error}</BauhausAlert>}
        <div>
          <BauhausButton
            type="submit"
            variant="primary"
            loading={loading}
            disabled={normalizeCodeChar(accessCode).length !== 4}
          >
            Entrar →
          </BauhausButton>
        </div>
      </form>
    </BauhausCard>
  );
}
