"use client";
/* eslint-disable */
/**
 * CustomColorPicker (v1.4.2) — pemilih warna ringan, reusable.
 *
 * v1.4.2 UPGRADE (permintaan user: "color wheel di scene create tak konsisten
 * dan ada bug"):
 *  1. Popup ColorPickerButton kini DROPDOWN BERJANGKAL di sebelah butang
 *     (portal ke document.body) — BUKAN lagi modal fullscreen bg-black/40
 *     yang menutup seluruh editor. Dev nampak objek berubah warna SECARA
 *     LANGSUNG semasa drag. Z-index portal 2000 — sentiasa di atas modal
 *     Game Settings (400) / overlay splash test (600).
 *  2. Drag SV/Hue/Alpha guna Pointer Capture yang BETUL (capture pada
 *     elemen handler + state ref + pointercancel) — stabil untuk mouse
 *     DAN sentuhan (dulu bergantung pada e.buttons/e.pressure yang rapuh
 *     pada sesetengah WebView Android).
 *  3. Aksen biru #4a90e2 (AI slop) dibuang — fokus/hover neutral kelabu.
 *  4. Saiz butang pencetus dikonsistenkan (swatch tetap 24×20 + label).
 *  5. Hex input menyokong 8 digit (alpha) bila showAlpha — dulu alpha
 *     hilang senyap bila commit.
 *  6. ESC / klik luar / scroll panel → popup tutup.
 *
 * Features:
 *  - Square SV (saturation/value) picker dengan hue strip di sisi
 *  - Hex input (3/6/8 digit) dengan validation
 *  - RGB (+A) inputs
 *  - Alpha slider (optional)
 *  - 16 preset swatches (clickable)
 *  - Recent colors (8, stored dalam localStorage)
 */

