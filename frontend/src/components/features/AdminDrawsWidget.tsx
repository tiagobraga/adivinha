import React, { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "../../api/client";
import type { AdminDrawsResponse, EventOut } from "../../api/types";
import { AsyncStateView } from "../resilience/AsyncStateView";
import { BauhausAlert } from "../ui/BauhausAlert";
import { BauhausButton } from "../ui/BauhausButton";
import { BauhausCard } from "../ui/BauhausCard";
import { BauhausDialog } from "../ui/BauhausDialog";
import { BauhausSectionHeader } from "../ui/BauhausSectionHeader";
import { CycleGraphSvg } from "./CycleGraphSvg";

export function AdminDrawsWidget({ event }: { event: EventOut }) {
  const [data, setData] = useState<AdminDrawsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmSpoiler, setConfirmSpoiler] = useState(false);
  const [singleResult, setSingleResult] = useState<{ giver_name: string; receiver_name: string | null } | null>(null);

  const loadSummary = useCallback(async (reveal: boolean) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getAdminDraws(event.id, reveal);
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Erro ao carregar sorteios.");
    } finally {
      setLoading(false);
    }
  }, [event.id]);

  useEffect(() => {
    void loadSummary(false);
  }, [loadSummary]);

  const inspectOne = async (pid: string) => {
    try {
      const res = await api.getSingleAdminDraw(event.id, pid);
      setSingleResult(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Erro ao consultar participante.");
    }
  };

  return (
    <BauhausCard tone="surface">
      <BauhausSectionHeader
        shape="square"
        eyebrow="VISÃO DO ADMINISTRADOR (SOMENTE LEITURA)"
        title="Auditoria do Ciclo Único"
        subtitle="Sorteios são imutáveis. Para evitar spoilers caso você também participe, o grafo completo fica oculto até confirmar."
      />

      <AsyncStateView loading={loading} error={error} onRetry={() => loadSummary(Boolean(data?.revealed))}>
        {data && (
          <div className="bh-stack">
            {!data.revealed ? (
              <div className="bh-stack">
                <BauhausAlert tone={data.organizer_also_participates ? "warning" : "info"}>
                  {data.organizer_also_participates
                    ? "Você também participa deste amigo oculto! Evite abrir o ciclo completo para não estragar sua surpresa."
                    : "O ciclo completo está oculto por padrão."}
                </BauhausAlert>

                <div className="bh-row">
                  <BauhausButton variant="primary" onClick={() => setConfirmSpoiler(true)}>
                    Revelar Todos os Sorteios (Admin)
                  </BauhausButton>
                </div>

                {event.participants && event.participants.length > 0 && (
                  <div className="bh-stack" style={{ gap: 6 }}>
                    <span className="bh-label">Consultar apenas 1 participante (sem ver quem te tirou):</span>
                    <div className="bh-row">
                      {event.participants.map((p) => (
                        <BauhausButton key={p.id} variant="outline" size="sm" onClick={() => inspectOne(p.id)}>
                          Ver quem {p.display_name} tirou
                        </BauhausButton>
                      ))}
                    </div>
                  </div>
                )}

                {singleResult && (
                  <BauhausAlert tone="info" title={`Consulta individual — ${singleResult.giver_name}`}>
                    {singleResult.receiver_name
                      ? `${singleResult.giver_name} tirou ${singleResult.receiver_name}.`
                      : `${singleResult.giver_name} ainda não realizou o sorteio.`}
                  </BauhausAlert>
                )}
              </div>
            ) : (
              <div className="bh-stack">
                <div className="bh-row-between">
                  <strong>
                    {data.is_complete
                      ? "Ciclo único completo verificado"
                      : `${data.drawn_count}/${data.total_participants} sorteios realizados`}
                  </strong>
                  <BauhausButton variant="outline" size="sm" onClick={() => loadSummary(false)}>
                    Ocultar novamente
                  </BauhausButton>
                </div>

                <CycleGraphSvg chains={data.chains} isComplete={data.is_complete} />

                <div className="bh-table-wrap">
                  <table className="bh-table">
                    <thead>
                      <tr>
                        <th>Participante</th>
                        <th>Sorteou</th>
                        <th>Modo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.chains.flat().map((node) => (
                        <tr key={node.participant_id}>
                          <td><strong>{node.display_name}</strong></td>
                          <td>{node.receiver_name || "Aguardando"}</td>
                          <td>{node.drawn_by_mode === "FORCED_BY_ADMIN" ? "Forçado pelo admin" : node.drawn_by_mode === "SELF" ? "Individual" : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </AsyncStateView>

      <BauhausDialog
        open={confirmSpoiler}
        title="Confirmar visualização completa (Spoiler)?"
        onClose={() => setConfirmSpoiler(false)}
        footer={
          <>
            <BauhausButton variant="outline" onClick={() => setConfirmSpoiler(false)}>
              Cancelar
            </BauhausButton>
            <BauhausButton
              variant="primary"
              onClick={() => {
                setConfirmSpoiler(false);
                void loadSummary(true);
              }}
            >
              Mostrar Todos os Pares
            </BauhausButton>
          </>
        }
      >
        <p>
          Isso exibirá quem tirou quem em todo o evento, incluindo quem tirou você (caso participe). Deseja continuar?
        </p>
      </BauhausDialog>
    </BauhausCard>
  );
}
