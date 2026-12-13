import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../api/client";
import { useAuth } from "../../../context/AuthContext";
import { deferEmailVerificationBanner } from "../../../utils/emailVerificationReminder";
import { ToastProvider } from "../../resilience/ToastProvider";
import { EmailVerificationBannerWidget } from "../EmailVerificationBannerWidget";

vi.mock("../../../context/AuthContext", () => ({
  useAuth: vi.fn(),
}));

vi.mock("../../../api/client", async () => {
  const actual = await vi.importActual<typeof import("../../../api/client")>("../../../api/client");
  return {
    ...actual,
    api: {
      ...actual.api,
      verifyEmail: vi.fn(),
      resendVerification: vi.fn(),
    },
  };
});

describe("EmailVerificationBannerWidget", () => {
  const unverifiedUser = {
    id: "u-unver",
    name: "Carlos Silva",
    email: "carlos@curio.ia.br",
    phone_e164: null,
    email_verified: false,
    created_at: new Date().toISOString(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
  });

  it("defers reminder on /e/:code/p during signup session, but shows on /painel", () => {
    deferEmailVerificationBanner(unverifiedUser.id);
    vi.mocked(useAuth).mockReturnValue({
      user: unverifiedUser,
      loading: false,
      refreshUser: vi.fn(),
      setUser: vi.fn(),
      logout: vi.fn(),
    });

    const { unmount } = render(
      <ToastProvider>
        <MemoryRouter initialEntries={["/e/JNYH/p"]}>
          <EmailVerificationBannerWidget />
        </MemoryRouter>
      </ToastProvider>,
    );
    expect(screen.queryByText(/CONFIRME SEU E-MAIL/i)).not.toBeInTheDocument();
    unmount();

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={["/painel"]}>
          <EmailVerificationBannerWidget />
        </MemoryRouter>
      </ToastProvider>,
    );
    expect(screen.getByText(/CONFIRME SEU E-MAIL/i)).toBeInTheDocument();
  });

  it("prompts on next login even inside event portal and verifies 6-digit code", async () => {
    const setUser = vi.fn();
    vi.mocked(useAuth).mockReturnValue({
      user: unverifiedUser,
      loading: false,
      refreshUser: vi.fn(),
      setUser,
      logout: vi.fn(),
    });
    const verifiedUser = { ...unverifiedUser, email_verified: true };
    vi.mocked(api.verifyEmail).mockResolvedValue(verifiedUser);

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={["/e/JNYH/p"]}>
          <EmailVerificationBannerWidget />
        </MemoryRouter>
      </ToastProvider>,
    );

    expect(screen.getByText(/CONFIRME SEU E-MAIL/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Código (6 dígitos)"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar E-mail" }));

    await waitFor(() => {
      expect(api.verifyEmail).toHaveBeenCalledWith("123456");
    });
    expect(setUser).toHaveBeenCalledWith(verifiedUser);
  });
});
