import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ParticipantMeOut } from "../../api/types";
import { WishListEditorWidget } from "../features/WishListEditorWidget";
import { ToastProvider } from "../resilience/ToastProvider";

const BASE_ME: ParticipantMeOut = {
  participant_id: "p1",
  event_id: "e1",
  event_code: "ABCD",
  event_title: "Natal",
  event_description: "",
  event_category: "FAMILIA",
  price_min_cents: 5000,
  price_max_cents: 10000,
  currency: "BRL",
  timezone: "America/Sao_Paulo",
  event_at: new Date(Date.now() + 86400_000).toISOString(),
  public_reveal_at: new Date(Date.now() + 8 * 86400_000).toISOString(),
  event_status: "DRAWING",
  display_name: "Lucas",
  email: "lucas@example.com",
  phone_e164: null,
  access_code: "WXYZ",
  gift_hints: "",
  wishlist_items: [],
  clothing_size: null,
  shoe_size: null,
  avoid_gifts: "",
  has_drawn: false,
  can_draw: true,
  can_edit_hints: true,
};

describe("WishListEditorWidget", () => {
  it("enforces max 5 items and rejects unsafe javascript: URLs", () => {
    render(
      <ToastProvider>
        <WishListEditorWidget me={BASE_ME} onUpdated={vi.fn()} />
      </ToastProvider>,
    );

    const addBtn = screen.getByRole("button", { name: /\+ Adicionar sugestão/i });
    for (let i = 0; i < 5; i++) {
      fireEvent.click(addBtn);
    }
    expect(addBtn).toBeDisabled();

    const titleInputs = screen.getAllByLabelText("Nome do presente");
    const urlInputs = screen.getAllByLabelText("Link de referência (opcional)");
    fireEvent.change(titleInputs[0], { target: { value: "Presente Teste" } });
    fireEvent.change(urlInputs[0], { target: { value: "javascript:alert(1)" } });

    fireEvent.click(screen.getByRole("button", { name: /Salvar Minhas Dicas/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/Link inválido/i);
  });
});
