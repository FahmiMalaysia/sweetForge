/*
 * Standalone browser runtime for `.aegame.json` packages.
 *
 * It intentionally has no Next.js, React, IndexedDB or editor dependency. The
 * web-export route bundles this file with esbuild into `game-runtime.js`.
 */
import { parseGamePackage, type GamePackage } from "@/lib/gamePackage";
import { normalizeGameLocalization, resolveInitialGameLocale, translateGameText } from "@/lib/gameI18n";
import { instantiateRuntimeScene, resolveRuntimeSceneReference } from "@/lib/runtimeSceneController";
import type { RuntimeSceneSnapshot } from "@/lib/runtimeBootstrap";
import { getLogicalSizeForMode, resolveProjectResolutionMode, type ResolutionMode } from "@/lib/gameResolution";
import { execBuiltinCall, parseScriptWithDiagnostics } from "@/lib/scriptEngine";
import { type BytecodeYield } from "@/lib/bytecode";
import { ensureBox2DReady, resetPhysicsWorld } from "@/lib/physicsWorld";
import { drainEngineDiagnostics } from "@/lib/errorReporter";
import { syncAnchorsToRuntime, computeVisibleRegionSimple, type VisibleRegion } from "@/lib/anchorUtils";
import { flattenWithWorldTransform, computeParallaxFactors, applyRenderInterpolation } from "@/lib/childUtils";
import { TilemapDomRenderer, worldRectToTilemapViewport } from "@/lib/tilemapRender";
import { renderRichTextDom, resolveTextContainerCss } from "@/lib/richText";
import {
  DEFAULT_TILE_SIZE,
  getSpriteBackgroundColor,
  getSpriteTintColorMatrix,
  normalizeTileOffset,
  normalizeTileScale,
  resolveSpriteObjectFit,
  sheetFrameInnerStyle,
} from "@/lib/spriteRender";
import { collectHiddenObjectIds } from "@/lib/objectVisibility";
import { buildClipPathForChild } from "@/lib/clipGeometry";
import { registerAdBridge } from "./adBridge";

// Warm up the Box2D C++ (WASM) physics module as early as possible — the
// exported runtime runs in the browser only, so guard is a formality.
if (typeof window !== "undefined") void ensureBox2DReady();

/**
 * PHASE-1 PR2 — single source of truth for event dispatch + state factory.
 * `entry.ts` now delegates state init, event dispatch, scene transition,
 * and bytecode-yield resumption to the same functions in `@/lib/runtime-core`
 * that the future editor wiring (`GameEngineApp`) will use. After PR2 is
 * fully landed, no two implementations of "how does an event fire" exist —
 * `RuntimeCore` and its companion functions are the only game-loop
 * implementation.
 */
import {
  createInitialState,
  executeEventDispatch,
  getOrCompileProgram,
  applyPendingScene as coreApplyPendingScene,
  resumeScriptTasks,
  runTick,
  advanceAnimationsInState,
  processTypewritersInState,
  processCreatedObjectsInState,
  processStreamQueueInState,
  processStreamMergesInState,
  applyPhysicsStep,
  type RuntimeServices,
  type RuntimeState,
  type CachedProgram,
} from "@/lib/runtime-core";

interface Velocity {
  id: string;
  vx: number;
  vy: number;
  vrot?: number;
}

/**
 * PHASE-1 PR2: `StandaloneState` is structurally identical to
 * `RuntimeState` from `@/lib/runtime-core`. We keep the alias for
 * legacy-local readability — the type is owned by the kernel and
 * any divergence will surface in tests.
 */
/**
 * PHASE-2 (LOOP UNIFICATION): `StandaloneState` is now a plain alias for
 * the kernel's `RuntimeState` — the SAME state shape the editor uses. The
 * hand-rolled copy drifted (it was missing `inactiveObjects`), which is
 * exactly the class of bug this unification eliminates.
 */
type StandaloneState = RuntimeState;

const packageGlobal = "__APPLET_GAME_PACKAGE__";

function byId(objects: any[], id: string): any | null {
  for (const object of objects || []) {
    if (object.id === id) return object;
    const child = byId(object.children || [], id);
    if (child) return child;
  }
  return null;
}

function walk(objects: any[], callback: (object: any, parent: any | null) => void, parent: any | null = null) {
  for (const object of objects || []) {
    callback(object, parent);
    walk(object.children || [], callback, object);
  }
}

function flatten(objects: any[]): any[] {
  const result: any[] = [];
  walk(objects, (object) => result.push(object));
  return result;
}

function normalizeKey(key: string) {
  const value = String(key || "").toLowerCase();
  const aliases: Record<string, string> = {
    " ": "space",
    spacebar: "space",
    arrowleft: "left",
    arrowright: "right",
    arrowup: "up",
    arrowdown: "down",
    escape: "esc",
  };
  return (aliases[value] || value).replace(/[^a-z0-9_]/g, "_");
}

function rgbWithOpacity(color: string | undefined, opacity: number) {
  if (!color || opacity >= 1) return color || "transparent";
  if (/^#[0-9a-f]{6}$/i.test(color)) {
    const hex = color.slice(1);
    return `rgba(${parseInt(hex.slice(0, 2), 16)}, ${parseInt(hex.slice(2, 4), 16)}, ${parseInt(hex.slice(4, 6), 16)}, ${opacity})`;
  }
  return color;
}

export class StandaloneGame {
  private readonly pkg: GamePackage;
  private readonly root: HTMLElement;
  private readonly stage: HTMLElement;
  private readonly worldLayer: HTMLElement;
  private readonly controlLayer: HTMLElement;
  private readonly messages: HTMLElement;
  private logicalSize: { w: number; h: number };
  private resolutionMode: ResolutionMode;
  /** FIX (GAME SETTINGS): Display mode from gameSettings — "cover" or "fit". */
  private readonly displayMode: "cover" | "fit";
  /** FIX (RUNTIME VIEWPORT): Tracked device size used for accurate anchor
   *  visible-region math. Mirrors the editor's getRunViewportSize() pattern —
   *  reads root.clientWidth/clientHeight (which respects CSS rotation on #app)
   *  and falls back to visualViewport / window.innerWidth for the case where
   *  the root has no layout yet (e.g. very first frame before mount).
   *
   *  This is the root cause of the "anchor / pos anchor inconsistent" bug:
   *  the runtime previously read window.innerWidth/innerHeight directly, which
   *  on mobile includes the URL-bar space and does NOT reflect the actual
   *  visible stage. The editor uses visualViewport + ResizeObserver; the
   *  runtime now does the same so anchored/UI objects land at the right
   *  screen position regardless of fullscreen state, orientation, or
   *  CSS rotation fallback for landscape. */
  private deviceSize: { w: number; h: number };
  private resizeObserver: ResizeObserver | null = null;
  private readonly programCache = new Map<string, CachedProgram>();
  private readonly audio = new Map<string, HTMLAudioElement[]>();
  private readonly scriptTasks: BytecodeYield[] = [];
  private state: StandaloneState;
  /**
   * PHASE-1 PR2: host-side `RuntimeServices` that the shared kernel uses
   * for log/audio/locale/frame routing. Built in constructor; only
   * `entry.ts` knows about the DOM/audio map; the kernel doesn't.
   */
  private services!: RuntimeServices;
  /**
   * PHASE-1 PR5: kernel loop context. The frame body now delegates to
   * `runTick` (from `@/lib/runtime-core/loop.ts`) — the SAME orchestrator
   * the kernel smoke tests exercise, and the intended future loop for
   * `GameEngineApp`. The shell only supplies step callbacks.
   */
  private loopCtx!: {
    state: StandaloneState;
    scriptTasks: BytecodeYield[];
    lastTime: { current: number };
    lastFrameTime: { current: number };
    logicalSize: { w: number; h: number };
    anchorMap: Map<string, any>;
  };
  private frame = 0;
  private started = false;
  private stopped = false;
  private inputCleanup: Array<() => void> = [];
  private joystickCleanup: Array<() => void> = [];
  private activeJoystickCleanup: Array<() => void> = [];
  private viewportCleanup: Array<() => void> = [];

  private addTrackedListener(
    target: EventTarget | null | undefined,
    type: string,
    listener: EventListenerOrEventListenerObject,
    options: AddEventListenerOptions | boolean | undefined,
    bucket: Array<() => void>
  ) {
    if (!target || typeof target.addEventListener !== "function") return;
    target.addEventListener(type, listener, options);
    bucket.push(() => {
      try {
        target.removeEventListener(type, listener, options);
      } catch {}
    });
  }

  private runCleanup(bucket: Array<() => void>) {
    while (bucket.length > 0) {
      const fn = bucket.pop();
      try { fn?.(); } catch {}
    }
  }

  private createResetRuntimeState(running = false): StandaloneState {
    const empty: any = {
      scenes: [],
      activeSceneId: "",
      objects: [],
      inactiveObjects: [],
      globals: {},
      locals: {},
      velocities: [],
      camera: {
        x: 0,
        y: 0,
        targetId: null,
        smooth: 0,
        offsetX: 0,
        offsetY: 0,
        deadzone: 0,
        cameraShake: { intensity: 0, until: 0 },
        _shakeOffsetX: 0,
        _shakeOffsetY: 0,
      },
      cameraShake: { intensity: 0, until: 0 },
      globalRAM: {},
      localization: this.state?.localization,
      activeLocale: this.state?.activeLocale ?? "",
      storagePrefix: this.state?.storagePrefix ?? "",
      pendingSceneRef: null,
      running,
      paused: false,
      keyboard: {},
      typewriters: {},
      debugVars: {},
      streamSceneQueue: [],
      streamCompleted: [],
      loadingProgress: {},
      createdIds: [],
      runtimeErrors: [],
      physicsContacts: [],
      physicsContactKeys: new Set<string>(),
      physicsContactMap: new Map<string, any>(),
      physicsContactGrace: new Map<string, any>(),
      allObjectNames: [],
      allSoundNames: [],
    };
    return empty;
  }
  /**
   * PHASE-1 PR5 — backward-compatible accessors. The old runtime kept
   * `lastTime`/`lastFrameTime` as plain fields; the kernel loop keeps
   * them inside `loopCtx`. These accessors let legacy call sites (and
   * tests that poke `game.lastTime`) keep working while the kernel owns
   * the values.
   */
  private get lastTime(): number {
    return this.loopCtx.lastTime.current;
  }
  private set lastTime(v: number) {
    this.loopCtx.lastTime.current = v;
  }
  private get lastFrameTime(): number {
    return this.loopCtx.lastFrameTime.current;
  }
  private set lastFrameTime(v: number) {
    this.loopCtx.lastFrameTime.current = v;
  }
  private transitioning = false;
  // FIX (TOUCH): Track active pointers at class level so both per-wrap
  // pointerdown handlers (in render) and window pointermove/up handlers
  // (in bindInput) can access the same map.
  // FIX (TOUCH MOVE PARITY): Now stores the target object id captured by
  // per-wrap pointerdown so that pointermove (in processPointerMove) can
  // also dispatch event_obj_touch with touchType="move" — the editor's
  // RunPreview.tsx:1016-1025 does this per-wrapper via React onPointerMove.
  private activePointers = new Map<number, { x: number; y: number; targetObjectId?: string | null }>();
  // FIX (PHASE-2 LOOP UNIFICATION): the contact-key map moved into
  // `state.physicsContactMap` (shared with the editor via
  // runtime-core/collisionEvents.ts), so the shell no longer keeps its own.

  // FIX (FONT REGISTRATION): Register imported fonts via the FontFace API
  // on startup so text components using custom fontFamily render correctly.
  // The editor uses useFontRegistration.ts hook (FontFace → document.fonts.add);
  // the runtime previously skipped this entirely, so custom fonts silently
  // fell back to sans-serif in Play mode while appearing correct in editor
  // preview.
  private registeredFonts = new Set<string>();
  // FIX: Anchor runtime map — tracks original sizes for stretch↔non-stretch
  // anchor switches. Required by syncAnchorsToRuntime.
  private anchorMap: Map<string, any> | null = null;
  /** Active scroll drag (drag-to-scroll on a scroll container). */
  private scrollDrag: { object: any; startWX: number; startWY: number; startScrollX: number; startScrollY: number } | null = null;

  /** FIX (UV TILE): Cache for image natural dimensions, so tiled sprites
   *  measure intrinsic size once (matching editor TiledSprite.tsx).
   *  Key = assetUrl, Value = { w, h } in pixels. */
  private readonly tileSizeCache = new Map<string, { w: number; h: number }>();

  /**
   * FIX (UV TILE): Measure the natural width/height of an image asset.
   * Returns the cached size if already measured, otherwise falls back to
   * DEFAULT_TILE_SIZE (64px) while triggering an async measurement that
   * will update the cache and re-render on next frame.
   */
  /** TILEMAP: pelukis kanvas per objek tilemap (kekal merentas frame). */
  private tilemapRenderers = new Map<string, TilemapDomRenderer>();
  /** UI CONTROL: kekalkan nod DOM kawalan UI merentas frame supaya input tak hilang fokus. */
  private uiControlCache = new Map<string, {
    wrap: HTMLDivElement;
    control: HTMLDivElement;
    kind: string;
    optionsKey: string;
    currentObj: any;
    currentUi: any;
    update: (ui: any) => void;
  }>();

  private measureTileSize(url: string, height = false): number {
    const cached = this.tileSizeCache.get(url);
    if (cached) return height ? cached.h : cached.w;
    // Trigger async measurement — result will be available on next render.
    if (!this.tileSizeCache.has(url)) {
      // Mark as "measuring" to avoid duplicate Image objects.
      this.tileSizeCache.set(url, { w: DEFAULT_TILE_SIZE, h: DEFAULT_TILE_SIZE });
      const img = new Image();
      img.onload = () => {
        if (img.naturalWidth && img.naturalHeight) {
          this.tileSizeCache.set(url, { w: img.naturalWidth, h: img.naturalHeight });
        }
      };
      img.src = url;
    }
    const entry = this.tileSizeCache.get(url)!;
    return height ? entry.h : entry.w;
  }

