"use client";
/**
 * NumberScrubPopup — popup pelarasan nombor mesra mobile (sentuh).
 *
 * Cara guna (permintaan user):
 *  - Tap nombor dalam Properties → popup KECIL ini muncul (bukan terus buka
 *    keyboard device).
 *  - Nombor BESAR di tengah: seret jari/kursor ke KANAN = nilai naik (+),
 *    ke KIRI = nilai turun (−). Ini bukan drag objek UI — ia drag atas nombor.
 *  - Bawah nombor: input teks untuk taip nilai tepat dengan keyboard device
 *    (hanya bila user tap input itu sendiri — keyboard tak buka automatik).
 *  - Butang − / + untuk langkah kecil.
 *
 * Popup ini di-portal ke <body> dengan position: fixed:
 *  - tak ter-clip oleh scroll panel / overflow editor ("tak tenggelam dengan
 *    scroll"),
 *  - di-clamp dalam skrin device & visualViewport (selamat walaupun keyboard
 *    device dibuka, auto flip atas/bawah, clamp tepi),
 *  - ikut semula posisi field bila skrin di-scroll/resize.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

type Props = {
  label: string;
  value: number;
  step: number;
  min?: number;
  max?: number;
  /** Bilangan decimal untuk paparan. */
  decimals: number;
  onChange: (val: number) => void;
  onCommit?: (val: number) => void;
  onClose: () => void;
  /** Elemen field yang membuka popup — popup diletak berhampiran field ini. */
  anchorEl: HTMLElement;
  /** Bila true, input kosong = 0 (lihat DraggableNumber.emptyToZero). */
  emptyToZero?: boolean;
};

const POPUP_W = 224;
const DEFAULT_POPUP_H = 176; // anggaran tinggi sebelum diukur
const EDGE_MARGIN = 8;

