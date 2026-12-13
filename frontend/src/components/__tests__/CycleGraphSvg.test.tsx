import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CycleGraphSvg } from "../features/CycleGraphSvg";

describe("CycleGraphSvg", () => {
  it("renders a complete 4-person Hamiltonian cycle safely", () => {
    render(
      <CycleGraphSvg
        isComplete={true}
        chains={[
          [
            { participant_id: "1", display_name: "Ana", receiver_id: "2", receiver_name: "Bruno", drawn_by_mode: "SELF", drawn_at: null },
            { participant_id: "2", display_name: "Bruno", receiver_id: "3", receiver_name: "Carla", drawn_by_mode: "SELF", drawn_at: null },
            { participant_id: "3", display_name: "Carla", receiver_id: "4", receiver_name: "Duda", drawn_by_mode: "SELF", drawn_at: null },
            { participant_id: "4", display_name: "Duda", receiver_id: "1", receiver_name: "Ana", drawn_by_mode: "SELF", drawn_at: null },
          ],
        ]}
      />,
    );
    expect(screen.getByRole("img", { name: /Ciclo único completo/i })).toBeInTheDocument();
    expect(screen.getByText("Ana")).toBeInTheDocument();
    expect(screen.getByText("Duda")).toBeInTheDocument();
  });

  it("renders partial/incomplete chains cleanly without crashing", () => {
    render(
      <CycleGraphSvg
        isComplete={false}
        chains={[
          [{ participant_id: "1", display_name: "Ana", receiver_id: "2", receiver_name: "Bruno", drawn_by_mode: "SELF", drawn_at: null }],
          [{ participant_id: "3", display_name: "Carla", receiver_id: null, receiver_name: null, drawn_by_mode: null, drawn_at: null }],
        ]}
      />,
    );
    expect(screen.getByRole("img", { name: /Grafo parcial/i })).toBeInTheDocument();
  });
});
