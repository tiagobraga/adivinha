import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, ApiError } from "../api/client";
import type { EventOut } from "../api/types";
import { AdminDrawsWidget } from "../components/features/AdminDrawsWidget";
import { AlertManagerWidget } from "../components/features/AlertManagerWidget";
import { CalendarExportWidget } from "../components/features/CalendarExportWidget";
import { DeleteEventWidget } from "../components/features/DeleteEventWidget";
import { EventLifecycleControlsWidget } from "../components/features/EventLifecycleControlsWidget";
import { NotificationLogWidget } from "../components/features/NotificationLogWidget";
import { ParticipantManagerWidget } from "../components/features/ParticipantManagerWidget";
import { PartyModeWidget } from "../components/features/PartyModeWidget";
import { QrShareWidget } from "../components/features/QrShareWidget";
import { AsyncStateView } from "../components/resilience/AsyncStateView";
import { ComponentBoundary } from "../components/resilience/ComponentBoundary";
import { useToast } from "../components/resilience/ToastProvider";
import { BauhausBadge } from "../components/ui/BauhausBadge";
import { BauhausButton } from "../components/ui/BauhausButton";
import { BauhausCard } from "../components/ui/BauhausCard";
import { BauhausDialog } from "../components/ui/BauhausDialog";
import { BauhausInput } from "../components/ui/BauhausInput";
import { BauhausTabs } from "../components/ui/BauhausTabs";
import { BauhausTextarea } from "../components/ui/BauhausTextarea";
import { DateTimeField } from "../components/ui/DateTimeField";
import { PriceRangeTag } from "../components/ui/PriceRangeTag";
import { formatDateTimeInZone, toLocalDateTimeInputValue } from "../utils/dates";

