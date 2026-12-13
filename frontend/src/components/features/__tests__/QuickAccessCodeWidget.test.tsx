import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAuth } from "../../../context/AuthContext";
import { QuickAccessCodeWidget } from "../QuickAccessCodeWidget";

vi.mock("../../../context/AuthContext", () => ({
  useAuth: vi.fn(),
}));

describe("QuickAccessCodeWidget", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("hides participant code input and navigates directly to event when user is logged in", () => {
    vi.mocked(useAuth).mockReturnValue({
      user: {
        id: "u1",
        name: "Tiago",
        email: "tiago@curio.ia.br",
        phone_e164: "+5561999999999",
        email_verified: true,
        created_at: new Date().toISOString(),
      },
      loading: false,
      refreshUser: vi.fn(),
      setUser: vi.fn(),
      logout: vi.fn(),
    });

    render(
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route path="/" element={<QuickAccessCodeWidget />} />
          <Route path="/e/:eventCode" element={<div data-testid="event-route">Evento JNYH</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText("Acessar um Evento")).toBeInTheDocument();
    expect(screen.getByLabelText("Código do Evento caractere 1")).toBeInTheDocument();
    expect(screen.queryByLabelText(/Seu Código de Participante/i)).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Código do Evento caractere 1"), {
      target: { value: "JNYH" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Acessar Evento/i }));

    expect(screen.getByTestId("event-route")).toHaveTextContent("Evento JNYH");
  });

  it("renders both event and participant code inputs when anonymous", () => {
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      loading: false,
      refreshUser: vi.fn(),
      setUser: vi.fn(),
      logout: vi.fn(),
    });

    render(
      <MemoryRouter initialEntries={["/"]}>
        <QuickAccessCodeWidget />
      </MemoryRouter>,
    );

    expect(screen.getByText("Entrar com Códigos")).toBeInTheDocument();
    expect(screen.getByLabelText("Código do Evento caractere 1")).toBeInTheDocument();
    expect(
      screen.getByLabelText("Seu Código de Participante (opcional) caractere 1"),
    ).toBeInTheDocument();
  });
});
