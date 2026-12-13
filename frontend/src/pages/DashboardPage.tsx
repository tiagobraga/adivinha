import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../api/client";
import type { EventOut } from "../api/types";
import { DeleteEventWidget } from "../components/features/DeleteEventWidget";
import { AsyncStateView } from "../components/resilience/AsyncStateView";
import { ComponentBoundary } from "../components/resilience/ComponentBoundary";
import { useToast } from "../components/resilience/ToastProvider";
import { BauhausAlert } from "../components/ui/BauhausAlert";
import { BauhausBadge } from "../components/ui/BauhausBadge";
import { BauhausButton } from "../components/ui/BauhausButton";
import { BauhausCard } from "../components/ui/BauhausCard";
import { BauhausSectionHeader } from "../components/ui/BauhausSectionHeader";
import { CodeInput4, normalizeCodeChar } from "../components/ui/CodeInput4";
import { PriceRangeTag } from "../components/ui/PriceRangeTag";
import { useAuth } from "../context/AuthContext";
import { formatDateTimeInZone } from "../utils/dates";

export function DashboardPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const [events, setEvents] = useState<EventOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [claimEventCode, setClaimEventCode] = useState("");
  const [claimAccessCode, setClaimAccessCode] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setEvents(await api.listEvents());
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Erro ao carregar eventos.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) {
      void load();
    }
  }, [user, load]);

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.claimParticipant(normalizeCodeChar(claimEventCode), normalizeCodeChar(claimAccessCode));
      setClaimEventCode("");
      setClaimAccessCode("");
      notify("Participação vinculada à sua conta!", "success");
      await load();
    } catch (err) {
      notify(err instanceof ApiError ? err.detail : "Não foi possível vincular.", "error");
    }
  };

  if (!user) {
    return (
      <BauhausAlert tone="info">
        Faça <Link to="/entrar">login</Link> para ver e organizar seus eventos.
      </BauhausAlert>
    );
  }

  return (
    <div className="bh-stack" style={{ gap: 20 }}>
      <BauhausSectionHeader
        shape="circle"
        eyebrow="MEU PAINEL"
        title={`Olá, ${user.name}`}
        actions={
          <Link to="/criar" className="bh-btn bh-btn--primary">
            + Criar Novo Amigo Oculto
          </Link>
        }
      />

      <ComponentBoundary title="Meus Eventos">
        <AsyncStateView
          loading={loading}
          error={error}
          empty={events.length === 0}
          emptyTitle="Você ainda não tem eventos"
          emptyDescription="Crie um amigo oculto novo ou vincule um convite usando seus códigos de 4 dígitos."
          onRetry={load}
        >
          <div className="bh-grid-2">
            {events.map((ev) => (
              <BauhausCard key={ev.id} tone="surface">
                <div className="bh-stack" style={{ gap: 10 }}>
                  <div className="bh-row">
                    {ev.is_event_creator ? (
                      <BauhausBadge tone="red">Organizador (Criador)</BauhausBadge>
                    ) : ev.is_organizer ? (
                      <BauhausBadge tone="red">Organizador</BauhausBadge>
                    ) : null}
                    <BauhausBadge tone="blue">{ev.category}</BauhausBadge>
                    <BauhausBadge tone="yellow">{ev.code}</BauhausBadge>
                    <PriceRangeTag minCents={ev.price_min_cents} maxCents={ev.price_max_cents} />
                  </div>
                  <h3 className="bh-h2">{ev.title}</h3>
                  <div className="bh-help">
                    Data: {formatDateTimeInZone(ev.event_at, ev.timezone)}
                    {ev.location ? ` • Local: ${ev.location}` : ""} •{" "}
                    {ev.drawn_count}/{ev.participant_count} sorteados
                  </div>
                  <div className="bh-row">
                    {ev.is_organizer && (
                      <Link to={`/organizar/${ev.id}`} className="bh-btn bh-btn--primary bh-btn--sm">
                        Gerenciar Evento
                      </Link>
                    )}
                    {ev.my_participant_id && ev.status !== "PUBLIC_REVEALED" && (
                      <Link to={`/e/${ev.code}/p`} className="bh-btn bh-btn--secondary bh-btn--sm">
                        Meu Sorteio & Dicas
                      </Link>
                    )}
                    <Link to={`/e/${ev.code}`} className="bh-btn bh-btn--outline bh-btn--sm">
                      Página Pública
                    </Link>
                    <DeleteEventWidget event={ev} onDeleted={() => void load()} />
                  </div>
                </div>
              </BauhausCard>
            ))}
          </div>
        </AsyncStateView>
      </ComponentBoundary>

      <ComponentBoundary title="Vincular Participação por Código">
        <BauhausCard tone="paper">
          <form onSubmit={handleClaim} className="bh-stack">
            <h3 className="bh-h3">Vincular um convite recebido à minha conta</h3>
            <div className="bh-grid-2">
              <CodeInput4 label="Código do Evento" value={claimEventCode} onChange={setClaimEventCode} />
              <CodeInput4 label="Seu Código" value={claimAccessCode} onChange={setClaimAccessCode} />
            </div>
            <div>
              <BauhausButton type="submit" variant="secondary" size="sm">
                Vincular Participação
              </BauhausButton>
            </div>
          </form>
        </BauhausCard>
      </ComponentBoundary>
    </div>
  );
}
