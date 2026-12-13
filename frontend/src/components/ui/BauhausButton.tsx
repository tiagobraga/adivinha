import React from "react";

export type ButtonVariant = "primary" | "secondary" | "yellow" | "outline" | "dark";
export type ButtonSize = "md" | "sm";

interface BauhausButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

export function BauhausButton({
  variant = "primary",
  size = "md",
  loading = false,
  disabled,
  className = "",
  children,
  type = "button",
  ...rest
}: BauhausButtonProps) {
  const cls = [
    "bh-btn",
    `bh-btn--${variant}`,
    size === "sm" ? "bh-btn--sm" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <button type={type} className={cls} disabled={disabled || loading} {...rest}>
      {loading ? "Aguarde..." : children}
    </button>
  );
}
