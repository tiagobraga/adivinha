import React, { useId } from "react";

interface PinInputProps {
  label: string;
  value: string;
  onChange: (next: string) => void;
  helpText?: string;
  error?: string | null;
  placeholder?: string;
}

export function PinInput({
  label,
  value,
  onChange,
  helpText = "De 4 a 6 números",
  error,
  placeholder = "••••",
}: PinInputProps) {
  const id = useId();
  return (
    <div className="bh-field">
      <label className="bh-label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="bh-input bh-mono"
        type="password"
        inputMode="numeric"
        pattern="[0-9]{4,6}"
        maxLength={6}
        autoComplete="one-time-code"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))}
        style={{ letterSpacing: "0.35em", fontSize: "1.25rem", fontWeight: 800, maxWidth: 220 }}
      />
      {helpText && !error && <span className="bh-help">{helpText}</span>}
      {error && (
        <span className="bh-error-text" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
