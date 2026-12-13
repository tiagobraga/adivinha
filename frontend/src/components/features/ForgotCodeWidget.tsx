import React, { useState } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../../api/client";
import { BauhausAlert } from "../ui/BauhausAlert";
import { BauhausButton } from "../ui/BauhausButton";
import { BauhausCard } from "../ui/BauhausCard";
import { BauhausInput } from "../ui/BauhausInput";

export function ForgotCodeWidget({
  eventCode,
  canRegister = false,
}: {
  eventCode: string;
  canRegister?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [contact, setContact] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await api.forgotCode(eventCode, contact);
      setMessage(res.detail);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Não foi possível processar o reenvio.");
    } finally {
      setLoading(false);
    }
  };

  if (!open) {
    return (
      <BauhausButton variant="outline" size="sm" onClick={() => setOpen(true)}>
        Esqueci meu código único
      </BauhausButton>
    );
  }

  return (
    <BauhausCard tone="paper">
      <form onSubmit={handleSubmit} className="bh-stack">
        <h3 className="bh-h3">Reenviar meu código único de 4 dígitos</h3>
        <p className="bh-help" style={{ margin: 0 }}>
          Informe o mesmo e-mail ou WhatsApp usado ao participar deste evento. Se houver contato
          vinculado, enviaremos seu código único de 4 dígitos novamente por e-mail e WhatsApp.
        </p>
        {canRegister && (
          <BauhausAlert tone="info">
            Este evento está com inscrições abertas. Se você ainda não participa, acesse{" "}
            <Link to={`/e/${eventCode}/participar`}>
              <strong>Participar do evento</strong>
            </Link>
            .
          </BauhausAlert>
        )}
        <BauhausInput
          label="E-mail ou WhatsApp cadastrado"
          required
          value={contact}
          onChange={(e) => setContact(e.target.value)}
          placeholder="seu@email.com ou (61) 99999-9999"
        />
        {message && <BauhausAlert tone="success">{message}</BauhausAlert>}
        {error && <BauhausAlert tone="error">{error}</BauhausAlert>}
        <div className="bh-row">
          <BauhausButton type="submit" variant="secondary" size="sm" loading={loading}>
            Reenviar código
          </BauhausButton>
          <BauhausButton variant="outline" size="sm" onClick={() => setOpen(false)}>
            Fechar
          </BauhausButton>
        </div>
      </form>
    </BauhausCard>
  );
}
