import React from "react";

export function GeometricMark({ size = 28 }: { size?: number }) {
  return (
    <svg
      width={size * 2.2}
      height={size}
      viewBox="0 0 88 40"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="16" cy="20" r="13" fill="#1B4D9E" stroke="#121212" strokeWidth="3" />
      <rect x="33" y="7" width="24" height="26" fill="#D92B2B" stroke="#121212" strokeWidth="3" />
      <polygon points="72,6 86,33 58,33" fill="#F2C116" stroke="#121212" strokeWidth="3" strokeLinejoin="miter" />
    </svg>
  );
}
