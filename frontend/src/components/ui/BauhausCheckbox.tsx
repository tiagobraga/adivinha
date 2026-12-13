import React, { useId } from "react";

interface BauhausCheckboxProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  helpText?: string;
}

export function BauhausCheckbox({ label, helpText, id, ...rest }: BauhausCheckboxProps) {
  const autoId = useId();
  const cbId = id || autoId;
  return (
    <label
      htmlFor={cbId}
      style={{
        display: "flex",
        alignItems: "flex-start",
        gap: 10,
        cursor: "pointer",
        fontWeight: 700,
      }}
    >
      <input
        id={cbId}
        type="checkbox"
        style={{ width: 22, height: 22, marginTop: 2, accentColor: "var(--red)" }}
        {...rest}
      />
      <span>
        {label}
        {helpText && (
          <span className="bh-help" style={{ display: "block", fontWeight: 400 }}>
            {helpText}
          </span>
        )}
      </span>
    </label>
  );
}
