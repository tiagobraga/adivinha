import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, ApiError } from "../api/client";
import type { EventCategory, RegistrationMode } from "../api/types";
import { AlertTemplatesBar } from "../components/features/AlertTemplatesBar";
import { ComponentBoundary } from "../components/resilience/ComponentBoundary";
import { useToast } from "../components/resilience/ToastProvider";
import { BauhausAlert } from "../components/ui/BauhausAlert";
import { BauhausButton } from "../components/ui/BauhausButton";
import { BauhausCard } from "../components/ui/BauhausCard";
import { BauhausCheckbox } from "../components/ui/BauhausCheckbox";
import { BauhausInput } from "../components/ui/BauhausInput";
import { BauhausSectionHeader } from "../components/ui/BauhausSectionHeader";
import { BauhausSelect } from "../components/ui/BauhausSelect";
import { BauhausTextarea } from "../components/ui/BauhausTextarea";
import { CurrencyRangeInput } from "../components/ui/CurrencyRangeInput";
import { DateTimeField } from "../components/ui/DateTimeField";
import { useAuth } from "../context/AuthContext";
import { toLocalDateTimeInputValue } from "../utils/dates";

interface DraftParticipant {
  display_name: string;
  email: string;
  phone: string;
}

interface DraftAlert {
  title: string;
  message: string;
  scheduledForLocal: string;
}

