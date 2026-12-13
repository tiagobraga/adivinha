import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../api/client";
import { ForgotCodeWidget } from "../ForgotCodeWidget";

vi.mock("../../../api/client", async () => {
  const actual = await vi.importActual<typeof import("../../../api/client")>("../../../api/client");
  return {
    ...actual,
    api: {
      ...actual.api,
      forgotCode: vi.fn(),
    },
  };
});

describe("ForgotCodeWidget", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders open registration guidance, submits contact, and displays confirmation", async () => {
    vi.mocked(api.forgotCode).mockResolvedValue({
      detail: "Se existir cadastro compatível, reenviaremos o código de 4 dígitos.",
    });

    render(
      <MemoryRouter>
        <ForgotCodeWidget eventCode="JNYH" canRegister />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: /Esqueci meu código único/i }));

    expect(
      screen.getByText(/Informe o mesmo e-mail ou WhatsApp usado ao participar/i),
    ).toBeInTheDocument();
    const joinLink = screen.getByRole("link", { name: /Participar do evento/i });
    expect(joinLink).toHaveAttribute("href", "/e/JNYH/participar");

    fireEvent.change(screen.getByLabelText(/E-mail ou WhatsApp cadastrado/i), {
      target: { value: "tiago@curio.ia.br" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Reenviar código/i }));

    await waitFor(() => {
      expect(api.forgotCode).toHaveBeenCalledWith("JNYH", "tiago@curio.ia.br");
    });
    expect(
      await screen.findByText(/Se existir cadastro compatível, reenviaremos o código de 4 dígitos/i),
    ).toBeInTheDocument();
  });
});
