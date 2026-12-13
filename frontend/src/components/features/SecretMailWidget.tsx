import React, { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "../../api/client";
import type { SecretMailOut } from "../../api/types";
import { AsyncStateView } from "../resilience/AsyncStateView";
import { useToast } from "../resilience/ToastProvider";
import { BauhausAlert } from "../ui/BauhausAlert";
import { BauhausButton } from "../ui/BauhausButton";
import { BauhausCard } from "../ui/BauhausCard";
import { BauhausSectionHeader } from "../ui/BauhausSectionHeader";
import { BauhausTabs } from "../ui/BauhausTabs";
import { BauhausTextarea } from "../ui/BauhausTextarea";

export function SecretMailWidget({
  eventCode,
  hasDrawn,
}: {
  eventCode: string;
  hasDrawn: boolean;
}) {
  const { notify } = useToast();
  const [data, setData] = useState<SecretMailOut | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"ask" | "received">("ask");

  const [questionText, setQuestionText] = useState("");
  const [asking, setAsking] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [answeringId, setAnsweringId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getSecretMail(eventCode);
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Erro ao carregar Correio Secreto.");
    } finally {
      setLoading(false);
    }
  }, [eventCode]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!questionText.trim()) return;
    setAsking(true);
    try {
      await api.askSecretQuestion(eventCode, questionText);
      setQuestionText("");
      notify("Pergunta anônima enviada!", "success");
      await load();
    } catch (err) {
      notify(err instanceof ApiError ? err.detail : "Não foi possível enviar a pergunta.", "error");
    } finally {
      setAsking(false);
    }
  };

  const handleAnswer = async (qid: string) => {
    const txt = (answers[qid] || "").trim();
    if (!txt) return;
    setAnsweringId(qid);
    try {
      await api.answerSecretQuestion(eventCode, qid, txt);
      notify("Resposta enviada ao seu amigo oculto!", "success");
      await load();
    } catch (err) {
      notify(err instanceof ApiError ? err.detail : "Não foi possível responder.", "error");
    } finally {
      setAnsweringId(null);
    }
  };

  const unansweredCount = data?.received_questions.filter((q) => !q.answer_text).length || 0;

  return (
    <BauhausCard tone="surface">
      <BauhausSectionHeader
        shape="circle"
        eyebrow="CORREIO SECRETO ANÔNIMO"
        title="Perguntas Sem Revelar Identidade"
        subtitle="Tire dúvidas de tamanho, sabor ou preferência mantendo o sigilo absoluto."
      />

      <AsyncStateView loading={loading} error={error} onRetry={load}>
        {data && (
          <div className="bh-stack">
            <BauhausTabs
              activeId={tab}
              onSelect={(id) => setTab(id as "ask" | "received")}
              tabs={[
                { id: "ask", label: `Perguntar ao meu sorteado (${data.sent_questions.length})` },
                {
                  id: "received",
                  label: `Perguntas para mim (${data.received_questions.length}${unansweredCount ? ` • ${unansweredCount} nova` : ""})`,
                },
              ]}
            />

            {tab === "ask" && (
              <div className="bh-stack">
                {!hasDrawn ? (
                  <BauhausAlert tone="info">
                    Realize o seu sorteio primeiro para poder enviar perguntas anônimas ao seu amigo oculto.
                  </BauhausAlert>
                ) : (
                  <>
                    {data.can_ask && (
                      <form onSubmit={handleAsk} className="bh-stack">
                        <BauhausTextarea
                          label="Sua pergunta anônima"
                          value={questionText}
                          onChange={(e) => setQuestionText(e.target.value)}
                          placeholder="Ex: Você prefere chocolate amargo ou ao leite? Qual seu número de camiseta?"
                          maxLength={500}
                        />
                        <div>
                          <BauhausButton type="submit" variant="primary" size="sm" loading={asking}>
                            Enviar Pergunta Anônima
                          </BauhausButton>
                        </div>
                      </form>
                    )}
                    {data.sent_questions.length === 0 ? (
                      <p className="bh-muted">Você ainda não enviou nenhuma pergunta.</p>
                    ) : (
                      data.sent_questions.map((q) => (
                        <div key={q.id} className="bh-card bh-card--paper" style={{ padding: 12, boxShadow: "var(--shadow-sm)" }}>
                          <strong>Você perguntou:</strong> {q.question_text}
                          <div style={{ marginTop: 6 }}>
                            {q.answer_text ? (
                              <span className="bh-badge bh-badge--green">Resposta: {q.answer_text}</span>
                            ) : (
                              <span className="bh-badge">Aguardando resposta</span>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </>
                )}
              </div>
            )}

            {tab === "received" && (
              <div className="bh-stack">
                {data.received_questions.length === 0 ? (
                  <p className="bh-muted">Ninguém te enviou perguntas anônimas ainda.</p>
                ) : (
                  data.received_questions.map((q) => (
                    <div key={q.id} className="bh-card bh-card--paper bh-stack" style={{ padding: 12, boxShadow: "var(--shadow-sm)", gap: 8 }}>
                      <div>
                        <span className="bh-eyebrow" style={{ color: "var(--blue)" }}>
                          ● ALGUÉM PERGUNTOU PARA VOCÊ
                        </span>
                        <p style={{ margin: "4px 0 0 0", fontWeight: 700 }}>{q.question_text}</p>
                      </div>
                      {q.answer_text ? (
                        <div>
                          <span className="bh-badge bh-badge--yellow">Sua resposta: {q.answer_text}</span>
                        </div>
                      ) : (
                        <div className="bh-stack" style={{ gap: 8 }}>
                          <BauhausTextarea
                            label="Sua resposta"
                            value={answers[q.id] || ""}
                            onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                            placeholder="Responda aqui..."
                          />
                          <div>
                            <BauhausButton
                              variant="secondary"
                              size="sm"
                              loading={answeringId === q.id}
                              onClick={() => handleAnswer(q.id)}
                            >
                              Enviar Resposta
                            </BauhausButton>
                          </div>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}
      </AsyncStateView>
    </BauhausCard>
  );
}
