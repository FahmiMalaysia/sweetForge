// @ts-nocheck
/* eslint-disable react-hooks/refs -- RunPreview deliberately reads the mutable game-loop snapshot. */
/**
 * RunPreview — Extract dari GameEngineUI.tsx
 *
 * Fullscreen game preview yang muncul bila user klik Run atau Debug Run.
 * Termasuk:
 *   - Run wrapper (touch handlers)
 *   - Game canvas (uniform scale Math.max = Cover/Crop)
 *   - Control buttons (Stop Run, Debug Console toggle)
 *   - Debug Console overlay (untuk debugrun mode)
 *   - Joystick overlays
 *
 * Position math SAMA macam EditorCanvas — guna logicalSize sebagai reference,
 * supaya apa yang user letak dalam editor = apa yang muncul dalam Run.
 */
import React, { PointerEvent as ReactPointerEvent, MutableRefObject, useState } from "react";
import { Terminal, Square, Pause, Play, Copy, Check, Maximize2, Minimize2, ChevronDown, ChevronUp, X } from "lucide-react";
import { JoystickOverlay } from "../JoystickOverlay";
import { TiledSprite } from "../TiledSprite";
import { SpriteVisual } from "../SpriteVisual";
import { getSpriteBackgroundColor, resolveSpriteObjectFit } from "@/lib/spriteRender";
import { buildClipPathForChild } from "@/lib/clipGeometry";
import { collectHiddenObjectIds } from "@/lib/objectVisibility";
import { translateGameText, type GameLocalizationSettings } from "@/lib/gameI18n";
import type {
  RenderObject,
  GlobalVariable,
  JoystickSetting,
  SpriteComponent,
  TextComponent,
  CollisionComponent,
  ScriptComponent,
} from "@/lib/types";
import type { RunState } from "@/lib/useScriptRunner";
// NOTE: applyAnchor TIDAK DIGUNA di sini lagi — anchor offset sudah DIBAKE
// ke runtime transforms semasa Run start + di-sync setiap tick (lihat
// anchorUtils.syncAnchorsToRuntime & GameEngineUI). Jadi obj.transform.x/y
// SEDIA ADA pada kedudukan DISPLAY. Ini memastikan collision detection,
// camera follow, scripts dan render semua berada pada koordinat YANG SAMA —
// fix bug "collision tak real bila guna anchor + device ratio lain".
import { flattenWithWorldTransform, computeParallaxFactors, applyRenderInterpolation, rotateOffsetDeg } from "@/lib/childUtils";
import { getWheelDebugInfo, physicsColliderOutline } from "@/lib/physicsWorld";
import { WheelTravelGizmo } from "../WheelTravelGizmo";
import { TilemapView } from "../TilemapView";
import { RichTextView } from "../RichTextView";
import { UIControlView } from "../UIControlView";
import { getTilemapCollisionCached, normalizeTilemapData } from "@/lib/tilemap";
import { worldRectToTilemapViewport } from "@/lib/tilemapRender";
import { isNativeCapacitor } from "@/lib/capacitor";
import { cn } from "@/lib/utils";

/**
 * TilemapCollisionOutline (v1.6.1) — garisan kuning collision tilemap dalam
 * Debug Run. Berkongsi cache getTilemapCollisionCached() dengan Box2D.
 */
function TilemapCollisionOutline({ data }: { data: any }) {
  const rev = data ? data.rev : -1;
  const shapes = React.useMemo(
    () => getTilemapCollisionCached(data && data.chunks && data.collision ? data : normalizeTilemapData(data)).shapes,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, rev],
  );
  if (shapes.rects.length === 0 && shapes.triangles.length === 0) return null;
  const stroke = "rgb(250, 204, 21)";
  return (
    <div className="absolute pointer-events-none" data-tilemap-collision style={{ left: "50%", top: "50%", width: 0, height: 0, zIndex: 5 }}>
      <svg className="absolute overflow-visible" style={{ left: 0, top: 0, width: 1, height: 1 }}>
        {shapes.rects.map((r, i) => (
          <rect key={`r${i}`} x={r.x} y={r.y} width={r.w} height={r.h} fill="none" stroke={stroke} strokeWidth={1.5} />
        ))}
        {shapes.triangles.map((t, i) => (
          <polygon key={`t${i}`} points={t.map((q) => `${q.x},${q.y}`).join(" ")} fill="none" stroke={stroke} strokeWidth={1.5} />
        ))}
      </svg>
    </div>
  );
}

/**
 * CollisionDebugOutline (v1.5.12) — garisan kuning collision dalam Debug Run.
 *
 * Aduan: "visual collision terlepas dari collision sebenar". Tiga punca,
 * semuanya di overlay (fizik betul):
 *   1. Poligon DIPUTAR DUA KALI — titik diputar ikut rot objek di dalam div
 *      yang SUDAH diputar → kereta senget 27° menunjukkan kuning senget 54°.
 *   2. Offset collider dilukis di dalam div berputar (R·offset), sedangkan
 *      fizik meletak pusat badan di kedudukan objek + offset TANPA putaran.
 *   3. Poligon cekung / > 8 bucu: fizik guna hull cembung ≤ 8 bucu, overlay
 *      melukis titik mentah.
 * Kini bentuk diambil daripada physicsColliderOutline() (kod sama dengan
 * yang membina fixture Box2D) dan diletak dalam bingkai badan fizik:
 * pusat = pusat objek + offset (dunia), putaran = putaran dunia objek,
 * TANPA cermin (skala negatif mencermin sprite, bukan collider).
 * Dilukis DI ATAS sprite (z-index) — dahulu tersorok di belakang imej.
 */
