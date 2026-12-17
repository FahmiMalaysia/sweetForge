/* eslint-disable */
import React, { useState, useEffect, useRef, useCallback } from "react";

/**
 * DraggableNumber
 *
 * Float sahaja, tak ada string intermediate.
 * - Drag label ke kiri  → value kurang (-)
 * - Drag label ke kanan → value tambah (+)
 * - Laju drag → perubahan besar (multiplicative velocity)
 * - Tap label → reset ke 0 (atau double-tap untuk default)
 * - Input boleh taip terus, blur akan parse sebagai float
 *
 * Sensitivity:
 *  - 1px ≈ 1 step pada mulanya
 *  - Kalau drag laju (>10px/tick), step berganda
 *
 * Props tambahan:
 *  - precision: bilangan decimal (default ikut step)
 *  - min, max: clamp range
 *  - onCommit: dipanggil bila user release drag/blur input
 */
type Props = {
  /** data-tutorial anchor untuk Tutorial overlay (tiada kesan lain). */
  dataTutorial?: string;
  label: string;
  value: number;
  onChange: (val: number) => void;
  step?: number;
  className?: string;
  bg?: string;
  border?: string;
  precision?: number;
  min?: number;
  max?: number;
  onCommit?: (val: number) => void;
  /** When true, leaving the field empty commits 0 instead of reverting to the
   * previous value. Useful for fields like Tile Scale where the user wants to
   * type "0.1" and must be allowed to clear the box without a forced reset. */
  emptyToZero?: boolean;
};

