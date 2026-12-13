import React from "react";

interface Props {
  title?: string;
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

/**
 * Isolates rendering/runtime errors inside a single page widget so sibling
 * components keep functioning cleanly.
 */
export class ComponentBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || "Erro inesperado ao exibir este bloco.",
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error(`[ComponentBoundary:${this.props.title || "widget"}]`, error, info.componentStack);
  }

  handleRetry = (): void => {
    this.setState({ hasError: false, message: "" });
  };

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <section
          className="bh-alert bh-alert--error"
          role="alert"
          data-testid="component-boundary-fallback"
        >
          <div className="bh-eyebrow" style={{ color: "var(--red)" }}>
            ■ BLOQUEIO ISOLADO
          </div>
          <h3 className="bh-h3">
            {this.props.title ? `Não foi possível carregar: ${this.props.title}` : "Erro neste bloco"}
          </h3>
          <p className="bh-muted" style={{ margin: 0 }}>
            Os outros recursos da tela continuam funcionando normalmente.
          </p>
          <div>
            <button type="button" className="bh-btn bh-btn--outline bh-btn--sm" onClick={this.handleRetry}>
              Recarregar bloco
            </button>
          </div>
        </section>
      );
    }
    return this.props.children;
  }
}
