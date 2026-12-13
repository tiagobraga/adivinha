import React from "react";
import { BauhausInput } from "./BauhausInput";

interface CurrencyRangeInputProps {
  minReais: string;
  maxReais: string;
  onMinChange: (v: string) => void;
  onMaxChange: (v: string) => void;
}

export function CurrencyRangeInput({
  minReais,
  maxReais,
  onMinChange,
  onMaxChange,
}: CurrencyRangeInputProps) {
  return (
    <div className="bh-grid-2">
      <BauhausInput
        label="Valor mínimo (R$)"
        type="number"
        min="0"
        step="1"
        placeholder="Ex: 50"
        value={minReais}
        onChange={(e) => onMinChange(e.target.value)}
        helpText="Opcional"
      />
      <BauhausInput
        label="Valor máximo (R$)"
        type="number"
        min="0"
        step="1"
        placeholder="Ex: 100"
        value={maxReais}
        onChange={(e) => onMaxChange(e.target.value)}
        helpText="Opcional"
      />
    </div>
  );
}
