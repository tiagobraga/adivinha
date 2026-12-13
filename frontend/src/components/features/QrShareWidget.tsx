import React, { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { Share } from "@capacitor/share";
import QRCode from "qrcode";
import { useToast } from "../resilience/ToastProvider";
import { BauhausButton } from "../ui/BauhausButton";
import { BauhausCard } from "../ui/BauhausCard";
import { BauhausSectionHeader } from "../ui/BauhausSectionHeader";

export function QrShareWidget({
  eventCode,
  eventTitle,
}: {
  eventCode: string;
  eventTitle: string;
}) {
  const { notify } = useToast();
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const shareUrl = `${window.location.origin.startsWith("http") ? window.location.origin : "https://adivinha.curio.ia.br"}/e/${eventCode}`;

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(shareUrl, {
      width: 280,
      margin: 2,
      color: { dark: "#121212", light: "#FFFFFF" },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl("");
      });
    return () => {
      active = false;
    };
  }, [shareUrl]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(`${shareUrl} (Código: ${eventCode})`);
      notify("Link e código copiados!", "success");
    } catch {
      notify(`Compartilhe: ${shareUrl}`, "info");
    }
  };

  const handleShare = async () => {
    const text = `Participe do amigo oculto "${eventTitle}" no Adivinha?! Código do evento: ${eventCode}`;
    try {
      if (Capacitor.isNativePlatform()) {
        await Share.share({ title: eventTitle, text, url: shareUrl, dialogTitle: "Compartilhar evento" });
        return;
      }
      if (navigator.share) {
        await navigator.share({ title: eventTitle, text, url: shareUrl });
        return;
      }
    } catch {
      // user cancelled or unavailable -> fallback to copy
    }
    await handleCopy();
  };

  return (
    <BauhausCard tone="paper">
      <BauhausSectionHeader
        shape="square"
        eyebrow="CONVIDAR & PROJETAR"
        title="QR Code & Compartilhar"
        subtitle={`Código do evento: ${eventCode}`}
      />
      <div className="bh-row" style={{ alignItems: "center", gap: 20 }}>
        {qrDataUrl && (
          <div
            style={{
              background: "#FFFFFF",
              border: "var(--border)",
              boxShadow: "var(--shadow)",
              padding: 10,
              textAlign: "center",
            }}
          >
            <img
              src={qrDataUrl}
              alt={`QR Code do evento ${eventCode}`}
              width={168}
              height={168}
              style={{ display: "block" }}
            />
            <div className="bh-mono" style={{ fontWeight: 800, fontSize: "1rem", marginTop: 6 }}>
              {eventCode}
            </div>
          </div>
        )}

        <div className="bh-stack" style={{ flex: 1, minWidth: 200 }}>
          <p style={{ margin: 0, fontSize: "0.92rem" }}>
            Envie o link no grupo da família ou trabalho, ou projete o QR Code na tela.
          </p>
          <div className="bh-row">
            <BauhausButton variant="secondary" size="sm" onClick={handleShare}>
              Compartilhar Link
            </BauhausButton>
            <BauhausButton variant="outline" size="sm" onClick={handleCopy}>
              Copiar Código
            </BauhausButton>
            {qrDataUrl && (
              <a
                href={qrDataUrl}
                download={`adivinha-qr-${eventCode}.png`}
                className="bh-btn bh-btn--outline bh-btn--sm"
              >
                Baixar QR
              </a>
            )}
          </div>
        </div>
      </div>
    </BauhausCard>
  );
}
