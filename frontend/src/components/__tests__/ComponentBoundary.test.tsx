import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ComponentBoundary } from "../resilience/ComponentBoundary";

function BoomWidget({ shouldCrash }: { shouldCrash: boolean }) {
  if (shouldCrash) {
    throw new Error("Falha simulada no widget");
  }
  return <div data-testid="boom-recovered">Widget recuperado!</div>;
}

describe("ComponentBoundary", () => {
  it("isolates a failing widget without crashing siblings and allows recovery", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    let crashFlag = true;
    const { rerender } = render(
      <div>
        <ComponentBoundary title="Bloco Defeituoso">
          <BoomWidget shouldCrash={crashFlag} />
        </ComponentBoundary>
        <ComponentBoundary title="Bloco Irmão">
          <div data-testid="sibling-ok">Irmão funcionando normalmente</div>
        </ComponentBoundary>
      </div>,
    );

    expect(screen.getByTestId("component-boundary-fallback")).toBeInTheDocument();
    expect(screen.getByText(/Bloco Defeituoso/)).toBeInTheDocument();
    expect(screen.getByTestId("sibling-ok")).toHaveTextContent("Irmão funcionando normalmente");

    crashFlag = false;
    rerender(
      <div>
        <ComponentBoundary title="Bloco Defeituoso">
          <BoomWidget shouldCrash={crashFlag} />
        </ComponentBoundary>
        <ComponentBoundary title="Bloco Irmão">
          <div data-testid="sibling-ok">Irmão funcionando normalmente</div>
        </ComponentBoundary>
      </div>,
    );

    fireEvent.click(screen.getByRole("button", { name: /Recarregar bloco/i }));
    expect(screen.getByTestId("boom-recovered")).toBeInTheDocument();
    spy.mockRestore();
  });
});
