import React, { useState, useEffect, useRef, useCallback, lazy, Suspense } from "react";

/**
 * DraggableNumber
 *
 * Float sahaja, tak ada string intermediate.
 * - Drag label ke kiri  → value kurang (-)
 * - Drag label ke kanan → value tambah (+)
 * - Laju drag → perubahan besar (multiplicative velocity)
 * - Tap label → reset ke 0 (atau double-tap untuk default)
 * - TAP VALUE → buka NumberScrubPopup (nombor besar drag kiri/kanan + input
 *   keyboard di bawah). Keyboard device TAK terbuka automatik — hanya bila
 *   user tap input dalam popup. Ini UX mobile yang diminta user.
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
const NumberScrubPopup = lazy(() => import("./NumberScrubPopup"));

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

  // Drag state
  const dragState = useRef({
    active: false,
    startX: 0,
    startVal: 0,
    lastX: 0,
    lastTime: 0,
    velocity: 0, // px per ms
    pointerId: -1 as number,
    moved: false,
  });

  // Popup state — element yang di-tap (value button) jadi anchor popup.
  const [popupAnchor, setPopupAnchor] = useState<HTMLElement | null>(null);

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
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragState.current.active) return;
    if (e.pointerId !== dragState.current.pointerId) return;
    const dx = e.clientX - dragState.current.startX;
    if (Math.abs(dx) > 3) dragState.current.moved = true;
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

  // TAP VALUE → buka popup (bukan fokus input = buka keyboard device).
  const openPopup = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setPopupAnchor(e.currentTarget);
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
      <button
        type="button"
        onClick={openPopup}
        title="Tap untuk popup: drag nombor ← → atau taip dengan keyboard"
        className="w-full min-w-0 bg-transparent text-[#e0e0e0] text-xs px-2 py-0.5 text-left font-mono tabular-nums hover:bg-[#333]/50 active:bg-[#333] transition-colors cursor-pointer"
      >
        {numVal.toFixed(decimals)}
      </button>
      {popupAnchor && (
        <Suspense fallback={null}>
          <NumberScrubPopup
            label={label}
            value={numVal}
            step={step}
            min={min}
            max={max}
            decimals={decimals}
            onChange={onChange}
            onCommit={onCommit}
            onClose={() => setPopupAnchor(null)}
            anchorEl={popupAnchor}
            emptyToZero={emptyToZero}
          />
        </Suspense>
      )}
    </div>
  );
};
