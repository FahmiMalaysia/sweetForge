/**
 * Regression test untuk FPS=0 bug.
 *
 * BUG: Editor (GameEngineApp.tsx) create `loopCtx` baru setiap tick dengan
 * `lastTime: { current: time }` dan `lastFrameTime: { current: time }`.
 * Bila runTick baca `time - lastFrameTime.current`, ia sentiasa `time - time = 0`
 * → kurang dari SKIP_THRESHOLD_MS (15.67ms) → tick return `advanced: false`
 * setiap frame → FPS stuck 0, engine "diam je" walaupun takde error.
 *
 * FIX: Guna persistent timing refs yang di-maintain antara tick.
 * Initialize ke 0 supaya tick pertama pass FPS cap check.
 */
import { describe, it, expect } from "vitest";
import { runTick } from "@/lib/runtime-core/loop";
import type { RuntimeState, RuntimeServices } from "@/lib/runtime-core/types";

function makeMockState(): RuntimeState {
  return {
    running: true,
    paused: false,
    globals: { graphicsQuality: 1 } as any,
    objects: [],
    velocities: [],
    scenes: [],
    activeSceneId: "",
    pendingSceneRef: null,
  } as any;
}

const mockServices: RuntimeServices = {
  log: () => {},
  getAsset: () => null,
  getAnimationClip: () => null,
} as any;

function makeOps() {
  return {
    processPendingScriptTasks: () => {},
    executeEventTick: () => {},
    processStreamQueue: () => {},
    processStreamMerges: () => {},
    advanceAnimations: () => {},
    applyPhysics: () => {},
    processTypewriters: () => {},
    processCreatedObjects: () => {},
    render: () => {},
    getVisibleRegion: () => ({ x: 0, y: 0, w: 800, h: 600 } as any),
  };
}

describe("Regression: FPS=0 bug (loopCtx reset setiap tick)", () => {
  it("BUG REPRO 1: bila loopCtx.lastFrameTime.current = time, tick return false", () => {
    const state = makeMockState();
    const time = 1000; // 1 saat
    // Pattern BUGGY: create loopCtx baru setiap tick dengan current time
    const loopCtx = {
      state,
      scriptTasks: [],
      lastTime: { current: time },
      lastFrameTime: { current: time }, // ← BUG: sama dengan `time`
      logicalSize: { w: 800, h: 600 },
      anchorMap: new Map(),
    };

    const result = runTick(loopCtx as any, mockServices, makeOps() as any, time);
    // BUG: tick skip sebab `time - time = 0 < 15.67`
    expect(result.advanced).toBe(false);
  });

  it("BUG REPRO 2: bila state.running undefined/false, tick return false walaupun timing betul", () => {
    const state = makeMockState();
    (state as any).running = undefined; // ← BUG: editor sebelum ni tak set `running`
    const loopCtx = {
      state,
      scriptTasks: [],
      lastTime: { current: 0 },
      lastFrameTime: { current: 0 },
      logicalSize: { w: 800, h: 600 },
      anchorMap: new Map(),
    };

    const result = runTick(loopCtx as any, mockServices, makeOps() as any, 1000);
    // BUG: tick skip sebab `!state.running` true
    expect(result.advanced).toBe(false);
  });

  it("FIX 1: bila lastFrameTime.current = 0 (initial), tick pertama mesti jalan", () => {
    const state = makeMockState();
    const time = 1000;
    const loopCtx = {
      state,
      scriptTasks: [],
      lastTime: { current: 0 },
      lastFrameTime: { current: 0 },
      logicalSize: { w: 800, h: 600 },
      anchorMap: new Map(),
    };

    const result = runTick(loopCtx as any, mockServices, makeOps() as any, time);
    expect(result.advanced).toBe(true);
  });

  it("FIX 2: bila state.running = true, tick mesti proceed", () => {
    const state = makeMockState();
    (state as any).running = true; // ← FIX
    const loopCtx = {
      state,
      scriptTasks: [],
      lastTime: { current: 0 },
      lastFrameTime: { current: 0 },
      logicalSize: { w: 800, h: 600 },
      anchorMap: new Map(),
    };

    const result = runTick(loopCtx as any, mockServices, makeOps() as any, 1000);
    expect(result.advanced).toBe(true);
  });

  it("FIX: simulate 2 ticks berturut dengan persistent refs — kedua-dua mesti jalan", () => {
    const state = makeMockState();
    const lastTimeRef = { current: 0 };
    const lastFrameTimeRef = { current: 0 };

    // Tick 1 — time = 1000ms
    let loopCtx = {
      state,
      scriptTasks: [],
      lastTime: { current: lastTimeRef.current },
      lastFrameTime: { current: lastFrameTimeRef.current },
      logicalSize: { w: 800, h: 600 },
      anchorMap: new Map(),
    };
    let result = runTick(loopCtx as any, mockServices, makeOps() as any, 1000);
    expect(result.advanced).toBe(true);
    lastTimeRef.current = loopCtx.lastTime.current;
    lastFrameTimeRef.current = loopCtx.lastFrameTime.current;

    // Tick 2 — time = 1017ms (16ms kemudian, ~1 frame @ 60fps)
    loopCtx = {
      state,
      scriptTasks: [],
      lastTime: { current: lastTimeRef.current },
      lastFrameTime: { current: lastFrameTimeRef.current },
      logicalSize: { w: 800, h: 600 },
      anchorMap: new Map(),
    };
    result = runTick(loopCtx as any, mockServices, makeOps() as any, 1017);
    expect(result.advanced).toBe(true);
  });

  it("FIX: tick skip bila terlalu cepat (within FPS cap)", () => {
    const state = makeMockState();
    const lastTimeRef = { current: 0 };
    const lastFrameTimeRef = { current: 0 };

    let loopCtx = {
      state,
      scriptTasks: [],
      lastTime: { current: lastTimeRef.current },
      lastFrameTime: { current: lastFrameTimeRef.current },
      logicalSize: { w: 800, h: 600 },
      anchorMap: new Map(),
    };
    let result = runTick(loopCtx as any, mockServices, makeOps() as any, 1000);
    expect(result.advanced).toBe(true);
    lastTimeRef.current = loopCtx.lastTime.current;
    lastFrameTimeRef.current = loopCtx.lastFrameTime.current;

    // Tick 2 — time = 1005ms (5ms kemudian, kurang dari SKIP_THRESHOLD 15.67)
    loopCtx = {
      state,
      scriptTasks: [],
      lastTime: { current: lastTimeRef.current },
      lastFrameTime: { current: lastFrameTimeRef.current },
      logicalSize: { w: 800, h: 600 },
      anchorMap: new Map(),
    };
    result = runTick(loopCtx as any, mockServices, makeOps() as any, 1005);
    expect(result.advanced).toBe(false);
  });
});
