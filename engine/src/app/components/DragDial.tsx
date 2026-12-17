"use client";
/* eslint-disable */
/**
 * DragDial — number adjuster yang mesra mobile.
 *
 * Cara guna:
 *  - Sentuh & geser bulatan: kanan = +, kiri = -
 *  - Click bulatan: popup manual input (input dibaca sebagai text, tak buka keyboard mobile)
 *
 * Props:
 *  - value: number
 *  - onChange: (n: number) => void
 *  - min, max, step?: number
 *  - label?: string (short, contoh "X", "W", "Rot")
 *  - suffix?: string (contoh "°", "%", "px")
 *  - speed?: number (default 1 — multiplier untuk geseran)
 */

import React, { useState, useRef, useEffect, useCallback } from "react";

interface Props {
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  step?: number;
  label?: string;
  suffix?: string;
  speed?: number;
  className?: string;
}

export function DragDial({ value, onChange, min, max, step = 1, label, suffix = "", speed = 1, className = "" }: Props) {
  const [showPopup, setShowPopup] = useState(false);
  const [inputValue, setInputValue] = useState(String(Math.round(value * 100) / 100));
  const [dragging, setDragging] = useState(false);
  const dialRef = useRef<HTMLDivElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const dragStartRef = useRef<{ x: number; y: number; val: number } | null>(null);
  const [popupPos, setPopupPos] = useState<{ top: number; left: number } | null>(null);

  // PERF: rAF-batch onChange semasa drag. pointermove boleh fire 60–120+ kali
  // saat (touch/mouse berkekerapan tinggi). Sebelum ni, SETIAP event terus
  // call onChange → parent setState → re-render penuh + canvas composite →
  // FPS drop teruk bila adjust properties (X/Y/W/H/rot/opacity) shape.
  // Sekarang: nilai terkini disimpan dalam pending, onChange dipanggil
  // maksimum SEKALI per animation frame.
  const rafIdRef = useRef<number | null>(null);
  const pendingValRef = useRef<number | null>(null);

  const flushPendingDrag = useCallback(() => {
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    const pending = pendingValRef.current;
    pendingValRef.current = null;
    if (pending !== null) onChange(pending);
  }, [onChange]);

  // Cleanup bila unmount supaya tiada rAF tinggal selepas komponen destroy.
  useEffect(() => () => {
    if (rafIdRef.current !== null) cancelAnimationFrame(rafIdRef.current);
  }, []);

  // Clamp helper
  const clamp = useCallback((n: number) => {
    let v = n;
    if (min !== undefined) v = Math.max(min, v);
    if (max !== undefined) v = Math.min(max, v);
    return v;
  }, [min, max]);

  // Update inputValue bila value berubah dari luar
  useEffect(() => {
    setInputValue(String(Math.round(value * 100) / 100));
  }, [value]);

  // Drag handlers — sentuh & geser
  const handlePointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    dragStartRef.current = { x: e.clientX, y: e.clientY, val: value };
    setDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragging || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    // Sensitivity: 1 pixel = step * speed, tapi slow down untuk fine adjustment
    const delta = dx * step * speed * 0.5;
    const newVal = clamp(dragStartRef.current.val + delta);
    // PERF: commit nilai secara batch — sekali per frame sahaja.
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
    if (!dragging) return;
    // PERF: flush nilai terakhir SEGERA supaya nilai final diapply serta-merta
    // (sebelum click-detection supaya popup menunjukkan nilai terkini).
    flushPendingDrag();
    // If pointer tak gerak sikit → anggap click → buka popup
    if (dragStartRef.current) {
      const dx = Math.abs(e.clientX - dragStartRef.current.x);
      const dy = Math.abs(e.clientY - dragStartRef.current.y);
      if (dx < 4 && dy < 4) {
        // Click — buka popup
        positionPopup();
        setShowPopup(true);
        setInputValue(String(Math.round(value * 100) / 100));
      }
    }
    setDragging(false);
    dragStartRef.current = null;
  };

  // Position popup: auto-flip kalau terlampau atas/kanan
  const positionPopup = () => {
    if (!dialRef.current) return;
    const rect = dialRef.current.getBoundingClientRect();
    const popupW = 90;
    const popupH = 70;
    let top = rect.bottom + 4;
    let left = rect.left + rect.width / 2 - popupW / 2;
    // Flip ke atas kalau bawah terlampau
    if (top + popupH > window.innerHeight - 8) {
      top = rect.top - popupH - 4;
    }
    // Flip ke kiri/kanan kalau terlampau tepi
    if (left + popupW > window.innerWidth - 8) {
      left = window.innerWidth - popupW - 8;
    }
    if (left < 8) left = 8;
    setPopupPos({ top, left });
  };

  // Tutup popup bila click luar
  useEffect(() => {
    if (!showPopup) return;
    const handle = (e: MouseEvent | TouchEvent) => {
      if (popupRef.current && !popupRef.current.contains(e.target as Node) &&
          dialRef.current && !dialRef.current.contains(e.target as Node)) {
        setShowPopup(false);
      }
    };
    document.addEventListener("mousedown", handle);
    document.addEventListener("touchstart", handle, { passive: true });
    return () => {
      document.removeEventListener("mousedown", handle);
      document.removeEventListener("touchstart", handle);
    };
  }, [showPopup]);

  // Submit input manual — parse, clamp, commit
  const submitInput = () => {
    const parsed = parseFloat(inputValue);
    if (!isNaN(parsed)) {
      onChange(clamp(parsed));
    } else {
      setInputValue(String(Math.round(value * 100) / 100));
    }
    setShowPopup(false);
  };

  // Format value untuk display
  const displayValue = Math.round(value * 100) / 100;

  return (
    <>
      <div
        ref={dialRef}
        className={`flex flex-col items-center select-none ${className}`}
      >
        {label && (
          <span className="text-[8px] text-[#888] uppercase mb-0.5 leading-none">{label}</span>
        )}
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onContextMenu={(e) => e.preventDefault()}
          className={`relative h-7 px-2 rounded border touch-none flex items-center justify-center transition-colors min-w-[60px] ${
            dragging
              ? "border-[#4a90e2] bg-[#4a90e2]/20"
              : "border-[#444] bg-[#1a1a1a] hover:border-[#4a90e2]"
          }`}
          style={{ cursor: dragging ? "ew-resize" : "pointer" }}
          title={`${label || ""} ${displayValue}${suffix} — drag to adjust, click to type`}
        >
          <span className="text-[10px] text-[#ccc] font-mono leading-none whitespace-nowrap">
            {displayValue}{suffix}
          </span>
        </div>
      </div>

      {/* Popup manual input — position fixed, auto-flip */}
      {showPopup && popupPos && (
        <div
          ref={popupRef}
          className="fixed z-[600] bg-[#2a2a2a] border border-[#444] rounded-lg shadow-2xl p-2 w-[90px]"
          style={{ top: popupPos.top, left: popupPos.left }}
        >
          <div className="text-[8px] text-[#888] uppercase mb-1 text-center">
            {label || "Value"}
          </div>
          {/* Text input (bukan number) supaya tak buka numeric keyboard mobile */}
          <input
            type="text"
            inputMode="decimal"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value.replace(/[^\d.-]/g, ""))}
            onKeyDown={(e) => { if (e.key === "Enter") submitInput(); }}
            onBlur={submitInput}
            autoFocus
            className="bg-[#1a1a1a] border border-[#444] text-[#ccc] text-[11px] rounded px-1 py-1 w-full outline-none font-mono text-center focus:border-[#4a90e2]"
          />
          {suffix && (
            <div className="text-[8px] text-[#666] text-center mt-0.5">in {suffix}</div>
          )}
        </div>
      )}
    </>
  );
}

/**
 * DragDialRow — row dengan label + beberapa dials (untuk X/Y atau W/H)
 */
interface RowProps {
  label: string;
  dials: React.ReactNode;
  className?: string;
}

export function DragDialRow({ label, dials, className = "" }: RowProps) {
  return (
    <div className={className}>
      <div className="text-[8px] text-[#888] uppercase mb-1">{label}</div>
      <div className="flex gap-1 justify-around">{dials}</div>
    </div>
  );
}
