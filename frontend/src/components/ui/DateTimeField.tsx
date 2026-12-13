import React from "react";
import { BauhausInput } from "./BauhausInput";

interface DateTimeFieldProps {
  label: string;
  value: string;
  onChange: (next: string) => void;
  helpText?: string;
  error?: string | null;
  required?: boolean;
  max?: string;
  min?: string;
}

export function DateTimeField({
  label,
  value,
  onChange,
  helpText,
  error,
  required,
  min,
  max,
}: DateTimeFieldProps) {
  return (
    <BauhausInput
      label={label}
      type="datetime-local"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      helpText={helpText}
      error={error}
      required={required}
      min={min}
      max={max}
    />
  );
}
