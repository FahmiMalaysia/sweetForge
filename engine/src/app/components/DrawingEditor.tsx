"use client";
/* eslint-disable */
/**
 * DrawingEditor v3 — Free Draw Editor with Selection + Lock.
 *
 * UPGRADES:
 * - Lock button (top right) — ON = camera/zoom only, OFF = draw mode
 * - Selection tool: rect select + free/lasso select
 * - Selection popup: delete, duplicate, close (top center)
 * - Selection transform: move, scale, rotate
 * - Undo/redo: detect multi-touch strokes (save history on each stroke end)
 * - Selection mode popup (rect vs free) — appears above sidebar button
 */
import React, { useState, useRef, useCallback, useEffect } from "react";
import { X, Save, Undo, Redo, Upload, MoreVertical, Plus, Trash2, Copy, ChevronUp, ChevronDown, Eye, EyeOff, Layers, Pencil, Eraser, MousePointer2, Download, Lock, Unlock, Square, Spline, RotateCw, PaintBucket, Circle, Box } from "lucide-react";
import { cn } from "@/lib/utils";
import { ColorPickerButton, ColorWheelPicker } from "@/app/components/CustomColorPicker";
import { DragDial } from "@/app/components/DragDial";

export interface DrawShape {
  id: string;
  type: "box" | "circle";
  x: number; y: number;
  w: number; h: number;
  rotation: number; // degrees
  cornerRadius: number;
  fillColor: string;
  strokeColor: string;
  strokeWidth: number;
  opacity: number; // 0-1
}

export interface DrawAsset {
  id: string;
  name: string;
  pngUrl: string;
  width: number;
  height: number;
  /** Saved PNG/workspace size may be larger than the visible frame. */
  workspaceWidth?: number;
  workspaceHeight?: number;
  /** Visible frame/crop rectangle inside workspace. */
  frameWidth?: number;
  frameHeight?: number;
  originX?: number;
  originY?: number;
  layers: { id: string; name: string; visible: boolean; opacity: number; dataUrl: string }[];
  shapes?: DrawShape[];
  createdAt: number;
  updatedAt: number;
}

interface Props {
  open: boolean;
  onClose: () => void;
  onSave: (asset: DrawAsset) => void;
  editingAsset?: DrawAsset | null;
  existingAssets?: { id: string; name: string; url: string }[];
}

let _uid = 0;
const uid = (p: string) => `${p}_${Date.now().toString(36)}_${++_uid}`;
const WORKSPACE_PAD = 512; // drawable area around the visible frame

type Tool = "brush" | "eraser" | "select" | "bucket" | "shape";
type SelectMode = "rect" | "lasso";

interface SelectionRect { x: number; y: number; w: number; h: number; }

