"use client";
/* eslint-disable */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { X, Scissors, Check, Play, Pause, Sparkles, Minus } from "lucide-react";
import type { SpriteSheetFrameRect, SheetCutterParams } from "@/lib/types";
import { SheetFrameView, useImageSize } from "./SheetFrameView";

type ImageAsset = { id: string; name: string; url: string };

type Props = {
  open: boolean;
  onClose: () => void;
  assets: ImageAsset[];
  onCreate: (clip: {
    name: string;
    sheetAssetId: string;
    sheetFrames: SpriteSheetFrameRect[];
    fps: number;
    loop: boolean;
    /** Cutter settings — disimpan dalam clip supaya Re-cut restore semua. */
    cutter: SheetCutterParams;
  }) => void;
  /** Pra-pilih asset (guna bila "Re-cut" dari clip sedia ada). */
  initialAssetId?: string | null;
  defaultName?: string;
  /** Restore penuh settings bila buka untuk Re-cut clip sedia ada. */
  initialCutter?: SheetCutterParams | null;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

function NumField({
  label,
  value,
  onChange,
  min = 0,
  max = 9999,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
}) {
  // Simpan teks mentah SEMASA taip supaya field tak "paksa jadi 1" bila
  // user padam/tukar nombor. Clamp hanya semasa apply (onChange) dan blur.
  const [text, setText] = useState<string | null>(null);
  const clamp = (n: number) => Math.max(min, Math.min(max, n));
  const shown = text !== null ? text : String(value);
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[9px] uppercase text-[#888] font-bold">{label}</span>
      <div className="flex items-stretch">
        <button
          type="button"
          tabIndex={-1}
          onClick={() => { setText(null); onChange(clamp(value - 1)); }}
          className="w-6 shrink-0 bg-[#181818] border border-[#333] border-r-0 rounded-l text-[#aaa] hover:text-white hover:bg-[#252525] text-xs leading-none"
        >
          −
        </button>
        <input
          type="text"
          inputMode="numeric"
          value={shown}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => {
            const raw = e.target.value;
            if (raw.trim() === "") { setText(""); return; }
            if (!/^\d+$/.test(raw)) return;
            setText(raw);
            const n = parseInt(raw, 10);
            if (!Number.isNaN(n)) onChange(clamp(n));
          }}
          onBlur={() => setText(null)}
          className="w-full min-w-0 bg-[#111] border border-[#333] px-0.5 py-1.5 text-white text-xs text-center outline-none focus:border-[#4a90e2]"
        />
        <button
          type="button"
          tabIndex={-1}
          onClick={() => { setText(null); onChange(clamp(value + 1)); }}
          className="w-6 shrink-0 bg-[#181818] border border-[#333] border-l-0 rounded-r text-[#aaa] hover:text-white hover:bg-[#252525] text-xs leading-none"
        >
          +
        </button>
      </div>
    </label>
  );
}

/**
 * Sprite Sheet Cutter — tool "cut frame image jadi animasi".
 *
 * Potong SATU image kepada grid frame (cols × rows + spacing + offset).
 * Frame DISIMPAN SEBAGAI KOORDINAT sahaja (x, y, w, h) — image asal tidak
 * diduplikasi/dicrop, jadi 1 image cukup untuk 1 animasi, jimat memori.
 */
