import React, { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CodeInput4 } from "../ui/CodeInput4";

function ControlledCode() {
  const [val, setVal] = useState("");
  return (
    <div>
      <CodeInput4 label="Código" value={val} onChange={setVal} />
      <span data-testid="current-val">{val}</span>
    </div>
  );
}

describe("CodeInput4", () => {
  it("normalizes uppercase and handles pasting 4 characters", () => {
    render(<ControlledCode />);
    const first = screen.getByLabelText("Código caractere 1") as HTMLInputElement;
    fireEvent.change(first, { target: { value: "a7-k9" } });
    expect(screen.getByTestId("current-val")).toHaveTextContent("A7K9");
  });

  it("advances focus across cells as characters are typed", () => {
    render(<ControlledCode />);
    const c1 = screen.getByLabelText("Código caractere 1") as HTMLInputElement;
    const c2 = screen.getByLabelText("Código caractere 2") as HTMLInputElement;
    c1.focus();
    fireEvent.change(c1, { target: { value: "b" } });
    expect(document.activeElement).toBe(c2);
    expect(screen.getByTestId("current-val")).toHaveTextContent("B");
  });
});
