import React, { useState } from "react";
import { api, ApiError } from "../../api/client";
import type { EventOut } from "../../api/types";
import { useToast } from "../resilience/ToastProvider";
import { BauhausAlert } from "../ui/BauhausAlert";
import { BauhausButton } from "../ui/BauhausButton";
import { BauhausCard } from "../ui/BauhausCard";
import { BauhausDialog } from "../ui/BauhausDialog";
import { BauhausProgressBar } from "../ui/BauhausProgressBar";
import { BauhausSectionHeader } from "../ui/BauhausSectionHeader";

export function EventLifecycleControlsWidget({
  event,
  onUpdated,
}: {
  event: EventOut;
  onUpdated: (next: EventOut) => void;
}) {
  const { notify } = useToast();
  const [confirmMode, setConfirmMode] = useState<"lock" | "force" | null>(null);
  const [loading, setLoading] = useState(false);

  const hasEnough = event.participant_count >= 4;
  const canLock = ["DRAFT", "OPEN_REGISTRATION", "REGISTRATION_CLOSED_INSUFFICIENT"].includes(event.status);
  const canForce = event.status !== "DRAWN_COMPLETE" && event.status !== "PUBLIC_REVEALED";
  const pendingCount = Math.max(0, event.participant_count - event.drawn_count);

  const runAction = async () => {
    if (!confirmMode) return;
    setLoading(true);
    try {
      const next =
        confirmMode === "lock" ? await api.lockAndOpenDraw(event.id) : await api.forceDrawAll(event.id);
      onUpdated(next);
      setConfirmMode(null);
      notify(
        confirmMode === "lock"
          ? "Lista fechada e códigos enviados para sorteio!"
          : "Sorteio completo realizado e notificações enfileiradas!",
        "success",
      );
    } catch (err) {
      notify(err instanceof ApiError ? err.detail : "Não foi possível concluir a ação.", "error");
    } finally {
      setLoading(false);
    }
  };

  const handleRemindPending = async () => {
    setLoading(true);
    try {
      const res = await api.remindPending(event.id);
      notify(`Lembrete enfileirado para ${res.reminded_count} participante(s).`, "success");
    } catch (err) {
      notify(err instanceof ApiError ? err.detail : "Erro ao lembrar pendentes.", "error");
    } finally {
      setLoading(false);
    }
  };

  const handleToggleArchive = async () => {
    try {
      const next = await api.toggleArchive(event.id);
      onUpdated(next);
      notify(next.is_archived ? "Mural público ocultado." : "Mural público visível após +7 dias.", "info");
    } catch (err) {
      notify(err instanceof ApiError ? err.detail : "Erro ao alterar visibilidade.", "error");
    }
  };

  return (
    <BauhausCard tone="paper">
      <BauhausSectionHeader
        shape="square"
        eyebrow="CONTROLE DO SORTEIO"
        title="Andamento e Ações"
        subtitle="Uma vez sorteado, nenhum par pode ser alterado ou excluído."
      />

      <div className="bh-stack">
        <BauhausProgressBar
          current={event.drawn_count}
          total={event.participant_count}
          label="Participantes que já sortearam"
        />

        {!hasEnough && (
          <BauhausAlert tone="warning" title="Mínimo de 4 participantes">
            Adicione pelo menos {4 - event.participant_count} pessoa(s) para garantir o sigilo matemático do ciclo único.
          </BauhausAlert>
        )}

        <div className="bh-row">
          {canLock && (
            <BauhausButton variant="secondary" disabled={!hasEnough} onClick={() => setConfirmMode("lock")}>
              Fechar Lista e Liberar Sorteio Individual
            </BauhausButton>
          )}

          {canForce && (
            <BauhausButton variant="primary" disabled={!hasEnough} onClick={() => setConfirmMode("force")}>
              Forçar Sorteio de Todos
            </BauhausButton>
          )}

          {event.status === "DRAWING" && pendingCount > 0 && (
            <BauhausButton variant="yellow" loading={loading} onClick={handleRemindPending}>
              Lembrar {pendingCount} Pendente(s)
            </BauhausButton>
          )}

          <BauhausButton variant="outline" size="sm" onClick={handleToggleArchive}>
            {event.is_archived ? "Reativar Mural (+7d)" : "Ocultar Mural (+7d)"}
          </BauhausButton>
        </div>
      </div>

      <BauhausDialog
        open={confirmMode !== null}
        title={confirmMode === "lock" ? "Fechar lista e liberar sorteio?" : "Forçar sorteio de todos?"}
        onClose={() => setConfirmMode(null)}
        footer={
          <>
            <BauhausButton variant="outline" onClick={() => setConfirmMode(null)}>
              Cancelar
            </BauhausButton>
            <BauhausButton variant="primary" loading={loading} onClick={runAction}>
              Confirmar
            </BauhausButton>
          </>
        }
      >
        {confirmMode === "lock" ? (
          <p>
            A lista será travada com {event.participant_count} participantes e cada pessoa receberá seu código para sortear seu amigo oculto no app.
          </p>
        ) : (
          <p>
            Todos os participantes que ainda não sortearam terão seus pares sorteados agora em um ciclo único imutável, e receberão e-mail/WhatsApp com o resultado. Sorteios já realizados antes permanecem intactos.
          </p>
        )}
      </BauhausDialog>
    </BauhausCard>
  );
}
