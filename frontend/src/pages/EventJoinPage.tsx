import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, ApiError } from "../api/client";
import type { PublicEventOut } from "../api/types";
import { OpenRegistrationWidget } from "../components/features/OpenRegistrationWidget";
import { AsyncStateView } from "../components/resilience/AsyncStateView";
import { ComponentBoundary } from "../components/resilience/ComponentBoundary";
import { useToast } from "../components/resilience/ToastProvider";
import { BauhausAlert } from "../components/ui/BauhausAlert";
import { BauhausBadge } from "../components/ui/BauhausBadge";
import { BauhausButton } from "../components/ui/BauhausButton";
import { BauhausCard } from "../components/ui/BauhausCard";
import { BauhausCheckbox } from "../components/ui/BauhausCheckbox";
import { BauhausInput } from "../components/ui/BauhausInput";
import { BauhausSectionHeader } from "../components/ui/BauhausSectionHeader";
import { BauhausTextarea } from "../components/ui/BauhausTextarea";
import { normalizeCodeChar } from "../components/ui/CodeInput4";
import { useAuth } from "../context/AuthContext";
import {
  clearDeferredEmailVerificationBanner,
  deferEmailVerificationBanner,
} from "../utils/emailVerificationReminder";

type JoinMode = "choose" | "account" | "guest";