/** Strip IEEE-754 floating-point noise (e.g. 0.30000000000000004 → 0.3). */
export function cleanFloat(v: number, decimals: number): number {
  const factor = Math.pow(10, Math.max(decimals, 4));
  const rounded = Math.round(v * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Incremental scrub step so slowing down a fast drag never jumps backwards.
 * Right (deltaX > 0) is always positive; left (deltaX < 0) is always negative.
 */
export function stepScrubValue(
  currentVal: number,
  deltaX: number,
  step: number,
  velocityPxPerMs: number,
  decimals: number,
  min?: number,
  max?: number,
): number {
  const speedMult = Math.min(8, Math.max(1, Math.abs(velocityPxPerMs) * 4));
  let next = currentVal + deltaX * step * speedMult;
  if (min !== undefined && next < min) next = min;
  if (max !== undefined && next > max) next = max;
  return cleanFloat(next, decimals);
}

/** Clamp a fixed-position popup inside the active visual viewport. */
export function clampPopupPosition(
  anchor: { left: number; top: number; width: number; bottom: number },
  popup: { width: number; height: number },
  viewport: { left: number; top: number; width: number; height: number },
  margin = EDGE_MARGIN,
): { top: number; left: number } {
  const minTop = viewport.top + margin;
  const maxTop = Math.max(minTop, viewport.top + viewport.height - popup.height - margin);
  let top = anchor.bottom + 6;
  if (top > maxTop) {
    const above = anchor.top - popup.height - 6;
    top = above >= minTop ? above : maxTop;
  }
  top = Math.max(minTop, Math.min(top, maxTop));

  const minLeft = viewport.left + margin;
  const maxLeft = Math.max(minLeft, viewport.left + viewport.width - popup.width - margin);
  let left = anchor.left + anchor.width / 2 - popup.width / 2;
  left = Math.max(minLeft, Math.min(left, maxLeft));

  return { top, left };
}

function getViewportRect() {
  const vv = typeof window !== "undefined" ? window.visualViewport : null;
  if (vv) {
    return { left: vv.offsetLeft, top: vv.offsetTop, width: vv.width, height: vv.height };
  }
  return {
    left: 0,
    top: 0,
    width: typeof window !== "undefined" ? window.innerWidth : 360,
    height: typeof window !== "undefined" ? window.innerHeight : 640,
  };
}

export default function NumberScrubPopup({
  label,
  value,
  step,
  min,
  max,
  decimals,
  onChange,
  onCommit,
  onClose,
  anchorEl,
  emptyToZero = false,
}: Props) {
  const popupRef = useRef<HTMLDivElement>(null);
  const [inputVal, setInputVal] = useState<string | null>(null); // null = ikut value luar
  const inputValRef = useRef<string | null>(null);
  const [scrubVal, setScrubVal] = useState<number | null>(null);
  const [scrubDelta, setScrubDelta] = useState<number>(0);

  // Sync ref so closing via ✕ or outside tap never drops a typed value.
  const setDraft = useCallback((next: string | null) => {
    inputValRef.current = next;
    setInputVal(next);
  }, []);

  // Nilai terakhir yang kami hantar ke parent — dibaca dalam event handler /
  // callback sahaja (bukan semasa render).
  const workValRef = useRef(value);
  useEffect(() => {
    if (scrubVal === null) workValRef.current = value;
  }, [value, scrubVal]);

  // Callback terkini (elak closure basi — popup boleh hidup merentas banyak
  // re-render parent yang tukar object dipilih).
  const cbRef = useRef({ onChange, onCommit });
  useEffect(() => {
    cbRef.current = { onChange, onCommit };
  });

  const clampVal = useCallback(
    (v: number) => {
      let out = v;
      if (min !== undefined && out < min) out = min;
      if (max !== undefined && out > max) out = max;
      return cleanFloat(out, decimals);
    },
    [min, max, decimals],
  );

  /* ---------------- positioning: fixed + clamp visualViewport ---------------- */
  const computePos = useCallback(() => {
    const rect = anchorEl.getBoundingClientRect();
    const measured = popupRef.current?.getBoundingClientRect();
    const popupSize = {
      width: measured && measured.width > 0 ? measured.width : POPUP_W,
      height: measured && measured.height > 0 ? measured.height : DEFAULT_POPUP_H,
    };
    return clampPopupPosition(rect, popupSize, getViewportRect());
  }, [anchorEl]);

  const [pos, setPos] = useState(() =>
    clampPopupPosition(
      anchorEl.getBoundingClientRect(),
      { width: POPUP_W, height: DEFAULT_POPUP_H },
      getViewportRect(),
    ),
  );

  useEffect(() => {
    const update = () => setPos(computePos());
    const rafId = requestAnimationFrame(update);
    window.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    const vv = window.visualViewport;
    vv?.addEventListener("resize", update);
    vv?.addEventListener("scroll", update);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && popupRef.current) {
      ro = new ResizeObserver(update);
      ro.observe(popupRef.current);
    }
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
      vv?.removeEventListener("resize", update);
      vv?.removeEventListener("scroll", update);
      ro?.disconnect();
    };
  }, [computePos]);

  /* ---------------- commit helpers ---------------- */
  const parseAndCommitDraft = useCallback(() => {
    const draft = inputValRef.current;
    if (draft === null) return workValRef.current;
    const raw = draft.trim();
    const parsed = parseFloat(raw);
    if (!isNaN(parsed) && isFinite(parsed)) {
      const next = clampVal(parsed);
      workValRef.current = next;
      cbRef.current.onChange(next);
      setDraft(null);
      return next;
    }
    if (raw === "" && emptyToZero) {
      const next = clampVal(0);
      workValRef.current = next;
      cbRef.current.onChange(next);
      setDraft(null);
      return next;
    }
    setDraft(null);
    return workValRef.current;
  }, [clampVal, emptyToZero, setDraft]);

  const commitAndClose = useCallback(() => {
    const finalVal = parseAndCommitDraft();
    cbRef.current.onCommit?.(finalVal);
    onClose();
  }, [parseAndCommitDraft, onClose]);

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (popupRef.current && !popupRef.current.contains(t) && !anchorEl.contains(t)) {
        commitAndClose();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        commitAndClose();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [commitAndClose, anchorEl]);

  /* ---------------- drag scrub atas nombor besar ---------------- */
  const dragRef = useRef({
    active: false,
    startVal: 0,
    currentVal: 0,
    lastX: 0,
    lastTime: 0,
    velocity: 0,
    pointerId: -1,
  });
  const rafRef = useRef<number | null>(null);
  const pendingRef = useRef<number | null>(null);

  const flushPending = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    const p = pendingRef.current;
    pendingRef.current = null;
    if (p !== null) cbRef.current.onChange(p);
  };

  useEffect(() => () => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
  }, []);

  const onScrubDown = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    // Commit any active draft typing before starting a scrub gesture.
    if (inputValRef.current !== null) parseAndCommitDraft();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const startVal = workValRef.current;
    dragRef.current = {
      active: true,
      startVal,
      currentVal: startVal,
      lastX: e.clientX,
      lastTime: performance.now(),
      velocity: 0,
      pointerId: e.pointerId,
    };
    setScrubVal(startVal);
    setScrubDelta(0);
  };

  const onScrubMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d.active || e.pointerId !== d.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    const now = performance.now();
    const dt = Math.max(1, now - d.lastTime);
    const deltaX = e.clientX - d.lastX;
    if (deltaX === 0) return;
    const instV = deltaX / dt;
    d.velocity = d.velocity * 0.5 + instV * 0.5;
    d.lastX = e.clientX;
    d.lastTime = now;
    // Incremental update: right = positive (+), left = negative (−), never jumps backwards.
    const next = stepScrubValue(d.currentVal, deltaX, step, d.velocity, decimals, min, max);
    d.currentVal = next;
    workValRef.current = next;
    pendingRef.current = next;
    setDraft(null);
    setScrubVal(next);
    setScrubDelta(cleanFloat(next - d.startVal, decimals));
    if (rafRef.current === null) {
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        const p = pendingRef.current;
        pendingRef.current = null;
        if (p !== null) cbRef.current.onChange(p);
      });
    }
  };

  const onScrubUp = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (e.pointerId !== d.pointerId) return;
    try { (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId); } catch { /* noop */ }
    if (!d.active) return;
    d.active = false;
    flushPending();
    setScrubVal(null);
    setScrubDelta(0);
    cbRef.current.onCommit?.(workValRef.current);
  };

  /* ---------------- input keyboard (bawah nombor) ---------------- */
  const activeNumber = scrubVal !== null ? scrubVal : value;
  const formattedNumber = activeNumber.toFixed(decimals);
  const displayStr = inputVal !== null ? inputVal : formattedNumber;
  const scrubbing = scrubVal !== null;

  const stepBy = (dir: 1 | -1) => {
    const base = inputValRef.current !== null ? parseAndCommitDraft() : workValRef.current;
    const next = clampVal(base + dir * step);
    workValRef.current = next;
    setDraft(null);
    cbRef.current.onChange(next);
    cbRef.current.onCommit?.(next);
  };

  const commitInput = () => {
    const finalVal = parseAndCommitDraft();
    cbRef.current.onCommit?.(finalVal);
  };

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      ref={popupRef}
      role="dialog"
      aria-label={`${label} value editor`}
      data-number-scrub-popup
      className="fixed z-[2147483000] select-none"
      style={{ top: pos.top, left: pos.left, width: POPUP_W }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="bg-[#232323] border border-[#4a4a4a] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-[#3a3a3a]">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#c4a875] truncate">{label}</span>
          <button
            type="button"
            onClick={commitAndClose}
            aria-label="Close"
            className="text-[#999] hover:text-white text-xs px-1 leading-none"
          >
            ✕
          </button>
        </div>

        {/* Nombor besar — drag kanan/kiri untuk laras */}
        <div
          data-number-scrub-area
          onPointerDown={onScrubDown}
          onPointerMove={onScrubMove}
          onPointerUp={onScrubUp}
          onPointerCancel={onScrubUp}
          onContextMenu={(e) => e.preventDefault()}
          className={`flex flex-col items-center justify-center py-3 px-2 touch-none ${scrubbing ? "bg-[#4a90e2]/20" : "bg-[#1c1c1c]"}`}
          style={{ cursor: "ew-resize" }}
          title="Seret kiri (−) / kanan (+) untuk laras nilai"
        >
          <div
            className={`font-mono font-bold tabular-nums leading-none ${scrubbing ? "text-[#7fc0ff]" : "text-[#f0f0f0]"}`}
            style={{ fontSize: 32 }}
          >
            {formattedNumber}
          </div>
          <div className="text-[9px] text-[#777] mt-1.5 uppercase tracking-wider">
            {scrubbing && scrubDelta !== 0
              ? `${scrubDelta > 0 ? "+" : ""}${scrubDelta.toFixed(decimals)}`
              : "◀ drag − / + ▶"}
          </div>
        </div>

        {/* Input keyboard + butang step — bawah nombor */}
        <div className="flex items-center gap-1.5 p-2 border-t border-[#3a3a3a]">
          <button
            type="button"
            onClick={() => stepBy(-1)}
            aria-label="Decrease"
            className="shrink-0 w-9 h-9 bg-[#2e2e2e] border border-[#444] text-[#ddd] text-base leading-none hover:bg-[#3a3a3a] active:bg-[#4a90e2]/40"
          >
            −
          </button>
          <input
            type="text"
            inputMode="decimal"
            data-number-scrub-input
            value={displayStr}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitInput}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commitAndClose();
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                stepBy(1);
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                stepBy(-1);
              }
            }}
            className="min-w-0 flex-1 h-9 bg-[#161616] border border-[#444] px-2 text-[#e0e0e0] text-sm font-mono tabular-nums text-center outline-none focus:border-[#4a90e2]"
          />
          <button
            type="button"
            onClick={() => stepBy(1)}
            aria-label="Increase"
            className="shrink-0 w-9 h-9 bg-[#2e2e2e] border border-[#444] text-[#ddd] text-base leading-none hover:bg-[#3a3a3a] active:bg-[#4a90e2]/40"
          >
            +
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
