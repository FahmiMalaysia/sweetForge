"use client";
/**
 * CameraOffsetTool — alat "Get Offset Camera" (v1.5.13).
 *
 * Membantu dev mendapat offset_x / offset_y untuk
 *   camera_follow("objek", offset_x=…, offset_y=…)
 * tanpa cuba-jaya. Aliran:
 *   1. pick  — pilih objek di Hierarchy, tekan Confirm (panel kiri).
 *   2. tune  — pandangan editor dipusatkan pada objek (sekali; zoom & gerak
 *              kekal bebas). Bingkai kamera game dilukis di kanvas; laras
 *              Offset X / Y di panel dan bingkai bergerak serta-merta.
 *   3. Done  — tutup alat.
 *
 * Konvensyen enjin (physicsTick.updateCamera): pusat kamera = objek − offset,
 * jadi offset = di mana objek kelihatan relatif pusat skrin
 * (+X = kanan pusat, +Y = bawah pusat). Bingkai di sini guna formula sama.
 */
import React, { useState } from "react";
import { Check, Copy, X } from "lucide-react";
import { DraggableNumber } from "../DraggableNumber";

export type CameraOffsetToolState =
  | { step: "pick" }
  | { step: "tune"; targetId: string; targetName: string; offsetX: number; offsetY: number };

const AMBER = "#f5a524";

export function cameraFollowSnippet(name: string, offsetX: number, offsetY: number): string {
  const n = (v: number) => (Object.is(v, -0) ? 0 : Math.round(v * 10) / 10);
  return `camera_follow("${name}", offset_x=${n(offsetX)}, offset_y=${n(offsetY)})`;
}

/**
 * Panel kecil (kiri bawah kanvas). v1.5.14: dipadatkan atas permintaan user —
 * tiada teks bantuan / butang tambahan yang membazir ruang:
 *   pick → satu baris nama objek + Confirm
 *   tune → X, Y, salin skrip, Done
 */
export function CameraOffsetPanel({ state, selectedName, onConfirm, onCancel, onChange, onDone }: {
  state: CameraOffsetToolState;
  /** Nama objek yang sedang dipilih di Hierarchy (langkah pick). */
  selectedName: string | null;
  onConfirm: () => void;
  onCancel: () => void;
  onChange: (patch: { offsetX?: number; offsetY?: number }) => void;
  /** Dikekalkan untuk keserasian pemanggil; tiada butang lagi. */
  onRecenter?: () => void;
  onDone: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  const snippet = state.step === "tune" ? cameraFollowSnippet(state.targetName, state.offsetX, state.offsetY) : "";
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(snippet);
    } catch {
      // Clipboard API disekat (http / WebView lama) — fallback textarea.
      try {
        const ta = document.createElement("textarea");
        ta.value = snippet;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      } catch { /* tiada clipboard — dev boleh salin manual */ }
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  };
  const btn = "px-2 py-1 text-[10px] font-semibold";
  return (
    <div
      data-camera-offset-panel={state.step}
      className="absolute left-2 top-2 z-20 w-[168px] bg-[#1e1e1e]/95 border border-[#3a3a3a] shadow-lg touch-none select-none"
      onPointerDown={stop}
      onPointerMove={stop}
      onPointerUp={stop}
      onWheel={stop}
    >
      <div className="flex items-center gap-1 px-2 py-1 border-b border-[#2a2a2a]">
        <span className="text-[9px] font-semibold text-[#bbb] truncate">
          {state.step === "pick" ? "Offset camera — pick object" : `Offset camera — ${state.targetName}`}
        </span>
        <button onClick={onCancel} className="ml-auto text-[#888] hover:text-white leading-none" title="Close" aria-label="Close tool"><X size={11} /></button>
      </div>
      {state.step === "pick" ? (
        <div className="p-1.5 flex items-center gap-1.5">
          <span className="flex-1 min-w-0 text-[10px] truncate" title="Choose an object in the Hierarchy">
            {selectedName
              ? <span className="text-white">{selectedName}</span>
              : <span className="text-[#777]">Select in Hierarchy</span>}
          </span>
          <button
            data-camera-offset-confirm
            disabled={!selectedName}
            onClick={onConfirm}
            className={`${btn} bg-[#4a90e2] text-white disabled:opacity-35 disabled:cursor-not-allowed`}
          >
            Confirm
          </button>
        </div>
      ) : (
        <div className="p-1.5 space-y-1.5">
          <div className="flex items-center gap-1">
            <DraggableNumber label="X" value={state.offsetX} onChange={(v) => onChange({ offsetX: v })} step={1} />
            <DraggableNumber label="Y" value={state.offsetY} onChange={(v) => onChange({ offsetY: v })} step={1} />
          </div>
          <div className="flex items-center gap-1">
            <button
              data-camera-offset-copy
              onClick={copy}
              title={snippet}
              className={`${btn} flex-1 flex items-center justify-center gap-1 bg-[#2e2e2e] hover:bg-[#3a3a3a] text-[#ddd]`}
            >
              {copied ? <Check size={10} className="text-[#4ade80]" /> : <Copy size={10} />}
              {copied ? "Copied" : "Copy script"}
            </button>
            <button data-camera-offset-done onClick={onDone} className={`${btn} bg-[#4a90e2] text-white`}>Done</button>
          </div>
          {/* teks skrip untuk ujian/alat bantu skrin — tidak dipaparkan */}
          <code data-camera-offset-snippet className="hidden">{snippet}</code>
        </div>
      )}
    </div>
  );
}

