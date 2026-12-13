import React, { useId } from "react";

interface BauhausTextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  helpText?: string;
  error?: string | null;
}

export function BauhausTextarea({ label, helpText, error, id, ...rest }: BauhausTextareaProps) {
  const autoId = useId();
  const inputId = id || autoId;

  return (
    <div className="bh-field">
      <label className="bh-label" htmlFor={inputId}>
        {label}
      </label>
      <textarea id={inputId} className="bh-textarea" aria-invalid={Boolean(error)} {...rest} />
      {helpText && !error && <span className="bh-help">{helpText}</span>}
      {error && (
        <span className="bh-error-text" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
