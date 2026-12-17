"use client";

/**
 * WheelTravelGizmo (v1.5.11) — VISUAL had gerakan tayar.
 *
 * Menjawab aduan dev: "aku tak tahu di mana kedudukan min max di engine".
 * Melukis, di atas kanvas, TEPAT kawasan yang fizik benarkan untuk pusat
 * tayar (sumber sama: lib/wheelLimits.ts → resolveWheelFrame):
 *   - zon hijau  = seluruh kawasan yang tayar boleh berada (disapu jejari tayar)
 *   - bulatan putus BIRU   = tayar di had MIN
 *   - bulatan putus JINGGA = tayar di had MAX
 *   - palang putih kecil   = kedudukan rehat (0)
 *   - label "min −10 ↑" / "max 10 ↓" dengan anak panah arah sebenar
 *   - (editor) pemegang segi empat di hujung — SERET untuk ubah had terus
 *   - (Debug Run) titik = kedudukan tayar SEMASA; merah bila kena had
 *
 * Dipakai oleh editor (GameEngineApp) dan Debug Run (RunPreview). Semua saiz
 * garisan/teks dibahagi `scale` supaya kekal sama besar pada sebarang zoom.
 */

import React from "react";
import type { WheelFrame } from "@/lib/wheelLimits";

export type WheelGizmoFrame = Pick<WheelFrame, "mode" | "a1" | "a2" | "lo1" | "hi1" | "lo2" | "hi2">;

export interface WheelTravelGizmoProps {
  /** Titik rehat (pusat collider tayar) dalam koordinat bekas. */
  x: number;
  y: number;
  /** Putaran bingkai (darjah) — putaran badan kereta untuk model Move X/Y. */
  rotation: number;
  frame: WheelGizmoFrame;
  /** Jejari tayar (px dunia) untuk bulatan bayang. */
  radius: number;
  /** px skrin per px dunia (zoom kanvas). */
  scale?: number;
  /** Debug Run: anjakan semasa tayar sepanjang paksi 1 / 2 (px). */
  current?: { t1: number; t2: number } | null;
  /** Editor: benarkan seret pemegang. */
  interactive?: boolean;
  /** Dipanggil semasa seret: paksi (1|2), hujung ("lo"|"hi"), nilai baharu px. */
  onLimitChange?: (axis: 1 | 2, end: "lo" | "hi", value: number) => void;
  /** Paparan malap (cth. badan kereta dipilih, bukan tayar itu sendiri). */
  dim?: boolean;
  zIndex?: number;
  /** Sembunyikan label teks (overlay debug padat). */
  hideLabels?: boolean;
  /** Debug Run: kapsyen kecil — objek mana yang membawa sambungan tayar
   * ("tire_f → car"), supaya jelas komponen wheel berada pada objek mana. */
  caption?: string;
  /** Debug Run: pusat collider objek tayar seperti yang DILUKIS (koordinat
   * bekas). Jika ia jauh dari kedudukan fizik (titik), garisan merah
   * dilukis — tanda sesuatu menimpa transform objek selepas fizik. */
  rendered?: { x: number; y: number } | null;
}

const C_ZONE = "#4ade80";
const C_MIN = "#38bdf8";
const C_MAX = "#fb923c";
const C_REST = "#ffffff";
const C_HIT = "#f87171";

function fmt(n: number): string {
  const r = Math.round(n * 10) / 10;
  return (Object.is(r, -0) ? 0 : r).toString().replace("-", "−");
}

/** Anak panah arah paksi dalam bingkai (sebelum putaran) — untuk label. */
function arrowFor(v: { x: number; y: number }, sign: 1 | -1): string {
  const x = v.x * sign, y = v.y * sign;
  if (Math.abs(x) > Math.abs(y) * 2) return x > 0 ? "→" : "←";
  if (Math.abs(y) > Math.abs(x) * 2) return y > 0 ? "↓" : "↑";
  if (x > 0) return y > 0 ? "↘" : "↗";
  return y > 0 ? "↙" : "↖";
}

