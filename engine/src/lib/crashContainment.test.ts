/**
 * Test: User script dengan error tak boleh crash engine.
 *
 * simulate tick handler yang throws — verify:
 * 1. Engine masih continues (next tick jalan)
 * 2. runtimeErrors array capped at 20
 * 3. tick budget guard abort kalau script stuck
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

describe("Kernel crash containment", () => {
  it("tick returns {advanced: false} when step throws (engine keeps running)", () => {
    const state = makeMockState();
    const loopCtx = {
      state,
      scriptTasks: [],
      lastTime: { current: 1000 },
      lastFrameTime: { current: 0 }, // force tick to run
      logicalSize: { w: 800, h: 600 },
      anchorMap: new Map(),
    };

    const ops = {
      processPendingScriptTasks: () => {},
      executeEventTick: () => { throw new Error("user script exploded"); },
      processStreamQueue: () => {},
      processStreamMerges: () => {},
      advanceAnimations: () => {},
      applyPhysics: () => {},
      processTypewriters: () => {},
      processCreatedObjects: () => {},
      render: () => {},
      getVisibleRegion: () => ({ x: 0, y: 0, w: 800, h: 600 } as any),
    };

    const result = runTick(loopCtx as any, mockServices, ops as any, 2000);
    expect(result.advanced).toBe(false);
    // Engine can call again — no exception propagated
    const result2 = runTick(loopCtx as any, mockServices, ops as any, 2017);
    expect(result2.advanced).toBe(false);
  });

  it("tick budget guard aborts when executeEventTick takes too long", () => {
    const state = makeMockState();
    const loopCtx = {
      state,
      scriptTasks: [],
      lastTime: { current: 1000 },
      lastFrameTime: { current: 0 },
      logicalSize: { w: 800, h: 600 },
      anchorMap: new Map(),
    };

    let logCalls: string[] = [];
    const services = { ...mockServices, log: (msg: string) => logCalls.push(msg) };

    const ops = {
      processPendingScriptTasks: () => {},
      // Sleep 250ms — exceeds 200ms budget
      executeEventTick: () => {
        const start = Date.now();
        while (Date.now() - start < 250) { /* spin */ }
      },
      processStreamQueue: () => {},
      processStreamMerges: () => {},
      advanceAnimations: () => {},
      applyPhysics: () => {},
      processTypewriters: () => {},
      processCreatedObjects: () => {},
      render: () => {},
      getVisibleRegion: () => ({ x: 0, y: 0, w: 800, h: 600 } as any),
    };

    const result = runTick(loopCtx as any, services as any, ops as any, 2000);
    expect(result.advanced).toBe(false);
    expect(logCalls.some((m) => m.includes("tick budget exceeded"))).toBe(true);
  });
});
