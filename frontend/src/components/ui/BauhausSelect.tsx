import React, { useId } from "react";

interface Option {
  value: string;
  label: string;
}

interface BauhausSelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  options: Option[];
  helpText?: string;
}

export function BauhausSelect({ label, options, helpText, id, ...rest }: BauhausSelectProps) {
  const autoId = useId();
  const selectId = id || autoId;

  return (
    <div className="bh-field">
      <label className="bh-label" htmlFor={selectId}>
        {label}
      </label>
      <select id={selectId} className="bh-select" {...rest}>
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      {helpText && <span className="bh-help">{helpText}</span>}
    </div>
  );
}
