import React from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { BauhausButton } from "./BauhausButton";
import { GeometricMark } from "./GeometricMark";

export function BauhausHeader() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const loginHref = location.pathname.startsWith("/e/")
    ? `/entrar?next=${encodeURIComponent(location.pathname)}`
    : "/entrar";

  return (
    <header className="bh-header">
      <div className="bh-tricolor" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <div className="bh-header-inner">
        <Link to="/" className="bh-brand" aria-label="Adivinha? Página inicial">
          <GeometricMark size={26} />
          <span>Adivinha?</span>
        </Link>

        <nav className="bh-nav-desktop" aria-label="Navegação principal">
          <Link to="/" className="bh-btn bh-btn--outline bh-btn--sm">
            Entrar com código
          </Link>
          {user ? (
            <>
              <Link to="/painel" className="bh-btn bh-btn--yellow bh-btn--sm">
                Meus Eventos
              </Link>
              <Link to="/criar" className="bh-btn bh-btn--primary bh-btn--sm">
                + Criar Evento
              </Link>
              <Link to="/perfil" className="bh-btn bh-btn--outline bh-btn--sm">
                Conta
              </Link>
              <BauhausButton
                variant="dark"
                size="sm"
                onClick={async () => {
                  await logout();
                  navigate("/");
                }}
              >
                Sair
              </BauhausButton>
            </>
          ) : (
            <Link to={loginHref} className="bh-btn bh-btn--secondary bh-btn--sm">
              Login / Criar Conta
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
