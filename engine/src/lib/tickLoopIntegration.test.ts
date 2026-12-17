/**
 * Integration test: tick loop end-to-end dengan user script.
 *
 * Simulate apa yang editor buat:
 * 1. Init runtime state dengan running:true
 * 2. Create persistent loopCtx refs
 * 3. Run tick berkali-kali dengan time yang meningkat
 * 4. Verify tick returns advanced=true (bukan stuck 0)
 */
import { describe, it, expect } from "vitest";
import { runTick } from "@/lib/runtime-core/loop";
import { executeEventDispatch } from "@/lib/runtime-core/eventDispatcher";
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

describe("Integration: tick loop dengan user script", () => {
  it("tick loop jalan berkali-kali dengan timing betul", () => {
    const state = makeMockState();
    const lastTimeRef = { current: 0 };
    const lastFrameTimeRef = { current: 0 };

    let tickCount = 0;
    const ops = {
      processPendingScriptTasks: () => {},
      executeEventTick: () => { tickCount++; },
      processStreamQueue: () => {},
      processStreamMerges: () => {},
      advanceAnimations: () => {},
      applyPhysics: () => {},
      processTypewriters: () => {},
      processCreatedObjects: () => {},
      render: () => {},
      getVisibleRegion: () => ({ x: 0, y: 0, w: 800, h: 600 } as any),
    };

    // Simulate 10 ticks at ~16.67ms apart (60fps)
    let time = 1000;
    let advancedCount = 0;
    for (let i = 0; i < 10; i++) {
      const loopCtx = {
        state,
        scriptTasks: [],
        lastTime: { current: lastTimeRef.current },
        lastFrameTime: { current: lastFrameTimeRef.current },
        logicalSize: { w: 800, h: 600 },
        anchorMap: new Map(),
      };
      const result = runTick(loopCtx as any, mockServices, ops as any, time);
      if (result.advanced) advancedCount++;
      lastTimeRef.current = loopCtx.lastTime.current;
      lastFrameTimeRef.current = loopCtx.lastFrameTime.current;
      time += 17; // ~60fps
    }

    // Verify tick loop berjalan (sebahagian besar mesti advance)
    expect(advancedCount).toBeGreaterThan(5);
    expect(tickCount).toBeGreaterThan(5);
  });

  it("tick loop dengan script yang throws tak crash — engine still jalan", () => {
    const state = makeMockState();
    const lastTimeRef = { current: 0 };
    const lastFrameTimeRef = { current: 0 };

    let tickCount = 0;
    let errorCount = 0;
    let shouldThrow = true;
    const ops = {
      processPendingScriptTasks: () => {},
      executeEventTick: () => {
        tickCount++;
        // Simulate user script yang throws setiap tick
        if (shouldThrow) throw new Error("user script exploded");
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

    const services = {
      ...mockServices,
      log: (msg: string) => {
        if (msg.includes("error") || msg.includes("tick")) errorCount++;
      },
    } as any;

    // Simulate 10 ticks — semua throw
    let time = 1000;
    for (let i = 0; i < 10; i++) {
      const loopCtx = {
        state,
        scriptTasks: [],
        lastTime: { current: lastTimeRef.current },
        lastFrameTime: { current: lastFrameTimeRef.current },
        logicalSize: { w: 800, h: 600 },
        anchorMap: new Map(),
      };
      try {
        runTick(loopCtx as any, services as any, ops as any, time);
        // Tick TIDAK patut throw — kalau throw, bug
      } catch (e) {
        expect(e).toBeUndefined();
      }
      lastTimeRef.current = loopCtx.lastTime.current;
      lastFrameTimeRef.current = loopCtx.lastFrameTime.current;
      time += 17;
    }

    // Verify tick loop tak crash walaupun script throws setiap tick
    expect(tickCount).toBeGreaterThan(0); // executeEventTick dipanggil
    expect(errorCount).toBeGreaterThan(0); // error di-log, bukan throw

    // Sekarang stop throwing — tick patut resume jalan
    shouldThrow = false;
    let advancedCount = 0;
    for (let i = 0; i < 5; i++) {
      const loopCtx = {
        state,
        scriptTasks: [],
        lastTime: { current: lastTimeRef.current },
        lastFrameTime: { current: lastFrameTimeRef.current },
        logicalSize: { w: 800, h: 600 },
        anchorMap: new Map(),
      };
      const result = runTick(loopCtx as any, services as any, ops as any, time);
      if (result.advanced) advancedCount++;
      lastTimeRef.current = loopCtx.lastTime.current;
      lastFrameTimeRef.current = loopCtx.lastFrameTime.current;
      time += 17;
    }
    // Engine recovers — tick jalan balik bila script tak throw
    expect(advancedCount).toBeGreaterThan(0);
  });
});
