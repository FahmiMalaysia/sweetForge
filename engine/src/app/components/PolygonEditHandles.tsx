import React from "react";
import type { ClipPoint } from "@/lib/clipGeometry";

export const POLYGON_OUTLINE_STROKE_PX = 2;
/** Vertex dot: 3px coloured core + 1px solid white ring = 5px total on canvas.
 *  The white ring keeps every vertex visible on both dark canvas and light
 *  sprites, while the coloured core stays the per-vertex vertexColor(). */
export const POLYGON_VERTEX_DOT_PX = 5;
export const POLYGON_VERTEX_DOT_RING_PX = 1;
const HANDLE_HIT_AREA_PX = 10;
const EDGE_GLYPH_PX = 6;
const EDGE_STROKE_PX = 2;

export type PolygonOverlayVariant =
  | "root-collision"
  | "child-collision"
  | "root-clip"
  | "child-clip";

export function PolygonEditOutline({
  points,
  variant,
  strokeColor,
  fillColor = "none",
  strokeWidth = POLYGON_OUTLINE_STROKE_PX,
  dashArray,
}: {
  points: readonly ClipPoint[];
  variant: PolygonOverlayVariant;
  strokeColor: string;
  fillColor?: string;
  strokeWidth?: number;
  dashArray?: string;
}) {
  return (
    <svg
      data-polygon-outline={variant}
      className="absolute overflow-visible"
      style={{ left: 0, top: 0, width: 1, height: 1, pointerEvents: "none" }}
    >
      <polygon
        points={points.map((point) => `${point.x},${point.y}`).join(" ")}
        fill={fillColor}
        stroke={strokeColor}
        strokeWidth={strokeWidth}
        strokeDasharray={dashArray}
      />
    </svg>
  );
}

interface PolygonEditHandlesProps {
  points: readonly ClipPoint[];
  variant: PolygonOverlayVariant;
  vertexColor: (index: number) => string;
  accentColor: string;
  moveColor?: string;
  onVertexPointerDown: (event: React.PointerEvent<HTMLButtonElement>, index: number) => void;
  onEdgePointerDown: (event: React.PointerEvent<HTMLButtonElement>, afterIndex: number) => void;
  moveCenter?: ClipPoint;
  onMovePointerDown?: (event: React.PointerEvent<HTMLButtonElement>) => void;
  moveTitle?: string;
}

/**
 * Small visible affordances with larger *transparent* hit targets. All four
 * root/child collision/clip editors share this component so their rendered
 * sizes cannot silently drift apart again.
 */
export function PolygonEditHandles({
  points,
  variant,
  vertexColor,
  accentColor,
  moveColor = accentColor,
  onVertexPointerDown,
  onEdgePointerDown,
  moveCenter,
  onMovePointerDown,
  moveTitle = "Move polygon",
}: PolygonEditHandlesProps) {
  return (
    <>
      {moveCenter && onMovePointerDown && (
        <button
          type="button"
          data-polygon-move-hit-area={variant}
          aria-label={moveTitle}
          title={moveTitle}
          onPointerDown={onMovePointerDown}
          style={{
            position: "absolute",
            left: moveCenter.x - HANDLE_HIT_AREA_PX / 2,
            top: moveCenter.y - HANDLE_HIT_AREA_PX / 2,
            width: HANDLE_HIT_AREA_PX,
            height: HANDLE_HIT_AREA_PX,
            padding: 0,
            border: 0,
            background: "transparent",
            cursor: "move",
            pointerEvents: "auto",
            touchAction: "none",
          }}
        >
          <span
            aria-hidden="true"
            data-polygon-move-marker={variant}
            style={{
              position: "absolute",
              left: "50%",
              top: "50%",
              width: 4,
              height: 4,
              borderRadius: "50%",
              background: moveColor,
              transform: "translate(-50%, -50%)",
              pointerEvents: "none",
            }}
          />
        </button>
      )}

      {points.map((point, index) => (
        <button
          key={`vertex-${index}`}
          type="button"
          data-polygon-vertex-hit-area={variant}
          aria-label={`Vertex ${index}`}
          title={`Vertex ${index} — Shift+click to delete`}
          onPointerDown={(event) => onVertexPointerDown(event, index)}
          style={{
            position: "absolute",
            left: point.x - HANDLE_HIT_AREA_PX / 2,
            top: point.y - HANDLE_HIT_AREA_PX / 2,
            width: HANDLE_HIT_AREA_PX,
            height: HANDLE_HIT_AREA_PX,
            padding: 0,
            border: 0,
            background: "transparent",
            cursor: "move",
            pointerEvents: "auto",
            touchAction: "none",
          }}
        >
          <span
            aria-hidden="true"
            data-polygon-vertex-dot={variant}
            style={{
              position: "absolute",
              left: "50%",
              top: "50%",
              width: POLYGON_VERTEX_DOT_PX,
              height: POLYGON_VERTEX_DOT_PX,
              borderRadius: "50%",
              background: vertexColor(index),
              border: `${POLYGON_VERTEX_DOT_RING_PX}px solid #ffffff`,
              boxSizing: "border-box",
              transform: "translate(-50%, -50%)",
              pointerEvents: "none",
            }}
          />
        </button>
      ))}

      {points.map((point, index) => {
        const next = points[(index + 1) % points.length];
        const midpointX = (point.x + next.x) / 2;
        const midpointY = (point.y + next.y) / 2;
        return (
          <button
            key={`edge-${index}`}
            type="button"
            data-polygon-edge-hit-area={variant}
            aria-label={`Insert vertex after ${index}`}
            title="Insert a vertex at this edge"
            onPointerDown={(event) => onEdgePointerDown(event, index)}
            style={{
              position: "absolute",
              left: midpointX - HANDLE_HIT_AREA_PX / 2,
              top: midpointY - HANDLE_HIT_AREA_PX / 2,
              width: HANDLE_HIT_AREA_PX,
              height: HANDLE_HIT_AREA_PX,
              padding: 0,
              border: 0,
              background: "transparent",
              cursor: "pointer",
              pointerEvents: "auto",
              touchAction: "none",
            }}
          >
            <span
              aria-hidden="true"
              data-polygon-edge-glyph={variant}
              style={{
                position: "absolute",
                left: "50%",
                top: "50%",
                width: EDGE_GLYPH_PX,
                height: EDGE_STROKE_PX,
                borderRadius: 1,
                background: accentColor,
                transform: "translate(-50%, -50%)",
                pointerEvents: "none",
              }}
            />
            <span
              aria-hidden="true"
              data-polygon-edge-glyph={variant}
              style={{
                position: "absolute",
                left: "50%",
                top: "50%",
                width: EDGE_STROKE_PX,
                height: EDGE_GLYPH_PX,
                borderRadius: 1,
                background: accentColor,
                transform: "translate(-50%, -50%)",
                pointerEvents: "none",
              }}
            />
          </button>
        );
      })}
    </>
  );
}

/** Property-panel color key: the dot is exactly the outline stroke thickness. */
export function PolygonVertexColorDot({
  index,
  color,
}: {
  index: number;
  color: string;
}) {
  return (
    <span
      data-polygon-property-dot
      title={`Vertex ${index}`}
      aria-hidden="true"
      style={{
        display: "inline-block",
        flex: "0 0 auto",
        width: POLYGON_VERTEX_DOT_PX,
        height: POLYGON_VERTEX_DOT_PX,
        borderRadius: "50%",
        background: color,
      }}
    />
  );
}
