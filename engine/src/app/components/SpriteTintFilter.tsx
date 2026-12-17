"use client";

import React from "react";

export function useSpriteTintFilterId(prefix = "applet-sprite-tint"): string {
  const reactId = React.useId();
  const safeId = reactId.replace(/[^a-zA-Z0-9_-]/g, "");
  return `${prefix}-${safeId}`;
}

export function SpriteTintFilterDefs({
  id,
  matrix,
}: {
  id: string;
  matrix: string | null;
}) {
  if (!matrix) return null;
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width="0"
      height="0"
      style={{ position: "absolute", width: 0, height: 0, overflow: "hidden" }}
    >
      <defs>
        <filter id={id} colorInterpolationFilters="sRGB">
          <feColorMatrix in="SourceGraphic" type="matrix" values={matrix} />
        </filter>
      </defs>
    </svg>
  );
}
