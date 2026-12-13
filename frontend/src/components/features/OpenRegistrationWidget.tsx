import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, ApiError } from "../../api/client";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../resilience/ToastProvider";
import { BauhausAlert } from "../ui/BauhausAlert";
import { BauhausButton } from "../ui/BauhausButton";
import { BauhausCard } from "../ui/BauhausCard";
import { BauhausInput } from "../ui/BauhausInput";
import { BauhausSectionHeader } from "../ui/BauhausSectionHeader";

export function OpenRegistrationWidget({
  eventCode,
  onRegistered,
}: {
  eventCode: string;
  onRegistered: (result: { accessCode: string; displayName: string }) => void;
}) {
  const navigate = useNavigate();
  const { notify } = useToast();
  const { user } = useAuth();

  const [name, setName] = useState(() => user?.name || "");
  const [email, setEmail] = useState(() => user?.email || "");
  const [phone, setPhone] = useState(() => user?.phone_e164 || "");

  useEffect(() => {
    if (!user) return;
    setName((prev) => prev || user.name || "");
    setEmail((prev) => prev || user.email || "");
    setPhone((prev) => prev || user.phone_e164 || "");
  }, [user]);

  const [submitting, setSubmitting] = useState(false);
  const [openingPortal, setOpeningPortal] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdCode, setCreatedCode] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.publicRegister(eventCode, {
        display_name: name,
        email: email.trim() || null,
        phone: phone.trim() || null,
        gift_hints: "",
        clothing_size: null,
        shoe_size: null,
        avoid_gifts: "",
      });
      setCreatedCode(res.access_code);
      notify("Participação confirmada!", "success");
      onRegistered({
        accessCode: res.access_code,
        displayName: res.display_name || name.trim(),
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Não foi possível confirmar sua participação.");
    } finally {
      setSubmitting(false);
    }
  };

  if (createdCode) {
    if (user) {
      return (
        <BauhausCard tone="yellow">
          <div className="bh-stack">
            <div className="bh-eyebrow">● PARTICIPAÇÃO CONFIRMADA</div>
            <h3 className="bh-h2">Você já participa deste evento!</h3>
            <p style={{ margin: 0 }}>
              Como você está conectado na sua conta, não precisa usar código único para acessar
              seu sorteio e suas dicas.
            </p>
            <div className="bh-row">
              <BauhausButton variant="dark" onClick={() => navigate(`/e/${eventCode}/p`)}>
                Ir para minha área e adicionar dicas →
              </BauhausButton>
            </div>
          </div>
        </BauhausCard>
      );
    }
    return (
      <BauhausCard tone="yellow">
        <div className="bh-stack">
          <div className="bh-eyebrow">● PARTICIPAÇÃO CONFIRMADA</div>
          <h3 className="bh-h2">Guarde seu código único de 4 dígitos</h3>
          <p style={{ margin: 0 }}>
            Com o código do evento ({eventCode}) e este código único, você pode voltar quando
            quiser para adicionar ou editar suas dicas de presente e ver quem você tirou:
          </p>
          <div
            className="bh-card bh-mono"
            style={{ fontSize: "2rem", fontWeight: 900, letterSpacing: "0.25em", textAlign: "center" }}
          >
            {createdCode}
          </div>
          <div className="bh-row">
            <BauhausButton
              variant="dark"
              loading={openingPortal}
              onClick={async () => {
                setOpeningPortal(true);
                try {
                  await api.participantAccess(eventCode, createdCode, true);
                  navigate(`/e/${eventCode}/p`);
                } catch {
                  navigate(`/e/${eventCode}/p`, { state: { prefilledAccessCode: createdCode } });
                } finally {
                  setOpeningPortal(false);
                }
              }}
            >
              Ir para minha área e adicionar dicas →
            </BauhausButton>
          </div>
        </div>
      </BauhausCard>
    );
  }

  return (
    <BauhausCard tone="surface">
      <BauhausSectionHeader
        shape="triangle"
        eyebrow="PARTICIPAR DO EVENTO"
        title={user ? "Confirmar participação com sua conta" : "Participar com código único (sem cadastro)"}
        subtitle={
          user
            ? "Confirme seus dados abaixo. Na próxima etapa você poderá adicionar suas dicas de presente."
            : "Apenas seu nome é obrigatório. E-mail e WhatsApp são opcionais — você receberá seu código único de 4 dígitos na tela e poderá voltar quando quiser para editar suas dicas."
        }
      />
      {user && (
        <div style={{ marginBottom: 12 }}>
          <BauhausAlert tone="info">
            Seus dados foram preenchidos com a sua conta ({user.email}). Ao confirmar, você entrará
            direto sem precisar de código único.
          </BauhausAlert>
        </div>
      )}
      <form onSubmit={handleSubmit} className="bh-stack">
        <BauhausInput
          label="Seu Nome"
          required
          minLength={2}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Como todos te conhecem"
        />
        <div className="bh-grid-2">
          <BauhausInput
            label="E-mail (opcional)"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="voce@exemplo.com"
            helpText="Opcional — preencha se quiser receber avisos por e-mail"
          />
          <BauhausInput
            label="WhatsApp (opcional)"
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="(61) 99999-9999"
            helpText="Opcional — preencha se quiser receber avisos pelo WhatsApp"
          />
        </div>
        {error && <BauhausAlert tone="error">{error}</BauhausAlert>}
        <div>
          <BauhausButton type="submit" variant="primary" loading={submitting}>
            {user ? "Confirmar Participação →" : "Gerar meu código único →"}
          </BauhausButton>
        </div>
      </form>
    </BauhausCard>
  );
}