function CollisionDebugOutline({ coll, rotation, flipX, flipY, colliding }: {
  coll: any;
  /** Putaran dunia div objek (darjah) — div induk sudah diputar sebanyak ini. */
  rotation: number;
  flipX: boolean;
  flipY: boolean;
  colliding: boolean;
}) {
  const outline = physicsColliderOutline(coll);
  if (!outline) return null;
  const rot = Number.isFinite(rotation) ? rotation : 0;
  // Offset DUNIA → bingkai div berputar: R(−rot)·offset.
  const rad = (-rot * Math.PI) / 180;
  const ox = Number(coll.offsetX || 0), oy = Number(coll.offsetY || 0);
  const lx = ox * Math.cos(rad) - oy * Math.sin(rad);
  const ly = ox * Math.sin(rad) + oy * Math.cos(rad);
  // Div induk = scale(±1) · rotate(rot). Batalkan cermin supaya bingkai
  // dalaman = putaran tulen (seperti badan Box2D): R(−rot)·S·R(rot).
  const unflip = flipX || flipY
    ? `rotate(${-rot}deg) scale(${flipX ? -1 : 1}, ${flipY ? -1 : 1}) rotate(${rot}deg) `
    : "";
  const stroke = "rgb(250, 204, 21)";
  const sw = colliding ? 2.5 : 1.5;
  return (
    <div
      className="absolute pointer-events-none"
      data-collision-outline={outline.kind}
      style={{ left: "50%", top: "50%", width: 0, height: 0, zIndex: 5, transformOrigin: "0 0", transform: `${unflip}translate(${lx}px, ${ly}px)` }}
    >
      <svg className="absolute overflow-visible" style={{ left: 0, top: 0, width: 1, height: 1 }}>
        {outline.kind === "circle" ? (
          <circle cx={0} cy={0} r={outline.diameter / 2} fill="none" stroke={stroke} strokeWidth={sw} />
        ) : (
          <>
            {outline.authored && (
              <polygon
                points={outline.authored.map((p) => `${p.x},${p.y}`).join(" ")}
                fill="none"
                stroke={stroke}
                strokeOpacity={0.45}
                strokeWidth={1}
                strokeDasharray="4 3"
              />
            )}
            <polygon points={outline.points.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke={stroke} strokeWidth={sw} />
          </>
        )}
      </svg>
    </div>
  );
}

export interface DebugLog {
  type: "error" | "log";
  msg: string;
}

interface RunPreviewProps {
  previewMode: "run" | "debugrun";
  runObjects: RenderObject[];
  runScale: { x: number; y: number };
  logicalSize: { w: number; h: number };
  displayMode: "cover" | "fit";
  /** Game-facing language packs resolved from Game Settings at Run start. */
  localization?: GameLocalizationSettings;
  activeLocale?: string;
  runWrapperRef: React.RefObject<HTMLDivElement>;
  runCanvasRef: React.RefObject<HTMLDivElement>;
  runStateRef: MutableRefObject<RunState>;
  joysticks: JoystickSetting[];
  showDebugConsole: boolean;
  debugLogs: DebugLog[];
  /** Runtime errors (red) — only shown in debug-run mode, not in normal run. */
  runtimeErrors?: any[];
  variables: GlobalVariable[];
  objects: RenderObject[];
  currentFps: number;
  /** Whether collision shapes should be drawn over objects during debug. */
  showCollisionOverlay: boolean;
  /** Debug Run: lukis had tayar + teks sambungan "tayar → kereta"
   * (Settings → Debug Visualisation → Wheel Limits & Links). Default ON. */
  showWheelDebug?: boolean;
  // FIX (DEBUG): New toggle-driven visualisation props. Both render in run
  // AND debugrun (the existing debug-only lines at RunPreview.tsx:684-763
  // remain debug-only — these are user-facing ones that the user can opt into).
  /** Red X-axis + green Y-axis at world (0,0), tracking camera. */
  showWorldLines: boolean;
  /** Yellow rectangle showing the camera's visible viewport bounds. */
  showCameraLines: boolean;
  updateTouchGlobals: (e: any, prefix: string) => void;
  executeScripts: (
    eventType: string,
    targetObjId?: string,
    condition?: (n: any) => boolean,
  ) => void;
  handleStopRun: () => void;
  isPaused?: boolean;
  onTogglePause?: () => void;
  setShowDebugConsole: (v: boolean) => void;
  setDebugLogs: (updater: (prev: any[]) => any[]) => void;
  setShowCollisionOverlay: (v: boolean) => void;
  /**
   * When true, this RunPreview is running inside a GameHub Play iframe (/play route).
   * - Pause/Stop buttons are HIDDEN (user exits via ESC or Android back button).
   * - The control toolbar is not rendered at all.
   * - ESC key + popstate (Android back) → calls handleStopRun (which exits to GameHub).
   * This prevents Play users from accessing the editor (anti-theft).
   */
  playOnly?: boolean;
}

/** Measure a scroll object's content bounds (manual override or auto from children). */
function measureScrollContent(object: any): { w: number; h: number } {
  const sc = object.scroll || {};
  let w = Number(sc.contentW || 0);
  let h = Number(sc.contentH || 0);
  let minX = 0, minY = 0, maxX = 0, maxY = 0;
  const walk = (o: any, ox: number, oy: number) => {
    const t = o.transform || {};
    // This object's own position (local within its parent).
    const x = ox + Number(t.x || 0);
    const y = oy + Number(t.y || 0);
    const hw = Math.abs(Number(t.sX ?? 50)) / 2;
    const hh = Math.abs(Number(t.sY ?? 50)) / 2;
    minX = Math.min(minX, x - hw); maxX = Math.max(maxX, x + hw);
    minY = Math.min(minY, y - hh); maxY = Math.max(maxY, y + hh);

    // FIX (GRID IN SCROLL): if this CHILD is a grid, its children are laid out
    // in cells (matching flattenWithWorldTransform), NOT stacked at the grid's
    // own position. Without this, a scroll containing a grid measured as one
    // small box → no scrollbar, no scrolling, "unknown max limit".
    const ownGrid = o.grid;
    if (ownGrid) {
      const columns = Math.max(1, Number(ownGrid.columns || 1));
      const cellW = Math.max(1, Number(ownGrid.cellW || 64));
      const cellH = Math.max(1, Number(ownGrid.cellH || 64));
      const gapX = Math.max(0, Number(ownGrid.gapX || 0));
      const gapY = Math.max(0, Number(ownGrid.gapY || 0));
      const gridW = columns * cellW + (columns - 1) * gapX;
      const alignX = ownGrid.align === "center" ? -gridW / 2 : -Math.abs(Number(t.sX || 0)) / 2;
      (o.children || []).forEach((c: any, ci: number) => {
        const col = ci % columns;
        const row = Math.floor(ci / columns);
        walk(c, x + alignX + col * (cellW + gapX) + cellW / 2,
                y - Math.abs(Number(t.sY || 0)) / 2 + row * (cellH + gapY) + cellH / 2);
      });
    } else {
      (o.children || []).forEach((c: any) => walk(c, x, y));
    }
  };
  (object.children || []).forEach((c: any) => walk(c, 0, 0));
  if (w <= 0) w = maxX - minX;
  if (h <= 0) h = maxY - minY;
  return { w, h };
}

/** Clamp a scroll offset to [0, maxScroll] on one axis. */
function clampScrollValue(obj: any, axis: "x" | "y", value: number): number {
  const sc = obj.scroll || {};
  const viewport = Math.abs(Number(obj.transform?.[axis === "x" ? "sX" : "sY"] ?? 0));
  const { w, h } = measureScrollContent(obj);
  const content = axis === "x" ? w : h;
  const maxScroll = Math.max(0, content - viewport);
  return Math.max(0, Math.min(maxScroll, value));
}

export function RunPreview({
  previewMode,
  runObjects,
  runScale,
  logicalSize,
  displayMode,
  localization,
  activeLocale,
  runWrapperRef,
  runCanvasRef,
  runStateRef,
  joysticks,
  showDebugConsole,
  debugLogs,
  runtimeErrors,
  variables,
  objects,
  currentFps,
  showCollisionOverlay,
  showWheelDebug = true,
  showWorldLines,
  showCameraLines,
  updateTouchGlobals,
  executeScripts,
  handleStopRun,
  isPaused = false,
  onTogglePause,
  setShowDebugConsole,
  setDebugLogs,
  setShowCollisionOverlay,
  playOnly = false,
}: RunPreviewProps) {
  // DEBUG CONSOLE UI (v1.6.3): simple, padat, profesional, teks ralat besar & mudah dibaca.
  const [debugWide, setDebugWide] = useState(false);
  const [debugCollapsed, setDebugCollapsed] = useState(false);
  const [debugTab, setDebugTab] = useState<"all" | "errors" | "watch">("all");
  const [debugCopied, setDebugCopied] = useState(false);
  // FIX (NO JS BLACK EDGES): Detect Android native so we can skip JS bg-black.
  // On Android, the FullscreenPlugin handles letterbox via window insets —
  // adding JS bg-black would double the black bars ("tebal").
  const isNativeAndroid =
    typeof window !== "undefined" &&
    !!(window as any).Capacitor &&
    (window as any).Capacitor.isNative === true &&
    (window as any).Capacitor.getPlatform?.() === "android";

  // Match the documented Transform.visible contract in Run and published Play:
  // a hidden object also hides all descendants, without stopping their scripts
  // or physics. Recompute from the immutable render snapshot.
  const hiddenObjectIds = React.useMemo(() => collectHiddenObjectIds(runObjects), [runObjects]);

  // DRAG-TO-SCROLL — complete the missing piece: drag inside a scroll container
  // (in Run mode) moves the content offset. Mutates the runtime objects in
  // runStateRef so the game loop picks it up next frame.
  const scrollDragRef = React.useRef<{
    obj: any;
    startWX: number;
    startWY: number;
    startScrollX: number;
    startScrollY: number;
  } | null>(null);

  // PERF: throttle touchmove executeScripts to at most ONCE per RAF.
  // Mobile browsers fire pointermove up to 120Hz — each call to
  // executeScripts("event_screen_touch", "move") does a tree walk + iterates
  // all scripts + (for non-tick events) generates a new scriptKey allowing
  // concurrent script stacking. Coalescing to 1/RAF keeps input latency low
  // while eliminating the 120Hz script-execution storm.
  const touchMoveRafIdRef = React.useRef<number | null>(null);

  // PLAY-ONLY EXIT: When in playOnly mode (GameHub Play iframe), there are no
  // Pause/Stop buttons. The user exits via:
  //   1. ESC key (desktop)
  //   2. Android back button (mobile — triggers popstate)
  //   3. Browser back button (also popstate)
  // Any of these → call handleStopRun, which (in playOnly mode) calls onBack()
  // → posts "applet-exit" to parent → GamePlayerOverlay closes the iframe.
  // We push a history state on mount so popstate fires on Android back.
  const didPushHistoryRef = React.useRef(false);
  React.useEffect(() => {
    if (!playOnly) return;
    // Push a sentinel history entry so Android back button fires popstate
    // instead of navigating away from the page entirely.
    // FIX (ANDROID BACK IN APK): only do this on the WEB. In the Capacitor
    // APK the @capacitor/app backButton listener (src/lib/backButton.ts)
    // handles the hardware back press directly — and a pushed joint-history
    // entry would LINGER after the iframe is destroyed (its React cleanup
    // does not reliably run), leaving canGoBack=true so the next back press
    // popped a dead entry instead of exiting the app.
    if (!isNativeCapacitor()) {
      try {
        window.history.pushState({ appletPlay: true }, "");
        didPushHistoryRef.current = true;
      } catch {}
    }
    const handleExit = () => {
      // Guard: only exit once (avoid double-fire if ESC + popstate both trigger)
      if (runStateRef.current?.isStopped) return;
      try { handleStopRun(); } catch {}
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        handleExit();
      }
    };
    const onPop = () => {
      handleExit();
    };
    // Listen for 'applet-stop' message from parent (GameHub Play overlay).
    // When the parent closes the iframe, it sends this message so we can
    // stop the game loop + audio BEFORE the iframe is unmounted. This
    // prevents background processing from continuing after close.
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type === 'applet-stop') {
        handleExit();
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("popstate", onPop);
    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("message", onMessage);
      // If we pushed a history state and the user exited normally (not via back),
      // pop it to clean up the history stack.
      if (didPushHistoryRef.current && window.history.state?.appletPlay) {
        try { window.history.back(); } catch {}
      }
      didPushHistoryRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playOnly]);
  const scheduleTouchMoveFire = () => {
    if (touchMoveRafIdRef.current !== null) return;
    touchMoveRafIdRef.current = requestAnimationFrame(() => {
      touchMoveRafIdRef.current = null;
      try {
        executeScripts("event_screen_touch", undefined, (n) =>
          n.params.touchType === "move",
        );
      } catch {}
    });
  };

  const fireUIEvent = (
    eventType: "event_ui_change" | "event_ui_submit" | "event_ui_focus" | "event_ui_blur",
    controlObj: any,
    value?: string | boolean,
  ) => {
    const runState: any = (runStateRef as any).current;
    if (runState?.globals) {
      runState.globals._eventTargetName = controlObj.name;
      runState.globals._eventTargetId = controlObj.id;
      runState.globals.event_target_name = controlObj.name;
      runState.globals.event_target_id = controlObj.id;
      runState.globals.ui_event_value = value ?? controlObj.uiControl?.value ?? null;
    }
    try {
      // Pass 1: unnamed handlers (`on ui_change:`) on the control itself (and its script-only children)
      executeScripts(eventType, controlObj.id);
      // Pass 2: named handlers (`on ui_change("control_name"):`) anywhere in the scene
      executeScripts(eventType, undefined, undefined, controlObj.name);
    } catch {}
  };

  const pointerToWorld = (e: ReactPointerEvent) => {
    const rect = runCanvasRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return { x: 0, y: 0 };
    const screenX = ((e.clientX - rect.left) / rect.width) * logicalSize.w - logicalSize.w / 2;
    const screenY = ((e.clientY - rect.top) / rect.height) * logicalSize.h - logicalSize.h / 2;
    const cam = runStateRef.current?.camera || { x: 0, y: 0 };
    return { x: screenX + Number(cam.x || 0), y: screenY + Number(cam.y || 0) };
  };

  const findScrollAt = (wx: number, wy: number): any => {
    const objects = runStateRef.current?.objects || [];
    let best: any = null;
    let bestZ = -Infinity;
    for (const f of flattenWithWorldTransform(objects as any)) {
      const o = (f as any).obj;
      if (hiddenObjectIds.has(o.id)) continue;
      if (o.type !== "scroll" || !o.scroll || o.scroll.dragScroll === false) continue;
      const w = Math.abs(Number(o.transform?.sX || 0));
      const h = Math.abs(Number(o.transform?.sY || 0));
      if (wx >= (f as any).worldX - w / 2 && wx <= (f as any).worldX + w / 2 &&
          wy >= (f as any).worldY - h / 2 && wy <= (f as any).worldY + h / 2) {
        const z = Number(o.transform?.z || 0);
        if (z >= bestZ) { bestZ = z; best = o; }
      }
    }
    return best;
  };

  // ---------------------------------------------------------------
  // VISIBLE REGION — kawasan canvas yang AKTUAL nampak pada device.
  // Cover mode: sebahagian canvas ter-crop. Fit mode: semua canvas nampak.
  // Visible region digunakan untuk apply anchor ke setiap object.
  // ---------------------------------------------------------------
  // Device size dalam logical units = (deviceW_px / scale, deviceH_px / scale).
  // Tapi kita tak ada deviceW/H di sini secara langsung — kita boleh reverse-engineer
  // dari runScale & logicalSize: visibleW = deviceW / scale = (logicalSize.w * scale) / scale = logicalSize.w...
  // Tunggu, itu tak betul. Cover mode: scale = Math.max(deviceW/ls.w, deviceH/ls.h).
  // Jadi deviceW = scale * ls.w (jika X axis dominant) atau kurang (jika Y dominant).
  // Visible logical width = deviceW / scale = ls.w * (scaleX / scale) = ... 
  // Lebih mudah: kita guna computeVisibleRegionSimple dengan "device" = runCanvas bounding rect.
  // Tapi sebab kita tak boleh baca rect di sini tanpa ref, kita guna pendekatan lain:
  // dapatkan visible region dari wrapperRef kalau ada, kalau tak assume full canvas.
  // 
  // Untuk simple & reliable: kita ambil bounding rect dari runWrapperRef pada render.
  // Tapi sebab React re-render expensive, kita kira sekali per render.
  // ---------------------------------------------------------------
  // (Apply-anchor di sini telah DIBUANG — transforms sudah baked, lihat nota import.)
  // PERF: hoist the per-render tree flattening + parallax computation OUT of the
  // JSX IIFEs so it runs ONCE per render instead of three+ times per render
  // (was called twice in computeParallaxFactors + twice in flattenWithWorldTransform).
  // PHYSICS INTERPOLATION untuk ANAK (v1.5.11): root dilukis pada _renderT
  // (teradun), jadi anak mesti mewarisi delta adunan parent + deltanya
  // sendiri. Dahulu anak dilukis pada transform mentah → tayar (anak badan
  // kereta) mendahului kereta sebanyak v·dt bila jatuh/melantun laju.
  const flatAll = applyRenderInterpolation(flattenWithWorldTransform(runObjects));
  const flatChildren = flatAll.filter(
    (item: any) => item.depth > 0 && !hiddenObjectIds.has(item.obj.id),
  );
  const objByIdMap = new Map<string, any>();
  const worldFrameByIdMap = new Map<string, { x: number; y: number; rotation: number }>();
  for (const item of flatAll) {
    objByIdMap.set(item.obj.id, item.obj);
    worldFrameByIdMap.set(item.obj.id, { x: item.worldX, y: item.worldY, rotation: item.worldRot });
  }
  const sharedParallax = computeParallaxFactors(runObjects as any);
  return (
    <div
      className="fixed inset-0 z-[99999] bg-black overflow-hidden touch-none select-none"
    >
      {/* Control Buttons — hidden in playOnly mode (GameHub Play).
          In playOnly, the user exits via ESC or Android back button. */}
      {!playOnly && (
      <div
        className="absolute z-[99999] flex gap-1.5"
        style={{
          top: "calc(env(safe-area-inset-top) + 8px)",
          right: "calc(env(safe-area-inset-right) + 8px)",
        }}
      >
        {previewMode === "debugrun" && (
          <button
            onClick={() => setShowDebugConsole(!showDebugConsole)}
            className="bg-[#282828]/80 hover:bg-[#333] text-white p-1.5 rounded shadow-md flex items-center justify-center border border-white/20 active:scale-95 backdrop-blur-sm"
            title={showDebugConsole ? "Hide Console" : "Show Console"}
          >
            <Terminal size={12} fill="currentColor" />
          </button>
        )}
        {onTogglePause && (
          <button
            onClick={onTogglePause}
            className="bg-[#282828]/80 hover:bg-[#333] text-white p-1.5 rounded shadow-md flex items-center justify-center border border-white/20 active:scale-95 backdrop-blur-sm"
            title={isPaused ? "Resume Game" : "Pause Game"}
          >
            {isPaused ? <Play size={12} fill="currentColor" /> : <Pause size={12} fill="currentColor" />}
          </button>
        )}
        <button
          onClick={handleStopRun}
          className="bg-red-500/80 hover:bg-red-600 text-white p-1.5 rounded shadow-md flex items-center justify-center border border-white/20 active:scale-95 backdrop-blur-sm"
          title="Stop Run"
        >
          <Square size={12} fill="currentColor" />
        </button>
      </div>
      )}

      {isPaused && (
        <div className="absolute inset-0 z-[99990] flex items-center justify-center bg-black/25 pointer-events-none">
          <div className="rounded border border-white/25 bg-black/70 px-4 py-2 text-xs font-bold tracking-[0.2em] text-white">PAUSED</div>
        </div>
      )}
      <div
        ref={runWrapperRef}
        // FIX (NO JS BLACK EDGES): On Android native, the bg-black is handled
        // by Android's permission-based window inset (set via FullscreenPlugin).
        // JS adding bg-black here would DOUBLE the black bars (Android inset +
        // JS bg = "tebal"). So on native Android, we use transparent bg and let
        // Android's inset fill the letterbox area with the theme color.
        //
        // On web preview (no Capacitor), we keep bg-black as the CSS fallback
        // for the letterbox effect — there's no Android inset to conflict with.
        className="absolute inset-0 flex items-center justify-center overflow-hidden touch-none select-none"
        style={{
          backgroundColor: isNativeAndroid ? "transparent" : "#000",
          // (v2.0.4) LONG-PRESS GUARD — tahan (hold) objek dalam Run tidak
          // lagi menaikkan UI native Chrome/Android: selection highlight,
          // callout "simpan imej/kongsi", dan tap-highlight biru.
          // `touch-none` (touch-action: none) + `select-none` sudah pada
          // className; inline props ini menambung selebihnya merentas
          // browser/WebView (iOS callout + tap highlight tiada utility).
          userSelect: "none",
          WebkitUserSelect: "none",
          WebkitTouchCallout: "none",
          WebkitTapHighlightColor: "transparent",
          ...(isPaused ? { pointerEvents: "none" } : {}),
        }}
        onPointerDown={(e) => {
          updateTouchGlobals(e, "touchdown");
          executeScripts("event_screen_touch", undefined, (n) =>
            n.params.touchType === "down" ||
            n.params.touchType === "tap" ||
            n.params.touchType === "none" ||
            !n.params.touchType,
          );
          // Drag-to-scroll: start if the touch lands on a scroll container.
          const p = pointerToWorld(e);
          const scrollObj = findScrollAt(p.x, p.y);
          if (scrollObj) {
            scrollDragRef.current = {
              obj: scrollObj,
              startWX: p.x,
              startWY: p.y,
              startScrollX: Number(scrollObj.scroll.x || 0),
              startScrollY: Number(scrollObj.scroll.y || 0),
            };
          }
        }}
        onPointerMove={(e) => {
          updateTouchGlobals(e, "touchmove");
          if (scrollDragRef.current) {
            const p = pointerToWorld(e);
            const drag = scrollDragRef.current;
            const dir = drag.obj.scroll?.direction ?? "both";
            if (dir !== "vertical") {
              drag.obj.scroll.x = clampScrollValue(drag.obj, "x", drag.startScrollX - (p.x - drag.startWX));
            }
            if (dir !== "horizontal") {
              drag.obj.scroll.y = clampScrollValue(drag.obj, "y", drag.startScrollY - (p.y - drag.startWY));
            }
            return; // scroll drag consumes the move (no screen_touch move)
          }
          // PERF: throttle — coalesce multiple pointermove events per RAF into
          // a single executeScripts call. Update globals immediately (cheap) so
          // the next tick sees the latest finger position; fire scripts at most
          // once per frame.
          scheduleTouchMoveFire();
        }}
        onPointerUp={(e) => {
          updateTouchGlobals(e, "touchup");
          scrollDragRef.current = null;
          executeScripts("event_screen_touch", undefined, (n) =>
            n.params.touchType === "up",
          );
        }}
        onPointerCancel={(e) => {
          scrollDragRef.current = null;
          // MULTI-TOUCH: pointercancel means a finger was interrupted by the OS
          // (e.g. browser gesture, notification, multitasking). We MUST treat
          // it as a touchup so the corresponding entry in g._touches is removed
          // and any joystick tracking that finger releases automatically.
          updateTouchGlobals(e, "touchup");
          executeScripts("event_screen_touch", undefined, (n) =>
            n.params.touchType === "up",
          );
        }}
        onContextMenu={(e) => {
          // (v2.0.4) LONG-PRESS: menu Chrome (klik kanan & tekan-lama pada
          // imej → "Buka imej dalam tab baharu / Muat turun") ditutup di
          // peringkat wrapper — meliputi kawasan kosong dan semua objek
          // yang tiada handler sendiri (child objects, joystick, dll).
          e.preventDefault();
          e.stopPropagation();
          return false;
        }}
        onDragStart={(e) => e.preventDefault()}
      >
        {/* Game canvas — saiz TETAP = logicalSize (1280×720 atau 720×1280).
            SAMA macam editor. Uniform scale Math.max (Cover/Crop) supaya:
            - Objek KEKAL SQUARE (cube tetap cube, tak leper)
            - Skrin PENUH (tiada black bars / letterbox)
            - Bahagian canvas yang "lebih" ter-crop oleh wrapper overflow-hidden
            translate(-50%, -50%) centerkan canvas pada wrapper.
            Editor "GAME VIEW" box = rujukan tunggal, position sama dengan Run.

            FIX (FIT-RIGHT): In Fit mode, instead of centering the canvas, we
            align it to the RIGHT edge of the wrapper. Many phones have a
            front-facing camera (notch / punch-hole) on the top-left or left
            edge, which would otherwise overlap gameplay content. Pushing the
            canvas right keeps the game area away from the camera housing.
            The empty space appears on the LEFT instead of split evenly.

            MATH (verified):
              - top: 50% places top edge of UNSCALED element at wrapper_h/2
              - right: 0 places right edge at wrapper_w
              - transformOrigin: "100% 50%" = right-CENTER of unscaled element
                = (wrapper_w, wrapper_h/2 + logical_h/2) in wrapper coords
              - transform: translateY(-50%) scale(s)
                1. scale(s) anchored at right-center:
                   - right edge stays at wrapper_w ✓
                   - vertical center stays at (wrapper_h/2 + logical_h/2)
                   - element extends LEFTWARD and symmetric vertically
                2. translateY(-50%) shifts up by logical_h/2 (50% of UNSCALED height):
                   - vertical center moves to wrapper_h/2 ✓
              - Final: canvas right-aligned AND vertically centered, no clipping

            PREVIOUS BUG: transformOrigin was "top right" instead of "100% 50%".
            With "top right", the origin was at (wrapper_w, wrapper_h/2) —
            the top-right corner, NOT right-center. After translateY(-50%),
            the top edge went to wrapper_h/2 - logical_h/2, which is NEGATIVE
            when logical_h > wrapper_h. The canvas got clipped at the top
            (looked "not fullscreen"). */}
        {(() => {
          const isFit = displayMode === "fit";
          return (
        <div
          ref={runCanvasRef}
          className={cn(
            "absolute top-1/2 bg-[#383838] shadow-2xl overflow-hidden",
            !isFit && "left-1/2",
          )}
          style={{
            width: logicalSize.w,
            height: logicalSize.h,
            ...(isFit
              ? {
                  // Fit mode: pin to right edge, scale from right-center.
                  // Vertical centering via translateY(-50%) AFTER scale.
                  left: "auto" as const,
                  right: 0,
                  transform: `translateY(-50%) scale(${runScale.x}, ${runScale.y})`,
                  transformOrigin: "100% 50%" as const,
                }
              : {
                  // Cover mode: classic centering — translate -50%/-50% from center.
                  transform: `translate(-50%, -50%) scale(${runScale.x}, ${runScale.y})`,
                  transformOrigin: "center center" as const,
                }),
          }}
        >
          {/* FIX (DEBUG): World Origin Axes — red vertical X-axis + green
              horizontal Y-axis at world (0,0). Tracks camera position.

              CRITICAL: This block ONLY renders when `previewMode === "debugrun"`.
              A regular Run (`previewMode === "run"`) NEVER shows any debug
              visualisation, regardless of the showWorldLines / showCameraLines
              settings — those settings only control what's visible in Debug Run.

              FIX (WORLD LINES BUG): OFF now means truly OFF. Previously the
              doc described a "low opacity (0.3) fallback", but the real bug
              was the editor's hardcoded origin lines (fixed in GameEngineApp).
              Here in Debug Run, showWorldLines=false renders NOTHING.
              */}
          {previewMode === "debugrun" && showWorldLines && (() => {
            const cam0 = runStateRef.current.camera || { x: 0, y: 0 };
            const shakeX = Number(cam0._shakeOffsetX || 0);
            const shakeY = Number(cam0._shakeOffsetY || 0);
            const originX = logicalSize.w / 2 - Number(cam0.x || 0) - shakeX;
            const originY = logicalSize.h / 2 - Number(cam0.y || 0) - shakeY;
            return (
            <>
              <div
                className="absolute pointer-events-none z-[2147483000]"
                style={{
                  left: originX,
                  top: 0,
                  width: 1,
                  height: logicalSize.h,
                  background: "rgba(255, 80, 80, 0.7)",
                }}
              />
              <div
                className="absolute pointer-events-none z-[2147483000]"
                style={{
                  left: 0,
                  top: originY,
                  width: logicalSize.w,
                  height: 1,
                  background: "rgba(80, 255, 80, 0.7)",
                }}
              />
              <div
                className="absolute pointer-events-none text-[8px] font-mono z-[2147483000]"
                style={{
                  left: originX + 4,
                  top: originY - 10,
                  color: "rgba(255, 255, 255, 0.7)",
                }}
              >
                (0,0)
              </div>
            </>
            );
          })()}
          {/* Camera Frame — yellow rectangle showing the camera's visible
              viewport bounds (the entire logical canvas). Helps debug
              camera follow + anchor positioning. Controlled independently by
              showCameraLines, so it stays visible even when World Origin Axes
              is unticked. Only renders in Debug Run. */}
          {previewMode === "debugrun" && showCameraLines && (
            <div
              className="absolute pointer-events-none border-2 border-yellow-400 z-[2147483000]"
              style={{
                left: 0,
                top: 0,
                width: logicalSize.w,
                height: logicalSize.h,
              }}
            >
              <div
                className="absolute text-[9px] text-yellow-400 font-mono bg-black/60 px-1 rounded"
                style={{ top: -16, left: 0 }}
              >
                CAMERA FRAME · {logicalSize.w}×{logicalSize.h}
              </div>
              {/* Center crosshair marker on the camera frame */}
              <div
                className="absolute w-3 h-3 border border-yellow-400 rounded-full"
                style={{
                  left: logicalSize.w / 2 - 6,
                  top: logicalSize.h / 2 - 6,
                }}
              />
            </div>
          )}
          {(() => {
            // PARALLAX: inherited camera factors per object (render-only).
            // PERF: uses the hoisted `sharedParallax` (computed once at the top
            // of the render) instead of rebuilding the parallax map here.
            const parallaxFactors = sharedParallax;
            return runObjects.map((obj, idx) => {
            if (hiddenObjectIds.has(obj.id)) return null;
            const parallaxF = parallaxFactors.get(obj.id) || { x: 1, y: 1 };
            const spriteComp = obj.components?.find(
              (c) => c.type === "sprite",
            ) as SpriteComponent;
            const textComp = obj.components?.find(
              (c) => c.type === "text",
            ) as TextComponent;
            const uiControl = obj.uiControl;
            // Anchor stretch resolves the object rectangle to the actual
            // visible viewport. It must also override image contain mode;
            // otherwise the element is full-screen but the bitmap leaves gaps.
            const forceSpriteFill = obj.transform.anchor === "stretch";
            // Preserve the source image alpha in contain and fill/stretch modes.
            const bgColor = getSpriteBackgroundColor(spriteComp);
            const cam = runStateRef.current.camera;
            // Anchor is a screen/layout constraint. It must not move with the
            // world camera even when UI Layer was not separately toggled.
            const isScreenSpace = !!obj.transform.ui || (
              !!obj.transform.anchor && obj.transform.anchor !== "free"
            );
            // Transform runtime SUDAH dibake dengan anchor offset (Run start +
            // tick sync) — guna raw transform sahaja di sini.
            // PHYSICS INTERPOLATION: physics-owned bodies carry _renderT (the
            // blended prev→curr display transform stamped by the Box2D world
            // every frame). Rendering it makes motion advance EVERY frame on
            // 90/120/144 Hz displays instead of jumping every other frame
            // (the "1-2 px getaran" while moving). Non-physics objects have
            // no stamp and fall back to the authoritative transform.
            const rt = (obj as any)._renderT || obj.transform;
            const rawT = obj.transform; // sizes/z/etc stay authoritative
            const safeX =
              typeof rt.x === "number" &&
              !isNaN(rt.x) &&
              isFinite(rt.x)
                ? rt.x
                : 0;
            const safeY =
              typeof rt.y === "number" &&
              !isNaN(rt.y) &&
              isFinite(rt.y)
                ? rt.y
                : 0;
            const safeSX = Math.abs(
              typeof rawT.sX === "number" &&
                !isNaN(rawT.sX) &&
                isFinite(rawT.sX)
                ? rawT.sX
                : 0,
            );
            const safeSY = Math.abs(
              typeof rawT.sY === "number" &&
                !isNaN(rawT.sY) &&
                isFinite(rawT.sY)
                ? rawT.sY
                : 0,
            );
            const safeRot =
              typeof rt.rot === "number" &&
              !isNaN(rt.rot) &&
              isFinite(rt.rot)
                ? rt.rot
                : 0;
            return (
              <div
                key={obj.id}
                className="absolute flex items-center justify-center select-none touch-none"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  updateTouchGlobals(e, "touchdown");
                  // Set event_target globals supaya script boleh rujuk object yang di-touch
                  const runState: any = (runStateRef as any).current;
                  if (runState?.globals) {
                    runState.globals._eventTargetName = obj.name;
                    runState.globals._eventTargetId = obj.id;
                  }
                  executeScripts(
                    "event_screen_touch",
                    undefined,
                    (n) =>
                      n.params.touchType === "down" ||
                      n.params.touchType === "tap" ||
                      n.params.touchType === "none" ||
                      !n.params.touchType,
                  );
                  executeScripts(
                    "event_obj_touch",
                    obj.id,
                    (n) =>
                      n.params.touchType === "down" ||
                      n.params.touchType === "tap" ||
                      n.params.touchType === "none" ||
                      !n.params.touchType,
                    obj.name,  // pass targetName untuk name-based matching
                  );
                }}
                onPointerMove={(e) => {
                  e.stopPropagation();
                  updateTouchGlobals(e, "touchmove");
                  executeScripts("event_screen_touch", undefined, (n) =>
                    n.params.touchType === "move",
                  );
                  executeScripts(
                    "event_obj_touch",
                    obj.id,
                    (n) => n.params.touchType === "move",
                    obj.name,
                  );
                }}
                onPointerUp={(e) => {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                  updateTouchGlobals(e, "touchup");
                  executeScripts("event_screen_touch", undefined, (n) =>
                    n.params.touchType === "up",
                  );
                  executeScripts(
                    "event_obj_touch",
                    obj.id,
                    (n) => n.params.touchType === "up",
                    obj.name,
                  );
                }}
                onPointerOut={(e) => {}}
                onPointerCancel={(e) => {
                  updateTouchGlobals(e, "touchup");
                  executeScripts("event_screen_touch", undefined, (n) =>
                    n.params.touchType === "up",
                  );
                  executeScripts(
                    "event_obj_touch",
                    obj.id,
                    (n) => n.params.touchType === "up",
                    obj.name,
                  );
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  return false;
                }}
                style={{
                  // PERF: will-change hints the browser to use GPU compositing
                  // for transform changes — avoids layout reflow when objects move.
                  // Critical for smooth 60 FPS when many objects are on-screen.
                  willChange: "transform",
                  // logicalSize SAMA dengan editor → objek position muncul SAMA dalam run.
                  // UI flag: kalau obj.transform.ui === true, object TAK ikut camera offset.
                  // Ia "melekat" pada screen — bagus untuk HP bar, score, minimap, dll.
                  // Camera shake offset juga di-skip untuk UI objects.
                  left: isScreenSpace
                    ? logicalSize.w / 2 + safeX
                    : logicalSize.w / 2 + safeX - cam.x * parallaxF.x - (cam._shakeOffsetX || 0),
                  top: isScreenSpace
                    ? logicalSize.h / 2 + safeY
                    : logicalSize.h / 2 + safeY - cam.y * parallaxF.y - (cam._shakeOffsetY || 0),
                  width: safeSX,
                  height: safeSY,
                  marginLeft: -safeSX / 2,
                  marginTop: -safeSY / 2,
                  transform: `scale(${obj.transform.sX < 0 ? -1 : 1}, ${obj.transform.sY < 0 ? -1 : 1}) rotate(${safeRot}deg)`,
                  transformOrigin: "50% 50%",
                  backgroundColor: (() => {
                    // FIX (PARITY): root object dengan opacity <= 0 mesti bg
                    // TRANSPARENT — sama macam design view (GameEngineApp root
                    // + child loops) dan export runtime (entry.ts finalBgColor).
                    // Dulu root loop tak check opacity → kotak warna KELIHATAN
                    // dalam Run walaupun opacity 0, tapi HILANG dalam export.
                    const op = (typeof obj.transform.opacity === 'number' && !isNaN(obj.transform.opacity) && isFinite(obj.transform.opacity)) ? obj.transform.opacity : 1;
                    if (op <= 0) return "transparent";
                    return bgColor;
                  })(),
                  // Z-order — UI objects default ke high z (500) kalau tak set.
                  zIndex: isScreenSpace ? (obj.transform.z ?? 500) : (obj.transform.z || 0),
                  // (v2.0.4) LONG-PRESS GUARD — selepas wrapper handler, ini
                  // guard sesama objek (kalau wrapper berubah). Buang callout
                  // simpan-imej + tap-highlight pada setiap objek.
                  userSelect: "none",
                  WebkitUserSelect: "none",
                  WebkitTouchCallout: "none",
                  WebkitTapHighlightColor: "transparent",
                }}
              >
                {/* Invisible Touch Bounds based on Collision if available */}
                {(() => {
                  const coll = obj.components?.find(
                    (c) => c.type === "collision",
                  ) as CollisionComponent;
                  if (coll) {
                    return (
                      <div
                        className="absolute pointer-events-auto"
                        style={{
                          left: "50%",
                          top: "50%",
                          width: coll.width,
                          height: coll.height,
                          marginLeft: -coll.width / 2 + coll.offsetX,
                          marginTop: -coll.height / 2 + coll.offsetY,
                        }}
                      />
                    );
                  }
                  return <div className="absolute inset-0 pointer-events-auto" />;
                })()}
                {/* Collision Debug Overlay (v1.5.12) — melukis collider SEBENAR
                    Box2D (lihat <CollisionDebugOutline>). Visible only in debugrun
                    mode AND when showCollisionOverlay is on. */}
                {previewMode === "debugrun" && showCollisionOverlay && (() => {
                  const coll = obj.components?.find((c) => c.type === "collision") as CollisionComponent;
                  if (!coll) return null;
                  const contacts: any[] = (runStateRef.current as any).physicsContacts || [];
                  return (
                    <CollisionDebugOutline
                      coll={coll}
                      rotation={safeRot}
                      flipX={obj.transform.sX < 0}
                      flipY={obj.transform.sY < 0}
                      colliding={contacts.some((c: any) => c.aId === obj.id || c.bId === obj.id)}
                    />
                  );
                })()}
                {/* TILEMAP (v1.6.1) — viewport culling + pelukis sama dengan editor & export. */}
                {(obj as any).type === "tilemap" && (() => {
                  const cx = isScreenSpace ? 0 : cam.x * parallaxF.x;
                  const cy = isScreenSpace ? 0 : cam.y * parallaxF.y;
                  const vp = worldRectToTilemapViewport(
                    cx - logicalSize.w / 2, cy - logicalSize.h / 2,
                    cx + logicalSize.w / 2, cy + logicalSize.h / 2,
                    safeX, safeY, safeRot,
                  );
                  return (
                    <TilemapView
                      data={(obj as any).tilemap}
                      opacity={(typeof obj.transform.opacity === 'number' && isFinite(obj.transform.opacity)) ? obj.transform.opacity : 1}
                      viewport={vp}
                    />
                  );
                })()}
                {(obj as any).type === "tilemap" && previewMode === "debugrun" && showCollisionOverlay && (
                  <TilemapCollisionOutline data={(obj as any).tilemap} />
                )}
                {uiControl && (
                  <UIControlView
                    config={uiControl}
                    onChange={(value) => {
                      uiControl.value = value;
                      fireUIEvent("event_ui_change", obj, value);
                    }}
                    onSubmit={(value) => {
                      uiControl.value = value;
                      fireUIEvent("event_ui_submit", obj, value);
                    }}
                    onFocus={() => fireUIEvent("event_ui_focus", obj, uiControl.value)}
                    onBlur={() => fireUIEvent("event_ui_blur", obj, uiControl.value)}
                  />
                )}
                {spriteComp && spriteComp.assetUrl && (
                  spriteComp.tile ? (
                    <TiledSprite
                      assetUrl={spriteComp.assetUrl}
                      tileScale={spriteComp.tileScale}
                      tileOffsetX={spriteComp.tileOffsetX}
                      tileOffsetY={spriteComp.tileOffsetY}
                      tint={spriteComp.tint}
                      color={spriteComp.color}
                      opacity={(typeof obj.transform.opacity === 'number' && !isNaN(obj.transform.opacity) && isFinite(obj.transform.opacity)) ? obj.transform.opacity : 1}
                    />
                  ) : (
                    <SpriteVisual
                      assetUrl={spriteComp.assetUrl}
                      color={spriteComp.color}
                      tint={spriteComp.tint}
                      objectFit={resolveSpriteObjectFit(spriteComp.stretch, forceSpriteFill)}
                      frameRect={spriteComp.frameRect}
                      opacity={(typeof obj.transform.opacity === 'number' && !isNaN(obj.transform.opacity) && isFinite(obj.transform.opacity)) ? obj.transform.opacity : 1}
                      alt={obj.name}
                    />
                  )
                )}

                {textComp && (
                  <RichTextView
                    textComp={textComp}
                    displayText={translateGameText(localization, textComp.translationKey || "", activeLocale, textComp.text)}
                    flipX={obj.transform.sX < 0}
                    flipY={obj.transform.sY < 0}
                  />
                )}
              </div>
            );
          });
          })()}

          {/* RENDER CHILDREN — recursive (unlimited depth).
              Guna flattenWithWorldTransform untuk dapatkan semua child berapa level sahaja
              dengan world position yang betul (parent.x + child.x + grandchild.x...).
              Kini guna getPosition callback supaya anchor offset parent dikira betul,
              menyelesaikan Y position mismatch antara editor dan Run. */}
          {(() => {
            // Guna RAW world position sahaja — parent transforms sudah dibake
            // dengan anchor offset (Run start + tick sync), jadi children
            // dihitung daripada parent DISPLAY position secara automatik.
            // PERF: reuse the hoisted flatAll / objByIdMap / sharedParallax
            // computed once at the top of RunPreview's render. Previously
            // each render ran flattenWithWorldTransform 3x and built a fresh
            // Map + parallax walk per IIFE.
            const flat = flatChildren;
            const objById = objByIdMap;
            const childParallax = sharedParallax;
            return flat.map(({ obj: child, worldX: wx, worldY: wy, worldRot: wr, depth, isUI: inheritedUI }: any) => {
              if (hiddenObjectIds.has(child.id)) return null;
              const childParallaxF = childParallax.get(child.id) || { x: 1, y: 1 };
              const childSprite = child.components?.find((c: any) => c.type === "sprite");
              const childText = child.components?.find((c: any) => c.type === "text");
              const childUIControl = child.uiControl;
              const forceChildFill = child.transform.anchor === "stretch";
              const childBg = getSpriteBackgroundColor(childSprite);
              // Apply the nearest Clip/Scroll ancestor in the child's local
              // frame. The shared helper also accounts for clip/child rotation.
              const childClipPath = (() => {
                let clipAncestor: any = null;
                let clipFrame: { x: number; y: number; rotation: number } | null = null;
                let cursor: any = child;
                const visited = new Set<string>();
                while (cursor && !visited.has(cursor.id)) {
                  visited.add(cursor.id);
                  if (cursor.id !== child.id && (cursor.type === "clip" || cursor.clipShape !== undefined || cursor.type === "scroll")) {
                    clipAncestor = cursor;
                    clipFrame = worldFrameByIdMap.get(cursor.id) || null;
                    break;
                  }
                  cursor = cursor.parentId ? objById.get(cursor.parentId) : undefined;
                }
                if (!clipAncestor || !clipFrame) return undefined;
                const clipWidth = Math.abs(Number(clipAncestor.transform?.sX || 50)) || 50;
                const clipHeight = Math.abs(Number(clipAncestor.transform?.sY || 50)) || 50;
                return buildClipPathForChild(
                  {
                    shape: clipAncestor.clipShape || "rect",
                    points: clipAncestor.clipPoints,
                    inset: clipAncestor.clipInset,
                    width: clipWidth,
                    height: clipHeight,
                  },
                  { ...clipFrame, width: clipWidth, height: clipHeight },
                  {
                    x: wx,
                    y: wy,
                    rotation: wr,
                    width: Math.abs(Number(child.transform.sX || 50)) || 50,
                    height: Math.abs(Number(child.transform.sY || 50)) || 50,
                  },
                );
              })();
              const cam = runStateRef.current.camera;
              const isUI = !!inheritedUI || !!child.transform.ui || (
                !!child.transform.anchor && child.transform.anchor !== "free"
              );
              // NaN safety: pastikan wx/wy adalah valid sebelum kira left/top
              const safeWx = (typeof wx === 'number' && !isNaN(wx) && isFinite(wx)) ? wx : 0;
              const safeWy = (typeof wy === 'number' && !isNaN(wy) && isFinite(wy)) ? wy : 0;
              const left = isUI
                ? logicalSize.w / 2 + safeWx
                : logicalSize.w / 2 + safeWx - cam.x * childParallaxF.x - (cam._shakeOffsetX || 0);
              const top = isUI
                ? logicalSize.h / 2 + safeWy
                : logicalSize.h / 2 + safeWy - cam.y * childParallaxF.y - (cam._shakeOffsetY || 0);
              const sSX = Math.abs((typeof child.transform.sX === 'number' && !isNaN(child.transform.sX) && isFinite(child.transform.sX)) ? child.transform.sX : 50);
              const sSY = Math.abs((typeof child.transform.sY === 'number' && !isNaN(child.transform.sY) && isFinite(child.transform.sY)) ? child.transform.sY : 50);
              return (
                <div
                  key={`child-${child.id}-${depth}`}
                  className="absolute flex items-center justify-center select-none touch-none"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    e.currentTarget.setPointerCapture(e.pointerId);
                    updateTouchGlobals(e, "touchdown");
                    const runState: any = (runStateRef as any).current;
                    if (runState?.globals) {
                      runState.globals._eventTargetName = child.name;
                      runState.globals._eventTargetId = child.id;
                    }
                    executeScripts("event_screen_touch", undefined, (n) =>
                      n.params.touchType === "down" ||
                      n.params.touchType === "tap" ||
                      n.params.touchType === "none" ||
                      !n.params.touchType,
                    );
                    executeScripts("event_obj_touch", child.id, (n) =>
                      n.params.touchType === "down" ||
                      n.params.touchType === "tap" ||
                      n.params.touchType === "none" ||
                      !n.params.touchType,
                      child.name,
                    );
                  }}
                  onPointerMove={(e) => {
                    e.stopPropagation();
                    updateTouchGlobals(e, "touchmove");
                    // PERF: throttle screen_touch move to 1/RAF. event_obj_touch
                    // move tetap di-fire sebab ia specific kepada child id (tak
                    // stack dengan sibling objects). Tapi screen_touch move pada
                    // wrapper juga fire bila pointer dekat atas child (sebab
                    // child stopPropagation tapi wrapper event tetap trigger
                    // melalui capture phase on sesetengah browser). Coalesce
                    // screen_touch move saja, child-specific event_obj_touch
                    // kekal responsive.
                    scheduleTouchMoveFire();
                    executeScripts("event_obj_touch", child.id, (n) =>
                      n.params.touchType === "move",
                      child.name,
                    );
                  }}
                  onPointerUp={(e) => {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                    updateTouchGlobals(e, "touchup");
                    executeScripts("event_screen_touch", undefined, (n) =>
                      n.params.touchType === "up",
                    );
                    executeScripts("event_obj_touch", child.id, (n) =>
                      n.params.touchType === "up",
                      child.name,
                    );
                  }}
                  onPointerCancel={(e) => {
                    updateTouchGlobals(e, "touchup");
                    executeScripts("event_screen_touch", undefined, (n) =>
                      n.params.touchType === "up",
                    );
                    executeScripts("event_obj_touch", child.id, (n) =>
                      n.params.touchType === "up",
                      child.name,
                    );
                  }}
                  onContextMenu={(e) => {
                    // (v2.0.4) LONG-PRESS: root objects sudah ada handler ini,
                    // tapi CHILD loop terlepas sebelum ni — sebab itu hold pada
                    // button/image anak (contoh: tayar anak badan kereta)
                    // menaikkan UI Chrome (simpan imej/pilih teks). Kini sama
                    // macam root: menu ditutup + callout/highlight disingkir.
                    e.preventDefault();
                    e.stopPropagation();
                    return false;
                  }}
                  style={{
                    left: (typeof left === 'number' && !isNaN(left) && isFinite(left)) ? left : 0,
                    top: (typeof top === 'number' && !isNaN(top) && isFinite(top)) ? top : 0,
                    width: sSX,
                    height: sSY,
                    marginLeft: -sSX / 2,
                    marginTop: -sSY / 2,
                    // (v2.0.4) LONG-PRESS GUARD — sama macam root loop (lihat atas).
                    userSelect: "none",
                    WebkitUserSelect: "none",
                    WebkitTouchCallout: "none",
                    WebkitTapHighlightColor: "transparent",
                    transform: `scale(${child.transform.sX < 0 ? -1 : 1}, ${child.transform.sY < 0 ? -1 : 1}) rotate(${(typeof wr === 'number' && !isNaN(wr) && isFinite(wr)) ? wr : 0}deg)`,
                    transformOrigin: "50% 50%",
                    // UPGRADE: Buang opacity dari wrapper (sama macam editor).
                    // Background apply opacity — bila object opacity 0, bg transparent.
                    backgroundColor: (() => {
                      const op = (typeof child.transform.opacity === 'number' && !isNaN(child.transform.opacity) && isFinite(child.transform.opacity)) ? child.transform.opacity : 1;
                      if (op <= 0) return "transparent";
                      return childBg;
                    })(),
                    // CLIP PATH — apply bila child ada Clip component.
                    clipPath: childClipPath,
                    zIndex: isUI
                      ? (child.transform.z ?? 500 + depth)
                      : (child.transform.z || depth),
                  }}
                >
                  {/* Child Collision Debug Overlay (v1.5.12) — collider SEBENAR,
                      sama komponen dengan root. */}
                  {previewMode === "debugrun" && showCollisionOverlay && (() => {
                    const coll = child.components?.find((c: any) => c.type === "collision") as CollisionComponent;
                    if (!coll) return null;
                    const contacts: any[] = (runStateRef.current as any).physicsContacts || [];
                    return (
                      <CollisionDebugOutline
                        coll={coll}
                        rotation={(typeof wr === 'number' && !isNaN(wr) && isFinite(wr)) ? wr : 0}
                        flipX={child.transform.sX < 0}
                        flipY={child.transform.sY < 0}
                        colliding={contacts.some((c: any) => c.aId === child.id || c.bId === child.id)}
                      />
                    );
                  })()}
                  {(child as any).type === "tilemap" && (() => {
                    const cx = isUI ? 0 : cam.x * childParallaxF.x;
                    const cy = isUI ? 0 : cam.y * childParallaxF.y;
                    const vp = worldRectToTilemapViewport(
                      cx - logicalSize.w / 2, cy - logicalSize.h / 2,
                      cx + logicalSize.w / 2, cy + logicalSize.h / 2,
                      safeWx, safeWy, (typeof wr === 'number' && !isNaN(wr) && isFinite(wr)) ? wr : 0,
                    );
                    return (
                      <TilemapView
                        data={(child as any).tilemap}
                        opacity={(typeof child.transform.opacity === 'number' && isFinite(child.transform.opacity)) ? child.transform.opacity : 1}
                        viewport={vp}
                      />
                    );
                  })()}
                  {(child as any).type === "tilemap" && previewMode === "debugrun" && showCollisionOverlay && (
                    <TilemapCollisionOutline data={(child as any).tilemap} />
                  )}
                  {childUIControl && (
                    <UIControlView
                      config={childUIControl}
                      onChange={(value) => {
                        childUIControl.value = value;
                        fireUIEvent("event_ui_change", child, value);
                      }}
                      onSubmit={(value) => {
                        childUIControl.value = value;
                        fireUIEvent("event_ui_submit", child, value);
                      }}
                      onFocus={() => fireUIEvent("event_ui_focus", child, childUIControl.value)}
                      onBlur={() => fireUIEvent("event_ui_blur", child, childUIControl.value)}
                    />
                  )}
                  {childSprite && childSprite.assetUrl ? (
                    childSprite.tile ? (
                      <TiledSprite
                        assetUrl={childSprite.assetUrl}
                        tileScale={childSprite.tileScale}
                        tileOffsetX={childSprite.tileOffsetX}
                        tileOffsetY={childSprite.tileOffsetY}
                        tint={childSprite.tint}
                        color={childSprite.color}
                        opacity={(typeof child.transform.opacity === 'number' && !isNaN(child.transform.opacity) && isFinite(child.transform.opacity)) ? child.transform.opacity : 1}
                      />
                    ) : (
                      <SpriteVisual
                        assetUrl={childSprite.assetUrl}
                        color={childSprite.color}
                        tint={childSprite.tint}
                        // FIX (PARITY): buang double prefix (template literal)
                        // pada child objectFit — class "object-object-contain"
                        // invalid → img stretch (fill) dalam Run, tapi CONTAIN
                        // dalam export. Sekarang sama macam root loop + export.
                        objectFit={resolveSpriteObjectFit(childSprite.stretch, forceChildFill)}
                        frameRect={childSprite.frameRect}
                        opacity={(typeof child.transform.opacity === 'number' && !isNaN(child.transform.opacity) && isFinite(child.transform.opacity)) ? child.transform.opacity : 1}
                        alt={child.name}
                      />
                    )
                  ) : childText ? (
                    <RichTextView
                      textComp={childText}
                      displayText={translateGameText(localization, childText.translationKey || "", activeLocale, childText.text)}
                    />
                  ) : null}
                </div>
              );
            });
          })()}

          {/* WHEEL LIMITS DEBUG OVERLAY (v1.5.11) — Debug Run + suis
              "Wheel Limits & Links" (Settings → Debug Visualisation, v1.5.13;
              dahulu menumpang suis collision): lukis julat Move X/Y setiap tayar pada bingkai badan
              kereta (hijau = zon, biru = min, jingga = max) dan titik kedudukan
              tayar SEMASA (merah bila kena had). Data terus daripada dunia
              fizik (getWheelDebugInfo) — dev boleh SAHKAN tayar tak pernah
              keluar had semasa melantun / jatuh. */}
          {previewMode === "debugrun" && showWheelDebug && (() => {
            const infos = getWheelDebugInfo();
            if (infos.length === 0) return null;
            const cam = runStateRef.current.camera;
            return infos.map((info) => {
              const chassisFrame = worldFrameByIdMap.get(info.chassisId);
              const chassisObj = objByIdMap.get(info.chassisId);
              if (!chassisFrame || !chassisObj || hiddenObjectIds.has(info.wheelId)) return null;
              const chassisColl = chassisObj.components?.find((c: any) => c.type === "collision");
              // physicsWorld places the body origin at transform + collider offset
              // in the parent frame. Rotate the offset by parentRot so this
              // debug pivot matches Box2D for wheels under rotated parents.
              const chassisParentRot = chassisFrame.rotation - Number(chassisObj.transform?.rot || 0);
              const chassisOffset = rotateOffsetDeg(
                Number(chassisColl?.offsetX || 0),
                Number(chassisColl?.offsetY || 0),
                chassisParentRot,
              );
              const bx = chassisFrame.x + chassisOffset.x;
              const by = chassisFrame.y + chassisOffset.y;
              const rad = (chassisFrame.rotation * Math.PI) / 180;
              const cosR = Math.cos(rad), sinR = Math.sin(rad);
              const ax = bx + cosR * info.restX - sinR * info.restY;
              const ay = by + sinR * info.restX + cosR * info.restY;
              const chassisPf = sharedParallax.get(info.chassisId) || { x: 1, y: 1 };
              const wheelPf = sharedParallax.get(info.wheelId) || { x: 1, y: 1 };
              // Di mana objek tayar DILUKIS (pusat collidernya) — faktor
              // parallax roda boleh berbeza daripada chassis, jadi titik
              // rujukan dan titik visual mesti guna frame kamera masing-masing.
              const wheelFrame = worldFrameByIdMap.get(info.wheelId);
              const wheelObj = objByIdMap.get(info.wheelId);
              const wheelColl = wheelObj?.components?.find((c: any) => c.type === "collision");
              const wheelParentRot = wheelFrame && wheelObj
                ? wheelFrame.rotation - Number(wheelObj.transform?.rot || 0)
                : 0;
              const wheelOffset = rotateOffsetDeg(
                Number(wheelColl?.offsetX || 0),
                Number(wheelColl?.offsetY || 0),
                wheelParentRot,
              );
              const toScreenX = (wxv: number, pf: { x: number; y: number }) => logicalSize.w / 2 + wxv - cam.x * pf.x - (cam._shakeOffsetX || 0);
              const toScreenY = (wyv: number, pf: { x: number; y: number }) => logicalSize.h / 2 + wyv - cam.y * pf.y - (cam._shakeOffsetY || 0);
              return (
                <WheelTravelGizmo
                  key={`wheel-debug-${info.wheelId}`}
                  caption={`${wheelObj?.name || info.wheelId} → ${chassisObj.name || info.chassisId}`}
                  rendered={wheelFrame ? {
                    x: toScreenX(wheelFrame.x + wheelOffset.x, wheelPf),
                    y: toScreenY(wheelFrame.y + wheelOffset.y, wheelPf),
                  } : null}
                  x={toScreenX(ax, chassisPf)}
                  y={toScreenY(ay, chassisPf)}
                  rotation={chassisFrame.rotation}
                  frame={{
                    mode: info.mode,
                    a1: { x: info.a1x, y: info.a1y },
                    a2: { x: info.a2x, y: info.a2y },
                    lo1: info.limitEnabled ? info.lo1 : 0,
                    hi1: info.limitEnabled ? info.hi1 : 0,
                    lo2: info.lo2,
                    hi2: info.hi2,
                  }}
                  radius={info.radius}
                  current={{ t1: info.t1, t2: info.t2 }}
                  zIndex={2147482000}
                />
              );
            });
          })()}

          {/* DEBUG GUIDES — bezakan screen centre dengan world origin.
              World/gameplay kekal centre-origin; camera boleh bergerak, jadi
              screen centre dan world (0,0) hanya sama apabila camera = (0,0).
              FIX (WORLD LINES STILL SHOW): these were gated only by "debugrun"
              and IGNORED the Settings toggles. Now the world axes follow
              showWorldLines and the screen-center crosshair follows
              showCameraLines. OFF = truly off. */}
          {previewMode === "debugrun" && (
            <>
              {showCameraLines && (() => {
                // Screen centre crosshair (camera frame related).
                return (
                  <>
                    <div
                      className="absolute left-0 right-0 h-px bg-cyan-500/40 pointer-events-none z-[2147483000]"
                      style={{ top: logicalSize.h / 2 }}
                    />
                    <div
                      className="absolute top-0 bottom-0 w-px bg-cyan-500/40 pointer-events-none z-[2147483000]"
                      style={{ left: logicalSize.w / 2 }}
                    />
                    <div
                      className="absolute pointer-events-none z-[2147483000] text-[9px] text-cyan-400 font-mono bg-black/60 px-1 rounded"
                      style={{ top: logicalSize.h / 2 + 4, left: logicalSize.w / 2 + 4 }}
                    >
                      SCREEN CENTER
                    </div>
                  </>
                );
              })()}
              {showWorldLines && (() => {
                const cam: any = runStateRef.current.camera || {};
                const shakeX = Number(cam._shakeOffsetX || 0);
                const shakeY = Number(cam._shakeOffsetY || 0);
                const worldOriginX = logicalSize.w / 2 - Number(cam.x || 0) - shakeX;
                const worldOriginY = logicalSize.h / 2 - Number(cam.y || 0) - shakeY;
                return (
                  <>
                    {/* World axes after camera conversion. X is horizontal/red;
                        Y is vertical/blue. */}
                    <div
                      className="absolute top-0 bottom-0 w-px bg-blue-500/75 pointer-events-none z-[2147483000]"
                      style={{ left: worldOriginX }}
                    />
                    <div
                      className="absolute left-0 right-0 h-px bg-red-500/75 pointer-events-none z-[2147483000]"
                      style={{ top: worldOriginY }}
                    />
                  </>
                );
              })()}
              {/* Camera target diagnostic: show the target's ACTUAL rendered
                  screen position, not its raw local transform. This works for
                  nested targets and exposes camera limits/offset/smoothing as
                  a visible gap from the screen-centre crosshair. */}
              {previewMode === "debugrun" && showCameraLines && (() => {
                const cam = runStateRef.current.camera || { x: 0, y: 0 };
                const centerX = logicalSize.w / 2;
                const centerY = logicalSize.h / 2;
                if (!cam.targetId) {
                  return (
                    <div
                      className="absolute pointer-events-none z-[2147483000] text-[9px] text-amber-300 font-mono bg-black/70 px-1 rounded"
                      style={{ top: centerY + 4, left: centerX + 4 }}
                    >
                      CAMERA FOLLOW OFF
                    </div>
                  );
                }
                const targetFrame = worldFrameByIdMap.get(cam.targetId);
                const target = objByIdMap.get(cam.targetId);
                if (!targetFrame || !target) return null;
                const targetParallax = sharedParallax.get(cam.targetId) || { x: 1, y: 1 };
                const screenSpace = !!targetFrame.isUI;
                const screenX = centerX + targetFrame.x - (screenSpace ? 0 : Number(cam.x || 0) * targetParallax.x) - (screenSpace ? 0 : Number(cam._shakeOffsetX || 0));
                const screenY = centerY + targetFrame.y - (screenSpace ? 0 : Number(cam.y || 0) * targetParallax.y) - (screenSpace ? 0 : Number(cam._shakeOffsetY || 0));
                const dx = screenX - centerX;
                const dy = screenY - centerY;
                const length = Math.hypot(dx, dy);
                const angle = Math.atan2(dy, dx) * 180 / Math.PI;
                return (
                  <>
                    {length > 2 && (
                      <div
                        className="absolute pointer-events-none z-[2147482999] bg-yellow-300/80"
                        style={{ left: centerX, top: centerY, width: length, height: 1, transformOrigin: "0 50%", transform: `rotate(${angle}deg)` }}
                      />
                    )}
                    <div
                      className="absolute w-4 h-4 border-2 border-yellow-400 rounded-full pointer-events-none z-[2147483000]"
                      style={{ left: screenX - 8, top: screenY - 8 }}
                    />
                    <div
                      className="absolute pointer-events-none z-[2147483000] text-[9px] text-yellow-400 font-mono bg-black/70 px-1 rounded whitespace-nowrap"
                      style={{ top: screenY + 8, left: screenX + 8 }}
                    >
                      FOLLOW {target.name} · Δ({dx.toFixed(1)}, {dy.toFixed(1)})
                    </div>
                  </>
                );
              })()}
              {/* Label hijau static dah dibuang — guna print_debug() dalam script instead */}
            </>
          )}

          {/* SCROLLBAR overlay — for scroll containers in Run (visual parity
              with the exported game). Track + thumb, image or color. */}
          {runObjects.filter((o: any) => o.type === "scroll" && o.scroll && (o.scroll.scrollbar?.show ?? "auto") !== "never").map((scrollObj: any) => {
            const sb = scrollObj.scroll.scrollbar || {};
            const thickness = Math.max(4, Number(sb.thickness || 8));
            const margin = Math.max(0, Number(sb.margin || 2));
            const color = sb.color || "#ffffff";
            const opacity = Math.max(0, Math.min(1, Number(sb.opacity ?? 0.6)));
            const thumbMin = Math.max(8, Number(sb.thumbMin || 24));
            const width = Math.abs(Number(scrollObj.transform.sX || 0));
            const height = Math.abs(Number(scrollObj.transform.sY || 0));
            // Screen position (camera-aware, same as root objects).
            const cam = runStateRef.current.camera || { x: 0, y: 0 };
            const isScreenSpace = !!scrollObj.transform.ui || (!!scrollObj.transform.anchor && scrollObj.transform.anchor !== "free");
            const sx = isScreenSpace
              ? logicalSize.w / 2 + Number(scrollObj.transform.x || 0)
              : logicalSize.w / 2 + Number(scrollObj.transform.x || 0) - Number(cam.x || 0);
            const sy = isScreenSpace
              ? logicalSize.h / 2 + Number(scrollObj.transform.y || 0)
              : logicalSize.h / 2 + Number(scrollObj.transform.y || 0) - Number(cam.y || 0);
            // content measure — use measureScrollContent() to auto-detect
            // children overflow (fixes scrollbar never appearing when contentW/H=0)
            const { w: measuredW, h: measuredH } = measureScrollContent(scrollObj);
            const contentW = measuredW;
            const contentH = measuredH;
            const dir = scrollObj.scroll.direction ?? "both";
            const allowX = dir !== "vertical";
            const allowY = dir !== "horizontal";
            const showX = allowX && contentW > width;
            const showY = allowY && contentH > height;
            if (sb.show === "auto" && !showX && !showY) return null;
            const bars: { vertical: boolean }[] = [];
            if (showY || (sb.show === "always" && allowY)) bars.push({ vertical: true });
            if (showX || (sb.show === "always" && allowX)) bars.push({ vertical: false });
            return (
              <React.Fragment key={`sb-${scrollObj.id}`}>
                {bars.map((bar, bi) => {
                  const vertical = bar.vertical;
                  const viewportLen = vertical ? height : width;
                  const contentLen = vertical ? contentH : contentW;
                  const scrollVal = vertical ? Number(scrollObj.scroll?.y || 0) : Number(scrollObj.scroll?.x || 0);
                  const maxScroll = Math.max(0, contentLen - viewportLen);
                  const trackLen = viewportLen - margin * 2;
                  const thumbLen = Math.max(thumbMin, Math.min(trackLen, viewportLen * (viewportLen / Math.max(contentLen, 1))));
                  const thumbPos = maxScroll > 0 ? (scrollVal / maxScroll) * (trackLen - thumbLen) : 0;
                  return (
                    <div
                      key={bi}
                      className="absolute pointer-events-none"
                      style={{
                        zIndex: 40,
                        ...(vertical
                          ? { left: sx + width / 2 - thickness - margin, top: sy - height / 2 + margin, width: thickness, height: trackLen }
                          : { left: sx - width / 2 + margin, top: sy + height / 2 - thickness - margin, width: trackLen, height: thickness }),
                        opacity,
                        background: sb.trackImage ? undefined : color,
                        backgroundImage: sb.trackImage ? `url("${String(sb.trackImage).replace(/"/g, '\\"')}")` : undefined,
                        backgroundSize: "100% 100%",
                      }}
                    >
                      <div
                        className="absolute"
                        style={{
                          ...(vertical
                            ? { left: 0, top: thumbPos, width: thickness, height: thumbLen }
                            : { top: 0, left: thumbPos, height: thickness, width: thumbLen }),
                          background: sb.thumbImage ? undefined : color,
                          backgroundImage: sb.thumbImage ? `url("${String(sb.thumbImage).replace(/"/g, '\\"')}")` : undefined,
                          backgroundSize: "100% 100%",
                          opacity: sb.thumbImage ? 1 : Math.min(1, opacity + 0.25),
                        }}
                      />
                    </div>
                  );
                })}
              </React.Fragment>
            );
          })}

          {joysticks.map((joy) => (
            <JoystickOverlay
              key={joy.id}
              joystick={joy}
              globals={runStateRef.current.globals}
              executeScripts={executeScripts}
            />
          ))}
        </div>
        );
        })()}

        {previewMode === "debugrun" && showDebugConsole && (() => {
          const debugVars = (runStateRef.current as any).debugVars || {};
          const watchVarEntries = Object.entries(debugVars);
          const loggedGlobals = variables.filter((v) => v.logToConsole);
          const loggedLocals = objects.flatMap((obj) =>
            (obj.components || [])
              .filter((c) => c.type === "script")
              .flatMap((c) => ((c as ScriptComponent).localVars || []).filter((v) => v.logToConsole).map((v) => ({ objName: obj.name, objId: obj.id, v }))),
          );
          // Coordinate diagnostic only: UI Layer opts an object into screen-space
          // layout, where (0,0) is not the world origin at canvas centre. Keep
          // this as a Debug Run warning; never rewrite transforms or runtime state.
          const uiLayerWarnings = flatAll
            .filter((item: any) => item.obj?.transform?.ui === true && !hiddenObjectIds.has(item.obj.id))
            .map((item: any) => ({
              type: "warn" as const,
              time: 0,
              count: 1,
              msg: `UI Layer ON on “${item.obj.name || item.obj.id}”: position uses screen-space coordinates, so (0, 0) is not the world centre. If this is a gameplay object, turn UI Layer off.`,
            }));
          const errList = [...(runtimeErrors || []), ...uiLayerWarnings];
          const errMsgSet = new Set(errList.map((e) => e.msg));
          // Elak papar mesej ralat yang sama 2 kali (sekali dalam kad ERR/WARN, sekali lagi dalam debugLogs)
          const cleanLogs = debugLogs.filter((l) => !errMsgSet.has(l.msg));
          const errCount = errList.filter((e) => e.type === "error").length;
          const warnCount = errList.length - errCount;
          const hasWatch = watchVarEntries.length > 0 || loggedGlobals.length > 0 || loggedLocals.length > 0;
          const hasBody = errList.length > 0 || cleanLogs.length > 0 || hasWatch;
          const showBody = hasBody && !debugCollapsed;

          const copyDebugText = async () => {
            const parts: string[] = [];
            for (const err of errList) parts.push(`[${err.type === "error" ? "ERR" : "WARN"}] ${err.msg}${err.count > 1 ? ` (x${err.count})` : ""}`);
            for (const log of cleanLogs) parts.push(`[${log.type.toUpperCase()}] ${log.msg}`);
            const text = parts.join("\n") || "(empty)";
            try { await navigator.clipboard.writeText(text); } catch { /* ignore */ }
            setDebugCopied(true);
            setTimeout(() => setDebugCopied(false), 1200);
          };

          const barBtn = "px-1.5 h-[22px] inline-flex items-center gap-1 text-[10px] font-medium text-[#b5b5be] hover:text-white hover:bg-[#2a2a30] transition-colors";
          return (
            <div
              data-debug-console
              className="absolute top-2 left-2 z-50 flex flex-col bg-[#141416]/95 border border-[#2f2f36] text-[#e4e4e7] font-mono pointer-events-auto"
              style={{
                // v1.8.1: fit-content bila kompak supaya tiada ruang hitam kosong
                // membazir untuk baris Watch pendek, tapi tetap mengembang hingga
                // 520px apabila ada mesej ralat panjang.
                width: debugWide ? "calc(100vw - 124px)" : "fit-content",
                minWidth: showBody ? 220 : undefined,
                maxWidth: debugWide ? "calc(100vw - 124px)" : "min(520px, calc(100vw - 124px))",
                maxHeight: debugWide ? "72vh" : "48vh",
              }}
            >
              {/* Bar atas padat (28px) — tak membazir ruang bila tiada log/error */}
              <div className="flex items-center gap-1 px-1.5 h-[28px] bg-[#1c1c20] border-b border-[#2a2a30] shrink-0">
                <span className="text-[11px] font-semibold text-[#d4d4d8] px-1 tabular-nums">{currentFps} FPS</span>
                <span className="w-px h-3.5 bg-[#33333a]" />
                <button
                  type="button"
                  onClick={() => setShowCollisionOverlay(!showCollisionOverlay)}
                  className={`px-1.5 h-[22px] text-[10px] font-medium transition-colors ${
                    showCollisionOverlay
                      ? "bg-[#2e2c1f] text-[#facc15] border border-[#6b5d1c]"
                      : "text-[#8e8e98] hover:text-white hover:bg-[#2a2a30]"
                  }`}
                  title={showCollisionOverlay ? "Hide collision outlines" : "Show collision outlines"}
                >
                  Collision
                </button>
                {errList.length > 0 && (
                  <button
                    type="button"
                    data-debug-errors-badge
                    onClick={() => { setDebugCollapsed(false); setDebugTab("errors"); }}
                    className="px-1.5 h-[22px] text-[10px] font-semibold bg-[#3a1919] text-[#fca5a5] border border-[#7f2b2b] hover:bg-[#4a2020]"
                  >
                    {errCount > 0 ? `${errCount} err` : ""}{errCount > 0 && warnCount > 0 ? " · " : ""}{warnCount > 0 ? `${warnCount} warn` : ""}
                  </button>
                )}
                <span className="flex-1 min-w-[4px]" />
                {hasBody && (
                  <>
                    <button type="button" onClick={copyDebugText} className={barBtn} title="Copy logs & errors">
                      {debugCopied ? <Check size={11} className="text-[#4ade80]" /> : <Copy size={11} />}
                    </button>
                    <button type="button" onClick={() => setDebugWide((w) => !w)} className={barBtn} title={debugWide ? "Compact width" : "Expand width"} data-debug-wide>
                      {debugWide ? <Minimize2 size={11} /> : <Maximize2 size={11} />}
                    </button>
                    <button type="button" onClick={() => setDebugCollapsed((c) => !c)} className={barBtn} title={debugCollapsed ? "Expand panel" : "Collapse panel"}>
                      {debugCollapsed ? <ChevronDown size={12} /> : <ChevronUp size={12} />}
                    </button>
                  </>
                )}
                {debugLogs.length > 0 && (
                  <button type="button" onClick={() => setDebugLogs([])} className={barBtn} title="Clear print logs">
                    Clear
                  </button>
                )}
                <button type="button" onClick={() => setShowDebugConsole(false)} className="p-1 text-[#8e8e98] hover:text-white" title="Hide console" aria-label="Hide console">
                  <X size={12} />
                </button>
              </div>

              {/* Tab penapis (muncul bila ada kandungan) */}
              {showBody && (errList.length > 0 || hasWatch) && (
                <div className="flex items-center gap-0.5 px-1.5 py-1 bg-[#18181c] border-b border-[#26262c] shrink-0 text-[10px]">
                  {(["all", "errors", "watch"] as const).map((tab) => {
                    const label = tab === "all"
                      ? `All (${errList.length + cleanLogs.length})`
                      : tab === "errors"
                        ? `Errors (${errList.length})`
                        : `Watch (${watchVarEntries.length + loggedGlobals.length + loggedLocals.length})`;
                    const active = debugTab === tab;
                    return (
                      <button
                        key={tab}
                        type="button"
                        data-debug-tab={tab}
                        onClick={() => setDebugTab(tab)}
                        className={`px-2 py-0.5 font-medium transition-colors ${active ? "bg-[#2c2c34] text-white" : "text-[#8e8e98] hover:text-[#d4d4d8]"}`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Kandungan utama — teks 12px jelas, word-wrap penuh (mudah baca ralat panjang) */}
              {showBody && (
                <div className="overflow-y-auto flex-1 p-2 space-y-1.5 select-text">
                  {/* ERRORS & WARNINGS — didahulukan & besar supaya terus nampak */}
                  {(debugTab === "all" || debugTab === "errors") && errList.length > 0 && (
                    <div className="space-y-1" data-debug-errors-list>
                      {errList.map((err, i) => {
                        const isError = err.type === "error";
                        return (
                          <div
                            key={`err-${i}`}
                            className={`px-2 py-1.5 border-l-2 text-[12px] leading-[1.45] break-words whitespace-pre-wrap ${
                              isError
                                ? "bg-[#211517] border-[#e05252] text-[#f4f4f5]"
                                : "bg-[#201d14] border-[#d9a336] text-[#f4f4f5]"
                            }`}
                            title={`Reported at ${(err.time / 1000).toFixed(2)}s`}
                          >
                            <span className={`inline-block mr-1.5 px-1 text-[10px] font-bold uppercase align-middle ${isError ? "bg-[#7f2323] text-[#fecaca]" : "bg-[#6b5016] text-[#fef08a]"}`}>
                              {isError ? "ERR" : "WARN"}
                            </span>
                            <span>{err.msg}</span>
                            {err.count > 1 && <span className="ml-1.5 text-[10px] text-[#a1a1aa]">×{err.count}</span>}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* WATCH VARIABLES (print_debug + logToConsole) */}
                  {(debugTab === "all" || debugTab === "watch") && hasWatch && (
                    <div className="border-t border-[#26262c] pt-1.5 first:border-t-0 first:pt-0 space-y-0.5 text-[11px] leading-[1.4]">
                      {watchVarEntries.map(([name, info]: [string, any]) => (
                        info?.fullLine ? (
                          <div key={name} className="text-[#e4e4e7] break-words">{String(info.fullLine)}</div>
                        ) : (
                          <div key={name} className="flex gap-2 min-w-0">
                            <span className="text-[#9ca3af] shrink-0">{name}</span>
                            <span className="text-[#52525b] shrink-0">=</span>
                            <span className="text-[#f4f4f5] break-all">{String(info.value)}</span>
                          </div>
                        )
                      ))}
                      {loggedGlobals.map((v) => (
                        <div key={v.id} className="flex gap-2 min-w-0">
                          <span className="text-[#9ca3af] shrink-0">g.{v.name}</span>
                          <span className="text-[#52525b] shrink-0">=</span>
                          <span className="text-[#f4f4f5] break-all">{String(runStateRef.current.globals[v.name] ?? v.value)}</span>
                        </div>
                      ))}
                      {loggedLocals.map(({ objName, objId, v }) => (
                        <div key={`${objId}-${v.id}`} className="flex gap-2 min-w-0">
                          <span className="text-[#9ca3af] shrink-0">{objName}.{v.name}</span>
                          <span className="text-[#52525b] shrink-0">=</span>
                          <span className="text-[#f4f4f5] break-all">{String(runStateRef.current.locals[objId]?.[v.name] ?? v.value)}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* PRINT LOGS */}
                  {debugTab === "all" && cleanLogs.length > 0 && (
                    <div className="border-t border-[#26262c] pt-1.5 first:border-t-0 first:pt-0 space-y-0.5">
                      {cleanLogs.map((log, i) => (
                        <div
                          key={i}
                          className={`text-[11px] leading-[1.45] break-words whitespace-pre-wrap ${
                            log.type === "error" ? "text-[#fca5a5]" : "text-[#d4d4d8]"
                          }`}
                        >
                          {log.msg}
                        </div>
                      ))}
                    </div>
                  )}

                  {debugTab === "errors" && errList.length === 0 && (
                    <div className="text-[11px] text-[#71717a] py-1">No runtime errors.</div>
                  )}
                  {debugTab === "watch" && !hasWatch && (
                    <div className="text-[11px] text-[#71717a] py-1">No watched variables.</div>
                  )}
                </div>
              )}
            </div>
          );
        })()}
      </div>
    </div>
  );
}