  constructor(pkg: GamePackage, root: HTMLElement) {
    this.pkg = pkg;
    this.root = root;
    const project = pkg.project;
    const settings = project.gameSettings || {};
    // The Engine Settings resolutionMode controls the logical game canvas.
    // App-level gameSettings.orientation remains a separate device-lock
    // preference and is only used as a migration fallback for older packages.
    this.resolutionMode = resolveProjectResolutionMode(project);
    this.logicalSize = getLogicalSizeForMode(this.resolutionMode);
    // FIX (GAME SETTINGS): Read displayMode from gameSettings.
    // "cover" = fill entire screen (crop), "fit" = contain with letterbox.
    this.displayMode = settings.displayMode === "fit" ? "fit" : "cover";
    this.stage = document.createElement("div");
    this.stage.className = "applet-stage";
    // FIX (CRITICAL): position:absolute is REQUIRED so that left:50% + top:50%
    // (set in updateScale) actually work. Without it, the stage defaults to
    // position:static — left/top are ignored, translate(-50%,-50%) shifts it
    // off-screen, and only the bottom-right corner is visible.
    this.stage.style.position = "absolute";
    this.stage.style.width = `${this.logicalSize.w}px`;
    this.stage.style.height = `${this.logicalSize.h}px`;
    // FIX (TOUCHSCREEN): Critical for mobile touch support.
    // - touch-action: none → prevents browser from intercepting touch for
    //   scroll/zoom/pinch. Without this, pointer events fire but browser
    //   also scrolls the page, making the game unplayable on mobile.
    // - user-select: none → prevents text selection on long press.
    // - webkitUserSelect: none → Safari iOS.
    // - WebkitTouchCallout: none → Safari iOS long-press menu.
    this.stage.style.touchAction = "none";
    this.stage.style.userSelect = "none";
    (this.stage.style as any).webkitUserSelect = "none";
    (this.stage.style as any).webkitTouchCallout = "none";
    this.stage.style.pointerEvents = "auto";
    this.worldLayer = document.createElement("div");
    this.worldLayer.className = "applet-world";
    this.worldLayer.style.position = "absolute";
    this.worldLayer.style.inset = "0";
    this.worldLayer.style.pointerEvents = "none"; // world layer doesn't capture — stage does
    this.controlLayer = document.createElement("div");
    this.controlLayer.className = "applet-controls";
    this.controlLayer.style.position = "absolute";
    this.controlLayer.style.inset = "0";
    this.controlLayer.style.pointerEvents = "none";
    this.stage.append(this.worldLayer, this.controlLayer);
    this.root.appendChild(this.stage);
    this.messages = document.createElement("div");
    this.messages.className = "applet-message";
    // FIX: Style the message overlay so say()/print() output is VISIBLE.
    // Previously this div had no styling → messages were invisible.
    // This matches the editor's debug console behavior where say() shows
    // a visible message at the top of the game screen.
    //
    // FIX (BLACK OVERLAY — "view export ≠ editor"):
    // Template CSS (.applet-message) ada `bottom:12px; right:12px` sementara
    // cssText inline set `top:10px; left:50%`. Dalam CSS, elemen position
    // absolute dengan top DAN bottom bukan-auto MEREgang mengisi ruang itu →
    // div kosong berukuran ~628×698px dengan bg rgba(0,0,0,0.85) menutup
    // tengah skrin SETIAP game export (gelap/dim berbanding editor).
    // Sekarang: right/bottom AUTO (shrink-wrap) + display:none bila kosong
    // (padding takkan tonjolkan pil hitam bila tiada mesej).
    this.messages.style.cssText = `
      position: absolute;
      top: 10px;
      left: 50%;
      right: auto;
      bottom: auto;
      transform: translateX(-50%);
      background: rgba(0, 0, 0, 0.85);
      color: #fecaca;
      padding: 6px 14px;
      border-radius: 4px;
      font-family: monospace;
      font-size: 14px;
      z-index: 1000;
      pointer-events: none;
      max-width: 80%;
      text-align: center;
      white-space: pre-wrap;
      word-break: break-word;
      transition: opacity 0.3s;
      display: none;
    `;
    this.root.appendChild(this.messages);

    // PHASE-1 PR2: build game state through the shared kernel. With this,
    // the editor's `GameEngineApp` (next PR — PR3) will use the same
    // `createInitialState` and `state` schema, so exported games and the
    // editor preview are guaranteed to start with byte-identical state shape.
    this.state = createInitialState(
      pkg as any,
      { log: (msg, level) => this.log(msg, level === "error" ? "error" : "log") } as any,
      typeof navigator !== "undefined" && navigator.language ? navigator.language : ""
    );
    // PHASE-1 PR2: declare the host `RuntimeServices` for the shared
    // event-dispatch / scene-transition functions in `@/lib/runtime-core`.
    // Each callback routes through the same host methods StandaloneGame
    // already used; the kernel doesn't see the DOM, only the host does.
    this.services = {
      log: (msg, lvl) => this.log(msg, lvl === "error" ? "error" : "log"),
      playSound: (id, vol) => this.playSound(id, vol),
      stopSound: (id) => this.stopSound(id),
      pauseSound: (id) => this.audio.get(id)?.forEach((s) => s.pause()),
      resumeSound: (id) => this.audio.get(id)?.forEach((s) => s.play().catch(() => {})),
      setVolume: (id, vol) =>
        this.audio.get(id)?.forEach((s) => {
          s.volume = Math.max(0, Math.min(1, vol));
        }),
      loopSound: (id, loop) => this.audio.get(id)?.forEach((s) => (s.loop = loop)),
      setCameraShake: (intensity, duration) => {
        // FIX: top-level cameraShake (sibling to camera) — mirror updateCamera in physicsTick.ts.
        this.state.cameraShake = {
          intensity: Math.max(0, Number(intensity) || 0),
          until: performance.now() + Math.max(0, Number(duration) || 0) * 1000,
        };
        this.state.camera.cameraShake = this.state.cameraShake;
      },
      setResolutionMode: (mode) => this.setResolutionMode(mode),
      // Locale resolution — keep using shared gameI18n helper so editor
      // and runtime agree on mapping behavior.
      resolveSetLocale: (locale) =>
        resolveInitialGameLocale(
          { ...this.state.localization, localeMode: "default", defaultLocale: locale } as any,
          locale
        ),
      translate: (key, fallback, variables) =>
        translateGameText(
          this.state.localization,
          key,
          this.state.activeLocale,
          fallback,
          variables
        ),
      now: () => performance.now(),
      requestFrame: (cb) => requestAnimationFrame((t) => cb(t)),
      cancelFrame: (id) => cancelAnimationFrame(id),
      renderTick: () => this.render(),
    };
    this.deviceSize = this.measureDeviceSize();
    this.setupJoysticks();
    // FIX (FONT REGISTRATION): Register all project font assets so text
    // components using custom fontFamily render correctly. Mirrors the
    // editor's useFontRegistration.ts hook — without this, custom fonts
    // silently fall back to sans-serif in Play mode.
    this.registerProjectFonts();

    // PHASE-1 PR5: initialise the kernel loop context. `runTick` owns
    // timing (FPS cap, dt clamp), anchor baking, key-edge reset, and the
    // per-frame step ordering. The shell supplies the DOM-facing steps.
    this.anchorMap = this.anchorMap ?? new Map();
    this.loopCtx = {
      state: this.state,
      scriptTasks: this.scriptTasks,
      // PR5: init to 0 (matching the old field initializers) so the first
      // manual/real tick always runs; start() resets to now() for the live
      // loop.
      lastTime: { current: 0 },
      lastFrameTime: { current: 0 },
      logicalSize: this.logicalSize,
      anchorMap: this.anchorMap,
    };
  }

  /**
   * FIX (FONT REGISTRATION): Walk project.fonts + project.assets and register
   * each font with the FontFace API. We accept BOTH shapes:
   *   - project.fonts: [{ id, family, url }] (legacy)
   *   - project.assets filtered to font mime: [{ id, name, url }]
   * The editor's useFontRegistration.ts uses project.fonts only; we accept
   * assets too because the zip's package.json preserves assets but might
   * drop empty project.fonts on schema migration.
   */
  private registerProjectFonts() {
    if (typeof window === "undefined" || typeof (window as any).FontFace === "undefined") return;
    const project: any = (this.pkg as any).project || {};
    const fontList: Array<{ family?: string; name?: string; url?: string; id?: string }> = [];
    if (Array.isArray(project.fonts)) {
      for (const f of project.fonts) fontList.push({ family: f.family, name: f.name, url: f.url, id: f.id });
    }
    if (Array.isArray(project.assets)) {
      for (const a of project.assets) {
        const url = String(a.url || "");
        // Detect font data URLs / font mime entries.
        if (a.mime && /font\/(ttf|otf|woff2?|sfnt)/.test(String(a.mime))) {
          fontList.push({ family: a.family || a.name, name: a.name, url: a.url, id: a.id });
        } else if (url.startsWith("data:font/") || url.startsWith("data:application/font")) {
          fontList.push({ family: a.family || a.name, name: a.name, url: a.url, id: a.id });
        }
      }
    }
    for (const font of fontList) {
      const family = String(font.family || font.name || "").trim();
      const url = String(font.url || "").trim();
      if (!family || !url || this.registeredFonts.has(family)) continue;
      this.registeredFonts.add(family);
      try {
        const face = new (window as any).FontFace(family, `url(${url})`);
        face.load()
          .then(() => { (document as any).fonts.add(face); })
          .catch((err: any) => {
            this.registeredFonts.delete(family);
            // Silent fallback to sans-serif — don't break the game.
          });
      } catch {
        this.registeredFonts.delete(family);
      }
    }
  }

  /**
   * FIX (RUNTIME VIEWPORT): Measure the actual visible device area, mirroring
   * the editor's getRunViewportSize() pattern.
   *
   * Priority:
   *   1. this.root.clientWidth/clientHeight — the #app element's layout box.
   *      This respects CSS rotation (when #app is rotated 90deg for landscape
   *      fallback, clientWidth/clientHeight return the ROTATED layout
   *      dimensions, e.g. 800x400 in a 400x800 portrait viewport — exactly
   *      what we want for a landscape game's scale calculation).
   *   2. window.visualViewport.width/height — accurate on mobile, excludes URL
   *      bar / dynamic toolbar space (better than innerHeight which includes
   *      it). Used as a fallback before #app has a layout.
   *   3. document.documentElement.clientWidth/clientHeight — desktop fallback
   *      when visualViewport is unavailable.
   *   4. window.innerWidth/innerHeight — last resort.
   *
   * Why not just window.innerWidth/innerHeight? On mobile Chrome, when the
   * page is scrolled or the URL bar is visible, innerHeight includes the
   * URL bar's height. The runtime's stage was scaled assuming that height
   * was playable area, which made the stage slightly too tall → anchored
   * UI objects (e.g. "br" buttons) landed a few pixels off the actual
   * visible bottom edge. Using visualViewport (or root dimensions when
   * available) eliminates this drift.
   */
  private measureDeviceSize(): { w: number; h: number } {
    try {
      const rw = this.root?.clientWidth;
      const rh = this.root?.clientHeight;
      if (rw && rh && rw > 0 && rh > 0) {
        return { w: rw, h: rh };
      }
    } catch {}
    if (typeof window === "undefined") {
      return { w: this.logicalSize.w, h: this.logicalSize.h };
    }
    const vv = (window as any).visualViewport;
    if (vv && typeof vv.width === "number" && typeof vv.height === "number"
        && vv.width > 0 && vv.height > 0) {
      return { w: vv.width, h: vv.height };
    }
    const de = document.documentElement;
    if (de && de.clientWidth > 0 && de.clientHeight > 0) {
      return { w: de.clientWidth, h: de.clientHeight };
    }
    return { w: window.innerWidth, h: window.innerHeight };
  }

  start() {
    // Clean up any prior listeners/loop/timers first so repeated start()
    // or restart after stop() never duplicates handlers or DOM controls.
    this.runCleanup(this.viewportCleanup);
    if (this.resizeObserver) {
      try { this.resizeObserver.disconnect(); } catch {}
      this.resizeObserver = null;
    }
    if (this.frame) {
      cancelAnimationFrame(this.frame);
      this.frame = 0;
    }
    if (this._msgTimer) {
      clearTimeout(this._msgTimer);
      this._msgTimer = 0;
    }

    if (this.stopped) {
      // Restarting after stop(): rebuild completely fresh runtime state from
      // the immutable package snapshot while keeping persistent localStorage
      // player data untouched.
      this.resolutionMode = resolveProjectResolutionMode(this.pkg.project);
      this.logicalSize = getLogicalSizeForMode(this.resolutionMode);
      this.stage.style.width = `${this.logicalSize.w}px`;
      this.stage.style.height = `${this.logicalSize.h}px`;
      this.state = createInitialState(
        this.pkg as any,
        { log: (msg, level) => this.log(msg, level === "error" ? "error" : "log") } as any,
        typeof navigator !== "undefined" && navigator.language ? navigator.language : ""
      );
      this.anchorMap = new Map();
      this.loopCtx.state = this.state;
      this.loopCtx.logicalSize = this.logicalSize;
      this.loopCtx.anchorMap = this.anchorMap;
      this.loopCtx.lastTime.current = 0;
      this.loopCtx.lastFrameTime.current = 0;
      this.setupJoysticks();
    }

    this.stopped = false;
    this.started = true;
    this.state.running = true;
    this.state.paused = false;

    this.bindInput();
    this.resize();
    // FIX (RUNTIME VIEWPORT): Mirror the editor's listener set so the
    // runtime's resize() fires on every event that can change the visible
    // area: window resize, visualViewport (mobile URL bar / fullscreen),
    // orientation change (device rotation / orientation lock), and
    // fullscreenchange (entering/exiting fullscreen). Plus a ResizeObserver
    // on the root element catches changes that don't fire window resize
    // (e.g. CSS rotation of #app by the player shell on portrait mobile).
    this.addTrackedListener(window, "resize", this.onViewportChange, undefined, this.viewportCleanup);
    this.addTrackedListener(window, "orientationchange", this.onViewportChange, undefined, this.viewportCleanup);
    this.addTrackedListener(document, "fullscreenchange", this.onViewportChange, undefined, this.viewportCleanup);
    this.addTrackedListener(document, "webkitfullscreenchange", this.onViewportChange as any, undefined, this.viewportCleanup);
    // FIX (VISIBILITYCHANGE): Editor's GameEngineApp.tsx:961 listens for
    // visibilitychange to re-measure the viewport (the wrapper size can
    // change between backgrounded and foregrounded states, especially on
    // mobile where the URL bar visibility flips). Without this listener,
    // the runtime's deviceSize could be stale after tab refocus.
    this.addTrackedListener(document, "visibilitychange", this.onViewportChange, undefined, this.viewportCleanup);
    if ((window as any).visualViewport) {
      this.addTrackedListener((window as any).visualViewport, "resize", this.onViewportChange, undefined, this.viewportCleanup);
      this.addTrackedListener((window as any).visualViewport, "scroll", this.onViewportChange, undefined, this.viewportCleanup);
    }
    try {
      if (typeof ResizeObserver !== "undefined" && this.root) {
        this.resizeObserver = new ResizeObserver(() => this.onViewportChange());
        this.resizeObserver.observe(this.root);
        // Also observe document.body in case #app is sized by viewport units
        // that change without firing resize on #app itself.
        if (document.body) this.resizeObserver.observe(document.body);
      }
    } catch {}
    this.executeEvent("__init__");
    this.executeEvent("event_run");
    this.executeEvent("event_load");
    this.executeEvent("event_scene_enter");
    // FIX (DOUBLE-APPLY ANCHOR): Bake anchor offsets into transform.x/y BEFORE
    // the first render. This matches the editor's RunPreview approach —
    // syncAnchorsToRuntime modifies transform.x/y in-place to hold the
    // DISPLAY position, then render() uses the raw transform directly.
    //
    // Previously, render() was called BEFORE the first tick (where
    // syncAnchorsToRuntime runs), so the first frame would call applyAnchor
    // on the AUTHOR transform to compute the display position — and then
    // subsequent ticks would ALSO call applyAnchor, double-applying the
    // offset. The result: UI / anchored objects jumped to the wrong
    // position the moment a tick ran. This is the root cause of the
    // "UI tick di properties tak work" bug — ticking UI made the object
    // teleport in Play because applyAnchor was applied twice.
    try {
      if (!this.anchorMap) this.anchorMap = new Map();
      const visRegion = this.getVisibleRegion();
      syncAnchorsToRuntime(this.state.objects, visRegion, this.logicalSize, this.anchorMap);
    } catch (err) {
      // Best-effort — don't let it kill the boot.
    }
    this.render();
    // PHASE-1 PR5: reset the kernel timing refs so the first live frame
    // starts fresh. NOTE: only `lastTime` is reset — `lastFrameTime` stays
    // 0 (constructor init) so the FIRST tick always runs, matching the old
    // field-initializer behavior that existing tests rely on.
    this.loopCtx.lastTime.current = performance.now();
    this.frame = requestAnimationFrame((time) => this.tick(time));
    // FIX (SPLASH SCREEN): Dispatch event so the splash overlay knows
    // the runtime is ready and can fade out.
    // v1.5.14: bendera dahulu, event kemudian — pendengar yang didaftar
    // SELEPAS baris ini (skrip splash lama, shell luar) masih tahu runtime
    // sudah sedia. Lihat SPLASH_READY_FLAG dalam lib/splashConfig.
    try { (window as any).__APPLET_READY__ = true; } catch {}
    try { window.dispatchEvent(new CustomEvent("applet:ready")); } catch {}
  }

