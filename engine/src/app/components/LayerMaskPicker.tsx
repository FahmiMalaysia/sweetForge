"use client";
/**
 * LayerMaskPicker (v1.5.10) — Godot-style collision layer/mask picker.
 *
 * USER REQUEST: "buat UI nya perlu di click dan akan muncul popup di tengah
 * dan perlu pilih nombor macam di godot termasuk untuk mask so tak perlu
 * drag kanan ke kiri sebab kadang saya tertekan" — DraggableNumber slider
 * diganti dengan butang klik yang buka popup di TENGAH skrin dengan grid
 * nombor 1–32 (macam Godot's Layer/Mask grid).
 *
 *   - kind="layer": pilih SATU nombor lapisan (objek berada di lapisan itu).
 *   - kind="mask" : pilih BERAPA-BANYAK lapisan (bitmask, nilai = Σ 2^(n-1));
 *                   quick "All"/"None" disediakan.
 *
 * Nilai disimpan dalam CollisionComponent.layer (1–32) / .mask (0–65535)
 * — diterjemah ke Box2D categoryBits/maskBits oleh physicsWorld.
 */
import React, { useEffect, useState } from "react";

const LAYER_COUNT = 32;

function bitValue(n: number): number {
  return 1 << (n - 1);
}

function describeMask(mask: number): string {
  if (mask === 0xffff) return "all layers";
  if (mask === 0) return "collides with nothing";
  const layers: number[] = [];
  for (let i = 1; i <= LAYER_COUNT; i++) if (mask & bitValue(i)) layers.push(i);
  if (layers.length === 0) return "—";
  if (layers.length <= 6) return `layers ${layers.join(", ")}`;
  return `layers ${layers.slice(0, 6).join(", ")} +${layers.length - 6} more`;
}

export function LayerMaskPicker({ kind, value, onChange }: {
  kind: "layer" | "mask";
  value: number;
  onChange: (v: number) => void;
}) {
  const [open, setOpen] = useState(false);

  // Escape menutup popup (klik latar belakang juga).
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const isMask = kind === "mask";
  const summary = isMask ? describeMask(value) : `layer ${value}`;

  const toggleLayer = (n: number) => {
    if (isMask) {
      onChange(value ^ bitValue(n));
    } else {
      onChange(n); // layer: single-select
      setOpen(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); setOpen(true); }}
        className="bg-[#1e1e1e] border border-[#3a3a3a] hover:border-[#4a90e2] rounded px-2 py-1 text-[10px] text-[#e0e0e0] text-left min-w-[110px]"
        title={isMask
          ? `mask bits = ${value} — click to pick layers`
          : `layer ${value} — click to pick`}
      >
        <span className="font-bold text-[#4a90e2]">{isMask ? `M ${value}` : `L ${value}`}</span>
        <span className="ml-1.5 text-[9px] text-[#888]">{summary}</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[2147483000] flex items-center justify-center bg-black/60"
          onClick={() => setOpen(false)}
        >
          <div
            className="bg-[#232323] border border-[#3a3a3a] rounded-lg shadow-2xl p-3 w-[340px] max-w-[92vw]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-baseline justify-between mb-1">
              <div className="text-[11px] font-bold text-[#e0e0e0]">
                {isMask ? "Collision Mask" : "Collision Layer"}
              </div>
              <div className="text-[9px] text-[#888] font-mono">{isMask ? `bits = ${value}` : `value = ${value}`}</div>
            </div>
            <div className="text-[9px] text-[#888] mb-2 leading-snug">
              {isMask
                ? "Layers this object COLLIDES with (tick all that apply)."
                : "The layer number this object BELONGS to."}
            </div>
            <div className="grid grid-cols-8 gap-1">
              {Array.from({ length: LAYER_COUNT }, (_, i) => i + 1).map((n) => {
                const on = isMask ? (value & bitValue(n)) !== 0 : value === n;
                return (
                  <button
                    key={n}
                    type="button"
                    onClick={() => toggleLayer(n)}
                    className={
                      "h-7 rounded text-[10px] font-bold border transition-colors " +
                      (on
                        ? "bg-[#4a90e2] border-[#4a90e2] text-white"
                        : "bg-[#1b1b1b] border-[#3a3a3a] text-[#aaa] hover:border-[#4a90e2]/60")
                    }
                  >
                    {n}
                  </button>
                );
              })}
            </div>
            {isMask && (
              <div className="flex items-center gap-1.5 mt-2">
                <button type="button" onClick={() => onChange(0xffff)} className="text-[9px] px-2 py-1 rounded bg-[#1b1b1b] border border-[#3a3a3a] text-[#ccc] hover:border-[#4a90e2]/60">All</button>
                <button type="button" onClick={() => onChange(0)} className="text-[9px] px-2 py-1 rounded bg-[#1b1b1b] border border-[#3a3a3a] text-[#ccc] hover:border-[#4a90e2]/60">None</button>
                <div className="flex-1" />
                <span className="text-[9px] text-[#888]">{describeMask(value)}</span>
              </div>
            )}
            <div className="flex justify-end mt-2">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-[10px] px-3 py-1 rounded bg-[#4a90e2] text-white font-bold hover:bg-[#5ea0ef]"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
