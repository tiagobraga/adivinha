import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../api/client";
import type { PublicEventOut } from "../../api/types";
import { ToastProvider } from "../../components/resilience/ToastProvider";
import { useAuth } from "../../context/AuthContext";
import { EventPublicPage } from "../EventPublicPage";

vi.mock("qrcode", () => ({
  default: {
    toDataURL: () => Promise.resolve("data:image/png;base64,test"),
  },
}));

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
    },
  };
});

function makePublicEvent(overrides: Partial<PublicEventOut> = {}): PublicEventOut {
  const now = Date.now();
  return {
    code: "JNYH",
    title: "Amigo oculto da Família Braga",
    location: "Casa da Vó Maria",
    description: "Presentes feitos à mão",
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
    participant_names: ["Laura Fonseca Braga"],
    public_reveal: null,
    is_viewer_participant: false,
    is_viewer_organizer: false,
    viewer_event_id: null,
    ...overrides,
  };
}

describe("EventPublicPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.getPublicEvent).mockReset();
  });

  it("shows only the two action buttons for anonymous visitor on open event without inline forms", async () => {
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      loading: false,
      refreshUser: vi.fn(),
      setUser: vi.fn(),
      logout: vi.fn(),
    });
    vi.mocked(api.getPublicEvent).mockResolvedValue(makePublicEvent());

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={["/e/JNYH"]}>
          <Routes>
            <Route path="/e/:eventCode" element={<EventPublicPage />} />
            <Route path="/e/:eventCode/participar" element={<div>Tela Participar</div>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    );

    const joinBtn = await screen.findByRole("button", { name: /Participar do evento/i });
    expect(screen.getByText(/LOCAL DO EVENTO/i)).toBeInTheDocument();
    expect(screen.getByText("Casa da Vó Maria")).toBeInTheDocument();
    const enterBtn = screen.getByRole("button", { name: /Já estou participando/i });
    expect(joinBtn).toBeInTheDocument();
    expect(enterBtn).toBeInTheDocument();
    expect(screen.queryByLabelText(/Seu Nome/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Seu Código de 4 Dígitos/i)).not.toBeInTheDocument();

    fireEvent.click(joinBtn);
    expect(await screen.findByText("Tela Participar")).toBeInTheDocument();
  });

  it("shows closed list notice and only entering button when registration is closed", async () => {
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      loading: false,
      refreshUser: vi.fn(),
      setUser: vi.fn(),
      logout: vi.fn(),
    });
    vi.mocked(api.getPublicEvent).mockResolvedValue(
      makePublicEvent({
        registration_mode: "CLOSED_LIST",
        status: "DRAFT",
        can_register: false,
      }),
    );

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={["/e/FML4"]}>
          <Routes>
            <Route path="/e/:eventCode" element={<EventPublicPage />} />
            <Route path="/e/:eventCode/entrar" element={<div>Tela Entrar</div>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    );

    expect(await screen.findByText(/usa lista fechada definida pelo organizador/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Participar do evento/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Já estou participando/i }));
    expect(await screen.findByText("Tela Entrar")).toBeInTheDocument();
  });

  it("shows direct connected card without code prompts for logged-in participant", async () => {
    vi.mocked(useAuth).mockReturnValue({
      user: {
        id: "u-tiago",
        name: "Tiago Braga",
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
    vi.mocked(api.getPublicEvent).mockResolvedValue(
      makePublicEvent({ is_viewer_participant: true }),
    );

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={["/e/JNYH"]}>
          <Routes>
            <Route path="/e/:eventCode" element={<EventPublicPage />} />
            <Route path="/e/:eventCode/p" element={<div>Portal Participante</div>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    );

    expect(await screen.findByText(/Você já participa deste evento!/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Já estou participando/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Acessar Meu Sorteio & Dicas/i }));
    expect(await screen.findByText("Portal Participante")).toBeInTheDocument();
  });
});