export function OrganizerEventPage() {
  const { eventId = "" } = useParams();
  const navigate = useNavigate();
  const { notify } = useToast();

  const [event, setEvent] = useState<EventOut | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"participantes" | "alertas" | "festa" | "admin">("participantes");

  // Edit event modal
  const [editOpen, setEditOpen] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editLocation, setEditLocation] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editEventLocal, setEditEventLocal] = useState("");
  const [editCloseLocal, setEditCloseLocal] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setEvent(await api.getEvent(eventId));
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Erro ao carregar evento.");
    } finally {
      setLoading(false);
    }
  }, [eventId]);

  useEffect(() => {
    void load();
  }, [load]);

  const openEditModal = () => {
    if (!event) return;
    setEditTitle(event.title);
    setEditLocation(event.location || "");
    setEditDesc(event.description);
    setEditEventLocal(toLocalDateTimeInputValue(new Date(event.event_at)));
    setEditCloseLocal(
      event.registration_closes_at ? toLocalDateTimeInputValue(new Date(event.registration_closes_at)) : "",
    );
    setEditOpen(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!event) return;
    setSavingEdit(true);
    try {
      const updated = await api.updateEvent(event.id, {
        title: editTitle,
        location: editLocation,
        description: editDesc,
        event_at: new Date(editEventLocal).toISOString(),
        registration_closes_at: editCloseLocal ? new Date(editCloseLocal).toISOString() : null,
      });
      setEvent(updated);
      setEditOpen(false);
      notify("Evento atualizado!", "success");
    } catch (err) {
      notify(err instanceof ApiError ? err.detail : "Erro ao atualizar evento.", "error");
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <AsyncStateView loading={loading} error={error} onRetry={load}>
      {event && (
        <div className="bh-stack" style={{ gap: 20 }}>
          <ComponentBoundary title="Resumo do Organizador">
            <BauhausCard tone="surface">
              <div className="bh-stack" style={{ gap: 10 }}>
                <div className="bh-row">
                  <BauhausBadge tone="blue">{event.category}</BauhausBadge>
                  <BauhausBadge tone="yellow">CÓDIGO: {event.code}</BauhausBadge>
                  <PriceRangeTag minCents={event.price_min_cents} maxCents={event.price_max_cents} />
                </div>
                <div className="bh-row-between">
                  <h1 className="bh-h1">{event.title}</h1>
                  <div className="bh-row">
                    <BauhausButton variant="outline" size="sm" onClick={openEditModal}>
                      Editar Dados / Prazos
                    </BauhausButton>
                    <CalendarExportWidget eventCode={event.code} />
                    <Link to={`/e/${event.code}`} className="bh-btn bh-btn--outline bh-btn--sm">
                      Página Pública
                    </Link>
                    {event.my_participant_id && event.status !== "PUBLIC_REVEALED" && (
                      <Link to={`/e/${event.code}/p`} className="bh-btn bh-btn--secondary bh-btn--sm">
                        Meu Sorteio
                      </Link>
                    )}
                    <DeleteEventWidget
                      event={event}
                      onDeleted={() => navigate("/painel", { replace: true })}
                    />
                  </div>
                </div>
                <div className="bh-help">
                  Evento em: <strong>{formatDateTimeInZone(event.event_at, event.timezone)}</strong>
                  {event.location ? (
                    <>
                      {" "}• Local: <strong>{event.location}</strong>
                    </>
                  ) : null}{" "}
                  • Revelação pública em:{" "}
                  <strong>{formatDateTimeInZone(event.public_reveal_at, event.timezone)}</strong>
                </div>
              </div>
            </BauhausCard>
          </ComponentBoundary>

          <BauhausTabs
            activeId={tab}
            onSelect={(id) => setTab(id as "participantes" | "alertas" | "festa" | "admin")}
            tabs={[
              { id: "participantes", label: `Participantes (${event.participant_count})` },
              { id: "alertas", label: "Alertas & Envios" },
              { id: "festa", label: "Modo Dia da Festa" },
              { id: "admin", label: "Visão do Admin" },
            ]}
          />

          {tab === "participantes" && (
            <div className="bh-stack" style={{ gap: 20 }}>
              <ComponentBoundary title="Controles do Sorteio">
                <EventLifecycleControlsWidget event={event} onUpdated={setEvent} />
              </ComponentBoundary>
              <ComponentBoundary title="Lista de Participantes">
                <ParticipantManagerWidget
                  event={event}
                  onChanged={load}
                  onSelfDemoted={() => navigate("/painel", { replace: true })}
                />
              </ComponentBoundary>
              <ComponentBoundary title="QR Code & Convite">
                <QrShareWidget eventCode={event.code} eventTitle={event.title} />
              </ComponentBoundary>
            </div>
          )}

          {tab === "alertas" && (
            <div className="bh-stack" style={{ gap: 20 }}>
              <ComponentBoundary title="Alertas Agendados">
                <AlertManagerWidget event={event} onChanged={load} />
              </ComponentBoundary>
              <ComponentBoundary title="Histórico de Notificações">
                <NotificationLogWidget eventId={event.id} timeZone={event.timezone} />
              </ComponentBoundary>
            </div>
          )}

          {tab === "festa" && (
            <ComponentBoundary title="Modo Dia da Festa">
              <PartyModeWidget eventId={event.id} />
            </ComponentBoundary>
          )}

          {tab === "admin" && (
            <ComponentBoundary title="Visão do Administrador">
              <AdminDrawsWidget event={event} />
            </ComponentBoundary>
          )}

          <BauhausDialog open={editOpen} title="Editar Evento" onClose={() => setEditOpen(false)}>
            <form onSubmit={handleSaveEdit} className="bh-stack">
              <BauhausInput label="Nome do Evento" required value={editTitle} onChange={(e) => setEditTitle(e.target.value)} />
              <BauhausInput
                label="Local do evento (opcional)"
                value={editLocation}
                onChange={(e) => setEditLocation(e.target.value)}
                maxLength={240}
                placeholder="Ex: Casa da Vó Maria ou Restaurante Central"
              />
              <BauhausTextarea label="Descrição" value={editDesc} onChange={(e) => setEditDesc(e.target.value)} />
              <DateTimeField label="Data e hora do evento" required value={editEventLocal} onChange={setEditEventLocal} />
              {event.registration_mode === "OPEN_REGISTRATION" && (
                <DateTimeField
                  label="Prazo limite de inscrições"
                  required
                  value={editCloseLocal}
                  onChange={setEditCloseLocal}
                />
              )}
              <div className="bh-row" style={{ justifyContent: "flex-end" }}>
                <BauhausButton variant="outline" onClick={() => setEditOpen(false)}>
                  Cancelar
                </BauhausButton>
                <BauhausButton type="submit" variant="primary" loading={savingEdit}>
                  Salvar
                </BauhausButton>
              </div>
            </form>
          </BauhausDialog>
        </div>
      )}
    </AsyncStateView>
  );
}