  // FIX (RUNTIME VIEWPORT): Bound arrow fn so we can add/remove the same
  // reference. Re-measures the device size, recomputes the stage scale, and
  // lets the next tick re-bake anchors using the new visible region.
  private onViewportChange = () => {
    if (!this.state.running) return;
    this.deviceSize = this.measureDeviceSize();
    this.resize();
  };

  stop() {
    const shouldFireStop = this.started && !this.stopped && this.state.running;
    if (shouldFireStop) {
      try { this.executeEvent("event_stop"); } catch {}
    }

    this.stopped = true;
    this.started = false;
    this.state.running = false;
    this.state.paused = false;

    if (this.frame) {
      cancelAnimationFrame(this.frame);
      this.frame = 0;
    }
    if (this._msgTimer) {
      clearTimeout(this._msgTimer);
      this._msgTimer = 0;
    }
    this.messages.textContent = "";
    this.messages.style.display = "none";

    const stoppedAudio = new Set<HTMLAudioElement>();
    for (const sounds of this.audio.values()) {
      for (const sound of sounds) {
        if (stoppedAudio.has(sound)) continue;
        stoppedAudio.add(sound);
        try {
          sound.pause();
          sound.currentTime = 0;
        } catch {}
      }
    }
    this.audio.clear();

    this.scriptTasks.length = 0;
    this.programCache.clear();
    this.uiControlCache.clear();
    for (const renderer of this.tilemapRenderers.values()) {
      try { renderer.destroy(); } catch {}
    }
    this.tilemapRenderers.clear();
    this.activePointers.clear();
    this.scrollDrag = null;
    this.transitioning = false;
    this.anchorMap?.clear();
    this.loopCtx.lastTime.current = 0;
    this.loopCtx.lastFrameTime.current = 0;

    // Detach all runtime listeners (input, joystick, viewport, ResizeObserver).
    this.runCleanup(this.activeJoystickCleanup);
    this.runCleanup(this.joystickCleanup);
    this.runCleanup(this.inputCleanup);
    this.runCleanup(this.viewportCleanup);
    try {
      if (this.resizeObserver) {
        this.resizeObserver.disconnect();
        this.resizeObserver = null;
      }
    } catch {}

    // Reset shared physics world & diagnostics queue. Never touch localStorage
    // so persistent player saves survive Stop/restart.
    try { resetPhysicsWorld(); } catch {}
    try { drainEngineDiagnostics(); } catch {}

    // Reset temporary runtime state & clear DOM layers so restart starts clean.
    this.state = this.createResetRuntimeState(false);
    this.loopCtx.state = this.state;
    this.worldLayer.replaceChildren();
    this.controlLayer.replaceChildren();
  }

  /**
   * FIX (MEDIUM): Pause/resume support — fires event_pause / event_resume.
   * When paused, tick() skips the body (no physics, no scripts) but keeps
   * the RAF chain alive so resume is instant.
   */
  pause() {
    if (this.state.paused) return;
    this.state.paused = true;
    this.executeEvent("event_pause");
    for (const sounds of this.audio.values()) sounds.forEach((sound) => sound.pause());
  }

  resume() {
    if (!this.state.paused) return;
    this.state.paused = false;
    this.executeEvent("event_resume");
    this.lastTime = performance.now();
  }

  private resize() {
    // FIX (RUNTIME VIEWPORT): Use the tracked deviceSize (measured from
    // this.root.clientWidth/clientHeight when available, falling back to
    // visualViewport / window dimensions) instead of window.innerWidth /
    // window.innerHeight directly. This:
    //   - Respects CSS rotation of #app (when the player shell rotates #app
    //     90deg for landscape fallback, clientWidth/clientHeight return the
    //     ROTATED dimensions — so a landscape game computes scale against
    //     the rotated landscape viewport, not the raw portrait window).
    //   - Excludes the mobile URL bar / dynamic toolbar space (visualViewport
    //     gives the actual visible area).
    //   - Matches the editor's getRunViewportSize() pattern so editor
    //     preview == run preview == installed-game run (the consistency
    //     the user was missing).
    const dev = this.deviceSize;
    const scaleX = dev.w / this.logicalSize.w;
    const scaleY = dev.h / this.logicalSize.h;
    const scale = this.displayMode === "fit"
      ? Math.min(scaleX, scaleY)  // contain: fit inside, may have letterbox
      : Math.max(scaleX, scaleY); // cover: fill entire screen, may crop
    const safeScale = Math.max(0.01, scale);
    // FIX (FIT-MODE ALIGNMENT): Editor's RunPreview.tsx:434-441 right-aligns
    // the canvas in FIT mode (right:0; transformOrigin:100% 50%) to keep
    // the camera notch free on mobile. Runtime previously always centered
    // (translate(-50%,-50%)) — letterbox bars appeared on different sides
    // between editor and Play. Now match the editor's right-aligned
    // transformOrigin in fit mode.
    if (this.displayMode === "fit") {
      // Fit mode: editor right-aligns. Translate -50% VERTICALLY only.
      // transformOrigin: 100% 50% (right-center) — matches editor's CSS.
      this.stage.style.transformOrigin = "100% 50%";
      this.stage.style.transform = `translateY(-50%) scale(${safeScale})`;
      this.stage.style.left = "auto";
      this.stage.style.right = "0";
      this.stage.style.top = "50%";
    } else {
      // Cover mode: classic centering — translate -50%/-50% from center.
      this.stage.style.transformOrigin = "center center";
      this.stage.style.transform = `translate(-50%, -50%) scale(${safeScale})`;
      this.stage.style.left = "50%";
      this.stage.style.top = "50%";
      this.stage.style.right = "auto";
    }
  }

  /**
   * Change the logical canvas for the active game session without mutating the
   * saved project setting or the app-level device orientation lock.
   */
  private setResolutionMode(mode: ResolutionMode): boolean {
    if (mode !== "landscape" && mode !== "portrait") return false;
    if (this.resolutionMode === mode) return true;

    this.resolutionMode = mode;
    const nextSize = getLogicalSizeForMode(mode);
    this.logicalSize.w = nextSize.w;
    this.logicalSize.h = nextSize.h;
    this.loopCtx.logicalSize = this.logicalSize;
    this.stage.style.width = `${nextSize.w}px`;
    this.stage.style.height = `${nextSize.h}px`;
    this.deviceSize = this.measureDeviceSize();
    this.resize();

    try {
      this.anchorMap ??= new Map();
      syncAnchorsToRuntime(
        this.state.objects,
        this.getVisibleRegion(),
        this.logicalSize,
        this.anchorMap,
      );
    } catch {}
    this.render();
    return true;
  }

  /**
   * FIX (RUNTIME VIEWPORT / ANCHOR CONSISTENCY): Compute the visible region
   * in logical coordinates, accounting for display mode.
   *
   * - "fit" mode: the whole logical canvas is visible (with letterbox bars).
   *   So the visible region == full logical region.
   * - "cover" mode: the stage is scaled to fill the device, so one axis is
   *   cropped. The visible region is the part of the logical canvas that
   *   actually appears on screen. Edge-anchored UI (tl/tr/bl/br) needs this
   *   to land at the actual screen edge, not the logical edge (which is
   *   inside the visible area in cover mode).
   *
   * Previously the runtime used the full logical region in BOTH modes,
   * which meant cover-mode anchored objects drifted inward from the screen
   * edges when the device aspect ratio didn't match 16:9 — the
   * "anchor / pos anchor inconsistent" bug.
   */
  private getVisibleRegion(): VisibleRegion {
    return computeVisibleRegionSimple(this.displayMode, this.logicalSize, this.deviceSize);
  }

  private setupJoysticks() {
    this.runCleanup(this.activeJoystickCleanup);
    this.runCleanup(this.joystickCleanup);
    this.controlLayer.replaceChildren();
    for (const joystick of this.pkg.project.joysticks || []) {
      const size = Math.max(24, Number(joystick.size || 80));
      const knobSize = Math.min(size, Math.max(12, Number(joystick.knobSize || 30)));
      const key = String(joystick.name || joystick.id || "joy").replace(/[^a-zA-Z0-9_]/g, "_");
      const base = document.createElement("div");
      base.className = "applet-joystick";
      Object.assign(base.style, {
        position: "absolute",
        left: `${Number(joystick.x || 0) - size / 2}px`,
        top: `${Number(joystick.y || 0) - size / 2}px`,
        width: `${size}px`,
        height: `${size}px`,
        borderRadius: "50%",
        border: "2px solid rgba(255,255,255,.3)",
        background: "rgba(0,0,0,.2)",
        touchAction: "none",
        pointerEvents: "auto",
      });
      const knob = document.createElement("div");
      Object.assign(knob.style, {
        position: "absolute",
        left: `${size / 2 - knobSize / 2}px`,
        top: `${size / 2 - knobSize / 2}px`,
        width: `${knobSize}px`,
        height: `${knobSize}px`,
        borderRadius: "50%",
        background: "rgba(255,255,255,.5)",
        border: "1px solid rgba(255,255,255,.8)",
        pointerEvents: "none",
      });
      base.appendChild(knob);
      let active = false;
      const publish = (event: PointerEvent, reset = false) => {
        const rect = base.getBoundingClientRect();
        const radius = rect.width / 2;
        let dx = reset ? 0 : event.clientX - (rect.left + radius);
        let dy = reset ? 0 : event.clientY - (rect.top + radius);
        const distance = Math.hypot(dx, dy);
        if (distance > radius) {
          dx = (dx / distance) * radius;
          dy = (dy / distance) * radius;
        }
        const x = dx / radius;
        const y = dy / radius;
        knob.style.transform = `translate(${dx}px, ${dy}px)`;
        const magnitude = Math.min(1, Math.hypot(x, y));
        const angle = magnitude ? Math.atan2(y, x) * 180 / Math.PI : 0;
        for (const name of [key, String(joystick.name || key)]) {
          this.state.globals[`joystick_${name}_x`] = x;
          this.state.globals[`joystick_${name}_y`] = y;
          this.state.globals[`joystick_${name}_ang`] = angle;
          this.state.globals[`joystick_${name}_val`] = magnitude;
        }
        this.state.globals._lastJoystickName = key;
        this.state.globals._lastJoystickRawName = joystick.name || key;
        this.state.globals._lastJoystickX = x;
        this.state.globals._lastJoystickY = y;
        this.state.globals._lastJoystickAng = angle;
        this.state.globals._lastJoystickVal = magnitude;
        this.executeEvent("event_joystick", key);
      };
      // Window-level listeners (added when active) — these keep working
      // even if the finger drifts outside the small joystick base div,
      // which is the #1 cause of "joystick tak gerak on touch screen".
      const onWinMove = (event: PointerEvent) => {
        if (!active || !this.state.running) return;
        event.preventDefault();
        publish(event);
      };
      const onWinUp = (event: PointerEvent) => {
        if (!active) return;
        event.preventDefault();
        active = false;
        try { base.releasePointerCapture(event.pointerId); } catch {}
        if (this.state.running) publish(event, true);
        this.runCleanup(this.activeJoystickCleanup);
      };
      this.addTrackedListener(
        base,
        "pointerdown",
        ((event: PointerEvent) => {
          if (!this.state.running) return;
          // DO NOT stopPropagation — wrapper still needs event_screen_touch.
          // Hint pointer capture (best-effort) so the browser treats this as a drag.
          try { base.setPointerCapture(event.pointerId); } catch {}
          active = true;
          publish(event);
          // Attach window listeners — authoritative move/up source.
          const opts: AddEventListenerOptions = { passive: false };
          this.runCleanup(this.activeJoystickCleanup);
          this.addTrackedListener(window, "pointermove", onWinMove as EventListener, opts, this.activeJoystickCleanup);
          this.addTrackedListener(window, "pointerup", onWinUp as EventListener, opts, this.activeJoystickCleanup);
          this.addTrackedListener(window, "pointercancel", onWinUp as EventListener, opts, this.activeJoystickCleanup);
        }) as EventListener,
        undefined,
        this.joystickCleanup
      );
      // Element-level fallback (resilience only — window listeners do the real work).
      this.addTrackedListener(
        base,
        "pointermove",
        ((event: PointerEvent) => {
          if (!active || !this.state.running) return;
          publish(event);
        }) as EventListener,
        undefined,
        this.joystickCleanup
      );
      this.addTrackedListener(base, "pointerup", onWinUp as EventListener, undefined, this.joystickCleanup);
      this.addTrackedListener(base, "pointercancel", onWinUp as EventListener, undefined, this.joystickCleanup);
      this.controlLayer.appendChild(base);
    }
  }