/**
 * Bingkai kamera di kanvas (koordinat dunia; diletak dalam bekas zoom/pan).
 * Pusat bingkai = objek − offset. Palang ambar di pusat boleh DISERET untuk
 * menukar offset terus.
 */
export function CameraOffsetFrame({ objectX, objectY, offsetX, offsetY, viewW, viewH, scale, onChange }: {
  objectX: number;
  objectY: number;
  offsetX: number;
  offsetY: number;
  viewW: number;
  viewH: number;
  /** px skrin per px dunia (zoom kanvas). */
  scale: number;
  onChange: (patch: { offsetX: number; offsetY: number }) => void;
}) {
  const k = 1 / Math.max(0.05, scale);
  const cx = objectX - offsetX;
  const cy = objectY - offsetY;
  const startDrag = (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const el = e.currentTarget as Element;
    try { (el as any).setPointerCapture(e.pointerId); } catch { /* ignore */ }
    const sx = e.clientX, sy = e.clientY;
    const startOx = offsetX, startOy = offsetY;
    const move = (ev: PointerEvent) => {
      // Pusat kamera ikut jari → offset berkurang bila pusat bergerak +.
      const ox = Math.round(startOx - (ev.clientX - sx) * k);
      const oy = Math.round(startOy - (ev.clientY - sy) * k);
      onChange({ offsetX: Object.is(ox, -0) ? 0 : ox, offsetY: Object.is(oy, -0) ? 0 : oy });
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
  const arm = 14 * k;
  const hit = 30 * k;
  const fs = 10 * k;
  const text = (x: number, y: number, s: string, anchor: "start" | "middle" | "end" = "start") => (
    <text x={x} y={y} fill={AMBER} fontSize={fs} fontWeight="bold" fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
      stroke="#0b0b0d" strokeWidth={3 * k} paintOrder="stroke" textAnchor={anchor} style={{ userSelect: "none" }}>{s}</text>
  );
  return (
    <svg
      data-camera-offset-frame
      className="absolute"
      // 1×1 + overflow visible: Chrome tak melukis <svg> luar bersaiz sifar.
      style={{ left: 0, top: 0, width: 1, height: 1, overflow: "visible", pointerEvents: "none", zIndex: 1003 }}
    >
      {/* bingkai kamera game */}
      {/* v1.5.14: garisan nipis, tiada isian & tiada teks di atas bingkai. */}
      <rect x={cx - viewW / 2} y={cy - viewH / 2} width={viewW} height={viewH} fill="none"
        stroke={AMBER} strokeWidth={1 * k} strokeDasharray={`${6 * k} ${4 * k}`} />
      {/* garisan pusat kamera → objek */}
      {(offsetX !== 0 || offsetY !== 0) && (
        <line x1={cx} y1={cy} x2={objectX} y2={objectY} stroke={AMBER} strokeWidth={1 * k} strokeDasharray={`${3 * k} ${3 * k}`} />
      )}
      {/* objek */}
      <circle cx={objectX} cy={objectY} r={4 * k} fill="#ffffff" stroke="#0b0b0d" strokeWidth={1.5 * k} />
      {/* pusat kamera — boleh diseret */}
      <g data-camera-offset-handle style={{ pointerEvents: "auto", cursor: "move", touchAction: "none" }} onPointerDown={startDrag}>
        <rect x={cx - hit / 2} y={cy - hit / 2} width={hit} height={hit} fill="transparent" />
        <line x1={cx - arm} y1={cy} x2={cx + arm} y2={cy} stroke="#0b0b0d" strokeWidth={4 * k} />
        <line x1={cx} y1={cy - arm} x2={cx} y2={cy + arm} stroke="#0b0b0d" strokeWidth={4 * k} />
        <line x1={cx - arm} y1={cy} x2={cx + arm} y2={cy} stroke={AMBER} strokeWidth={2 * k} />
        <line x1={cx} y1={cy - arm} x2={cx} y2={cy + arm} stroke={AMBER} strokeWidth={2 * k} />
        <circle cx={cx} cy={cy} r={6 * k} fill="none" stroke={AMBER} strokeWidth={2 * k} />
      </g>
      {text(cx + 10 * k, cy + 22 * k, "screen centre")}
    </svg>
  );
}
