"use client";
/**
 * TilemapEditor (v1.6.1) — UI melukis tilemap penuh di editor.
 *
 *  - TilemapPalette:
 *      • Duduk di kiri bawah, lebar lalai 2/3 kanvas (tidak rapat ke kanan)
 *        dengan pemegang ubah saiz (tepi kanan, tepi atas, bucu kanan-atas).
 *      • Tab [Tiles] / [Patterns]:
 *          - Tiles   : pilih satu petak atau SERET untuk berus berbilang petak.
 *          - Patterns: kosong pada mulanya + butang [+]; tekan [+] → pilih
 *                      berbilang petak pada tileset → tekan [Done] untuk simpan.
 *      • Alat: Brush, Rect, Bucket (isi baldi), Pipet, Erase (Single/Rect/Bucket),
 *        Autotile (terrain 3×3), Collision, Anim (petak beranimasi), Move.
 *      • Transform petak/corak: Pusing 90° (↻), Terbalik H (⇄), Terbalik V (⇅).
 *  - TilemapPaintLayer:
 *      • Satu jari melukis, DUA jari zoom/gerak kanvas (roda tetikus = zoom).
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Paintbrush,
  Eraser,
  Square,
  PaintBucket,
  Pipette,
  Sparkles,
  Shield,
  Film,
  Hand,
  RotateCw,
  FlipHorizontal2,
  FlipVertical2,
  Check,
  Minus,
  Plus,
  X,
} from "lucide-react";
import {
  tileIdOf,
  tileBaseId,
  tileColRow,
  tileTransform,
  nextTileCollision,
  worldToCell,
  createStampFromTileset,
  transformStamp,
  createTerrainFrom3x3,
  type TilemapData,
  type TileCollisionShape,
  type TilePattern,
  type TilePatternAnimation,
  type TileTransform,
} from "@/lib/tilemap";

export type TileTool = "brush" | "rect" | "bucket" | "pipet" | "erase" | "autotile" | "collision" | "pan";
export type EraseShape = "brush" | "rect" | "bucket";
export type PaletteTab = "tiles" | "patterns" | "anim";

export interface TileStamp {
  width: number;
  height: number;
  cells: number[];
}

export interface TilePaintState {
  objectId: string;
  tool: TileTool;
  eraseShape: EraseShape;
  tab: PaletteTab;
  /** Cap aktif (1×1 atau berbilang petak; belum termasuk transform). */
  stamp: TileStamp;
  /** Transform aktif yang diterapkan pada cap (putar 90°, flip H/V). */
  transform: TileTransform;
  /** Id corak yang sedang dipilih dalam tab Patterns (jika ada). */
  activePatternId: string | null;
  /** Id terrain yang sedang dipilih dalam mod Autotile (jika ada). */
  activeTerrainId: string | null;
}

export function createInitialTilePaintState(objectId: string, prev?: TilePaintState | null): TilePaintState {
  return {
    objectId,
    tool: "brush",
    eraseShape: prev?.eraseShape || "brush",
    tab: prev?.tab || "tiles",
    stamp: prev?.stamp || { width: 1, height: 1, cells: [tileIdOf(0, 0)] },
    transform: prev?.transform || { flipH: false, flipV: false, rot: 0 },
    activePatternId: prev?.activePatternId || null,
    activeTerrainId: prev?.activeTerrainId || null,
  };
}

function useImage(url: string): HTMLImageElement | null {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    setImg(null);
    if (!url) return;
    let alive = true;
    const el = new Image();
    el.onload = () => { if (alive) setImg(el); };
    el.src = url;
    return () => { alive = false; };
  }, [url]);
  return img;
}

/** Lakaran kecil corak (pattern) daripada imej tileset. */
function PatternThumb({ pattern, img, tileW, tileH }: { pattern: TilePattern; img: HTMLImageElement | null; tileW: number; tileH: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const maxDim = 48;
  const scale = Math.max(1, Math.floor(Math.min(maxDim / (pattern.width * tileW), maxDim / (pattern.height * tileH)) * 2) / 2);
  const w = Math.max(16, Math.min(72, Math.round(pattern.width * tileW * Math.min(scale, 2))));
  const h = Math.max(16, Math.min(54, Math.round(pattern.height * tileH * Math.min(scale, 2))));

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.imageSmoothingEnabled = false;
    const cw = c.width / pattern.width;
    const ch = c.height / pattern.height;
    for (let y = 0; y < pattern.height; y++) {
      for (let x = 0; x < pattern.width; x++) {
        const cell = pattern.cells[y * pattern.width + x];
        if (!cell) continue;
        const cr = tileColRow(cell);
        if (img && cr) {
          const sx = cr.col * tileW, sy = cr.row * tileH;
          if (sx + tileW <= img.naturalWidth && sy + tileH <= img.naturalHeight) {
            ctx.drawImage(img, sx, sy, tileW, tileH, x * cw, y * ch, cw, ch);
            continue;
          }
        }
        ctx.fillStyle = "rgba(180,180,190,0.4)";
        ctx.fillRect(x * cw, y * ch, cw, ch);
      }
    }
  }, [pattern, img, tileW, tileH, w, h]);

  return <canvas ref={ref} width={w} height={h} style={{ width: w, height: h, imageRendering: "pixelated" }} />;
}

/** Lakaran animasi hidup (berkitar bingkai ikut FPS) untuk kad dalam tab Anim. */
function AnimatedThumb({
  width,
  height,
  frames,
  fps,
  img,
  tileW,
  tileH,
}: {
  width: number;
  height: number;
  frames: number[][];
  fps: number;
  img: HTMLImageElement | null;
  tileW: number;
  tileH: number;
}) {
  const [frameIdx, setFrameIdx] = useState(0);
  useEffect(() => {
    if (frames.length < 2) return;
    const ms = Math.max(30, Math.round(1000 / Math.max(1, fps)));
    const id = window.setInterval(() => setFrameIdx((i) => (i + 1) % frames.length), ms);
    return () => clearInterval(id);
  }, [frames.length, fps]);
  const cells = frames[frameIdx % Math.max(1, frames.length)] || frames[0] || [];
  return <PatternThumb pattern={{ id: "a", name: "a", width, height, cells }} img={img} tileW={tileW} tileH={tileH} />;
}

const TOOLS: { id: TileTool; label: string; icon: React.ReactNode; hint: string }[] = [
  { id: "brush", label: "Brush", icon: <Paintbrush size={11} />, hint: "Paint tile or pattern" },
  { id: "rect", label: "Rect", icon: <Square size={11} />, hint: "Drag rectangle to fill" },
  { id: "bucket", label: "Fill", icon: <PaintBucket size={11} />, hint: "Bucket flood fill" },
  { id: "pipet", label: "Pipet", icon: <Pipette size={11} />, hint: "Pick a tile from the canvas" },
  { id: "erase", label: "Erase", icon: <Eraser size={11} />, hint: "Erase tiles (single, rect, or bucket)" },
  { id: "autotile", label: "Auto", icon: <Sparkles size={11} />, hint: "3×3 autotile terrain" },
  { id: "collision", label: "Coll", icon: <Shield size={11} />, hint: "Tap tiles to set solid / slope collision" },
  { id: "pan", label: "Move", icon: <Hand size={11} />, hint: "Pan canvas with one finger" },
];

const COLLISION_LABEL: Record<TileCollisionShape, string> = {
  "full": "solid",
  "slope-up-right": "slope ◢",
  "slope-up-left": "slope ◣",
};