  private bindInput() {
    this.runCleanup(this.inputCleanup);
    // FIX (KEY STATE PARITY — event parity vs editor):
    // The shared `scriptEngine.ts` reads keyboard state from
    // `globals._keysDown` / `_keysPressed` / `_keysReleased`
    // (scriptEngine.ts:1319 and keyState() at :2153; builtins at
    // :1807-1809 + :3708-3710). The editor (GameEngineApp.tsx:2038-2065)
    // maintains these maps AND clears `_keysPressed`/`_keysReleased` each
    // frame (:2946-2947). The previous runtime only ever set the
    // `keyboard[]` map + redundant `key_<name>` globals (which the engine
    // never reads, since the `key_` prefix is intercepted at :1319),
    // so `if g.key_w:`, `key_down("w")`, `key_pressed()`, `key_released()`
    // ALL silently returned false in exported games, AND the keydown
    // handler fired `event_key` on every auto-repeat tick.
    this.addTrackedListener(
      window,
      "keydown",
      ((event: KeyboardEvent) => {
        if (!this.state.running) return;
        const key = normalizeKey(event.key);
        const g = this.state.globals;
        // Initialise maps lazily so accidental reads before first input
        // don't throw on `.w` access.
        if (!g._keysDown) g._keysDown = {};
        g._keysDown[key] = true;
        this.state.keyboard[key] = true;
        g[`key_${key}`] = true;
        g._lastKeyName = key;
        g._lastKeyRaw = event.key; // previously missing → `g.key_raw` was always "".
        g._lastKeyType = "down";
        // Mirror editor's `!wasDown && !e.repeat` guard so `on key("down", ...)`
        // does not spam while the user holds a key (auto-repeat fires
        // event_key at ~30Hz on most OSes — every frame in some browsers).
        if (event.repeat) return;
        if (!g._keysPressed) g._keysPressed = {};
        g._keysPressed[key] = true;
        this.executeEvent("event_key");
      }) as EventListener,
      undefined,
      this.inputCleanup
    );
    this.addTrackedListener(
      window,
      "keyup",
      ((event: KeyboardEvent) => {
        if (!this.state.running) return;
        const key = normalizeKey(event.key);
        const g = this.state.globals;
        if (g._keysDown) g._keysDown[key] = false;
        this.state.keyboard[key] = false;
        g[`key_${key}`] = false;
        g._lastKeyName = key;
        g._lastKeyRaw = event.key;
        g._lastKeyType = "up";
        // Editor tracks edge-released keys (cleared each frame at :2947).
        if (!g._keysReleased) g._keysReleased = {};
        g._keysReleased[key] = true;
        this.executeEvent("event_key");
      }) as EventListener,
      undefined,
      this.inputCleanup
    );

    // FIX (TOUCHSCREEN): Multi-touch support + pointer capture.
    // Previously:
    //   - pointermove checked `event.buttons` which is unreliable on touch
    //     (some browsers report 0 even during active touch).
    //   - No pointer capture → if finger swiped off stage, events stopped.
    //   - Only one pointer tracked (last one wins).
    //
    // Now:
    //   - Track ALL active pointers in a Map (multi-touch).
    //   - setPointerCapture on pointerdown so events keep flowing even if
    //     finger leaves stage bounds.
    //   - pointermove fires for ANY active pointer (not just buttons check).
    //   - Listen on window for pointerup/cancel so release always fires.
    //
    // FIX (PER-WRAP POINTERDOWN — no more hitTest):
    //   Previously: single stage listener + manual hitTest AABB walk.
    //   hitTest didn't handle UI flag, rotation, parallax, scroll, grid →
    //   touch missed UI buttons → event_obj_touch never fired → scripts
    //   never ran.
    //   Now: per-wrap pointerdown handler (set up in render()) fires
    //   event_obj_touch directly. No hitTest needed — browser's native
    //   hit-testing respects CSS transforms, clip-paths, z-index.
    //   The stage listener is kept for BACKGROUND clicks (clicks that
    //   don't hit any wrap) — fires event_screen_touch only.

    // handlePointerDown is called from:
    //   1. Per-wrap pointerdown (in render) — targetObject = the clicked wrap's object
    //   2. Stage pointerdown (background clicks) — targetObject = null
    // It does: setPointerGlobals + activePointers tracking + event_screen_touch
    // + (if targetObject) event_obj_touch + scroll drag setup.

    const processPointerMove = (event: PointerEvent) => {
      if (!this.state.running) return;
      // Only process if THIS pointer is actively down (tracked in map).
      if (!this.activePointers.has(event.pointerId)) return;
      // Scroll drag takes priority over screen-touch during a drag.
      if (this.scrollDrag) {
        const point = this.setPointerGlobals(event, "move");
        const dir = this.scrollDrag.object.scroll?.direction ?? "both";
        const obj = this.scrollDrag.object;
        if (dir !== "vertical") {
          obj.scroll.x = this.clampScrollValue(obj, "x", this.scrollDrag.startScrollX - (point.x - this.scrollDrag.startWX));
        }
        if (dir !== "horizontal") {
          obj.scroll.y = this.clampScrollValue(obj, "y", this.scrollDrag.startScrollY - (point.y - this.scrollDrag.startWY));
        }
        return;
      }
      const point = this.setPointerGlobals(event, "move");
      // FIX (TOUCH MOVE PARITY): preserve the targetObjectId captured by
      // the original pointerdown — overwrite-from-scratch (the previous
      // runtime did `this.activePointers.set(event.pointerId, point)`)
      // dropped it, so the editor-style `on obj_touch("move", ...)` could
      // never reach its target through stage-level processPointerMove.
      const prev = this.activePointers.get(event.pointerId);
      this.activePointers.set(event.pointerId, { ...point, targetObjectId: prev?.targetObjectId ?? null });
      this.executeEvent("event_screen_touch");
      // FIX (TOUCH MOVE PARITY): Mirror editor RunPreview.tsx:1016-1025 —
      // also fire event_obj_touch with touchType="move" (set by
      // setPointerGlobals above to globals._lastTouchType="move") for the
      // object that captured the pointerdown. Editor scripts written as
      // `on obj_touch("move")` (drag / hover-aware logic) now receive
      // events in exported games. Per-wrap stopPropagation in render()
      // prevents double-firing when the pointer is over a wrap.
      if (prev?.targetObjectId) {
        const target = byId(this.state.objects, prev.targetObjectId);
        if (target) {
          this.executeEvent("event_obj_touch", target.name || "", prev.targetObjectId);
        }
      }
    };

    const processPointerUp = (event: PointerEvent) => {
      if (!this.state.running) return;
      if (!this.activePointers.has(event.pointerId)) return;
      this.scrollDrag = null;
      this.setPointerGlobals(event, "up");
      const prev = this.activePointers.get(event.pointerId);
      this.activePointers.delete(event.pointerId);
      this.state.globals.touch_count = this.activePointers.size;
      try { this.stage.releasePointerCapture(event.pointerId); } catch {}
      this.executeEvent("event_screen_touch");

      // FIX (JUMP FLY BUG — release hilang dalam APK): handlePointerDown
      // memanggil setPointerCapture ke STAGE, jadi dalam browser sebenar
      // (termasuk WebView APK) pointerup DISASAR ke stage — listener
      // pointerup per-wrap TIDAK PERNAH fire, handlePointerUp tidak
      // dipanggil, event_obj_touch_up tidak dihantar, dan pemboleh ubah
      // seperti g.jump kekal True selamanya (velocity(vy=-400) setiap
      // tick → pemain terbang tanpa henti). Ujian lalu sebab
      // dispatchEvent ujian hantar terus ke wrap (happy-dom tiada
      // retargeting capture). Kini window-level up/cancel juga menghantar
      // event per-objek menggunakan targetObjectId yang disimpan semasa
      // pointerdown — relepas SENTIASA sampai walaupun jari keluar dari
      // wrap/stage, dan berfungsi untuk multi-touch (setiap pointerId
      // disimpan berasingan). Jika per-wrap pointerup sempat fire dahulu
      // (tiada capture), handlePointerUp telah delete pointerId dari map
      // supaya guard di atas menghalang dispatch berganda.
      if (prev?.targetObjectId) {
        const target = byId(this.state.objects, prev.targetObjectId);
        if (target) {
          const touchedName = target.name || "";
          this.state.globals._eventTargetName = touchedName;
          this.state.globals._eventTargetId = target.id;
          // Dua-dua gaya skrip — editor `on obj_touch("up")`
          // (touchType="up" disuntik oleh setPointerGlobals di atas) dan
          // runtime `on touch_up:` — parity dengan handlePointerUp.
          this.executeEvent("event_obj_touch", "", target.id);
          this.executeEvent("event_obj_touch_up", "", target.id);
          const allFlat = flatten(this.state.objects);
          for (const otherObj of allFlat) {
            if (otherObj.id === target.id) continue;
            this.executeEvent("event_obj_touch", touchedName, otherObj.id);
            this.executeEvent("event_obj_touch_up", touchedName, otherObj.id);
          }
        }
      }
    };

    // Stage pointerdown — fires for BACKGROUND clicks only.
    // Per-wrap handlers (set up in render) call event.stopPropagation()
    // so this only fires when the user clicks on the stage itself (not on
    // any object). This fires event_screen_touch but NOT event_obj_touch
    // (no object was clicked).
    const processStagePointerDown = (event: PointerEvent) => {
      if (!this.state.running) return;
      try { this.stage.setPointerCapture(event.pointerId); } catch {}
      const point = this.setPointerGlobals(event, "down");
      this.activePointers.set(event.pointerId, point);
      this.state.globals.touch_count = this.activePointers.size;
      this.state.globals._lastPointerType = event.pointerType;
      this.executeEvent("event_screen_touch");
    };

    this.addTrackedListener(this.stage, "pointerdown", processStagePointerDown as EventListener, undefined, this.inputCleanup);
    this.addTrackedListener(this.stage, "pointermove", processPointerMove as EventListener, undefined, this.inputCleanup);
    // FIX: Listen on window for up/cancel — ensures release fires even if
    // finger swiped off stage bounds (common on mobile).
    this.addTrackedListener(window, "pointerup", processPointerUp as EventListener, undefined, this.inputCleanup);
    this.addTrackedListener(window, "pointercancel", processPointerUp as EventListener, undefined, this.inputCleanup);

    // FIX: Prevent default touch behaviors on the whole document so the
    // game doesn't get interrupted by browser gestures (scroll, pinch-zoom,
    // double-tap zoom, long-press menu).
    const preventTouch = (e: Event) => e.preventDefault();
    this.addTrackedListener(document, "touchstart", preventTouch, { passive: false }, this.inputCleanup);
    this.addTrackedListener(document, "touchmove", preventTouch, { passive: false }, this.inputCleanup);
    this.addTrackedListener(document, "gesturestart", preventTouch, undefined, this.inputCleanup); // Safari iOS pinch
    this.addTrackedListener(document, "contextmenu", preventTouch, undefined, this.inputCleanup); // long-press menu
  }

  /**
   * FIX (PER-WRAP POINTERDOWN): Called from render() when a per-wrap
   * pointerdown fires. Does the full touch flow:
   *   1. setPointerGlobals (touchdownX/Y, multi-touch tracking)
   *   2. event_screen_touch (fires on ALL objects — "screen was touched")
   *   3. event_obj_touch (fires on the touched object + ALL OTHER objects
   *      that have a script with targetName matching the touched object's name)
   *   4. Scroll drag setup if the object is a scroll container
   *
   * The "targetName matching" is CRITICAL for games like user's "Mario 2d"
   * where the script lives on PARENT "Node 1" but targets CHILD "Node 1.left"
   * by name: `on obj_touch("down", "Node 1.left")`. Previously only the
   * touched object's own scripts fired — parent's script never fired.
   *
   * This matches the editor's executeScripts behavior where ALL objects'
   * event_obj_touch handlers are invoked with the touched object's id as
   * the target, and each handler's targetName filter decides whether to run.
   */
  private handlePointerDown(event: any, targetObject: any) {
    // stopPropagation so the stage-level handler doesn't ALSO fire
    // (which would double-fire event_screen_touch).
    try { event.stopPropagation(); } catch {}
    try { event.preventDefault(); } catch {}

    // Capture so we get move/up even if finger leaves the wrap.
    try { this.stage.setPointerCapture(event.pointerId); } catch {}

    const point = this.setPointerGlobals(event, "down");
    // FIX (TOUCH MOVE PARITY): remember which object received the down so
    // pointermove can fire `event_obj_touch "move"` on that same object.
    this.activePointers.set(event.pointerId, { ...point, targetObjectId: targetObject?.id ?? null });
    this.state.globals.touch_count = this.activePointers.size;
    this.state.globals._lastPointerType = event.pointerType;

    // Set event target globals (so scripts can read g._eventTargetName etc.)
    if (targetObject) {
      this.state.globals._eventTargetName = targetObject.name || "";
      this.state.globals._eventTargetId = targetObject.id;
    }

    // Fire event_screen_touch (fires on ALL objects — "screen was touched").
    this.executeEvent("event_screen_touch");

    // FIX (TARGETNAME MATCHING): Fire event_obj_touch on:
    //   1. The touched object itself — pass targetName="" (empty) so ALL
    //      scripts fire (both with + without targetName).
    //   2. ALL OTHER objects — pass targetName=touchedName so ONLY scripts
    //      WITH targetName matching fire. Scripts WITHOUT targetName are
    //      skipped (they should only fire on the directly-touched object).
    if (targetObject) {
      // Fire on the touched object — empty targetName → all scripts fire
      this.executeEvent("event_obj_touch", "", targetObject.id);
      // ALSO fire on ALL OTHER objects — pass touched name as targetName so
      // only scripts WITH targetName matching fire (scriptEngine filters).
      const touchedName = targetObject.name || "";
      const allFlat = flatten(this.state.objects);
      for (const otherObj of allFlat) {
        if (otherObj.id === targetObject.id) continue;
        this.executeEvent("event_obj_touch", touchedName, otherObj.id);
      }
    }

    // SCROLL drag-to-scroll: if the touched object (or an ancestor) is a
    // scroll container with dragScroll enabled, start a scroll drag.
    if (targetObject) {
      const scrollObj = this.findScrollAncestor(targetObject);
      if (scrollObj && scrollObj.scroll?.dragScroll !== false) {
        this.scrollDrag = {
          object: scrollObj,
          startWX: point.x,
          startWY: point.y,
          startScrollX: Number(scrollObj.scroll.x || 0),
          startScrollY: Number(scrollObj.scroll.y || 0),
        };
      }
    }
  }

  /**
   * FIX (TOUCH UP): Called from render() when a per-wrap pointerup fires.
   * Fires event_obj_touch_up on the released object + ALL OTHER objects
   * with targetName matching (same as handlePointerDown).
   */
  private handlePointerUp(event: any, targetObject: any) {
    try { event.stopPropagation(); } catch {}
    try { event.preventDefault(); } catch {}

    // Update pointer globals (touchupX/Y)
    this.setPointerGlobals(event, "up");
    this.activePointers.delete(event.pointerId);
    this.state.globals.touch_count = this.activePointers.size;

    // Set event target globals
    if (targetObject) {
      this.state.globals._eventTargetName = targetObject.name || "";
      this.state.globals._eventTargetId = targetObject.id;
    }

    // Fire event_screen_touch (screen-level release)
    this.executeEvent("event_screen_touch");

    // FIX (TARGETNAME MATCHING): Fire event_obj_touch_up on the released
    // object (empty targetName → all scripts fire) + ALL OTHER objects
    // with targetName matching (same as handlePointerDown).
    if (targetObject) {
      const touchedName = targetObject.name || "";
      // FIX (TOUCH UP PARITY): Editor RunPreview.tsx:1036 fires
      // `event_obj_touch` with touchType="up" (set via `_lastTouchType`
      // by the setPointerGlobals(event, "up") call above), matching
      // editor UI scripts written as `on obj_touch("up")` /
      // `on touch("up")`. The previous runtime dispatched only the
      // separate `event_obj_touch_up` which fires only `on touch_up:`
      // alias (scriptEngine.ts:884-885) — not what the editor UI
      // generates. Now we fire BOTH so:
      //   - editor-style scripts (`on obj_touch("up", ...)`) fire
      //   - runtime-style scripts (`on touch_up:`) keep working
      this.executeEvent("event_obj_touch", "", targetObject.id);
      this.executeEvent("event_obj_touch_up", "", targetObject.id);
      const allFlat = flatten(this.state.objects);
      for (const otherObj of allFlat) {
        if (otherObj.id === targetObject.id) continue;
        this.executeEvent("event_obj_touch", touchedName, otherObj.id);
        this.executeEvent("event_obj_touch_up", touchedName, otherObj.id);
      }
    }

    try { this.stage.releasePointerCapture(event.pointerId); } catch {}
  }