import React, { useState, useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { Pipette } from "lucide-react";

interface Props {
  color: string;
  onChange: (hex: string) => void;
  showAlpha?: boolean;
  showRecent?: boolean;
}

const PRESETS = [
  "#000000", "#ffffff", "#808080", "#c0c0c0",
  "#ff0000", "#00ff00", "#0000ff", "#ffff00",
  "#ff00ff", "#00ffff", "#ff8800", "#88ff00",
  "#00ff88", "#0088ff", "#8800ff", "#ff0088",
];

const RECENT_KEY = "colorpicker_recent";
const MAX_RECENT = 8;

/** Anggaran saiz popup untuk pengiraan jangkal (flip atas/bawah). */
const POPUP_W = 236;
const POPUP_H = 470;

function hexToRgb(hex: string | undefined | null): {r: number, g: number, b: number, a: number} {
  // Guard: sprite components created from an image may not carry a color yet.
  // Never crash on undefined/invalid values — fall back to black.
  if (!hex || typeof hex !== "string") return { r: 0, g: 0, b: 0, a: 255 };
  let h = hex.replace("#", "");
  let r = 0, g = 0, b = 0, a = 255;
  if (h.length === 3) {
    r = parseInt(h[0] + h[0], 16);
    g = parseInt(h[1] + h[1], 16);
    b = parseInt(h[2] + h[2], 16);
  } else if (h.length === 6) {
    r = parseInt(h.slice(0, 2), 16);
    g = parseInt(h.slice(2, 4), 16);
    b = parseInt(h.slice(4, 6), 16);
  } else if (h.length === 8) {
    r = parseInt(h.slice(0, 2), 16);
    g = parseInt(h.slice(2, 4), 16);
    b = parseInt(h.slice(4, 6), 16);
    a = parseInt(h.slice(6, 8), 16);
  }
  // Guard NaN (parsing gagal) — jangan biarkan NaN merosakkan hex output.
  if (Number.isNaN(r)) r = 0;
  if (Number.isNaN(g)) g = 0;
  if (Number.isNaN(b)) b = 0;
  if (Number.isNaN(a)) a = 255;
  return {r, g, b, a};
}

function rgbToHex(r: number, g: number, b: number, a: number = 255): string {
  const toHex = (x: number) => (Number.isFinite(x) ? Math.max(0, Math.min(255, Math.round(x))) : 0).toString(16).padStart(2, "0");
  const base = `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  return a < 255 ? `${base}${toHex(a)}` : base;
}

function rgbToHsv(r: number, g: number, b: number): {h: number, s: number, v: number} {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : d / max;
  const v = max;
  return {h, s, v};
}

function hsvToRgb(h: number, s: number, v: number): {r: number, g: number, b: number} {
  const c = v * s;
  const x = c * (1 - Math.abs((h / 60) % 2 - 1));
  const m = v - c;
  let r = 0, g = 0, b = 0;
  if (h < 60) { r = c; g = x; b = 0; }
  else if (h < 120) { r = x; g = c; b = 0; }
  else if (h < 180) { r = 0; g = c; b = x; }
  else if (h < 240) { r = 0; g = x; b = c; }
  else if (h < 300) { r = x; g = 0; b = c; }
  else { r = c; g = 0; b = x; }
  return {r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255};
}

function getRecentColors(): string[] {
  try {
    const stored = localStorage.getItem(RECENT_KEY);
    return stored ? JSON.parse(stored) : [];
  } catch { return []; }
}

function addRecentColor(hex: string) {
  try {
    let recent = getRecentColors().filter(c => c !== hex);
    recent.unshift(hex);
    if (recent.length > MAX_RECENT) recent = recent.slice(0, MAX_RECENT);
    localStorage.setItem(RECENT_KEY, JSON.stringify(recent));
  } catch {}
}

type DragKind = "sv" | "hue" | "alpha" | null;

export function CustomColorPicker({ color, onChange, showAlpha = false, showRecent = true }: Props) {
  const initial = hexToRgb(color);
  const initialHsv = rgbToHsv(initial.r, initial.g, initial.b);

  const [h, setH] = useState(initialHsv.h);
  const [s, setS] = useState(initialHsv.s);
  const [v, setV] = useState(initialHsv.v);
  const [alpha, setAlpha] = useState(initial.a / 255);
  const hexLen = showAlpha ? 8 : 6;
  const [hexInput, setHexInput] = useState((typeof color === "string" ? color : "#000000").replace("#", "").toLowerCase().slice(0, hexLen));
  const [recent, setRecent] = useState<string[]>([]);

  // SV picker refs
  const svRef = useRef<HTMLDivElement>(null);
  const hueRef = useRef<HTMLDivElement>(null);
  const alphaRef = useRef<HTMLDivElement>(null);

  // Drag state ref — kaedah robust (bukan sniffing e.buttons/e.pressure).
  const dragRef = useRef<DragKind>(null);

  // Load recent colors on mount
  useEffect(() => {
    setRecent(getRecentColors());
  }, []);

  // Sync dari external color change (e.g., preset click)
  useEffect(() => {
    const rgb = hexToRgb(color);
    const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
    if (Math.abs(hsv.h - h) > 0.5) setH(hsv.h);
    if (Math.abs(hsv.s - s) > 0.001) setS(hsv.s);
    if (Math.abs(hsv.v - v) > 0.001) setV(hsv.v);
    if (Math.abs(rgb.a / 255 - alpha) > 0.001) setAlpha(rgb.a / 255);
    setHexInput((typeof color === "string" ? color : "#000000").replace("#", "").toLowerCase().slice(0, hexLen));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [color, hexLen]);

  // Commit color change
  const commit = useCallback((nh: number, ns: number, nv: number, na: number) => {
    const rgb = hsvToRgb(nh, ns, nv);
    const hex = rgbToHex(rgb.r, rgb.g, rgb.b, na * 255);
    onChange(hex);
  }, [onChange]);

  // ---- Handler drag (posisi dikira dari event, dragRef menentukan aktif) ----
  const computeSv = (e: React.PointerEvent) => {
    const el = svRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const ns = x;
    const nv = 1 - y;
    setS(ns);
    setV(nv);
    commit(h, ns, nv, alpha);
  };
  const computeHue = (e: React.PointerEvent) => {
    const el = hueRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const nh = y * 360;
    setH(nh);
    commit(nh, s, v, alpha);
  };
  const computeAlpha = (e: React.PointerEvent) => {
    const el = alphaRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const na = 1 - y;
    setAlpha(na);
    if (showAlpha) commit(h, s, v, na);
  };

  // Pointer down — capture pada ELEMEN HANDLER (currentTarget), bukan e.target,
  // supaya drag kekal terjejak walau pointer keluar dari elemen/child.
  const startDrag = (kind: DragKind, e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch {}
    dragRef.current = kind;
    if (kind === "sv") computeSv(e);
    else if (kind === "hue") computeHue(e);
    else if (kind === "alpha") computeAlpha(e);
  };
  const moveDrag = (kind: DragKind, e: React.PointerEvent) => {
    if (dragRef.current !== kind) return;
    e.preventDefault();
    if (kind === "sv") computeSv(e);
    else if (kind === "hue") computeHue(e);
    else if (kind === "alpha") computeAlpha(e);
  };
  const endDrag = (kind: DragKind, e: React.PointerEvent) => {
    if (dragRef.current !== kind) return;
    dragRef.current = null;
    try { (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId); } catch {}
  };

  // Hex input commit
  const handleHexCommit = () => {
    let cleaned = hexInput.replace(/[^0-9a-fA-F]/g, "");
    if (cleaned.length === 3) {
      cleaned = cleaned[0] + cleaned[0] + cleaned[1] + cleaned[1] + cleaned[2] + cleaned[2];
    }
    if (cleaned.length === 6 || (showAlpha && cleaned.length === 8)) {
      const rgb = hexToRgb("#" + cleaned);
      const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
      setH(hsv.h); setS(hsv.s); setV(hsv.v);
      if (showAlpha) setAlpha(rgb.a / 255);
      const hex = "#" + cleaned.toLowerCase();
      setHexInput(hex.replace("#", ""));
      onChange(hex);
      addRecentColor(hex);
      setRecent(getRecentColors());
    } else {
      setHexInput((typeof color === "string" ? color : "#000000").replace("#", "").toLowerCase().slice(0, hexLen));
    }
  };

  // RGB input commit
  const handleRgbChange = (channel: "r" | "g" | "b", value: number) => {
    const rgb = hexToRgb(color);
    rgb[channel] = Math.max(0, Math.min(255, value));
    const newHex = rgbToHex(rgb.r, rgb.g, rgb.b, rgb.a);
    const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
    setH(hsv.h); setS(hsv.s); setV(hsv.v);
    onChange(newHex);
  };

  // Preset / recent click
  const handlePreset = (preset: string) => {
    const rgb = hexToRgb(preset);
    const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
    setH(hsv.h); setS(hsv.s); setV(hsv.v);
    if (showAlpha) setAlpha(rgb.a / 255);
    onChange(preset);
    addRecentColor(preset);
    setRecent(getRecentColors());
  };

  // Current hue color (untuk background SV picker)
  const hueColor = (() => {
    const rgb = hsvToRgb(h, 1, 1);
    return `rgb(${Math.round(rgb.r)}, ${Math.round(rgb.g)}, ${Math.round(rgb.b)})`;
  })();

  // Current color preview
  const currentRgb = hsvToRgb(h, s, v);
  const currentColorNoAlpha = rgbToHex(currentRgb.r, currentRgb.g, currentRgb.b);
  const currentColorFull = showAlpha
    ? rgbToHex(currentRgb.r, currentRgb.g, currentRgb.b, alpha * 255)
    : currentColorNoAlpha;

  const inputCls = "bg-[#1a1a1a] border border-[#3a3a3a] text-[#ccc] rounded outline-none focus:border-[#777]";

  return (
    <div className="w-56 bg-[#222] text-[#ccc] p-3 rounded-lg space-y-2 font-sans select-none">
      {/* SV picker + Hue strip */}
      <div className="flex gap-2">
        {/* SV square */}
        <div
          ref={svRef}
          onPointerDown={(e) => startDrag("sv", e)}
          onPointerMove={(e) => moveDrag("sv", e)}
          onPointerUp={(e) => endDrag("sv", e)}
          onPointerCancel={(e) => endDrag("sv", e)}
          onLostPointerCapture={(e) => { if (dragRef.current === "sv") dragRef.current = null; }}
          className="relative w-40 h-32 rounded cursor-crosshair touch-none overflow-hidden border border-[#3a3a3a]"
          style={{
            background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, ${hueColor})`,
          }}
        >
          {/* SV indicator */}
          <div
            className="absolute w-3 h-3 rounded-full border-2 border-white pointer-events-none -translate-x-1/2 -translate-y-1/2"
            style={{
              left: `${s * 100}%`,
              top: `${(1 - v) * 100}%`,
              boxShadow: "0 0 0 1px #000",
            }}
          />
        </div>

        {/* Hue + Alpha strips (vertical) */}
        <div className="flex flex-col gap-1 w-5">
          {/* Hue strip */}
          <div
            ref={hueRef}
            onPointerDown={(e) => startDrag("hue", e)}
            onPointerMove={(e) => moveDrag("hue", e)}
            onPointerUp={(e) => endDrag("hue", e)}
            onPointerCancel={(e) => endDrag("hue", e)}
            onLostPointerCapture={() => { if (dragRef.current === "hue") dragRef.current = null; }}
            className="relative flex-1 rounded cursor-pointer touch-none overflow-hidden border border-[#3a3a3a]"
            style={{
              background: "linear-gradient(to bottom, #f00 0%, #ff0 17%, #0f0 33%, #0ff 50%, #00f 67%, #f0f 83%, #f00 100%)",
            }}
          >
            <div
              className="absolute w-full h-1.5 bg-white border border-[#000] pointer-events-none -translate-y-1/2 rounded-full"
              style={{ top: `${(h / 360) * 100}%` }}
            />
          </div>

          {/* Alpha strip */}
          {showAlpha && (
            <div
              ref={alphaRef}
              onPointerDown={(e) => startDrag("alpha", e)}
              onPointerMove={(e) => moveDrag("alpha", e)}
              onPointerUp={(e) => endDrag("alpha", e)}
              onPointerCancel={(e) => endDrag("alpha", e)}
              onLostPointerCapture={() => { if (dragRef.current === "alpha") dragRef.current = null; }}
              className="relative h-8 rounded cursor-pointer touch-none overflow-hidden border border-[#3a3a3a]"
              style={{
                background: `linear-gradient(to bottom, ${currentColorNoAlpha}, transparent),
                             repeating-conic-gradient(#555 0% 25%, #777 0% 50%) 50% / 6px 6px`,
              }}
            >
              <div
                className="absolute w-full h-1.5 bg-white border border-[#000] pointer-events-none -translate-y-1/2 rounded-full"
                style={{ top: `${(1 - alpha) * 100}%` }}
              />
            </div>
          )}
        </div>
      </div>

      {/* Hex + preview */}
      <div className="flex items-center gap-2">
        <div
          className="w-9 h-7 rounded border border-[#3a3a3a] shrink-0"
          style={{
            backgroundColor: currentColorFull,
            backgroundImage: showAlpha
              ? "repeating-conic-gradient(#555 0% 25%, #777 0% 50%) 0 0 / 6px 6px"
              : undefined,
          }}
        />
        <div className="flex items-center gap-1 flex-1">
          <span className="text-[10px] text-[#888]">#</span>
          <input
            type="text"
            value={hexInput}
            onChange={(e) => setHexInput(e.target.value.replace(/[^0-9a-fA-F]/g, "").slice(0, hexLen))}
            onBlur={handleHexCommit}
            onKeyDown={(e) => { if (e.key === "Enter") handleHexCommit(); }}
            className={inputCls + " text-[11px] px-2 py-1 w-full font-mono"}
            placeholder={showAlpha ? "ffffffff" : "ffffff"}
          />
        </div>
      </div>

      {/* RGB inputs */}
      <div className="flex gap-1">
        {(["r", "g", "b"] as const).map((ch) => {
          const rgb = hexToRgb(color);
          return (
            <div key={ch} className="flex-1 flex flex-col items-center">
              <span className="text-[9px] text-[#888] uppercase mb-0.5">{ch}</span>
              <input
                type="number"
                min={0}
                max={255}
                value={rgb[ch]}
                onChange={(e) => handleRgbChange(ch, Number(e.target.value))}
                className={inputCls + " text-[10px] px-1 py-0.5 w-full text-center"}
              />
            </div>
          );
        })}
        {showAlpha && (
          <div className="flex-1 flex flex-col items-center">
            <span className="text-[9px] text-[#888] uppercase mb-0.5">A</span>
            <input
              type="number"
              min={0}
              max={100}
              value={Math.round(alpha * 100)}
              onChange={(e) => {
                const na = Math.max(0, Math.min(1, Number(e.target.value) / 100));
                setAlpha(na);
                commit(h, s, v, na);
              }}
              className={inputCls + " text-[10px] px-1 py-0.5 w-full text-center"}
            />
          </div>
        )}
      </div>

      {/* Presets */}
      <div>
        <div className="text-[9px] text-[#888] uppercase mb-1">Presets</div>
        <div className="grid grid-cols-8 gap-1">
          {PRESETS.map((p) => (
            <button
              key={p}
              onClick={() => handlePreset(p)}
              className="w-5 h-5 rounded border border-[#3a3a3a] hover:border-[#999] transition-colors"
              style={{ backgroundColor: p }}
              title={p}
              type="button"
            />
          ))}
        </div>
      </div>

      {/* Recent */}
      {showRecent && recent.length > 0 && (
        <div>
          <div className="text-[9px] text-[#888] uppercase mb-1">Recent</div>
          <div className="grid grid-cols-8 gap-1">
            {recent.map((p, i) => (
              <button
                key={i}
                onClick={() => handlePreset(p)}
                className="w-5 h-5 rounded border border-[#3a3a3a] hover:border-[#999] transition-colors"
                style={{ backgroundColor: p }}
                title={p}
                type="button"
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * ColorWheelPicker (v1.4.3) — pemilih warna gaya SOFTWARE LUKISAN STANDARD
 * (Krita / Photoshop / Clip Studio): roda HUE BULAT (canvas, dilukis SEKALI
 * sahaja — bukan redraw 40k pixel setiap drag macam ColorWheel lama
 * DrawingEditor yang lag) + petak SV terbenam dalam roda + EYEDROPPER
 * (EyeDropper API bila tersedia) + hex/RGB input + alpha + presets + recent.
 *
 * Dipakai oleh DrawingEditor (scene melukis) — popup berjangkal sebelah
 * sidebar, konsisten dengan popup brush size. Drag guna Pointer Capture
 * yang betul (stabil mouse DAN sentuhan) — pattern sama dengan
 * CustomColorPicker di atas.
 */
export function ColorWheelPicker({ color, onChange, showAlpha = false, showRecent = true }: Props) {
  const initial = hexToRgb(color);
  const initialHsv = rgbToHsv(initial.r, initial.g, initial.b);

  const [h, setH] = useState(initialHsv.h);
  const [s, setS] = useState(initialHsv.s);
  const [v, setV] = useState(initialHsv.v);
  const [alpha, setAlpha] = useState(initial.a / 255);
  const hexLen = showAlpha ? 8 : 6;
  const [hexInput, setHexInput] = useState((typeof color === "string" ? color : "#000000").replace("#", "").toLowerCase().slice(0, hexLen));
  const [recent, setRecent] = useState<string[]>([]);
  const [hasDropper, setHasDropper] = useState(false);

  const wheelRef = useRef<HTMLDivElement>(null);   // kotak roda (untuk drag hue)
  const svRef = useRef<HTMLDivElement>(null);
  const alphaRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<"ring" | "sv" | "alpha" | null>(null);

  // Geometri roda: ring luar R, tebal RING_W, petak SV terbenam di tengah.
  const WHEEL = 176;
  const RING_W = 16;
  const R_OUT = WHEEL / 2 - 2;
  const R_IN = R_OUT - RING_W;
  const SQ = 92; // 46*√2 ≈ 65 < R_IN=70 — sudut petak dalam roda

  useEffect(() => { setRecent(getRecentColors()); }, []);
  // EyeDropper API — Chrome/Edge/Android WebView moden; sembunyi kalau tiada.
  useEffect(() => { setHasDropper(typeof (window as unknown as { EyeDropper?: unknown }).EyeDropper === "function"); }, []);

  // Lukis ring hue SEKALI pada mount (2× untuk skrin retina) — hue statik,
  // indikator digerakkan dengan CSS sahaja (tiada redraw semasa drag).
  useEffect(() => {
    const c = ringRef.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const size = WHEEL * 2;
    c.width = size;
    c.height = size;
    const img = ctx.createImageData(size, size);
    const data = img.data;
    const cx = size / 2, cy = size / 2;
    const rOut = R_OUT * 2, rIn = R_IN * 2;
    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        const dx = px - cx, dy = py - cy;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < rIn || dist > rOut) continue;
        // Anti-alias halus di dua tepi ring
        let a = 255;
        if (dist > rOut - 1.5) a = Math.round(255 * (rOut - dist) / 1.5);
        else if (dist < rIn + 1.5) a = Math.round(255 * (dist - rIn) / 1.5);
        const hue = (Math.atan2(dx, -dy) * 180 / Math.PI + 360) % 360; // 0° = ATAS (merah), ikut jam
        const rgb = hsvToRgb(hue, 1, 1);
        const idx = (py * size + px) * 4;
        data[idx] = Math.round(rgb.r);
        data[idx + 1] = Math.round(rgb.g);
        data[idx + 2] = Math.round(rgb.b);
        data[idx + 3] = a;
      }
    }
    ctx.putImageData(img, 0, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync dari external color change (preset / eyedropper / RGB input).
  useEffect(() => {
    const rgb = hexToRgb(color);
    const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
    if (Math.abs(hsv.h - h) > 0.5) setH(hsv.h);
    if (Math.abs(hsv.s - s) > 0.001) setS(hsv.s);
    if (Math.abs(hsv.v - v) > 0.001) setV(hsv.v);
    if (Math.abs(rgb.a / 255 - alpha) > 0.001) setAlpha(rgb.a / 255);
    setHexInput((typeof color === "string" ? color : "#000000").replace("#", "").toLowerCase().slice(0, hexLen));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [color, hexLen]);

  const commit = useCallback((nh: number, ns: number, nv: number, na: number) => {
    const rgb = hsvToRgb(nh, ns, nv);
    onChange(rgbToHex(rgb.r, rgb.g, rgb.b, na * 255));
  }, [onChange]);

  // ---- Drag handlers (Pointer Capture + dragRef — stabil mouse & sentuh) ----
  const computeRing = (e: React.PointerEvent) => {
    const el = wheelRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const dx = e.clientX - (rect.left + rect.width / 2);
    const dy = e.clientY - (rect.top + rect.height / 2);
    const nh = (Math.atan2(dx, -dy) * 180 / Math.PI + 360) % 360;
    setH(nh);
    commit(nh, s, v, alpha);
  };
  const computeSv = (e: React.PointerEvent) => {
    const el = svRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    setS(x); setV(1 - y);
    commit(h, x, 1 - y, alpha);
  };
  const computeAlpha = (e: React.PointerEvent) => {
    const el = alphaRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    setAlpha(1 - x);
    if (showAlpha) commit(h, s, v, 1 - x);
  };
  const startDrag = (kind: "ring" | "sv" | "alpha", e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch {}
    dragRef.current = kind;
    if (kind === "ring") computeRing(e);
    else if (kind === "sv") computeSv(e);
    else computeAlpha(e);
  };
  const moveDrag = (kind: "ring" | "sv" | "alpha", e: React.PointerEvent) => {
    if (dragRef.current !== kind) return;
    e.preventDefault();
    if (kind === "ring") computeRing(e);
    else if (kind === "sv") computeSv(e);
    else computeAlpha(e);
  };
  const endDrag = (kind: "ring" | "sv" | "alpha", e: React.PointerEvent) => {
    if (dragRef.current !== kind) return;
    dragRef.current = null;
    try { (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId); } catch {}
  };

  const handleHexCommit = () => {
    let cleaned = hexInput.replace(/[^0-9a-fA-F]/g, "");
    if (cleaned.length === 3) cleaned = cleaned[0] + cleaned[0] + cleaned[1] + cleaned[1] + cleaned[2] + cleaned[2];
    if (cleaned.length === 6 || (showAlpha && cleaned.length === 8)) {
      const rgb = hexToRgb("#" + cleaned);
      const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
      setH(hsv.h); setS(hsv.s); setV(hsv.v);
      if (showAlpha) setAlpha(rgb.a / 255);
      const hex = "#" + cleaned.toLowerCase();
      setHexInput(hex.replace("#", ""));
      onChange(hex);
      addRecentColor(hex);
      setRecent(getRecentColors());
    } else {
      setHexInput((typeof color === "string" ? color : "#000000").replace("#", "").toLowerCase().slice(0, hexLen));
    }
  };
  const handleRgbChange = (channel: "r" | "g" | "b", value: number) => {
    const rgb = hexToRgb(color);
    rgb[channel] = Math.max(0, Math.min(255, value));
    const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
    setH(hsv.h); setS(hsv.s); setV(hsv.v);
    onChange(rgbToHex(rgb.r, rgb.g, rgb.b, rgb.a));
  };
  const handlePreset = (preset: string) => {
    const rgb = hexToRgb(preset);
    const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
    setH(hsv.h); setS(hsv.s); setV(hsv.v);
    if (showAlpha) setAlpha(rgb.a / 255);
    onChange(preset);
    addRecentColor(preset);
    setRecent(getRecentColors());
  };
  const pickFromScreen = async () => {
    try {
      const ED = (window as unknown as { EyeDropper?: { new(): { open(): Promise<{ sRGBHex: string }> } } }).EyeDropper;
      if (!ED) return;
      const res = await new ED().open();
      handlePreset(res.sRGBHex);
    } catch { /* user batal */ }
  };

  const hueColor = (() => {
    const rgb = hsvToRgb(h, 1, 1);
    return `rgb(${Math.round(rgb.r)}, ${Math.round(rgb.g)}, ${Math.round(rgb.b)})`;
  })();
  const currentRgb = hsvToRgb(h, s, v);
  const currentColorNoAlpha = rgbToHex(currentRgb.r, currentRgb.g, currentRgb.b);
  const currentColorFull = showAlpha
    ? rgbToHex(currentRgb.r, currentRgb.g, currentRgb.b, alpha * 255)
    : currentColorNoAlpha;

  // Indikator ring: 0° di ATAS, ikut jam — standard software lukisan.
  const ringAngle = (h * Math.PI) / 180;
  const ringR = (R_IN + R_OUT) / 2;
  const indX = WHEEL / 2 + Math.sin(ringAngle) * ringR;
  const indY = WHEEL / 2 - Math.cos(ringAngle) * ringR;

  const inputCls = "bg-[#1a1a1a] border border-[#3a3a3a] text-[#ccc] rounded outline-none focus:border-[#777]";

  return (
    <div className="w-56 bg-[#222] text-[#ccc] p-3 rounded-lg space-y-2 font-sans select-none">
      {/* Roda hue + petak SV terbenam */}
      <div
        ref={wheelRef}
        className="relative mx-auto cursor-crosshair touch-none"
        style={{ width: WHEEL, height: WHEEL }}
        onPointerDown={(e) => startDrag("ring", e)}
        onPointerMove={(e) => moveDrag("ring", e)}
        onPointerUp={(e) => endDrag("ring", e)}
        onPointerCancel={(e) => endDrag("ring", e)}
        onLostPointerCapture={() => { if (dragRef.current === "ring") dragRef.current = null; }}
      >
        <canvas
          ref={ringRef}
          className="absolute inset-0 pointer-events-none"
          style={{ width: WHEEL, height: WHEEL }}
        />
        {/* Petak SV terbenam dalam roda */}
        <div
          ref={svRef}
          onPointerDown={(e) => startDrag("sv", e)}
          onPointerMove={(e) => moveDrag("sv", e)}
          onPointerUp={(e) => endDrag("sv", e)}
          onPointerCancel={(e) => endDrag("sv", e)}
          onLostPointerCapture={() => { if (dragRef.current === "sv") dragRef.current = null; }}
          className="absolute cursor-crosshair touch-none overflow-hidden rounded-[3px] border border-[#3a3a3a]"
          style={{
            width: SQ, height: SQ,
            left: (WHEEL - SQ) / 2, top: (WHEEL - SQ) / 2,
            background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, ${hueColor})`,
          }}
        >
          <div
            className="absolute w-3 h-3 rounded-full border-2 border-white pointer-events-none -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${s * 100}%`, top: `${(1 - v) * 100}%`, boxShadow: "0 0 0 1px #000" }}
          />
        </div>
        {/* Indikator ring hue */}
        <div
          className="absolute w-3.5 h-3.5 rounded-full border-2 border-white pointer-events-none -translate-x-1/2 -translate-y-1/2"
          style={{ left: indX, top: indY, backgroundColor: hueColor, boxShadow: "0 0 0 1px #000" }}
        />
      </div>

      {/* Alpha strip (mendatar, gaya standard) */}
      {showAlpha && (
        <div
          ref={alphaRef}
          onPointerDown={(e) => startDrag("alpha", e)}
          onPointerMove={(e) => moveDrag("alpha", e)}
          onPointerUp={(e) => endDrag("alpha", e)}
          onPointerCancel={(e) => endDrag("alpha", e)}
          onLostPointerCapture={() => { if (dragRef.current === "alpha") dragRef.current = null; }}
          className="relative h-3 rounded-full cursor-pointer touch-none overflow-hidden border border-[#3a3a3a]"
          style={{
            background: `linear-gradient(to right, transparent, ${currentColorNoAlpha}),
                         repeating-conic-gradient(#555 0% 25%, #777 0% 50%) 50% / 8px 8px`,
          }}
        >
          <div
            className="absolute w-1.5 h-full bg-white border border-[#000] pointer-events-none -translate-x-1/2 rounded-full"
            style={{ left: `${alpha * 100}%` }}
          />
        </div>
      )}

      {/* Eyedropper + hex + preview */}
      <div className="flex items-center gap-1.5">
        {hasDropper && (
          <button
            onClick={pickFromScreen}
            className="shrink-0 p-1.5 rounded border border-[#3a3a3a] bg-[#1a1a1a] text-[#aaa] hover:text-white hover:border-[#777] transition-colors"
            title="Pick color from screen"
            type="button"
          >
            <Pipette size={13} />
          </button>
        )}
        <div
          className="w-9 h-7 rounded border border-[#3a3a3a] shrink-0"
          style={{
            backgroundColor: currentColorFull,
            backgroundImage: showAlpha
              ? "repeating-conic-gradient(#555 0% 25%, #777 0% 50%) 0 0 / 6px 6px"
              : undefined,
          }}
        />
        <div className="flex items-center gap-1 flex-1">
          <span className="text-[10px] text-[#888]">#</span>
          <input
            type="text"
            value={hexInput}
            onChange={(e) => setHexInput(e.target.value.replace(/[^0-9a-fA-F]/g, "").slice(0, hexLen))}
            onBlur={handleHexCommit}
            onKeyDown={(e) => { if (e.key === "Enter") handleHexCommit(); }}
            className={inputCls + " text-[11px] px-2 py-1 w-full font-mono"}
            placeholder={showAlpha ? "ffffffff" : "ffffff"}
          />
        </div>
      </div>

      {/* RGB (+A) inputs */}
      <div className="flex gap-1">
        {(["r", "g", "b"] as const).map((ch) => {
          const rgb = hexToRgb(color);
          return (
            <div key={ch} className="flex-1 flex flex-col items-center">
              <span className="text-[9px] text-[#888] uppercase mb-0.5">{ch}</span>
              <input
                type="number"
                min={0}
                max={255}
                value={rgb[ch]}
                onChange={(e) => handleRgbChange(ch, Number(e.target.value))}
                className={inputCls + " text-[10px] px-1 py-0.5 w-full text-center"}
              />
            </div>
          );
        })}
        {showAlpha && (
          <div className="flex-1 flex flex-col items-center">
            <span className="text-[9px] text-[#888] uppercase mb-0.5">A</span>
            <input
              type="number"
              min={0}
              max={100}
              value={Math.round(alpha * 100)}
              onChange={(e) => {
                const na = Math.max(0, Math.min(1, Number(e.target.value) / 100));
                setAlpha(na);
                commit(h, s, v, na);
              }}
              className={inputCls + " text-[10px] px-1 py-0.5 w-full text-center"}
            />
          </div>
        )}
      </div>

      {/* Presets */}
      <div>
        <div className="text-[9px] text-[#888] uppercase mb-1">Presets</div>
        <div className="grid grid-cols-8 gap-1">
          {PRESETS.map((p) => (
            <button
              key={p}
              onClick={() => handlePreset(p)}
              className="w-5 h-5 rounded border border-[#3a3a3a] hover:border-[#999] transition-colors"
              style={{ backgroundColor: p }}
              title={p}
              type="button"
            />
          ))}
        </div>
      </div>

      {/* Recent */}
      {showRecent && recent.length > 0 && (
        <div>
          <div className="text-[9px] text-[#888] uppercase mb-1">Recent</div>
          <div className="grid grid-cols-8 gap-1">
            {recent.map((p, i) => (
              <button
                key={i}
                onClick={() => handlePreset(p)}
                className="w-5 h-5 rounded border border-[#3a3a3a] hover:border-[#999] transition-colors"
                style={{ backgroundColor: p }}
                title={p}
                type="button"
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * ColorPickerButton (v1.4.2) — butang swatch + DROPDOWN BERJANGKAL.
 *
 * v1.4.2: popup bukan lagi modal fullscreen (bg-black/40) — kini dropdown
 * kecil berjangkal di sebelah butang, di-PORTAL ke document.body dengan
 * z-index 2000 supaya sentiasa di atas mana-mana modal/panel engine.
 * Dev nampak objek berubah warna secara langsung semasa memilih.
 * Tutup: klik luar / ESC / scroll mana-mana container / butang x.
 */
interface BtnProps {
  color: string;
  onChange: (hex: string) => void;
  showAlpha?: boolean;
  label?: string;
  className?: string;
  buttonClassName?: string;
}

export function ColorPickerButton({ color, onChange, showAlpha = false, label, className = "", buttonClassName = "" }: BtnProps) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLDivElement>(null);
  // Portal pop-up dikekalkan dalam viewport, termasuk semasa inspector scroll.
  const [pos, setPos] = useState<{ left: number; top: number; maxHeight: number } | null>(null);

  const calculatePosition = () => {
    const rect = btnRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const viewport = window.visualViewport;
    const vw = Math.max(1, Math.floor(viewport?.width || window.innerWidth));
    const vh = Math.max(1, Math.floor(viewport?.height || window.innerHeight));
    const maxHeight = Math.max(100, Math.min(POPUP_H, vh - 16));
    const popupWidth = Math.min(POPUP_W, Math.max(100, vw - 16));
    const left = Math.min(Math.max(8, rect.left), Math.max(8, vw - popupWidth - 8));
    const spaceBelow = vh - rect.bottom - 8;
    const spaceAbove = rect.top - 8;
    const below = spaceBelow >= maxHeight || spaceBelow >= spaceAbove;
    const top = below
      ? Math.min(Math.max(8, rect.bottom + 6), vh - maxHeight - 8)
      : Math.min(Math.max(8, rect.top - maxHeight - 6), vh - maxHeight - 8);
    return { left, top, maxHeight };
  };

  const openPopup = () => {
    setPos(calculatePosition());
    setOpen(true);
  };

  // Reposition the portal during nested-panel or device viewport scrolling.
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    const reposition = () => {
      const rect = btnRef.current?.getBoundingClientRect();
      const vh = window.visualViewport?.height || window.innerHeight;
      if (!rect || rect.bottom < 0 || rect.top > vh) { setOpen(false); return; }
      setPos(calculatePosition());
    };
    window.addEventListener("keydown", esc);
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    window.visualViewport?.addEventListener("resize", reposition);
    window.visualViewport?.addEventListener("scroll", reposition);
    return () => {
      window.removeEventListener("keydown", esc);
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
      window.visualViewport?.removeEventListener("resize", reposition);
      window.visualViewport?.removeEventListener("scroll", reposition);
    };
  }, [open]);

  const hasColor = typeof color === "string" && color.length > 0;
  const isAlpha = hasColor && color.replace("#", "").length === 8 && color.replace("#", "").slice(6, 8).toLowerCase() !== "ff";

  const popup = open ? createPortal(
    <>
      {/* Pemegang klik luar — TRANSPARAN (bukan bg-black/40): editor kekal nampak */}
      <div
        className="fixed inset-0 z-[1990]"
        onPointerDown={() => setOpen(false)}
        onContextMenu={(e) => e.preventDefault()}
      />
      <div
        className="fixed z-[2000]"
        style={{
          left: pos ? pos.left : 0,
          top: pos ? pos.top : 8,
          width: `min(${POPUP_W}px, calc(100vw - 16px))`,
          maxHeight: pos ? pos.maxHeight : "calc(100dvh - 16px)",
          overflowY: "auto",
          overscrollBehavior: "contain",
        }}
      >
        <div className="bg-[#2a2a2a] rounded-lg border border-[#3a3a3a] shadow-2xl overflow-hidden">
          <div className="flex justify-between items-center px-2 pt-1.5">
            <span className="text-[9px] text-[#888] uppercase tracking-wider">{label || "Color"}</span>
            <button
              onClick={() => setOpen(false)}
              className="text-[#888] hover:text-white text-[11px] leading-none px-1 py-0.5"
              type="button"
              title="Close"
            >x</button>
          </div>
          <div className="p-1.5">
            <CustomColorPicker
              color={color}
              onChange={onChange}
              showAlpha={showAlpha}
            />
          </div>
        </div>
      </div>
    </>,
    document.body
  ) : null;

  return (
    <div className={`relative inline-block ${className}`} ref={btnRef}>
      <button
        onClick={(e) => { e.stopPropagation(); open ? setOpen(false) : openPopup(); }}
        className={`inline-flex items-center gap-1.5 px-1.5 py-1 rounded border border-[#3a3a3a] bg-[#242424] hover:bg-[#2e2e2e] transition-colors ${buttonClassName}`}
        title={label || "Pick color"}
        type="button"
      >
        <span
          className="block w-6 h-5 rounded-[3px] border border-[#5a5a5a] shrink-0"
          style={{
            backgroundColor: hasColor ? color : "transparent",
            backgroundImage: (showAlpha || isAlpha || !hasColor)
              ? "repeating-conic-gradient(#555 0% 25%, #777 0% 50%) 0 0 / 6px 6px"
              : undefined,
          }}
        />
        {label && <span className="text-[10px] text-[#ccc] whitespace-nowrap">{label}</span>}
      </button>
      {popup}
    </div>
  );
}
