import React, { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api, ApiError } from "../api/client";
import { PasswordResetWidget } from "../components/features/PasswordResetWidget";
import { ComponentBoundary } from "../components/resilience/ComponentBoundary";
import { useToast } from "../components/resilience/ToastProvider";
import { BauhausAlert } from "../components/ui/BauhausAlert";
import { BauhausButton } from "../components/ui/BauhausButton";
import { BauhausCard } from "../components/ui/BauhausCard";
import { BauhausCheckbox } from "../components/ui/BauhausCheckbox";
import { BauhausInput } from "../components/ui/BauhausInput";
import { BauhausSectionHeader } from "../components/ui/BauhausSectionHeader";
import { BauhausTabs } from "../components/ui/BauhausTabs";
import { useAuth } from "../context/AuthContext";

export function AuthPage() {
  const { setUser } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const rawNext = searchParams.get("next") || "";
  const safeNext = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/painel";

  const [tab, setTab] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [verifyStep, setVerifyStep] = useState(false);
  const [resetStep, setResetStep] = useState(() => searchParams.get("recuperar") === "1");
  const [verifyCode, setVerifyCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (searchParams.get("recuperar") === "1") {
      setResetStep(true);
    }
  }, [searchParams]);

  const handleBackToLogin = (savedEmail: string) => {
    if (savedEmail) {
      setEmail(savedEmail);
    }
    setPassword("");
    setError(null);
    setTab("login");
    setResetStep(false);
    if (searchParams.has("recuperar")) {
      const next = new URLSearchParams(searchParams);
      next.delete("recuperar");
      setSearchParams(next, { replace: true });
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await api.login({ email, password, remember_me: rememberMe });
      setUser(res.user);
      notify(`Bem-vindo(a), ${res.user.name}!`, "success");
      navigate(safeNext);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Erro ao fazer login.");
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await api.register({
        name,
        email,
        phone: phone.trim() || undefined,
        password,
        remember_me: rememberMe,
      });
      setUser(res.user);
      setVerifyStep(true);
      notify("Conta criada! Enviamos um código de 6 dígitos para o seu e-mail.", "success");
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Erro ao criar conta.");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const u = await api.verifyEmail(verifyCode.trim());
      setUser(u);
      notify("E-mail verificado com sucesso!", "success");
      navigate(safeNext);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Código inválido.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ maxWidth: 520, margin: "0 auto" }}>
      <ComponentBoundary title="Autenticação">
        <BauhausCard tone="surface">
          {verifyStep ? (
            <form onSubmit={handleVerifyEmail} className="bh-stack">
              <BauhausSectionHeader
                shape="triangle"
                eyebrow="VERIFICAÇÃO DE E-MAIL"
                title="Confirme seu E-mail"
                subtitle="Enviamos um código de 6 dígitos para proteger suas participações e vincular seus eventos."
              />
              <BauhausInput
                label="Código de 6 dígitos"
                value={verifyCode}
                onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="000000"
                required
              />
              {error && <BauhausAlert tone="error">{error}</BauhausAlert>}
              <div className="bh-row">
                <BauhausButton type="submit" variant="primary" loading={loading}>
                  Confirmar E-mail
                </BauhausButton>
                <BauhausButton variant="outline" onClick={() => navigate(safeNext)}>
                  Verificar depois
                </BauhausButton>
              </div>
            </form>
          ) : resetStep ? (
            <ComponentBoundary title="Recuperação de Senha">
              <PasswordResetWidget initialEmail={email} onBackToLogin={handleBackToLogin} />
            </ComponentBoundary>
          ) : (
            <div className="bh-stack">
              <BauhausTabs
                activeId={tab}
                onSelect={(id) => {
                  setTab(id as "login" | "register");
                  setError(null);
                }}
                tabs={[
                  { id: "login", label: "Entrar" },
                  { id: "register", label: "Criar Conta" },
                ]}
              />

              {tab === "login" ? (
                <form onSubmit={handleLogin} className="bh-stack">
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
                  {error && <BauhausAlert tone="error">{error}</BauhausAlert>}
                  <div className="bh-row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                    <BauhausButton type="submit" variant="primary" loading={loading}>
                      Entrar →
                    </BauhausButton>
                    <BauhausButton
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setError(null);
                        setResetStep(true);
                      }}
                    >
                      Esqueci minha senha
                    </BauhausButton>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleRegister} className="bh-stack">
                  <BauhausInput
                    label="Seu Nome"
                    required
                    minLength={2}
                    autoComplete="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                  <BauhausInput
                    label="E-mail"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                  <BauhausInput
                    label="WhatsApp (opcional)"
                    type="tel"
                    autoComplete="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="(61) 99999-9999"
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
                  <BauhausCheckbox
                    label="Manter conectado neste dispositivo"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                  />
                  {error && <BauhausAlert tone="error">{error}</BauhausAlert>}
                  <BauhausButton type="submit" variant="secondary" loading={loading}>
                    Criar Conta →
                  </BauhausButton>
                </form>
              )}
            </div>
          )}
        </BauhausCard>
      </ComponentBoundary>
    </div>
  );
}