export function SpriteSheetCutter({ open, onClose, assets, onCreate, initialAssetId, defaultName, initialCutter = null }: Props) {
  const [assetId, setAssetId] = useState<string | null>(initialAssetId || null);
  const [cols, setCols] = useState(4);
  const [rows, setRows] = useState(1);
  const [spacing, setSpacing] = useState(0);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [count, setCount] = useState(4);
  const [fps, setFps] = useState(12);
  const [loop, setLoop] = useState(true);
  const [name, setName] = useState(defaultName || "");
  const [selectedIdx, setSelectedIdx] = useState(0);
  // Auto-detect: bila aktif, rects datang dari scan image (bukan grid manual).
  const [autoRects, setAutoRects] = useState<SpriteSheetFrameRect[] | null>(null);
  const [autoMsg, setAutoMsg] = useState<string | null>(null);
  // CUSTOM frames — rect yang user edit manual (drag atas image, edit X/Y/W/H,
  // padam, susun). Menang atas autoRects & gridRects. Null = tak dalam mode custom.
  const [customRects, setCustomRects] = useState<SpriteSheetFrameRect[] | null>(null);
  // Rubber band semasa drag di atas image (koordinat natural px).
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const imgWrapRef = useRef<HTMLDivElement | null>(null);
  // Preview play
  const [playing, setPlaying] = useState(false);
  const [previewIdx, setPreviewIdx] = useState(0);
  // SELECT / UNSELECT frame (USER): index frame (dalam `rects`) yang DIBUANG
  // dari animation. Kosong = semua frame masuk. Frame dibuang kekal kelihatan
  // (dim) supaya boleh di-select semula — animation hanya main yang dipilih.
  const [excluded, setExcluded] = useState<Set<number>>(() => new Set());
  // Track asset sebelumnya — reset exclusion bila user TUKAR image (index
  // lama tak lagi bermakna pada image baru). Ref supaya restore Re-cut yang
  // juga menukar assetId TAK ter-reset oleh effect ini.
  const prevAssetRef = useRef<string | null>(initialAssetId || null);

  const clearAuto = () => { setAutoRects(null); setCustomRects(null); setAutoMsg(null); setExcluded(new Set()); };

  const toggleIncluded = (i: number) => {
    setExcluded((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  };

  const asset = assets.find((a) => a.id === assetId) || null;
  const nat = useImageSize(asset?.url || "");

  /**
   * RESTORE — setiap kali dialog dibuka:
   * - Ada initialCutter (Re-cut) → restore SEMUA settings dari clip
   *   (grid/auto mode, offset, spacing, fps, loop + frames tepat).
   * - Tak ada → reset bersih (atau pra-pilih asset dari initialAssetId).
   * Ini selesaikan "dah confirm, bila edit kena buat semula manual".
   */
  useEffect(() => {
    if (!open) return;
    // FIX (USER): nama juga kena restore/set SEMASA dialog dibuka — bukan
    // sekali pada mount. Komponen kekal mounted (open=false hanya return
    // null), jadi useState(defaultName) lama tersekat dari pemerhatian
    // pertama: Re-cut clip "solid_walk" ternyata tunjuk "animation 2" dan
    // Create akan RENAME clip lama. Sekarang: ikut defaultName terkini
    // (Re-cut → nama clip; cut baharu → "animation N").
    setName(defaultName || "");
    // Reset preview state — dialog dibuka semula tak boleh terus auto-play
    // (state lama sesi sebelumnya tersisa).
    setPlaying(false);
    setPreviewIdx(0);
    // Exclusion (frame tak dipilih) — restore untuk SEMUA mode. Bila buka
    // biasa, kosongkan.
    setExcluded(new Set<number>(
      Array.isArray(initialCutter?.excluded)
        ? initialCutter!.excluded.filter((n) => Number.isInteger(n) && n >= 0)
        : [],
    ));
    if (initialCutter && initialCutter.assetId) {
      setAssetId(initialCutter.assetId);
      // Effect [assetId] reset exclusion bila asset bertukar — mark asset
      // ini sebagai "sudah diproses" supaya exclusion restore tak terpadam.
      prevAssetRef.current = initialCutter.assetId;
      // Effect [total] auto-sync count ikut grid — skip SEKALI selepas
      // restore supaya count dari clip tak ditindih dengan count penuh grid.
      pendingCountSyncRef.current = Math.max(1, initialCutter.cols || 4) * Math.max(1, initialCutter.rows || 1);
      setCols(Math.max(1, initialCutter.cols || 4));
      setRows(Math.max(1, initialCutter.rows || 1));
      setSpacing(Math.max(0, initialCutter.spacing || 0));
      setOffsetX(Math.max(0, initialCutter.offsetX || 0));
      setOffsetY(Math.max(0, initialCutter.offsetY || 0));
      setCount(Math.max(1, initialCutter.count || 4));
      setFps(Math.max(1, initialCutter.fps || 12));
      setLoop(initialCutter.loop !== false);
      const saved = Array.isArray(initialCutter.frames) ? initialCutter.frames.filter(Boolean) : [];
      if (initialCutter.mode === "custom" && saved.length > 0) {
        setCustomRects(saved);
        setAutoRects(null);
        setAutoMsg(`Restored: ${saved.length} custom frames`);
      } else if (initialCutter.mode === "auto" && saved.length > 0) {
        setAutoRects(saved);
        setCustomRects(null);
        setAutoMsg(`Restored: ${saved.length} auto frames`);
      } else {
        setAutoRects(null);
        setCustomRects(null);
        setAutoMsg(null);
      }
    } else {
      setAssetId(initialAssetId || null);
      prevAssetRef.current = initialAssetId || null;
      setCols(4);
      setRows(1);
      setSpacing(0);
      setOffsetX(0);
      setOffsetY(0);
      setCount(4);
      setFps(12);
      setLoop(true);
      setAutoRects(null);
      setCustomRects(null);
      setAutoMsg(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Frame count auto ikut grid bila cols/rows berubah.
  const total = Math.max(1, cols) * Math.max(1, rows);
  // Skip sync selepas restore Re-cut (nilai total yang di-restore → jangan
  // tindih count clip). Null = tiada pending skip.
  const pendingCountSyncRef = useRef<number | null>(null);
  useEffect(() => {
    if (pendingCountSyncRef.current !== null) {
      if (pendingCountSyncRef.current === total) pendingCountSyncRef.current = null;
      return;
    }
    setCount(total);
  }, [total]);

  // Pilihan frame: reset bila TUKAR ASSET sahaja. Jangan reset bila
  // customRects berubah identity — user sedang edit frame tu!
  useEffect(() => {
    setSelectedIdx(0);
  }, [assetId]);

  useEffect(() => {
    setPreviewIdx(0);
    setPlaying(false);
  }, [assetId]);

  // Exclusion reset bila user TUKAR image — index frame lama tak bermakna
  // pada image baru. (Restore Re-cut dah mark prevAssetRef, tak terjejas.)
  useEffect(() => {
    if (prevAssetRef.current !== assetId) {
      prevAssetRef.current = assetId;
      setExcluded(new Set());
    }
  }, [assetId]);

  const cellW = nat.w > 0 ? Math.max(1, (nat.w - 2 * offsetX - spacing * Math.max(0, cols - 1)) / Math.max(1, cols)) : 0;
  const cellH = nat.h > 0 ? Math.max(1, (nat.h - 2 * offsetY - spacing * Math.max(0, rows - 1)) / Math.max(1, rows)) : 0;

  const gridRects: SpriteSheetFrameRect[] = useMemo(() => {
    if (!asset || cellW <= 0 || cellH <= 0) return [];
    const n = Math.max(1, Math.min(count, total));
    const out: SpriteSheetFrameRect[] = [];
    for (let i = 0; i < n; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      out.push({
        x: round2(offsetX + col * (cellW + spacing)),
        y: round2(offsetY + row * (cellH + spacing)),
        w: round2(cellW),
        h: round2(cellH),
      });
    }
    return out;
  }, [asset, cellW, cellH, count, total, cols, offsetX, offsetY, spacing]);

  const rects = customRects ?? autoRects ?? gridRects;

  // Frames yang MASUK animation = rects tanpa yang di-exclude (USER:
  // select/unselect frame mana nak main). Preview & Create guna ini;
  // rects penuh kekal untuk editing + Re-cut restore.
  const includedRects = useMemo(
    () => rects.filter((_, i) => !excluded.has(i)),
    [rects, excluded],
  );

  // Clamp pilihan frame bila bilangan frames berubah (auto-detect, delete).
  useEffect(() => {
    setSelectedIdx((i) => Math.min(i, Math.max(0, rects.length - 1)));
  }, [rects.length]);

  // === MANUAL TOOL: drag atas image + edit/padam/susun frame ===
  // Convert pointer event → koordinat natural image (px asal, bukan paparan).
  const toNat = (e: React.PointerEvent): { x: number; y: number } | null => {
    const el = imgWrapRef.current;
    if (!el || nat.w <= 0 || nat.h <= 0) return null;
    const b = el.getBoundingClientRect();
    if (b.width <= 0 || b.height <= 0) return null;
    const x = ((e.clientX - b.left) / b.width) * nat.w;
    const y = ((e.clientY - b.top) / b.height) * nat.h;
    return { x: Math.max(0, Math.min(nat.w, x)), y: Math.max(0, Math.min(nat.h, y)) };
  };

  // Mutasi senarai frames → masuk mode CUSTOM (autoRects dimatikan supaya
  // rects = customRects). Base = rects semasa (custom/auto) supaya user boleh
  // tambah frame yang auto-detect terlepas atau buang yang salah.
  const mutateRects = (fn: (rs: SpriteSheetFrameRect[]) => SpriteSheetFrameRect[]) => {
    const base = (customRects ?? autoRects ?? []).map((r) => ({ ...r }));
    if (base.length === 0) return;
    setCustomRects(fn(base));
    setAutoRects(null);
  };

  const editSelected = (key: "x" | "y" | "w" | "h", n: number) => {
    const min = key === "w" || key === "h" ? 1 : 0;
    mutateRects((rs) => {
      const r = rs[activeIdx];
      if (r) r[key] = Math.max(min, n);
      return rs;
    });
  };

  const deleteSelected = () => {
    mutateRects((rs) => {
      rs.splice(activeIdx, 1);
      return rs;
    });
    setSelectedIdx((i) => Math.max(0, i - 1));
  };

  const moveSelected = (dir: -1 | 1) => {
    mutateRects((rs) => {
      const j = activeIdx + dir;
      if (j < 0 || j >= rs.length) return rs;
      const [r] = rs.splice(activeIdx, 1);
      rs.splice(j, 0, r);
      return rs;
    });
    setSelectedIdx((i) => Math.max(0, Math.min(rects.length - 1, i + dir)));
  };

  // Preview playback — main frame TERPILIH sahaja (exclude tak dimainkan),
  // ikut FPS + loop, guna rAF.
  useEffect(() => {
    if (!playing || includedRects.length === 0) return;
    let raf = 0;
    let last = performance.now();
    let frame = Math.min(previewIdx, includedRects.length - 1);
    const stepDur = 1000 / Math.max(1, fps);
    const tick = (t: number) => {
      if (t - last >= stepDur) {
        last += stepDur;
        frame += 1;
        if (frame >= includedRects.length) {
          if (loop) {
            frame = 0;
          } else {
            setPlaying(false);
            setPreviewIdx(includedRects.length - 1);
            return;
          }
        }
        setPreviewIdx(frame);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, includedRects.length, fps, loop]);

  /**
   * Auto-detect frames — scan FOREGROUND mask, bukan alpha sahaja:
   * 1. Warna background dikesan dari border image (ring luar).
   * 2. Pixel = foreground bila lutsinar ATAU warnanya jauh dari bg.
   *    → berfungsi WALAU background pejal (putih/hitam/warna), tanpa
   *      transparency sekalipun.
   * 3. Jalur kosong (gutter) antara sprite dipotong ikut span yang dijumpai.
   * Support sheet tak seragam (saiz frame tak sama), spacing, offset.
   */
  const autoDetect = () => {
    if (!asset || nat.w <= 0 || nat.h <= 0) return;
    setAutoMsg("Scanning…");
    const img = new Image();
    img.onload = () => {
      try {
        const MAX = 2048;
        const scale = Math.min(1, MAX / Math.max(nat.w, nat.h));
        const w = Math.max(1, Math.round(nat.w * scale));
        const h = Math.max(1, Math.round(nat.h * scale));
        const cv = document.createElement("canvas");
        cv.width = w;
        cv.height = h;
        const ctx = cv.getContext("2d", { willReadFrequently: true });
        if (!ctx) { setAutoMsg("Auto-detect: canvas unavailable."); return; }
        ctx.drawImage(img, 0, 0, w, h);
        const data = ctx.getImageData(0, 0, w, h).data;
        const alphaThr = 16;

        // --- 1. Kesan warna background dari border (ring 2px). ---
        // Quantize /8 supaya JPEG noise dianggap satu warna sama.
        const clusters = new Map<string, { n: number; r: number; g: number; b: number }>();
        const sample = (x: number, y: number) => {
          const i = (y * w + x) * 4;
          if (data[i + 3] < alphaThr) return; // pixel lutsinar — bukan sampel bg
          const key = `${data[i] >> 3}_${data[i + 1] >> 3}_${data[i + 2] >> 3}`;
          const e = clusters.get(key) || { n: 0, r: 0, g: 0, b: 0 };
          e.n++; e.r += data[i]; e.g += data[i + 1]; e.b += data[i + 2];
          clusters.set(key, e);
        };
        const ring = 2;
        for (let x = 0; x < w; x++) {
          for (let k = 0; k < ring; k++) { sample(x, k); sample(x, h - 1 - k); }
        }
        for (let y = 0; y < h; y++) {
          for (let k = 0; k < ring; k++) { sample(k, y); sample(w - 1 - k, y); }
        }
        let best: { n: number; r: number; g: number; b: number } | null = null;
        for (const v of clusters.values()) {
          if (!best || v.n > best.n) best = v;
        }
        const bg = best ? { r: best.r / best.n, g: best.g / best.n, b: best.b / best.n } : null;
        const tol = 44;
        const tol2 = tol * tol;

        // --- 2. Foreground mask. ---
        // Bila bg dikenal pasti: pixel = fg HANYA bila ada kandungan DAN
        // warnanya jauh dari bg. (Penting: image pejal tanpa transparency
        // ada alpha=255 pada SEMUA pixel — kalau ikut alpha sahaja, seluruh
        // image jadi "foreground" dan detection gagal. Warna menang.)
        // Bila bg null (border semua lutsinar): guna alpha sahaja.
        const mask = new Uint8Array(w * h);
        let fgCount = 0;
        for (let p = 0, i = 0; p < w * h; p++, i += 4) {
          let fg = false;
          if (bg) {
            if (data[i + 3] > alphaThr) {
              const dr = data[i] - bg.r;
              const dg = data[i + 1] - bg.g;
              const db = data[i + 2] - bg.b;
              fg = dr * dr + dg * dg + db * db > tol2;
            }
          } else {
            fg = data[i + 3] > alphaThr;
          }
          if (fg) { mask[p] = 1; fgCount++; }
        }

        // --- 3. Guard: hampir semua pixel = foreground → bg tak konstant. ---
        if (fgCount / (w * h) > 0.96) {
          setAutoMsg("Background not uniform (photo/gradient?) — slice manually with the grid.");
          return;
        }

        // --- 4. Gutter runs atas foreground mask. ---
        const colOpaque = new Uint8Array(w);
        const rowOpaque = new Uint8Array(h);
        for (let y = 0; y < h; y++) {
          const off = y * w;
          for (let x = 0; x < w; x++) {
            if (mask[off + x]) { colOpaque[x] = 1; rowOpaque[y] = 1; }
          }
        }
        const runs = (arr: Uint8Array) => {
          const out: Array<[number, number]> = [];
          let s = -1;
          for (let i = 0; i < arr.length; i++) {
            if (arr[i] && s < 0) s = i;
            if (!arr[i] && s >= 0) { out.push([s, i - 1]); s = -1; }
          }
          if (s >= 0) out.push([s, arr.length - 1]);
          return out;
        };
        const colSpans = runs(colOpaque).filter(([a, b]) => b - a + 1 >= 2);
        const rowSpans = runs(rowOpaque).filter(([a, b]) => b - a + 1 >= 2);
        if (colSpans.length === 0 || rowSpans.length === 0 || (colSpans.length === 1 && rowSpans.length === 1)) {
          setAutoMsg("No gaps between frames found — use the grid fields to slice manually.");
          return;
        }
        const inv = 1 / scale;
        const found: SpriteSheetFrameRect[] = [];
        for (const [ry0, ry1] of rowSpans) {
          for (const [cx0, cx1] of colSpans) {
            // Skip cell kosong (grid tak penuh / sprite hilang)
            let opaque = 0;
            for (let y = ry0; y <= ry1 && opaque === 0; y++) {
              const off = y * w;
              for (let x = cx0; x <= cx1; x++) {
                if (mask[off + x]) { opaque = 1; break; }
              }
            }
            if (!opaque) continue;
            found.push({
              x: round2(cx0 * inv),
              y: round2(ry0 * inv),
              w: round2((cx1 - cx0 + 1) * inv),
              h: round2((ry1 - ry0 + 1) * inv),
            });
          }
        }
        if (found.length === 0) { setAutoMsg("Auto-detect failed — slice manually."); return; }
        if (found.length > 300) { setAutoMsg("Too many fragments — slice manually with the grid."); return; }
        setAutoRects(found);
        setExcluded(new Set()); // rects baru — exclusion lama tak relevan
        setAutoMsg(`Auto-detect: ${found.length} frames found.`);
      } catch {
        setAutoMsg("Auto-detect failed on this image.");
      }
    };
    img.onerror = () => setAutoMsg("Auto-detect failed: image could not load.");
    img.src = asset.url;
  };

  if (!open) return null;

  const gridW = nat.w > 0 ? Math.min(nat.w - offsetX, cols * cellW + spacing * Math.max(0, cols - 1)) : 0;
  const gridH = nat.h > 0 ? Math.min(nat.h - offsetY, rows * cellH + spacing * Math.max(0, rows - 1)) : 0;

  const vLines: number[] = [];
  for (let c = 0; c <= cols; c++) vLines.push(offsetX + c * (cellW + spacing));
  const hLines: number[] = [];
  for (let r = 0; r <= rows; r++) hLines.push(offsetY + r * (cellH + spacing));

  const activeIdx = Math.min(selectedIdx, Math.max(0, rects.length - 1));

  const create = () => {
    if (!asset || includedRects.length === 0) return;
    onCreate({
      name: name.trim() || defaultName || "animation",
      sheetAssetId: asset.id,
      // HANYA frame yang di-select masuk animation (USER: select/unselect).
      sheetFrames: includedRects,
      fps: Math.max(1, fps),
      loop,
      // Simpan settings untuk Re-cut restore — user tak perlu set semula.
      // frames = SEMUA rects (termasuk yang di-exclude) + excluded indexes
      // supaya Re-cut restore penuh dan boleh select semula.
      cutter: {
        mode: customRects ? "custom" : autoRects ? "auto" : "grid",
        assetId: asset.id,
        cols,
        rows,
        spacing,
        offsetX,
        offsetY,
        count,
        fps: Math.max(1, fps),
        loop,
        frames: rects,
        excluded: Array.from(excluded).sort((a, b) => a - b),
      },
    });
  };

  return (
    <div className="fixed inset-0 z-[240] bg-black/75 flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="bg-[#1e1e1e] border border-[#333] rounded-xl shadow-2xl w-full max-w-5xl max-h-[88vh] flex overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Asset picker */}
        <div className="w-52 border-r border-[#333] bg-[#181818] flex flex-col">
          <div className="p-3 border-b border-[#333] text-xs text-white font-bold uppercase tracking-wider">Image</div>
          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {assets.map((a) => (
              <button
                key={a.id}
                onClick={() => setAssetId(a.id)}
                className={`w-full flex items-center gap-2 rounded px-2 py-1.5 text-left ${assetId === a.id ? "bg-[#333]" : "hover:bg-[#252525]"}`}
              >
                <div className="w-9 h-9 bg-[#050505] rounded border border-[#333] flex items-center justify-center overflow-hidden shrink-0">
                  <img src={a.url} className="max-w-full max-h-full object-contain" draggable={false} />
                </div>
                <span className="text-[10px] text-[#ccc] truncate">{a.name}</span>
              </button>
            ))}
            {assets.length === 0 && (
              <div className="text-[#666] text-xs text-center py-6">No image assets. Upload images in Resources first.</div>
            )}
          </div>
        </div>

        <div className="flex-1 flex flex-col min-w-0">
          <div className="h-12 border-b border-[#333] bg-[#252526] flex items-center justify-between px-4">
            <div className="flex items-center gap-2 text-white font-bold uppercase tracking-wider text-xs">
              <Scissors size={14} className="text-[#4a90e2]" /> Cut Frames from Sheet
            </div>
            <button onClick={onClose} className="text-[#888] hover:text-white"><X size={16} /></button>
          </div>

          {!asset ? (
            <div className="flex-1 flex items-center justify-center text-[#777] text-sm">Pick an image on the left.</div>
          ) : (
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {/* Preview + grid overlay. Drag atas image = tambah frame custom;
                  tap pada frame = pilih frame tu. */}
              <div className="bg-[#111] border border-[#333] rounded-lg p-3 flex items-center justify-center min-h-[140px]">
                <div
                  ref={imgWrapRef}
                  className="relative inline-block touch-none cursor-crosshair"
                  onPointerDown={(e) => {
                    if (!asset || nat.w <= 0 || nat.h <= 0) return;
                    const p = toNat(e);
                    if (!p) return;
                    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch {}
                    setDrag({ x0: p.x, y0: p.y, x1: p.x, y1: p.y });
                  }}
                  onPointerMove={(e) => {
                    if (!drag) return;
                    const p = toNat(e);
                    if (!p) return;
                    setDrag({ ...drag, x1: p.x, y1: p.y });
                  }}
                  onPointerUp={() => {
                    if (!drag) return;
                    const d = drag;
                    setDrag(null);
                    const x = Math.min(d.x0, d.x1);
                    const y = Math.min(d.y0, d.y1);
                    const w = Math.abs(d.x1 - d.x0);
                    const h = Math.abs(d.y1 - d.y0);
                    if (w >= 3 && h >= 3) {
                      // Drag = tambah frame CUSTOM. Base = auto rects (kalau ada)
                      // supaya user boleh tambah frame yang auto terlepas.
                      const base = customRects
                        ? customRects.map((r) => ({ ...r }))
                        : autoRects
                          ? autoRects.map((r) => ({ ...r }))
                          : [];
                      base.push({ x: round2(x), y: round2(y), w: round2(w), h: round2(h) });
                      setCustomRects(base);
                      setAutoRects(null);
                      setSelectedIdx(base.length - 1);
                    } else {
                      // Tap = pilih frame bawah cursor (custom/auto sahaja).
                      const list = customRects || autoRects;
                      if (list) {
                        for (let i = list.length - 1; i >= 0; i--) {
                          const r = list[i];
                          if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
                            setSelectedIdx(i);
                            break;
                          }
                        }
                      } else if (cellW > 0 && cellH > 0) {
                        // GRID mode (USER): tap cell = select/unselect frame
                        // tu masuk animation ke tidak (kluar/masuk semula).
                        const lx = x - offsetX;
                        const ly = y - offsetY;
                        const stepW = cellW + spacing;
                        const stepH = cellH + spacing;
                        const col = Math.floor(lx / stepW);
                        const row = Math.floor(ly / stepH);
                        if (
                          col >= 0 && col < cols && row >= 0 && row < rows &&
                          lx - col * stepW <= cellW && ly - row * stepH <= cellH
                        ) {
                          const idx = row * cols + col;
                          if (idx < rects.length) toggleIncluded(idx);
                        }
                      }
                    }
                  }}
                >
                  <img
                    src={asset.url}
                    className="block max-w-full max-h-[38vh] object-contain select-none pointer-events-none"
                    draggable={false}
                  />
                  {nat.w > 0 && nat.h > 0 && (
                    <svg
                      viewBox={`0 0 ${nat.w} ${nat.h}`}
                      preserveAspectRatio="none"
                      className="absolute inset-0 w-full h-full pointer-events-none"
                    >
                      {(autoRects || customRects) ? (
                        // Mode auto/custom: tunjuk setiap rect yang dijumpai.
                        // Frame di-exclude = putus-putus kelabu (bukan biru).
                        rects.map((r, i) => (
                          <rect
                            key={`fr-${i}`}
                            x={r.x}
                            y={r.y}
                            width={r.w}
                            height={r.h}
                            fill={i === activeIdx ? "rgba(255,220,125,0.15)" : "none"}
                            stroke={excluded.has(i) ? "#777" : i === activeIdx ? "#ffdc7d" : "#4a90e2"}
                            strokeDasharray={excluded.has(i) ? "5 4" : undefined}
                            strokeWidth={1}
                            vectorEffect="non-scaling-stroke"
                          />
                        ))
                      ) : (
                        <>
                          {/* Dim cells yang TAK masuk animation: melebihi
                              frame count ATAU di-exclude (tap cell = toggle). */}
                          {Array.from({ length: total }, (_, i) =>
                            i >= rects.length || excluded.has(i) ? (
                              <rect
                                key={`dim-${i}`}
                                x={offsetX + (i % cols) * (cellW + spacing)}
                                y={offsetY + Math.floor(i / cols) * (cellH + spacing)}
                                width={cellW}
                                height={cellH}
                                fill="rgba(0,0,0,0.55)"
                              />
                            ) : null,
                          )}
                          {vLines.map((x, i) => (
                            <line key={`v-${i}`} x1={x} y1={0} x2={x} y2={nat.h} stroke="#4a90e2" strokeWidth={1} vectorEffect="non-scaling-stroke" />
                          ))}
                          {hLines.map((y, i) => (
                            <line key={`h-${i}`} x1={0} y1={y} x2={nat.w} y2={y} stroke="#4a90e2" strokeWidth={1} vectorEffect="non-scaling-stroke" />
                          ))}
                          {gridW > 0 && gridH > 0 && (
                            <rect x={offsetX} y={offsetY} width={gridW} height={gridH} fill="none" stroke="#ffdc7d" strokeWidth={1} vectorEffect="non-scaling-stroke" />
                          )}
                        </>
                      )}
                      {/* Rubber band semasa drag */}
                      {drag && (
                        <rect
                          x={Math.min(drag.x0, drag.x1)}
                          y={Math.min(drag.y0, drag.y1)}
                          width={Math.abs(drag.x1 - drag.x0)}
                          height={Math.abs(drag.y1 - drag.y0)}
                          fill="rgba(74,144,226,0.18)"
                          stroke="#4a90e2"
                          strokeDasharray="4 3"
                          vectorEffect="non-scaling-stroke"
                        />
                      )}
                    </svg>
                  )}
                </div>
              </div>

              {/* Controls */}
              <div className="grid grid-cols-3 md:grid-cols-6 gap-2">
                <NumField label="Columns" value={cols} onChange={(n) => { setCols(Math.max(1, n)); clearAuto(); }} min={1} max={64} />
                <NumField label="Rows" value={rows} onChange={(n) => { setRows(Math.max(1, n)); clearAuto(); }} min={1} max={64} />
                <NumField label="Spacing" value={spacing} onChange={(n) => { setSpacing(n); clearAuto(); }} min={0} max={512} />
                <NumField label="Offset X" value={offsetX} onChange={(n) => { setOffsetX(n); clearAuto(); }} min={0} max={4096} />
                <NumField label="Offset Y" value={offsetY} onChange={(n) => { setOffsetY(n); clearAuto(); }} min={0} max={4096} />
                <NumField label="Frame Count" value={count} onChange={(n) => { setCount(Math.max(1, Math.min(total, n))); clearAuto(); }} min={1} max={total} />
              </div>

              {/* Auto-detect + manual helpers */}
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  onClick={autoDetect}
                  disabled={!asset || nat.w <= 0}
                  className="px-2 py-1 rounded bg-[#333] hover:bg-[#444] text-[#4a90e2] text-xs font-bold flex items-center gap-1 disabled:opacity-40"
                >
                  <Sparkles size={12} /> Auto-detect frames
                </button>
                <button
                  onClick={() => { setCount(total); clearAuto(); }}
                  disabled={!asset || autoRects !== null}
                  title="Use every cell in the grid as a frame"
                  className="px-2 py-1 rounded bg-[#333] hover:bg-[#444] text-[#ccc] text-xs font-bold disabled:opacity-40"
                >
                  Fill all ({total})
                </button>
                {customRects ? (
                  <span className="text-[10px] text-[#ffdc7d] font-bold">CUSTOM · {customRects.length} frames</span>
                ) : autoRects ? (
                  <span className="text-[10px] text-[#ffdc7d] font-bold">AUTO · {autoRects.length} frames</span>
                ) : (
                  <span className="text-[10px] text-[#888]">GRID · {cols}×{rows}</span>
                )}
                {(customRects || autoRects) && (
                  <button
                    onClick={clearAuto}
                    title="Discard custom/auto frames and go back to the grid"
                    className="px-2 py-1 rounded bg-[#333] hover:bg-[#444] text-[#ccc] text-xs font-bold"
                  >
                    Reset to grid
                  </button>
                )}
                {autoMsg && <span className="text-[10px] text-[#999]">{autoMsg}</span>}
              </div>

              {/* Frame thumbs — USER: tap frame = pilih untuk edit; badge
                  ✓/− = select/unselect frame tu masuk animation ke tidak. */}
              {rects.length > 0 && (
                <div>
                  <div className="flex items-center justify-between mb-1 gap-2">
                    <div className="text-[10px] uppercase tracking-wider text-[#888] font-bold">
                      Frames ({includedRects.length}/{rects.length} in animation) — tap to edit, badge to include/exclude
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => setExcluded(new Set())}
                        disabled={excluded.size === 0}
                        title="Select all frames for the animation"
                        className="px-1.5 py-0.5 rounded bg-[#333] hover:bg-[#444] text-[#ccc] text-[10px] font-bold disabled:opacity-40"
                      >
                        All
                      </button>
                      <button
                        onClick={() => setExcluded(new Set(rects.map((_, i) => i)))}
                        disabled={excluded.size === rects.length}
                        title="Remove all frames from the animation"
                        className="px-1.5 py-0.5 rounded bg-[#333] hover:bg-[#444] text-[#ccc] text-[10px] font-bold disabled:opacity-40"
                      >
                        None
                      </button>
                    </div>
                  </div>
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {rects.map((r, i) => {
                      const off = excluded.has(i);
                      return (
                        <div
                          key={i}
                          onClick={() => setSelectedIdx(i)}
                          className={`relative shrink-0 w-16 h-16 rounded border bg-[#050505] overflow-hidden cursor-pointer ${off ? "border-[#5a2323]" : i === activeIdx ? "border-[#4a90e2]" : "border-[#333] hover:border-[#555]"}`}
                        >
                          <div className={`w-full h-full ${off ? "opacity-25 grayscale" : ""}`}>
                            <SheetFrameView url={asset.url} rect={r} mode="contain" className="w-full h-full" />
                          </div>
                          <span className={`absolute top-0 left-0 text-[8px] bg-black/70 px-1 rounded-br ${off ? "text-[#999]" : "text-white"}`}>{i + 1}</span>
                          <button
                            onClick={(e) => { e.stopPropagation(); toggleIncluded(i); }}
                            title={off ? "Include this frame in the animation" : "Exclude this frame from the animation"}
                            className={`absolute top-0.5 right-0.5 w-[18px] h-[18px] flex items-center justify-center rounded-full ${off ? "bg-[#5a2323] text-[#ff9d9d] hover:bg-[#7a2e2e]" : "bg-[#2f8f4e] text-white hover:bg-[#3fae5f]"}`}
                          >
                            {off ? <Minus size={11} /> : <Check size={11} />}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Selected frame editor — edit X/Y/W/H, susun, padam (custom/auto). */}
              {rects.length > 0 && (customRects || autoRects) && rects[activeIdx] && (
                <div className="flex items-end gap-2 flex-wrap bg-[#181818] border border-[#333] rounded-lg p-2">
                  <span className="text-[10px] uppercase tracking-wider text-[#888] font-bold pb-1.5">
                    Frame {activeIdx + 1}
                  </span>
                  <div className="w-16"><NumField label="X" value={Math.round(rects[activeIdx].x)} onChange={(n) => editSelected("x", n)} min={0} max={8192} /></div>
                  <div className="w-16"><NumField label="Y" value={Math.round(rects[activeIdx].y)} onChange={(n) => editSelected("y", n)} min={0} max={8192} /></div>
                  <div className="w-16"><NumField label="W" value={Math.round(rects[activeIdx].w)} onChange={(n) => editSelected("w", n)} min={1} max={8192} /></div>
                  <div className="w-16"><NumField label="H" value={Math.round(rects[activeIdx].h)} onChange={(n) => editSelected("h", n)} min={1} max={8192} /></div>
                  <button
                    onClick={() => moveSelected(-1)}
                    disabled={activeIdx <= 0}
                    title="Move frame earlier"
                    className="px-2 py-1.5 rounded bg-[#333] hover:bg-[#444] text-[#ccc] text-xs font-bold disabled:opacity-40"
                  >
                    ◀
                  </button>
                  <button
                    onClick={() => moveSelected(1)}
                    disabled={activeIdx >= rects.length - 1}
                    title="Move frame later"
                    className="px-2 py-1.5 rounded bg-[#333] hover:bg-[#444] text-[#ccc] text-xs font-bold disabled:opacity-40"
                  >
                    ▶
                  </button>
                  <button
                    onClick={deleteSelected}
                    title="Delete this frame"
                    className="px-2 py-1.5 rounded bg-[#5a2323] hover:bg-[#7a2e2e] text-[#ff9d9d] text-xs font-bold"
                  >
                    Delete
                  </button>
                  <span className="text-[10px] text-[#777] pb-1.5">Drag on the image above to add a custom frame · tap a frame to select · badge on a thumb to include/exclude</span>
                </div>
              )}

              <div className="text-[10px] text-[#777]">
                {nat.w > 0 ? `${nat.w}×${nat.h}px · frame ${round2(cellW)}×${round2(cellH)}px` : "Loading image…"} · frames refer to the same image (no copy, memory-safe)
              </div>
            </div>
          )}

          {/* Footer */}
          <div className="border-t border-[#333] p-3 flex items-center gap-3">
            {/* Preview: klik untuk play/pause animasi ikut FPS + Loop —
                main frame TERPILIH sahaja (yang di-exclude tak dimainkan). */}
            <button
              onClick={() => {
                if (!asset || includedRects.length === 0) return;
                if (playing) {
                  setPlaying(false);
                } else {
                  setPreviewIdx(0);
                  setPlaying(true);
                }
              }}
              disabled={!asset || includedRects.length === 0}
              title={includedRects.length === 0 && rects.length > 0 ? "All frames are excluded — include at least one" : "Preview animation (play/pause)"}
              className="relative w-16 h-16 bg-[#050505] rounded border border-[#333] hover:border-[#4a90e2] flex items-center justify-center overflow-hidden shrink-0 disabled:opacity-40 group"
            >
              {asset && rects.length > 0 ? (
                <SheetFrameView
                  url={asset.url}
                  rect={playing && includedRects.length > 0
                    ? includedRects[Math.min(previewIdx, includedRects.length - 1)]
                    : rects[Math.min(activeIdx, rects.length - 1)] || rects[0]}
                  mode="contain"
                  className="w-full h-full"
                />
              ) : null}
              <span
                className={`absolute bottom-0.5 right-0.5 flex items-center justify-center w-5 h-5 rounded bg-black/70 text-white ${playing ? "opacity-100" : "opacity-90 group-hover:bg-[#4a90e2] group-hover:text-black"}`}
              >
                {playing ? <Pause size={11} /> : <Play size={11} className="ml-0.5" />}
              </span>
              {playing && (
                <span className="absolute top-0 left-0 text-[8px] bg-[#4a90e2] text-black px-1 rounded-br font-bold">
                  {Math.min(previewIdx, Math.max(0, includedRects.length - 1)) + 1}/{includedRects.length}
                </span>
              )}
            </button>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={defaultName || "animation"}
              className="flex-1 bg-[#111] border border-[#333] rounded px-2 py-1.5 text-white text-xs outline-none focus:border-[#4a90e2]"
            />
            <label className="flex items-center gap-1.5 text-xs text-[#ccc] shrink-0">
              <input type="checkbox" checked={loop} onChange={(e) => setLoop(e.target.checked)} /> Loop
            </label>
            <div className="w-16 shrink-0">
              <NumField label="FPS" value={fps} onChange={(n) => setFps(Math.max(1, Math.min(60, n || 1)))} min={1} max={60} />
            </div>
            <button
              onClick={create}
              disabled={!asset || includedRects.length === 0}
              title={includedRects.length === 0 && rects.length > 0 ? "All frames are excluded — include at least one frame" : "Create / update animation clip"}
              className="px-3 py-1.5 rounded bg-[#4a90e2] text-black hover:bg-[#ffdc7d] text-xs font-bold flex items-center gap-1 disabled:opacity-40 shrink-0"
            >
              <Check size={12} /> Create Animation
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