  private setPointerGlobals(event: PointerEvent, type: "down" | "move" | "up") {
    const rect = this.stage.getBoundingClientRect();
    const g = this.state.globals;
    // Screen-space position (canvas-local, center origin) — matches editor.
    const screenX = ((event.clientX - rect.left) / rect.width) * this.logicalSize.w - this.logicalSize.w / 2;
    const screenY = ((event.clientY - rect.top) / rect.height) * this.logicalSize.h - this.logicalSize.h / 2;
    // World-space position (camera applied).
    const x = screenX + (this.state.camera.x || 0);
    const y = screenY + (this.state.camera.y || 0);

    const prefix = type === "down" ? "touchdown" : type === "move" ? "touchmove" : "touchup";

    // MULTI-TOUCH: track EVERY active finger in g._touches keyed by
    // pointerId. Scripts can read a SPECIFIC finger's position via
    // g._touches[g.joy_tid].x — no more "joystick jumps to the last finger"
    // bug. touch_id = pointerId of THIS event; touch_count = active fingers.
    if (!g._touches || typeof g._touches !== "object") g._touches = {};
    const pid = event.pointerId;
    if (type === "down") {
      g._touches[pid] = { x, y, screen_x: screenX, screen_y: screenY };
    } else if (type === "move") {
      if (g._touches[pid]) g._touches[pid] = { x, y, screen_x: screenX, screen_y: screenY };
    } else if (type === "up") {
      delete g._touches[pid];
    }
    // IMPORTANT: set BOTH g.touch_id (what scripts read via g.touch_id) and
    // g._currentTouchId (a fallback). The script engine's "g.X" path returns
    // ctx.globals[X] directly, so g.touch_id MUST be set here or the per-finger
    // guard `g.touch_id != g.joy_tid` breaks (both undefined → false → all
    // active joysticks follow every move event).
    g.touch_id = pid;
    g._currentTouchId = pid;
    g.touch_count = Object.keys(g._touches).length;

    // FIX (TOUCH GLOBALS MISSING): the export runtime only set a handful of
    // touch globals, so scripts reading g.touchdown_x / g.touchdelta_x (as
    // documented in the Scripting Guide) always got 0/undefined in exported
    // games. Now the full set matches the editor's updateTouchGlobals.
    g[`${prefix}_x`] = x;
    g[`${prefix}_y`] = y;
    g[`${prefix}_screen_x`] = screenX;
    g[`${prefix}_screen_y`] = screenY;
    g._lastTouchX = x;
    g._lastTouchY = y;
    g._lastTouchScreenX = screenX;
    g._lastTouchScreenY = screenY;
    g._lastTouchType = type;

    if (type === "down") {
      g.last_touch_x = x;
      g.last_touch_y = y;
      g.last_touch_screen_x = screenX;
      g.last_touch_screen_y = screenY;
      g._touchdownX = x;
      g._touchdownY = y;
      g._touchdownScreenX = screenX;
      g._touchdownScreenY = screenY;
    } else if (type === "move") {
      g.touchdelta_x = x - Number(g.last_touch_x ?? x);
      g.touchdelta_y = y - Number(g.last_touch_y ?? y);
      g.touchdelta_screen_x = screenX - Number(g.last_touch_screen_x ?? screenX);
      g.touchdelta_screen_y = screenY - Number(g.last_touch_screen_y ?? screenY);
      g.last_touch_x = x;
      g.last_touch_y = y;
      g.last_touch_screen_x = screenX;
      g.last_touch_screen_y = screenY;
    }
    return { x, y };
  }

  /**
   * FIX (HITTEST PARITY): Mirror editor's per-object DOM hit-testing.
   *
   * Previously: simple recursive AABB walk that composed parent.x + child.x
   * additively (ignoring rot/ui/parallax/scroll/grid/anchor). This worked for
   * simple non-UI scenes but failed for:
   *   - UI objects (transform.ui:true or anchor!="free"): these live in SCREEN
   *     coords, not WORLD coords. Camera offset was wrongly applied to them.
   *   - Children of parallax containers: camera factor was ignored.
   *   - Children of scroll containers: scroll offset was ignored.
   *   - Children of grid containers: cell layout offset was ignored.
   *
   * Now: reuse flattenWithWorldTransform (same as render) to get the EXACT
   * world position of every object. Convert touch point to SCREEN coords
   * (undo setPointerGlobals' world conversion) and compare against object's
   * SCREEN position (which matches what the user SEES on screen).
   *
   * Returns the topmost (highest z-index) hit, with z-index resolved using
   * the same logic as render() so ordering matches what the user SEES.
   */
  private hitTest(worldX: number, worldY: number) {
    if (!this.state.objects || this.state.objects.length === 0) return null;

    // Use the same flatten + parallax helpers as render() so positions match
    // exactly what the user sees on screen.
    const flatAll = flattenWithWorldTransform(this.state.objects);
    const hiddenObjectIds = collectHiddenObjectIds(this.state.objects);
    const parallaxMap = computeParallaxFactors(this.state.objects);
    const cam = this.state.camera;
    const shakeX = Number(cam._shakeOffsetX || 0);
    const shakeY = Number(cam._shakeOffsetY || 0);

    // Touch point passed in (worldX, worldY) is in WORLD coords (screen + cam.x).
    // setPointerGlobals does: worldX = screenX + cam.x
    // So touch screen position (center-origin, no camera) = worldX - cam.x
    const touchScreenX = worldX - cam.x;
    const touchScreenY = worldY - cam.y;

    let hit: any = null;
    let bestZ = -Infinity;

    for (const item of flatAll) {
      const obj = item.obj;
      const transform = obj.transform || {};
      // Hidden parents suppress their full subtree in the same way as render().
      if (hiddenObjectIds.has(obj.id)) continue;

      const wx = item.worldX;
      const wy = item.worldY;
      const isUi = !!item.isUI;
      const parallaxF = parallaxMap.get(obj.id) || { x: 1, y: 1 };
      const width = Math.abs(Number(transform.sX || 50));
      const height = Math.abs(Number(transform.sY || 50));

      // Z-index resolution — match render() exactly so hit-testing respects
      // what the user sees (topmost visible wins).
      const zVal = transform.z;
      let zResolved: number;
      const isChild = item.depth > 0;
      const depth = item.depth;
      if (isUi) {
        if (typeof zVal === "number" && Number.isFinite(zVal)) {
          zResolved = zVal;
        } else {
          zResolved = 500 + (isChild ? depth : 0);
        }
      } else {
        if (typeof zVal === "number" && Number.isFinite(zVal) && zVal !== 0) {
          zResolved = zVal;
        } else {
          zResolved = isChild ? depth : 0;
        }
      }

      // Object's SCREEN position (center-origin, no logicalW/2 offset since
      // we're comparing in screen-coord which already has center origin).
      //   - UI:    screenPos = wx (UI doesn't get camera offset)
      //   - non-UI: screenPos = wx - cam.x * parallaxF - shake
      // This matches render() formula `logicalW/2 + ...` (we omit the
      // logicalW/2 + ... because we compare in center-origin coords).
      let objScreenX: number, objScreenY: number;
      if (isUi) {
        objScreenX = wx;
        objScreenY = wy;
      } else {
        objScreenX = wx - cam.x * parallaxF.x - shakeX;
        objScreenY = wy - cam.y * parallaxF.y - shakeY;
      }

      // AABB check in screen coords.
      if (touchScreenX >= objScreenX - width / 2 &&
          touchScreenX <= objScreenX + width / 2 &&
          touchScreenY >= objScreenY - height / 2 &&
          touchScreenY <= objScreenY + height / 2 &&
          zResolved >= bestZ) {
        hit = obj;
        bestZ = zResolved;
      }
    }

    return hit;
  }

  /** Walk up the parent chain to find the nearest scroll container. */
  private findScrollAncestor(object: any): any {
    let current = object;
    const visited = new Set<string>();
    while (current) {
      if (current.type === "scroll" && current.scroll) return current;
      if (!current.parentId || visited.has(current.id)) return null;
      visited.add(current.id);
      current = byId(this.state.objects, current.parentId);
    }
    return null;
  }

  /** Clamp a scroll offset to [0, maxScroll] along one axis. */
  private clampScrollValue(obj: any, axis: "x" | "y", value: number): number {
    const sc = obj.scroll || {};
    const viewport = Math.abs(Number(obj.transform?.[axis === "x" ? "sX" : "sY"] ?? 0));
    let content = Number(axis === "x" ? sc.contentW : sc.contentH);
    if (!content || content <= 0) {
      const { w, h } = this.measureScrollContent(obj);
      content = axis === "x" ? w : h;
    }
    const maxScroll = Math.max(0, content - viewport);
    return Math.max(0, Math.min(maxScroll, value));
  }

