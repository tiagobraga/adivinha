import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../api/client";
import { ToastProvider } from "../../resilience/ToastProvider";
import { PasswordResetWidget } from "../PasswordResetWidget";

vi.mock("../../../api/client", async () => {
  const actual = await vi.importActual<typeof import("../../../api/client")>("../../../api/client");
  return {
    ...actual,
    api: {
      ...actual.api,
      forgotPassword: vi.fn(),
      resetPassword: vi.fn(),
    },
  };
});

describe("PasswordResetWidget", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("requests code, validates matching passwords, and resets password", async () => {
    const onBackToLogin = vi.fn();
    vi.mocked(api.forgotPassword).mockResolvedValue({
      detail: "Se existir uma conta cadastrada com este e-mail, enviaremos um código.",
    });
    vi.mocked(api.resetPassword).mockResolvedValue({
      detail: "Senha redefinida com sucesso!",
    });

    render(
      <ToastProvider>
        <PasswordResetWidget initialEmail="tiago@curio.ia.br" onBackToLogin={onBackToLogin} />
      </ToastProvider>,
    );

    expect(screen.getByLabelText("E-mail")).toHaveValue("tiago@curio.ia.br");
    fireEvent.click(screen.getByRole("button", { name: /Enviar código por e-mail/i }));

    await waitFor(() => {
      expect(api.forgotPassword).toHaveBeenCalledWith("tiago@curio.ia.br");
    });
    expect(await screen.findByText(/Redefinir senha/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Código de 6 dígitos"), { target: { value: "654321" } });
    fireEvent.change(screen.getByLabelText("Nova senha (mín. 8 caracteres)"), {
      target: { value: "NovaSenha123!" },
    });
    fireEvent.change(screen.getByLabelText("Confirmar nova senha"), {
      target: { value: "Diferente123!" },
    });

    fireEvent.click(screen.getByRole("button", { name: /Salvar nova senha/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/não coincidem/i);
    expect(api.resetPassword).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Confirmar nova senha"), {
      target: { value: "NovaSenha123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Salvar nova senha/i }));

    await waitFor(() => {
      expect(api.resetPassword).toHaveBeenCalledWith({
        email: "tiago@curio.ia.br",
        code: "654321",
        new_password: "NovaSenha123!",
      });
    });
    expect(onBackToLogin).toHaveBeenCalledWith("tiago@curio.ia.br");
  });
});
