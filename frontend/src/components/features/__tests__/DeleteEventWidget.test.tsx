import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError } from "../../../api/client";
import type { EventOut } from "../../../api/types";
import { useAuth } from "../../../context/AuthContext";
import { ToastProvider } from "../../resilience/ToastProvider";
import { DeleteEventWidget } from "../DeleteEventWidget";

vi.mock("../../../api/client", async () => {
  const actual = await vi.importActual<typeof import("../../../api/client")>("../../../api/client");
  return {
    ...actual,
    api: {
      ...actual.api,
      deleteEvent: vi.fn(),
    },
  };
});

vi.mock("../../../context/AuthContext", () => ({
  useAuth: vi.fn(),
}));

function makeEvent(overrides: Partial<EventOut> = {}): EventOut {
  return {
    id: "evt-del-1",
    code: "ABCD",
    organizer_user_id: "u-creator",
    title: "Amigo Secreto da Família",
    description: "",
    category: "FAMILIA",
    price_min_cents: 5000,
    price_max_cents: 10000,
    currency: "BRL",
    timezone: "America/Sao_Paulo",
    event_at: new Date(Date.now() + 86400_000).toISOString(),
    public_reveal_at: new Date(Date.now() + 8 * 86400_000).toISOString(),
    registration_mode: "CLOSED_LIST",
    registration_closes_at: null,
    status: "DRAWING",
    locked_at: new Date().toISOString(),
    forced_draw_at: null,
    is_archived: false,
    participant_count: 5,
    drawn_count: 2,
    is_organizer: true,
    is_event_creator: true,
    my_participant_id: "p-1",
    participants: null,
    alerts: null,
    ...overrides,
  };
}

describe("DeleteEventWidget", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useAuth).mockReturnValue({
      user: {
        id: "u-creator",
        name: "Criador",
        email: "criador@curio.ia.br",
        email_verified: true,
        phone_e164: null,
        created_at: new Date().toISOString(),
      },
      loading: false,
      refreshUser: vi.fn(),
      setUser: vi.fn(),
      logout: vi.fn(),
    });
  });

  it("não renderiza o botão para co-organizadores (is_event_creator: false)", () => {
    render(
      <ToastProvider>
        <DeleteEventWidget
          event={makeEvent({ is_organizer: true, is_event_creator: false })}
          onDeleted={vi.fn()}
        />
      </ToastProvider>,
    );

    expect(screen.queryByRole("button", { name: "Excluir Evento" })).not.toBeInTheDocument();
  });

  it("exige código do evento (case-insensitive), alerta sobre sorteios e chama deleteEvent + onDeleted", async () => {
    const onDeleted = vi.fn();
    vi.mocked(api.deleteEvent).mockResolvedValue({ detail: "Evento excluído permanentemente." });

    render(
      <ToastProvider>
        <DeleteEventWidget event={makeEvent({ drawn_count: 3 })} onDeleted={onDeleted} />
      </ToastProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Excluir Evento" }));

    expect(screen.getByText(/Excluir evento permanentemente\?/i)).toBeInTheDocument();
    expect(screen.getByText(/Já existem/i)).toBeInTheDocument();

    const confirmBtn = screen.getByRole("button", { name: "Confirmar Exclusão" });
    expect(confirmBtn).toBeDisabled();

    const input = screen.getByLabelText(/Digite o código ABCD para confirmar/i);
    fireEvent.change(input, { target: { value: "wxyz" } });
    expect(confirmBtn).toBeDisabled();

    fireEvent.change(input, { target: { value: "abcd" } });
    expect(confirmBtn).not.toBeDisabled();

    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(api.deleteEvent).toHaveBeenCalledWith("evt-del-1");
    });
    await waitFor(() => {
      expect(onDeleted).toHaveBeenCalledTimes(1);
    });
  });

  it("exibe erro via toast e não chama onDeleted quando deleteEvent falha", async () => {
    const onDeleted = vi.fn();
    vi.mocked(api.deleteEvent).mockRejectedValue(
      new ApiError(403, "Apenas o criador do evento pode excluí-lo."),
    );

    render(
      <ToastProvider>
        <DeleteEventWidget event={makeEvent({ drawn_count: 0 })} onDeleted={onDeleted} />
      </ToastProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Excluir Evento" }));
    fireEvent.change(screen.getByLabelText(/Digite o código ABCD para confirmar/i), {
      target: { value: "ABCD" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar Exclusão" }));

    expect(
      await screen.findByText("Apenas o criador do evento pode excluí-lo."),
    ).toBeInTheDocument();
    expect(onDeleted).not.toHaveBeenCalled();
  });
});
