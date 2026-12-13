import React, { useState } from "react";
import { api, ApiError } from "../../api/client";
import type { EventOut } from "../../api/types";
import { formatDateTimeInZone } from "../../utils/dates";
import { useToast } from "../resilience/ToastProvider";
import { BauhausBadge } from "../ui/BauhausBadge";
import { BauhausButton } from "../ui/BauhausButton";
import { BauhausCard } from "../ui/BauhausCard";
import { BauhausCheckbox } from "../ui/BauhausCheckbox";
import { BauhausInput } from "../ui/BauhausInput";
import { BauhausSectionHeader } from "../ui/BauhausSectionHeader";
import { BauhausTextarea } from "../ui/BauhausTextarea";
import { DateTimeField } from "../ui/DateTimeField";
import { AlertTemplatesBar } from "./AlertTemplatesBar";

export function AlertManagerWidget({
  event,
  onChanged,
}: {
  event: EventOut;
  onChanged: () => void;
}) {
  const { notify } = useToast();
  const alerts = event.alerts || [];

  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [scheduledLocal, setScheduledLocal] = useState("");
  const [useEmail, setUseEmail] = useState(true);
  const [useWhatsApp, setUseWhatsApp] = useState(true);
  const [useSms, setUseSms] = useState(false);
  const [creating, setCreating] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const channels: string[] = [];
    if (useEmail) channels.push("email");
    if (useWhatsApp) channels.push("whatsapp");
    if (useSms) channels.push("sms");
    if (channels.length === 0) {
      notify("Selecione pelo menos um canal de envio.", "error");
      return;
    }
    setCreating(true);
    try {
      await api.createAlert(event.id, {
        title,
        message,
        scheduled_for: new Date(scheduledLocal).toISOString(),
        channels,
      });
      setTitle("");
      setMessage("");
      setScheduledLocal("");
      notify("Alerta agendado!", "success");
      onChanged();
    } catch (err) {
      notify(err instanceof ApiError ? err.detail : "Erro ao agendar alerta.", "error");
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (alertId: string) => {
    try {
      await api.deleteAlert(event.id, alertId);
      notify("Alerta cancelado.", "info");
      onChanged();
    } catch (err) {
      notify(err instanceof ApiError ? err.detail : "Erro ao cancelar alerta.", "error");
    }
  };

  return (
    <BauhausCard tone="surface">
      <BauhausSectionHeader
        shape="triangle"
        eyebrow="LEMBRETES AUTOMÁTICOS"
        title="Alertas Agendados"
        subtitle="Programe avisos para todos os participantes por E-mail, WhatsApp ou SMS."
      />

      <div className="bh-stack">
        <AlertTemplatesBar
          eventAtIso={event.event_at}
          onPick={(tpl) => {
            setTitle(tpl.title);
            setMessage(tpl.message);
            setScheduledLocal(tpl.scheduledForLocal);
          }}
        />

        <form onSubmit={handleCreate} className="bh-card bh-card--paper bh-stack" style={{ padding: 14, boxShadow: "var(--shadow-sm)" }}>
          <div className="bh-grid-2">
            <BauhausInput label="Título do Alerta" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex: Lembrete da confraternização" />
            <DateTimeField label="Data e hora do disparo" required value={scheduledLocal} onChange={setScheduledLocal} />
          </div>
          <BauhausTextarea label="Mensagem" required value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Texto enviado aos participantes..." />
          <div className="bh-row">
            <BauhausCheckbox label="E-mail" checked={useEmail} onChange={(e) => setUseEmail(e.target.checked)} />
            <BauhausCheckbox label="WhatsApp" checked={useWhatsApp} onChange={(e) => setUseWhatsApp(e.target.checked)} />
            <BauhausCheckbox label="SMS (se ativo)" checked={useSms} onChange={(e) => setUseSms(e.target.checked)} />
          </div>
          <div>
            <BauhausButton type="submit" variant="secondary" size="sm" loading={creating}>
              Agendar Alerta
            </BauhausButton>
          </div>
        </form>

        {alerts.length > 0 && (
          <div className="bh-stack" style={{ gap: 8 }}>
            {alerts.map((a) => (
              <div key={a.id} className="bh-card bh-card--paper bh-row-between" style={{ padding: 12, boxShadow: "var(--shadow-sm)" }}>
                <div>
                  <strong>{a.title}</strong>
                  <div className="bh-help">
                    {formatDateTimeInZone(a.scheduled_for, event.timezone)} • Canais: {a.channels.join(", ")}
                  </div>
                </div>
                <div className="bh-row">
                  <BauhausBadge tone={a.status === "DISPATCHED" ? "green" : "yellow"}>
                    {a.status === "DISPATCHED" ? "Enviado" : "Agendado"}
                  </BauhausBadge>
                  {a.status === "PENDING" && (
                    <BauhausButton variant="outline" size="sm" onClick={() => handleDelete(a.id)}>
                      Cancelar
                    </BauhausButton>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </BauhausCard>
  );
}
