import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { MatchOut } from "../../api/types";
import { HoldToRevealWidget } from "../features/HoldToRevealWidget";

const MATCH: MatchOut = {
  receiver_name: "Maria Clara",
  gift_hints: "Adoro doces finos",
  wishlist_items: [{ title: "Livro Bauhaus", url: "https://example.com", notes: "Capa dura" }],
  clothing_size: "M",
  shoe_size: "37",
  avoid_gifts: "Nada com amendoim",
  drawn_at: new Date().toISOString(),
  drawn_by_mode: "SELF",
};

describe("HoldToRevealWidget", () => {
  it("hides name by default, reveals after hold, and hides again on release or tab switch", () => {
    vi.useFakeTimers();
    render(<HoldToRevealWidget match={MATCH} holdDurationMs={500} />);

    expect(screen.queryByText("Maria Clara")).not.toBeInTheDocument();

    const curtain = screen.getByTestId("reveal-curtain");
    fireEvent.pointerDown(curtain);
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(screen.getByText("Maria Clara")).toBeInTheDocument();
    expect(screen.getByText(/Adoro doces finos/)).toBeInTheDocument();

    // Release hides name
    fireEvent.pointerUp(curtain);
    expect(screen.queryByText("Maria Clara")).not.toBeInTheDocument();

    // Accessible toggle reveals, then visibilitychange hides
    fireEvent.click(screen.getByRole("button", { name: /Modo acessível/i }));
    expect(screen.getByText("Maria Clara")).toBeInTheDocument();

    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(screen.queryByText("Maria Clara")).not.toBeInTheDocument();
    vi.useRealTimers();
  });
});
