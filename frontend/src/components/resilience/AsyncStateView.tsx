import React from "react";
import { BauhausButton } from "../ui/BauhausButton";
import { BauhausEmptyState } from "../ui/BauhausEmptyState";
import { BauhausSkeleton } from "../ui/BauhausSkeleton";

interface AsyncStateViewProps {
  loading: boolean;
  error: string | null;
  empty?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  onRetry?: () => void;
  children: React.ReactNode;
}

export function AsyncStateView({
  loading,
  error,
  empty = false,
  emptyTitle = "Nada por aqui ainda",
  emptyDescription = "Nenhum registro encontrado.",
  onRetry,
  children,
}: AsyncStateViewProps) {
  if (loading) {
    return <BauhausSkeleton lines={3} />;
  }
  if (error) {
    return (
      <div className="bh-alert bh-alert--error" role="alert">
        <strong>Não foi possível carregar</strong>
        <span>{error}</span>
        {onRetry && (
          <div>
            <BauhausButton variant="outline" size="sm" onClick={onRetry}>
              Tentar novamente
            </BauhausButton>
          </div>
        )}
      </div>
    );
  }
  if (empty) {
    return <BauhausEmptyState title={emptyTitle} description={emptyDescription} />;
  }
  return <>{children}</>;
}
