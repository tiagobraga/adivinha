import React, { useState } from "react";
import { useLocation } from "react-router-dom";
import { api, ApiError } from "../../api/client";
import { useAuth } from "../../context/AuthContext";
import {
  clearDeferredEmailVerificationBanner,
  isEmailVerificationBannerDeferred,
} from "../../utils/emailVerificationReminder";
import { useToast } from "../resilience/ToastProvider";
import { BauhausButton } from "../ui/BauhausButton";
import { BauhausCard } from "../ui/BauhausCard";
import { BauhausInput } from "../ui/BauhausInput";

/** Global reminder prompting logged-in users with unverified emails to confirm their 6-digit code. */
export function EmailVerificationBannerWidget() {
  const { user, setUser } = useAuth();
  const { pathname } = useLocation();
  const { notify } = useToast();
  const [code, setCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);

  if (!user || user.email_verified) {
    return null;
  }
  if (pathname === "/entrar") {
    return null;
  }
  if (isEmailVerificationBannerDeferred(user.id) && pathname !== "/painel") {
    return null;
  }

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const updated = await api.verifyEmail(code.trim());
      setUser(updated);
      clearDeferredEmailVerificationBanner();
      setCode("");
      notify("E-mail confirmado e participações vinculadas!", "success");
    } catch (err) {
      notify(err instanceof ApiError ? err.detail : "Código inválido ou expirado.", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    setResending(true);
    try {
      const res = await api.resendVerification();
      notify(res.detail || "Novo código enviado!", "info");
    } catch (err) {
      notify(err instanceof ApiError ? err.detail : "Não foi possível reenviar agora.", "error");
    } finally {
      setResending(false);
    }
  };

  return (
    <div style={{ marginBottom: 20 }}>
      <BauhausCard tone="yellow">
        <form onSubmit={handleVerify} className="bh-stack" style={{ gap: 10 }}>
          <div className="bh-eyebrow">● CONFIRME SEU E-MAIL</div>
          <div style={{ fontWeight: 700 }}>
            Seu e-mail ({user.email}) ainda não foi confirmado.
          </div>
          <p className="bh-help" style={{ margin: 0 }}>
            Digite o código de 6 dígitos enviado para seu e-mail para proteger sua conta e vincular
            convites automaticamente.
          </p>
          <div className="bh-row" style={{ alignItems: "flex-end" }}>
            <div style={{ minWidth: 160 }}>
              <BauhausInput
                label="Código (6 dígitos)"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="000000"
                required
              />
            </div>
            <BauhausButton type="submit" variant="dark" size="sm" loading={submitting}>
              Confirmar E-mail
            </BauhausButton>
            <BauhausButton
              type="button"
              variant="outline"
              size="sm"
              loading={resending}
              onClick={handleResend}
            >
              Reenviar código
            </BauhausButton>
          </div>
        </form>
      </BauhausCard>
    </div>
  );
}
