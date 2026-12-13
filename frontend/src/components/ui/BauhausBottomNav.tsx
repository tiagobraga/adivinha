import React from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";

export function BauhausBottomNav() {
  const { pathname } = useLocation();
  const { user } = useAuth();

  return (
    <nav className="bh-bottom-nav" aria-label="Navegação móvel">
      <Link to="/" className="bh-bottom-nav-item" aria-current={pathname === "/" ? "page" : undefined}>
        <span aria-hidden="true">●</span>
        <span>Códigos</span>
      </Link>
      <Link
        to={user ? "/painel" : "/entrar"}
        className="bh-bottom-nav-item"
        aria-current={pathname === "/painel" || pathname === "/entrar" ? "page" : undefined}
      >
        <span aria-hidden="true">■</span>
        <span>{user ? "Eventos" : "Entrar"}</span>
      </Link>
      <Link
        to={user ? "/criar" : "/entrar"}
        className="bh-bottom-nav-item"
        aria-current={pathname === "/criar" ? "page" : undefined}
      >
        <span aria-hidden="true">▲</span>
        <span>Criar</span>
      </Link>
      {user && (
        <Link
          to="/perfil"
          className="bh-bottom-nav-item"
          aria-current={pathname === "/perfil" ? "page" : undefined}
        >
          <span aria-hidden="true">◎</span>
          <span>Conta</span>
        </Link>
      )}
    </nav>
  );
}
