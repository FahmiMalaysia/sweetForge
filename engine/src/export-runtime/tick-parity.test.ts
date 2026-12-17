// @vitest-environment happy-dom
/**
 * Tick-parity tests: the kernel's `runTick` must match the editor's
 * game-loop behavior exactly (display-cadence normal mode, 30 Hz low-power
 * cap, elapsed dt clamp, key-edge reset). The editor's loop lives in
 * GameEngineApp.tsx:2604-2652; the kernel in loop.ts.
 *
 * If these fail, the exported game's timing diverges from the editor
 * preview — the exact "sandbox" failure mode the user reported.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  createInitialState,
  runTick,
  type RuntimeState,
} from "@/lib/runtime-core";
import type { GamePackage } from "@/lib/gamePackage";

function makePkg(graphicsQuality: number = 1): GamePackage {
  return {
    format: "applet-engine-game-package",
    version: 1,
    engineSchemaVersion: 1,
    exportedAt: "2026-08-20T00:00:00.000Z",
    assetManifest: [],
    project: {
      id: "tick",
      name: "Tick Parity",
      resolutionMode: "landscape",
      assets: [],
      joysticks: [],
      animationClips: [],
      fonts: [],
      drawAssets: [],
      gameSettings: {
        appName: "T",
        packageName: "com.test.tick",
        version: "1.0.0",
        orientation: "landscape",
        displayMode: "cover",
        themeColor: "#000",
        startupSceneId: "s1",
      },
      scenes: [{ id: "s1", name: "S1", variables: [], objects: [] }],
    },
  } as unknown as GamePackage;
}

function makeServices(logFn: (m: string, l?: string) => void = () => {}) {
  return {
    log: logFn,
    playSound: () => undefined,
    stopSound: () => undefined,
    pauseSound: () => undefined,
    resumeSound: () => undefined,
    setVolume: () => undefined,
    loopSound: () => undefined,
    setCameraShake: () => undefined,
    resolveSetLocale: (l: string) => l,
    translate: (k: string, f?: string) => f ?? k,
    now: () => performance.now(),
    requestFrame: () => 0,
    cancelFrame: () => undefined,
    renderTick: () => undefined,
  } as any;
}

function makeLoopCtx(state: RuntimeState) {
  return {
    state,
    scriptTasks: [] as any[],
    lastTime: { current: 1000 },
    lastFrameTime: { current: 1000 },
    logicalSize: { w: 1280, h: 720 },
    anchorMap: new Map<string, any>(),
  };
}

function makeOps(opts: { tick?: () => void; physics?: (dt: number) => void } = {}) {
  return {
    processPendingScriptTasks: () => undefined,
    executeEventTick: () => opts.tick?.(),
    processStreamQueue: () => undefined,
    processStreamMerges: () => undefined,
    advanceAnimations: () => undefined,
    applyPhysics: (dt: number) => opts.physics?.(dt),
    processTypewriters: () => undefined,
    processCreatedObjects: () => undefined,
    render: () => undefined,
    getVisibleRegion: () => ({ x: 0, y: 0, w: 1280, h: 720 }),
  } as any;
}

describe("kernel runTick — editor parity", () => {
  beforeEach(() => {
    globalThis.requestAnimationFrame = vi.fn(() => 1) as any;
    globalThis.cancelAnimationFrame = vi.fn() as any;
  });

  it("advances normal-quality frames at the display cadence", () => {
    const state = createInitialState(makePkg(), makeServices(), "");
    const ctx = makeLoopCtx(state);
    // 10 ms represents a 100/90 Hz class display. It must not be divided down
    // to 45/50 Hz by a threshold-based 60 Hz cap.
    const result = runTick(ctx, makeServices(), makeOps(), 1010);
    expect(result.advanced).toBe(true);
    expect(result.dt).toBeCloseTo(0.01, 10);
  });

  it("keeps the intentional 30 Hz cap in low-quality mode", () => {
    const state = createInitialState(makePkg(0), makeServices(), "");
    state.globals.graphicsQuality = 0;
    const ctx = makeLoopCtx(state);
    expect(runTick(ctx, makeServices(), makeOps(), 1010).advanced).toBe(false);
    expect(runTick(ctx, makeServices(), makeOps(), 1035).advanced).toBe(true);
  });

  it("clamps dt to [1/240, 1/15]", () => {
    const state = createInitialState(makePkg(), makeServices(), "");
    const ctx = makeLoopCtx(state);
    // Giant gap (1 second) → dt clamped to 1/15.
    const result = runTick(ctx, makeServices(), makeOps(), 2000);
    expect(result.dt).toBeCloseTo(1 / 15, 10);
    // Tiny display interval → dt clamped to at least 1/240.
    const ctx2 = makeLoopCtx(state);
    // Bypass pacing for this unit assertion; verify only the dt lower clamp.
    ctx2.lastFrameTime.current = 0;
    const result2 = runTick(ctx2, makeServices(), makeOps(), 1001);
    expect(result2.dt).toBeGreaterThanOrEqual(1 / 240);
  });

  it("passes measured elapsed time to physics at every quality level", () => {
    let captured: number[] = [];
    const state = createInitialState(makePkg(1), makeServices(), "");
    const ctx = makeLoopCtx(state);
    runTick(ctx, makeServices(), makeOps({ physics: (dt) => captured.push(dt) }), 1020);
    expect(captured[0]).toBeCloseTo(0.02, 10);
    expect(state.globals.fixed_delta).toBeCloseTo(1 / 60, 10);

    const stateLow = createInitialState(makePkg(0), makeServices(), "");
    stateLow.globals.graphicsQuality = 0;
    const ctxLow = makeLoopCtx(stateLow);
    captured = [];
    runTick(ctxLow, makeServices(), makeOps({ physics: (dt) => captured.push(dt) }), 1035);
    expect(captured[0]).toBeCloseTo(0.035, 10);
    expect(stateLow.globals.fixed_delta).toBeCloseTo(1 / 30, 10);
  });

  it("clears _keysPressed/_keysReleased at frame start (mirrors editor :2946)", () => {
    const state = createInitialState(makePkg(), makeServices(), "");
    state.globals._keysPressed = { w: true };
    state.globals._keysReleased = { w: true };
    const ctx = makeLoopCtx(state);
    runTick(ctx, makeServices(), makeOps(), 1020);
    expect(state.globals._keysPressed).toEqual({});
    expect(state.globals._keysReleased).toEqual({});
  });
});
