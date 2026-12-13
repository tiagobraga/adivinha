import React, { useId, useRef } from "react";

interface CodeInput4Props {
  label: string;
  value: string;
  onChange: (next: string) => void;
  helpText?: string;
  disabled?: boolean;
}

export function normalizeCodeChar(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function CodeInput4({ label, value, onChange, helpText, disabled }: CodeInput4Props) {
  const groupId = useId();
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const clean = normalizeCodeChar(value).slice(0, 4);
  const chars = [0, 1, 2, 3].map((i) => clean[i] || "");

  const setCharAt = (idx: number, raw: string) => {
    const pasted = normalizeCodeChar(raw);
    if (pasted.length > 1) {
      const next = pasted.slice(0, 4);
      onChange(next);
      const focusIdx = Math.min(next.length, 3);
      refs.current[focusIdx]?.focus();
      return;
    }
    const nextChars = [...chars];
    nextChars[idx] = pasted;
    onChange(nextChars.join("").slice(0, 4));
    if (pasted && idx < 3) {
      refs.current[idx + 1]?.focus();
    }
  };

  const handleKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !chars[idx] && idx > 0) {
      refs.current[idx - 1]?.focus();
    }
  };

  return (
    <div className="bh-field">
      <span id={groupId} className="bh-label">
        {label}
      </span>
      <div className="bh-code-boxes" role="group" aria-labelledby={groupId}>
        {chars.map((ch, idx) => (
          <input
            key={idx}
            ref={(el) => {
              refs.current[idx] = el;
            }}
            className="bh-code-cell"
            type="text"
            inputMode="text"
            autoCapitalize="characters"
            autoComplete="off"
            maxLength={4}
            value={ch}
            disabled={disabled}
            aria-label={`${label} caractere ${idx + 1}`}
            onChange={(e) => setCharAt(idx, e.target.value)}
            onKeyDown={(e) => handleKeyDown(idx, e)}
          />
        ))}
      </div>
      {helpText && <span className="bh-help">{helpText}</span>}
    </div>
  );
}
