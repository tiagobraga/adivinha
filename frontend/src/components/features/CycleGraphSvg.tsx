import React from "react";
import type { CycleNode } from "../../api/types";

const NODE_COLORS = ["#1B4D9E", "#D92B2B", "#F2C116", "#121212"];

export function CycleGraphSvg({
  chains,
  isComplete,
}: {
  chains: CycleNode[][];
  isComplete: boolean;
}) {
  const flatNodes = chains.flat();
  if (flatNodes.length === 0) {
    return null;
  }

  // Place nodes along a clean circle in chain order so the single Hamiltonian ring reads effortlessly
  const size = 420;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 148;
  const n = flatNodes.length;

  const posById = new Map<string, { x: number; y: number }>();
  flatNodes.forEach((node, i) => {
    const angle = (2 * Math.PI * i) / n - Math.PI / 2;
    posById.set(node.participant_id, {
      x: cx + radius * Math.cos(angle),
      y: cy + radius * Math.sin(angle),
    });
  });

  return (
    <div style={{ width: "100%", overflowX: "auto" }}>
      <svg
        viewBox={`0 0 ${size} ${size}`}
        style={{ width: "100%", maxWidth: 440, display: "block", margin: "0 auto" }}
        role="img"
        aria-label={isComplete ? "Ciclo único completo do amigo oculto" : "Grafo parcial do sorteio"}
      >
        <defs>
          <marker
            id="bh-arrow"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#121212" />
          </marker>
        </defs>

        {/* Background geometric reference ring */}
        <circle
          cx={cx}
          cy={cy}
          r={radius}
          fill="none"
          stroke="#121212"
          strokeWidth="1.5"
          strokeDasharray="5 5"
          opacity={0.25}
        />

        {/* Directed edges */}
        {flatNodes.map((node) => {
          if (!node.receiver_id) return null;
          const from = posById.get(node.participant_id);
          const to = posById.get(node.receiver_id);
          if (!from || !to) return null;
          const dx = to.x - from.x;
          const dy = to.y - from.y;
          const dist = Math.hypot(dx, dy) || 1;
          const pad = 26;
          const x1 = from.x + (dx / dist) * pad;
          const y1 = from.y + (dy / dist) * pad;
          const x2 = to.x - (dx / dist) * pad;
          const y2 = to.y - (dy / dist) * pad;
          return (
            <line
              key={`${node.participant_id}->${node.receiver_id}`}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke="#121212"
              strokeWidth="2.5"
              markerEnd="url(#bh-arrow)"
            />
          );
        })}

        {/* Nodes */}
        {flatNodes.map((node, idx) => {
          const pt = posById.get(node.participant_id)!;
          const bg = NODE_COLORS[idx % NODE_COLORS.length];
          const textColor = bg === "#F2C116" ? "#121212" : "#FFFFFF";
          const shortName =
            node.display_name.length > 11 ? `${node.display_name.slice(0, 10)}…` : node.display_name;
          return (
            <g key={node.participant_id}>
              <circle cx={pt.x} cy={pt.y} r="22" fill={bg} stroke="#121212" strokeWidth="2.5" />
              <text
                x={pt.x}
                y={pt.y + 4}
                textAnchor="middle"
                fontSize="11"
                fontWeight="800"
                fill={textColor}
                fontFamily="Jost, sans-serif"
              >
                {idx + 1}
              </text>
              <rect
                x={pt.x - 42}
                y={pt.y + 26}
                width="84"
                height="18"
                fill="#FFFFFF"
                stroke="#121212"
                strokeWidth="1.5"
              />
              <text
                x={pt.x}
                y={pt.y + 39}
                textAnchor="middle"
                fontSize="10"
                fontWeight="700"
                fill="#121212"
                fontFamily="Jost, sans-serif"
              >
                {shortName}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