export const DraggableNumber = ({
  label,
  value,
  onChange,
  step = 1,
  className = "",
  bg = "bg-[#282828]",
  border = "border-[#333]",
  precision,
  min,
  max,
  onCommit,
  emptyToZero = false,
  dataTutorial,
}: Props) => {
  // Sentiasa parse value as float, default 0 kalau NaN
  const numVal = typeof value === "number" && !isNaN(value) && isFinite(value) ? value : 0;
  // Decimal places untuk paparan - ikut precision prop, kalau tak, ikut step
  const decimals = precision !== undefined
    ? precision
    : step >= 1 ? 1 : (step >= 0.1 ? 1 : 2);

  // Local string untuk display semasa user taip - supaya boleh type "1.5" tanpa auto-round
  const [displayVal, setDisplayVal] = useState(numVal.toFixed(decimals));
  const [isFocused, setIsFocused] = useState(false);

  // Drag state
  const dragState = useRef({
    active: false,
    startX: 0,
    startVal: 0,
    lastX: 0,
    lastTime: 0,
    velocity: 0, // px per ms
    pointerId: -1 as number,
  });

  // PERF: rAF-batch onChange semasa drag. pointermove boleh fire 60–120+
  // kali saat (mouse polling tinggi / touch). Sebelum ni, SETIAP event terus
  // call onChange → parent setState → re-render penuh editor (komponen ribuan
  // baris) → FPS drop teruk bila drag position/scale/rot/opacity di
  // Properties panel. Sekarang: nilai terkini disimpan dalam pending,
  // onChange dipanggil maksimum SEKALI per animation frame.
  const rafIdRef = useRef<number | null>(null);
  const pendingValRef = useRef<number | null>(null);
  // Nilai terkini semasa drag — dipakai untuk onCommit supaya commit dapat
  // nilai FINAL walaupun render (value prop) masih stale.
  const lastDragValRef = useRef<number | null>(null);

  const flushPendingDrag = () => {
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    const pending = pendingValRef.current;
    pendingValRef.current = null;
    if (pending !== null) onChange(pending);
  };

  // Cleanup bila unmount supaya tiada rAF tinggal selepas komponen destroy.
  useEffect(() => () => {
    if (rafIdRef.current !== null) cancelAnimationFrame(rafIdRef.current);
  }, []);

  // Sync displayVal bila value luar berubah & bukan focus.
  // LOOP FIX: guna functional setState dan return prev kalau string sama.
  // Sebelum ni: setDisplayVal(numVal.toFixed(decimals)) selalu trigger re-render
  // walaupun string sama, sebab React useState tak bail-out untuk string yang
  // dibina baru setiap render (reference beza walaupun value sama). Ini buat
  // effect jalan lagi sekali, dan kalau parent juga re-render sebab sebab lain,
  // ia jadi infinite loop "Maximum update depth exceeded".
  useEffect(() => {
    if (!isFocused) {
      const formatted = numVal.toFixed(decimals);
      setDisplayVal(prev => prev === formatted ? prev : formatted);
    }
  }, [numVal, decimals, isFocused]);

  const clampVal = useCallback((v: number) => {
    if (min !== undefined && v < min) v = min;
    if (max !== undefined && v > max) v = max;
    return v;
  }, [min, max]);

  const handlePointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragState.current = {
      active: true,
      startX: e.clientX,
      startVal: numVal,
      lastX: e.clientX,
      lastTime: performance.now(),
      velocity: 0,
      pointerId: e.pointerId,
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragState.current.active) return;
    if (e.pointerId !== dragState.current.pointerId) return;
    const dx = e.clientX - dragState.current.startX;
    const now = performance.now();
    const dt = Math.max(1, now - dragState.current.lastTime);
    const instV = (e.clientX - dragState.current.lastX) / dt;
    // EMA velocity supaya tak melompat
    dragState.current.velocity = dragState.current.velocity * 0.5 + instV * 0.5;
    dragState.current.lastX = e.clientX;
    dragState.current.lastTime = now;

    // Velocity multiplier: drag laju → step berganda
    // |v| px/ms ≈ speed. clamp to [1, 8]
    const speedMult = Math.min(8, Math.max(1, Math.abs(dragState.current.velocity) * 4));
    // Direction sign: right = +, left = -
    const newVal = clampVal(dragState.current.startVal + dx * step * speedMult);
    // PERF: commit nilai secara batch — maksimum SATU onChange per frame.
    lastDragValRef.current = newVal;
    pendingValRef.current = newVal;
    if (rafIdRef.current === null) {
      rafIdRef.current = requestAnimationFrame(() => {
        rafIdRef.current = null;
        const pending = pendingValRef.current;
        pendingValRef.current = null;
        if (pending !== null) onChange(pending);
      });
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (e.pointerId !== dragState.current.pointerId) return;
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch {}
    const wasActive = dragState.current.active;
    dragState.current.active = false;
    if (wasActive) {
      // PERF: flush nilai terakhir SEGERA supaya nilai final diapply
      // serta-merta, BARU commit — supaya onCommit dapat nilai FINAL
      // (bukan value prop yang mungkin masih satu frame belakang).
      flushPendingDrag();
      const finalVal = lastDragValRef.current;
      lastDragValRef.current = null;
      if (onCommit) onCommit(finalVal !== null ? finalVal : numVal);
    }
  };

  const handleDoubleClick = (e: React.MouseEvent) => {
    // Double tap label = reset ke 0 (atau midpoint min/max)
    e.preventDefault();
    e.stopPropagation();
    const reset = min !== undefined && max !== undefined ? (min + max) / 2 : 0;
    onChange(clampVal(reset));
    if (onCommit) onCommit(clampVal(reset));
  };

  const handleInputFocus = () => setIsFocused(true);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setDisplayVal(raw);
    // Apply live while typing when the value is a valid number. This makes
    // Properties X/Y/W/H feel immediate instead of waiting for blur/Enter.
    if (raw === "" || raw === "-" || raw === "." || raw === "-.") return;
    const parsed = parseFloat(raw);
    if (!isNaN(parsed) && isFinite(parsed)) {
      onChange(clampVal(parsed));
    }
  };

  const handleInputBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    setIsFocused(false);
    const raw = e.target.value.trim();
    const parsed = parseFloat(raw);
    if (!isNaN(parsed) && isFinite(parsed)) {
      const clamped = clampVal(parsed);
      onChange(clamped);
      if (onCommit) onCommit(clamped);
    } else if (emptyToZero) {
      // FIX: allow an empty field to mean 0 (instead of forcing a reset to the
      // previous value). Lets the user clear the box then type e.g. "0.1".
      const zero = clampVal(0);
      onChange(zero);
      if (onCommit) onCommit(zero);
      setDisplayVal(zero.toFixed(decimals));
    } else {
      // Reset ke value asal
      setDisplayVal(numVal.toFixed(decimals));
    }
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.currentTarget.blur();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const next = clampVal(numVal + step);
      onChange(next);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      const next = clampVal(numVal - step);
      onChange(next);
    }
  };

  return (
    <div data-tutorial={dataTutorial} className={`flex items-center ${bg} rounded ${border} border hover:border-[#555] overflow-hidden ${className}`}>
      <div
        className="px-2 py-0.5 bg-[#1a1a1a] text-[#888] font-bold text-[10px] cursor-ew-resize select-none border-r border-[#333] active:bg-[#333] transition-colors touch-none"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={handleDoubleClick}
        title="Drag ← → untuk ubah. Double-click = reset ke 0."
      >
        {label}
      </div>
      <input
        type="text"
        inputMode="decimal"
        className="w-full bg-transparent text-[#e0e0e0] text-xs px-2 py-0.5 focus:outline-none font-mono"
        value={isFocused ? displayVal : numVal.toFixed(decimals)}
        onChange={handleInputChange}
        onFocus={handleInputFocus}
        onBlur={handleInputBlur}
        onKeyDown={handleInputKeyDown}
      />
    </div>
  );
};
