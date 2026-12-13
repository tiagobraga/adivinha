import React, { useState } from "react";
import { api, ApiError } from "../../api/client";
import type { EventOut } from "../../api/types";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../resilience/ToastProvider";
import { BauhausAlert } from "../ui/BauhausAlert";
import { BauhausButton } from "../ui/BauhausButton";
import { BauhausDialog } from "../ui/BauhausDialog";
import { BauhausInput } from "../ui/BauhausInput";

interface DeleteEventWidgetProps {
  event: EventOut;
  onDeleted: () => void;
  size?: "sm" | "md";
}

/** Allows the event creator to permanently delete an event after explicit code confirmation. */
export function DeleteEventWidget({
  event,
  onDeleted,
  size = "sm",
}: DeleteEventWidgetProps) {
  const { user } = useAuth();
  const { notify } = useToast();
  const [open, setOpen] = useState(false);
  const [confirmCode, setConfirmCode] = useState("");
  const [deleting, setDeleting] = useState(false);

  const isCreator = event.is_event_creator ?? (user?.id === event.organizer_user_id);
  if (!isCreator) {
    return null;
  }

  const codeMatches = confirmCode.trim().toUpperCase() === event.code.toUpperCase();

  const handleOpen = () => {
    setConfirmCode("");
    setOpen(true);
  };

  const handleClose = () => {
    if (deleting) return;
    setOpen(false);
    setConfirmCode("");
  };

  const handleDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!codeMatches || deleting) return;
    setDeleting(true);
    try {
      await api.deleteEvent(event.id);
      setOpen(false);
      setConfirmCode("");
      notify("Evento excluído permanentemente.", "info");
      onDeleted();
    } catch (err) {
      notify(err instanceof ApiError ? err.detail : "Não foi possível excluir o evento.", "error");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <BauhausButton
        variant="outline"
        size={size}
        style={{ borderColor: "var(--red)", color: "var(--red)" }}
        onClick={handleOpen}
      >
        Excluir Evento
      </BauhausButton>

      <BauhausDialog
        open={open}
        title="Excluir evento permanentemente?"
        onClose={handleClose}
      >
        <form onSubmit={handleDelete} className="bh-stack">
          <p style={{ margin: 0 }}>
            Esta ação removerá permanentemente o evento <strong>{event.title}</strong> (código{" "}
            <strong className="bh-mono">{event.code}</strong>), junto com{" "}
            <strong>{event.participant_count}</strong> participante(s), alertas e histórico.
          </p>

          {event.drawn_count > 0 && (
            <BauhausAlert tone="warning" title="Sorteio já iniciado">
              Já existem <strong>{event.drawn_count}</strong> sorteio(s) realizado(s) neste evento.
              Ao confirmar, todos os pares, dicas de presentes e perguntas secretas serão perdidos
              definitivamente.
            </BauhausAlert>
          )}

          <BauhausInput
            label={`Digite o código ${event.code} para confirmar`}
            placeholder={event.code}
            maxLength={4}
            value={confirmCode}
            onChange={(e) => setConfirmCode(e.target.value.toUpperCase())}
            autoComplete="off"
          />

          <div className="bh-row" style={{ justifyContent: "flex-end" }}>
            <BauhausButton variant="outline" disabled={deleting} onClick={handleClose}>
              Cancelar
            </BauhausButton>
            <BauhausButton
              type="submit"
              variant="primary"
              loading={deleting}
              disabled={!codeMatches}
            >
              Confirmar Exclusão
            </BauhausButton>
          </div>
        </form>
      </BauhausDialog>
    </>
  );
}
