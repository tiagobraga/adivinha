import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../api/client";
import type { PublicEventOut } from "../../api/types";
import { ToastProvider } from "../../components/resilience/ToastProvider";
import { useAuth } from "../../context/AuthContext";
import { EventEnterPage } from "../EventEnterPage";

vi.mock("../../context/AuthContext", () => ({
  useAuth: vi.fn(),
}));

vi.mock("../../api/client", async () => {
  const actual = await vi.importActual<typeof import("../../api/client")>("../../api/client");
  return {
    ...actual,
    api: {
      ...actual.api,
      getPublicEvent: vi.fn(),
      login: vi.fn(),
      participantAccess: vi.fn(),
    },
  };
});

function makePublicEvent(overrides: Partial<PublicEventOut> = {}): PublicEventOut {
  const now = Date.now();
  return {
    code: "JNYH",
    title: "Amigo oculto da Família Braga",
    description: "",
    category: "FAMILIA",
    price_min_cents: 0,
    price_max_cents: 10000,
    currency: "BRL",
    timezone: "America/Sao_Paulo",
    event_at: new Date(now + 10 * 86400_000).toISOString(),
    public_reveal_at: new Date(now + 17 * 86400_000).toISOString(),
    registration_mode: "OPEN_REGISTRATION",
    registration_closes_at: new Date(now + 5 * 86400_000).toISOString(),
    status: "OPEN_REGISTRATION",
    can_register: true,
    is_public_revealed: false,
    is_archived: false,
    participant_count: 1,
    participant_names: ["Laura"],
    public_reveal: null,
    is_viewer_participant: false,
    is_viewer_organizer: false,
    viewer_event_id: null,
    ...overrides,
  };
}

describe("EventEnterPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.getPublicEvent).mockReset();
  });

  it("logs in via Login e Senha tab and redirects directly to participant portal when participating", async () => {
    const setUser = vi.fn();
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      loading: false,
      refreshUser: vi.fn(),
      setUser,
      logout: vi.fn(),
    });
    vi.mocked(api.getPublicEvent)
      .mockResolvedValueOnce(makePublicEvent())
      .mockResolvedValueOnce(makePublicEvent({ is_viewer_participant: true }));
    vi.mocked(api.login).mockResolvedValue({
      access_token: "acc",
      refresh_token: "ref",
      user: {
        id: "u1",
        name: "Tiago Braga",
        email: "tiago@curio.ia.br",
        phone_e164: null,
        email_verified: false,
        created_at: new Date().toISOString(),
      },
    });

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={["/e/JNYH/entrar"]}>
          <Routes>
            <Route path="/e/:eventCode/entrar" element={<EventEnterPage />} />
            <Route path="/e/:eventCode/p" element={<div>Portal do Participante</div>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    );

    fireEvent.change(await screen.findByLabelText("E-mail"), {
      target: { value: "tiago@curio.ia.br" },
    });
    fireEvent.change(screen.getByLabelText("Senha"), {
      target: { value: "Senha123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Entrar no Evento/i }));

    await waitFor(() => {
      expect(api.login).toHaveBeenCalledWith({
        email: "tiago@curio.ia.br",
        password: "Senha123!",
        remember_me: true,
      });
    });
    expect(setUser).toHaveBeenCalled();
    expect(await screen.findByText("Portal do Participante")).toBeInTheDocument();
  });

  it("authenticates directly via unique 4-digit code without PIN and navigates to participant portal", async () => {
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      loading: false,
      refreshUser: vi.fn(),
      setUser: vi.fn(),
      logout: vi.fn(),
    });
    vi.mocked(api.getPublicEvent).mockResolvedValue(makePublicEvent());
    vi.mocked(api.participantAccess).mockResolvedValue({
      step: "AUTHENTICATED",
      participant_token: "tok-unique",
      event_code: "JNYH",
      participant_name: "Tiago",
      event_title: "Amigo oculto da Família Braga",
    });

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={["/e/JNYH/entrar"]}>
          <Routes>
            <Route path="/e/:eventCode/entrar" element={<EventEnterPage />} />
            <Route path="/e/:eventCode/p" element={<div>Portal por Código</div>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    );

    fireEvent.click(await screen.findByRole("tab", { name: "Entrar com código único" }));
    fireEvent.change(screen.getByLabelText("Seu Código Único de 4 Dígitos caractere 1"), {
      target: { value: "BC7M" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Acessar Meu Sorteio & Dicas/i }));

    await waitFor(() => {
      expect(api.participantAccess).toHaveBeenCalledWith("JNYH", "BC7M", true);
    });
    expect(await screen.findByText("Portal por Código")).toBeInTheDocument();
  });
});
