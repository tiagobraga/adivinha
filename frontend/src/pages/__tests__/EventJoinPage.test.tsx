import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../api/client";
import type { PublicEventOut } from "../../api/types";
import { ToastProvider } from "../../components/resilience/ToastProvider";
import { useAuth } from "../../context/AuthContext";
import { EventJoinPage } from "../EventJoinPage";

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
      register: vi.fn(),
      publicRegister: vi.fn(),
      updateWishlist: vi.fn(),
    },
  };
});

function makeOpenEvent(): PublicEventOut {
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
  };
}

describe("EventJoinPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
    vi.mocked(api.getPublicEvent).mockResolvedValue(makeOpenEvent());
  });

  it("runs clean Step 1 signup, advances to optional Step 2 gift hints, saves hints, and navigates", async () => {
    const setUser = vi.fn();
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      loading: false,
      refreshUser: vi.fn(),
      setUser,
      logout: vi.fn(),
    });
    vi.mocked(api.register).mockResolvedValue({
      access_token: "acc-1",
      refresh_token: "ref-1",
      user: {
        id: "u-new-1",
        name: "Carlos Silva",
        email: "carlos@curio.ia.br",
        phone_e164: null,
        email_verified: false,
        created_at: new Date().toISOString(),
      },
    });
    vi.mocked(api.publicRegister).mockResolvedValue({
      detail: "Cadastro realizado!",
      event_code: "JNYH",
      access_code: "ZZ99",
      display_name: "Carlos Silva",
    });
    vi.mocked(api.updateWishlist).mockResolvedValue({} as never);

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={["/e/JNYH/participar"]}>
          <Routes>
            <Route path="/e/:eventCode/participar" element={<EventJoinPage />} />
            <Route path="/e/:eventCode/p" element={<div>Portal Direto</div>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    );

    fireEvent.click(await screen.findByRole("button", { name: /Participar com cadastro/i }));

    // Step 1 must not show gift preference fields yet
    expect(screen.queryByLabelText(/Dicas de presentes/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText("WhatsApp (opcional)")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Seu Nome"), { target: { value: "Carlos Silva" } });
    fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: "carlos@curio.ia.br" } });
    fireEvent.change(screen.getByLabelText("Senha (mín. 8 caracteres)"), {
      target: { value: "SenhaSegura123" },
    });

    fireEvent.click(screen.getByRole("button", { name: /Continuar para dicas/i }));

    await waitFor(() => {
      expect(api.register).toHaveBeenCalledWith(
        expect.objectContaining({ name: "Carlos Silva", email: "carlos@curio.ia.br" }),
      );
      expect(api.publicRegister).toHaveBeenCalledWith(
        "JNYH",
        expect.objectContaining({
          display_name: "Carlos Silva",
          email: "carlos@curio.ia.br",
          gift_hints: "",
        }),
      );
    });
    expect(window.sessionStorage.getItem("advinha_just_signed_up_uid")).toBe("u-new-1");
    expect(setUser).toHaveBeenCalled();

    // Now Step 2 appears cleanly
    expect(await screen.findByText("Suas dicas de presente")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Dicas de presentes que gostaria (opcional)"), {
      target: { value: "Livros e café especial" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar dicas" }));

    await waitFor(() => {
      expect(api.updateWishlist).toHaveBeenCalledWith(
        "JNYH",
        expect.objectContaining({ gift_hints: "Livros e café especial" }),
      );
    });
    expect(await screen.findByText("Portal Direto")).toBeInTheDocument();
  });

  it("allows skipping Step 2 gift hints without calling updateWishlist", async () => {
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      loading: false,
      refreshUser: vi.fn(),
      setUser: vi.fn(),
      logout: vi.fn(),
    });
    vi.mocked(api.register).mockResolvedValue({
      access_token: "acc-2",
      refresh_token: "ref-2",
      user: {
        id: "u-new-2",
        name: "Ana Paula",
        email: "ana@curio.ia.br",
        phone_e164: null,
        email_verified: false,
        created_at: new Date().toISOString(),
      },
    });
    vi.mocked(api.publicRegister).mockResolvedValue({
      detail: "Cadastro realizado!",
      event_code: "JNYH",
      access_code: "XX12",
      display_name: "Ana Paula",
    });

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={["/e/JNYH/participar"]}>
          <Routes>
            <Route path="/e/:eventCode/participar" element={<EventJoinPage />} />
            <Route path="/e/:eventCode/p" element={<div>Portal Pulado</div>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    );

    fireEvent.click(await screen.findByRole("button", { name: /Participar com cadastro/i }));
    fireEvent.change(screen.getByLabelText("Seu Nome"), { target: { value: "Ana Paula" } });
    fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: "ana@curio.ia.br" } });
    fireEvent.change(screen.getByLabelText("Senha (mín. 8 caracteres)"), {
      target: { value: "SenhaSegura123" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Continuar para dicas/i }));

    fireEvent.click(await screen.findByRole("button", { name: "Pular por agora" }));

    expect(api.updateWishlist).not.toHaveBeenCalled();
    expect(await screen.findByText("Portal Pulado")).toBeInTheDocument();
  });

  it("lets anonymous visitor participate with unique 4-digit code using only name (no hints fields in Step 1)", async () => {
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      loading: false,
      refreshUser: vi.fn(),
      setUser: vi.fn(),
      logout: vi.fn(),
    });
    vi.mocked(api.publicRegister).mockResolvedValue({
      detail: "Cadastro realizado!",
      event_code: "JNYH",
      access_code: "K9P2",
      display_name: "Vovó Maria",
    });

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={["/e/JNYH/participar"]}>
          <Routes>
            <Route path="/e/:eventCode/participar" element={<EventJoinPage />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    );

    fireEvent.click(await screen.findByRole("button", { name: /Participar com código único/i }));

    expect(screen.getByLabelText("E-mail (opcional)")).toBeInTheDocument();
    expect(screen.getByLabelText("WhatsApp (opcional)")).toBeInTheDocument();
    expect(screen.queryByLabelText(/Dicas de presentes/i)).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Seu Nome"), { target: { value: "Vovó Maria" } });
    fireEvent.click(screen.getByRole("button", { name: /Gerar meu código único/i }));

    await waitFor(() => {
      expect(api.publicRegister).toHaveBeenCalledWith(
        "JNYH",
        expect.objectContaining({ display_name: "Vovó Maria", email: null, phone: null }),
      );
    });
    expect(await screen.findByText(/Guarde seu código único de 4 dígitos/i)).toBeInTheDocument();
    expect(screen.getByText("K9P2")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Ir para minha área e adicionar dicas/i }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Seu Nome")).not.toBeInTheDocument();
  });
});
