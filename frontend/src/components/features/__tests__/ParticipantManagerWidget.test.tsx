import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../api/client";
import type { EventOut } from "../../../api/types";
import { ToastProvider } from "../../resilience/ToastProvider";
import { ParticipantManagerWidget } from "../ParticipantManagerWidget";

vi.mock("../../../api/client", async () => {
  const actual = await vi.importActual<typeof import("../../../api/client")>("../../../api/client");
  return {
    ...actual,
    api: {
      ...actual.api,
      setParticipantOrganizer: vi.fn(),
      removeParticipant: vi.fn(),
    },
  };
});

const SAMPLE_EVENT: EventOut = {
  id: "evt-1",
  code: "ABCD",
  organizer_user_id: "u-creator",
  title: "Amigo Secreto",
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
  status: "DRAFT",
  locked_at: null,
  forced_draw_at: null,
  is_archived: false,
  participant_count: 4,
  drawn_count: 0,
  is_organizer: true,
  my_participant_id: "p-creator",
  alerts: [],
  participants: [
    {
      id: "p-creator",
      display_name: "Tiago Criador",
      email: "tiago@curio.ia.br",
      phone_e164: null,
      access_code: "AAAA",
      has_pin: true,
      has_drawn: false,
      has_hints: false,
      has_user_account: true,
      is_organizer: true,
      is_event_creator: true,
      code_sent_at: null,
      last_notification_status: null,
      last_notification_error: null,
    },
    {
      id: "p-with-account",
      display_name: "Ana Conta",
      email: "ana@curio.ia.br",
      phone_e164: null,
      access_code: "BBBB",
      has_pin: false,
      has_drawn: false,
      has_hints: false,
      has_user_account: true,
      is_organizer: false,
      is_event_creator: false,
      code_sent_at: null,
      last_notification_status: null,
      last_notification_error: null,
    },
    {
      id: "p-co-org",
      display_name: "Bruno CoOrg",
      email: "bruno@curio.ia.br",
      phone_e164: null,
      access_code: "CCCC",
      has_pin: true,
      has_drawn: false,
      has_hints: false,
      has_user_account: true,
      is_organizer: true,
      is_event_creator: false,
      code_sent_at: null,
      last_notification_status: null,
      last_notification_error: null,
    },
    {
      id: "p-no-account",
      display_name: "Carla SemConta",
      email: null,
      phone_e164: "+5561999990001",
      access_code: "DDDD",
      has_pin: false,
      has_drawn: false,
      has_hints: false,
      has_user_account: false,
      is_organizer: false,
      is_event_creator: false,
      code_sent_at: null,
      last_notification_status: null,
      last_notification_error: null,
    },
  ],
};

describe("ParticipantManagerWidget", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows organizer badges, blocks users without account, and promotes/demotes registered users", async () => {
    const onChanged = vi.fn();
    vi.mocked(api.setParticipantOrganizer).mockResolvedValue({
      ...SAMPLE_EVENT.participants![1],
      is_organizer: true,
    });

    render(
      <ToastProvider>
        <ParticipantManagerWidget event={SAMPLE_EVENT} onChanged={onChanged} />
      </ToastProvider>,
    );

    expect(screen.getByText("Organizador (Criador)")).toBeInTheDocument();
    expect(screen.getByText("Conta cadastrada")).toBeInTheDocument();

    const noAccountBtn = screen.getByRole("button", { name: "Sem conta" });
    expect(noAccountBtn).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Tornar Organizador" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar Organizador" }));

    await waitFor(() => {
      expect(api.setParticipantOrganizer).toHaveBeenCalledWith("evt-1", "p-with-account", true);
    });
    expect(onChanged).toHaveBeenCalledTimes(1);

    vi.mocked(api.setParticipantOrganizer).mockResolvedValue({
      ...SAMPLE_EVENT.participants![2],
      is_organizer: false,
    });

    fireEvent.click(screen.getByRole("button", { name: "Remover Organizador" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar Remoção" }));

    await waitFor(() => {
      expect(api.setParticipantOrganizer).toHaveBeenCalledWith("evt-1", "p-co-org", false);
    });
    expect(onChanged).toHaveBeenCalledTimes(2);
  });

  it("allows deleting participant with confirmation modal while drawn_count is 0 even in DRAWING", async () => {
    const onChanged = vi.fn();
    vi.mocked(api.removeParticipant).mockResolvedValue({ detail: "Participante excluído." });

    render(
      <ToastProvider>
        <ParticipantManagerWidget
          event={{ ...SAMPLE_EVENT, status: "DRAWING", drawn_count: 0 }}
          onChanged={onChanged}
        />
      </ToastProvider>,
    );

    const deleteButtons = screen.getAllByRole("button", { name: "Excluir" });
    expect(deleteButtons).toHaveLength(4);

    fireEvent.click(deleteButtons[3]);

    expect(await screen.findByText(/Excluir participante — Carla SemConta/i)).toBeInTheDocument();
    expect(screen.getByText(/ficará com menos de 4 participantes/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Confirmar Exclusão" }));

    await waitFor(() => {
      expect(api.removeParticipant).toHaveBeenCalledWith("evt-1", "p-no-account");
    });
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it("hides delete button once any participant has drawn", () => {
    render(
      <ToastProvider>
        <ParticipantManagerWidget
          event={{ ...SAMPLE_EVENT, status: "DRAWING", drawn_count: 1 }}
          onChanged={vi.fn()}
        />
      </ToastProvider>,
    );

    expect(screen.queryByRole("button", { name: "Excluir" })).not.toBeInTheDocument();
  });
});