  /** Auto-measure a scroll object's content bounds from its children. */
  private measureScrollContent(object: any): { w: number; h: number } {
    const sc = object.scroll || {};
    let w = Number(sc.contentW || 0);
    let h = Number(sc.contentH || 0);
    let minX = 0, minY = 0, maxX = 0, maxY = 0;
    const walk = (o: any, ox: number, oy: number) => {
      const t = o.transform || {};
      const x = ox + Number(t.x || 0);
      const y = oy + Number(t.y || 0);
      const hw = Math.abs(Number(t.sX ?? 50)) / 2;
      const hh = Math.abs(Number(t.sY ?? 50)) / 2;
      minX = Math.min(minX, x - hw); maxX = Math.max(maxX, x + hw);
      minY = Math.min(minY, y - hh); maxY = Math.max(maxY, y + hh);

      // FIX (GRID IN SCROLL): a grid CHILD lays its children out in cells
      // (matching renderObject), not stacked at its own position.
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

  /** Render the scrollbar (track + thumb, image or color) for a scroll object. */
  private renderScrollbar(object: any, host: HTMLElement, width: number, height: number) {
    const sb = object.scroll?.scrollbar || {};
    const show = sb.show ?? "auto";
    if (show === "never") return;
    const thickness = Math.max(4, Number(sb.thickness || 8));
    const margin = Math.max(0, Number(sb.margin || 2));
    const color = sb.color || "#ffffff";
    const opacity = Math.max(0, Math.min(1, Number(sb.opacity ?? 0.6)));
    const thumbMin = Math.max(8, Number(sb.thumbMin || 24));
    const { w: contentW, h: contentH } = this.measureScrollContent(object);
    const dir = object.scroll?.direction ?? "both";
    const allowX = dir !== "vertical";
    const allowY = dir !== "horizontal";
    const showX = allowX && contentW > width;
    const showY = allowY && contentH > height;
    if (show === "auto" && !showX && !showY) return;

    const makeBar = (vertical: boolean) => {
      const viewportLen = vertical ? height : width;
      const contentLen = vertical ? contentH : contentW;
      const scrollVal = vertical ? Number(object.scroll?.y || 0) : Number(object.scroll?.x || 0);
      const maxScroll = Math.max(0, contentLen - viewportLen);
      const trackLen = viewportLen - margin * 2;
      const thumbLen = Math.max(thumbMin, Math.min(trackLen, viewportLen * (viewportLen / Math.max(contentLen, 1))));
      const thumbPos = maxScroll > 0 ? (scrollVal / maxScroll) * (trackLen - thumbLen) : 0;

      const track = document.createElement("div");
      track.style.position = "absolute";
      track.style.opacity = String(opacity);
      if (sb.trackImage) {
        track.style.backgroundImage = `url("${String(sb.trackImage).replace(/"/g, '\\"')}")`;
        track.style.backgroundSize = "100% 100%";
        track.style.backgroundRepeat = "no-repeat";
      } else {
        track.style.background = color;
      }
      const thumb = document.createElement("div");
      thumb.style.position = "absolute";
      if (sb.thumbImage) {
        thumb.style.backgroundImage = `url("${String(sb.thumbImage).replace(/"/g, '\\"')}")`;
        thumb.style.backgroundSize = "100% 100%";
        thumb.style.backgroundRepeat = "no-repeat";
      } else {
        thumb.style.background = color;
        thumb.style.opacity = String(Math.min(1, opacity + 0.25));
      }

      if (vertical) {
        track.style.right = `${margin}px`;
        track.style.top = `${-height / 2 + margin}px`;
        track.style.width = `${thickness}px`;
        track.style.height = `${trackLen}px`;
        thumb.style.left = "0";
        thumb.style.top = `${thumbPos}px`;
        thumb.style.width = `${thickness}px`;
        thumb.style.height = `${thumbLen}px`;
      } else {
        track.style.bottom = `${margin}px`;
        track.style.left = `${-width / 2 + margin}px`;
        track.style.height = `${thickness}px`;
        track.style.width = `${trackLen}px`;
        thumb.style.top = "0";
        thumb.style.left = `${thumbPos}px`;
        thumb.style.height = `${thickness}px`;
        thumb.style.width = `${thumbLen}px`;
      }
      track.appendChild(thumb);
      host.appendChild(track);
    };

    if (showY || (show === "always" && allowY)) makeBar(true);
    if (showX || (show === "always" && allowX)) makeBar(false);
  }

  private tick(time: number) {
    if (!this.state.running) return;
    // PHASE-1 PR5 — the frame body is orchestrated by the shared kernel's
    // `runTick` (@/lib/runtime-core/loop.ts). It owns the FPS cap (1ms
    // tolerance, matching GameEngineApp.tsx:2604-2619), the dt clamp
    // [1/120, 1/15], fixedDt, anchor baking, key-edge reset, pending
    // script-task resume, `event_tick`, stream queue/merge, animations,
    // physics, typewriters, created-object handling, remove-destroyed,
    // and render. The shell only supplies step callbacks that call its
    // own DOM-facing methods. Previously this entire body was duplicated
    // inline here (and in GameEngineApp.tsx) — the kernel is now the
    // single source of truth, verified by `tick-parity.test.ts`.
    try {
      runTick(this.loopCtx as any, this.services, this.stepOps(), time);
    } catch (err) {
      // Log but don't kill the loop (runTick also catches internally;
      // this is belt-and-braces).
      this.log(`tick error: ${err instanceof Error ? err.message : String(err)}`, "error");
    } finally {
      // Only reschedule while the game is still running — prevents zombie
      // loops if stop() ran inside runTick() or an event callback.
      if (this.state.running && !this.stopped) {
        this.frame = requestAnimationFrame((nextTime) => this.tick(nextTime));
      } else {
        this.frame = 0;
      }
    }
  }

  /**
   * PHASE-1 PR5 + PHASE-2 (loop unification) — step callbacks for
   * `runTick`. Every per-frame sub-system delegates to THE SAME shared
   * runtime-core module the editor uses (`animations.ts`,
   * `typewriters.ts`, `collisionEvents.ts`, `physicsStep.ts`,
   * `streamQueue.ts`, `createdObjects.ts`). The shell only supplies
   * host-specific wiring: its event dispatcher, package data and the
   * DOM-facing render/visible-region callbacks.
   */
  private stepOps() {
    const project = (this.pkg as any).project || {};
    const resolveScene = (name: string) => {
      const resolved = resolveRuntimeSceneReference(this.state.scenes as any, name);
      return resolved.ok ? { ok: true as const, scene: resolved.scene } : { ok: false as const, reason: resolved.reason };
    };
    return {
      processPendingScriptTasks: (time: number) => this.processPendingScriptTasks(time),
      executeEventTick: () => this.executeEvent("event_tick"),
      processStreamQueue: () =>
        processStreamQueueInState(
          this.state,
          resolveScene,
          // All scenes/assets are embedded as data URLs → instant progress.
          () => 1,
          (eventName: string) => this.executeEvent(eventName),
          (msg: string) => this.log(msg, "error")
        ),
      processStreamMerges: () =>
        processStreamMergesInState(
          this.state,
          resolveScene,
          (eventType: string, targetObjectId?: string) => this.executeEvent(eventType, undefined, targetObjectId),
          (msg: string) => this.log(msg, "error")
        ),
      advanceAnimations: (time: number) =>
        advanceAnimationsInState(
          this.state,
          project.animationClips || [],
          project.assets || [],
          time,
          (info) => this.executeEvent("event_animation_finish", undefined, info.objId)
        ),
      // FIX (PARITY BUG): Pass `time` ke applyPhysics supaya camera + camera shake
      // guna kernel's rAF timestamp (bukan performance.now() yang berbeza).
      applyPhysics: (dt: number, time?: number) =>
        applyPhysicsStep(
          this.state,
          dt,
          time ?? performance.now(),
          (eventType: string, targetObjectId?: string, targetName?: string) =>
            this.executeEvent(eventType, targetName, targetObjectId)
        ),
      processTypewriters: (time: number) => {
        (this.state as any)._playSound = (id: string) => this.playSound(id, 1);
        processTypewritersInState(this.state, time);
      },
      processCreatedObjects: () =>
        processCreatedObjectsInState(
          this.state,
          (eventType: string, targetObjectId?: string) => this.executeEvent(eventType, undefined, targetObjectId)
        ),
      render: () => this.render(),
      getVisibleRegion: () => this.getVisibleRegion(),
    };
  }

  // PHASE-2 (loop unification): the shell's private copies of
  // processTypewriters / processCreatedObjects / advanceAnimations /
  // applyPhysics / processStreamQueue / processStreamMerges were DELETED —
  // they now live once in runtime-core/ and are wired via stepOps() above.
  // The host keeps only host-specific glue: executeEvent, applyPendingScene,
  // processPendingScriptTasks, render, audio, input, DOM.

  private processPendingScriptTasks(time: number) {
    // PHASE-1 PR2: resume bytecode yields through the shared kernel. Same
    // code path that the editor's `useScriptRunner` will use post-wiring.
    resumeScriptTasks(
      this.scriptTasks,
      time,
      execBuiltinCall,
      (target: string) => {
        this.state.pendingSceneRef = target;
      },
      (msg: string) => this.log(msg, "error")
    );
  }

  private getProgram(script: any): CachedProgram | null {
    // PHASE-1 PR2: delegate to the shared kernel's program cache so the
    // editor (`useScriptRunner.compileCache`) and this shell hit the
    // exact same parse/extract/compile pipeline. After PR3 lands, both
    // sides will share this code path and any built-in execution
    // optimisation lands in one place.
    return getOrCompileProgram(this.programCache, script);
  }

  private fireUIEvent(
    eventType: "event_ui_change" | "event_ui_submit" | "event_ui_focus" | "event_ui_blur",
    controlObj: any,
    value?: string | boolean,
  ) {
    this.state.globals._eventTargetName = controlObj.name;
    this.state.globals._eventTargetId = controlObj.id;
    this.state.globals.event_target_name = controlObj.name;
    this.state.globals.event_target_id = controlObj.id;
    this.state.globals.ui_event_value = value ?? controlObj.uiControl?.value ?? null;
    // Pass 1: unnamed handlers on the control itself (and its script-only children)
    this.executeEvent(eventType, undefined, controlObj.id);
    // Pass 2: named handlers (`on ui_change("control_name"):`) anywhere
    this.executeEvent(eventType, controlObj.name, undefined);
  }

  private executeEvent(eventType: string, targetName?: string, targetObjectId?: string) {
    // PHASE-1 PR2: dispatch through shared kernel (executed by the same
    // `executeEventDispatch` function the editor preview uses after it
    // wires the React shell into `@/lib/runtime-core` too). This is the
    // SINGLE point at which "what exec/run means" lives; both surfaces
    // pin to byte-equivalent behavior.
    const project = (this.pkg as any).project || {};
    executeEventDispatch(
      this.state,
      this.programCache,
      this.services,
      {
        assets: project.assets || [],
        animationClips: project.animationClips || [],
        scenes: (this.state.scenes as any[]).map((s) => ({ id: s.id, name: s.name })),
      },
      this.scriptTasks,
      {
        // Post-event lifecycle hooks — host-specific because they call
        // back into the host's DOM/audio registry. The kernel itself
        // remains pure. processCreatedObjects uses the SHARED runtime-core
        // implementation (drain-and-clear → can never double-fire).
        processCreatedObjects: () =>
          processCreatedObjectsInState(
            this.state,
            (eventType: string, targetObjectId?: string) => this.executeEvent(eventType, undefined, targetObjectId)
          ),
        applyPendingScene: () => this.applyPendingScene(),
      },
      (yields) => this.scriptTasks.push(...yields),
      eventType,
      targetName,
      targetObjectId
    );
  }

  private applyPendingScene() {
    // PHASE-1 PR2: route scene-transition through the shared kernel.
    // After PR3 lands, the editor's `applyPendingRuntimeSceneLoad` is
    // replaced by the same function — eliminating the class of bugs
    // where one side fires `event_scene_exit` before scripts finish
    // mutating state and the other doesn't.
    if (this.state.pendingSceneRef) {
      coreApplyPendingScene(
        this.state,
        this.services,
        {
          executeEvent: (eventType, targetName, targetObjectId) =>
            this.executeEvent(eventType, targetName, targetObjectId),
          render: () => this.render(),
        }
      );
    }
  }

  // PHASE-2 (loop unification): processStreamQueue / processStreamMerges
  // now live once in runtime-core/streamQueue.ts (wired via stepOps()).
  // The standalone host passes a `() => 1` preloader because every scene
  // and asset is embedded in the package as a data URL.

  private playSound(id: string, volume: number) {
    // Resolve by exact asset ID/name first, then case-insensitive file name
    // with or without extension (same convention as text_write(sound="blip")).
    const wanted = String(id || "").trim();
    const lower = wanted.toLowerCase();
    const bare = (s: string) => s.replace(/\\.[^/.]+$/, "").toLowerCase();
    const asset = (this.pkg.project.assets || []).find((entry: any) =>
      String(entry.id || "") === wanted ||
      String(entry.name || "").toLowerCase() === lower ||
      bare(String(entry.name || "")) === bare(wanted)
    );
    if (!asset?.url) return;
    const sound = new Audio(asset.url);
    sound.volume = Math.max(0, Math.min(1, Number(volume) || 1));
    sound.play().catch(() => {});
    const list = this.audio.get(wanted) || [];
    list.push(sound);
    this.audio.set(wanted, list);
    sound.addEventListener("ended", () => this.audio.set(wanted, (this.audio.get(wanted) || []).filter((entry) => entry !== sound)));
  }

  private stopSound(id: string) {
    for (const sound of this.audio.get(id) || []) {
      sound.pause();
      sound.currentTime = 0;
    }
    this.audio.delete(id);
  }

  private log(message: string, type = "log") {
    console[type === "error" ? "error" : "log"]("[Applet Game]", message);
    // FIX (CRITICAL): Show ALL messages (say/print/log), not just errors.
    // Previously `type === "error" ? message : ""` cleared the message div
    // for non-error types, so say() and print() messages vanished instantly.
    // Now: say/print/log display their message; error overwrites with red.
    // Messages auto-clear after 3 seconds (matching editor behavior).
    if (message) {
      this.messages.textContent = message;
      // FIX (BLACK OVERLAY): tunjuk hanya bila ADA mesej — pil hitam kecil
      // di atas, bukan lapisan gelap kekal. Sama seperti editor (tiada
      // overlay bila tiada output).
      this.messages.style.display = "block";
      this.messages.style.color = type === "error" ? "#fecaca" : "#fecaca";
      clearTimeout(this._msgTimer);
      this._msgTimer = setTimeout(() => {
        this._msgTimer = 0;
        if (!this.state.running) return;
        this.messages.textContent = "";
        this.messages.style.display = "none";
      }, 5000) as any;
    } else if (type === "error") {
      this.messages.textContent = "";
      this.messages.style.display = "none";
    }
  }
  private _msgTimer: any = 0;

  private render() {
    const logicalW = this.logicalSize.w;
    const logicalH = this.logicalSize.h;
    const cam = this.state.camera;
    const shakeX = Number(cam._shakeOffsetX || 0);
    const shakeY = Number(cam._shakeOffsetY || 0);

    // ===================================================================
    // ARCHITECTURE FIX (PLAY ≠ EDITOR — single source of truth):
    // -------------------------------------------------------------------
    // Previously this render() used a RECURSIVE approach: each object
    // rendered its own wrapper, then called renderObject(child, wrap, ...)
    // to render children INSIDE that wrapper (nested DOM). The wrapper had
    // isolation:isolate + z-index, creating a stacking context. This is the
    // "Roblox-style Clip groups" pattern.
    //
    // The EDITOR's RunPreview.tsx uses a FLAT approach: it calls
    // flattenWithWorldTransform() to produce a flat array of {obj, worldX,
    // worldY, worldRot, depth, isUI}, then renders each item as a SIBLING
    // in the world layer (NOT nested inside its parent's wrapper). Each
    // item has its own clip-path computed by walking the parent chain.
    //
    // This divergence was the root cause of "Play ≠ editor preview":
    //   - Visibility used to differ by renderer: the editor canvas and
    //     Transform.visible docs hide a full subtree, while flattened Run/Play
    //     renderers could still draw descendants of a hidden parent.
    //   - When a parent was type=clip with a clip-path, the runtime nested
    //     children inside the clipped wrapper, hiding them. Editor's flat
    //     siblings each had their own clip-path computed per-object.
    //   - Stacking context isolation trapped children behind parent z-index
    //     in runtime, but editor's flat siblings could escape freely.
    //
    // FIX: Refactor runtime to mirror editor's flat approach EXACTLY.
    // We use the same flattenWithWorldTransform + computeParallaxFactors
    // helpers, compute per-object clip-path by walking the parentId chain,
    // and render each item as a sibling (not nested) in the world layer.
    // This eliminates ALL structural divergences between editor Run and
    // published-game Play.
    // ===================================================================
    const objects = this.state.objects;
    // PERF: flatten + parallax maps computed once per render (not per object).
    const flatAll = flattenWithWorldTransform(objects);
    // PHYSICS INTERPOLATION — same contract as the editor's RunPreview:
    // physics-owned bodies carry _renderT (blended prev→curr display
    // transform, stamped by the Box2D world every frame). Apply the blend
    // DELTA to the flattened world coords so published games move smoothly
    // on 90/120/144 Hz displays too (fixes the 1-2 px render-step vibration).
    // Hit-testing below keeps authoritative coords (input ≠ display).
    // v1.5.11: anak mewarisi delta adunan MOYANGNYA juga (dahulu deltanya
    // sendiri sahaja → tayar anak mendahului badan kereta sebanyak v·dt).
    applyRenderInterpolation(flatAll);
    const hiddenObjectIds = collectHiddenObjectIds(objects);
    const parallaxMap = computeParallaxFactors(objects);
    const objById = new Map<string, any>();
    const flatById = new Map<string, any>();
    for (const item of flatAll) {
      objById.set(item.obj.id, item.obj);
      flatById.set(item.obj.id, item);
    }

    // Compute the nearest ancestor clip in the child's local frame. This is
    // shared with editor Run so rotated clips/children publish the same shape.
    const computeClipPath = (item: any): string | undefined => {
      const child = item.obj;
      let cursor: any = child;
      const visited = new Set<string>();
      let clipAncestor: any = null;
      while (cursor && !visited.has(cursor.id)) {
        visited.add(cursor.id);
        if (cursor.id !== child.id && (cursor.type === "clip" || cursor.clipShape !== undefined || cursor.type === "scroll")) {
          clipAncestor = cursor;
          break;
        }
        cursor = cursor.parentId ? objById.get(cursor.parentId) : undefined;
      }
      if (!clipAncestor) return undefined;
      const ancestorEntry = flatById.get(clipAncestor.id);
      if (!ancestorEntry) return undefined;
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
        {
          x: ancestorEntry.worldX,
          y: ancestorEntry.worldY,
          rotation: ancestorEntry.worldRot,
          width: clipWidth,
          height: clipHeight,
        },
        {
          x: item.worldX,
          y: item.worldY,
          rotation: item.worldRot,
          width: Math.abs(Number(child.transform?.sX || 50)) || 50,
          height: Math.abs(Number(child.transform?.sY || 50)) || 50,
        },
      );
    };

    // Sort flat items for deterministic paint order:
    //   - Editor's RunPreview renders root + children in two separate loops.
    //     Root loop is in `runObjects.map(...)` insertion order, child loop
    //     is in `flatChildren.map(...)` flatten order. Both preserve
    //     z-index via CSS — they don't sort by z; they rely on DOM order +
    //     CSS zIndex for stacking.
    //   - For runtime determinism (no React key reconciliation), we sort by
    //     (z, id) so equal-z items render in stable order. The CSS zIndex
    //     still wins over DOM order.
    // However: GRID children's array order IS the layout order — we must
    // NOT re-sort them. Editor's flattenWithWorldTransform preserves the
    // array order for grid children, so we just preserve flatAll's order
    // and only sort non-grid children.
    //
    // Simplification: we just render in flatAll order (which already
    // preserves parent's children array order). DOM order + CSS zIndex
    // gives us correct stacking. Matches editor's behavior.
    const orderedItems = flatAll;

    const tilemapSeen = new Set<string>();
    const uiSeen = new Set<string>();
    const keptWraps = new Set<Element>();
    for (const item of orderedItems) {
      const object = item.obj;
      const rawTransform = object.transform || {};
      // VISIBILITY: a hidden object and every descendant are omitted from
      // rendering; physics and scripts continue to run.
      if (hiddenObjectIds.has(object.id)) continue;

      const wx = item.worldX;
      const wy = item.worldY;
      const wr = item.worldRot;
      const depth = item.depth;
      const isChild = depth > 0;
      const isUi = !!item.isUI;
      const parallaxF = parallaxMap.get(object.id) || { x: 1, y: 1 };

      // Position: world to screen. UI ignores camera + shake.
      // FIX (CAMERA SHAKE SIGN): matches editor's `-shakeX` (was `+shakeX`).
      const screenX = isUi
        ? logicalW / 2 + wx
        : logicalW / 2 + wx - cam.x * parallaxF.x - shakeX;
      const screenY = isUi
        ? logicalH / 2 + wy
        : logicalH / 2 + wy - cam.y * parallaxF.y - shakeY;

      const width = Math.abs(Number(rawTransform.sX || 50));
      const height = Math.abs(Number(rawTransform.sY || 50));
      const sprite = (object.components || []).find((c: any) => c.type === "sprite");
      const text = (object.components || []).find((c: any) => c.type === "text");
      const objOpacity = Math.max(0, Math.min(1, Number(rawTransform.opacity ?? 1)));

      // Wrapper — zero-size stacking-context container at screen position.
      // Editor uses absolute + marginLeft/-marginTop for centering. We use
      // the same pattern so positions match exactly.
      // Reuse existing wrapper/control nodes for UI controls so focused inputs
      // are never detached or blurred during continuous frame renders.
      const ui = object.uiControl;
      const uiOptionsKey = ui
        ? JSON.stringify([
            ui.kind,
            String(ui.label || ""),
            Array.isArray(ui.options) ? ui.options.map((o: any) => [String(o.value), String(o.label)]) : [],
          ])
        : "";
      let cachedUi = ui ? this.uiControlCache.get(object.id) : undefined;
      const reusedUiWrap = !!(cachedUi && cachedUi.kind === ui.kind && cachedUi.optionsKey === uiOptionsKey);
      if (reusedUiWrap && cachedUi) {
        cachedUi.currentObj = object;
        cachedUi.currentUi = ui;
        for (const ch of Array.from(cachedUi.wrap.children)) {
          if (ch !== cachedUi.control) ch.remove();
        }
      } else {
        cachedUi = undefined;
      }
      const wrap = reusedUiWrap ? this.uiControlCache.get(object.id)!.wrap : document.createElement("div");
      if (!reusedUiWrap) wrap.className = "applet-group";
      wrap.style.position = "absolute";
      wrap.style.left = `${screenX}px`;
      wrap.style.top = `${screenY}px`;
      wrap.style.width = `${width}px`;
      wrap.style.height = `${height}px`;
      wrap.style.marginLeft = `${-width / 2}px`;
      wrap.style.marginTop = `${-height / 2}px`;
      wrap.style.display = "flex";
      wrap.style.alignItems = "center";
      wrap.style.justifyContent = "center";
      wrap.style.transform = `scale(${Number(rawTransform.sX || 1) < 0 ? -1 : 1}, ${Number(rawTransform.sY || 1) < 0 ? -1 : 1}) rotate(${wr}deg)`;
      wrap.style.transformOrigin = "50% 50%";

      // Z-index — match editor's RunPreview semantics exactly.
      //   Root:    isScreenSpace ? (z ?? 500) : (z || 0)
      //   Child:   isUI ? (z ?? 500 + depth) : (z || depth)
      const zVal = rawTransform.z;
      let zResolved: number;
      if (isUi) {
        if (typeof zVal === "number" && Number.isFinite(zVal)) {
          zResolved = zVal;
        } else {
          zResolved = 500 + (isChild ? depth : 0);
        }
      } else {
        if (typeof zVal === "number" && Number.isFinite(zVal) && zVal !== 0) {
          zResolved = zVal;
        } else {
          zResolved = isChild ? depth : 0;
        }
      }
      wrap.style.zIndex = String(zResolved);

      // The image alpha channel remains authoritative in every geometry mode.
      // Use the configured color only for flat-color sprites without an asset.
      const forceFill = rawTransform.anchor === "stretch";
      const bgColor = getSpriteBackgroundColor(sprite);
      // Apply opacity ONLY to the sprite (not text). Editor pattern.
      const finalBgColor = objOpacity <= 0 ? "transparent" : bgColor;
      wrap.style.backgroundColor = finalBgColor;

      // Clip-path — computed by walking parent chain (matches editor).
      const clipPath = computeClipPath(item);
      wrap.style.clipPath = clipPath || "";

      // TILEMAP (v1.6.1): viewport culling + LRU kanvas + animasi petak.
      if (object.type === "tilemap" && object.tilemap) {
        let tm = this.tilemapRenderers.get(object.id);
        if (!tm) {
          tm = new TilemapDomRenderer(document);
          this.tilemapRenderers.set(object.id, tm);
        }
        const cx = isUi ? 0 : cam.x * parallaxF.x;
        const cy = isUi ? 0 : cam.y * parallaxF.y;
        const vp = worldRectToTilemapViewport(
          cx - logicalW / 2, cy - logicalH / 2,
          cx + logicalW / 2, cy + logicalH / 2,
          wx, wy, wr,
        );
        tm.update(object.tilemap, vp);
        tm.tick(performance.now());
        tm.el.style.opacity = String(objOpacity);
        wrap.appendChild(tm.el);
        tilemapSeen.add(object.id);
      }

      // Raw UI primitive controls share the authored config used by the editor.
      if (ui) {
        uiSeen.add(object.id);
        const uiNum = (raw: unknown, fallback: number) =>
          raw === "" || raw == null || !Number.isFinite(Number(raw)) ? fallback : Number(raw);
        const applyControlBoxStyle = (ctrlEl: HTMLDivElement, cfg: any) => {
          const cornerRadius = Math.max(0, uiNum(cfg.cornerRadius, 4));
          const borderWidth = Math.max(0, uiNum(cfg.borderWidth, 1));
          const padding = Math.max(0, uiNum(cfg.padding, 8));
          const fontSize = Math.max(1, uiNum(cfg.fontSize, 14));
          ctrlEl.style.position = "absolute";
          ctrlEl.style.inset = "0";
          ctrlEl.style.boxSizing = "border-box";
          ctrlEl.style.display = "flex";
          ctrlEl.style.alignItems = "center";
          ctrlEl.style.justifyContent = "center";
          ctrlEl.style.gap = `${Math.max(0, uiNum(cfg.contentGap, 8))}px`;
          ctrlEl.style.padding = cfg.kind === "tab" ? "2px" : `${padding}px`;
          ctrlEl.style.background = cfg.backgroundColor || "#292929";
          ctrlEl.style.color = cfg.textColor || "#ffffff";
          ctrlEl.style.border = `${borderWidth}px solid ${cfg.borderColor || "#555555"}`;
          ctrlEl.style.borderRadius = `${cornerRadius}px`;
          ctrlEl.style.opacity = String(Math.max(0, Math.min(1, uiNum(cfg.opacity, 1))));
          ctrlEl.style.font = `${fontSize}px ${cfg.fontFamily || "sans-serif"}`;
          ctrlEl.style.fontWeight = String(cfg.fontWeight || "400");
          ctrlEl.style.textAlign = cfg.textAlign || "center";
          ctrlEl.style.overflow = "visible";
        };
        if (cachedUi) {
          cachedUi.update(ui);
        } else {
          const control = document.createElement("div");
          applyControlBoxStyle(control, ui);
          const stopUIEvent = (event: Event) => event.stopPropagation();
          ["pointerdown", "pointerup", "click", "keydown", "keyup"].forEach((name) => control.addEventListener(name, stopUIEvent));
          const entry = {
            wrap,
            control,
            kind: ui.kind,
            optionsKey: uiOptionsKey,
            currentObj: object,
            currentUi: ui,
            update: (_cfg: any) => {},
          };
          const fireUI = (eventType: "event_ui_change" | "event_ui_submit" | "event_ui_focus" | "event_ui_blur", value?: string | boolean) => {
            this.fireUIEvent(eventType, entry.currentObj, value);
          };
          const opts = Array.isArray(ui.options) ? ui.options : [];
          if (ui.kind === "text_input") {
            const input = document.createElement("input");
            input.type = "text";
            input.className = "sweetforge-ui-input";
            input.value = String(ui.value ?? "");
            input.addEventListener("input", () => { entry.currentUi.value = input.value; fireUI("event_ui_change", input.value); });
            input.addEventListener("keydown", (e) => { if (e.key === "Enter") fireUI("event_ui_submit", input.value); });
            input.addEventListener("focus", () => fireUI("event_ui_focus", input.value));
            input.addEventListener("blur", () => fireUI("event_ui_blur", input.value));
            control.appendChild(input);
            entry.update = (cfg: any) => {
              applyControlBoxStyle(control, cfg);
              const nextVal = String(cfg.value ?? "");
              if (input.value !== nextVal) input.value = nextVal;
              input.placeholder = String(cfg.placeholder || "");
              input.disabled = !!cfg.disabled;
              input.setAttribute("aria-label", cfg.label || "Text input");
              input.style.cssText = `width:100%;height:100%;box-sizing:border-box;background:transparent;border:0;outline:0;color:${cfg.textColor || "#fff"};font:inherit;text-align:${cfg.textAlign || "center"}`;
              (input.style as any).setProperty("--placeholder-color", cfg.placeholderColor || cfg.textColor || "#999");
            };
          } else if (ui.kind === "dropdown") {
            const select = document.createElement("select");
            const optEls: HTMLOptionElement[] = [];
            for (const option of opts) {
              const opt = document.createElement("option");
              opt.value = String(option.value);
              opt.textContent = String(option.label);
              select.appendChild(opt);
              optEls.push(opt);
            }
            select.value = String(ui.value ?? opts[0]?.value ?? "");
            select.addEventListener("change", () => { entry.currentUi.value = select.value; fireUI("event_ui_change", select.value); });
            select.addEventListener("focus", () => fireUI("event_ui_focus", select.value));
            select.addEventListener("blur", () => fireUI("event_ui_blur", select.value));
            control.appendChild(select);
            entry.update = (cfg: any) => {
              applyControlBoxStyle(control, cfg);
              select.disabled = !!cfg.disabled;
              select.setAttribute("aria-label", cfg.label || "Dropdown");
              select.style.cssText = `width:100%;height:100%;box-sizing:border-box;background:${cfg.menuBackgroundColor || cfg.backgroundColor || "#292929"};color:${cfg.menuTextColor || cfg.textColor || "#fff"};border:0;font:inherit;text-align:${cfg.textAlign || "left"}`;
              for (const opt of optEls) {
                opt.style.background = cfg.menuBackgroundColor || "#292929";
                opt.style.color = cfg.menuTextColor || "#fff";
              }
              const nextVal = String(cfg.value ?? opts[0]?.value ?? "");
              if (select.value !== nextVal) select.value = nextVal;
            };
          } else if (ui.kind === "toggle") {
            const label = ui.label ? document.createElement("span") : null;
            if (label) {
              label.textContent = String(ui.label);
              label.style.flex = "1";
              label.style.minWidth = "0";
              control.appendChild(label);
            }
            const button = document.createElement("button");
            button.type = "button";
            button.setAttribute("role", "switch");
            const knob = document.createElement("span");
            button.appendChild(knob);
            const paint = (cfg: any) => {
              const toggleWidth = Math.max(0, uiNum(cfg.toggleWidth, 34));
              const toggleHeight = Math.max(0, uiNum(cfg.toggleHeight, 20));
              const knobSize = Math.max(0, uiNum(cfg.toggleKnobSize, 16));
              const toggleInset = Math.max(0, uiNum(cfg.toggleInset, 2));
              const toggleRadius = Math.max(0, uiNum(cfg.toggleRadius, 99));
              const checked = !!cfg.value;
              if (label) label.style.textAlign = cfg.textAlign || "left";
              button.disabled = !!cfg.disabled;
              button.style.cssText = `box-sizing:border-box;display:flex;align-items:center;flex:none;width:${toggleWidth}px;height:${toggleHeight}px;padding:${toggleInset}px;border:0;border-radius:${toggleRadius}px;cursor:${cfg.disabled ? "default" : "pointer"};background:${checked ? cfg.accentColor || "#4a90e2" : cfg.disabledColor || "#777"}`;
              knob.style.cssText = `display:block;flex:none;width:${knobSize}px;height:${knobSize}px;border-radius:${toggleRadius}px;background:${cfg.knobColor || cfg.textColor || "#fff"};transition:transform 120ms;transform:${checked ? `translateX(${Math.max(0, toggleWidth - knobSize - 2 * toggleInset)}px)` : "translateX(0)"}`;
              button.setAttribute("aria-checked", String(checked));
            };
            button.addEventListener("click", () => {
              const next = !entry.currentUi.value;
              entry.currentUi.value = next;
              paint(entry.currentUi);
              fireUI("event_ui_change", next);
            });
            button.addEventListener("focus", () => fireUI("event_ui_focus", !!entry.currentUi.value));
            button.addEventListener("blur", () => fireUI("event_ui_blur", !!entry.currentUi.value));
            control.appendChild(button);
            entry.update = (cfg: any) => {
              applyControlBoxStyle(control, cfg);
              paint(cfg);
            };
          } else if (ui.kind === "tab") {
            const tabButtons: Array<{ button: HTMLButtonElement; value: string }> = [];
            const paintTabs = (cfg: any) => {
              const padding = Math.max(0, uiNum(cfg.padding, 8));
              const cornerRadius = Math.max(0, uiNum(cfg.cornerRadius, 4));
              const tabIndicatorSize = Math.max(0, uiNum(cfg.tabIndicatorSize, 2));
              const current = String(cfg.value ?? opts[0]?.value ?? "");
              for (const tb of tabButtons) {
                const active = tb.value === current;
                tb.button.disabled = !!cfg.disabled;
                tb.button.setAttribute("aria-selected", String(active));
                tb.button.style.cssText = `flex:1;height:100%;padding:0 ${padding}px;border:0;border-radius:${Math.max(0, cornerRadius - 2)}px;color:${cfg.textColor || "#fff"};font:inherit;text-align:${cfg.textAlign || "center"};cursor:${cfg.disabled ? "default" : "pointer"};border-bottom:${tabIndicatorSize}px solid ${active ? cfg.accentColor || "#4a90e2" : "transparent"};background:${active ? cfg.activeColor || cfg.backgroundColor || "#292929" : "transparent"}`;
              }
            };
            for (const option of opts) {
              const button = document.createElement("button");
              button.type = "button";
              button.textContent = String(option.label);
              button.setAttribute("role", "tab");
              const val = String(option.value);
              tabButtons.push({ button, value: val });
              button.addEventListener("click", () => {
                entry.currentUi.value = val;
                paintTabs(entry.currentUi);
                fireUI("event_ui_change", val);
              });
              button.addEventListener("focus", () => fireUI("event_ui_focus", String(entry.currentUi.value ?? opts[0]?.value ?? "")));
              button.addEventListener("blur", () => fireUI("event_ui_blur", String(entry.currentUi.value ?? opts[0]?.value ?? "")));
              control.appendChild(button);
            }
            entry.update = (cfg: any) => {
              applyControlBoxStyle(control, cfg);
              paintTabs(cfg);
            };
          } else if (ui.kind === "tooltip") {
            const tip = document.createElement("span");
            tip.style.cursor = "help";
            control.appendChild(tip);
            entry.update = (cfg: any) => {
              applyControlBoxStyle(control, cfg);
              tip.textContent = String(cfg.label || cfg.placeholder || "?");
              tip.title = String(cfg.placeholder || cfg.label || "");
            };
          }
          entry.update(ui);
          wrap.appendChild(control);
          this.uiControlCache.set(object.id, entry);
        }
      }

      // Sprite layer (separate from text so opacity dims only the sprite).
      if (sprite?.assetUrl) {
        const spriteLayer = document.createElement("div");
        spriteLayer.style.position = "absolute";
        spriteLayer.style.inset = "0";
        spriteLayer.style.pointerEvents = "none";
        spriteLayer.style.opacity = String(objOpacity);
        if (sprite.tile) {
          const assetUrl = String(sprite.assetUrl);
          spriteLayer.style.backgroundImage = `url("${assetUrl.replace(/"/g, '\\"')}")`;
          spriteLayer.style.backgroundColor = "transparent";
          spriteLayer.style.backgroundRepeat = "repeat";
          const scale = normalizeTileScale(sprite.tileScale);
          const tileW = Math.max(1, this.measureTileSize(assetUrl) * scale);
          const tileH = Math.max(1, this.measureTileSize(assetUrl, true) * scale);
          spriteLayer.style.backgroundSize = `${tileW}px ${tileH}px`;
          spriteLayer.style.backgroundPosition = `${normalizeTileOffset(sprite.tileOffsetX)}px ${normalizeTileOffset(sprite.tileOffsetY)}px`;
        } else {
          const objectFit = resolveSpriteObjectFit(sprite.stretch, forceFill);
          if (sprite.frameRect) {
            // Sprite-sheet frame — sub-rect rujukan atas image yang sama
            // (tiada crop, tiada pendua memori). Helper yang sama dengan
            // editor (SheetFrameView) supaya parity editor vs export.
            // FIX (SCALE BUG): mode "fill" — frame memenuhi objek penuh
            // supaya scaling objek sentiasa kelihatan (sama dengan editor).
            spriteLayer.style.overflow = "hidden";
            const inner = document.createElement("div");
            Object.assign(
              inner.style,
              sheetFrameInnerStyle(
                sprite.frameRect,
                width,
                height,
                "fill",
                String(sprite.assetUrl),
              ),
            );
            spriteLayer.appendChild(inner);
          } else {
            const image = document.createElement("img");
            image.src = sprite.assetUrl;
            image.alt = object.name || "";
            image.draggable = false;
            image.style.width = "100%";
            image.style.height = "100%";
            image.style.objectFit = objectFit === "object-fill" ? "fill" : "contain";
            spriteLayer.appendChild(image);
          }
        }
        // Tint RGB in-place while preserving the source alpha channel exactly.
        if (sprite.tint && sprite.color) {
          const tintMatrix = getSpriteTintColorMatrix(sprite.color);
          if (tintMatrix) {
            const svgNs = "http://www.w3.org/2000/svg";
            const filterId = `applet-tint-${String(object.id).replace(/[^a-zA-Z0-9_-]/g, "-")}`;
            const svg = document.createElementNS(svgNs, "svg");
            svg.setAttribute("aria-hidden", "true");
            svg.setAttribute("width", "0");
            svg.setAttribute("height", "0");
            svg.style.position = "absolute";
            svg.style.width = "0";
            svg.style.height = "0";
            svg.style.overflow = "hidden";
            const defs = document.createElementNS(svgNs, "defs");
            const filter = document.createElementNS(svgNs, "filter");
            filter.setAttribute("id", filterId);
            filter.setAttribute("color-interpolation-filters", "sRGB");
            const matrix = document.createElementNS(svgNs, "feColorMatrix");
            matrix.setAttribute("in", "SourceGraphic");
            matrix.setAttribute("type", "matrix");
            matrix.setAttribute("values", tintMatrix);
            filter.appendChild(matrix);
            defs.appendChild(filter);
            svg.appendChild(defs);
            // Keep filter definitions as a sibling; the filtered sprite layer
            // itself must not contain its own filter reference target.
            wrap.appendChild(svg);
            spriteLayer.style.filter = `url(#${filterId})`;
          }
        }
        wrap.appendChild(spriteLayer);
      }

      // Text layer — Godot-style pre-laid RichText + BBCode + visibleChars (zero jump!).
      if (text) {
        const label = document.createElement("div");
        label.className = "applet-text";
        const resolved = translateGameText(this.state.localization, text.translationKey || "", this.state.activeLocale, text.text || "");
        const layout = resolveTextContainerCss(text);
        label.style.color = text.color || "#fff";
        label.style.fontSize = `${Number(text.fontSize || 16)}px`;
        label.style.fontFamily = text.fontFamily || "sans-serif";
        label.style.textAlign = layout.textAlign;
        label.style.alignItems = layout.alignItems;
        label.style.justifyContent = layout.justifyContent;
        label.style.whiteSpace = layout.whiteSpace;
        label.style.overflow = layout.overflow;
        label.style.lineHeight = String(layout.lineHeight);
        label.style.letterSpacing = layout.letterSpacing;
        if (text.shadow) {
          label.style.textShadow = "2px 2px 4px rgba(0,0,0,0.8), -1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000";
        }
        if (text.outlineWidth) {
          (label.style as any).WebkitTextStroke = `${Number(text.outlineWidth)}px ${text.outlineColor || "#000"}`;
        }
        if (typeof text.opacity === "number") {
          label.style.opacity = String(Math.max(0, Math.min(1, text.opacity)));
        }
        renderRichTextDom(label, text, resolved, document);
        wrap.appendChild(label);
      }

      // SCROLL: render the scrollbar overlay (track + thumb) on the viewport.
      if (object.type === "scroll" && object.scroll) {
        this.renderScrollbar(object, wrap, width, height);
      }

      // FIX (PER-WRAP POINTERDOWN): Attach pointerdown listener directly on
      // the wrap element. This replaces the old hitTest approach — the
      // browser's native hit-testing respects CSS transforms, clip-paths,
      // z-index, so the clicked wrap IS the correct target. No manual AABB
      // math needed. This is the SAME approach the editor's RunPreview.tsx
      // uses (per-object React onPointerDown).
      if (!reusedUiWrap) {
        wrap.style.pointerEvents = "auto";
        const getEvtObj = () => (ui ? this.uiControlCache.get(object.id)?.currentObj || object : object);
        wrap.addEventListener("pointerdown", (event: PointerEvent) => {
          this.handlePointerDown(event, getEvtObj());
        });
        // FIX (TOUCH UP): Also attach pointerup listener so `on touch_up:`
        // scripts fire on release. The pointerup fires on the wrap that
        // received the pointerdown (browser keeps delivering events to the
        // original target while pointer is captured).
        wrap.addEventListener("pointerup", (event: PointerEvent) => {
          this.handlePointerUp(event, getEvtObj());
        });
        // FIX (JUMP FLY BUG): pointercancel (gesture browser / WebView) mesti
        // dianggap relepas juga — tanpa ini, g.jump dsb. kekal True selamanya
        // bila pointerup hilang digantikan cancel.
        wrap.addEventListener("pointercancel", (event: PointerEvent) => {
          this.handlePointerUp(event, getEvtObj());
        });
        // FIX (TOUCH MOVE PARITY): Attach pointermove listener — mirror the
        // editor's RunPreview.tsx:1016-1025 per-wrapper onPointerMove (which
        // fires `event_obj_touch` with touchType="move" while the pointer is
        // over the wrap). Without this, scripts using `on obj_touch("move")`
        // never fire in exported games (the previous runtime only fired
        // event_screen_touch on stage-level pointermove).
        // Calls stopPropagation to prevent the stage-level
        // processPointerMove from also firing for the same move, which
        // would double-dispatch event_screen_touch / event_obj_touch.
        wrap.addEventListener("pointermove", (event: PointerEvent) => {
          const targetObj = getEvtObj();
          try { event.stopPropagation(); } catch {}
          try { event.preventDefault(); } catch {}
          const point = this.setPointerGlobals(event, "move");
          const prev = this.activePointers.get(event.pointerId);
          this.activePointers.set(event.pointerId, {
            x: point.x,
            y: point.y,
            targetObjectId: prev?.targetObjectId ?? targetObj?.id ?? null,
          });
          // Fire event_obj_touch with touchType="move" (set by
          // setPointerGlobals above to globals._lastTouchType="move") on
          // this specific wrap's object — same as editor's `child.id`
          // dispatch. Per-wrap events are inherently throttled to the
          // browser's native hit-testing, no manual RAF coalesce needed.
          this.executeEvent("event_obj_touch", targetObj.name || "", targetObj.id);
        });
        this.worldLayer.appendChild(wrap);
      }
      keptWraps.add(wrap);
    }
    // Remove stale non-UI wraps and destroyed/hidden UI controls without detaching active ones.
    for (const child of Array.from(this.worldLayer.children)) {
      if (!keptWraps.has(child)) child.remove();
    }
    if (this.uiControlCache.size > uiSeen.size) {
      for (const id of Array.from(this.uiControlCache.keys())) {
        if (!uiSeen.has(id)) this.uiControlCache.delete(id);
      }
    }
    // Tilemap yang sudah tiada (dimusnahkan / tukar scene) → lepaskan kanvas.
    if (this.tilemapRenderers.size > tilemapSeen.size) {
      for (const [id, tm] of this.tilemapRenderers) {
        if (!tilemapSeen.has(id)) { tm.destroy(); this.tilemapRenderers.delete(id); }
      }
    }
  }
}

// Cap versi runtime — disuntik oleh build-export-runtime.mjs (esbuild define).
// Kini setiap APK/export boleh dikenal pasti versi build runtimenya melalui
// console boot atau overlay ralat (dahulu mustahil — parser lama beku dalam
// APK nampak seperti "bug baru" walaupun parser semasa sudah lama sokong).
declare const __EXPORT_BUILD__: string | undefined;
const RUNTIME_BUILD =
  typeof __EXPORT_BUILD__ !== "undefined" && __EXPORT_BUILD__
    ? __EXPORT_BUILD__
    : "dev (tanpa define bundle)";

/** Satu sumber skrip yang ditemui semasa imbasan boot. */
interface ScriptSourceRef {
  where: string;
  code: string;
}

interface ScriptSyntaxIssue {
  where: string;
  message: string;
  line: number;
  column: number;
}

/**
 * FIX (PYTHON SYNTAX ERRORS SENYAP): Kumpul semua komponen skrip daripada
 * semua scene/object (rekursif) supaya boleh diimbas sekali pada masa boot.
 */
function collectScriptSources(
  pkg: GamePackage,
  out: ScriptSourceRef[]
): void {
  const project = (pkg as any)?.project;
  const scenes = Array.isArray(project?.scenes) ? project.scenes : [];
  for (const scene of scenes) {
    const sceneLabel = String(scene?.name || scene?.id || "scene");
    const walk = (objects: any[]) => {
      for (const object of objects || []) {
        const where = `${sceneLabel} / ${String(object?.name || object?.id || "objek")}`;
        for (const component of object?.components || []) {
          if (component?.type !== "script" || component?.useCode === false) continue;
          const code = String(component?.code || "");
          if (!code.trim()) continue;
          out.push({ where, code });
        }
        if (Array.isArray(object?.children) && object.children.length > 0) {
          walk(object.children);
        }
      }
    };
    walk(Array.isArray(scene?.objects) ? scene.objects : []);
    // Skrip peringkat scene (jika ada).
    for (const component of (scene as any)?.components || []) {
      if (component?.type !== "script" || component?.useCode === false) continue;
      const code = String(component?.code || "");
      if (!code.trim()) continue;
      out.push({ where: `${sceneLabel} / (scene)`, code });
    }
  }
}

/**
 * FIX (PYTHON SYNTAX ERRORS SENYAP): Parser lama yang beku dalam APK gagal
 * parse syntax baharu dan executeEventDispatch hanya LOG ralat ke console —
 * skrip dilangkau senyap, game "macam ada bug" tanpa apa-apa paparan. Kini
 * boot mengimbas SEMUA skrip dahulu dan menunjukkan setiap syntax error
 * (fail/lokasi/ mesej) pada overlay yang kelihatan, bukan console sahaja.
 */
function scanScriptSyntax(pkg: GamePackage): ScriptSyntaxIssue[] {
  const sources: ScriptSourceRef[] = [];
  collectScriptSources(pkg, sources);
  const issues: ScriptSyntaxIssue[] = [];
  for (const source of sources) {
    try {
      const result = parseScriptWithDiagnostics(source.code);
      for (const error of result.errors) {
        issues.push({
          where: source.where,
          message: error.message,
          line: error.line,
          column: error.column,
        });
      }
    } catch (error) {
      // parseScriptWithDiagnostics jarang throw — tapi jangan biarkan boot mati
      issues.push({
        where: source.where,
        message: error instanceof Error ? error.message : String(error),
        line: 0,
        column: 0,
      });
    }
  }
  return issues;
}

/** Paparan ralat yang kelihatan pada skrin (boleh ditutup dengan ketikan). */
function showScriptSyntaxOverlay(
  root: HTMLElement,
  issues: ScriptSyntaxIssue[]
): void {
  try {
    const overlay = document.createElement("div");
    overlay.id = "applet-script-error-overlay";
    overlay.setAttribute(
      "style",
      [
        "position:fixed",
        "inset:0",
        "background:rgba(8,10,14,0.93)",
        "color:#e5e7eb",
        "font:12px/1.6 ui-monospace,Menlo,Consolas,monospace",
        "padding:18px",
        "z-index:2147483000",
        "overflow:auto",
        "box-sizing:border-box",
        "cursor:pointer",
      ].join(";")
    );
    const items = issues
      .slice(0, 12)
      .map(
        (issue) =>
          `${issue.where} — line ${issue.line}:${issue.column}\n    ${issue.message}`
      )
      .join("\n\n");
    const more =
      issues.length > 12 ? `\n\n… +${issues.length - 12} more errors` : "";
    overlay.textContent =
      `SCRIPT SYNTAX ERROR — runtime ${RUNTIME_BUILD}\n` +
      `${issues.length} script(s) could not be parsed and will be SKIPPED while the game runs.\n\n` +
      items +
      more +
      `\n\n(Tap screen to dismiss. Open console for full list.)`;
    overlay.addEventListener(
      "click",
      () => {
        try { overlay.remove(); } catch {}
      },
      { once: true }
    );
    // Append ke document.body (BUKAN root) — StandaloneGame memiliki #app
    // dan boleh mengosongkan kandungannya; overlay mesti kekal di atas.
    document.body.appendChild(overlay);
  } catch {
    // paparan overlay gagal — console masih membawa ralat penuh
  }
}

export function boot() {
  const raw = (globalThis as any)[packageGlobal];
  const parsed = parseGamePackage(raw);
  const root = document.getElementById("app");
  if (!root) return;
  if (!parsed.ok) {
    root.textContent = `Cannot start game: ${parsed.error}`;
    return;
  }
  // Cap versi runtime ke console — cara paling mudah kenal pasti parser
  // versi apa yang dibawa APK/export ini (banding dengan bundle terkini).
  try { console.log(`[Applet] runtime build: ${RUNTIME_BUILD}`); } catch {}
  // FIX (PYTHON SYNTAX ERRORS SENYAP): imbas semua skrip pada masa boot;
  // ralat diwartakan secara kelihatan, bukan dilog senyap ke console sahaja.
  const syntaxIssues = scanScriptSyntax(parsed.package);
  if (syntaxIssues.length > 0) {
    try { (globalThis as any).__APPLET_SCRIPT_ERRORS__ = syntaxIssues; } catch {}
    console.error(
      `[Applet] ${syntaxIssues.length} script syntax error(s) — broken scripts will be SKIPPED while running:`
    );
    for (const issue of syntaxIssues.slice(0, 12)) {
      console.error(
        `  [Applet] ${issue.where} — line ${issue.line}:${issue.column}: ${issue.message}`
      );
    }
    showScriptSyntaxOverlay(root, syntaxIssues);
  }
  // REAL AdMob bridge: lights up has_ads() / play_ad() inside the APK when
  // the native AdMobPlugin is present and the project configured an AdMob
  // App ID (Game Settings → AdMob). Web/browser stays fail-closed.
  registerAdBridge(parsed.package.project?.gameSettings);
  try {
    new StandaloneGame(parsed.package, root).start();
  } catch (error) {
    root.textContent = `Cannot start game: ${error instanceof Error ? error.message : String(error)}`;
  }
}

if (typeof document !== "undefined" && (globalThis as any)[packageGlobal]) boot();
