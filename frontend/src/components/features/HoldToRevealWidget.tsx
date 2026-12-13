import React, { useCallback, useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { Haptics, ImpactStyle } from "@capacitor/haptics";
import type { MatchOut } from "../../api/types";
import { BauhausButton } from "../ui/BauhausButton";
import { BauhausProgressBar } from "../ui/BauhausProgressBar";
import { MatchWishlistViewWidget } from "./MatchWishlistViewWidget";

interface HoldToRevealWidgetProps {
  match: MatchOut;
  holdDurationMs?: number;
}

export function HoldToRevealWidget({ match, holdDurationMs = 900 }: HoldToRevealWidgetProps) {
  const [holding, setHolding] = useState(false);
  const [progress, setProgress] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [accessiblePinned, setAccessiblePinned] = useState(false);
  const timerRef = useRef<number | null>(null);
  const startRef = useRef<number>(0);

  const stopHolding = useCallback(() => {
    setHolding(false);
    setProgress(0);
    if (!accessiblePinned) {
      setRevealed(false);
    }
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, [accessiblePinned]);

  const startHolding = useCallback(() => {
    if (accessiblePinned) return;
    setHolding(true);
    startRef.current = Date.now();
    setProgress(5);
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
    }
    timerRef.current = window.setInterval(() => {
      const elapsed = Date.now() - startRef.current;
      const pct = Math.min(100, Math.round((elapsed / holdDurationMs) * 100));
      setProgress(pct);
      if (elapsed >= holdDurationMs) {
        if (timerRef.current !== null) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        setRevealed(true);
        if (Capacitor.isNativePlatform()) {
          void Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {});
        }
      }
    }, 40);
  }, [accessiblePinned, holdDurationMs]);

  useEffect(() => {
    const onBlur = () => {
      setAccessiblePinned(false);
      setRevealed(false);
      setHolding(false);
      setProgress(0);
    };
    const onVis = () => {
      if (document.hidden) onBlur();
    };
    window.addEventListener("blur", onBlur);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", onVis);
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
      }
    };
  }, []);

  const isVisible = revealed || accessiblePinned;

  return (
    <div className="bh-stack">
      <div
        data-testid="reveal-curtain"
        className={`bh-reveal-curtain ${isVisible ? "bh-reveal-curtain--open" : ""}`}
        tabIndex={0}
        role="button"
        aria-pressed={isVisible}
        aria-label={isVisible ? "Amigo oculto revelado" : "Segure para revelar quem você sorteou"}
        onPointerDown={startHolding}
        onPointerUp={stopHolding}
        onPointerCancel={stopHolding}
        onPointerLeave={stopHolding}
        onKeyDown={(e) => {
          if ((e.key === " " || e.key === "Enter") && !holding && !accessiblePinned) {
            e.preventDefault();
            startHolding();
          }
        }}
        onKeyUp={(e) => {
          if (e.key === " " || e.key === "Enter") {
            e.preventDefault();
            stopHolding();
          }
        }}
      >
        {!isVisible ? (
          <div className="bh-stack" style={{ alignItems: "center", textAlign: "center" }}>
            <div className="bh-eyebrow" style={{ color: "var(--yellow)" }}>
              ■ ÁREA PROTEGIDA CONTRA CURIOSOS
            </div>
            <h2 className="bh-h2" style={{ color: "#FFFFFF" }}>
              Segure aqui para revelar quem você tirou
            </h2>
            <p style={{ margin: 0, color: "#E5E0D4", fontSize: "0.92rem" }}>
              Mantenha pressionado para ver o nome e as dicas. Ao soltar ou trocar de aba, o nome oculta novamente.
            </p>
            {holding && (
              <div style={{ width: "100%", maxWidth: 280 }}>
                <BauhausProgressBar current={progress} total={100} />
              </div>
            )}
          </div>
        ) : (
          <div className="bh-stack" data-testid="revealed-match-content">
            <div className="bh-eyebrow" style={{ color: "var(--red)" }}>
              ■ SEU AMIGO OCULTO É
            </div>
            <div
              style={{
                fontSize: "clamp(1.8rem, 5vw, 2.5rem)",
                fontWeight: 900,
                lineHeight: 1.1,
              }}
            >
              {match.receiver_name}
            </div>
            <MatchWishlistViewWidget match={match} />
          </div>
        )}
      </div>

      <div className="bh-row-between">
        <span className="bh-help">
          Dica: você também recebeu a confirmação privada por e-mail / WhatsApp.
        </span>
        <BauhausButton
          variant="outline"
          size="sm"
          onClick={() => {
            if (accessiblePinned) {
              setAccessiblePinned(false);
              setRevealed(false);
            } else {
              setAccessiblePinned(true);
              setRevealed(true);
            }
          }}
        >
          {accessiblePinned ? "Ocultar novamente" : "Modo acessível (alternar)"}
        </BauhausButton>
      </div>
    </div>
  );
}
