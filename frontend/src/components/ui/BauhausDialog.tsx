import React, { useEffect, useId, useRef } from "react";
import { BauhausButton } from "./BauhausButton";

interface BauhausDialogProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function BauhausDialog({ open, title, onClose, children, footer }: BauhausDialogProps) {
  const ref = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      if (typeof el.showModal === "function") {
        el.showModal();
      } else {
        el.setAttribute("open", "true");
      }
    } else if (!open && el.open) {
      if (typeof el.close === "function") {
        el.close();
      } else {
        el.removeAttribute("open");
      }
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="bh-dialog"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) {
          onClose();
        }
      }}
    >
      <div className="bh-tricolor" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <div className="bh-dialog-body bh-stack">
        <div className="bh-row-between">
          <h3 id={titleId} className="bh-h3">
            {title}
          </h3>
          <BauhausButton variant="outline" size="sm" onClick={onClose} aria-label="Fechar janela">
            ✕
          </BauhausButton>
        </div>
        <div>{children}</div>
        {footer && <div className="bh-row" style={{ justifyContent: "flex-end" }}>{footer}</div>}
      </div>
    </dialog>
  );
}
