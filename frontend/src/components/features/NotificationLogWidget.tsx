import React, { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "../../api/client";
import type { OutboxEntry } from "../../api/types";
import { formatDateTimeInZone } from "../../utils/dates";
import { AsyncStateView } from "../resilience/AsyncStateView";
import { BauhausBadge } from "../ui/BauhausBadge";
import { BauhausButton } from "../ui/BauhausButton";
import { BauhausCard } from "../ui/BauhausCard";
import { BauhausSectionHeader } from "../ui/BauhausSectionHeader";

export function NotificationLogWidget({ eventId, timeZone }: { eventId: string; timeZone: string }) {
  const [rows, setRows] = useState<OutboxEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await api.getNotificationsLog(eventId));
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Erro ao carregar histórico.");
    } finally {
      setLoading(false);
    }
  }, [eventId]);

  useEffect(() => {
    void load();
  }, [load]);

  const toneFor = (s: string) =>
    s === "SENT" ? "green" : s === "FAILED" ? "red" : s === "PENDING" ? "yellow" : "neutral";

  return (
    <BauhausCard tone="surface">
      <BauhausSectionHeader
        shape="circle"
        eyebrow="AUDITORIA DE ENVIOS"
        title="Histórico de E-mails / WhatsApp / SMS"
        actions={
          <BauhausButton variant="outline" size="sm" onClick={load}>
            Atualizar
          </BauhausButton>
        }
      />

      <AsyncStateView
        loading={loading}
        error={error}
        empty={rows.length === 0}
        emptyTitle="Nenhuma notificação enfileirada ainda"
        emptyDescription="Os envios aparecerão aqui assim que códigos, sorteios ou alertas forem disparados."
        onRetry={load}
      >
        <div className="bh-table-wrap">
          <table className="bh-table">
            <thead>
              <tr>
                <th>Canal</th>
                <th>Destinatário</th>
                <th>Assunto / Tipo</th>
                <th>Status</th>
                <th>Data</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="bh-mono" style={{ textTransform: "uppercase", fontWeight: 800 }}>
                    {r.channel}
                  </td>
                  <td>
                    <strong>{r.participant_name || r.recipient}</strong>
                    <div className="bh-help">{r.recipient}</div>
                  </td>
                  <td>
                    {r.subject || "Mensagem WhatsApp/SMS"}
                    {r.last_error && <div className="bh-error-text">{r.last_error}</div>}
                  </td>
                  <td>
                    <BauhausBadge tone={toneFor(r.status)}>{r.status}</BauhausBadge>
                  </td>
                  <td style={{ fontSize: "0.82rem" }}>
                    {formatDateTimeInZone(r.sent_at || r.created_at, timeZone)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </AsyncStateView>
    </BauhausCard>
  );
}
