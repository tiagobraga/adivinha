import React, { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api, ApiError } from "../api/client";
import type { PublicEventOut } from "../api/types";
import { useAuth } from "../context/AuthContext";
import { CalendarExportWidget } from "../components/features/CalendarExportWidget";
import { EventHeroWidget } from "../components/features/EventHeroWidget";
import { PublicRevealMuralWidget } from "../components/features/PublicRevealMuralWidget";
import { QrShareWidget } from "../components/features/QrShareWidget";
import { AsyncStateView } from "../components/resilience/AsyncStateView";
import { ComponentBoundary } from "../components/resilience/ComponentBoundary";
import { BauhausAlert } from "../components/ui/BauhausAlert";
import { BauhausButton } from "../components/ui/BauhausButton";
import { BauhausCard } from "../components/ui/BauhausCard";
import { normalizeCodeChar } from "../components/ui/CodeInput4";

export function EventPublicPage() {
  const { eventCode = "" } = useParams();
  const navigate = useNavigate();
  const normCode = normalizeCodeChar(eventCode);

  const { user, loading: authLoading } = useAuth();
  const [event, setEvent] = useState<PublicEventOut | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setEvent(await api.getPublicEvent(normCode));
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Evento não encontrado.");
    } finally {
      setLoading(false);
    }
  }, [normCode]);

  useEffect(() => {
    if (authLoading) return;
    void load();
  }, [load, authLoading, user?.id]);

  const isRevealed = Boolean(
    event && (event.is_public_revealed || event.status === "PUBLIC_REVEALED"),
  );

  return (
    <AsyncStateView loading={loading} error={error} onRetry={() => { void load(); }}>
      {event && (
        <div className="bh-stack" style={{ gap: 20 }}>
          <ComponentBoundary title="Resumo do Evento">
            <EventHeroWidget event={event} />
          </ComponentBoundary>

          <div className="bh-row">
            <ComponentBoundary title="Calendário">
              <CalendarExportWidget eventCode={event.code} />
            </ComponentBoundary>
          </div>

          {!isRevealed &&
            (user && (event.is_viewer_participant || event.is_viewer_organizer) ? (
              <ComponentBoundary title="Acesso da sua Conta">
                <BauhausCard tone="yellow">
                  <div className="bh-stack">
                    <div className="bh-eyebrow">
                      Conta conectada • {user.name || user.email}
                    </div>
                    <h2 className="bh-h2">
                      {event.is_viewer_participant && event.is_viewer_organizer
                        ? "Você organiza e participa deste evento!"
                        : event.is_viewer_participant
                          ? "Você já participa deste evento!"
                          : "Você organiza este evento!"}
                    </h2>
                    <p className="bh-help" style={{ margin: 0 }}>
                      Como você está logado na sua conta, não precisa usar código de participante
                      para acessar seu sorteio e suas dicas.
                    </p>
                    <div className="bh-row">
                      {event.is_viewer_participant && (
                        <BauhausButton
                          variant="primary"
                          onClick={() => navigate(`/e/${event.code}/p`)}
                        >
                          Acessar Meu Sorteio & Dicas →
                        </BauhausButton>
                      )}
                      {event.is_viewer_organizer && event.viewer_event_id && (
                        <BauhausButton
                          variant="dark"
                          onClick={() => navigate(`/organizar/${event.viewer_event_id}`)}
                        >
                          Gerenciar Evento →
                        </BauhausButton>
                      )}
                      {event.is_viewer_organizer &&
                        !event.is_viewer_participant &&
                        event.can_register && (
                          <BauhausButton
                            variant="outline"
                            onClick={() => navigate(`/e/${event.code}/participar`)}
                          >
                            Participar do evento →
                          </BauhausButton>
                        )}
                    </div>
                  </div>
                </BauhausCard>
              </ComponentBoundary>
            ) : (
              <ComponentBoundary title="Acesso ao Evento">
                {event.can_register ? (
                  <div className="bh-grid-2">
                    <BauhausCard tone="yellow">
                      <div className="bh-stack" style={{ height: "100%", justifyContent: "space-between" }}>
                        <div className="bh-stack" style={{ gap: 8 }}>
                          <div className="bh-eyebrow">● QUERO PARTICIPAR</div>
                          <h2 className="bh-h2">Participar do evento</h2>
                          <p className="bh-help" style={{ margin: 0 }}>
                            {user
                              ? "Entre na lista usando sua conta conectada."
                              : "Participe com cadastro (login e senha) ou com código único de 4 dígitos (sem cadastro)."}
                          </p>
                        </div>
                        <div>
                          <BauhausButton
                            variant="primary"
                            onClick={() => navigate(`/e/${event.code}/participar`)}
                          >
                            Participar do evento →
                          </BauhausButton>
                        </div>
                      </div>
                    </BauhausCard>

                    <BauhausCard tone="blue">
                      <div className="bh-stack" style={{ height: "100%", justifyContent: "space-between" }}>
                        <div className="bh-stack" style={{ gap: 8 }}>
                          <div className="bh-eyebrow">■ JÁ ESTOU PARTICIPANDO</div>
                          <h2 className="bh-h2" style={{ color: "#FFFFFF" }}>
                            Já estou participando
                          </h2>
                          <p className="bh-help" style={{ color: "#FFFFFF", margin: 0 }}>
                            Entre com seu cadastro (login e senha) ou com seu código único de 4
                            dígitos.
                          </p>
                        </div>
                        <div>
                          <BauhausButton
                            variant="yellow"
                            onClick={() => navigate(`/e/${event.code}/entrar`)}
                          >
                            Já estou participando →
                          </BauhausButton>
                        </div>
                      </div>
                    </BauhausCard>
                  </div>
                ) : (
                  <div className="bh-stack">
                    <BauhausAlert tone="info">
                      {event.registration_mode === "CLOSED_LIST"
                        ? "Este evento usa lista fechada definida pelo organizador."
                        : "O prazo para novas inscrições neste evento já encerrou."}
                    </BauhausAlert>
                    <BauhausCard tone="blue">
                      <div className="bh-stack" style={{ gap: 10 }}>
                        <div className="bh-eyebrow">■ JÁ ESTOU PARTICIPANDO</div>
                        <h2 className="bh-h2" style={{ color: "#FFFFFF" }}>
                          Já estou participando
                        </h2>
                        <p className="bh-help" style={{ color: "#FFFFFF", margin: 0 }}>
                          Entre com seu cadastro (login e senha) ou com seu código único de 4 dígitos.
                        </p>
                        <div>
                          <BauhausButton
                            variant="yellow"
                            onClick={() => navigate(`/e/${event.code}/entrar`)}
                          >
                            Já estou participando →
                          </BauhausButton>
                        </div>
                      </div>
                    </BauhausCard>
                  </div>
                )}
              </ComponentBoundary>
            ))}

          {event.is_public_revealed && (
            <ComponentBoundary title="Mural de Revelação Pública">
              <PublicRevealMuralWidget event={event} />
            </ComponentBoundary>
          )}

          {event.status === "PUBLIC_REVEALED" && event.is_archived && (
            <BauhausAlert tone="info" title="Evento arquivado">
              Os códigos deste evento já expiraram e o organizador optou por manter o mural público oculto.
            </BauhausAlert>
          )}

          <ComponentBoundary title="QR Code e Compartilhamento">
            <QrShareWidget eventCode={event.code} eventTitle={event.title} />
          </ComponentBoundary>
        </div>
      )}
    </AsyncStateView>
  );
}
