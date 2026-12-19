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
 *  - di-clamp dalam skrin device (auto flip atas/bawah, clamp tepi),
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

const POPUP_W = 216;
const POPUP_H = 168; // anggaran tinggi untuk kiraan flip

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
  const [scrubbing, setScrubbing] = useState(false);

  // Nilai terakhir yang kami hantar ke parent — dibaca dalam event handler /
  // callback sahaja (bukan semasa render).
  const workValRef = useRef(value);
  useEffect(() => {
    if (!scrubbing) workValRef.current = value;
  }, [value, scrubbing]);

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
      return out;
    },
    [min, max],
  );

  /* ---------------- positioning: fixed + clamp dalam skrin ---------------- */
  const computePos = useCallback(() => {
    const rect = anchorEl.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let top = rect.bottom + 6;
    if (top + POPUP_H > vh - 8) top = rect.top - POPUP_H - 6; // flip atas
    if (top < 8) top = Math.max(8, Math.min(top, vh - POPUP_H - 8));
    let left = rect.left + rect.width / 2 - POPUP_W / 2;
    left = Math.max(8, Math.min(left, vw - POPUP_W - 8));
    return { top, left };
  }, [anchorEl]);

  // Posisi awal dikira sekali semasa mount (lazy init), kemudian dikemas
  // kini melalui callback langganan scroll/resize.
  const [pos, setPos] = useState(computePos);

  useEffect(() => {
    // Ikut pergerakan scroll/resize — popup tak "tenggelam" jauh dari field.
    const onScroll = () => setPos(computePos());
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
    };
  }, [computePos]);

  /* ---------------- tutup bila tap luar / Escape ---------------- */
  const commitAndClose = useCallback(() => {
    cbRef.current.onCommit?.(workValRef.current);
    onClose();
  }, [onClose]);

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
  const dragRef = useRef({ active: false, startX: 0, startVal: 0, lastX: 0, lastTime: 0, velocity: 0, pointerId: -1 });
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
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startVal: workValRef.current,
      lastX: e.clientX,
      lastTime: performance.now(),
      velocity: 0,
      pointerId: e.pointerId,
    };
    setScrubbing(true);
  };

  const onScrubMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d.active || e.pointerId !== d.pointerId) return;
    const now = performance.now();
    const dt = Math.max(1, now - d.lastTime);
    const instV = (e.clientX - d.lastX) / dt;
    d.velocity = d.velocity * 0.5 + instV * 0.5;
    d.lastX = e.clientX;
    d.lastTime = now;
    const dx = e.clientX - d.startX;
    // Laju drag → perubahan besar (sama feel dengan DraggableNumber).
    const speedMult = Math.min(8, Math.max(1, Math.abs(d.velocity) * 4));
    // Kanan = positif (+), kiri = negatif (−).
    const next = clampVal(d.startVal + dx * step * speedMult);
    workValRef.current = next;
    pendingRef.current = next;
    setInputVal(null);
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
    setScrubbing(false);
    flushPending();
    cbRef.current.onCommit?.(workValRef.current);
  };

  /* ---------------- input keyboard (bawah nombor) ---------------- */
  // Paparan guna `value` (dari parent) supaya sentiasa tepat; semasa drag,
  // parent dikemas kini sekali setiap frame melalui onChange.
  const displayStr = inputVal !== null ? inputVal : value.toFixed(decimals);

  const stepBy = (dir: 1 | -1) => {
    const next = clampVal(workValRef.current + dir * step);
    workValRef.current = next;
    setInputVal(null);
    cbRef.current.onChange(next);
    cbRef.current.onCommit?.(next);
  };

  const commitInput = () => {
    const raw = (inputVal ?? "").trim();
    const parsed = parseFloat(raw);
    if (!isNaN(parsed) && isFinite(parsed)) {
      const next = clampVal(parsed);
      workValRef.current = next;
      cbRef.current.onChange(next);
      cbRef.current.onCommit?.(next);
    } else if (raw === "" && emptyToZero) {
      const next = clampVal(0);
      workValRef.current = next;
      cbRef.current.onChange(next);
      cbRef.current.onCommit?.(next);
    }
    setInputVal(null);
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
        <div className="flex items-center justify-between px-2 py-1 border-b border-[#3a3a3a]">
          <span className="text-[9px] font-bold uppercase tracking-wider text-[#c4a875] truncate">{label}</span>
          <button
            type="button"
            onClick={commitAndClose}
            aria-label="Close"
            className="text-[#888] hover:text-white text-[11px] px-1 leading-none"
          >
            ✕
          </button>
        </div>

        {/* Nombor besar — drag kanan/kiri untuk laras */}
        <div
          onPointerDown={onScrubDown}
          onPointerMove={onScrubMove}
          onPointerUp={onScrubUp}
          onPointerCancel={onScrubUp}
          onContextMenu={(e) => e.preventDefault()}
          className={`flex flex-col items-center justify-center py-2 touch-none ${scrubbing ? "bg-[#4a90e2]/15" : "bg-[#1c1c1c]"}`}
          style={{ cursor: "ew-resize" }}
          title="Seret kiri/kanan untuk laras nilai"
        >
          <div className={`font-mono font-bold leading-none ${scrubbing ? "text-[#7fc0ff]" : "text-[#e8e8e8]"}`} style={{ fontSize: 30 }}>
            {displayStr}
          </div>
          <div className="text-[8px] text-[#666] mt-1 uppercase tracking-wider">◀ drag ▶</div>
        </div>

        {/* Input keyboard + butang step — bawah nombor */}
        <div className="flex items-center gap-1 p-1.5 border-t border-[#3a3a3a]">
          <button
            type="button"
            onClick={() => stepBy(-1)}
            aria-label="Decrease"
            className="shrink-0 w-8 h-8 bg-[#2e2e2e] border border-[#444] text-[#ccc] text-base leading-none hover:bg-[#3a3a3a] active:bg-[#4a90e2]/40"
          >
            −
          </button>
          <input
            type="text"
            inputMode="decimal"
            data-number-scrub-input
            value={displayStr}
            onChange={(e) => setInputVal(e.target.value)}
            onBlur={commitInput}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commitInput();
                commitAndClose();
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                stepBy(1);
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                stepBy(-1);
              }
            }}
            className="min-w-0 flex-1 h-8 bg-[#161616] border border-[#444] px-2 text-[#e0e0e0] text-sm font-mono text-center outline-none focus:border-[#4a90e2]"
          />
          <button
            type="button"
            onClick={() => stepBy(1)}
            aria-label="Increase"
            className="shrink-0 w-8 h-8 bg-[#2e2e2e] border border-[#444] text-[#ccc] text-base leading-none hover:bg-[#3a3a3a] active:bg-[#4a90e2]/40"
          >
            +
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
