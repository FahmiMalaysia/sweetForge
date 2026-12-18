"use client";
 
import React from "react";
import type { RenderObject } from "@/lib/types";

/**
 * TransformGizmos — custom visual handles for Move, Scale, Rotate modes.
 *
 * DESIGN: Hybrid sizing (proportional + minimum screen size)
 * ──────────────────────────────────────────────────────────
 * Gizmo elements scale WITH the object (proportional), but are clamped
 * to a minimum screen-pixel size so small objects still have usable handles.
 *
 * This replaces the previous "pure static screen" approach which made
 * gizmos identical size for all objects — causing gizmos on large objects
 * to look tiny and gizmos on node objects (sX=1) to blow up 32× due to
 * viewBox/container mismatch.
 *
 * Math:
 *   ViewBox matches container 1:1 → 1 SVG unit = 1 CSS pixel
 *   After canvas zoom: 1 CSS pixel = zoom screen pixels
 *   Proportional size: containerDim * ratio (SVG units)
 *   Screen size of proportional: containerDim * ratio * zoom (screen px)
 *   If screen size < minimum → use minimum / zoom (SVG units)
 *
 * TOUCHSCREEN:
 *   - touchAction: "none" on SVG prevents scroll/zoom hijacking
 *   - Invisible touch targets (22px+ screen radius) around each handle
 *   - pointerEvents: "auto" on all interactive elements
 *   - Pointer capture with try/catch fallback
 *
 * CLIP-IMMUNE:
 *   - SVG overflow="visible" — gizmo extends beyond container
 *   - For child objects: gizmo rendered as sibling (in GameEngineApp)
 *     so clipPath on child doesn't clip the gizmo
 */

interface Props {
  obj: RenderObject;
  transformMode: "free" | "pos" | "scale" | "rotate" | "collision";
  canvasZoom: number;
  onHandleDown: (e: React.PointerEvent, handleData: Record<string, any>) => void;
}

