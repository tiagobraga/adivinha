import React, { useId } from "react";

interface BauhausInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  helpText?: string;
  error?: string | null;
}

export function BauhausInput({ label, helpText, error, id, ...rest }: BauhausInputProps) {
  const autoId = useId();
  const inputId = id || autoId;

  return (
    <div className="bh-field">
      <label className="bh-label" htmlFor={inputId}>
        {label}
      </label>
      <input id={inputId} className="bh-input" aria-invalid={Boolean(error)} {...rest} />
      {helpText && !error && <span className="bh-help">{helpText}</span>}
      {error && (
        <span className="bh-error-text" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