/** Panel kiri bawah: lebar lalai 2/3, boleh ubah saiz, tab Tiles / Patterns. */
export function TilemapPalette({
  data,
  state,
  onState,
  onCollision,
  onAddPattern,
  onRemovePattern,
  onSetAnimation,
  onRemoveAnimation,
  onAddPatternAnimation,
  onRemovePatternAnimation,
  onAddTerrain,
  onRemoveTerrain,
  onDone,
  onChooseImage,
}: {
  data: TilemapData;
  state: TilePaintState;
  onState: (patch: Partial<TilePaintState>) => void;
  onCollision: (tileId: number, shape: TileCollisionShape | null) => void;
  onAddPattern: (pattern: Omit<TilePattern, "id">) => void;
  onRemovePattern: (patternId: string) => void;
  onSetAnimation: (frames: number[], fps: number) => void;
  onRemoveAnimation: (baseId: number) => void;
  onAddPatternAnimation?: (anim: Omit<TilePatternAnimation, "id">) => void;
  onRemovePatternAnimation?: (animId: string) => void;
  onAddTerrain: (col: number, row: number) => void;
  onRemoveTerrain: (terrainId: string) => void;
  onDone: () => void;
  onChooseImage: () => void;
}) {
  const img = useImage(data.assetUrl);
  const panelRef = useRef<HTMLDivElement>(null);
  const scrollHostRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(() => Math.max(1, Math.min(4, Math.round(32 / Math.max(1, data.tileW)))));

  // Saiz boleh ubah (lalai: 2/3 lebar bekas kanvas, 200px tinggi)
  const [sizeOverride, setSizeOverride] = useState<{ w?: number; h?: number }>({});

  // Mod cipta Pattern (tekan + dalam tab Patterns)
  const [pickingPattern, setPickingPattern] = useState(false);
  const [patternDraft, setPatternDraft] = useState<{ c0: number; r0: number; c1: number; r1: number } | null>(null);

  // Drag pilih berbilang petak pada grid tileset + skrol 2 jari (elak konflik Chrome Android)
  const dragSelRef = useRef<{ c0: number; r0: number } | null>(null);
  const gridPointers = useRef(new Map<number, { x: number; y: number }>());
  const gridScrollPrev = useRef<{ x: number; y: number } | null>(null);
  const [tileSelRect, setTileSelRect] = useState<{ c0: number; r0: number; c1: number; r1: number } | null>(null);

  // Mod cipta Terrain autotile (pilih bucu kiri-atas blok 3×3)
  const [pickingTerrain, setPickingTerrain] = useState(false);
  const [terrainDraft, setTerrainDraft] = useState<{ col: number; row: number } | null>(null);

  // Mod cipta Animasi (tekan + dalam tab Anim — sokong Tiles ATAU Patterns!)
  const [pickingAnim, setPickingAnim] = useState(false);
  const [animSource, setAnimSource] = useState<"tiles" | "patterns">("tiles");
  const [animTileFrames, setAnimTileFrames] = useState<number[]>([]);
  const [animPatternIds, setAnimPatternIds] = useState<string[]>([]);
  const [animFps, setAnimFps] = useState(6);

  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  const cols = img ? Math.floor(img.naturalWidth / data.tileW) : 0;
  const rows = img ? Math.floor(img.naturalHeight / data.tileH) : 0;
  const tw = data.tileW * zoom, th = data.tileH * zoom;

  const patterns = data.patterns || [];
  const terrains = data.terrains || [];
  const animations = data.animations || {};
  const patternAnimations = data.patternAnimations || [];
  // Senarai animasi petak tunggal (tidak termasuk baseId yang sudah dimiliki patternAnimation)
  const patternOwnedBaseIds = useMemo(() => {
    const set = new Set<string>();
    for (const pa of patternAnimations) {
      for (const cell of pa.frames[0] || []) set.add(String(tileBaseId(cell)));
    }
    return set;
  }, [patternAnimations]);
  const singleTileAnims = useMemo(
    () => Object.entries(animations).filter(([key]) => !patternOwnedBaseIds.has(key)),
    [animations, patternOwnedBaseIds],
  );

  // Ubah saiz panel (tepi kanan, tepi atas, bucu kanan-atas)
  const startResize = (e: React.PointerEvent, edge: "right" | "top" | "corner") => {
    e.stopPropagation();
    e.preventDefault();
    const el = panelRef.current;
    const parent = el?.parentElement;
    if (!el || !parent) return;
    const target = e.currentTarget as Element;
    try { (target as any).setPointerCapture(e.pointerId); } catch { /* ignore */ }
    const startRect = el.getBoundingClientRect();
    const parentRect = parent.getBoundingClientRect();
    const sx = e.clientX, sy = e.clientY;
    const maxW = Math.max(260, parentRect.width - 16);
    const maxH = Math.max(150, parentRect.height * 0.78);
    const move = (ev: PointerEvent) => {
      setSizeOverride((prev) => {
        const next = { ...prev };
        if (edge === "right" || edge === "corner") {
          next.w = Math.round(Math.min(maxW, Math.max(240, startRect.width + (ev.clientX - sx))));
        }
        if (edge === "top" || edge === "corner") {
          next.h = Math.round(Math.min(maxH, Math.max(130, startRect.height - (ev.clientY - sy))));
        }
        return next;
      });
    };
    const up = (ev: PointerEvent) => {
      target.removeEventListener("pointermove", move as any);
      target.removeEventListener("pointerup", up as any);
      target.removeEventListener("pointercancel", up as any);
      try { (target as any).releasePointerCapture(ev.pointerId); } catch { /* ignore */ }
    };
    target.addEventListener("pointermove", move as any);
    target.addEventListener("pointerup", up as any);
    target.addEventListener("pointercancel", up as any);
  };

  const gridCellFromEvent = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const col = Math.min(cols - 1, Math.max(0, Math.floor((e.clientX - rect.left) / tw)));
    const row = Math.min(rows - 1, Math.max(0, Math.floor((e.clientY - rect.top) / th)));
    return { col, row };
  };

  const onGridDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    // Sekat pilihan teks / menu tekan-lama / rampasan skrol Chrome Android
    e.preventDefault();
    if (!img || cols <= 0 || rows <= 0) return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    gridPointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (gridPointers.current.size >= 2) {
      // 2 jari pada tileset = skrol tileset (batalkan pilihan seret supaya tak tercalar)
      dragSelRef.current = null;
      const pts = Array.from(gridPointers.current.values());
      gridScrollPrev.current = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      return;
    }
    const { col, row } = gridCellFromEvent(e);
    const id = tileIdOf(col, row);

    if (pickingPattern) {
      dragSelRef.current = { c0: col, r0: row };
      setPatternDraft({ c0: col, r0: row, c1: col, r1: row });
      return;
    }
    if (pickingTerrain) {
      const c = Math.max(0, Math.min(Math.max(0, cols - 3), col));
      const r = Math.max(0, Math.min(Math.max(0, rows - 3), row));
      setTerrainDraft({ col: c, row: r });
      return;
    }
    if (pickingAnim && animSource === "tiles") {
      setAnimTileFrames((prev) => [...prev, id]);
      return;
    }
    if (state.tool === "collision") {
      onCollision(id, nextTileCollision(data.collision[String(id)]));
      return;
    }
    // Tab Tiles: mula pilih satu atau seret untuk berbilang petak
    dragSelRef.current = { c0: col, r0: row };
    setTileSelRect({ c0: col, r0: row, c1: col, r1: row });
    onState({
      stamp: { width: 1, height: 1, cells: [id] },
      activePatternId: null,
      tool: state.tool === "erase" || state.tool === "pan" || state.tool === "pipet" || state.tool === "autotile" ? "brush" : state.tool,
    });
  };

  const onGridMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!gridPointers.current.has(e.pointerId) || !img || cols <= 0 || rows <= 0) return;
    e.stopPropagation();
    e.preventDefault();
    gridPointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (gridPointers.current.size >= 2) {
      const pts = Array.from(gridPointers.current.values());
      const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      if (gridScrollPrev.current && scrollHostRef.current) {
        scrollHostRef.current.scrollLeft -= mid.x - gridScrollPrev.current.x;
        scrollHostRef.current.scrollTop -= mid.y - gridScrollPrev.current.y;
      }
      gridScrollPrev.current = mid;
      return;
    }
    if (!dragSelRef.current) return;
    const { col, row } = gridCellFromEvent(e);
    const { c0, r0 } = dragSelRef.current;
    if (pickingPattern) {
      setPatternDraft({ c0, r0, c1: col, r1: row });
    } else {
      setTileSelRect({ c0, r0, c1: col, r1: row });
      onState({
        stamp: createStampFromTileset(c0, r0, col, row),
        activePatternId: null,
      });
    }
  };

  const onGridUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!gridPointers.current.has(e.pointerId)) return;
    e.stopPropagation();
    gridPointers.current.delete(e.pointerId);
    if (gridPointers.current.size < 2) gridScrollPrev.current = null;
    if (gridPointers.current.size === 0) dragSelRef.current = null;
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
  };

  const marks = useMemo(() => Object.keys(data.collision).map((key) => {
    const cr = tileColRow(Number(key));
    return cr ? { key, col: cr.col, row: cr.row, shape: data.collision[key] } : null;
  }).filter(Boolean) as { key: string; col: number; row: number; shape: TileCollisionShape }[], [data.collision]);

  const animBadges = useMemo(() => Object.keys(animations).map((key) => {
    const cr = tileColRow(Number(key));
    return cr ? { key, col: cr.col, row: cr.row, count: animations[key].frames.length } : null;
  }).filter(Boolean) as { key: string; col: number; row: number; count: number }[], [animations]);

  // Kotak sorotan pilihan aktif dalam grid tileset
  const activeSelectionBox = useMemo(() => {
    if (pickingPattern && patternDraft) {
      return {
        c0: Math.min(patternDraft.c0, patternDraft.c1),
        r0: Math.min(patternDraft.r0, patternDraft.r1),
        c1: Math.max(patternDraft.c0, patternDraft.c1),
        r1: Math.max(patternDraft.r0, patternDraft.r1),
      };
    }
    if (tileSelRect && !state.activePatternId && state.tool !== "collision" && state.tool !== "erase" && !pickingAnim) {
      return {
        c0: Math.min(tileSelRect.c0, tileSelRect.c1),
        r0: Math.min(tileSelRect.r0, tileSelRect.r1),
        c1: Math.max(tileSelRect.c0, tileSelRect.c1),
        r1: Math.max(tileSelRect.r0, tileSelRect.r1),
      };
    }
    if (!state.activePatternId && state.stamp.width === 1 && state.stamp.height === 1 && state.tool !== "collision" && state.tool !== "erase" && !pickingAnim) {
      const cr = tileColRow(state.stamp.cells[0]);
      if (cr) return { c0: cr.col, r0: cr.row, c1: cr.col, r1: cr.row };
    }
    return null;
  }, [pickingPattern, patternDraft, tileSelRect, state.activePatternId, state.stamp, state.tool, pickingAnim]);

  const showTilesetGrid =
    pickingPattern ||
    pickingTerrain ||
    (pickingAnim && animSource === "tiles") ||
    state.tool === "collision" ||
    (state.tab === "tiles" && !pickingAnim);
  const canTransform = !pickingPattern && !pickingAnim && (state.tool === "brush" || state.tool === "rect" || state.tool === "bucket");

  const saveAnimDraft = () => {
    if (animSource === "tiles") {
      if (animTileFrames.length < 2) return;
      onSetAnimation(animTileFrames, animFps);
      onState({ stamp: { width: 1, height: 1, cells: [animTileFrames[0]!] }, activePatternId: null, tab: "anim", tool: "brush" });
    } else {
      const picked = animPatternIds.map((pid) => patterns.find((p) => p.id === pid)).filter(Boolean) as TilePattern[];
      if (picked.length < 2 || !onAddPatternAnimation) return;
      const w = picked[0]!.width, h = picked[0]!.height;
      // Suaikan saiz setiap bingkai ke saiz corak pertama (pad 0 jika berbeza)
      const frames = picked.map((pat) => {
        if (pat.width === w && pat.height === h) return pat.cells.slice();
        const out = new Array<number>(w * h).fill(0);
        for (let y = 0; y < Math.min(h, pat.height); y++) {
          for (let x = 0; x < Math.min(w, pat.width); x++) out[y * w + x] = pat.cells[y * pat.width + x] || 0;
        }
        return out;
      });
      onAddPatternAnimation({
        name: `Anim ${patternAnimations.length + 1}`,
        width: w,
        height: h,
        frames,
        fps: animFps,
      });
      onState({ stamp: { width: w, height: h, cells: frames[0]!.slice() }, activePatternId: null, tab: "anim", tool: "brush" });
    }
    setPickingAnim(false);
    setAnimTileFrames([]);
    setAnimPatternIds([]);
  };

  const toolBtn = (active: boolean) =>
    `flex items-center gap-1 px-1.5 py-1 text-[10px] border shrink-0 ${active ? "bg-[#4a90e2] border-[#4a90e2] text-white" : "bg-[#2a2a2a] border-[#3a3a3a] text-[#ccc] hover:bg-[#333]"}`;
  const tabBtn = (active: boolean) =>
    `px-2 py-0.5 text-[10px] font-semibold border ${active ? "bg-[#3b3b3b] border-[#555] text-white" : "bg-[#1a1a1a] border-[#2e2e2e] text-[#888] hover:text-[#ccc]"}`;

  const savePatternDraft = () => {
    if (!patternDraft) return;
    const stamp = createStampFromTileset(patternDraft.c0, patternDraft.r0, patternDraft.c1, patternDraft.r1);
    onAddPattern({
      name: `Pattern ${patterns.length + 1}`,
      width: stamp.width,
      height: stamp.height,
      cells: stamp.cells,
    });
    onState({ stamp, tab: "patterns", tool: "brush" });
    setPickingPattern(false);
    setPatternDraft(null);
  };

  return (
    <div
      ref={panelRef}
      data-tilemap-palette
      className="absolute left-2 bottom-2 z-20 bg-[#1e1e1e]/97 border border-[#3a3a3a] shadow-xl touch-none select-none flex flex-col"
      style={{
        width: sizeOverride.w ? `${sizeOverride.w}px` : "66.67%",
        height: sizeOverride.h ? `${sizeOverride.h}px` : "210px",
        maxWidth: "calc(100% - 16px)",
        maxHeight: "78%",
      }}
      onPointerDown={stop}
      onPointerMove={stop}
      onPointerUp={stop}
      onWheel={stop}
    >
      {/* Pemegang ubah saiz: tepi atas, tepi kanan, bucu kanan-atas */}
      <div
        data-tilemap-resize="top"
        onPointerDown={(e) => startResize(e, "top")}
        className="absolute -top-1 left-2 right-3 h-2.5 cursor-ns-resize z-30 flex items-center justify-center group"
        title="Drag to resize height"
      >
        <span className="w-8 h-[2px] bg-[#555] group-hover:bg-[#4a90e2]" />
      </div>
      <div
        data-tilemap-resize="right"
        onPointerDown={(e) => startResize(e, "right")}
        className="absolute top-3 bottom-2 -right-1 w-2.5 cursor-ew-resize z-30 flex items-center justify-center group"
        title="Drag to resize width"
      >
        <span className="h-8 w-[2px] bg-[#555] group-hover:bg-[#4a90e2]" />
      </div>
      <div
        data-tilemap-resize="corner"
        onPointerDown={(e) => startResize(e, "corner")}
        className="absolute -top-1 -right-1 w-3.5 h-3.5 cursor-nesw-resize z-40 flex items-center justify-center"
        title="Drag to resize width & height"
      >
        <span className="w-2 h-2 border-t-2 border-r-2 border-[#777] hover:border-[#4a90e2]" />
      </div>

      {/* Bar 1: Tab [Tiles | Patterns] + Alat (boleh skrol jika sempit) + Done (sentiasa kelihatan) */}
      <div className="flex items-center gap-1 px-1.5 py-1 border-b border-[#2a2a2a]">
        <div className="flex items-center gap-1 flex-1 min-w-0 overflow-x-auto">
          <div className="flex shrink-0 mr-1" data-tilemap-tabs>
            <button
              type="button"
              data-tilemap-tab="tiles"
              className={tabBtn(state.tab === "tiles" && !pickingPattern && !pickingAnim)}
              onClick={() => { setPickingPattern(false); setPickingAnim(false); setPickingTerrain(false); onState({ tab: "tiles" }); }}
            >
              Tiles
            </button>
            <button
              type="button"
              data-tilemap-tab="patterns"
              className={tabBtn((state.tab === "patterns" || pickingPattern) && !pickingAnim)}
              onClick={() => {
                setPickingAnim(false);
                setPickingTerrain(false);
                onState({ tab: "patterns", tool: state.tool === "collision" || state.tool === "autotile" ? "brush" : state.tool });
              }}
            >
              Patterns
            </button>
            <button
              type="button"
              data-tilemap-tab="anim"
              className={tabBtn(state.tab === "anim" || pickingAnim)}
              onClick={() => {
                setPickingPattern(false);
                setPickingTerrain(false);
                onState({ tab: "anim", tool: state.tool === "collision" || state.tool === "autotile" ? "brush" : state.tool });
              }}
            >
              Anim
            </button>
          </div>

          {TOOLS.map((t) => (
            <button
              key={t.id}
              type="button"
              data-tile-tool={t.id}
              title={t.hint}
              className={toolBtn(state.tool === t.id && !pickingPattern && !pickingAnim)}
              onClick={() => {
                setPickingPattern(false);
                setPickingAnim(false);
                if (t.id !== "autotile") setPickingTerrain(false);
                onState({ tool: t.id });
              }}
            >
              {t.icon}
              <span className="hidden md:inline">{t.label}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 shrink-0 pl-1 border-l border-[#2a2a2a]">
          {showTilesetGrid && (
            <>
              <button type="button" className={toolBtn(false)} onClick={() => setZoom((z) => Math.max(1, z - 1))} title="Zoom out tileset"><Minus size={10} /></button>
              <button type="button" className={toolBtn(false)} onClick={() => setZoom((z) => Math.min(8, z + 1))} title="Zoom in tileset"><Plus size={10} /></button>
            </>
          )}
          <button
            type="button"
            data-tilemap-done
            className="flex items-center gap-1 px-2 py-1 text-[10px] bg-[#d6d6d6] text-[#111] font-semibold shrink-0"
            onClick={onDone}
          >
            <Check size={11} /> Done
          </button>
        </div>
      </div>

      {/* Bar 2 (kontekstual): Transform / Erase mode / Pattern pick / Autotile / Collision / Anim */}
      {pickingPattern ? (
        <div className="flex items-center gap-1.5 px-2 py-1 border-b border-[#2a2a2a] bg-[#242424]" data-pattern-picker-bar>
          <span className="text-[10px] text-[#ddd] flex-1 truncate">
            {patternDraft
              ? `Selected ${Math.abs(patternDraft.c1 - patternDraft.c0) + 1}×${Math.abs(patternDraft.r1 - patternDraft.r0) + 1} tiles`
              : "Drag across tiles to select · 2 fingers to scroll"}
          </span>
          <button
            type="button"
            className="px-2 py-0.5 text-[10px] bg-[#2a2a2a] border border-[#3a3a3a] text-[#ccc]"
            onClick={() => { setPickingPattern(false); setPatternDraft(null); }}
          >
            Cancel
          </button>
          <button
            type="button"
            data-pattern-done
            disabled={!patternDraft}
            className="px-2 py-0.5 text-[10px] bg-[#4a90e2] text-white font-semibold disabled:opacity-40"
            onClick={savePatternDraft}
          >
            Done
          </button>
        </div>
      ) : state.tool === "erase" ? (
        <div className="flex items-center gap-1 px-2 py-1 border-b border-[#2a2a2a] text-[10px]" data-erase-bar>
          <span className="text-[#999] mr-1">Erase:</span>
          {(["brush", "rect", "bucket"] as EraseShape[]).map((mode) => (
            <button
              key={mode}
              type="button"
              data-erase-shape={mode}
              onClick={() => onState({ eraseShape: mode })}
              className={`px-2 py-0.5 border capitalize ${state.eraseShape === mode ? "bg-red-500/80 border-red-400 text-white" : "bg-[#2a2a2a] border-[#3a3a3a] text-[#ccc]"}`}
            >
              {mode === "brush" ? "Single" : mode === "rect" ? "Rect" : "Bucket"}
            </button>
          ))}
        </div>
      ) : state.tool === "autotile" ? (
        <div className="flex items-center gap-1 px-2 py-1 border-b border-[#2a2a2a] text-[10px] overflow-x-auto" data-autotile-bar>
          {pickingTerrain ? (
            <>
              <span className="text-[#ddd] flex-1 truncate">
                {terrainDraft ? `3×3 block at (${terrainDraft.col}, ${terrainDraft.row})` : "Tap the top-left tile of a 3×3 block below"}
              </span>
              <button type="button" className="px-2 py-0.5 bg-[#2a2a2a] border border-[#3a3a3a] text-[#ccc]" onClick={() => { setPickingTerrain(false); setTerrainDraft(null); }}>Cancel</button>
              <button
                type="button"
                data-terrain-done
                disabled={!terrainDraft}
                className="px-2 py-0.5 bg-[#4a90e2] text-white font-semibold disabled:opacity-40"
                onClick={() => {
                  if (!terrainDraft) return;
                  onAddTerrain(terrainDraft.col, terrainDraft.row);
                  setPickingTerrain(false);
                  setTerrainDraft(null);
                }}
              >
                Done
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                data-terrain-add
                className="flex items-center gap-1 px-2 py-0.5 bg-[#2a2a2a] hover:bg-[#333] border border-[#3a3a3a] text-[#ddd] shrink-0"
                onClick={() => { setPickingTerrain(true); setTerrainDraft(null); }}
              >
                <Plus size={10} /> 3×3 Terrain
              </button>
              {terrains.length === 0 && <span className="text-[#777] text-[9px] ml-1">Add a 3×3 terrain from the tileset to autotile</span>}
              {terrains.map((t) => (
                <span
                  key={t.id}
                  data-terrain-item={t.id}
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 border shrink-0 cursor-pointer ${state.activeTerrainId === t.id ? "bg-[#4a90e2] border-[#4a90e2] text-white" : "bg-[#262626] border-[#3a3a3a] text-[#ccc]"}`}
                  onClick={() => onState({ activeTerrainId: t.id })}
                >
                  <span>{t.name}</span>
                  <button type="button" onClick={(e) => { e.stopPropagation(); onRemoveTerrain(t.id); }} className="opacity-70 hover:opacity-100"><X size={9} /></button>
                </span>
              ))}
            </>
          )}
        </div>
      ) : pickingAnim ? (
        <div className="flex items-center gap-1.5 px-2 py-1 border-b border-[#2a2a2a] bg-[#242424] text-[10px] flex-wrap" data-anim-picker-bar>
          <div className="flex shrink-0">
            <button
              type="button"
              data-anim-source="tiles"
              onClick={() => setAnimSource("tiles")}
              className={`px-2 py-0.5 border ${animSource === "tiles" ? "bg-[#4a90e2] border-[#4a90e2] text-white font-semibold" : "bg-[#1a1a1a] border-[#333] text-[#aaa]"}`}
            >
              From Tiles
            </button>
            <button
              type="button"
              data-anim-source="patterns"
              onClick={() => setAnimSource("patterns")}
              className={`px-2 py-0.5 border ${animSource === "patterns" ? "bg-[#4a90e2] border-[#4a90e2] text-white font-semibold" : "bg-[#1a1a1a] border-[#333] text-[#aaa]"}`}
            >
              From Patterns
            </button>
          </div>
          <span className="text-[#ccc] flex-1 truncate">
            {animSource === "tiles"
              ? (animTileFrames.length === 0 ? "Tap 2+ tiles below in frame order" : `${animTileFrames.length} tile frames`)
              : (animPatternIds.length === 0 ? "Tap 2+ patterns below in frame order" : `${animPatternIds.length} pattern frames`)}
          </span>
          <label className="flex items-center gap-1 text-[#999]">
            FPS
            <input
              type="number"
              min={1}
              max={60}
              value={animFps}
              onChange={(e) => setAnimFps(Math.max(1, Math.min(60, Number(e.target.value) || 6)))}
              className="w-10 bg-[#141414] border border-[#333] px-1 py-0.5 text-[10px] text-white text-center"
            />
          </label>
          <button
            type="button"
            className="px-1.5 py-0.5 bg-[#2a2a2a] border border-[#3a3a3a] text-[#ccc]"
            onClick={() => { setPickingAnim(false); setAnimTileFrames([]); setAnimPatternIds([]); }}
          >
            Cancel
          </button>
          <button
            type="button"
            data-anim-done
            disabled={animSource === "tiles" ? animTileFrames.length < 2 : animPatternIds.length < 2}
            className="px-2 py-0.5 bg-[#4a90e2] text-white font-semibold disabled:opacity-40"
            onClick={saveAnimDraft}
          >
            Done
          </button>
        </div>
      ) : state.tool === "collision" ? (
        <div className="px-2 py-1 text-[9px] text-[#aaa] border-b border-[#2a2a2a]">
          Tap a tile below: none → solid → slope ◢ → slope ◣. Rotated/flipped slopes adapt automatically.
        </div>
      ) : canTransform ? (
        <div className="flex items-center gap-1 px-2 py-0.5 border-b border-[#2a2a2a] text-[10px]" data-transform-bar>
          <button
            type="button"
            data-tile-rotate
            title="Rotate 90° clockwise"
            onClick={() => onState({ transform: { ...state.transform, rot: ((state.transform.rot + 1) % 4) as 0 | 1 | 2 | 3 } })}
            className={toolBtn(state.transform.rot !== 0)}
          >
            <RotateCw size={10} /> {state.transform.rot * 90}°
          </button>
          <button
            type="button"
            data-tile-flip-h
            title="Flip horizontal"
            onClick={() => onState({ transform: { ...state.transform, flipH: !state.transform.flipH } })}
            className={toolBtn(state.transform.flipH)}
          >
            <FlipHorizontal2 size={10} /> H
          </button>
          <button
            type="button"
            data-tile-flip-v
            title="Flip vertical"
            onClick={() => onState({ transform: { ...state.transform, flipV: !state.transform.flipV } })}
            className={toolBtn(state.transform.flipV)}
          >
            <FlipVertical2 size={10} /> V
          </button>
          {(state.transform.rot !== 0 || state.transform.flipH || state.transform.flipV) && (
            <button
              type="button"
              className="px-1.5 py-0.5 text-[9px] text-[#888] hover:text-white"
              onClick={() => onState({ transform: { flipH: false, flipV: false, rot: 0 } })}
            >
              Reset
            </button>
          )}
          <span className="ml-auto text-[9px] text-[#777] truncate">
            {state.stamp.width > 1 || state.stamp.height > 1
              ? `Stamp ${state.stamp.width}×${state.stamp.height}`
              : state.tab === "tiles"
                ? "Drag on tileset for multi-tile"
                : ""}
          </span>
        </div>
      ) : null}

      {/* Kandungan utama: Grid Tileset ATAU Tab Patterns */}
      <div
        ref={scrollHostRef}
        className="flex-1 min-h-0 overflow-auto p-1.5 select-none"
        style={{ touchAction: "pan-x pan-y", WebkitUserSelect: "none", WebkitTouchCallout: "none" }}
        onContextMenu={(e) => e.preventDefault()}
      >
        {pickingAnim && animSource === "patterns" ? (
          <div className="space-y-2" data-anim-pattern-picker>
            {patterns.length === 0 ? (
              <div className="flex items-center gap-2 text-[10px] text-[#888]">
                <span>No patterns saved yet.</span>
                <button
                  type="button"
                  onClick={() => { setPickingAnim(false); onState({ tab: "patterns" }); }}
                  className="px-2 py-1 bg-[#2a2a2a] border border-[#3a3a3a] text-[#ddd]"
                >
                  Go to Patterns
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2 flex-wrap">
                {patterns.map((pat) => {
                  const positions = animPatternIds.map((pid, idx) => (pid === pat.id ? idx + 1 : 0)).filter(Boolean);
                  return (
                    <div
                      key={pat.id}
                      data-anim-pattern-option={pat.id}
                      onClick={() => setAnimPatternIds((prev) => [...prev, pat.id])}
                      className={`relative p-1 border cursor-pointer flex flex-col items-center gap-0.5 ${positions.length > 0 ? "bg-[#1e3326] border-[#4ade80]" : "bg-[#242424] border-[#383838] hover:border-[#555]"}`}
                    >
                      {positions.length > 0 && (
                        <span className="absolute -top-1.5 -left-1.5 px-1 bg-[#16a34a] text-white text-[8px] font-bold">
                          {positions.join(",")}
                        </span>
                      )}
                      <PatternThumb pattern={pat} img={img} tileW={data.tileW} tileH={data.tileH} />
                      <span className="text-[8px] text-[#aaa]">{pat.width}×{pat.height}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : !showTilesetGrid && state.tab === "anim" ? (
          <div className="space-y-2" data-anim-view>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                data-anim-add
                onClick={() => {
                  if (!data.assetUrl) { onChooseImage(); return; }
                  setPickingAnim(true);
                  setAnimTileFrames([]);
                  setAnimPatternIds([]);
                }}
                className="w-12 h-12 flex flex-col items-center justify-center bg-[#262626] hover:bg-[#333] border border-dashed border-[#555] text-[#ccc]"
                title="Create tile or pattern animation"
              >
                <Plus size={16} />
                <span className="text-[8px] mt-0.5">Add</span>
              </button>
              {singleTileAnims.length === 0 && patternAnimations.length === 0 ? (
                <span className="text-[10px] text-[#777]">No animations yet. Click + to animate tiles or patterns.</span>
              ) : (
                <>
                  {singleTileAnims.map(([key, anim]) => {
                    const baseId = Number(key);
                    const active = state.stamp.width === 1 && state.stamp.height === 1 && state.stamp.cells[0] === baseId;
                    return (
                      <div
                        key={`ta-${key}`}
                        data-anim-item={`tile-${key}`}
                        onClick={() => onState({
                          stamp: { width: 1, height: 1, cells: [baseId] },
                          activePatternId: null,
                          tool: state.tool === "erase" || state.tool === "pan" || state.tool === "pipet" || state.tool === "autotile" ? "brush" : state.tool,
                        })}
                        className={`relative p-1 border cursor-pointer flex flex-col items-center gap-0.5 ${active ? "bg-[#2c3a4d] border-[#4a90e2]" : "bg-[#242424] border-[#383838] hover:border-[#555]"}`}
                      >
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); onRemoveAnimation(baseId); }}
                          className="absolute -top-1.5 -right-1.5 w-4 h-4 bg-[#1a1a1a] border border-[#444] text-[#aaa] hover:text-red-400 flex items-center justify-center"
                          title="Delete animation"
                        >
                          <X size={9} />
                        </button>
                        <AnimatedThumb width={1} height={1} frames={anim.frames.map((f) => [f])} fps={anim.fps} img={img} tileW={data.tileW} tileH={data.tileH} />
                        <span className="text-[8px] text-[#aaa]">{anim.frames.length}f · {anim.fps}fps</span>
                      </div>
                    );
                  })}
                  {patternAnimations.map((pa) => {
                    const active = state.activePatternId === pa.id;
                    return (
                      <div
                        key={`pa-${pa.id}`}
                        data-anim-item={pa.id}
                        onClick={() => onState({
                          stamp: { width: pa.width, height: pa.height, cells: pa.frames[0]!.slice() },
                          activePatternId: pa.id,
                          tool: state.tool === "erase" || state.tool === "pan" || state.tool === "pipet" || state.tool === "autotile" ? "brush" : state.tool,
                        })}
                        className={`relative p-1 border cursor-pointer flex flex-col items-center gap-0.5 ${active ? "bg-[#2c3a4d] border-[#4a90e2]" : "bg-[#242424] border-[#383838] hover:border-[#555]"}`}
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onRemovePatternAnimation?.(pa.id);
                            if (active) onState({ activePatternId: null });
                          }}
                          className="absolute -top-1.5 -right-1.5 w-4 h-4 bg-[#1a1a1a] border border-[#444] text-[#aaa] hover:text-red-400 flex items-center justify-center"
                          title="Delete pattern animation"
                        >
                          <X size={9} />
                        </button>
                        <AnimatedThumb width={pa.width} height={pa.height} frames={pa.frames} fps={pa.fps} img={img} tileW={data.tileW} tileH={data.tileH} />
                        <span className="text-[8px] text-[#aaa]">{pa.width}×{pa.height} · {pa.frames.length}f</span>
                      </div>
                    );
                  })}
                </>
              )}
            </div>
          </div>
        ) : !showTilesetGrid && state.tab === "patterns" ? (
          <div className="space-y-2" data-patterns-view>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                data-pattern-add
                onClick={() => {
                  if (!data.assetUrl) { onChooseImage(); return; }
                  setPickingPattern(true);
                  setPatternDraft(null);
                }}
                className="w-12 h-12 flex flex-col items-center justify-center bg-[#262626] hover:bg-[#333] border border-dashed border-[#555] text-[#ccc]"
                title="Create pattern from tileset"
              >
                <Plus size={16} />
                <span className="text-[8px] mt-0.5">Add</span>
              </button>
              {patterns.length === 0 ? (
                <span className="text-[10px] text-[#777]">No patterns yet. Click + to select multiple tiles from the tileset.</span>
              ) : (
                patterns.map((pat) => {
                  const active = state.activePatternId === pat.id;
                  return (
                    <div
                      key={pat.id}
                      data-pattern-item={pat.id}
                      onClick={() => onState({
                        stamp: { width: pat.width, height: pat.height, cells: pat.cells.slice() },
                        activePatternId: pat.id,
                        tool: state.tool === "erase" || state.tool === "pan" || state.tool === "pipet" || state.tool === "autotile" ? "brush" : state.tool,
                      })}
                      className={`relative p-1 border cursor-pointer flex flex-col items-center gap-0.5 ${active ? "bg-[#2c3a4d] border-[#4a90e2]" : "bg-[#242424] border-[#383838] hover:border-[#555]"}`}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemovePattern(pat.id);
                          if (active) onState({ activePatternId: null });
                        }}
                        className="absolute -top-1.5 -right-1.5 w-4 h-4 bg-[#1a1a1a] border border-[#444] text-[#aaa] hover:text-red-400 flex items-center justify-center"
                        title="Delete pattern"
                      >
                        <X size={9} />
                      </button>
                      <PatternThumb pattern={pat} img={img} tileW={data.tileW} tileH={data.tileH} />
                      <span className="text-[8px] text-[#aaa]">{pat.width}×{pat.height}</span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        ) : !data.assetUrl ? (
          <button type="button" onClick={onChooseImage} className="px-3 py-2 text-[10px] bg-[#2a2a2a] border border-[#3a3a3a] text-[#ccc]">
            Choose a tileset image…
          </button>
        ) : !img ? (
          <div className="text-[10px] text-[#777] p-2">Loading tileset…</div>
        ) : cols <= 0 || rows <= 0 ? (
          <div className="text-[10px] text-[#c9a227] p-2">
            The tile size ({data.tileW}×{data.tileH}) is larger than the image ({img.naturalWidth}×{img.naturalHeight}). Set a smaller tile size in the Tilemap panel.
          </div>
        ) : (
          <div
            data-tileset-grid
            className="relative select-none"
            draggable={false}
            onPointerDown={onGridDown}
            onPointerMove={onGridMove}
            onPointerUp={onGridUp}
            onPointerCancel={onGridUp}
            onContextMenu={(e) => e.preventDefault()}
            onDragStart={(e) => e.preventDefault()}
            style={{
              width: cols * tw,
              height: rows * th,
              backgroundImage: `linear-gradient(to right, rgba(255,255,255,0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.14) 1px, transparent 1px), url("${data.assetUrl.replace(/"/g, '\\"')}")`,
              backgroundSize: `${tw}px ${th}px, ${tw}px ${th}px, ${img.naturalWidth * zoom}px ${img.naturalHeight * zoom}px`,
              backgroundRepeat: "repeat, repeat, no-repeat",
              backgroundColor: "#2b2b2b",
              imageRendering: "pixelated",
              cursor: "pointer",
              touchAction: "none",
              userSelect: "none",
              WebkitUserSelect: "none",
              WebkitTouchCallout: "none",
            }}
          >
            {/* Penanda collision pada tileset */}
            {marks.map((m) => (
              <div
                key={m.key}
                data-tile-collision={m.shape}
                title={COLLISION_LABEL[m.shape]}
                className="absolute pointer-events-none"
                style={{
                  left: m.col * tw, top: m.row * th, width: tw, height: th,
                  background: "rgba(250, 204, 21, 0.26)",
                  outline: "1px solid rgba(250, 204, 21, 0.9)",
                  outlineOffset: -1,
                  clipPath: m.shape === "slope-up-right" ? "polygon(0 100%, 100% 0, 100% 100%)" : m.shape === "slope-up-left" ? "polygon(0 0, 100% 100%, 0 100%)" : undefined,
                }}
              />
            ))}
            {/* Penanda petak beranimasi */}
            {animBadges.map((b) => (
              <div
                key={`ab-${b.key}`}
                data-tile-anim-badge
                className="absolute pointer-events-none flex items-end justify-end p-0.5"
                style={{ left: b.col * tw, top: b.row * th, width: tw, height: th }}
              >
                <span className="bg-[#4a90e2] text-white text-[7px] font-bold px-0.5 leading-tight">▶{b.count}</span>
              </div>
            ))}
            {/* Draf bingkai animasi yang sedang dipilih */}
            {pickingAnim && animSource === "tiles" && animTileFrames.map((fid, idx) => {
              const cr = tileColRow(fid);
              if (!cr) return null;
              return (
                <div
                  key={`af-${idx}-${fid}`}
                  className="absolute pointer-events-none flex items-start justify-start p-0.5"
                  style={{ left: cr.col * tw, top: cr.row * th, width: tw, height: th, outline: "2px solid #4ade80", outlineOffset: -2 }}
                >
                  <span className="bg-[#111]/85 text-[#4ade80] text-[8px] font-bold px-0.5 leading-tight">{idx + 1}</span>
                </div>
              );
            })}
            {/* Draf blok 3×3 terrain */}
            {pickingTerrain && terrainDraft && (
              <div
                data-terrain-draft
                className="absolute pointer-events-none"
                style={{
                  left: terrainDraft.col * tw,
                  top: terrainDraft.row * th,
                  width: Math.min(3, cols - terrainDraft.col) * tw,
                  height: Math.min(3, rows - terrainDraft.row) * th,
                  outline: "2px solid #4ade80",
                  outlineOffset: -2,
                  background: "rgba(74, 222, 128, 0.16)",
                }}
              />
            )}
            {/* Kotak pilihan petak / corak */}
            {activeSelectionBox && !pickingTerrain && (
              <div
                data-tile-selected
                className="absolute pointer-events-none"
                style={{
                  left: activeSelectionBox.c0 * tw,
                  top: activeSelectionBox.r0 * th,
                  width: (activeSelectionBox.c1 - activeSelectionBox.c0 + 1) * tw,
                  height: (activeSelectionBox.r1 - activeSelectionBox.r0 + 1) * th,
                  outline: "2px solid #4a90e2",
                  outlineOffset: -2,
                  background: "rgba(74, 144, 226, 0.14)",
                }}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** Sel di sepanjang garisan (Bresenham) — seretan laju tak meninggalkan lompang. */
function cellsBetween(a: { x: number; y: number }, b: { x: number; y: number }): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  let x0 = a.x, y0 = a.y;
  const x1 = b.x, y1 = b.y;
  const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  let guard = 0;
  while (guard++ < 4096) {
    out.push({ x: x0, y: y0 });
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x0 += sx; }
    if (e2 < dx) { err += dx; y0 += sy; }
  }
  return out;
}

type View = { x: number; y: number; z: number };

const TOUCH_PINCH_DELAY_MS = 85;
const TOUCH_ROLLBACK_MS = 260;

/**
 * Lapisan sentuhan atas kanvas semasa mod lukis.
 * Menyokong: Brush (1×1 & cap berbilang petak), Rect fill, Bucket fill,
 * Pipet, Erase (Single / Rect / Bucket), Autotile, dan 2-jari zoom/gerak.
 *
 * PERLINDUNGAN 2-JARI TOUCHSCREEN (v1.6.2):
 *  - Untuk `pointerType === "touch"`, lukisan awal ditangguhkan 85ms; jika
 *    jari kedua menyentuh dalam tempoh itu, lukisan dibatalkan serta-merta
 *    (sifar petak sesat) dan terus masuk zoom/pan 2 jari.
 *  - Jika jari kedua mendarat sedikit lewat (≤260ms & jari pertama hampir
 *    tidak bergerak), data tilemap dipulihkan ke snapshot sebelum sentuhan.
 *  - `pinchLock` mengunci lukisan sehingga SEMUA jari diangkat — mengangkat
 *    satu jari lebih awal selepas zoom tidak mencetuskan lukisan sesat.
 */
export function TilemapPaintLayer({
  data,
  origin,
  state,
  view,
  getView,
  applyView,
  commitView,
  onStamp,
  onPaintCells,
  onFillRect,
  onBucket,
  onEraseCells,
  onEraseRect,
  onEraseBucket,
  onAutotile,
  onPipet,
  onRestoreData,
  onStrokeStart,
  onStrokeEnd,
}: {
  data: TilemapData;
  origin: { x: number; y: number; rot: number };
  state: TilePaintState;
  view: View;
  getView: () => View;
  applyView: (next: View) => void;
  commitView: () => void;
  onStamp: (x: number, y: number, stamp: TileStamp) => void;
  onPaintCells: (cells: { x: number; y: number; id: number }[]) => void;
  onFillRect: (x0: number, y0: number, x1: number, y1: number, stamp: TileStamp) => void;
  onBucket: (x: number, y: number, stamp: TileStamp) => void;
  onEraseCells: (coords: { x: number; y: number }[]) => void;
  onEraseRect: (x0: number, y0: number, x1: number, y1: number) => void;
  onEraseBucket: (x: number, y: number) => void;
  onAutotile: (coords: { x: number; y: number }[]) => void;
  onPipet: (cell: number) => void;
  onRestoreData?: (snapshot: TilemapData) => void;
  onStrokeStart?: () => void;
  onStrokeEnd?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinchLock = useRef(false);
  const stroke = useRef<{
    last: { x: number; y: number } | null;
    anchor: { x: number; y: number } | null;
    rectStart: { x: number; y: number } | null;
    panning: boolean;
  }>({ last: null, anchor: null, rectStart: null, panning: false });
  const strokeMeta = useRef<{
    before: TilemapData | null;
    startedAt: number;
    startX: number;
    startY: number;
    maxMove: number;
    committed: boolean;
  }>({ before: null, startedAt: 0, startX: 0, startY: 0, maxMove: 0, committed: false });
  const pendingTouch = useRef<{
    timer: ReturnType<typeof setTimeout>;
    flush: () => void;
  } | null>(null);
  const pinch = useRef<{ dist: number; z: number; pos: { x: number; y: number }; center: { x: number; y: number } } | null>(null);
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null);
  const [rect, setRect] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [gesturing, setGesturing] = useState(false);

  const cancelPendingTouch = () => {
    if (pendingTouch.current) {
      clearTimeout(pendingTouch.current.timer);
      pendingTouch.current = null;
    }
  };
  useEffect(() => cancelPendingTouch, []);

  const effectiveStamp = useMemo(
    () => transformStamp(state.stamp, state.transform),
    [state.stamp, state.transform],
  );
  const isSingleStamp = effectiveStamp.width === 1 && effectiveStamp.height === 1;
  const tool = state.tool;
  const isRectMode = tool === "rect" || (tool === "erase" && state.eraseShape === "rect");
  const isBucketMode = tool === "bucket" || (tool === "erase" && state.eraseShape === "bucket");
  const isCanvasActive = tool === "brush" || tool === "rect" || tool === "bucket" || tool === "erase" || tool === "pipet" || tool === "autotile";

  const cellAt = (clientX: number, clientY: number) => {
    const box = ref.current!.getBoundingClientRect();
    const v = getView();
    const wx = (clientX - box.left - v.x) / v.z;
    const wy = (clientY - box.top - v.y) / v.z;
    return worldToCell(data, origin.x, origin.y, origin.rot, wx, wy);
  };

  const commitInitial = (cell: { x: number; y: number }) => {
    if (strokeMeta.current.committed || pinchLock.current) return;
    strokeMeta.current.committed = true;
    if (tool === "pipet") {
      const id = data.chunks[`${Math.floor(cell.x / 16)},${Math.floor(cell.y / 16)}`]?.[(((cell.y % 16) + 16) % 16) * 16 + (((cell.x % 16) + 16) % 16)] || 0;
      if (id > 0) onPipet(id);
      return;
    }
    onStrokeStart?.();
    if (isBucketMode) {
      if (tool === "erase") onEraseBucket(cell.x, cell.y);
      else onBucket(cell.x, cell.y, effectiveStamp);
      return;
    }
    if (isRectMode) {
      stroke.current = { last: cell, anchor: cell, rectStart: cell, panning: false };
      setRect({ x0: cell.x, y0: cell.y, x1: cell.x, y1: cell.y });
      return;
    }
    stroke.current = { last: cell, anchor: cell, rectStart: null, panning: false };
    if (tool === "erase") {
      onEraseCells([cell]);
    } else if (tool === "autotile") {
      onAutotile([cell]);
    } else if (isSingleStamp) {
      onPaintCells([{ x: cell.x, y: cell.y, id: effectiveStamp.cells[0] || 0 }]);
    } else {
      onStamp(cell.x, cell.y, effectiveStamp);
    }
  };

  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size >= 2) {
      pinchLock.current = true;
      cancelPendingTouch();
      // Jika jari pertama baru saja melukis 1 petak (mendarat beberapa ms sebelum jari kedua), undur petak sesat itu!
      const meta = strokeMeta.current;
      if (meta.committed && meta.before && (performance.now() - meta.startedAt <= TOUCH_ROLLBACK_MS) && meta.maxMove < 28) {
        onRestoreData?.(meta.before);
      }
      if (meta.committed) onStrokeEnd?.();
      strokeMeta.current = { before: null, startedAt: 0, startX: 0, startY: 0, maxMove: 0, committed: false };
      stroke.current = { last: null, anchor: null, rectStart: null, panning: false };
      setRect(null);
      setHover(null);
      setGesturing(true);
      pinch.current = null;
      return;
    }
    if (pinchLock.current) return;
    const mousePan = e.pointerType === "mouse" && e.button !== 0;
    if (!isCanvasActive || mousePan) {
      stroke.current = { last: null, anchor: null, rectStart: null, panning: true };
      return;
    }
    const cell = cellAt(e.clientX, e.clientY);
    strokeMeta.current = {
      before: data,
      startedAt: performance.now(),
      startX: e.clientX,
      startY: e.clientY,
      maxMove: 0,
      committed: false,
    };
    if (e.pointerType === "touch") {
      // Tangguhkan sebentar untuk membezakan ketikan/sapuan 1 jari vs cubitan 2 jari
      const flush = () => {
        cancelPendingTouch();
        if (pinchLock.current || pointers.current.size > 1) return;
        commitInitial(cell);
      };
      pendingTouch.current = { timer: setTimeout(flush, TOUCH_PINCH_DELAY_MS), flush };
    } else {
      commitInitial(cell);
    }
  };

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const prev = pointers.current.get(e.pointerId);
    if (!prev) {
      if (isCanvasActive && e.pointerType === "mouse") setHover(cellAt(e.clientX, e.clientY));
      return;
    }
    e.preventDefault();
    const cur = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, cur);
    if (pointers.current.size >= 2) {
      const pts = Array.from(pointers.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const center = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      if (!pinch.current) {
        const v = getView();
        pinch.current = { dist: Math.max(1, dist), z: v.z, pos: { x: v.x, y: v.y }, center };
      } else {
        const p = pinch.current;
        const box = ref.current!.getBoundingClientRect();
        const newZ = Math.min(5, Math.max(0.1, p.z * (dist / p.dist)));
        const cx0 = p.center.x - box.left, cy0 = p.center.y - box.top;
        const worldX = (cx0 - p.pos.x) / p.z, worldY = (cy0 - p.pos.y) / p.z;
        applyView({ x: center.x - box.left - worldX * newZ, y: center.y - box.top - worldY * newZ, z: newZ });
      }
      return;
    }
    if (pinchLock.current) return;
    if (stroke.current.panning) {
      const v = getView();
      applyView({ ...v, x: v.x + (cur.x - prev.x), y: v.y + (cur.y - prev.y) });
      return;
    }
    const moved = Math.hypot(e.clientX - strokeMeta.current.startX, e.clientY - strokeMeta.current.startY);
    if (moved > strokeMeta.current.maxMove) strokeMeta.current.maxMove = moved;
    if (pendingTouch.current && moved > 12) {
      pendingTouch.current.flush();
    }
    if (!isCanvasActive || !stroke.current.last) return;
    const cell = cellAt(e.clientX, e.clientY);
    if (isRectMode && stroke.current.rectStart) {
      const s = stroke.current.rectStart;
      setRect({ x0: s.x, y0: s.y, x1: cell.x, y1: cell.y });
      return;
    }
    const last = stroke.current.last;
    if (cell.x === last.x && cell.y === last.y) return;

    if (tool === "erase") {
      onEraseCells(cellsBetween(last, cell).slice(1));
      stroke.current.last = cell;
    } else if (tool === "autotile") {
      onAutotile(cellsBetween(last, cell).slice(1));
      stroke.current.last = cell;
    } else if (tool === "brush") {
      if (isSingleStamp) {
        const id = effectiveStamp.cells[0] || 0;
        onPaintCells(cellsBetween(last, cell).slice(1).map((c) => ({ x: c.x, y: c.y, id })));
        stroke.current.last = cell;
      } else if (stroke.current.anchor) {
        // Berus berbilang petak: cap mengikut langkah saiz corak supaya tak bertindih comot.
        const a = stroke.current.anchor;
        const sx = a.x + Math.floor((cell.x - a.x) / effectiveStamp.width) * effectiveStamp.width;
        const sy = a.y + Math.floor((cell.y - a.y) / effectiveStamp.height) * effectiveStamp.height;
        if (sx !== last.x || sy !== last.y) {
          onStamp(sx, sy, effectiveStamp);
          stroke.current.last = { x: sx, y: sy };
        }
      }
    }
  };

  const onUp = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const had = pointers.current.has(e.pointerId);
    pointers.current.delete(e.pointerId);
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    if (!had) return;
    if (pointers.current.size < 2) pinch.current = null;
    if (pointers.current.size === 0) {
      if (pendingTouch.current) {
        const pt = pendingTouch.current;
        cancelPendingTouch();
        if (!pinchLock.current && e.type !== "pointercancel") {
          // Ketikan pantas 1 jari (< 85ms): laksanakan lukisan terus!
          pt.flush();
        }
      }
      if (isRectMode && stroke.current.rectStart && rect && !pinchLock.current && e.type !== "pointercancel") {
        if (tool === "erase") onEraseRect(rect.x0, rect.y0, rect.x1, rect.y1);
        else onFillRect(rect.x0, rect.y0, rect.x1, rect.y1, effectiveStamp);
      }
      if (strokeMeta.current.committed) onStrokeEnd?.();
      setRect(null);
      const moved = gesturing || stroke.current.panning || pinchLock.current;
      pinchLock.current = false;
      strokeMeta.current = { before: null, startedAt: 0, startX: 0, startY: 0, maxMove: 0, committed: false };
      stroke.current = { last: null, anchor: null, rectStart: null, panning: false };
      setGesturing(false);
      if (moved) commitView();
    }
  };

  const onWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const box = ref.current!.getBoundingClientRect();
    const v = getView();
    const newZ = Math.min(5, Math.max(0.1, v.z * (e.deltaY > 0 ? 0.9 : 1.1)));
    const px = e.clientX - box.left, py = e.clientY - box.top;
    const wx = (px - v.x) / v.z, wy = (py - v.y) / v.z;
    applyView({ x: px - wx * newZ, y: py - wy * newZ, z: newZ });
    commitView();
  };

  const box = ref.current?.getBoundingClientRect();
  let grid: React.ReactNode = null;
  if (!gesturing && box && origin.rot === 0) {
    const x0 = Math.floor(((0 - view.x) / view.z - origin.x) / data.cellW) - 1;
    const y0 = Math.floor(((0 - view.y) / view.z - origin.y) / data.cellH) - 1;
    const x1 = Math.ceil(((box.width - view.x) / view.z - origin.x) / data.cellW) + 1;
    const y1 = Math.ceil(((box.height - view.y) / view.z - origin.y) / data.cellH) + 1;
    if (data.cellW * view.z >= 6 && data.cellH * view.z >= 6 && (x1 - x0) * (y1 - y0) < 60000) {
      const line = "rgba(255,255,255,0.10)";
      grid = (
        <div
          data-tilemap-grid
          className="absolute pointer-events-none"
          style={{
            left: x0 * data.cellW, top: y0 * data.cellH,
            width: (x1 - x0) * data.cellW, height: (y1 - y0) * data.cellH,
            backgroundImage: `linear-gradient(to right, ${line} ${1 / view.z}px, transparent ${1 / view.z}px), linear-gradient(to bottom, ${line} ${1 / view.z}px, transparent ${1 / view.z}px)`,
            backgroundSize: `${data.cellW}px ${data.cellH}px`,
          }}
        />
      );
    }
  }
  const outline = (x0: number, y0: number, x1: number, y1: number, color: string, key: string) => (
    <div
      key={key}
      data-tilemap-preview={key}
      className="absolute pointer-events-none"
      style={{
        left: Math.min(x0, x1) * data.cellW, top: Math.min(y0, y1) * data.cellH,
        width: (Math.abs(x1 - x0) + 1) * data.cellW, height: (Math.abs(y1 - y0) + 1) * data.cellH,
        outline: `${2 / view.z}px solid ${color}`, outlineOffset: -1 / view.z,
        background: tool === "erase" ? "rgba(248,113,113,0.18)" : tool === "autotile" ? "rgba(74,222,128,0.18)" : "rgba(74,144,226,0.18)",
      }}
    />
  );

  const hoverW = tool === "brush" ? effectiveStamp.width : 1;
  const hoverH = tool === "brush" ? effectiveStamp.height : 1;

  return (
    <div
      ref={ref}
      data-tilemap-paint-layer={tool}
      className="absolute inset-0 z-[5] touch-none"
      style={{ cursor: isCanvasActive ? "crosshair" : "grab" }}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onPointerLeave={() => setHover(null)}
      onWheel={onWheel}
      onContextMenu={(e) => e.preventDefault()}
    >
      {!gesturing && (
        <div className="absolute pointer-events-none" style={{ left: 0, top: 0, width: 0, height: 0, transformOrigin: "0 0", transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }}>
          <div className="absolute" style={{ left: origin.x, top: origin.y, width: 0, height: 0, transformOrigin: "0 0", transform: `rotate(${origin.rot}deg)` }}>
            {grid}
            {rect && outline(rect.x0, rect.y0, rect.x1, rect.y1, tool === "erase" ? "#f87171" : "#4a90e2", "rect")}
            {!rect && hover && isCanvasActive && outline(
              hover.x,
              hover.y,
              hover.x + hoverW - 1,
              hover.y + hoverH - 1,
              tool === "erase" ? "#f87171" : tool === "autotile" ? "#4ade80" : "#4a90e2",
              "hover",
            )}
          </div>
        </div>
      )}
    </div>
  );
}