export const TransformGizmos: React.FC<Props> = ({ obj, transformMode, canvasZoom, onHandleDown }) => {
  // ── Object dimensions ──
  const rawSX = Math.abs(obj.transform.sX);
  const rawSY = Math.abs(obj.transform.sY);
  const MIN_NODE_SIZE = 32;
  // Container = max(object size, min node size)
  // This matches what the parent div renders at
  const containerW = Math.max(rawSX, MIN_NODE_SIZE);
  const containerH = Math.max(rawSY, MIN_NODE_SIZE);
  const halfW = containerW / 2;
  const halfH = containerH / 2;

  // ── ViewBox: center-origin, matching container 1:1 ──
  // With this viewBox, 1 SVG unit = 1 CSS pixel.
  // After canvas zoom transform: 1 SVG unit = zoom screen pixels.
  const viewBox = `${-halfW} ${-halfH} ${containerW} ${containerH}`;

  const zoom = Math.max(canvasZoom, 0.1); // clamp to avoid divide-by-zero

  // ── Hybrid sizing helper ──
  // Returns SVG units for a size that is proportional to the object
  // but clamped to a minimum screen pixel size.
  //   ratio: fraction of the dimension (e.g., 0.07 = 7%)
  //   minScreen: minimum screen pixels (after zoom)
  //   dim: the dimension to be proportional to (containerW or containerH)
  const hyb = (ratio: number, minScreen: number, dim: number): number => {
    const prop = dim * ratio;
    const propScreen = prop * zoom;
    if (propScreen < minScreen) return minScreen / zoom;
    return prop;
  };

  // Minimum of both dimensions — used for handles that should be square/symmetric
  const minDim = Math.min(containerW, containerH);

  // ── Pre-compute common sizes ──
  // Stroke width: thin, min 1.5px screen
  const strokeW = hyb(0.004, 1.5, minDim);
  // Center dot: small, min 2px screen
  const centerDotR = hyb(0.015, 2, minDim);
  // Crosshair arm: small, min 4px screen
  const crosshairLen = hyb(0.04, 4, minDim);
  // Touch target radius for fingertip (invisible hit area): min 26px screen
  // (v2.0.8: 22 → 26 — lebih relahtolak untuk jari pada skrin sentuh)
  const touchTargetR = 26 / zoom;

  // Common SVG props
  const svgProps = {
    className: "absolute inset-0",
    style: {
      touchAction: "none" as const,
    },
    overflow: "visible" as const,
    viewBox,
    preserveAspectRatio: "none" as const,
  };

  // ── Touch wrapper: invisible larger hit area around a point ──
  // Renders a transparent circle for touch/click targeting
  const TouchTarget = ({ cx, cy }: { cx: number; cy: number }) => (
    <circle
      cx={cx} cy={cy} r={touchTargetR}
      fill="transparent"
      stroke="none"
      style={{ pointerEvents: "auto" as const }}
    />
  );

  if (transformMode === "pos") {
    // ===== MOVE GIZMO — 4 directional arrows from object edges =====
    // Arrow length: 25% of half-dimension, min 16px screen
    const arrowLen = hyb(0.25, 16, Math.min(halfW, halfH));
    // Tip dimensions: proportional to arrow length
    const tipW = arrowLen * 0.28;
    const tipH = arrowLen * 0.18;
    // Line stroke: slightly thicker for visibility
    const arrowStroke = strokeW * 1.3;

    return (
      <svg {...svgProps}>
        {/* X axis arrow (right) — red */}
        <g
          transform={`translate(${halfW}, 0)`}
          style={{ cursor: "ew-resize", pointerEvents: "auto" }}
          onPointerDown={(e) => onHandleDown(e, { _axis: "x" })}
        >
          <TouchTarget cx={arrowLen * 0.5} cy={0} />
          <line x1={0} y1={0} x2={arrowLen} y2={0}
            stroke="#ff4444" strokeWidth={arrowStroke} strokeLinecap="round" />
          <polygon
            points={`${arrowLen},0 ${arrowLen - tipW},${-tipH} ${arrowLen - tipW},${tipH}`}
            fill="#ff4444"
          />
        </g>
        {/* X axis arrow (left) — red */}
        <g
          transform={`translate(${-halfW}, 0)`}
          style={{ cursor: "ew-resize", pointerEvents: "auto" }}
          onPointerDown={(e) => onHandleDown(e, { _axis: "x" })}
        >
          <TouchTarget cx={-arrowLen * 0.5} cy={0} />
          <line x1={0} y1={0} x2={-arrowLen} y2={0}
            stroke="#ff4444" strokeWidth={arrowStroke} strokeLinecap="round" />
          <polygon
            points={`${-arrowLen},0 ${-arrowLen + tipW},${-tipH} ${-arrowLen + tipW},${tipH}`}
            fill="#ff4444"
          />
        </g>
        {/* Y axis arrow (down) — green */}
        <g
          transform={`translate(0, ${halfH})`}
          style={{ cursor: "ns-resize", pointerEvents: "auto" }}
          onPointerDown={(e) => onHandleDown(e, { _axis: "y" })}
        >
          <TouchTarget cx={0} cy={arrowLen * 0.5} />
          <line x1={0} y1={0} x2={0} y2={arrowLen}
            stroke="#44ff44" strokeWidth={arrowStroke} strokeLinecap="round" />
          <polygon
            points={`0,${arrowLen} ${-tipH},${arrowLen - tipW} ${tipH},${arrowLen - tipW}`}
            fill="#44ff44"
          />
        </g>
        {/* Y axis arrow (up) — green */}
        <g
          transform={`translate(0, ${-halfH})`}
          style={{ cursor: "ns-resize", pointerEvents: "auto" }}
          onPointerDown={(e) => onHandleDown(e, { _axis: "y" })}
        >
          <TouchTarget cx={0} cy={-arrowLen * 0.5} />
          <line x1={0} y1={0} x2={0} y2={-arrowLen}
            stroke="#44ff44" strokeWidth={arrowStroke} strokeLinecap="round" />
          <polygon
            points={`0,${-arrowLen} ${-tipH},${-arrowLen + tipW} ${tipH},${-arrowLen + tipW}`}
            fill="#44ff44"
          />
        </g>
        {/* Center dot */}
        <circle cx={0} cy={0} r={centerDotR} fill="#ffffff" fillOpacity={0.6} pointerEvents="none" />
      </svg>
    );
  }

  if (transformMode === "scale") {
    // ===== SCALE GIZMO — 4 corners + 4 edges =====
    // Corner handle: 7% of min dimension, min 7px screen
    const hs = hyb(0.07, 7, minDim);
    // Edge handle: proportional to corner, min 5px screen
    const edgeW = Math.max(hs * 2.8, 5 / zoom);
    const edgeH = Math.max(hs * 0.5, 3 / zoom);

    const cornerProps = {
      fill: "#4488ff",
      fillOpacity: 0.85,
      stroke: "#fff",
      strokeWidth: Math.max(1, 1 / zoom),
      style: { pointerEvents: "auto" as const },
    };

    // Touch target for corner handles — 22px minimum screen radius.
    // (v2.0.10) FIX HIT-OVERLAP: dulu radius 22px TANPA clamp — untuk objek
    // kecil (disc ~24px) keempat-empat bulatan sentuh meliputi SELURUH objek,
    // dan SVG menerima pointer pada elemen YANG AKHIR dalam DOM → tekan titik
    // TL/TR/BL selalu kena BR (elemen terakhir) → hanya satu corner "sempurna"
    // (laporan pengguna). Clamp radius ≤ separuh dimensi supaya bulatan
    // jiran TIDAK bertindih di titik corner; minimum kekal 22px bila muat.
    const cornerTouchR = Math.max(
      hs * 1.5,
      Math.min(22 / zoom, Math.max(4, Math.min(halfW, halfH))),
    );
    const edgeTouchW = Math.max(edgeW * 1.3, Math.min(22 / zoom, Math.max(4, halfW)));
    const edgeTouchH = Math.max(edgeH * 2, Math.min(22 / zoom, Math.max(4, halfH)));

    return (
      <svg {...svgProps}>
        {/* Bounding box outline */}
        <rect
          x={-halfW} y={-halfH} width={containerW} height={containerH}
          fill="none" stroke="#4488ff" strokeWidth={strokeW * 0.7} strokeOpacity={0.5}
          strokeDasharray={`${crosshairLen * 1.5},${crosshairLen * 1.5}`}
          pointerEvents="none"
        />

        {/* Edge handles — top (Y axis, green) */}
        <g style={{ cursor: "ns-resize", pointerEvents: "auto" }}
           onPointerDown={(e) => onHandleDown(e, { _scaleAxis: "y", _scaleSide: "top" })}>
          <ellipse cx={0} cy={-halfH} rx={edgeTouchW / 2} ry={edgeTouchH / 2} fill="transparent" />
          <rect x={-edgeW / 2} y={-halfH - edgeH / 2} width={edgeW} height={edgeH}
            fill="#44ff44" fillOpacity={0.75} stroke="#fff" strokeWidth={Math.max(0.5, 0.5 / zoom)} />
        </g>
        {/* Bottom */}
        <g style={{ cursor: "ns-resize", pointerEvents: "auto" }}
           onPointerDown={(e) => onHandleDown(e, { _scaleAxis: "y", _scaleSide: "bottom" })}>
          <ellipse cx={0} cy={halfH} rx={edgeTouchW / 2} ry={edgeTouchH / 2} fill="transparent" />
          <rect x={-edgeW / 2} y={halfH - edgeH / 2} width={edgeW} height={edgeH}
            fill="#44ff44" fillOpacity={0.75} stroke="#fff" strokeWidth={Math.max(0.5, 0.5 / zoom)} />
        </g>
        {/* Left (X axis, red) */}
        <g style={{ cursor: "ew-resize", pointerEvents: "auto" }}
           onPointerDown={(e) => onHandleDown(e, { _scaleAxis: "x", _scaleSide: "left" })}>
          <ellipse cx={-halfW} cy={0} rx={edgeTouchH / 2} ry={edgeTouchW / 2} fill="transparent" />
          <rect x={-halfW - edgeH / 2} y={-edgeW / 2} width={edgeH} height={edgeW}
            fill="#ff4444" fillOpacity={0.75} stroke="#fff" strokeWidth={Math.max(0.5, 0.5 / zoom)} />
        </g>
        {/* Right */}
        <g style={{ cursor: "ew-resize", pointerEvents: "auto" }}
           onPointerDown={(e) => onHandleDown(e, { _scaleAxis: "x", _scaleSide: "right" })}>
          <ellipse cx={halfW} cy={0} rx={edgeTouchH / 2} ry={edgeTouchW / 2} fill="transparent" />
          <rect x={halfW - edgeH / 2} y={-edgeW / 2} width={edgeH} height={edgeW}
            fill="#ff4444" fillOpacity={0.75} stroke="#fff" strokeWidth={Math.max(0.5, 0.5 / zoom)} />
        </g>

        {/* Corner handles — TL */}
        <g style={{ cursor: "nwse-resize", pointerEvents: "auto" }}
           onPointerDown={(e) => onHandleDown(e, { _scaleCorner: "tl" })}>
          <circle cx={-halfW} cy={-halfH} r={cornerTouchR} fill="transparent" />
          <rect x={-halfW - hs / 2} y={-halfH - hs / 2} width={hs} height={hs} {...cornerProps} />
        </g>
        {/* TR */}
        <g style={{ cursor: "nesw-resize", pointerEvents: "auto" }}
           onPointerDown={(e) => onHandleDown(e, { _scaleCorner: "tr" })}>
          <circle cx={halfW} cy={-halfH} r={cornerTouchR} fill="transparent" />
          <rect x={halfW - hs / 2} y={-halfH - hs / 2} width={hs} height={hs} {...cornerProps} />
        </g>
        {/* BL */}
        <g style={{ cursor: "nesw-resize", pointerEvents: "auto" }}
           onPointerDown={(e) => onHandleDown(e, { _scaleCorner: "bl" })}>
          <circle cx={-halfW} cy={halfH} r={cornerTouchR} fill="transparent" />
          <rect x={-halfW - hs / 2} y={halfH - hs / 2} width={hs} height={hs} {...cornerProps} />
        </g>
        {/* BR */}
        <g style={{ cursor: "nwse-resize", pointerEvents: "auto" }}
           onPointerDown={(e) => onHandleDown(e, { _scaleCorner: "br" })}>
          <circle cx={halfW} cy={halfH} r={cornerTouchR} fill="transparent" />
          <rect x={halfW - hs / 2} y={halfH - hs / 2} width={hs} height={hs} {...cornerProps} />
        </g>

        {/* Center crosshair */}
        <g pointerEvents="none">
          <line x1={-crosshairLen} y1={0} x2={crosshairLen} y2={0}
            stroke="#fff" strokeWidth={strokeW * 0.6} strokeOpacity={0.3} />
          <line x1={0} y1={-crosshairLen} x2={0} y2={crosshairLen}
            stroke="#fff" strokeWidth={strokeW * 0.6} strokeOpacity={0.3} />
        </g>
      </svg>
    );
  }

  if (transformMode === "rotate") {
    // ===== ROTATE GIZMO — circular handle above object =====
    // Rotate handle circle: 4% of min dim, min 5px screen
    const rotCircleR = hyb(0.04, 5, minDim);
    // Inner dot: 40% of circle
    const rotDotR = rotCircleR * 0.4;
    // Offset from top edge: 12% of height, min 16px screen
    const rotateOffset = hyb(0.12, 16, containerH);
    // Touch target for rotate handle
    const rotTouchR = Math.max(rotCircleR * 2, 22 / zoom);

    return (
      <svg {...svgProps}>
        {/* Stem line from top edge to rotate handle */}
        <line
          x1={0} y1={-halfH}
          x2={0} y2={-halfH - rotateOffset}
          stroke="#ffaa00" strokeWidth={strokeW * 1.2} strokeLinecap="round"
          pointerEvents="none"
        />
        {/* Rotate handle — with touch target */}
        <g
          style={{ cursor: "grab", pointerEvents: "auto" }}
          onPointerDown={(e) => onHandleDown(e, { _rotHandle: true })}
        >
          <circle cx={0} cy={-halfH - rotateOffset} r={rotTouchR} fill="transparent" />
          <circle
            cx={0} cy={-halfH - rotateOffset}
            r={rotCircleR}
            fill="#ffaa00" fillOpacity={0.85}
            stroke="#fff" strokeWidth={Math.max(1, 1 / zoom)}
          />
          <circle
            cx={0} cy={-halfH - rotateOffset}
            r={rotDotR}
            fill="#fff"
            pointerEvents="none"
          />
        </g>
        {/* Center crosshair */}
        <g pointerEvents="none">
          <line x1={-crosshairLen} y1={0} x2={crosshairLen} y2={0}
            stroke="#ffaa00" strokeWidth={strokeW * 0.7} strokeOpacity={0.5} />
          <line x1={0} y1={-crosshairLen} x2={0} y2={crosshairLen}
            stroke="#ffaa00" strokeWidth={strokeW * 0.7} strokeOpacity={0.5} />
          <circle cx={0} cy={0} r={centerDotR * 0.8} fill="#ffaa00" fillOpacity={0.5} />
        </g>
      </svg>
    );
  }

  return null;
};
