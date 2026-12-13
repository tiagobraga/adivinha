import React, { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "../../api/client";
import type { PartyState } from "../../api/types";
import { AsyncStateView } from "../resilience/AsyncStateView";
import { useToast } from "../resilience/ToastProvider";
import { BauhausAlert } from "../ui/BauhausAlert";
import { BauhausButton } from "../ui/BauhausButton";
import { BauhausCard } from "../ui/BauhausCard";
import { BauhausProgressBar } from "../ui/BauhausProgressBar";
import { BauhausSectionHeader } from "../ui/BauhausSectionHeader";

export function PartyModeWidget({ eventId }: { eventId: string }) {
  const { notify } = useToast();
  const [state, setState] = useState<PartyState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setState(await api.getPartyState(eventId));
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Erro ao carregar Modo Dia da Festa.");
    } finally {
      setLoading(false);
    }
  }, [eventId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleStart = async () => {
    try {
      setState(await api.startParty(eventId));
      notify("Roda da festa iniciada!", "success");
    } catch (err) {
      notify(err instanceof ApiError ? err.detail : "Erro ao iniciar festa.", "error");
    }
  };

  const handleMark = async (pid: string) => {
    try {
      setState(await api.markParty(eventId, pid));
    } catch (err) {
      notify(err instanceof ApiError ? err.detail : "Erro ao marcar participante.", "error");
    }
  };

  const handleReset = async () => {
    try {
      setState(await api.resetParty(eventId));
    } catch (err) {
      notify(err instanceof ApiError ? err.detail : "Erro ao reiniciar.", "error");
    }
  };

  return (
    <BauhausCard tone="surface">
      <BauhausSectionHeader
        shape="triangle"
        eyebrow="MODO DIA DA FESTA (SEM SPOILERS)"
        title="Roda de Troca de Presentes"
        subtitle="Sorteia quem abre a roda e acompanha cada revelação presencial até fechar o círculo no primeiro participante — sem revelar pares antecipadamente!"
      />

      <AsyncStateView loading={loading} error={error} onRetry={load}>
        {state && (
          <div className="bh-stack">
            {!state.started ? (
              <div>
                <BauhausButton variant="primary" onClick={handleStart}>
                  ▲ Sortear Quem Começa a Roda
                </BauhausButton>
              </div>
            ) : (
              <>
                <BauhausCard tone="yellow">
                  <div className="bh-eyebrow">● ABRE A RODA E RECEBE POR ÚLTIMO</div>
                  <div style={{ fontSize: "1.8rem", fontWeight: 900 }}>{state.starter_name}</div>
                </BauhausCard>

                <BauhausProgressBar
                  current={state.visited_participant_ids.length}
                  total={state.total_participants}
                  label="Presentes revelados na roda"
                />

                {state.completed && (
                  <BauhausAlert tone="success" title="Círculo completo!">
                    Todos entregaram e receberam seus presentes fechando o ciclo único em {state.starter_name}!
                  </BauhausAlert>
                )}

                <div className="bh-stack" style={{ gap: 8 }}>
                  <span className="bh-label">Toque em quem acabou de receber / vai revelar agora:</span>
                  <div className="bh-row">
                    {state.participants.map((p) => {
                      const done = state.visited_participant_ids.includes(p.id);
                      return (
                        <BauhausButton
                          key={p.id}
                          variant={done ? "dark" : "outline"}
                          size="sm"
                          disabled={done}
                          onClick={() => handleMark(p.id)}
                        >
                          {done ? `✓ ${p.display_name}` : p.display_name}
                        </BauhausButton>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <BauhausButton variant="outline" size="sm" onClick={handleReset}>
                    Reiniciar Roda
                  </BauhausButton>
                </div>
              </>
            )}
          </div>
        )}
      </AsyncStateView>
    </BauhausCard>
  );
}