export function CreateEventPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();

  const defaultEventDate = toLocalDateTimeInputValue(new Date(Date.now() + 14 * 24 * 3600 * 1000));
  const defaultCloseDate = toLocalDateTimeInputValue(new Date(Date.now() + 7 * 24 * 3600 * 1000));

  const [title, setTitle] = useState("");
  const [location, setLocation] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<EventCategory>("FAMILIA");
  const [minReais, setMinReais] = useState("50");
  const [maxReais, setMaxReais] = useState("100");
  const [eventLocal, setEventLocal] = useState(defaultEventDate);
  const [regMode, setRegMode] = useState<RegistrationMode>("CLOSED_LIST");
  const [closeLocal, setCloseLocal] = useState(defaultCloseDate);
  const [includeOrg, setIncludeOrg] = useState(true);
  const [orgHints, setOrgHints] = useState("");

  const [participants, setParticipants] = useState<DraftParticipant[]>([]);
  const [pName, setPName] = useState("");
  const [pEmail, setPEmail] = useState("");
  const [pPhone, setPPhone] = useState("");

  const [alerts, setAlerts] = useState<DraftAlert[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!user) {
    return (
      <BauhausAlert tone="warning">
        Entre ou crie uma conta para criar e administrar um amigo oculto.
      </BauhausAlert>
    );
  }

  const deadlineError =
    regMode === "OPEN_REGISTRATION" && closeLocal && eventLocal && new Date(closeLocal) >= new Date(eventLocal)
      ? "A data limite de inscrição deve ser obrigatoriamente anterior à data e hora do evento."
      : null;

  const addDraftParticipant = () => {
    if (pName.trim().length < 2) {
      setError("Informe o nome do participante (mín. 2 caracteres).");
      return;
    }
    setError(null);
    setParticipants((prev) => [
      ...prev,
      { display_name: pName.trim(), email: pEmail.trim(), phone: pPhone.trim() },
    ]);
    setPName("");
    setPEmail("");
    setPPhone("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (deadlineError) {
      setError(deadlineError);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const eventIso = new Date(eventLocal).toISOString();
      const created = await api.createEvent({
        title,
        location,
        description,
        category,
        price_min_cents: minReais ? Math.round(Number(minReais) * 100) : null,
        price_max_cents: maxReais ? Math.round(Number(maxReais) * 100) : null,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Sao_Paulo",
        event_at: eventIso,
        registration_mode: regMode,
        registration_closes_at: regMode === "OPEN_REGISTRATION" ? new Date(closeLocal).toISOString() : null,
        include_organizer_as_participant: includeOrg,
        organizer_gift_hints: orgHints,
        participants: participants.map((p) => ({
          display_name: p.display_name,
          email: p.email || null,
          phone: p.phone || null,
        })),
        alerts: alerts.map((a) => ({
          title: a.title,
          message: a.message,
          scheduled_for: new Date(a.scheduledForLocal).toISOString(),
          channels: ["email", "whatsapp"],
        })),
      });
      notify(`Evento "${created.title}" criado! Código: ${created.code}`, "success");
      navigate(`/organizar/${created.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Não foi possível criar o evento.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bh-stack" style={{ gap: 20 }}>
      <BauhausSectionHeader
        shape="square"
        eyebrow="NOVO EVENTO"
        title="Criar Amigo Oculto"
        subtitle="Configure descrição, faixa de valores, datas e alertas."
      />

      <form onSubmit={handleSubmit} className="bh-stack" style={{ gap: 20 }}>
        <ComponentBoundary title="Dados Básicos">
          <BauhausCard tone="surface">
            <div className="bh-stack">
              <div className="bh-grid-2">
                <BauhausInput
                  label="Nome do Evento"
                  required
                  minLength={3}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex: Amigo Oculto da Família Braga"
                />
                <BauhausSelect
                  label="Categoria"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as EventCategory)}
                  options={[
                    { value: "FAMILIA", label: "Família" },
                    { value: "SERVICO", label: "Serviço / Trabalho" },
                    { value: "AMIGOS", label: "Amigos" },
                    { value: "OUTRO", label: "Outro" },
                  ]}
                />
              </div>

              <BauhausInput
                label="Local do evento (opcional)"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                maxLength={240}
                placeholder="Ex: Casa da Vó Maria, Rua das Flores 120 ou Restaurante Central"
              />

              <BauhausTextarea
                label="Descrição e orientações"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ex: Evento da equipe de tecnologia! Vale chocolates, livros ou itens criativos."
              />

              <CurrencyRangeInput
                minReais={minReais}
                maxReais={maxReais}
                onMinChange={setMinReais}
                onMaxChange={setMaxReais}
              />

              <DateTimeField
                label="Data e hora do evento"
                required
                value={eventLocal}
                onChange={setEventLocal}
                helpText="Os códigos individuais expiram 7 dias após essa data, abrindo o mural público."
              />
            </div>
          </BauhausCard>
        </ComponentBoundary>

        <ComponentBoundary title="Modo de Inscrição">
          <BauhausCard tone="paper">
            <div className="bh-stack">
              <BauhausSelect
                label="Como organizar os participantes?"
                value={regMode}
                onChange={(e) => setRegMode(e.target.value as RegistrationMode)}
                options={[
                  { value: "CLOSED_LIST", label: "Lista Fechada (eu cadastro todo mundo)" },
                  { value: "OPEN_REGISTRATION", label: "Cadastro Aberto (pessoas entram pelo código até a data limite)" },
                ]}
              />

              {regMode === "OPEN_REGISTRATION" && (
                <DateTimeField
                  label="Data e hora limite para novos cadastros"
                  required
                  value={closeLocal}
                  onChange={setCloseLocal}
                  error={deadlineError}
                  helpText="Obrigatoriamente anterior à data e hora do evento."
                />
              )}

              <BauhausCheckbox
                label="Eu também vou participar do sorteio"
                checked={includeOrg}
                onChange={(e) => setIncludeOrg(e.target.checked)}
              />

              {includeOrg && (
                <BauhausInput
                  label="Suas dicas de presentes (opcional)"
                  value={orgHints}
                  onChange={(e) => setOrgHints(e.target.value)}
                  placeholder="Ex: Adoro café e chocolates"
                />
              )}
            </div>
          </BauhausCard>
        </ComponentBoundary>

        <ComponentBoundary title="Participantes Iniciais">
          <BauhausCard tone="surface">
            <BauhausSectionHeader
              shape="circle"
              eyebrow="LISTA INICIAL"
              title={`Participantes pré-cadastrados (${participants.length + (includeOrg ? 1 : 0)})`}
              subtitle="Você pode continuar editando e adicionando pessoas depois no painel do evento."
            />
            <div className="bh-stack">
              <div className="bh-grid-2">
                <BauhausInput label="Nome" value={pName} onChange={(e) => setPName(e.target.value)} placeholder="Nome da pessoa" />
                <BauhausInput label="E-mail (opcional)" type="email" value={pEmail} onChange={(e) => setPEmail(e.target.value)} placeholder="email@exemplo.com" />
              </div>
              <div className="bh-row-between">
                <div style={{ flex: 1, minWidth: 220 }}>
                  <BauhausInput label="WhatsApp / Telefone (opcional)" type="tel" value={pPhone} onChange={(e) => setPPhone(e.target.value)} placeholder="(61) 99999-9999" />
                </div>
                <BauhausButton variant="secondary" size="sm" style={{ marginTop: 22 }} onClick={addDraftParticipant}>
                  + Adicionar na Lista
                </BauhausButton>
              </div>

              {participants.length > 0 && (
                <div className="bh-row">
                  {participants.map((p, idx) => (
                    <span key={idx} className="bh-badge">
                      {p.display_name}
                      {p.email || p.phone ? ` (${p.email || p.phone})` : " (sem contato)"}
                      <button
                        type="button"
                        onClick={() => setParticipants((prev) => prev.filter((_, i) => i !== idx))}
                        style={{ background: "none", border: "none", cursor: "pointer", fontWeight: 900 }}
                        aria-label={`Remover ${p.display_name}`}
                      >
                        ✕
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </BauhausCard>
        </ComponentBoundary>

        <ComponentBoundary title="Alertas com 1 Clique">
          <BauhausCard tone="paper">
            <AlertTemplatesBar
              eventAtIso={new Date(eventLocal).toISOString()}
              onPick={(tpl) => {
                setAlerts((prev) =>
                  prev.some((a) => a.title === tpl.title)
                    ? prev
                    : [...prev, { title: tpl.title, message: tpl.message, scheduledForLocal: tpl.scheduledForLocal }],
                );
              }}
            />
            {alerts.length > 0 && (
              <div className="bh-stack" style={{ marginTop: 12, gap: 6 }}>
                {alerts.map((a, idx) => (
                  <div key={idx} className="bh-badge bh-badge--yellow">
                    {a.title} ({a.scheduledForLocal.replace("T", " ")})
                    <button
                      type="button"
                      onClick={() => setAlerts((prev) => prev.filter((_, i) => i !== idx))}
                      style={{ background: "none", border: "none", cursor: "pointer", fontWeight: 900 }}
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}
          </BauhausCard>
        </ComponentBoundary>

        {error && <BauhausAlert tone="error">{error}</BauhausAlert>}

        <div className="bh-row">
          <BauhausButton type="submit" variant="primary" loading={loading}>
            Criar Evento Adivinha? →
          </BauhausButton>
        </div>
      </form>
    </div>
  );
}
