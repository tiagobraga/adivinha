import React, { useState } from "react";
import { api, ApiError } from "../../api/client";
import type { EventOut, ParticipantAdmin } from "../../api/types";
import { useToast } from "../resilience/ToastProvider";
import { BauhausAlert } from "../ui/BauhausAlert";
import { BauhausBadge } from "../ui/BauhausBadge";
import { BauhausButton } from "../ui/BauhausButton";
import { BauhausCard } from "../ui/BauhausCard";
import { BauhausCheckbox } from "../ui/BauhausCheckbox";
import { BauhausDialog } from "../ui/BauhausDialog";
import { BauhausInput } from "../ui/BauhausInput";
import { BauhausSectionHeader } from "../ui/BauhausSectionHeader";
import { PinInput } from "../ui/PinInput";

export function ParticipantManagerWidget({
  event,
  onChanged,
  onSelfDemoted,
}: {
  event: EventOut;
  onChanged: () => void;
  onSelfDemoted?: () => void;
}) {
  const { notify } = useToast();
  const participants = event.participants || [];
  const canModifyList = ["DRAFT", "OPEN_REGISTRATION", "REGISTRATION_CLOSED_INSUFFICIENT"].includes(event.status);
  const canDeleteParticipants =
    event.drawn_count === 0 && !["DRAWN_COMPLETE", "PUBLIC_REVEALED"].includes(event.status);
  const canManageOrganizers = event.status !== "PUBLIC_REVEALED";

  // Add form
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [adding, setAdding] = useState(false);

  // Edit modal
  const [editing, setEditing] = useState<ParticipantAdmin | null>(null);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  // PIN modal
  const [pinTarget, setPinTarget] = useState<ParticipantAdmin | null>(null);
  const [manualPin, setManualPin] = useState("");
  const [notifyPin, setNotifyPin] = useState(true);
  const [generatedPinResult, setGeneratedPinResult] = useState<string | null>(null);
  const [pinLoading, setPinLoading] = useState(false);

  // Organizer role modal
  const [orgTarget, setOrgTarget] = useState<ParticipantAdmin | null>(null);
  const [orgSaving, setOrgSaving] = useState(false);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<ParticipantAdmin | null>(null);
  const [deleting, setDeleting] = useState(false);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdding(true);
    try {
      await api.addParticipant(event.id, {
        display_name: name,
        email: email.trim() || null,
        phone: phone.trim() || null,
      });
      setName("");
      setEmail("");
      setPhone("");
      notify("Participante adicionado!", "success");
      onChanged();
    } catch (err) {
      notify(err instanceof ApiError ? err.detail : "Erro ao adicionar participante.", "error");
    } finally {
      setAdding(false);
    }
  };

  const openEdit = (p: ParticipantAdmin) => {
    setEditing(p);
    setEditName(p.display_name);
    setEditEmail(p.email || "");
    setEditPhone(p.phone_e164 || "");
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSavingEdit(true);
    try {
      await api.updateParticipant(event.id, editing.id, {
        display_name: editName,
        email: editEmail.trim() || null,
        phone: editPhone.trim() || null,
      });
      setEditing(null);
      notify("Contato atualizado!", "success");
      onChanged();
    } catch (err) {
      notify(err instanceof ApiError ? err.detail : "Erro ao atualizar contato.", "error");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const target = deleteTarget;
    const isSelfDelete = target.id === event.my_participant_id;
    try {
      await api.removeParticipant(event.id, target.id);
      setDeleteTarget(null);
      notify(`${target.display_name} excluído(a) do evento.`, "info");
      if (isSelfDelete && onSelfDemoted) {
        onSelfDemoted();
      } else {
        onChanged();
      }
    } catch (err) {
      notify(err instanceof ApiError ? err.detail : "Não foi possível excluir.", "error");
    } finally {
      setDeleting(false);
    }
  };

  const handleSetPin = async (mode: "SET" | "GENERATE") => {
    if (!pinTarget) return;
    setPinLoading(true);
    setGeneratedPinResult(null);
    try {
      const res = await api.manageParticipantPin(event.id, pinTarget.id, {
        mode,
        pin: mode === "SET" ? manualPin : undefined,
        notify_participant: notifyPin,
      });
      if (res.generated_pin) {
        setGeneratedPinResult(res.generated_pin);
      } else {
        setPinTarget(null);
      }
      setManualPin("");
      notify("PIN atualizado!", "success");
      onChanged();
    } catch (err) {
      notify(err instanceof ApiError ? err.detail : "Erro ao configurar PIN.", "error");
    } finally {
      setPinLoading(false);
    }
  };

  const handleSendOtp = async () => {
    if (!pinTarget) return;
    setPinLoading(true);
    try {
      const res = await api.sendParticipantOtp(event.id, pinTarget.id);
      notify(res.detail, "success");
      setPinTarget(null);
    } catch (err) {
      notify(err instanceof ApiError ? err.detail : "Erro ao enviar OTP.", "error");
    } finally {
      setPinLoading(false);
    }
  };

  const handleResend = async (p: ParticipantAdmin) => {
    try {
      const res = await api.resendParticipantNotification(event.id, p.id);
      notify(res.detail, "success");
      onChanged();
    } catch (err) {
      notify(err instanceof ApiError ? err.detail : "Erro ao reenviar.", "error");
    }
  };

  const handleToggleOrganizer = async () => {
    if (!orgTarget) return;
    setOrgSaving(true);
    const makeOrg = !orgTarget.is_organizer;
    const isSelfRevoke = !makeOrg && orgTarget.id === event.my_participant_id;
    try {
      await api.setParticipantOrganizer(event.id, orgTarget.id, makeOrg);
      notify(
        makeOrg
          ? `${orgTarget.display_name} agora também é organizador(a) do evento.`
          : `Papel de organizador removido de ${orgTarget.display_name}.`,
        makeOrg ? "success" : "info",
      );
      setOrgTarget(null);
      if (isSelfRevoke && onSelfDemoted) {
        onSelfDemoted();
      } else {
        onChanged();
      }
    } catch (err) {
      notify(err instanceof ApiError ? err.detail : "Não foi possível atualizar o papel.", "error");
    } finally {
      setOrgSaving(false);
    }
  };

  return (
    <BauhausCard tone="surface">
      <BauhausSectionHeader
        shape="circle"
        eyebrow="GESTÃO DE PARTICIPANTES"
        title={`Lista (${participants.length})`}
        subtitle={
          canModifyList
            ? "Mínimo de 4 participantes para liberar o sorteio."
            : canDeleteParticipants
              ? "Sorteio liberado, mas ninguém sorteou ainda. Você ainda pode excluir participantes ou editar contatos antes do primeiro sorteio."
              : "Sorteio já iniciado. Não é mais possível excluir participantes, mas você pode corrigir contatos ou gerenciar PINs."
        }
      />

      {canModifyList && (
        <form
          onSubmit={handleAdd}
          className="bh-card bh-card--paper bh-stack"
          style={{ padding: 14, boxShadow: "var(--shadow-sm)", marginBottom: 18 }}
        >
          <strong style={{ fontSize: "0.92rem" }}>+ Adicionar Participante</strong>
          <div className="bh-grid-2">
            <BauhausInput label="Nome" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome completo ou apelido" />
            <BauhausInput label="E-mail (opcional)" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@exemplo.com" />
          </div>
          <div className="bh-row-between">
            <div style={{ flex: 1, minWidth: 220 }}>
              <BauhausInput label="WhatsApp / Telefone (opcional)" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(61) 99999-9999" />
            </div>
            <BauhausButton type="submit" variant="secondary" loading={adding} style={{ marginTop: 22 }}>
              Adicionar
            </BauhausButton>
          </div>
        </form>
      )}

      <div className="bh-table-wrap">
        <table className="bh-table">
          <thead>
            <tr>
              <th>Nome</th>
              <th>Código</th>
              <th>Contato</th>
              <th>Status</th>
              <th>Ações</th>
            </tr>
          </thead>
          <tbody>
            {participants.map((p) => (
              <tr key={p.id}>
                <td>
                  <strong>{p.display_name}</strong>
                  <div className="bh-row" style={{ gap: 4, marginTop: 4 }}>
                    {p.is_event_creator ? (
                      <BauhausBadge tone="red">Organizador (Criador)</BauhausBadge>
                    ) : p.is_organizer ? (
                      <BauhausBadge tone="red">Organizador</BauhausBadge>
                    ) : p.has_user_account ? (
                      <BauhausBadge tone="green">Conta cadastrada</BauhausBadge>
                    ) : null}
                    {p.has_pin && <BauhausBadge tone="blue">PIN OK</BauhausBadge>}
                    {p.has_hints && <BauhausBadge tone="yellow">Com dicas</BauhausBadge>}
                  </div>
                </td>
                <td className="bh-mono" style={{ fontWeight: 800, fontSize: "1.05rem" }}>
                  {p.access_code}
                </td>
                <td style={{ fontSize: "0.85rem" }}>
                  {p.email && <div>{p.email}</div>}
                  {p.phone_e164 && <div>{p.phone_e164}</div>}
                  {!p.email && !p.phone_e164 && (
                    <span className="bh-muted">Sem contato (acesso por código)</span>
                  )}
                  {p.last_notification_error && (
                    <div className="bh-error-text" style={{ fontSize: "0.75rem" }}>
                      Erro envio: {p.last_notification_error}
                    </div>
                  )}
                </td>
                <td>
                  {p.has_drawn ? (
                    <BauhausBadge tone="green">Sorteou</BauhausBadge>
                  ) : (
                    <BauhausBadge>Aguardando</BauhausBadge>
                  )}
                </td>
                <td>
                  <div className="bh-row" style={{ gap: 6 }}>
                    <BauhausButton variant="outline" size="sm" onClick={() => openEdit(p)}>
                      Editar
                    </BauhausButton>
                    <BauhausButton
                      variant="yellow"
                      size="sm"
                      onClick={() => {
                        setPinTarget(p);
                        setGeneratedPinResult(null);
                        setManualPin("");
                      }}
                    >
                      PIN
                    </BauhausButton>
                    <BauhausButton
                      variant="secondary"
                      size="sm"
                      disabled={!p.email && !p.phone_e164}
                      title={!p.email && !p.phone_e164 ? "Sem e-mail ou WhatsApp cadastrado" : undefined}
                      onClick={() => handleResend(p)}
                    >
                      Reenviar
                    </BauhausButton>
                    {canManageOrganizers && !p.is_event_creator && (
                      p.is_organizer ? (
                        <BauhausButton variant="outline" size="sm" onClick={() => setOrgTarget(p)}>
                          Remover Organizador
                        </BauhausButton>
                      ) : p.has_user_account ? (
                        <BauhausButton variant="dark" size="sm" onClick={() => setOrgTarget(p)}>
                          Tornar Organizador
                        </BauhausButton>
                      ) : (
                        <BauhausButton
                          variant="outline"
                          size="sm"
                          disabled
                          title="Este participante precisa criar uma conta no Adivinha? com o mesmo e-mail para poder ser organizador."
                        >
                          Sem conta
                        </BauhausButton>
                      )
                    )}
                    {canDeleteParticipants && (
                      <BauhausButton
                        variant="outline"
                        size="sm"
                        style={{ borderColor: "var(--red)", color: "var(--red)" }}
                        onClick={() => setDeleteTarget(p)}
                      >
                        Excluir
                      </BauhausButton>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Edit Contact Dialog */}
      <BauhausDialog open={Boolean(editing)} title={`Editar ${editing?.display_name || ""}`} onClose={() => setEditing(null)}>
        <form onSubmit={handleSaveEdit} className="bh-stack">
          <BauhausInput label="Nome" required value={editName} onChange={(e) => setEditName(e.target.value)} />
          <BauhausInput label="E-mail (opcional)" type="email" value={editEmail} onChange={(e) => setEditEmail(e.target.value)} />
          <BauhausInput label="WhatsApp / Telefone (opcional)" type="tel" value={editPhone} onChange={(e) => setEditPhone(e.target.value)} />
          <div className="bh-row" style={{ justifyContent: "flex-end" }}>
            <BauhausButton variant="outline" onClick={() => setEditing(null)}>
              Cancelar
            </BauhausButton>
            <BauhausButton type="submit" variant="primary" loading={savingEdit}>
              Salvar Alterações
            </BauhausButton>
          </div>
        </form>
      </BauhausDialog>

      {/* PIN Management Dialog */}
      <BauhausDialog
        open={Boolean(pinTarget)}
        title={`Gerenciar PIN — ${pinTarget?.display_name || ""}`}
        onClose={() => setPinTarget(null)}
      >
        <div className="bh-stack">
          <p className="bh-muted" style={{ margin: 0 }}>
            Por segurança, o PIN atual não é exibido. Você pode definir um PIN específico, gerar um PIN novo ou enviar um OTP de recuperação.
          </p>

          {generatedPinResult && (
            <BauhausAlert tone="success" title="Novo PIN gerado (exibido apenas uma vez)">
              <span className="bh-mono" style={{ fontSize: "1.6rem", fontWeight: 900, letterSpacing: "0.25em" }}>
                {generatedPinResult}
              </span>
            </BauhausAlert>
          )}

          <PinInput label="Definir PIN manual (4 a 6 números)" value={manualPin} onChange={setManualPin} />
          <BauhausCheckbox
            label="Enviar o novo PIN automaticamente por e-mail/WhatsApp"
            checked={notifyPin}
            onChange={(e) => setNotifyPin(e.target.checked)}
          />

          <div className="bh-row">
            <BauhausButton
              variant="primary"
              size="sm"
              loading={pinLoading}
              disabled={manualPin.length < 4}
              onClick={() => handleSetPin("SET")}
            >
              Salvar PIN Digitado
            </BauhausButton>
            <BauhausButton variant="yellow" size="sm" loading={pinLoading} onClick={() => handleSetPin("GENERATE")}>
              Gerar PIN Aleatório
            </BauhausButton>
            <BauhausButton variant="secondary" size="sm" loading={pinLoading} onClick={handleSendOtp}>
              Enviar OTP (6 dígitos)
            </BauhausButton>
          </div>
        </div>
      </BauhausDialog>

      {/* Organizer Role Dialog */}
      <BauhausDialog
        open={Boolean(orgTarget)}
        title={
          orgTarget?.is_organizer
            ? `Remover papel de organizador — ${orgTarget.display_name}`
            : `Tornar organizador — ${orgTarget?.display_name || ""}`
        }
        onClose={() => setOrgTarget(null)}
      >
        <div className="bh-stack">
          <p style={{ margin: 0 }}>
            {orgTarget?.is_organizer
              ? `${orgTarget.display_name} perderá o acesso administrativo para editar o evento, gerenciar participantes, enviar alertas ou visualizar a visão de admin.`
              : `${orgTarget?.display_name} receberá acesso completo de organizador(a) para gerenciar participantes, configurar PINs, enviar alertas e acessar a visão administrativa do evento.`}
          </p>
          {orgTarget?.id === event.my_participant_id && orgTarget.is_organizer && (
            <BauhausAlert tone="warning">
              Você está prestes a remover o seu próprio acesso de organizador neste evento.
            </BauhausAlert>
          )}
          <div className="bh-row" style={{ justifyContent: "flex-end" }}>
            <BauhausButton variant="outline" onClick={() => setOrgTarget(null)}>
              Cancelar
            </BauhausButton>
            <BauhausButton variant="primary" loading={orgSaving} onClick={handleToggleOrganizer}>
              {orgTarget?.is_organizer ? "Confirmar Remoção" : "Confirmar Organizador"}
            </BauhausButton>
          </div>
        </div>
      </BauhausDialog>

      {/* Delete Participant Confirmation Dialog */}
      <BauhausDialog
        open={Boolean(deleteTarget)}
        title={`Excluir participante — ${deleteTarget?.display_name || ""}`}
        onClose={() => !deleting && setDeleteTarget(null)}
      >
        <div className="bh-stack">
          <p style={{ margin: 0 }}>
            Esta ação remove <strong>{deleteTarget?.display_name}</strong> e o código{" "}
            <strong className="bh-mono">{deleteTarget?.access_code}</strong> da lista do evento.
          </p>
          {event.status === "DRAWING" && participants.length - 1 < 4 && (
            <BauhausAlert tone="warning">
              O evento ficará com menos de 4 participantes e o sorteio será pausado até completar o
              mínimo.
            </BauhausAlert>
          )}
          {deleteTarget?.is_organizer && !deleteTarget.is_event_creator && (
            <BauhausAlert tone="warning">
              Este participante também perderá o papel de organizador deste evento.
            </BauhausAlert>
          )}
          <div className="bh-row" style={{ justifyContent: "flex-end" }}>
            <BauhausButton variant="outline" disabled={deleting} onClick={() => setDeleteTarget(null)}>
              Cancelar
            </BauhausButton>
            <BauhausButton variant="primary" loading={deleting} onClick={handleConfirmDelete}>
              Confirmar Exclusão
            </BauhausButton>
          </div>
        </div>
      </BauhausDialog>
    </BauhausCard>
  );
}
