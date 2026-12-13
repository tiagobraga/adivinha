import React, { useState } from "react";
import { api, ApiError } from "../../api/client";
import { useToast } from "../resilience/ToastProvider";
import { BauhausAlert } from "../ui/BauhausAlert";
import { BauhausButton } from "../ui/BauhausButton";
import { BauhausInput } from "../ui/BauhausInput";
import { BauhausSectionHeader } from "../ui/BauhausSectionHeader";

interface PasswordResetWidgetProps {
  initialEmail?: string;
  onBackToLogin: (email: string) => void;
}

export function PasswordResetWidget({ initialEmail = "", onBackToLogin }: PasswordResetWidgetProps) {
  const { notify } = useToast();

  const [step, setStep] = useState<"request" | "confirm">("request");
  const [email, setEmail] = useState(initialEmail);
  const [sentNotice, setSentNotice] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleRequestCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await api.forgotPassword(email.trim());
      setSentNotice(res.detail);
      setStep("confirm");
      notify("Verifique seu e-mail para obter o código de recuperação.", "info");
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Não foi possível solicitar o código.");
    } finally {
      setLoading(false);
    }
  };

  const handleResendCode = async () => {
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setError("Informe seu e-mail antes de reenviar o código.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await api.forgotPassword(cleanEmail);
      setSentNotice(res.detail);
      notify("Solicitação de novo código processada. Confira sua caixa de entrada.", "info");
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Erro ao reenviar código.");
    } finally {
      setLoading(false);
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (code.length !== 6) {
      setError("Informe o código de 6 dígitos enviado para seu e-mail.");
      return;
    }
    if (newPassword.length < 8) {
      setError("A nova senha deve ter pelo menos 8 caracteres.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("As senhas digitadas não coincidem.");
      return;
    }

    setLoading(true);
    try {
      const cleanEmail = email.trim();
      const res = await api.resetPassword({
        email: cleanEmail,
        code,
        new_password: newPassword,
      });
      notify(res.detail, "success");
      onBackToLogin(cleanEmail);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Não foi possível redefinir a senha.");
    } finally {
      setLoading(false);
    }
  };

  if (step === "request") {
    return (
      <form onSubmit={handleRequestCode} className="bh-stack">
        <BauhausSectionHeader
          shape="circle"
          eyebrow="RECUPERAÇÃO DE ACESSO"
          title="Esqueci minha senha"
          subtitle="Informe o e-mail da sua conta para receber um código de 6 dígitos."
        />
        <BauhausInput
          label="E-mail"
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        {error && <BauhausAlert tone="error">{error}</BauhausAlert>}
        <div className="bh-row">
          <BauhausButton type="submit" variant="primary" loading={loading}>
            Enviar código por e-mail →
          </BauhausButton>
          <BauhausButton
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setError(null);
              setStep("confirm");
            }}
          >
            Já tenho um código
          </BauhausButton>
          <BauhausButton
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onBackToLogin(email.trim())}
          >
            ← Voltar para o login
          </BauhausButton>
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={handleResetSubmit} className="bh-stack">
      <BauhausSectionHeader
        shape="square"
        eyebrow="NOVA SENHA"
        title="Redefinir senha"
        subtitle="Informe o código de 6 dígitos recebido no seu e-mail e escolha uma nova senha."
      />
      {sentNotice && <BauhausAlert tone="info">{sentNotice}</BauhausAlert>}
      <BauhausInput
        label="E-mail"
        type="email"
        required
        autoComplete="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <BauhausInput
        label="Código de 6 dígitos"
        inputMode="numeric"
        required
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
        placeholder="000000"
      />
      <BauhausInput
        label="Nova senha (mín. 8 caracteres)"
        type="password"
        required
        minLength={8}
        autoComplete="new-password"
        value={newPassword}
        onChange={(e) => setNewPassword(e.target.value)}
      />
      <BauhausInput
        label="Confirmar nova senha"
        type="password"
        required
        minLength={8}
        autoComplete="new-password"
        value={confirmPassword}
        onChange={(e) => setConfirmPassword(e.target.value)}
      />
      {error && <BauhausAlert tone="error">{error}</BauhausAlert>}
      <div className="bh-row">
        <BauhausButton type="submit" variant="primary" loading={loading}>
          Salvar nova senha →
        </BauhausButton>
        <BauhausButton type="button" variant="outline" size="sm" disabled={loading} onClick={handleResendCode}>
          Reenviar código
        </BauhausButton>
        <BauhausButton
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onBackToLogin(email.trim())}
        >
          ← Voltar para o login
        </BauhausButton>
      </div>
    </form>
  );
}