export function WheelTravelGizmo({
  x, y, rotation, frame, radius, scale = 1, current, interactive, onLimitChange, dim, zIndex = 1002, hideLabels, caption, rendered,
}: WheelTravelGizmoProps) {
  const k = 1 / Math.max(0.05, scale); // 1 px skrin dalam unit dunia
  const r = Math.max(2, radius);
  const { a1, a2, lo1, hi1, lo2, hi2, mode } = frame;
  const pt = (t1: number, t2: number) => ({ x: a1.x * t1 + a2.x * t2, y: a1.y * t1 + a2.y * t2 });
  const is2D = mode === "both";
  const locked = mode === "none";
  const opacity = dim ? 0.55 : 1;

  const axisName = (axis: 1 | 2) => {
    if (mode === "legacy") return "";
    const v = axis === 1 ? a1 : a2;
    return Math.abs(v.x) > Math.abs(v.y) ? "X " : "Y ";
  };

  const startDrag = (e: React.PointerEvent, axis: 1 | 2, end: "lo" | "hi") => {
    if (!interactive || !onLimitChange) return;
    e.stopPropagation();
    e.preventDefault();
    const el = e.currentTarget as Element;
    try { (el as any).setPointerCapture(e.pointerId); } catch { /* ignore */ }
    const sx = e.clientX, sy = e.clientY;
    const startVal = axis === 1 ? (end === "lo" ? lo1 : hi1) : (end === "lo" ? lo2 : hi2);
    const otherVal = axis === 1 ? (end === "lo" ? hi1 : lo1) : (end === "lo" ? hi2 : lo2);
    const v = axis === 1 ? a1 : a2;
    const rad = (-rotation * Math.PI) / 180;
    const cos = Math.cos(rad), sin = Math.sin(rad);
    const move = (ev: PointerEvent) => {
      // skrin → dunia → bingkai (buang putaran) → unjuran pada paksi
      const dx = (ev.clientX - sx) * k, dy = (ev.clientY - sy) * k;
      const lx = dx * cos - dy * sin, ly = dx * sin + dy * cos;
      let next = Math.round(startVal + lx * v.x + ly * v.y);
      // min kekal ≤ 0 ≤ max supaya kedudukan rehat sentiasa dalam julat.
      if (end === "lo") next = Math.min(0, Math.min(next, otherVal));
      else next = Math.max(0, Math.max(next, otherVal));
      onLimitChange(axis, end, Object.is(next, -0) ? 0 : next);
    };
    const up = (ev: PointerEvent) => {
      el.removeEventListener("pointermove", move as any);
      el.removeEventListener("pointerup", up as any);
      el.removeEventListener("pointercancel", up as any);
      try { (el as any).releasePointerCapture(ev.pointerId); } catch { /* ignore */ }
    };
    el.addEventListener("pointermove", move as any);
    el.addEventListener("pointerup", up as any);
    el.addEventListener("pointercancel", up as any);
  };

  const label = (p: { x: number; y: number }, text: string, color: string, dir: { x: number; y: number }) => {
    if (hideLabels) return null;
    // Letak label di luar bulatan bayang, ke arah `dir`.
    const off = r + 9 * k;
    const lx = p.x + dir.x * off;
    const ly = p.y + dir.y * off;
    const anchor = dir.x > 0.5 ? "start" : dir.x < -0.5 ? "end" : "middle";
    return (
      <text
        x={lx}
        y={ly + 3.5 * k}
        fill={color}
        fontSize={10 * k}
        fontWeight="bold"
        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
        stroke="#0b0f0c"
        strokeWidth={3 * k}
        paintOrder="stroke"
        textAnchor={anchor}
        // Teks kekal tegak walau bingkai (badan kereta) berputar.
        transform={`rotate(${-rotation} ${lx} ${ly})`}
        style={{ userSelect: "none" }}
      >
        {text}
      </text>
    );
  };

  const handle = (p: { x: number; y: number }, color: string, axis: 1 | 2, end: "lo" | "hi") => {
    if (!interactive) return null;
    const hs = 9 * k;
    const hit = 22 * k;
    const v = axis === 1 ? a1 : a2;
    const cursor = Math.abs(v.x) > Math.abs(v.y) ? "ew-resize" : "ns-resize";
    return (
      <g
        data-wheel-handle={`${axis}-${end}`}
        style={{ pointerEvents: "auto", cursor, touchAction: "none" }}
        onPointerDown={(e) => startDrag(e, axis, end)}
      >
        <rect x={p.x - hit / 2} y={p.y - hit / 2} width={hit} height={hit} fill="transparent" />
        <rect x={p.x - hs / 2} y={p.y - hs / 2} width={hs} height={hs} fill={color} stroke="#0b0f0c" strokeWidth={1.5 * k} rx={1.5 * k} />
      </g>
    );
  };

  let body: React.ReactNode;
  if (locked) {
    body = (
      <>
        <circle cx={0} cy={0} r={r} fill="none" stroke={C_ZONE} strokeWidth={1.5 * k} strokeDasharray={`${4 * k} ${3 * k}`} />
        {label({ x: 0, y: 0 }, "locked (Move X/Y off)", C_ZONE, { x: 0, y: 1 })}
      </>
    );
  } else if (is2D) {
    const c00 = pt(lo1, lo2), c01 = pt(lo1, hi2), c11 = pt(hi1, hi2), c10 = pt(hi1, lo2);
    const poly = `${c00.x},${c00.y} ${c01.x},${c01.y} ${c11.x},${c11.y} ${c10.x},${c10.y}`;
    const m1lo = pt(lo1, (lo2 + hi2) / 2), m1hi = pt(hi1, (lo2 + hi2) / 2);
    const m2lo = pt((lo1 + hi1) / 2, lo2), m2hi = pt((lo1 + hi1) / 2, hi2);
    body = (
      <>
        {/* kawasan disapu jejari tayar */}
        <polygon points={poly} fill={C_ZONE} fillOpacity={0.1} stroke={C_ZONE} strokeOpacity={0.1} strokeWidth={2 * r} strokeLinejoin="round" />
        {/* kotak had pusat tayar */}
        <polygon points={poly} fill={C_ZONE} fillOpacity={0.12} stroke={C_ZONE} strokeWidth={1.5 * k} strokeDasharray={`${5 * k} ${3 * k}`} />
        {label(m1lo, `${axisName(1)}min ${fmt(lo1)} ${arrowFor(a1, -1)}`, C_MIN, { x: -a1.x, y: -a1.y })}
        {label(m1hi, `${axisName(1)}max ${fmt(hi1)} ${arrowFor(a1, 1)}`, C_MAX, { x: a1.x, y: a1.y })}
        {label(m2lo, `${axisName(2)}min ${fmt(lo2)} ${arrowFor(a2, -1)}`, C_MIN, { x: -a2.x, y: -a2.y })}
        {label(m2hi, `${axisName(2)}max ${fmt(hi2)} ${arrowFor(a2, 1)}`, C_MAX, { x: a2.x, y: a2.y })}
        {handle(m1lo, C_MIN, 1, "lo")}
        {handle(m1hi, C_MAX, 1, "hi")}
        {handle(m2lo, C_MIN, 2, "lo")}
        {handle(m2hi, C_MAX, 2, "hi")}
      </>
    );
  } else {
    const pLo = pt(lo1, 0), pHi = pt(hi1, 0);
    const cap = 7 * k + r * 0.35;
    body = (
      <>
        {/* kawasan disapu tayar: kapsul dari min ke max */}
        <line x1={pLo.x} y1={pLo.y} x2={pHi.x} y2={pHi.y} stroke={C_ZONE} strokeOpacity={0.16} strokeWidth={2 * r} strokeLinecap="round" />
        {/* bayang tayar di had min / max */}
        <circle cx={pLo.x} cy={pLo.y} r={r} fill="none" stroke={C_MIN} strokeWidth={1.5 * k} strokeDasharray={`${4 * k} ${3 * k}`} />
        <circle cx={pHi.x} cy={pHi.y} r={r} fill="none" stroke={C_MAX} strokeWidth={1.5 * k} strokeDasharray={`${4 * k} ${3 * k}`} />
        {/* trek pusat tayar + palang hujung */}
        <line x1={pLo.x} y1={pLo.y} x2={pHi.x} y2={pHi.y} stroke={C_ZONE} strokeWidth={2 * k} strokeDasharray={`${4 * k} ${3 * k}`} />
        <line x1={pLo.x - a2.x * cap} y1={pLo.y - a2.y * cap} x2={pLo.x + a2.x * cap} y2={pLo.y + a2.y * cap} stroke={C_MIN} strokeWidth={2 * k} />
        <line x1={pHi.x - a2.x * cap} y1={pHi.y - a2.y * cap} x2={pHi.x + a2.x * cap} y2={pHi.y + a2.y * cap} stroke={C_MAX} strokeWidth={2 * k} />
        {label(pLo, `${axisName(1)}min ${fmt(lo1)} ${arrowFor(a1, -1)}`, C_MIN, { x: -a1.x, y: -a1.y })}
        {label(pHi, `${axisName(1)}max ${fmt(hi1)} ${arrowFor(a1, 1)}`, C_MAX, { x: a1.x, y: a1.y })}
        {handle(pLo, C_MIN, 1, "lo")}
        {handle(pHi, C_MAX, 1, "hi")}
      </>
    );
  }

  // Kedudukan rehat (0,0).
  const restMark = (
    <g>
      <line x1={-5 * k} y1={0} x2={5 * k} y2={0} stroke="#0b0f0c" strokeWidth={3 * k} />
      <line x1={0} y1={-5 * k} x2={0} y2={5 * k} stroke="#0b0f0c" strokeWidth={3 * k} />
      <line x1={-5 * k} y1={0} x2={5 * k} y2={0} stroke={C_REST} strokeWidth={1.25 * k} />
      <line x1={0} y1={-5 * k} x2={0} y2={5 * k} stroke={C_REST} strokeWidth={1.25 * k} />
    </g>
  );

  let currentMark: React.ReactNode = null;
  if (current) {
    const p = pt(current.t1, current.t2);
    const tol = 0.75;
    const atLimit =
      current.t1 <= lo1 + tol || current.t1 >= hi1 - tol ||
      (is2D && (current.t2 <= lo2 + tol || current.t2 >= hi2 - tol));
    currentMark = (
      <circle cx={p.x} cy={p.y} r={3.5 * k} fill={atLimit && !locked ? C_HIT : C_REST} stroke="#0b0f0c" strokeWidth={1.5 * k} />
    );
  }

  // Kapsyen: nama objek tayar → badan kereta (di sisi paksi 2, luar bulatan).
  let captionMark: React.ReactNode = null;
  if (caption && !hideLabels) {
    const cx = -a2.x * (r + 12 * k), cy = -a2.y * (r + 12 * k);
    captionMark = (
      <text
        x={cx}
        y={cy + 3 * k}
        fill="#e5e7eb"
        fontSize={9 * k}
        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
        stroke="#0b0f0c"
        strokeWidth={3 * k}
        paintOrder="stroke"
        textAnchor="end"
        transform={`rotate(${-rotation} ${cx} ${cy})`}
        style={{ userSelect: "none" }}
      >
        {caption}
      </text>
    );
  }

  // Sprite ≠ fizik: objek tayar dilukis jauh dari kedudukan badan fiziknya.
  let mismatchMark: React.ReactNode = null;
  if (rendered && current) {
    const rad = (-rotation * Math.PI) / 180;
    const dx = rendered.x - x, dy = rendered.y - y;
    const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
    const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
    const p = pt(current.t1, current.t2);
    if (Math.hypot(lx - p.x, ly - p.y) > 4) {
      mismatchMark = (
        <g data-wheel-mismatch="1">
          <line x1={p.x} y1={p.y} x2={lx} y2={ly} stroke={C_HIT} strokeWidth={1.5 * k} strokeDasharray={`${3 * k} ${3 * k}`} />
          <circle cx={lx} cy={ly} r={5 * k} fill="none" stroke={C_HIT} strokeWidth={1.5 * k} />
          {label({ x: lx, y: ly }, "object drawn here ≠ physics", C_HIT, { x: 0, y: 1 })}
        </g>
      );
    }
  }

  return (
    <svg
      data-wheel-gizmo={mode}
      className="absolute"
      style={{
        left: x,
        top: y,
        // 1×1 (bukan 0×0): Chrome TIDAK melukis <svg> luar bersaiz sifar walau
        // overflow visible — gizmo wujud di DOM tapi tak kelihatan.
        width: 1,
        height: 1,
        overflow: "visible",
        pointerEvents: "none",
        zIndex,
        opacity,
        transform: `rotate(${rotation}deg)`,
        transformOrigin: "0 0",
      }}
    >
      {body}
      {restMark}
      {mismatchMark}
      {currentMark}
      {captionMark}
    </svg>
  );
}

export default WheelTravelGizmo;