export function DrawingEditor({ open, onClose, onSave, editingAsset, existingAssets = [] }: Props) {
  // canvasW/canvasH sebagai STATE supaya adjustCanvasRatio boleh tukar
  const [canvasW, setCanvasW] = useState(1024);
  const [canvasH, setCanvasH] = useState(576);
  const originX = WORKSPACE_PAD;
  const originY = WORKSPACE_PAD;
  const workspaceW = canvasW + WORKSPACE_PAD * 2;
  const workspaceH = canvasH + WORKSPACE_PAD * 2;

  const [tool, setTool] = useState<Tool>("brush");
  const [color, setColor] = useState("#ff0000");
  const [brushSize, setBrushSize] = useState(8);
  const [assetName, setAssetName] = useState("New Sprite");
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const [showCanvasAdjust, setShowCanvasAdjust] = useState(false);
  const [showImportPopup, setShowImportPopup] = useState(false);
  const [showLayerPopup, setShowLayerPopup] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [locked, setLocked] = useState(false); // Lock = draw locked (camera free). Unlock = draw mode (zoom locked while drawing)

  // Brush size popup
  const [showBrushPopup, setShowBrushPopup] = useState(false);

  // Shape system — special vector objects (not part of rasterized layers)
  const [shapes, setShapes] = useState<DrawShape[]>([]);
  const [selectedShapeId, setSelectedShapeId] = useState<string | null>(null);
  const [showShapeAddPopup, setShowShapeAddPopup] = useState(false);
  const [showShapesPanel, setShowShapesPanel] = useState(false);
  const [showShapeProps, setShowShapeProps] = useState(false);
  const [shapeDragMode, setShapeDragMode] = useState<"none" | "move" | "resize" | "rotate">("none");
  const shapeDragRef = useRef<{startX: number, startY: number, origShape: DrawShape} | null>(null);

  // Selection state + cached pixel data
  const [selectMode, setSelectMode] = useState<SelectMode>("rect");
  const [showSelectPopup, setShowSelectPopup] = useState(false);
  const [showSelectPopupMode, setShowSelectPopupMode] = useState(false);
  const [selection, setSelection] = useState<SelectionRect | null>(null);
  const [isSelecting, setIsSelecting] = useState(false);
  const [lassoPath, setLassoPath] = useState<{x: number, y: number}[]>([]);
  const [selTransform, setSelTransform] = useState<"none" | "move" | "scale" | "rotate">("none");
  const [selStart, setSelStart] = useState<{x: number, y: number} | null>(null);
  const selCanvasRef = useRef<HTMLCanvasElement>(null); // offscreen for selected pixels
  const selPixelsRef = useRef<{canvas: HTMLCanvasElement | null, x: number, y: number}>({canvas: null, x: 0, y: 0});

  // Layers
  const [layers, setLayers] = useState<{ id: string; name: string; visible: boolean; opacity: number; canvas: HTMLCanvasElement }[]>([]);
  const [activeLayerIdx, setActiveLayerIdx] = useState(0);

  // Drawing
  const displayRef = useRef<HTMLCanvasElement>(null);
  const isDrawing = useRef(false);
  const lastPt = useRef<{x: number, y: number} | null>(null);
  const panRef = useRef<{x: number, y: number} | null>(null);
  // Active pointers tracking — Map<pointerId, {x, y}> untuk multi-touch detection.
  // UPGRADE: guna Map (bukan Set) supaya boleh track posisi setiap pointer untuk pinch.
  const activePointersRef = useRef<Map<number, {x: number, y: number}>>(new Map());
  // Track bila 2+ pointers aktif → camera mode (pan/zoom), drawing DIBLOK.
  // Bila pinch berakhir (tinggal 1 pointer), JANGAN resume drawing dari pointer tinggal
  // sebab user mungkin tengah angkat jari kedua. Tunggu pointerdown baru.
  const pinchActiveRef = useRef(false);
  // DEFERRED INITIAL DOT — bila user touch dengan 1 jari, kita DELAY commit dot
  // selama 80ms. Kalau dalam tempoh tu 2nd jari turun (intent zoom), cancel dot
  // sepenuhnya → zero "accidental mark" semasa zoom. Sebelum ni, dot terus dilukis
  // pada pointerdown, jadi sekejap sebelum 2nd finger detected, satu dot keluar.
  const pendingDotRef = useRef<{x: number, y: number, tool: string, timer: any} | null>(null);
  const DOT_DEFER_MS = 80;
  // STROKE MOVEMENT TRACKING — track total distance drawn untuk detect "accidental
  // single dot" (no movement). Kalau stroke < 2px total movement, jangan saveHistory
  // sebab ia bukan stroke sebenar — just noise dari touch sensitivity.
  const strokeMovedRef = useRef(false);
  // PINCH RAF THROTTLE — guna requestAnimationFrame untuk batch setState calls
  // supaya pinch tak trigger 60+ setScale/setOffset per second (causes React jank).
  const pinchRafRef = useRef<number | null>(null);
  const pinchPendingRef = useRef<{scale: number, offsetX: number, offsetY: number} | null>(null);
  const [offset, setOffset] = useState({x: 0, y: 0});
  const [scale, setScale] = useState(1);
  // Refs untuk scale & offset supaya handlers (pinch/wheel) tak stale closure
  const scaleRef = useRef(1);
  const offsetRef = useRef({x: 0, y: 0});
  useEffect(() => { scaleRef.current = scale; }, [scale]);
  useEffect(() => { offsetRef.current = offset; }, [offset]);
  const pinchRef = useRef<{dist: number, midX: number, midY: number, canvasX: number, canvasY: number, scale: number, offX: number, offY: number} | null>(null);
  const activeStrokeRef = useRef(false); // track if a stroke is happening (for multi-touch undo)
  // VISUAL: tunjuk status camera mode bila 2-finger aktif (feedback ke user).
  const [cameraModeActive, setCameraModeActive] = useState(false);
  // 3-FINGER SWIPE GESTURE — undo (swipe left) / redo (swipe right).
  // Track posisi awal 3-finger untuk detect arah swipe.
  const threeFingerRef = useRef<{startX: number, startY: number, startTime: number} | null>(null);
  // BRUSH PREVIEW CURSOR — tunjuk circle mengikut brush size pada canvas.
  // (PERF: state dah diganti dengan brushCursorRef + direct DOM update.)
  // DOUBLE-TAP 2-FINGER — reset view ke fit. Track last tap time.
  const lastTwoFingerTapRef = useRef<number>(0);

  // History
  const historyRef = useRef<string[][]>([]);
  const histIdxRef = useRef(-1);
  const [histVer, setHistVer] = useState(0);

  // PERF FIX (BOTTLENECK — "lag gila bila adjust box/circle"):
  // Checker grid + frame guide adalah STATIC — hanya berubah bila canvas
  // (frame) size berubah. Sebelum ni, SETIAP composite() melukis semula
  // ~12,800 fillRect (checker 16px atas workspace 2048×1600) + ~100 garis
  // grid + frame guide. composite() pula dipanggil pada setiap perubahan
  // shape (setiap pointermove semasa drag X/Y/W/H/rot/opacity di panel
  // properties) → main thread tersumbat puluhan ms setiap event → FPS
  // drop teruk. Sekarang: bake SEKALI dalam offscreen canvas, blit dengan
  // SATU drawImage per composite.
  const bgCacheRef = useRef<{ key: string; bg: HTMLCanvasElement; overlay: HTMLCanvasElement } | null>(null);

  // PERF: rAF-batch untuk shape drag di canvas (move/resize/rotate).
  // pointermove boleh fire 120+/saat — tanpa batching, setiap event trigger
  // setShapes + re-render penuh + composite. Dengan batching: maksimum SATU
  // update per animation frame.
  const shapeDragPendingRef = useRef<{ id: string; patch: Partial<DrawShape> } | null>(null);
  const shapeDragRafRef = useRef<number | null>(null);

  // PERF: brush preview cursor — dikawal terus via DOM (bukan React state)
  // supaya pointermove semasa hover TIDAK trigger re-render penuh editor.
  const brushCursorRef = useRef<HTMLDivElement | null>(null);

  const makeLayerCanvas = (w = workspaceW, h = workspaceH) => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  };

  const drawCheckerGrid = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    const cs = 16;
    // --- Outer workspace: dark grid ---
    ctx.fillStyle = "#1b1b1b";
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += cs) {
      for (let x = 0; x < w; x += cs) {
        ctx.fillStyle = ((x / cs + y / cs) % 2 === 0) ? "#252525" : "#303030";
        ctx.fillRect(x, y, cs, cs);
      }
    }
    // fine grid lines across full workspace (subtle, for outer area)
    ctx.strokeStyle = "rgba(255,255,255,0.045)";
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 64) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = 0; y < h; y += 64) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }

    // --- Inner frame: light gray grid lines (more visible, helps user see drawing area) ---
    ctx.save();
    ctx.beginPath();
    ctx.rect(originX, originY, canvasW, canvasH);
    ctx.clip();
    // Lighter grid lines inside the frame supaya kawasan lukis nampak jelas
    ctx.strokeStyle = "rgba(200,200,200,0.12)"; // light gray, lebih cerah dari luar
    ctx.lineWidth = 1;
    for (let x = originX; x <= originX + canvasW; x += 64) { ctx.beginPath(); ctx.moveTo(x, originY); ctx.lineTo(x, originY + canvasH); ctx.stroke(); }
    for (let y = originY; y <= originY + canvasH; y += 64) { ctx.beginPath(); ctx.moveTo(originX, y); ctx.lineTo(originX + canvasW, y); ctx.stroke(); }
    ctx.restore();
  };

  const drawFrameGuide = (ctx: CanvasRenderingContext2D) => {
    ctx.save();
    // dim the outside frame — lebih gelap supaya kawasan luar jelas berbeza
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.fillRect(0, 0, workspaceW, originY);
    ctx.fillRect(0, originY + canvasH, workspaceW, workspaceH - originY - canvasH);
    ctx.fillRect(0, originY, originX, canvasH);
    ctx.fillRect(originX + canvasW, originY, workspaceW - originX - canvasW, canvasH);
    // visible frame boundary — ORANGE dashed border supaya kawasan lukis menonjol & menggangu (sebagaimana diminta)
    ctx.strokeStyle = "rgba(255, 140, 0, 0.95)"; // orange
    ctx.lineWidth = 2.5;
    ctx.setLineDash([10, 6]);
    ctx.strokeRect(originX + 0.5, originY + 0.5, canvasW - 1, canvasH - 1);
    ctx.setLineDash([]);
    // Solid orange glow/outline supaya lebih menonjol
    ctx.strokeStyle = "rgba(255, 140, 0, 0.5)";
    ctx.lineWidth = 1;
    ctx.strokeRect(originX - 1, originY - 1, canvasW + 2, canvasH + 2);
    // Inner white border supaya frame jelas
    ctx.strokeStyle = "rgba(255,255,255,0.20)";
    ctx.lineWidth = 1;
    ctx.strokeRect(originX + 0.5, originY + 0.5, canvasW - 1, canvasH - 1);
    ctx.restore();
  };

  // Init
  useEffect(() => {
    if (!open) return;
    const frameW = editingAsset?.frameWidth || (editingAsset?.workspaceWidth ? (editingAsset.frameWidth || canvasW) : (editingAsset?.width || canvasW));
    const frameH = editingAsset?.frameHeight || (editingAsset?.workspaceHeight ? (editingAsset.frameHeight || canvasH) : (editingAsset?.height || canvasH));
    const nextWorkspaceW = frameW + WORKSPACE_PAD * 2;
    const nextWorkspaceH = frameH + WORKSPACE_PAD * 2;
    setCanvasW(frameW);
    setCanvasH(frameH);

    if (editingAsset && editingAsset.layers?.length > 0) {
      setAssetName(editingAsset.name);
      const oldHasWorkspace = !!editingAsset.workspaceWidth || !!editingAsset.originX || editingAsset.width > frameW || editingAsset.height > frameH;
      const loaded = editingAsset.layers.map(l => {
        const c = document.createElement("canvas");
        c.width = nextWorkspaceW; c.height = nextWorkspaceH;
        const ctx = c.getContext("2d")!;
        if (l.dataUrl) {
          const img = new Image();
          img.onload = () => {
            if (oldHasWorkspace) {
              ctx.drawImage(img, 0, 0, nextWorkspaceW, nextWorkspaceH);
            } else {
              // Old assets were saved as frame-only. Put them inside the new workspace frame.
              ctx.drawImage(img, WORKSPACE_PAD, WORKSPACE_PAD, frameW, frameH);
            }
            composite();
          };
          img.src = l.dataUrl;
        }
        return { id: l.id, name: l.name, visible: l.visible, opacity: l.opacity, canvas: c };
      });
      setLayers(loaded);
      setActiveLayerIdx(0);
    } else {
      const c = document.createElement("canvas");
      c.width = nextWorkspaceW; c.height = nextWorkspaceH;
      setLayers([{ id: uid("l"), name: "Layer 1", visible: true, opacity: 1, canvas: c }]);
    }
    historyRef.current = [];
    histIdxRef.current = -1;
    setHistVer(v => v + 1);
    setOffset({x: 0, y: 0});
    setScale(1);
    setLocked(false);
    setSelection(null);
    setShowSelectPopup(false);
    const shapeOffsetX = editingAsset?.workspaceWidth ? 0 : WORKSPACE_PAD;
    const shapeOffsetY = editingAsset?.workspaceHeight ? 0 : WORKSPACE_PAD;
    setShapes((editingAsset?.shapes || []).map(sh => ({...sh, x: sh.x + shapeOffsetX, y: sh.y + shapeOffsetY})));
    setSelectedShapeId(null);
    setShowShapeProps(false);
    setTimeout(() => {
      setLayers(prevLayers => {
        const initialSnap = prevLayers.map(l => {
          const ctx = l.canvas.getContext("2d")!;
          return ctx.getImageData(0, 0, l.canvas.width, l.canvas.height);
        });
        historyRef.current = [initialSnap as any];
        histIdxRef.current = 0;
        setHistVer(v => v + 1);
        return prevLayers;
      });
    }, 150);
  }, [open, editingAsset]);

  const activeLayer = layers[activeLayerIdx];

  const composite = useCallback(() => {
    const dc = displayRef.current;
    if (!dc) return;
    const ctx = dc.getContext("2d")!;
    ctx.clearRect(0, 0, dc.width, dc.height);
    // PERF: blit cached static background — SATU drawImage menggantikan
    // drawCheckerGrid (~12,800 fillRect + ~100 stroke per call).
    // Cache dibina semula hanya bila workspace size berubah (canvasW/H).
    const cacheKey = workspaceW + "x" + workspaceH;
    if (!bgCacheRef.current || bgCacheRef.current.key !== cacheKey) {
      const bg = document.createElement("canvas");
      bg.width = workspaceW; bg.height = workspaceH;
      drawCheckerGrid(bg.getContext("2d")!, workspaceW, workspaceH);
      const ov = document.createElement("canvas");
      ov.width = workspaceW; ov.height = workspaceH;
      drawFrameGuide(ov.getContext("2d")!);
      bgCacheRef.current = { key: cacheKey, bg, overlay: ov };
    }
    ctx.drawImage(bgCacheRef.current.bg, 0, 0);
    for (const layer of layers) {
      if (!layer.visible) continue;
      ctx.globalAlpha = layer.opacity;
      ctx.drawImage(layer.canvas, 0, 0);
    }
    ctx.globalAlpha = 1;
    // PERF: frame guide (dim luar + border orange) juga statik — blit dari cache.
    ctx.drawImage(bgCacheRef.current.overlay, 0, 0);
    // SEMASA transform — tunjuk cached pixels pada posisi baru (live preview)
    if (selTransform !== "none" && selPixelsRef.current.canvas && selection) {
      const sc = selPixelsRef.current.canvas;
      ctx.drawImage(sc, 0, 0, sc.width, sc.height,
        selection.x, selection.y, selection.w, selection.h);
    }
    // Draw selection overlay
    if (selection) {
      ctx.strokeStyle = "#4a90e2";
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 4]);
      ctx.strokeRect(selection.x, selection.y, selection.w, selection.h);
      ctx.setLineDash([]);
      // Corner handles
      ctx.fillStyle = "#4a90e2";
      const corners = [
        [selection.x, selection.y],
        [selection.x + selection.w, selection.y],
        [selection.x, selection.y + selection.h],
        [selection.x + selection.w, selection.y + selection.h],
      ];
      for (const [cx, cy] of corners) {
        ctx.fillRect(cx - 5, cy - 5, 10, 10);
      }
      // Rotate handle
      ctx.beginPath();
      ctx.arc(selection.x + selection.w / 2, selection.y - 20, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(selection.x + selection.w / 2, selection.y);
      ctx.lineTo(selection.x + selection.w / 2, selection.y - 14);
      ctx.stroke();
    }
    // Draw lasso path preview
    if (isSelecting && selectMode === "lasso" && lassoPath.length > 1) {
      ctx.strokeStyle = "#4a90e2";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(lassoPath[0].x, lassoPath[0].y);
      for (let i = 1; i < lassoPath.length; i++) ctx.lineTo(lassoPath[i].x, lassoPath[i].y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // Draw rect select preview
    if (isSelecting && selectMode === "rect" && selStart) {
      ctx.strokeStyle = "#4a90e2";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      const sx = selStart.x, sy = selStart.y;
      const ex = lastPt.current?.x || sx, ey = lastPt.current?.y || sy;
      ctx.strokeRect(Math.min(sx, ex), Math.min(sy, ey), Math.abs(ex - sx), Math.abs(ey - sy));
      ctx.setLineDash([]);
    }
    // Draw shapes (vector objects on top of layers)
    for (const shape of shapes) {
      drawShape(ctx, shape);
      // Selected shape outline + handles
      if (shape.id === selectedShapeId) {
        ctx.save();
        ctx.translate(shape.x + shape.w / 2, shape.y + shape.h / 2);
        ctx.rotate(shape.rotation * Math.PI / 180);
        ctx.translate(-shape.w / 2, -shape.h / 2);
        ctx.strokeStyle = "#4a90e2";
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(0, 0, shape.w, shape.h);
        ctx.setLineDash([]);
        // Corner handles
        ctx.fillStyle = "#4a90e2";
        ctx.fillRect(-5, -5, 10, 10);
        ctx.fillRect(shape.w - 5, -5, 10, 10);
        ctx.fillRect(-5, shape.h - 5, 10, 10);
        ctx.fillRect(shape.w - 5, shape.h - 5, 10, 10);
        // Rotate handle
        ctx.beginPath();
        ctx.arc(shape.w / 2, -20, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(shape.w / 2, 0);
        ctx.lineTo(shape.w / 2, -14);
        ctx.stroke();
        // CENTER PIVOT marker — the "main point" of pos/scale (white dot +
        // crosshair) so users can SEE the pivot sits in the middle.
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(shape.w / 2, shape.h / 2, 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(shape.w / 2 - 7, shape.h / 2);
        ctx.lineTo(shape.w / 2 + 7, shape.h / 2);
        ctx.moveTo(shape.w / 2, shape.h / 2 - 7);
        ctx.lineTo(shape.w / 2, shape.h / 2 + 7);
        ctx.stroke();
        ctx.restore();
      }
    }
  }, [layers, selection, isSelecting, selectMode, lassoPath, selStart, selTransform, shapes, selectedShapeId, canvasW, canvasH]);

  useEffect(() => { composite(); }, [layers, histVer, selection, isSelecting, lassoPath, selStart, selTransform, shapes, selectedShapeId, canvasW, canvasH]);

  // PERF (brush cursor via DOM): sembunyikan cursor bila tool bertukar dari
  // brush/eraser, atau bila camera mode (2-finger) aktif. Cursor akan muncul
  // semula pada pointermove seterusnya (direct DOM update).
  useEffect(() => {
    const bc = brushCursorRef.current;
    if (bc && tool !== "brush" && tool !== "eraser") bc.style.display = "none";
  }, [tool]);
  useEffect(() => {
    const bc = brushCursorRef.current;
    if (bc && cameraModeActive) bc.style.display = "none";
  }, [cameraModeActive]);

  // KEYBOARD SHORTCUTS — desktop users (B=brush, E=eraser, F=bucket, V=select,
  // Ctrl+Z=undo, Ctrl+Shift+Z / Ctrl+Y=redo, Ctrl+S=save, Esc=close).
  // Skip bila user tengah type dalam input field.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      // Skip bila focus dalam input/textarea.
      const target = e.target as HTMLElement;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;

      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && e.key.toLowerCase() === "z" && !e.shiftKey) {
        e.preventDefault();
        if (histIdxRef.current > 0) undo();
        return;
      }
      if (ctrl && (e.key.toLowerCase() === "y" || (e.key.toLowerCase() === "z" && e.shiftKey))) {
        e.preventDefault();
        if (histIdxRef.current < historyRef.current.length - 1) redo();
        return;
      }
      if (ctrl && e.key.toLowerCase() === "s") {
        e.preventDefault();
        handleSave();
        return;
      }
      if (e.key === "Escape") {
        onClose();
        return;
      }
      // Tool shortcuts — only when no modifier keys.
      if (!ctrl && !e.altKey) {
        switch (e.key.toLowerCase()) {
          case "b": setTool("brush"); break;
          case "e": setTool("eraser"); break;
          case "f": setTool("bucket"); break;
          case "v":
          case "s": if (e.key.toLowerCase() === "v") setTool("select");
                    break;
          case "[": setBrushSize(b => Math.max(1, b - 2)); break;
          case "]": setBrushSize(b => Math.min(80, b + 2)); break;
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, tool]);

  const getCoords = (e: React.PointerEvent) => {
    const dc = displayRef.current; if (!dc) return {x: 0, y: 0};
    const r = dc.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width * workspaceW, y: (e.clientY - r.top) / r.height * workspaceH };
  };

  // Draw a shape (box or circle) with rotation, corner radius, fill, stroke
  // Penting: opacity HANYA affect fill, BUKAN stroke. Supaya opacity 0 → fill hilang, line tetap ada.
  const drawShape = (ctx: CanvasRenderingContext2D, s: DrawShape) => {
    ctx.save();
    ctx.translate(s.x + s.w / 2, s.y + s.h / 2);
    ctx.rotate(s.rotation * Math.PI / 180);
    ctx.translate(-s.w / 2, -s.h / 2);
    ctx.beginPath();
    if (s.type === "circle") {
      ctx.ellipse(s.w / 2, s.h / 2, s.w / 2, s.h / 2, 0, 0, Math.PI * 2);
    } else {
      const r = Math.min(s.cornerRadius, s.w / 2, s.h / 2);
      // Rounded rect
      ctx.moveTo(r, 0);
      ctx.lineTo(s.w - r, 0);
      ctx.arcTo(s.w, 0, s.w, r, r);
      ctx.lineTo(s.w, s.h - r);
      ctx.arcTo(s.w, s.h, s.w - r, s.h, r);
      ctx.lineTo(r, s.h);
      ctx.arcTo(0, s.h, 0, s.h - r, r);
      ctx.lineTo(0, r);
      ctx.arcTo(0, 0, r, 0, r);
      ctx.closePath();
    }
    // Fill dengan opacity (boleh 0 → fill tak nampak)
    ctx.globalAlpha = Math.max(0, Math.min(1, s.opacity));
    ctx.fillStyle = s.fillColor;
    ctx.fill();
    // Stroke selalu full alpha (line tepi kekal walaupun opacity 0)
    ctx.globalAlpha = 1;
    if (s.strokeWidth > 0) {
      ctx.strokeStyle = s.strokeColor;
      ctx.lineWidth = s.strokeWidth;
      ctx.stroke();
    }
    ctx.restore();
  };

  // Hit-test: return shape ID if point is inside (with rotation)
  const hitTestShape = (x: number, y: number): string | null => {
    // Iterate from top-most (last drawn)
    for (let i = shapes.length - 1; i >= 0; i--) {
      const s = shapes[i];
      // Transform point to shape local coords
      const cx = s.x + s.w / 2, cy = s.y + s.h / 2;
      const cos = Math.cos(-s.rotation * Math.PI / 180);
      const sin = Math.sin(-s.rotation * Math.PI / 180);
      const dx = x - cx, dy = y - cy;
      const lx = dx * cos - dy * sin + s.w / 2;
      const ly = dx * sin + dy * cos + s.h / 2;
      if (lx >= 0 && lx <= s.w && ly >= 0 && ly <= s.h) return s.id;
    }
    return null;
  };

  // Hit-test shape handle: returns "move" | "resize" | "rotate" | "none"
  const getShapeHandleAt = (x: number, y: number, s: DrawShape): "move" | "resize" | "rotate" | "none" => {
    const cx = s.x + s.w / 2, cy = s.y + s.h / 2;
    const cos = Math.cos(-s.rotation * Math.PI / 180);
    const sin = Math.sin(-s.rotation * Math.PI / 180);
    const dx = x - cx, dy = y - cy;
    const lx = dx * cos - dy * sin + s.w / 2;
    const ly = dx * sin + dy * cos + s.h / 2;
    // Rotate handle
    if (Math.abs(lx - s.w / 2) < 12 && Math.abs(ly + 20) < 12) return "rotate";
    // Corners (resize)
    const corners = [[0, 0], [s.w, 0], [0, s.h], [s.w, s.h]];
    for (const [hx, hy] of corners) {
      if (Math.abs(lx - hx) < 12 && Math.abs(ly - hy) < 12) return "resize";
    }
    // Inside (move)
    if (lx >= 0 && lx <= s.w && ly >= 0 && ly <= s.h) return "move";
    return "none";
  };

  // Add shape — default di top-right area
  const addShape = (type: "box" | "circle") => {
    const newShape: DrawShape = {
      id: uid("shape"), type,
      x: originX + canvasW - 200, y: originY + 80,
      w: 120, h: 120,
      rotation: 0, cornerRadius: type === "box" ? 12 : 0,
      fillColor: "#4a90e2", strokeColor: "#ffffff", strokeWidth: 2,
      opacity: 1,
    };
    setShapes(prev => [...prev, newShape]);
    setSelectedShapeId(newShape.id);
    setShowShapeProps(true);
    setShowShapeAddPopup(false);
    setTool("shape");
    composite();
  };

  const updateShape = (id: string, patch: Partial<DrawShape>) => {
    setShapes(prev => prev.map(s => s.id === id ? {...s, ...patch} : s));
  };

  // CENTER-PIVOT RESIZE: size changes keep the shape's CENTRE fixed (same
  // convention as the main editor, transformOrigin 50% 50%). Previously w/h
  // changes anchored at the TOP-LEFT corner — the shape grew from a corner,
  // so the "main point" of pos/scale appeared to sit at a corner instead of
  // the middle. Stored x/y remains top-left (format-compatible with saved
  // assets) — only the resize pivot changes.
  const updateShapeSize = (id: string, w: number, h: number) => {
    setShapes(prev => prev.map(s => {
      if (s.id !== id) return s;
      const nw = Math.max(20, w), nh = Math.max(20, h);
      const cx = s.x + s.w / 2, cy = s.y + s.h / 2;
      return {...s, w: nw, h: nh, x: cx - nw / 2, y: cy - nh / 2};
    }));
  };

  const deleteShape = (id: string) => {
    setShapes(prev => prev.filter(s => s.id !== id));
    if (selectedShapeId === id) {
      setSelectedShapeId(null);
      setShowShapeProps(false);
    }
    composite();
  };

  // Check if point is in selection
  const isInSelection = (x: number, y: number): boolean => {
    if (!selection) return false;
    return x >= selection.x && x <= selection.x + selection.w && y >= selection.y && y <= selection.y + selection.h;
  };

  // Check if point is on a handle
  const getHandleAt = (x: number, y: number): "move" | "scale" | "rotate" | "none" => {
    if (!selection) return "none";
    // Rotate handle
    const rx = selection.x + selection.w / 2, ry = selection.y - 20;
    if (Math.abs(x - rx) < 12 && Math.abs(y - ry) < 12) return "rotate";
    // Corners (scale)
    const corners = [
      [selection.x, selection.y], [selection.x + selection.w, selection.y],
      [selection.x, selection.y + selection.h], [selection.x + selection.w, selection.y + selection.h],
    ];
    for (const [cx, cy] of corners) {
      if (Math.abs(x - cx) < 12 && Math.abs(y - cy) < 12) return "scale";
    }
    // Inside (move)
    if (isInSelection(x, y)) return "move";
    return "none";
  };

  // Bucket fill — tolerant scan/flood fill with fringe pass.
  // Fixes visible 1px gaps caused by anti-aliased edges / transparent halos.
  const bucketFill = (fx: number, fy: number) => {
    if (!activeLayer) return;
    const ctx = activeLayer.canvas.getContext("2d")!;
    const w = activeLayer.canvas.width;
    const h = activeLayer.canvas.height;
    const imageData = ctx.getImageData(0, 0, w, h);
    const data = imageData.data;
    const ix = Math.floor(fx), iy = Math.floor(fy);
    if (ix < 0 || iy < 0 || ix >= w || iy >= h) return;
    const startIdx = (iy * w + ix) * 4;
    const sR = data[startIdx], sG = data[startIdx+1], sB = data[startIdx+2], sA = data[startIdx+3];
    const tr = parseInt(color.slice(1, 3), 16);
    const tg = parseInt(color.slice(3, 5), 16);
    const tb = parseInt(color.slice(5, 7), 16);
    const sameTarget = Math.abs(sR-tr) < 2 && Math.abs(sG-tg) < 2 && Math.abs(sB-tb) < 2 && sA > 250;
    if (sameTarget) return;

    const colorTol = 18;
    const alphaTol = 22;
    const transparentStart = sA < 8;
    const matches = (idx: number): boolean => {
      const a = data[idx+3];
      if (transparentStart) return a < 32; // do not cross anti-aliased opaque line art
      return Math.abs(data[idx]-sR) <= colorTol &&
        Math.abs(data[idx+1]-sG) <= colorTol &&
        Math.abs(data[idx+2]-sB) <= colorTol &&
        Math.abs(a-sA) <= alphaTol;
    };
    const fringeMatch = (idx: number): boolean => {
      const a = data[idx+3];
      if (transparentStart) return a < 120; // fill halo pixels adjacent to filled area
      return Math.abs(data[idx]-sR) <= colorTol * 2 &&
        Math.abs(data[idx+1]-sG) <= colorTol * 2 &&
        Math.abs(data[idx+2]-sB) <= colorTol * 2 &&
        Math.abs(a-sA) <= alphaTol * 2;
    };

    const totalPixels = w * h;
    const queue = new Int32Array(totalPixels * 2);
    const filled = new Uint8Array(totalPixels);
    const visited = new Uint8Array(totalPixels);
    let head = 0, tail = 0;
    queue[tail++] = ix; queue[tail++] = iy;
    visited[iy * w + ix] = 1;

    while (head < tail) {
      const x = queue[head++];
      const y = queue[head++];
      const p = y * w + x;
      const idx = p * 4;
      if (!matches(idx)) continue;
      data[idx] = tr; data[idx+1] = tg; data[idx+2] = tb; data[idx+3] = 255;
      filled[p] = 1;
      const push = (nx: number, ny: number) => {
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) return;
        const np = ny * w + nx;
        if (!visited[np]) { visited[np] = 1; queue[tail++] = nx; queue[tail++] = ny; }
      };
      push(x+1,y); push(x-1,y); push(x,y+1); push(x,y-1);
      // diagonal helps avoid tiny corner gaps in pixel art / anti-aliased outlines
      push(x+1,y+1); push(x-1,y+1); push(x+1,y-1); push(x-1,y-1);
    }

    // Fringe pass: fill one-pixel anti-aliased halo adjacent to filled pixels.
    // This avoids the common visible 1px ring without flooding across opaque outlines.
    const toFill: number[] = [];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        if (filled[p]) continue;
        const idx = p * 4;
        if (!fringeMatch(idx)) continue;
        const neighbor =
          (x > 0 && filled[p-1]) || (x+1 < w && filled[p+1]) ||
          (y > 0 && filled[p-w]) || (y+1 < h && filled[p+w]);
        if (neighbor) toFill.push(p);
      }
    }
    for (const p of toFill) {
      const idx = p * 4;
      data[idx] = tr; data[idx+1] = tg; data[idx+2] = tb; data[idx+3] = 255;
    }

    ctx.putImageData(imageData, 0, 0);
    composite();
    saveHistory();
  };

  // Pointer handlers
  const onPointerDown = (e: React.PointerEvent) => {
    // Track setiap pointer yang aktif.
    activePointersRef.current.set(e.pointerId, {x: e.clientX, y: e.clientY});

    // UPGRADE: AUTO 2-FINGER CAMERA — tak perlu manual lock button.
    // Bila 2+ pointers aktif → masuk camera mode (pan/zoom), drawing DIBLOK.
    if (activePointersRef.current.size >= 2) {
      // Cancel sebarang drawing yang sedang berjalan (jari pertama mungkin tengah lukis).
      isDrawing.current = false;
      lastPt.current = null;
      activeStrokeRef.current = false;
      // CANCEL pending dot — ini PENTING supaya zero contamination semasa zoom.
      // Kalau dot masih pending (belum 80ms), cancel timer + jangan commit dot.
      if (pendingDotRef.current) {
        clearTimeout(pendingDotRef.current.timer);
        pendingDotRef.current = null;
      }
      // Cancel shape drag / selection transform juga.
      if (shapeDragMode !== "none") {
        setShapeDragMode("none");
        shapeDragRef.current = null;
      }
      if (selTransform !== "none") {
        setSelTransform("none");
        setSelStart(null);
      }
      if (isSelecting) {
        setIsSelecting(false);
        setLassoPath([]);
      }

      // 3-FINGER SWIPE — detect bila 3 pointers aktif, track start position untuk undo/redo.
      if (activePointersRef.current.size === 3) {
        const pointers = Array.from(activePointersRef.current.values());
        const avgX = (pointers[0].x + pointers[1].x + pointers[2].x) / 3;
        const avgY = (pointers[0].y + pointers[1].y + pointers[2].y) / 3;
        threeFingerRef.current = {startX: avgX, startY: avgY, startTime: Date.now()};
        // Skip pinch setup bila 3-finger (gesture ini bukan camera).
        return;
      }

      // 2-FINGER: setup pinch seperti biasa + detect double-tap.
      if (activePointersRef.current.size === 2) {
        // Cancel 3-finger tracking jika ada.
        threeFingerRef.current = null;

        // DOUBLE-TAP DETECTION — jika 2-finger turun within 300ms dari last 2-finger lift,
        // treat as double-tap → reset view ke fit.
        const now = Date.now();
        if (now - lastTwoFingerTapRef.current < 300) {
          // Reset view ke fit (scale=1, offset=0,0).
          setScale(1); setOffset({x: 0, y: 0});
          scaleRef.current = 1; offsetRef.current = {x: 0, y: 0};
          lastTwoFingerTapRef.current = 0; // Reset supaya tak double-trigger.
          pinchActiveRef.current = true; // Block drawing sampai semua jari angkat.
          setCameraModeActive(true);
          return;
        }
        lastTwoFingerTapRef.current = now;

        const pointers = Array.from(activePointersRef.current.values());
        const p1 = pointers[0], p2 = pointers[1];
        const dc = displayRef.current; if (!dc) return;
        const rect = dc.getBoundingClientRect();
        const midX = (p1.x + p2.x) / 2;
        const midY = (p1.y + p2.y) / 2;
        const dx = p1.x - p2.x;
        const dy = p1.y - p2.y;
        const dist = Math.sqrt(dx*dx + dy*dy);
        const canvasX = (midX - rect.left) / scaleRef.current;
        const canvasY = (midY - rect.top) / scaleRef.current;
        pinchRef.current = {
          dist, midX, midY, canvasX, canvasY,
          scale: scaleRef.current,
          offX: offsetRef.current.x,
          offY: offsetRef.current.y,
        };
        pinchActiveRef.current = true;
        setCameraModeActive(true);
        try { (e.target as HTMLElement).setPointerCapture(e.pointerId); } catch {}
        return;
      }
      return;
    }

    // Single pointer — normal draw/select/etc (selagi tak dalam pinch mode).
    if (pinchActiveRef.current) return; // tunggu semua jari angkat dulu

    // LEGACY LOCK (kalau user still guna manual lock button): pan with single finger.
    if (locked) {
      panRef.current = {x: e.clientX - offset.x, y: e.clientY - offset.y};
      return;
    }
    if (!activeLayer) return;
    const {x, y} = getCoords(e);

    // SHAPE INTERACTION — shapes sentiasa boleh dikawal walaupun bukan shape tool
    // (supaya bila tekan transform/brush, click pada shape akan select shape)
    const clickedShapeId = hitTestShape(x, y);
    if (clickedShapeId) {
      const shape = shapes.find(s => s.id === clickedShapeId)!;
      // Jika selectedShapeId sama, check handle
      if (selectedShapeId === clickedShapeId) {
        const handle = getShapeHandleAt(x, y, shape);
        if (handle !== "none") {
          setShapeDragMode(handle);
          shapeDragRef.current = {startX: x, startY: y, origShape: {...shape}};
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
          return;
        }
      }
      // Click pada shape (tak kira tool) → select & start move
      setSelectedShapeId(clickedShapeId);
      setShowShapeProps(true);
      setShapeDragMode("move");
      shapeDragRef.current = {startX: x, startY: y, origShape: {...shape}};
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
      composite();
      return;
    }
    // Click luar shapes — deselect shape
    if (selectedShapeId) {
      setSelectedShapeId(null);
      setShowShapeProps(false);
      composite();
    }

    // If have selection, check handles dulu
    if (selection) {
      const handle = getHandleAt(x, y);
      if (handle !== "none") {
        // Padam pixels lama dari active layer supaya bila move, tak tinggal ghost
        if (activeLayer && selPixelsRef.current.canvas) {
          const ctx = activeLayer.canvas.getContext("2d")!;
          ctx.clearRect(selPixelsRef.current.x, selPixelsRef.current.y,
            selPixelsRef.current.canvas.width, selPixelsRef.current.canvas.height);
        }
        setSelTransform(handle);
        setSelStart({x, y});
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
        composite();
        return;
      }
      // Click outside selection — clear it dan teruskan ke selecting baru
      if (!isInSelection(x, y)) {
        setSelection(null);
        setShowSelectPopup(false);
        selPixelsRef.current = {canvas: null, x: 0, y: 0};
      } else {
        // Click inside selection (bukan handle) — start move
        if (activeLayer && selPixelsRef.current.canvas) {
          const ctx = activeLayer.canvas.getContext("2d")!;
          ctx.clearRect(selPixelsRef.current.x, selPixelsRef.current.y,
            selPixelsRef.current.canvas.width, selPixelsRef.current.canvas.height);
        }
        setSelTransform("move");
        setSelStart({x, y});
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
        composite();
        return;
      }
    }
    // Bucket — single click fill, no stroke
    if (tool === "bucket") {
      bucketFill(x, y);
      return;
    }
    // If select tool — start selecting
    if (tool === "select") {
      setIsSelecting(true);
      setSelStart({x, y});
      setLassoPath([{x, y}]);
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }
    // Shape tool — klik kosong tak buat apa-apa (hanya boleh kawal existing shape)
    if (tool === "shape") {
      return;
    }
    // Drawing (brush/eraser)
    isDrawing.current = true;
    activeStrokeRef.current = true;
    // activePointersRef sudah di-track di atas (line ~608) — tak perlu add lagi.
    lastPt.current = {x, y};
    // RESET stroke movement tracker — akan set true bila pointer move > 2px.
    strokeMovedRef.current = false;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    // UPGRADE: DEFERRED INITIAL DOT — jangan lukis dot sekarang. Tunggu 80ms.
    // Kalau 2nd finger turun dalam tempoh tu (intent zoom), cancel dot sepenuhnya.
    // Ini elak "accidental mark" semasa zoom — zero contamination.
    // Composite dipanggil hanya jika dot betul-betul dilukis selepas delay.
    if (pendingDotRef.current) {
      clearTimeout(pendingDotRef.current.timer);
    }
    pendingDotRef.current = {
      x, y, tool,
      timer: setTimeout(() => {
        if (!isDrawing.current || !activeLayer) {
          pendingDotRef.current = null;
          return;
        }
        // 80ms passed, no 2nd finger → commit initial dot.
        const ctx = activeLayer.canvas.getContext("2d")!;
        if (pendingDotRef.current!.tool === "eraser") ctx.globalCompositeOperation = "destination-out";
        else ctx.globalCompositeOperation = "source-over";
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(pendingDotRef.current!.x, pendingDotRef.current!.y, brushSize / 2, 0, Math.PI * 2);
        ctx.fill();
        composite();
        pendingDotRef.current = null;
      }, DOT_DEFER_MS),
    };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    // Update pointer position dalam map (untuk pinch tracking).
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, {x: e.clientX, y: e.clientY});
    }

    // 3-FINGER SWIPE GESTURE — detect undo/redo.
    // Aktif bila 3 pointers down + movement > 60px horizontal.
    if (threeFingerRef.current && activePointersRef.current.size === 3) {
      const pointers = Array.from(activePointersRef.current.values());
      const avgX = (pointers[0].x + pointers[1].x + pointers[2].x) / 3;
      const avgY = (pointers[0].y + pointers[1].y + pointers[2].y) / 3;
      const dx = avgX - threeFingerRef.current.startX;
      const dy = avgY - threeFingerRef.current.startY;
      // Horizontal-dominant movement > 60px → trigger undo/redo.
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
        const elapsed = Date.now() - threeFingerRef.current.startTime;
        if (elapsed < 800) { // within 800ms = single gesture
          if (dx < 0) {
            // Swipe left = UNDO
            if (histIdxRef.current > 0) undo();
          } else {
            // Swipe right = REDO
            if (histIdxRef.current < historyRef.current.length - 1) redo();
          }
          // Reset supaya tak repeat sampai user angkat semua jari.
          threeFingerRef.current = null;
          setCameraModeActive(false);
        }
      }
      return;
    }

    // UPGRADE: 2-finger pinch logic — selagi 2+ pointers aktif, kawal camera.
    // RESPONSIVENESS: guna RAF throttle supaya setState dipanggil maksimum sekali
    // per frame (60fps). Sebelum ni, setiap pointermove (boleh 100+/saat pada
    // touch screens) trigger setScale + setOffset → React re-render overload →
    // FPS drop. Sekarang: kira nilai baru, simpan dalam pendingRef, commit hanya
    // pada next animation frame.
    if (pinchActiveRef.current && pinchRef.current && activePointersRef.current.size >= 2) {
      const pointers = Array.from(activePointersRef.current.values());
      const p1 = pointers[0], p2 = pointers[1];
      const midX = (p1.x + p2.x) / 2;
      const midY = (p1.y + p2.y) / 2;
      const dx = p1.x - p2.x;
      const dy = p1.y - p2.y;
      const d = Math.sqrt(dx*dx + dy*dy);
      if (d < 1) return;
      const pr = pinchRef.current;
      const ratio = d / pr.dist;
      const newScale = Math.max(0.1, Math.min(8, pr.scale * ratio));
      // Pan (midpoint bergerak) + zoom (anchor pada canvas point awal).
      const newOffsetX = pr.offX + (midX - pr.midX) - (pr.canvasX - workspaceW / 2) * (newScale - pr.scale);
      const newOffsetY = pr.offY + (midY - pr.midY) - (pr.canvasY - workspaceH / 2) * (newScale - pr.scale);
      // Update refs SEGERA supaya next pointermove guna nilai terkini (no stale).
      scaleRef.current = newScale;
      offsetRef.current = {x: newOffsetX, y: newOffsetY};
      // Simpan pending dan schedule RAF commit. Kalau RAF dah pending, just
      // overwrite nilai (supaya hanya commit nilai terakhir pada next frame).
      pinchPendingRef.current = {scale: newScale, offsetX: newOffsetX, offsetY: newOffsetY};
      if (pinchRafRef.current === null) {
        pinchRafRef.current = requestAnimationFrame(() => {
          pinchRafRef.current = null;
          const pending = pinchPendingRef.current;
          if (!pending) return;
          setScale(pending.scale);
          setOffset({x: pending.offsetX, y: pending.offsetY});
          pinchPendingRef.current = null;
        });
      }
      return;
    }

    // BRUSH PREVIEW CURSOR — update posisi cursor bila single-pointer hovering.
    // PERF: kawal terus via DOM style (ref) — BUKAN React state. Sebelum ni
    // setBrushCursor per pointermove → re-render penuh DrawingEditor pada
    // SETIAP gerakan mouse semasa hover → jank walaupun tak menekan apa-apa.
    if (activePointersRef.current.size <= 1 && (tool === "brush" || tool === "eraser")) {
      const dc = displayRef.current;
      const bc = brushCursorRef.current;
      if (dc && bc) {
        const rect = dc.getBoundingClientRect();
        const cx = e.clientX - rect.left;
        const cy = e.clientY - rect.top;
        const size = brushSize * scaleRef.current;
        bc.style.display = "block";
        bc.style.left = (cx - size / 2) + "px";
        bc.style.top = (cy - size / 2) + "px";
        bc.style.width = size + "px";
        bc.style.height = size + "px";
        bc.style.borderColor = tool === "eraser" ? "rgba(255,80,80,0.8)" : "rgba(255,255,255,0.7)";
        bc.style.backgroundColor = tool === "eraser" ? "rgba(255,80,80,0.1)" : "transparent";
      }
    }

    // Legacy single-finger pan (kalau lock button dipakai).
    if (panRef.current) {
      setOffset({x: e.clientX - panRef.current.x, y: e.clientY - panRef.current.y});
      return;
    }
    // Skip semua drawing/shape/selection logic bila pinch baru berakhir
    // (tinggal 1 pointer) supaya tak ada ghost stroke.
    if (pinchActiveRef.current) return;
    // Shape drag — move / resize / rotate
    // PERF: rAF-batch — commit maksimum SATU setShapes per animation frame.
    // Sebelum ni: setiap pointermove (boleh 120+/saat) terus updateShape +
    // composite() explicit + re-render + composite lagi dari effect = kerja
    // berganda setiap event. Sekarang: nilai terkini disimpan dalam pending,
    // commit sekali per frame; redraw dilakukan oleh effect [shapes] selepas
    // state commit (explicit composite() dilakukan kerana lukis state STALE).
    if (shapeDragMode !== "none" && shapeDragRef.current && selectedShapeId) {
      const {x, y} = getCoords(e);
      const drag = shapeDragRef.current;
      const orig = drag.origShape;
      const dx = x - drag.startX, dy = y - drag.startY;
      let patch: Partial<DrawShape> | null = null;
      if (shapeDragMode === "move") {
        patch = {x: orig.x + dx, y: orig.y + dy};
      } else if (shapeDragMode === "resize") {
        // CENTER-PIVOT: dragging a corner moves BOTH sides symmetrically —
        // the centre stays fixed and the handle follows the pointer exactly
        // (same convention as the main editor's scale gizmo).
        const nw = Math.max(20, orig.w + dx * 2);
        const nh = Math.max(20, orig.h + dy * 2);
        patch = {
          w: nw, h: nh,
          x: orig.x + (orig.w - nw) / 2,
          y: orig.y + (orig.h - nh) / 2,
        };
      } else if (shapeDragMode === "rotate") {
        // Angle from shape center to pointer
        const cx = orig.x + orig.w / 2, cy = orig.y + orig.h / 2;
        const angle = Math.atan2(y - cy, x - cx) * 180 / Math.PI + 90;
        patch = {rotation: angle};
      }
      if (patch) {
        shapeDragPendingRef.current = { id: selectedShapeId, patch };
        if (shapeDragRafRef.current === null) {
          shapeDragRafRef.current = requestAnimationFrame(() => {
            shapeDragRafRef.current = null;
            const pending = shapeDragPendingRef.current;
            shapeDragPendingRef.current = null;
            if (!pending) return;
            updateShape(pending.id, pending.patch);
          });
        }
      }
      return;
    }
    // Selection transform — gerakkan pixel sebenar, bukan hanya box
    if (selTransform !== "none" && selStart && selection && selPixelsRef.current.canvas) {
      const {x, y} = getCoords(e);
      const dx = x - selStart.x, dy = y - selStart.y;
      if (selTransform === "move") {
        setSelection(prev => prev ? {...prev, x: prev.x + dx, y: prev.y + dy} : null);
      } else if (selTransform === "scale") {
        setSelection(prev => prev ? {...prev, w: Math.max(10, prev.w + dx), h: Math.max(10, prev.h + dy)} : null);
      } else if (selTransform === "rotate") {
        // TODO: pixel rotate
      }
      setSelStart({x, y});
      // PERF: tiada explicit composite() — setSelection/setSelStart trigger
      // effect [selection, selStart] yang composite dengan state FRESH.
      return;
    }
    // Selecting
    if (isSelecting) {
      const {x, y} = getCoords(e);
      lastPt.current = {x, y};
      if (selectMode === "lasso") {
        setLassoPath(prev => [...prev, {x, y}]);
      }
      composite();
      return;
    }
    // Drawing
    if (!isDrawing.current || !activeLayer || !lastPt.current) return;
    const {x, y} = getCoords(e);
    // COMMIT pending dot sebelum draw line — kalau dot masih pending (belum 80ms),
    // flush sekarang supaya dot keluar + line bermula dari situ.
    if (pendingDotRef.current) {
      clearTimeout(pendingDotRef.current.timer);
      const pd = pendingDotRef.current;
      const ctx0 = activeLayer.canvas.getContext("2d")!;
      if (pd.tool === "eraser") ctx0.globalCompositeOperation = "destination-out";
      else ctx0.globalCompositeOperation = "source-over";
      ctx0.fillStyle = color;
      ctx0.beginPath();
      ctx0.arc(pd.x, pd.y, brushSize / 2, 0, Math.PI * 2);
      ctx0.fill();
      pendingDotRef.current = null;
    }
    // Track movement untuk undo/redo — jika stroke ada movement, mark as real stroke.
    const mvx = x - lastPt.current.x, mvy = y - lastPt.current.y;
    if (Math.hypot(mvx, mvy) > 2) strokeMovedRef.current = true;
    const ctx = activeLayer.canvas.getContext("2d")!;
    ctx.strokeStyle = color;
    ctx.lineWidth = brushSize;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(lastPt.current.x, lastPt.current.y);
    ctx.lineTo(x, y);
    ctx.stroke();
    lastPt.current = {x, y};
    composite();
  };

  // Commit selection transform ke activeLayer — tulis pixel dari cached selCanvas
  // ke posisi baru, padam posisi lama
  const commitSelectionTransform = () => {
    if (!selection || !activeLayer || !selPixelsRef.current.canvas) return;
    const selCanvas = selPixelsRef.current.canvas;
    const oldX = selPixelsRef.current.x, oldY = selPixelsRef.current.y;
    const oldW = selCanvas.width, oldH = selCanvas.height;
    const ctx = activeLayer.canvas.getContext("2d")!;
    // Padam pixel lama (clear area lama)
    ctx.clearRect(oldX, oldY, oldW, oldH);
    // Tulis pixel ke posisi baru dengan skala jika perlu
    if (selection.w === oldW && selection.h === oldH) {
      // Move only
      ctx.drawImage(selCanvas, selection.x, selection.y);
    } else {
      // Scale — drawImage dengan scaling
      ctx.drawImage(selCanvas, 0, 0, oldW, oldH, selection.x, selection.y, selection.w, selection.h);
    }
    selPixelsRef.current = {canvas: null, x: 0, y: 0};
    saveHistory();
  };

  const onPointerUp = (e: React.PointerEvent) => {
    // Buang pointer dari tracking map.
    activePointersRef.current.delete(e.pointerId);

    // UPGRADE: bila pinch aktif dan pointers jatuh below 2 → exit camera mode.
    // JANGAN resume drawing dari pointer tinggal — tunggu pointerdown baru.
    if (pinchActiveRef.current) {
      if (activePointersRef.current.size < 2) {
        pinchActiveRef.current = false;
        pinchRef.current = null;
        setCameraModeActive(false);
        // Clear isDrawing supaya pointer yang tinggal tak trigger stroke terus.
        isDrawing.current = false;
        lastPt.current = null;
      }
      return; // Skip semua logic lain selagi dalam transition keluar pinch.
    }

    if (panRef.current) { panRef.current = null; return; }
    // End shape drag
    if (shapeDragMode !== "none") {
      // PERF: flush pending rAF update SEGERA supaya nilai terakhir (posisi
      // saiz/rotasi final) diapply serta-merta tanpa menunggu frame berikut.
      if (shapeDragRafRef.current !== null) {
        cancelAnimationFrame(shapeDragRafRef.current);
        shapeDragRafRef.current = null;
      }
      const pending = shapeDragPendingRef.current;
      shapeDragPendingRef.current = null;
      if (pending) updateShape(pending.id, pending.patch);
      setShapeDragMode("none");
      shapeDragRef.current = null;
      return;
    }
    // End selection transform — commit pixel changes
    if (selTransform !== "none") {
      commitSelectionTransform();
      setSelTransform("none");
      setSelStart(null);
      composite();
      return;
    }
    // End selecting
    if (isSelecting) {
      setIsSelecting(false);
      if (selectMode === "rect" && selStart && lastPt.current) {
        const x = Math.min(selStart.x, lastPt.current.x);
        const y = Math.min(selStart.y, lastPt.current.y);
        const w = Math.abs(lastPt.current.x - selStart.x);
        const h = Math.abs(lastPt.current.y - selStart.y);
        if (w > 5 && h > 5) {
          setSelection({x, y, w, h});
          setShowSelectPopup(true);
          cacheSelectionPixels(x, y, w, h);
        }
      } else if (selectMode === "lasso" && lassoPath.length > 5) {
        // Bounding box from lasso
        const xs = lassoPath.map(p => p.x), ys = lassoPath.map(p => p.y);
        const x = Math.min(...xs), y = Math.min(...ys);
        const w = Math.max(...xs) - x, h = Math.max(...ys) - y;
        if (w > 5 && h > 5) {
          setSelection({x, y, w, h});
          setShowSelectPopup(true);
          cacheSelectionPixels(x, y, w, h);
        }
      }
      setLassoPath([]);
      setSelStart(null);
      composite();
      return;
    }
    // End drawing — save history bila SEMUA pointers dah lepas.
    if (activePointersRef.current.size === 0 && activeStrokeRef.current) {
      // CANCEL pending dot jika masih pending (user angkat jari sebelum 80ms).
      // Ini elak single accidental dot dari saveHistory.
      if (pendingDotRef.current) {
        clearTimeout(pendingDotRef.current.timer);
        pendingDotRef.current = null;
      }
      isDrawing.current = false;
      activeStrokeRef.current = false;
      lastPt.current = null;
      // SAVE HISTORY HANYA jika stroke ada movement (>2px).
      // Sebelum ni: single tap (no movement) tetap saveHistory → undo/redo penuh
      // dengan noise dots. Sekarang: kalau strokeMovedRef false, skip save.
      if (strokeMovedRef.current) {
        saveHistory();
      }
      strokeMovedRef.current = false;
    }
  };

  // Cache pixels dari selection ke offscreen canvas + padam dari active layer
  // Ini supaya bila move/scale, kita ada cached pixels untuk draw semula
  const cacheSelectionPixels = (x: number, y: number, w: number, h: number) => {
    if (!activeLayer) return;
    const tmp = document.createElement("canvas");
    tmp.width = w; tmp.height = h;
    const tctx = tmp.getContext("2d")!;
    // Salin pixel dari selection
    tctx.drawImage(activeLayer.canvas, x, y, w, h, 0, 0, w, h);
    selPixelsRef.current = {canvas: tmp, x, y};
    // Jangan padam dari active layer — user mungkin hanya nak pilih, bukan move
    // Pixel akan dipadam hanya bila commit (move/scale mula)
  };

  // Selection actions
  const deleteSelection = () => {
    if (!selection || !activeLayer) return;
    const ctx = activeLayer.canvas.getContext("2d")!;
    ctx.clearRect(selection.x, selection.y, selection.w, selection.h);
    setSelection(null);
    setShowSelectPopup(false);
    composite();
    saveHistory();
  };
  const duplicateSelection = () => {
    if (!selection || !activeLayer) return;
    // Copy pixels from selection
    const tmp = document.createElement("canvas");
    tmp.width = selection.w; tmp.height = selection.h;
    const tctx = tmp.getContext("2d")!;
    tctx.drawImage(activeLayer.canvas, selection.x, selection.y, selection.w, selection.h, 0, 0, selection.w, selection.h);
    // Paste offset
    const ctx = activeLayer.canvas.getContext("2d")!;
    ctx.drawImage(tmp, selection.x + 20, selection.y + 20);
    setSelection({...selection, x: selection.x + 20, y: selection.y + 20});
    composite();
    saveHistory();
  };
  const closeSelection = () => {
    setSelection(null);
    setShowSelectPopup(false);
  };

  // Wheel zoom — sentiasa aktif (mouse wheel). Zoom pada cursor position.
  // UPGRADE: tak perlu lock — wheel sentiasa kawal camera sebab ia tak conflict dengan draw.
  const onWheel = (e: React.WheelEvent) => {
    const dc = displayRef.current; if (!dc) return;
    const rect = dc.getBoundingClientRect();
    const cx = e.clientX, cy = e.clientY;
    // Canvas point di bawah cursor (sebelum scale change)
    const canvasX = (cx - rect.left) / scaleRef.current;
    const canvasY = (cy - rect.top) / scaleRef.current;
    const step = e.deltaY > 0 ? -0.1 : 0.1;
    const newScale = Math.max(0.1, Math.min(8, scaleRef.current + step));
    const deltaScale = newScale - scaleRef.current;
    // Adjust offset supaya canvas point di bawah cursor kekal fixed pada screen
    // Formula: new_offset = offset - deltaScale * (canvas_point - canvas_center)
    const newOffsetX = offsetRef.current.x - deltaScale * (canvasX - workspaceW / 2);
    const newOffsetY = offsetRef.current.y - deltaScale * (canvasY - workspaceH / 2);
    setScale(newScale);
    setOffset({x: newOffsetX, y: newOffsetY});
    // Update ref serta-merta supaya zoom berturut-turut tak teleport
    scaleRef.current = newScale;
    offsetRef.current = {x: newOffsetX, y: newOffsetY};
  };

  // Touch events — DISSABLED sekarang sebab pointer events dah handle everything
  // (pinch + pan + draw) dengan lebih baik. Touch handlers ini redundant + boleh
  // conflict dengan pointer logic baru. Tinggal sebagai no-op untuk backward compat.
  const onTouchStart = (e: React.TouchEvent) => {
    // Pinch sekarang dikawal oleh onPointerDown/Move/Up menggunakan activePointersRef Map.
    // Tidak perlu logic di sini.
  };
  const onTouchMove = (e: React.TouchEvent) => {
    // Pinch logic dipindah ke onPointerMove. Tidak perlu logic di sini.
    // e.preventDefault masih dipanggil untuk block browser default scroll/zoom.
    if (e.touches.length >= 2) e.preventDefault();
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    // Pointer up dah handle pinch exit. Tidak perlu logic di sini.
  };

  // History — guna ImageData (bukan dataURL) untuk detect setiap titik + lebih cepat
  const saveHistory = useCallback(() => {
    const snap = layers.map(l => {
      const ctx = l.canvas.getContext("2d")!;
      return ctx.getImageData(0, 0, l.canvas.width, l.canvas.height);
    });
    const h = historyRef.current.slice(0, histIdxRef.current + 1);
    h.push(snap as any);
    // Workspace is larger than the save frame; keep history smaller to avoid memory spikes.
    if (h.length > 15) h.shift();
    historyRef.current = h;
    histIdxRef.current = h.length - 1;
    setHistVer(v => v + 1);
  }, [layers]);

  const undo = () => {
    if (histIdxRef.current <= 0) return;
    histIdxRef.current--;
    restoreHistory();
  };
  const redo = () => {
    if (histIdxRef.current >= historyRef.current.length - 1) return;
    histIdxRef.current++;
    restoreHistory();
  };
  const restoreHistory = () => {
    const snap = historyRef.current[histIdxRef.current] as any[];
    if (!snap) return;
    const newLayers = layers.map((l, i) => {
      const c = document.createElement("canvas");
      c.width = snap[i]?.width || workspaceW; c.height = snap[i]?.height || workspaceH;
      const ctx = c.getContext("2d")!;
      if (snap[i]) ctx.putImageData(snap[i], 0, 0);
      return {...l, canvas: c};
    });
    setLayers(newLayers);
    setHistVer(v => v + 1);
  };

  // Layers
  const addLayer = () => {
    const c = document.createElement("canvas");
    c.width = workspaceW; c.height = workspaceH;
    const nl = [...layers, { id: uid("l"), name: `Layer ${layers.length + 1}`, visible: true, opacity: 1, canvas: c }];
    setLayers(nl);
    setActiveLayerIdx(nl.length - 1);
    setShowLayerPopup(false);
  };
  const deleteLayer = (idx: number) => {
    if (layers.length <= 1) return;
    const nl = layers.filter((_, i) => i !== idx);
    setLayers(nl);
    if (activeLayerIdx >= nl.length) setActiveLayerIdx(nl.length - 1);
    setConfirmDelete(null);
  };
  const duplicateLayer = (idx: number) => {
    const c = document.createElement("canvas");
    c.width = workspaceW; c.height = workspaceH;
    c.getContext("2d")!.drawImage(layers[idx].canvas, 0, 0);
    const nl = [...layers];
    nl.splice(idx + 1, 0, { id: uid("l"), name: `${layers[idx].name} Copy`, visible: true, opacity: layers[idx].opacity, canvas: c });
    setLayers(nl);
    setActiveLayerIdx(idx + 1);
  };
  const moveLayer = (idx: number, dir: -1 | 1) => {
    const ni = idx + dir;
    if (ni < 0 || ni >= layers.length) return;
    const nl = [...layers];
    [nl[idx], nl[ni]] = [nl[ni], nl[idx]];
    setLayers(nl);
    setActiveLayerIdx(ni);
  };

  // Canvas ratio adjust — FIX: guna setCanvasW/setCanvasH (state, bukan const)
  const adjustCanvasRatio = (ratio: string) => {
    let newW = canvasW, newH = canvasH;
    if (ratio === "1:1") { newW = 768; newH = 768; }
    else if (ratio === "2:1") { newW = 1024; newH = 512; }
    else if (ratio === "1:2") { newW = 512; newH = 1024; }
    // Resize all layers — preserve content at top-left, may crop
    setLayers(prev => prev.map(l => {
      const c = document.createElement("canvas");
      c.width = newW + WORKSPACE_PAD * 2; c.height = newH + WORKSPACE_PAD * 2;
      c.getContext("2d")!.drawImage(l.canvas, 0, 0);
      return {...l, canvas: c};
    }));
    // Update canvas dimensions
    setCanvasW(newW);
    setCanvasH(newH);
    setShowCanvasAdjust(false);
    setHistVer(v => v + 1);
    // Composite after state update
    setTimeout(() => { composite(); saveHistory(); }, 50);
  };

  // Import
  const handleImport = (url: string) => {
    if (!activeLayer) return;
    const ctx = activeLayer.canvas.getContext("2d")!;
    const img = new Image();
    img.onload = () => {
      const ratio = Math.min(canvasW / img.width, canvasH / img.height);
      const w = img.width * ratio, h = img.height * ratio;
      ctx.drawImage(img, originX + (canvasW - w) / 2, originY + (canvasH - h) / 2, w, h);
      composite();
      saveHistory();
    };
    img.src = url;
    setShowImportPopup(false);
    setShowDropdown(false);
  };

  // Render composite (layers + shapes) ke canvas baru — guna untuk Save/Export
  const renderToCanvas = () => {
    const dc = document.createElement("canvas");
    dc.width = workspaceW; dc.height = workspaceH;
    const ctx = dc.getContext("2d")!;
    for (const l of layers) { if (!l.visible) continue; ctx.globalAlpha = l.opacity; ctx.drawImage(l.canvas, 0, 0); }
    ctx.globalAlpha = 1;
    // Render shapes on top
    for (const s of shapes) drawShape(ctx, s);
    return dc;
  };

  // Render CROPPED — hanya kawasan frame (canvasW × canvasH), bukan full workspace.
  // Ini yang digunakan sebagai pngUrl supaya sprite dalam game hanya tunjuk lukisan
  // di dalam frame, bukan seluruh workspace termasuk pad luar.
  const renderCroppedCanvas = () => {
    const full = renderToCanvas();
    const cropped = document.createElement("canvas");
    cropped.width = canvasW; cropped.height = canvasH;
    const ctx = cropped.getContext("2d")!;
    // Ambil hanya kawasan frame dari (originX, originY) sebesar (canvasW, canvasH)
    ctx.drawImage(full, originX, originY, canvasW, canvasH, 0, 0, canvasW, canvasH);
    return cropped;
  };

  // Save — pngUrl kini CROPPED (frame only), supaya sprite dalam game betul
  const handleSave = () => {
    const cropped = renderCroppedCanvas();
    const full = renderToCanvas(); // still keep full workspace for layers
    onSave({
      id: editingAsset?.id || uid("draw"), name: assetName, pngUrl: cropped.toDataURL("image/png"),
      width: canvasW, height: canvasH, // width/height = frame size (cropped), bukan workspace
      workspaceWidth: workspaceW, workspaceHeight: workspaceH,
      frameWidth: canvasW, frameHeight: canvasH, originX, originY,
      layers: layers.map(l => ({ id: l.id, name: l.name, visible: l.visible, opacity: l.opacity, dataUrl: l.canvas.toDataURL() })),
      shapes,
      createdAt: editingAsset?.createdAt || Date.now(), updatedAt: Date.now(),
    });
    onClose();
  };

  // Export = download CROPPED PNG (frame only) + save data silently
  const handleExport = () => {
    const cropped = renderCroppedCanvas();
    const a = document.createElement("a");
    a.href = cropped.toDataURL("image/png"); a.download = `${assetName}.png`; a.click();
    onSave({
      id: editingAsset?.id || uid("draw"), name: assetName, pngUrl: cropped.toDataURL("image/png"),
      width: canvasW, height: canvasH, // width/height = frame size (cropped)
      workspaceWidth: workspaceW, workspaceHeight: workspaceH,
      frameWidth: canvasW, frameHeight: canvasH, originX, originY,
      layers: layers.map(l => ({ id: l.id, name: l.name, visible: l.visible, opacity: l.opacity, dataUrl: l.canvas.toDataURL() })),
      shapes,
      createdAt: editingAsset?.createdAt || Date.now(), updatedAt: Date.now(),
    });
    setShowDropdown(false);
  };

  if (!open) return null;

  const canUndo = histIdxRef.current > 0;
  const canRedo = histIdxRef.current < historyRef.current.length - 1;

  return (
    <div className="fixed inset-0 z-[200] bg-[#1a1a1a] flex flex-col select-none">
      {/* Top bar */}
      <div className="flex items-center justify-between px-4 py-2 bg-[#252525] border-b border-[#333] shrink-0">
        <div className="flex items-center gap-3">
          <button onClick={onClose} className="text-[#888] hover:text-white p-1"><X size={18} /></button>
          <input type="text" value={assetName} onChange={e => setAssetName(e.target.value)}
            className="bg-transparent text-sm text-white outline-none border-b border-transparent focus:border-[#4a90e2] w-40" />
        </div>
        <div className="flex items-center gap-2">
          <button onClick={undo} disabled={!canUndo} className="p-2 rounded hover:bg-[#333] text-[#888] disabled:opacity-20"><Undo size={16} /></button>
          <button onClick={redo} disabled={!canRedo} className="p-2 rounded hover:bg-[#333] text-[#888] disabled:opacity-20"><Redo size={16} /></button>
          <div className="w-px h-5 bg-[#333] mx-1" />
          <button onClick={handleExport} className="px-3 py-1.5 bg-[#333] hover:bg-[#444] text-[#ccc] rounded text-xs font-bold uppercase">Export</button>
          <button onClick={handleSave} className="px-4 py-1.5 bg-[#4a90e2] hover:bg-[#5b9cf2] text-white rounded text-xs font-bold uppercase">Save</button>
          <div className="w-px h-5 bg-[#333] mx-1" />
          {/* Lock button — lock DRAWING (camera free). Unlock = draw mode (zoom locked). */}
          <button onClick={() => setLocked(!locked)} className={cn("p-2 rounded transition-colors", locked ? "bg-[#4a90e2]/20 text-[#4a90e2]" : "text-[#888] hover:bg-[#333]")} title={locked ? "Draw locked — camera free. Click to draw." : "Draw mode — zoom locked. Click for camera."}>
            {locked ? <Lock size={16} /> : <Unlock size={16} />}
          </button>
          <div className="relative">
            <button onClick={() => setShowDropdown(!showDropdown)} className="p-2 rounded hover:bg-[#333] text-[#888]"><MoreVertical size={16} /></button>
            {showDropdown && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setShowDropdown(false)} />
                <div className="absolute right-0 top-full mt-1 bg-[#2a2a2a] border border-[#444] rounded-lg shadow-xl z-20 py-1 w-40">
                  <button onClick={() => { setShowImportPopup(true); setShowDropdown(false); }}
                    className="w-full px-3 py-2 text-left text-xs text-[#ccc] hover:bg-[#333] flex items-center gap-2">
                    <Upload size={14} /> Import Image
                  </button>
                  <div className="border-t border-[#444] my-1" />
                  <button onClick={() => { setShowCanvasAdjust(true); setShowDropdown(false); }}
                    className="w-full px-3 py-2 text-left text-xs text-[#ccc] hover:bg-[#333] flex items-center gap-2">
                    <Square size={14} /> Canvas Size
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Selection popup — top center */}
      {showSelectPopup && selection && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 flex items-center gap-1 bg-[#2a2a2a] border border-[#444] rounded-lg shadow-xl z-30 px-2 py-1">
          <button onClick={duplicateSelection} className="p-2 hover:bg-[#333] text-[#4a90e2]" title="Duplicate"><Copy size={16} /></button>
          <button onClick={deleteSelection} className="p-2 hover:bg-[#333] text-red-400" title="Delete"><Trash2 size={16} /></button>
          <div className="w-px h-5 bg-[#444] mx-1" />
          <button onClick={closeSelection} className="p-2 hover:bg-[#333] text-[#888]" title="Close selection"><X size={16} /></button>
        </div>
      )}

      {/* Main area */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left sidebar — shift ke kanan lebih (ml-4) supaya tak kena front camera Android */}
        <div className="w-14 ml-4 bg-[#252525] border-r border-[#333] flex flex-col items-center py-3 gap-2 shrink-0">
          {/* Current color */}
          <button onClick={() => setShowColorPicker(!showColorPicker)}
            className="w-10 h-10 rounded-lg border-2 border-[#444] hover:border-[#999] transition-colors"
            style={{ backgroundColor: color }} title="Color" />
          {/* Brush size — bulatan putih tengah, click → popup slider */}
          <div className="relative">
            <button onClick={() => setShowBrushPopup(!showBrushPopup)}
              className="w-10 h-10 rounded-lg bg-[#1a1a1a] border border-[#444] hover:border-[#4a90e2] flex items-center justify-center"
              title="Brush Size">
              <div className="rounded-full bg-white"
                style={{ width: Math.min(32, Math.max(4, brushSize)), height: Math.min(32, Math.max(4, brushSize)) }} />
            </button>
            {showBrushPopup && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setShowBrushPopup(false)} />
                <div className="absolute left-full top-0 ml-1 bg-[#2a2a2a] border border-[#444] rounded-lg shadow-xl z-20 p-3 w-40">
                  <div className="text-[10px] text-white font-bold uppercase mb-2">Size: {brushSize}px</div>
                  <input type="range" min={1} max={80} value={brushSize}
                    onChange={e => setBrushSize(Number(e.target.value))}
                    className="w-full" />
                  <div className="flex justify-between text-[8px] text-[#888] mt-1">
                    <span>1</span>
                    <span>80</span>
                  </div>
                </div>
              </>
            )}
          </div>
          <div className="w-8 h-px bg-[#333] my-1" />
          {/* Brush */}
          <button onClick={() => setTool("brush")} className={cn("w-10 h-10 rounded-lg flex items-center justify-center", tool === "brush" ? "bg-[#4a90e2] text-white" : "text-[#888] hover:bg-[#333]")}>
            <Pencil size={18} />
          </button>
          {/* Eraser */}
          <button onClick={() => setTool("eraser")} className={cn("w-10 h-10 rounded-lg flex items-center justify-center", tool === "eraser" ? "bg-[#4a90e2] text-white" : "text-[#888] hover:bg-[#333]")}>
            <Eraser size={18} />
          </button>
          {/* Bucket (fill) — simple, no popup */}
          <button onClick={() => setTool("bucket")} className={cn("w-10 h-10 rounded-lg flex items-center justify-center", tool === "bucket" ? "bg-[#4a90e2] text-white" : "text-[#888] hover:bg-[#333]")} title="Fill">
            <PaintBucket size={18} />
          </button>
          {/* Selection — popup with rect/lasso options */}
          <div className="relative">
            <button onClick={() => setShowSelectPopupMode(!showSelectPopupMode)} className={cn("w-10 h-10 rounded-lg flex items-center justify-center", tool === "select" ? "bg-[#4a90e2] text-white" : "text-[#888] hover:bg-[#333]")}>
              <Square size={18} className={cn(tool === "select" && selectMode === "lasso" && "rounded-full")} />
            </button>
            {showSelectPopupMode && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setShowSelectPopupMode(false)} />
                <div className="absolute left-full bottom-0 ml-1 bg-[#2a2a2a] border border-[#444] rounded-lg shadow-xl z-20 py-1 w-28">
                  <button onClick={() => { setTool("select"); setSelectMode("rect"); setShowSelectPopupMode(false); }}
                    className={cn("w-full px-3 py-2 text-left text-xs flex items-center gap-2 hover:bg-[#333]", selectMode === "rect" ? "text-[#4a90e2]" : "text-[#ccc]")}>
                    <Square size={14} /> Rect
                  </button>
                  <button onClick={() => { setTool("select"); setSelectMode("lasso"); setShowSelectPopupMode(false); }}
                    className={cn("w-full px-3 py-2 text-left text-xs flex items-center gap-2 hover:bg-[#333]", selectMode === "lasso" ? "text-[#4a90e2]" : "text-[#ccc]")}>
                    <Spline size={14} /> Lasso
                  </button>
                </div>
              </>
            )}
          </div>
          <div className="flex-1" />
          {/* Add Shape button dipindah ke ShapesPanel (top-right) — buang dari sidebar kiri. */}
        </div>

        {/* Center — canvas */}
        <div className="flex-1 flex items-center justify-center bg-[#111] overflow-hidden relative"
          onWheel={onWheel} onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}>
          <div style={{ transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`, transformOrigin: "center" }}>
            <canvas ref={displayRef} width={workspaceW} height={workspaceH}
              className="touch-none shadow-2xl bg-[#222]"
              style={{ cursor: (locked || cameraModeActive || pinchActiveRef.current) ? "grab" : tool === "select" ? "crosshair" : "crosshair" }}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onPointerLeave={(e) => { const bc = brushCursorRef.current; if (bc) bc.style.display = "none"; onPointerUp(e); }}
            />
          </div>
          {/* Zoom controls — zoom pada center canvas (offset tak berubah sebab anchor == canvas_center) */}
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-2">
            <button onClick={() => {
              const newScale = Math.max(0.1, scaleRef.current - 0.2);
              setScale(newScale); scaleRef.current = newScale;
            }} className="w-8 h-8 bg-[#333] hover:bg-[#444] text-white rounded font-bold">-</button>
            <span className="text-[10px] text-[#888] w-12 text-center">{Math.round(scale * 100)}%</span>
            <button onClick={() => {
              const newScale = Math.min(5, scaleRef.current + 0.2);
              setScale(newScale); scaleRef.current = newScale;
            }} className="w-8 h-8 bg-[#333] hover:bg-[#444] text-white rounded font-bold">+</button>
            <button onClick={() => {
              setScale(1); setOffset({x: 0, y: 0});
              scaleRef.current = 1; offsetRef.current = {x: 0, y: 0};
            }} className="px-3 h-8 bg-[#4a90e2]/20 text-[#4a90e2] rounded text-[10px] uppercase font-bold">Fit</button>
          </div>
          {/* Lock indicator — icon sahaja, no text. Tunjuk bila lock manual ATAU
              auto camera mode (2-finger) aktif. */}
          {(locked || cameraModeActive) && (
            <div className="absolute top-3 right-3 w-8 h-8 rounded-full bg-[#4a90e2]/20 border border-[#4a90e2]/40 flex items-center justify-center z-20 transition-opacity"
              title={cameraModeActive ? "Camera mode — 2 fingers active. Drawing paused." : "Draw locked — single-finger pans camera."}>
              <Lock size={14} className="text-[#4a90e2]" />
            </div>
          )}

          {/* SHAPES PANEL — hierarchy-style, icon-only button (top-right).
              + button untuk add shape (Box/Circle popup).
              Click shape → select. Hover untuk nama. Minimal text.
              Kalau add shape dari sini, ia muncul di canvas (sama macam sebelum ni). */}
          <div className="absolute top-3 right-14 z-30 flex items-center gap-1">
            {/* Toggle button — icon-only */}
            <button
              onClick={() => setShowShapesPanel(!showShapesPanel)}
              className={cn(
                "w-8 h-8 rounded-lg backdrop-blur-sm border flex items-center justify-center transition-all",
                showShapesPanel
                  ? "bg-[#4a90e2] border-[#4a90e2] text-white"
                  : "bg-black/60 border-white/10 text-white/80 hover:text-white hover:bg-black/80"
              )}
              title="Shapes Panel"
            >
              <Layers size={14} />
              {shapes.length > 0 && (
                <span className="absolute -top-1 -right-1 bg-[#4a90e2] text-white text-[8px] w-3.5 h-3.5 rounded-full flex items-center justify-center font-bold border border-[#1a1a1a]">
                  {shapes.length}
                </span>
              )}
            </button>

            {/* + button — add shape popup (Box / Circle). Selalu visible supaya
                user senang add walaupun panel tutup. */}
            <div className="relative">
              <button
                onClick={() => setShowShapeAddPopup(!showShapeAddPopup)}
                className={cn(
                  "w-8 h-8 rounded-lg backdrop-blur-sm border flex items-center justify-center transition-all",
                  showShapeAddPopup
                    ? "bg-[#4a90e2] border-[#4a90e2] text-white"
                    : "bg-black/60 border-white/10 text-white/80 hover:text-white hover:bg-black/80"
                )}
                title="Add Shape"
              >
                <Plus size={14} />
              </button>
              {showShapeAddPopup && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setShowShapeAddPopup(false)} />
                  <div className="absolute right-0 top-full mt-1 bg-[#2a2a2a] border border-[#444] rounded-lg shadow-xl z-20 py-1 w-28">
                    <button onClick={() => { addShape("box"); setShowShapeAddPopup(false); }}
                      className="w-full px-3 py-2 text-left text-xs text-[#ccc] hover:bg-[#333] flex items-center gap-2">
                      <Box size={14} /> Box
                    </button>
                    <button onClick={() => { addShape("circle"); setShowShapeAddPopup(false); }}
                      className="w-full px-3 py-2 text-left text-xs text-[#ccc] hover:bg-[#333] flex items-center gap-2">
                      <Circle size={14} /> Circle
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Shapes panel body — collapsible, hierarchy-style list. */}
          {showShapesPanel && (
            <div className="absolute top-12 right-3 w-44 max-h-[60vh] bg-[#1e1e1e] border border-[#333] rounded-lg shadow-2xl z-30 flex flex-col overflow-hidden">
              {/* Header — minimal, icon + count, no verbose text */}
              <div className="flex items-center justify-between px-2 py-1.5 border-b border-[#333] bg-[#252525]">
                <div className="flex items-center gap-1.5">
                  <Layers size={11} className="text-white/60" />
                  <span className="text-[10px] text-white/60 font-bold">{shapes.length}</span>
                </div>
                <button
                  onClick={() => setShowShapesPanel(false)}
                  className="text-white/30 hover:text-white p-0.5 rounded hover:bg-white/10"
                >
                  <X size={11} />
                </button>
              </div>
              {/* Shape list — click select, hover shows name via title attr */}
              <div className="flex-1 overflow-y-auto py-1 min-h-[40px]">
                {shapes.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-4 text-white/20">
                    <Box size={16} className="mb-1 opacity-50" />
                  </div>
                ) : (
                  shapes.slice().reverse().map((s, idx) => {
                    const isSelected = selectedShapeId === s.id;
                    return (
                      <div
                        key={s.id}
                        className={cn(
                          "flex items-center gap-1.5 px-2 py-1.5 cursor-pointer transition-colors group border-l-2",
                          isSelected
                            ? "bg-[#4a90e2]/30 border-[#4a90e2]"
                            : "hover:bg-white/5 border-transparent"
                        )}
                        title={`${s.type} #${shapes.length - idx}`}
                        onClick={() => {
                          setSelectedShapeId(s.id);
                          setShowShapeProps(true);
                          setTool("shape");
                          composite();
                        }}
                      >
                        {/* Shape type icon */}
                        <span className={cn("flex-shrink-0", isSelected ? "text-[#4a90e2]" : "text-white/50")}>
                          {s.type === "circle" ? <Circle size={11} /> : <Box size={11} />}
                        </span>
                        {/* Color swatch */}
                        <span
                          className="w-3 h-3 rounded-sm border border-white/20 flex-shrink-0"
                          style={{ backgroundColor: s.fillColor || "#888" }}
                        />
                        {/* Index number — no verbose name, just position */}
                        <span className={cn(
                          "flex-1 text-[10px] font-mono",
                          isSelected ? "text-white font-bold" : "text-white/60"
                        )}>
                          {s.type === "circle" ? "C" : "B"}{shapes.length - idx}
                        </span>
                        {/* Delete button — only on hover */}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteShape(s.id);
                          }}
                          className="opacity-0 group-hover:opacity-100 text-red-400/60 hover:text-red-400 p-0.5 transition-opacity"
                          title="Delete"
                        >
                          <Trash2 size={10} />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* BRUSH PREVIEW CURSOR — circle mengikut brush size, follow pointer.
              PERF: dikawal via direct DOM update (brushCursorRef) supaya
              pointermove semasa hover TIDAK trigger React re-render.
              Saiz di-scale dengan zoom supaya match saiz lukis sebenar. */}
          <div
            ref={brushCursorRef}
            className="absolute pointer-events-none rounded-full border-2 z-20"
            style={{ display: "none", boxShadow: "0 0 0 1px rgba(0,0,0,0.5)" }}
          />
        </div>

        {/* Bottom right — layer icon */}
        <button onClick={() => setShowLayerPopup(!showLayerPopup)}
          className={cn("absolute bottom-3 right-3 w-12 h-12 rounded-full shadow-lg flex items-center justify-center transition-colors z-30",
            showLayerPopup ? "bg-[#4a90e2] text-white" : "bg-[#333] text-[#888] hover:text-white")}
          title="Layers">
          <Layers size={20} />
          {layers.length > 0 && <span className="absolute -top-1 -right-1 bg-[#4a90e2] text-white text-[8px] w-4 h-4 rounded-full flex items-center justify-center font-bold">{layers.length}</span>}
        </button>
      </div>

      {/* Color picker popup (v1.4.3) — panel berjangkal di sebelah swatch
          sidebar (pattern sama dengan popup Brush Size), BUKAN modal tengah.
          ColorWheelPicker gaya standard: roda hue + SV + eyedropper + hex/RGB. */}
      {showColorPicker && (
        <>
          <div className="fixed inset-0 z-[209]" onClick={() => setShowColorPicker(false)} />
          <div className="fixed z-[210] left-[76px] top-1/2 -translate-y-1/2 max-h-[94vh] overflow-y-auto">
            <div className="bg-[#2a2a2a] border border-[#3a3a3a] rounded-lg shadow-2xl overflow-hidden">
              <div className="flex justify-between items-center px-2 pt-1.5">
                <span className="text-[9px] text-[#888] uppercase tracking-wider">Color</span>
                <button onClick={() => setShowColorPicker(false)} className="text-[#888] hover:text-white text-[11px] leading-none px-1 py-0.5" type="button" title="Close">x</button>
              </div>
              <div className="p-1.5">
                <ColorWheelPicker color={color} onChange={setColor} />
              </div>
            </div>
          </div>
        </>
      )}

      {/* Import popup */}
      {showImportPopup && (
        <div className="fixed inset-0 z-[210] bg-black/70 flex items-center justify-center" onClick={() => setShowImportPopup(false)}>
          <div className="bg-[#2a2a2a] border border-[#444] rounded-xl p-4 shadow-2xl max-w-md w-full" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-3">
              <span className="text-xs text-white font-bold uppercase">Import Image</span>
              <button onClick={() => setShowImportPopup(false)} className="text-[#888] hover:text-white"><X size={14} /></button>
            </div>
            {existingAssets.length === 0 ? (
              <p className="text-[10px] text-[#666] text-center py-6">No images imported yet.</p>
            ) : (
              <div className="grid grid-cols-4 gap-2 max-h-60 overflow-y-auto">
                {existingAssets.map(a => (
                  <button key={a.id} onClick={() => handleImport(a.url)}
                    className="bg-[#1a1a1a] border border-[#333] hover:border-[#4a90e2] rounded overflow-hidden">
                    <img src={a.url} alt={a.name} className="w-full h-16 object-contain" />
                    <div className="text-[8px] text-[#888] truncate px-1">{a.name}</div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Layer popup */}
      {showLayerPopup && (
        <div className="absolute bottom-16 right-3 w-56 bg-[#2a2a2a] border border-[#444] rounded-xl shadow-2xl z-30 overflow-hidden">
          <div className="flex items-center justify-between px-3 py-2 border-b border-[#444]">
            <span className="text-[10px] text-white font-bold uppercase">Layers</span>
            <button onClick={addLayer} className="text-[#4a90e2] hover:text-[#5b9cf2]"><Plus size={14} /></button>
          </div>
          <div className="max-h-48 overflow-y-auto">
            {[...layers].reverse().map((layer, revIdx) => {
              const idx = layers.length - 1 - revIdx;
              return (
                <div key={layer.id} className={cn("flex items-center gap-1 px-2 py-1.5 border-b border-[#333]", activeLayerIdx === idx ? "bg-[#4a90e2]/10" : "hover:bg-[#333]")}>
                  <button onClick={() => setLayers(prev => prev.map((l, i) => i === idx ? {...l, visible: !l.visible} : l))}
                    className="text-[#888] hover:text-white shrink-0">
                    {layer.visible ? <Eye size={12} /> : <EyeOff size={12} />}
                  </button>
                  <span onClick={() => setActiveLayerIdx(idx)} className="text-[10px] text-[#ccc] flex-1 truncate cursor-pointer">{layer.name}</span>
                  <button onClick={() => moveLayer(idx, 1)} className="text-[#555] hover:text-white"><ChevronUp size={12} /></button>
                  <button onClick={() => moveLayer(idx, -1)} className="text-[#555] hover:text-white"><ChevronDown size={12} /></button>
                  <button onClick={() => duplicateLayer(idx)} className="text-[#555] hover:text-[#4a90e2]"><Copy size={11} /></button>
                  {confirmDelete === layer.id ? (
                    <button onClick={() => deleteLayer(idx)} className="text-red-400 font-bold text-[8px] px-1">YES</button>
                  ) : (
                    <button onClick={() => setConfirmDelete(layer.id)} className="text-[#555] hover:text-red-400"><Trash2 size={11} /></button>
                  )}
                </div>
              );
            })}
          </div>
          {confirmDelete && (
            <div className="px-3 py-1.5 bg-red-900/20 border-t border-red-800/30 flex items-center justify-between">
              <span className="text-[9px] text-red-300">Delete?</span>
              <div className="flex gap-1">
                <button onClick={() => deleteLayer(layers.findIndex(l => l.id === confirmDelete))} className="text-[9px] text-red-400 font-bold px-1">YES</button>
                <button onClick={() => setConfirmDelete(null)} className="text-[9px] text-[#888] px-1">NO</button>
              </div>
            </div>
          )}
          {activeLayer && (
            <div className="px-3 py-2 border-t border-[#444]">
              <div className="flex items-center gap-2">
                <span className="text-[9px] text-[#666]">Opacity</span>
                <input type="range" min={0} max={1} step={0.1} value={activeLayer.opacity}
                  onChange={e => setLayers(prev => prev.map((l, i) => i === activeLayerIdx ? {...l, opacity: Number(e.target.value)} : l))}
                  className="flex-1 h-1" />
                <span className="text-[9px] text-[#888] w-7 text-right">{Math.round(activeLayer.opacity * 100)}%</span>
              </div>
            </div>
          )}
        </div>
      )}
      {/* Canvas adjust popup — warning + ratio selection */}
      {showCanvasAdjust && (
        <div className="fixed inset-0 z-[210] bg-black/70 flex items-center justify-center" onClick={() => setShowCanvasAdjust(false)}>
          <div className="bg-[#2a2a2a] border border-[#444] rounded-xl p-5 shadow-2xl max-w-sm w-full" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-3">
              <span className="text-xs text-white font-bold uppercase">Canvas Size</span>
              <button onClick={() => setShowCanvasAdjust(false)} className="text-[#888] hover:text-white"><X size={14} /></button>
            </div>
            <div className="bg-yellow-900/20 border border-yellow-700/40 rounded p-2 mb-3">
              <p className="text-[10px] text-yellow-300/80 leading-relaxed">
                Warning: Changing canvas size may crop your drawing. Content outside the new bounds will be lost. This won't delete layers.
              </p>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button onClick={() => adjustCanvasRatio("1:1")} className="p-3 bg-[#333] hover:bg-[#4a90e2] hover:text-white text-[#ccc] rounded text-xs font-bold uppercase">1:1<br/><span className="text-[8px] opacity-60">768×768</span></button>
              <button onClick={() => adjustCanvasRatio("2:1")} className="p-3 bg-[#333] hover:bg-[#4a90e2] hover:text-white text-[#ccc] rounded text-xs font-bold uppercase">2:1<br/><span className="text-[8px] opacity-60">1024×512</span></button>
              <button onClick={() => adjustCanvasRatio("1:2")} className="p-3 bg-[#333] hover:bg-[#4a90e2] hover:text-white text-[#ccc] rounded text-xs font-bold uppercase">1:2<br/><span className="text-[8px] opacity-60">512×1024</span></button>
            </div>
          </div>
        </div>
      )}

      {/* Selected shape mini-toolbar — top right (bawah 3-dot menu) */}
      {selectedShapeId && (() => {
        const s = shapes.find(sh => sh.id === selectedShapeId);
        if (!s) return null;
        return (
          <div className="absolute top-14 right-3 flex items-center gap-1 bg-[#2a2a2a] border border-[#444] rounded-lg shadow-xl z-30 px-2 py-1">
            <span className="text-[10px] text-[#4a90e2] font-bold uppercase px-1">{s.type}</span>
            <div className="w-px h-5 bg-[#444] mx-1" />
            <button onClick={() => setShowShapeProps(!showShapeProps)} className="p-2 hover:bg-[#333] text-[#888]" title="Properties">
              <MoreVertical size={14} />
            </button>
            <button onClick={() => deleteShape(s.id)} className="p-2 hover:bg-[#333] text-red-400" title="Delete shape">
              <Trash2 size={14} />
            </button>
          </div>
        );
      })()}

      {/* Shape Properties Panel — slide dari kanan, compact */}
      {showShapeProps && selectedShapeId && (() => {
        const s = shapes.find(sh => sh.id === selectedShapeId);
        if (!s) return null;
        return (
          <div className="absolute top-28 right-3 w-52 bg-[#2a2a2a] border border-[#444] rounded-lg shadow-2xl z-30 max-h-[70vh] overflow-y-auto">
            <div className="flex items-center justify-between px-2 py-1.5 border-b border-[#444] sticky top-0 bg-[#2a2a2a]">
              <span className="text-[9px] text-white font-bold uppercase">{s.type}</span>
              <button onClick={() => setShowShapeProps(false)} className="text-[#888] hover:text-white"><X size={11} /></button>
            </div>
            <div className="p-2 space-y-1.5">
              {/* Position — guna DragDial */}
              <div>
                <div className="text-[8px] text-[#888] uppercase mb-0.5">Position</div>
                <div className="flex gap-1 justify-around">
                  {/* Position dials reference the shape CENTRE (pivot) —
                      consistent with the main editor where transform.x/y IS
                      the object centre. Stored x/y stays top-left internally. */}
                  <DragDial label="X" value={Math.round(s.x + s.w / 2)} onChange={(n) => updateShape(s.id, {x: n - s.w / 2})} step={1} suffix="px" />
                  <DragDial label="Y" value={Math.round(s.y + s.h / 2)} onChange={(n) => updateShape(s.id, {y: n - s.h / 2})} step={1} suffix="px" />
                </div>
              </div>
              {/* Size */}
              <div>
                <div className="text-[8px] text-[#888] uppercase mb-0.5">Size</div>
                <div className="flex gap-1 justify-around">
                  {/* Size changes anchor at the CENTRE (pivot in the middle,
                      not the top-left corner). */}
                  <DragDial label="W" value={s.w} onChange={(n) => updateShapeSize(s.id, n, s.h)} min={20} step={1} suffix="px" />
                  <DragDial label="H" value={s.h} onChange={(n) => updateShapeSize(s.id, s.w, n)} min={20} step={1} suffix="px" />
                </div>
              </div>
              {/* Rotation */}
              <div>
                <div className="text-[8px] text-[#888] uppercase mb-0.5">Rotation</div>
                <div className="flex justify-center">
                  <DragDial value={s.rotation} onChange={(n) => updateShape(s.id, {rotation: n})} min={-180} max={180} step={1} suffix="°" speed={0.8} />
                </div>
              </div>
              {/* Opacity */}
              <div>
                <div className="text-[8px] text-[#888] uppercase mb-0.5">Opacity (fill)</div>
                <div className="flex justify-center">
                  <DragDial value={Math.round(s.opacity * 100)} onChange={(n) => updateShape(s.id, {opacity: Math.max(0, Math.min(1, n / 100))})} min={0} max={100} step={1} suffix="%" />
                </div>
              </div>
              {/* Corner radius (box only) */}
              {s.type === "box" && (
                <div>
                  <div className="text-[8px] text-[#888] uppercase mb-0.5">Corner</div>
                  <div className="flex justify-center">
                    <DragDial value={s.cornerRadius} onChange={(n) => updateShape(s.id, {cornerRadius: Math.max(0, n)})} min={0} max={100} step={1} suffix="px" />
                  </div>
                </div>
              )}
              {/* Stroke width — berasingan dari opacity, supaya opacity 0 tak padam line */}
              <div>
                <div className="text-[8px] text-[#888] uppercase mb-0.5">Line Size</div>
                <div className="flex justify-center">
                  <DragDial value={s.strokeWidth} onChange={(n) => updateShape(s.id, {strokeWidth: Math.max(0, Math.round(n))})} min={0} max={30} step={1} suffix="px" />
                </div>
              </div>
              {/* Fill color */}
              <div>
                <div className="text-[8px] text-[#888] uppercase mb-0.5">Fill Color</div>
                <ColorPickerButton color={s.fillColor} onChange={(hex) => updateShape(s.id, {fillColor: hex})}
                  buttonClassName="text-[10px] text-[#ccc]" />
              </div>
              {/* Stroke color */}
              <div>
                <div className="text-[8px] text-[#888] uppercase mb-0.5">Line Color</div>
                <ColorPickerButton color={s.strokeColor} onChange={(hex) => updateShape(s.id, {strokeColor: hex})}
                  buttonClassName="text-[10px] text-[#ccc]" />
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

// ====== Custom Color Wheel — fix fallback bug ======
