import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { api, ApiError } from "../api/client";
import type { PublicEventOut } from "../api/types";
import { ForgotCodeWidget } from "../components/features/ForgotCodeWidget";
import { PasswordResetWidget } from "../components/features/PasswordResetWidget";
import { AsyncStateView } from "../components/resilience/AsyncStateView";
import { ComponentBoundary } from "../components/resilience/ComponentBoundary";
import { useToast } from "../components/resilience/ToastProvider";
import { BauhausAlert } from "../components/ui/BauhausAlert";
import { BauhausBadge } from "../components/ui/BauhausBadge";
import { BauhausButton } from "../components/ui/BauhausButton";
import { BauhausCard } from "../components/ui/BauhausCard";
import { BauhausCheckbox } from "../components/ui/BauhausCheckbox";
import { BauhausInput } from "../components/ui/BauhausInput";
import { BauhausTabs } from "../components/ui/BauhausTabs";
import { CodeInput4, normalizeCodeChar } from "../components/ui/CodeInput4";
import { useAuth } from "../context/AuthContext";

export function EventEnterPage() {
  const { eventCode = "" } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { notify } = useToast();
  const { user, setUser, loading: authLoading } = useAuth();
  const normCode = normalizeCodeChar(eventCode);
  const initialEmail =
    (location.state as { initialEmail?: string } | null)?.initialEmail || "";

  const [event, setEvent] = useState<PublicEventOut | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [tab, setTab] = useState<"account" | "code">("account");
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [resetStep, setResetStep] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const [participantCode, setParticipantCode] = useState("");
  const [rememberDevice, setRememberDevice] = useState(true);
  const [codeLoading, setCodeLoading] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [claiming, setClaiming] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);

  const skipNextReloadRef = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setEvent(await api.getPublicEvent(normCode));
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Evento não encontrado.");
    } finally {
      setLoading(false);
    }
  }, [normCode]);

  useEffect(() => {
    if (authLoading) return;
    if (skipNextReloadRef.current) {
      skipNextReloadRef.current = false;
      return;
    }
    void load();
  }, [load, authLoading, user?.id]);

  const handleAccountLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!event) return;
    setLoginLoading(true);
    setLoginError(null);
    try {
      const res = await api.login({ email: email.trim(), password, remember_me: rememberMe });
      skipNextReloadRef.current = true;
      setUser(res.user);
      const fresh = await api.getPublicEvent(event.code);
      if (fresh.is_viewer_participant) {
        notify(`Bem-vindo(a), ${res.user.name}!`, "success");
        navigate(`/e/${event.code}/p`, { replace: true });
        return;
      }
      if (fresh.is_viewer_organizer && fresh.viewer_event_id) {
        notify(`Bem-vindo(a), ${res.user.name}!`, "success");
        navigate(`/organizar/${fresh.viewer_event_id}`, { replace: true });
        return;
      }
      setEvent(fresh);
      notify("Login realizado! Vincule ou confirme sua participação neste evento.", "info");
    } catch (err) {
      skipNextReloadRef.current = false;
      setLoginError(err instanceof ApiError ? err.detail : "E-mail ou senha inválidos.");
    } finally {
      setLoginLoading(false);
    }
  };

  const handleEnterWithUniqueCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!event) return;
    const p = normalizeCodeChar(participantCode);
    if (p.length !== 4) return;
    setCodeLoading(true);
    setCodeError(null);
    try {
      await api.participantAccess(event.code, p, rememberDevice);
      navigate(`/e/${event.code}/p`, { replace: true });
    } catch (err) {
      setCodeError(
        err instanceof ApiError ? err.detail : "Não foi possível validar esse código único.",
      );
    } finally {
      setCodeLoading(false);
    }
  };

  const handleClaimWithCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!event) return;
    const p = normalizeCodeChar(participantCode);
    if (p.length !== 4) return;
    setClaiming(true);
    setClaimError(null);
    try {
      await api.claimParticipant(event.code, p);
      notify("Participação vinculada à sua conta!", "success");
      navigate(`/e/${event.code}/p`, { replace: true });
    } catch (err) {
      setClaimError(
        err instanceof ApiError ? err.detail : "Não foi possível validar esse código de 4 dígitos.",
      );
    } finally {
      setClaiming(false);
    }
  };

  const isRevealed = Boolean(
    event && (event.is_public_revealed || event.status === "PUBLIC_REVEALED"),
  );

  return (
    <AsyncStateView loading={loading} error={error} onRetry={() => { void load(); }}>
      {event && (
        <div className="bh-stack" style={{ gap: 20 }}>
          <div className="bh-row-between">
            <Link to={`/e/${event.code}`} className="bh-btn bh-btn--outline bh-btn--sm">
              ← Voltar para {event.title}
            </Link>
            <BauhausBadge tone="yellow">CÓDIGO: {event.code}</BauhausBadge>
          </div>

          <BauhausCard tone="paper">
            <div className="bh-stack" style={{ gap: 4 }}>
              <div className="bh-eyebrow">JÁ ESTOU PARTICIPANDO</div>
              <h1 className="bh-h1">{event.title}</h1>
            </div>
          </BauhausCard>

          {isRevealed ? (
            <BauhausAlert tone="info" title="Evento revelado publicamente">
              <div className="bh-stack" style={{ gap: 10 }}>
                <span>Os sorteios individuais já foram encerrados e o mural público está disponível.</span>
                <div>
                  <Link to={`/e/${event.code}`} className="bh-btn bh-btn--primary bh-btn--sm">
                    Ver página do evento →
                  </Link>
                </div>
              </div>
            </BauhausAlert>
          ) : user && event.is_viewer_participant ? (
            <BauhausCard tone="yellow">
              <div className="bh-stack">
                <div className="bh-eyebrow">● CONTA CONECTADA</div>
                <h2 className="bh-h2">Você já participa deste evento!</h2>
                <p className="bh-help" style={{ margin: 0 }}>
                  Como você já está conectado na conta ({user.email}), entre direto sem código.
                </p>
                <div>
                  <BauhausButton variant="primary" onClick={() => navigate(`/e/${event.code}/p`)}>
                    Acessar Meu Sorteio & Dicas →
                  </BauhausButton>
                </div>
              </div>
            </BauhausCard>
          ) : user ? (
            <div className="bh-stack" style={{ gap: 16 }}>
              <BauhausAlert tone="info" title={`Conta conectada (${user.email})`}>
                <div className="bh-stack" style={{ gap: 10 }}>
                  <span>
                    Sua conta ainda não está vinculada a este evento. Se você ainda não entrou na
                    lista ou foi cadastrado com outro contato, escolha abaixo.
                  </span>
                  {event.can_register && (
                    <div>
                      <BauhausButton
                        variant="primary"
                        size="sm"
                        onClick={() => navigate(`/e/${event.code}/participar`)}
                      >
                        Participar deste evento com minha conta →
                      </BauhausButton>
                    </div>
                  )}
                </div>
              </BauhausAlert>

              <ComponentBoundary title="Vincular por Código de 4 Dígitos">
                <BauhausCard tone="blue">
                  <form onSubmit={handleClaimWithCode} className="bh-stack">
                    <h2 className="bh-h2" style={{ color: "#FFFFFF" }}>
                      Vincular usando código único de 4 dígitos
                    </h2>
                    <p className="bh-help" style={{ color: "#FFFFFF", margin: 0 }}>
                      Se o organizador incluiu você com outro e-mail ou WhatsApp, informe seu código
                      único de 4 dígitos para conectar este evento à sua conta.
                    </p>
                    <div
                      style={{
                        background: "#FFFFFF",
                        color: "var(--ink)",
                        padding: 14,
                        border: "var(--border)",
                      }}
                    >
                      <CodeInput4
                        label="Código Único de 4 Dígitos"
                        value={participantCode}
                        onChange={setParticipantCode}
                      />
                    </div>
                    {claimError && <BauhausAlert tone="error">{claimError}</BauhausAlert>}
                    <div className="bh-row">
                      <BauhausButton
                        type="submit"
                        variant="yellow"
                        loading={claiming}
                        disabled={normalizeCodeChar(participantCode).length !== 4}
                      >
                        Vincular e Acessar →
                      </BauhausButton>
                    </div>
                  </form>
                  <div style={{ marginTop: 12 }}>
                    <ForgotCodeWidget eventCode={event.code} canRegister={event.can_register} />
                  </div>
                </BauhausCard>
              </ComponentBoundary>
            </div>
          ) : (
            <ComponentBoundary title="Como Deseja Entrar">
              <div className="bh-stack" style={{ gap: 16 }}>
                <BauhausTabs
                  activeId={tab}
                  onSelect={(id) => {
                    setTab(id as "account" | "code");
                    setLoginError(null);
                  }}
                  tabs={[
                    { id: "account", label: "Entrar com cadastro" },
                    { id: "code", label: "Entrar com código único" },
                  ]}
                />

                {tab === "account" ? (
                  <BauhausCard tone="surface">
                    {resetStep ? (
                      <PasswordResetWidget
                        initialEmail={email}
                        onBackToLogin={(savedEmail) => {
                          if (savedEmail) setEmail(savedEmail);
                          setPassword("");
                          setResetStep(false);
                        }}
                      />
                    ) : (
                      <form onSubmit={handleAccountLogin} className="bh-stack">
                        <h2 className="bh-h2">Entrar com cadastro (login e senha)</h2>
                        <BauhausInput
                          label="E-mail"
                          type="email"
                          required
                          autoComplete="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                        />
                        <BauhausInput
                          label="Senha"
                          type="password"
                          required
                          autoComplete="current-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                        />
                        <BauhausCheckbox
                          label="Manter conectado neste dispositivo"
                          checked={rememberMe}
                          onChange={(e) => setRememberMe(e.target.checked)}
                        />
                        {loginError && <BauhausAlert tone="error">{loginError}</BauhausAlert>}
                        <div className="bh-row-between">
                          <BauhausButton type="submit" variant="primary" loading={loginLoading}>
                            Entrar no Evento →
                          </BauhausButton>
                          <BauhausButton
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setLoginError(null);
                              setResetStep(true);
                            }}
                          >
                            Esqueci minha senha
                          </BauhausButton>
                        </div>
                      </form>
                    )}
                  </BauhausCard>
                ) : (
                  <BauhausCard tone="blue">
                    <form onSubmit={handleEnterWithUniqueCode} className="bh-stack">
                      <h2 className="bh-h2" style={{ color: "#FFFFFF" }}>
                        Entrar com código único de 4 dígitos
                      </h2>
                      <p className="bh-help" style={{ color: "#FFFFFF", margin: 0 }}>
                        Informe o código único de 4 dígitos gerado no evento (enviado por e-mail,
                        WhatsApp ou exibido na tela ao participar).
                      </p>
                      <div
                        style={{
                          background: "#FFFFFF",
                          color: "var(--ink)",
                          padding: 14,
                          border: "var(--border)",
                        }}
                      >
                        <CodeInput4
                          label="Seu Código Único de 4 Dígitos"
                          value={participantCode}
                          onChange={setParticipantCode}
                        />
                      </div>
                      <BauhausCheckbox
                        label="Manter acesso salvo neste dispositivo"
                        checked={rememberDevice}
                        onChange={(e) => setRememberDevice(e.target.checked)}
                      />
                      {codeError && <BauhausAlert tone="error">{codeError}</BauhausAlert>}
                      <div className="bh-row">
                        <BauhausButton
                          type="submit"
                          variant="yellow"
                          loading={codeLoading}
                          disabled={normalizeCodeChar(participantCode).length !== 4}
                        >
                          Acessar Meu Sorteio & Dicas →
                        </BauhausButton>
                      </div>
                    </form>
                    <div style={{ marginTop: 12 }}>
                      <ForgotCodeWidget eventCode={event.code} canRegister={event.can_register} />
                    </div>
                  </BauhausCard>
                )}
              </div>
            </ComponentBoundary>
          )}
        </div>
      )}
    </AsyncStateView>
  );
}