export function EventJoinPage() {
  const { eventCode = "" } = useParams();
  const navigate = useNavigate();
  const { notify } = useToast();
  const { user, setUser, loading: authLoading } = useAuth();
  const normCode = normalizeCodeChar(eventCode);

  const [event, setEvent] = useState<PublicEventOut | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [mode, setMode] = useState<JoinMode>("choose");
  const [createdCode, setCreatedCode] = useState<string | null>(null);
  const [openingPortal, setOpeningPortal] = useState(false);
  const [joiningAccount, setJoiningAccount] = useState(false);
  const [step2Active, setStep2Active] = useState(false);

  // Step 1 (with account) fields
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [accountSubmitting, setAccountSubmitting] = useState(false);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [existingEmailConflict, setExistingEmailConflict] = useState(false);

  // Step 2 (optional gift hints) fields
  const [hints, setHints] = useState("");
  const [clothingSize, setClothingSize] = useState("");
  const [shoeSize, setShoeSize] = useState("");
  const [avoidGifts, setAvoidGifts] = useState("");
  const [savingHints, setSavingHints] = useState(false);
  const [hintsError, setHintsError] = useState<string | null>(null);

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
    setMode("choose");
    setCreatedCode(null);
    setJoiningAccount(false);
    setStep2Active(false);
    setSavingHints(false);
    setHintsError(null);
    setAccountError(null);
    setExistingEmailConflict(false);
  }, [normCode]);

  useEffect(() => {
    if (authLoading || joiningAccount || step2Active) return;
    void load();
  }, [load, authLoading, user?.id, joiningAccount, step2Active]);

  const handleAccountJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!event) return;
    setAccountSubmitting(true);
    setJoiningAccount(true);
    setAccountError(null);
    setExistingEmailConflict(false);

    try {
      const authRes = await api.register({
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim() || undefined,
        password,
        remember_me: rememberMe,
      });
      deferEmailVerificationBanner(authRes.user.id);
      setUser(authRes.user);

      try {
        await api.publicRegister(event.code, {
          display_name: name.trim(),
          email: email.trim(),
          phone: phone.trim() || null,
          gift_hints: "",
          clothing_size: null,
          shoe_size: null,
          avoid_gifts: "",
        });
      } catch (regErr) {
        if (regErr instanceof ApiError && regErr.status === 409) {
          clearDeferredEmailVerificationBanner();
          notify(
            "Seu cadastro foi criado! Confirme o código enviado para seu e-mail para vincular sua participação.",
            "info",
          );
          navigate(`/e/${event.code}`, { replace: true });
          return;
        }
        throw regErr;
      }

      notify(
        "Cadastro criado e participação confirmada! Enviamos um código para confirmar seu e-mail.",
        "success",
      );
      setStep2Active(true);
    } catch (err) {
      setJoiningAccount(false);
      if (err instanceof ApiError && err.status === 409) {
        setExistingEmailConflict(true);
        setAccountError("Já existe um cadastro com este e-mail.");
      } else {
        setAccountError(
          err instanceof ApiError ? err.detail : "Não foi possível concluir seu cadastro neste evento.",
        );
      }
    } finally {
      setAccountSubmitting(false);
    }
  };

  const handleSaveStep2 = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!event) return;
    setSavingHints(true);
    setHintsError(null);
    try {
      await api.updateWishlist(event.code, {
        gift_hints: hints,
        wishlist_items: [],
        clothing_size: clothingSize.trim() || null,
        shoe_size: shoeSize.trim() || null,
        avoid_gifts: avoidGifts,
      });
      notify("Dicas salvas!", "success");
      navigate(`/e/${event.code}/p`, { replace: true });
    } catch (err) {
      setHintsError(err instanceof ApiError ? err.detail : "Não foi possível salvar suas dicas.");
    } finally {
      setSavingHints(false);
    }
  };

  return (
    <AsyncStateView loading={loading} error={error} onRetry={() => { void load(); }}>
      {event && (
        <div className="bh-stack" style={{ gap: 20 }}>
          <div className="bh-row-between">
            <Link to={`/e/${event.code}`} className="bh-btn bh-btn--outline bh-btn--sm">
              ← Voltar para {event.title}
            </Link>
            <div className="bh-row" style={{ gap: 8 }}>
              <BauhausBadge tone="yellow">CÓDIGO: {event.code}</BauhausBadge>
            </div>
          </div>

          <BauhausCard tone="paper">
            <div className="bh-stack" style={{ gap: 4 }}>
              <div className="bh-eyebrow">PARTICIPAR DO AMIGO OCULTO</div>
              <h1 className="bh-h1">{event.title}</h1>
            </div>
          </BauhausCard>

          {step2Active ? (
            <ComponentBoundary title="Suas Dicas de Presente">
              <BauhausCard tone="surface">
                <BauhausSectionHeader
                  shape="circle"
                  eyebrow="ETAPA 2 DE 2 • OPCIONAL"
                  title="Suas dicas de presente"
                  subtitle="Participação confirmada! Conte o que gostaria de ganhar — você pode pular agora e editar quando quiser na sua área."
                />
                <form onSubmit={handleSaveStep2} className="bh-stack">
                  <BauhausTextarea
                    label="Dicas de presentes que gostaria (opcional)"
                    value={hints}
                    onChange={(e) => setHints(e.target.value)}
                    placeholder="Ex: Adoro doces, café especial, livros de suspense..."
                  />
                  <div className="bh-grid-2">
                    <BauhausInput
                      label="Tamanho de roupa (opcional)"
                      value={clothingSize}
                      onChange={(e) => setClothingSize(e.target.value)}
                      placeholder="Ex: M ou 40"
                    />
                    <BauhausInput
                      label="Número de calçado (opcional)"
                      value={shoeSize}
                      onChange={(e) => setShoeSize(e.target.value)}
                      placeholder="Ex: 39"
                    />
                  </div>
                  <BauhausInput
                    label="O que prefiro NÃO ganhar / Restrições (opcional)"
                    value={avoidGifts}
                    onChange={(e) => setAvoidGifts(e.target.value)}
                    placeholder="Ex: Alergia a amendoim, não bebo álcool"
                  />
                  {hintsError && <BauhausAlert tone="error">{hintsError}</BauhausAlert>}
                  <div className="bh-row">
                    <BauhausButton type="submit" variant="primary" loading={savingHints}>
                      Salvar dicas
                    </BauhausButton>
                    <BauhausButton
                      type="button"
                      variant="outline"
                      disabled={savingHints}
                      onClick={() => navigate(`/e/${event.code}/p`, { replace: true })}
                    >
                      Pular por agora
                    </BauhausButton>
                  </div>
                </form>
              </BauhausCard>
            </ComponentBoundary>
          ) : user && event.is_viewer_participant ? (
            <BauhausCard tone="yellow">
              <div className="bh-stack">
                <div className="bh-eyebrow">● CONTA CONECTADA</div>
                <h2 className="bh-h2">Você já participa deste evento!</h2>
                <p className="bh-help" style={{ margin: 0 }}>
                  Sua conta ({user.email}) já está na lista de participantes. Não é preciso preencher
                  seus dados novamente nem usar código único.
                </p>
                <div className="bh-row">
                  <BauhausButton variant="primary" onClick={() => navigate(`/e/${event.code}/p`)}>
                    Acessar Meu Sorteio & Dicas →
                  </BauhausButton>
                </div>
              </div>
            </BauhausCard>
          ) : !event.can_register ? (
            <BauhausAlert tone="warning" title="Inscrições não disponíveis">
              <div className="bh-stack" style={{ gap: 10 }}>
                <span>
                  {event.registration_mode === "CLOSED_LIST"
                    ? "Este evento usa lista fechada pelo organizador."
                    : "O prazo para novas inscrições neste evento já foi encerrado."}
                </span>
                <div className="bh-row">
                  <Link to={`/e/${event.code}/entrar`} className="bh-btn bh-btn--secondary bh-btn--sm">
                    Já estou participando →
                  </Link>
                  <Link to={`/e/${event.code}`} className="bh-btn bh-btn--outline bh-btn--sm">
                    Voltar para o evento
                  </Link>
                </div>
              </div>
            </BauhausAlert>
          ) : createdCode ? (
            <ComponentBoundary title="Participação Confirmada">
              <BauhausCard tone="yellow">
                <div className="bh-stack">
                  <div className="bh-eyebrow">● PARTICIPAÇÃO CONFIRMADA</div>
                  <h2 className="bh-h2">Guarde seu código único de 4 dígitos</h2>
                  <p style={{ margin: 0 }}>
                    Com o código do evento ({event.code}) e este código único, você pode entrar
                    agora ou voltar quando quiser para editar suas dicas de presente e ver quem você
                    tirou:
                  </p>
                  <div
                    className="bh-card bh-mono"
                    style={{ fontSize: "2rem", fontWeight: 900, letterSpacing: "0.25em", textAlign: "center" }}
                  >
                    {createdCode}
                  </div>
                  <div className="bh-row">
                    <BauhausButton
                      variant="dark"
                      loading={openingPortal}
                      onClick={async () => {
                        setOpeningPortal(true);
                        try {
                          await api.participantAccess(event.code, createdCode, true);
                          navigate(`/e/${event.code}/p`);
                        } catch {
                          navigate(`/e/${event.code}/p`, { state: { prefilledAccessCode: createdCode } });
                        } finally {
                          setOpeningPortal(false);
                        }
                      }}
                    >
                      Ir para minha área e adicionar dicas →
                    </BauhausButton>
                  </div>
                </div>
              </BauhausCard>
            </ComponentBoundary>
          ) : user ? (
            <ComponentBoundary title="Confirmar Participação com sua Conta">
              <OpenRegistrationWidget
                eventCode={event.code}
                onRegistered={() => {
                  setJoiningAccount(true);
                  setStep2Active(true);
                }}
              />
            </ComponentBoundary>
          ) : mode === "choose" ? (
            <ComponentBoundary title="Escolha como Participar">
              <div className="bh-stack" style={{ gap: 16 }}>
                <div className="bh-grid-2">
                  <BauhausCard tone="yellow">
                    <div className="bh-stack" style={{ height: "100%", justifyContent: "space-between" }}>
                      <div className="bh-stack" style={{ gap: 8 }}>
                        <div className="bh-eyebrow">● RECOMENDADO</div>
                        <h2 className="bh-h2">Participar com cadastro</h2>
                        <p className="bh-help" style={{ margin: 0 }}>
                          Informe nome, e-mail e senha (WhatsApp opcional) para acessar sem guardar
                          código único e acompanhar todos os seus amigos ocultos.
                        </p>
                      </div>
                      <div>
                        <BauhausButton variant="primary" onClick={() => setMode("account")}>
                          Participar com cadastro →
                        </BauhausButton>
                      </div>
                    </div>
                  </BauhausCard>

                  <BauhausCard tone="surface">
                    <div className="bh-stack" style={{ height: "100%", justifyContent: "space-between" }}>
                      <div className="bh-stack" style={{ gap: 8 }}>
                        <div className="bh-eyebrow">▲ SEM CADASTRO</div>
                        <h2 className="bh-h2">Participar com código único</h2>
                        <p className="bh-help" style={{ margin: 0 }}>
                          Apenas seu nome é obrigatório (e-mail e WhatsApp são opcionais). Com seu
                          código único de 4 dígitos você volta quando quiser para editar dicas e ver
                          o sorteio.
                        </p>
                      </div>
                      <div>
                        <BauhausButton variant="secondary" onClick={() => setMode("guest")}>
                          Participar com código único →
                        </BauhausButton>
                      </div>
                    </div>
                  </BauhausCard>
                </div>

                <p className="bh-help" style={{ margin: 0 }}>
                  Já tem cadastro ou já participa?{" "}
                  <Link to={`/e/${event.code}/entrar`}>
                    <strong>Entrar agora</strong>
                  </Link>
                </p>
              </div>
            </ComponentBoundary>
          ) : mode === "account" ? (
            <ComponentBoundary title="Participar com Cadastro">
              <div className="bh-stack">
                <div>
                  <BauhausButton variant="outline" size="sm" onClick={() => setMode("choose")}>
                    ← Trocar opção
                  </BauhausButton>
                </div>
                <BauhausCard tone="surface">
                  <BauhausSectionHeader
                    shape="circle"
                    eyebrow="ETAPA 1 DE 2 • COM CADASTRO"
                    title="Crie seu cadastro para participar"
                    subtitle="Informe nome, e-mail e senha (WhatsApp é opcional). Na próxima etapa você poderá adicionar suas dicas de presente."
                  />
                  <form onSubmit={handleAccountJoin} className="bh-stack">
                    <BauhausInput
                      label="Seu Nome"
                      required
                      minLength={2}
                      autoComplete="name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Como todos te conhecem"
                    />
                    <div className="bh-grid-2">
                      <BauhausInput
                        label="E-mail"
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="voce@exemplo.com"
                      />
                      <BauhausInput
                        label="Senha (mín. 8 caracteres)"
                        type="password"
                        required
                        minLength={8}
                        autoComplete="new-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                      />
                    </div>
                    <BauhausInput
                      label="WhatsApp (opcional)"
                      type="tel"
                      autoComplete="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="(61) 99999-9999"
                      helpText="Opcional — preencha se quiser receber avisos pelo WhatsApp"
                    />
                    <BauhausCheckbox
                      label="Manter conectado neste dispositivo"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                    />
                    {accountError && (
                      <BauhausAlert tone="error">
                        <div className="bh-stack" style={{ gap: 8 }}>
                          <span>{accountError}</span>
                          {existingEmailConflict && (
                            <div>
                              <BauhausButton
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() =>
                                  navigate(`/e/${event.code}/entrar`, {
                                    state: { initialEmail: email.trim() },
                                  })
                                }
                              >
                                Fazer login neste evento →
                              </BauhausButton>
                            </div>
                          )}
                        </div>
                      </BauhausAlert>
                    )}
                    <div>
                      <BauhausButton type="submit" variant="primary" loading={accountSubmitting}>
                        Continuar para dicas →
                      </BauhausButton>
                    </div>
                  </form>
                </BauhausCard>
              </div>
            </ComponentBoundary>
          ) : (
            <ComponentBoundary title="Participar com Código Único">
              <div className="bh-stack">
                <div>
                  <BauhausButton variant="outline" size="sm" onClick={() => setMode("choose")}>
                    ← Trocar opção
                  </BauhausButton>
                </div>
                <OpenRegistrationWidget
                  eventCode={event.code}
                  onRegistered={({ accessCode }) => setCreatedCode(accessCode)}
                />
              </div>
            </ComponentBoundary>
          )}
        </div>
      )}
    </AsyncStateView>
  );
}
