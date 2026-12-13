import React, { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { api, ApiError } from "../api/client";
import type { MatchOut, ParticipantMeOut } from "../api/types";
import { CalendarExportWidget } from "../components/features/CalendarExportWidget";
import { DrawActionWidget } from "../components/features/DrawActionWidget";
import { HoldToRevealWidget } from "../components/features/HoldToRevealWidget";
import { PinGateWidget } from "../components/features/PinGateWidget";
import { SecretMailWidget } from "../components/features/SecretMailWidget";
import { WishListEditorWidget } from "../components/features/WishListEditorWidget";
import { ComponentBoundary } from "../components/resilience/ComponentBoundary";
import { useToast } from "../components/resilience/ToastProvider";
import { BauhausAlert } from "../components/ui/BauhausAlert";
import { BauhausBadge } from "../components/ui/BauhausBadge";
import { BauhausButton } from "../components/ui/BauhausButton";
import { BauhausCard } from "../components/ui/BauhausCard";
import { BauhausSkeleton } from "../components/ui/BauhausSkeleton";
import { PriceRangeTag } from "../components/ui/PriceRangeTag";
import { normalizeCodeChar } from "../components/ui/CodeInput4";
import { useAuth } from "../context/AuthContext";
import { formatDateTimeInZone } from "../utils/dates";

export function ParticipantPortalPage() {
  const { eventCode = "" } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { notify } = useToast();
  const normCode = normalizeCodeChar(eventCode);
  const prefilled = (location.state as { prefilledAccessCode?: string } | null)?.prefilledAccessCode || "";

  const [me, setMe] = useState<ParticipantMeOut | null>(null);
  const [match, setMatch] = useState<MatchOut | null>(null);
  const [needsPinGate, setNeedsPinGate] = useState(false);
  const [showManualPinGate, setShowManualPinGate] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadPortal = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const profile = await api.getParticipantMe(normCode);
      setMe(profile);
      setNeedsPinGate(false);
      if (profile.has_drawn) {
        const m = await api.getMyMatch(normCode);
        setMatch(m);
      } else {
        setMatch(null);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 410) {
        navigate(`/e/${normCode}`, { replace: true });
        return;
      }
      if (err instanceof ApiError && err.status === 401) {
        setNeedsPinGate(true);
      } else {
        setError(err instanceof ApiError ? err.detail : "Erro ao carregar sua área.");
      }
    } finally {
      setLoading(false);
    }
  }, [normCode, navigate]);

  useEffect(() => {
    setShowManualPinGate(false);
  }, [normCode, user?.id]);

  useEffect(() => {
    if (authLoading) return;
    void loadPortal();
  }, [loadPortal, authLoading, user?.id]);

  const handleParticipantLogout = async () => {
    await api.participantLogout(normCode);
    setMe(null);
    setMatch(null);
    setNeedsPinGate(true);
    notify("Acesso desconectado deste dispositivo.", "info");
  };

  if (loading) {
    return <BauhausSkeleton lines={4} />;
  }

  if (needsPinGate) {
    if (user && !showManualPinGate) {
      return (
        <div style={{ maxWidth: 560, margin: "0 auto" }} className="bh-stack">
          <BauhausCard tone="yellow">
            <div className="bh-stack">
              <div className="bh-eyebrow">ACESSO DO PARTICIPANTE</div>
              <h2 className="bh-h2">
                Sua conta ({user.email}) ainda não está vinculada a este evento
              </h2>
              <p className="bh-help" style={{ margin: 0 }}>
                Entre na página do evento para fazer sua inscrição com esta conta ou, se o
                organizador cadastrou você com outro contato, informe o código de 4 dígitos.
              </p>
              <div className="bh-row">
                <Link to={`/e/${normCode}`} className="bh-btn bh-btn--primary">
                  Ir para a página do evento
                </Link>
                <BauhausButton
                  type="button"
                  variant="outline"
                  onClick={() => setShowManualPinGate(true)}
                >
                  Tenho um código de 4 dígitos (outro contato)
                </BauhausButton>
              </div>
            </div>
          </BauhausCard>
        </div>
      );
    }
    return (
      <div style={{ maxWidth: 560, margin: "0 auto" }} className="bh-stack">
        <ComponentBoundary title="Desbloquear Acesso">
          <PinGateWidget eventCode={normCode} initialAccessCode={prefilled} onUnlocked={loadPortal} />
        </ComponentBoundary>
        <div>
          <Link to={`/e/${normCode}`} className="bh-btn bh-btn--outline bh-btn--sm">
            ← Voltar para a página do evento
          </Link>
        </div>
      </div>
    );
  }

  if (error) {
    return <BauhausAlert tone="error">{error}</BauhausAlert>;
  }

  if (!me) return null;

  return (
    <div className="bh-stack" style={{ gap: 20 }}>
      <ComponentBoundary title="Cabeçalho do Participante">
        <BauhausCard tone="surface">
          <div className="bh-stack" style={{ gap: 8 }}>
            <div className="bh-row">
              <BauhausBadge tone="blue">EVENTO {me.event_code}</BauhausBadge>
              {!user && <BauhausBadge tone="yellow">SEU CÓDIGO: {me.access_code}</BauhausBadge>}
              <PriceRangeTag minCents={me.price_min_cents} maxCents={me.price_max_cents} />
            </div>
            <h1 className="bh-h1">{me.event_title}</h1>
            <p style={{ margin: 0 }}>
              Olá, <strong>{me.display_name}</strong>! Data: {formatDateTimeInZone(me.event_at, me.timezone)}
              {me.event_location ? ` • Local: ${me.event_location}` : ""}
            </p>
            {me.event_description && (
              <p className="bh-muted" style={{ margin: 0 }}>
                {me.event_description}
              </p>
            )}
            <div className="bh-row">
              <CalendarExportWidget eventCode={me.event_code} />
              <Link to={`/e/${me.event_code}`} className="bh-btn bh-btn--outline bh-btn--sm">
                Ver Página do Evento
              </Link>
              {!user && (
                <BauhausButton variant="outline" size="sm" onClick={handleParticipantLogout}>
                  Sair deste acesso
                </BauhausButton>
              )}
            </div>
          </div>
        </BauhausCard>
      </ComponentBoundary>

      <ComponentBoundary title="Sorteio e Revelação">
        {me.has_drawn && match ? (
          <HoldToRevealWidget match={match} />
        ) : me.can_draw ? (
          <DrawActionWidget
            eventCode={me.event_code}
            onDrawn={(drawnMatch) => {
              setMatch(drawnMatch);
              setMe((prev) => (prev ? { ...prev, has_drawn: true, can_draw: false } : prev));
            }}
          />
        ) : (
          <BauhausAlert tone="info" title="Aguardando liberação do sorteio">
            O organizador ainda está fechando a lista de participantes. Enquanto isso, já deixe suas dicas de presente preenchidas abaixo!
          </BauhausAlert>
        )}
      </ComponentBoundary>

      <ComponentBoundary title="Minhas Dicas de Presente">
        <WishListEditorWidget me={me} onUpdated={setMe} />
      </ComponentBoundary>

      <ComponentBoundary title="Correio Secreto">
        <SecretMailWidget eventCode={me.event_code} hasDrawn={me.has_drawn} />
      </ComponentBoundary>
    </div>
  );
}
