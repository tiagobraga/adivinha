import React from "react";
import { toLocalDateTimeInputValue } from "../../utils/dates";
import { BauhausButton } from "../ui/BauhausButton";

export interface AlertTemplate {
  label: string;
  title: string;
  message: string;
  scheduledForLocal: string;
}

export function buildAlertTemplates(eventAtIso: string): AlertTemplate[] {
  const eventMs = new Date(eventAtIso).getTime();
  if (Number.isNaN(eventMs)) return [];
  const now = Date.now();

  const candidates = [
    {
      offsetMs: 7 * 24 * 3600 * 1000,
      label: "7 dias antes (Comprar presente)",
      title: "Falta 1 semana para o nosso Amigo Oculto!",
      message: "Hora de conferir as dicas do seu amigo oculto e garantir o presente dentro da faixa combinada!",
    },
    {
      offsetMs: 3 * 24 * 3600 * 1000,
      label: "3 dias antes (Lembrete de dicas)",
      title: "Faltam 3 dias!",
      message: "Ainda dá tempo de atualizar suas dicas de presente ou tirar uma dúvida anônima no Correio Secreto!",
    },
    {
      offsetMs: 24 * 3600 * 1000,
      label: "1 dia antes (Confraternização)",
      title: "É amanhã!",
      message: "Nosso amigo oculto acontece amanhã! Confira o horário, embrulhe o presente e prepare-se.",
    },
    {
      offsetMs: 2 * 3600 * 1000,
      label: "2 horas antes (Contagem regressiva)",
      title: "Começa em 2 horas!",
      message: "Está quase na hora da revelação! Não esqueça de levar o presente.",
    },
  ];

  return candidates
    .filter((c) => eventMs - c.offsetMs > now + 5 * 60 * 1000)
    .map((c) => ({
      label: c.label,
      title: c.title,
      message: c.message,
      scheduledForLocal: toLocalDateTimeInputValue(new Date(eventMs - c.offsetMs)),
    }));
}

export function AlertTemplatesBar({
  eventAtIso,
  onPick,
}: {
  eventAtIso: string;
  onPick: (tpl: AlertTemplate) => void;
}) {
  const templates = buildAlertTemplates(eventAtIso);
  if (templates.length === 0) return null;

  return (
    <div className="bh-stack" style={{ gap: 6 }}>
      <span className="bh-label">Modelos com 1 clique</span>
      <div className="bh-row">
        {templates.map((tpl) => (
          <BauhausButton key={tpl.label} variant="yellow" size="sm" onClick={() => onPick(tpl)}>
            + {tpl.label}
          </BauhausButton>
        ))}
      </div>
    </div>
  );
}
