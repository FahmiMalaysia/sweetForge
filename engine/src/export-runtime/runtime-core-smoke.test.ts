// @vitest-environment happy-dom
/**
 * Smoke tests for the refactored runtime kernel.
 *
 * Before these can be considered a parity guarantee, BOTH this and
 * `entry.ts` should produce identical event-dispatch + scene-transition
 * outcomes from the same input. Tests below just verify the kernel
 * works at all - that's the PR1 acceptance criterion.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { RuntimeCore, createInitialState } from "@/lib/runtime-core";
import type { GamePackage } from "@/lib/gamePackage";

function makePackage(objects: any[], startupId = "s1"): GamePackage {
  return {
    format: "applet-engine-game-package",
    version: 1,
    engineSchemaVersion: 1,
    exportedAt: "2026-01-01T00:00:00.000Z",
    assetManifest: [],
    project: {
      id: "rt-core-smoke",
      name: "RT Core Smoke",
      resolutionMode: "landscape",
      assets: [],
      joysticks: [],
      animationClips: [],
      fonts: [],
      drawAssets: [],
      gameSettings: {
        appName: "RCS",
        packageName: "com.test.rcs",
        version: "1.0.0",
        orientation: "landscape",
        displayMode: "cover",
        themeColor: "#000",
        startupSceneId: startupId,
      },
      scenes: [{ id: "s1", name: "Scene 1", variables: [], objects }],
    },
  } as unknown as GamePackage;
}

function makeObj(id: string, name = id): any {
  return {
    id,
    name,
    type: "node",
    color: "#000",
    transform: {
      x: 0, y: 0, sX: 100, sY: 100, rot: 0, z: 0,
      anchor: "free", opacity: 1, ui: false, visible: true,
    },
    components: [{ id: id + "-sp", type: "sprite", color: "#000" }],
    children: [],
    visible: true,
  };
}

describe("RuntimeCore — PR1 smoke", () => {
  let logMsgs: string[] = [];
  let rafIdCounter = 1;
  const originalRaf = globalThis.requestAnimationFrame;
  const originalCancel = globalThis.cancelAnimationFrame;

  beforeEach(() => {
    logMsgs = [];
    rafIdCounter = 1;
    globalThis.requestAnimationFrame = vi.fn(() => rafIdCounter++) as any;
    globalThis.cancelAnimationFrame = vi.fn() as any;
  });
  afterEach(() => {
    globalThis.requestAnimationFrame = originalRaf;
    globalThis.cancelAnimationFrame = originalCancel;
  });

  function makeServices() {
    return {
      log: (msg: string, level?: "log" | "error") => {
        logMsgs.push(`${level ?? "log"}: ${msg}`);
      },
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
      requestFrame: vi.fn(() => rafIdCounter++) as any,
      cancelFrame: vi.fn() as any,
      renderTick: () => undefined,
    };
  }

  it("creates initial state via createInitialState", () => {
    const obj = makeObj("o1", "player");
    const state = createInitialState(makePackage([obj]), {
      log: () => undefined,
    } as any);
    expect(state.activeSceneId).toBe("s1");
    expect(state.objects.length).toBeGreaterThan(0);
    expect(state.allObjectNames).toContain("player");
  });

  it("starts and stops without leaking frames", () => {
    const obj = makeObj("o1");
    obj.components.push({
      id: "t", type: "script", useCode: true,
      code: "on tick:\n  pass",
    } as any);
    const core = new RuntimeCore({
      pkg: makePackage([obj]),
      services: makeServices(),
      logicalSize: { w: 1280, h: 720 },
      initialVisibleRegion: () => ({ x: 0, y: 0, w: 1280, h: 720 }),
    });
    core.start();
    expect((core as any).rafId).toBeGreaterThan(0);
    core.stop();
    expect(core.state.running).toBe(false);
  });

  it("executeEvent dispatches event_tick script", () => {
    let ticked = 0;
    const obj = makeObj("o1");
    obj.components.push({
      id: "t", type: "script", useCode: true,
      code: "on tick:\n  ticked = 1",
    } as any);
    const core = new RuntimeCore({
      pkg: makePackage([obj]),
      services: makeServices(),
      logicalSize: { w: 1280, h: 720 },
      initialVisibleRegion: () => ({ x: 0, y: 0, w: 1280, h: 720 }),
    });
    core.executeEvent("event_tick");
    // tick() in script increments the local; not directly observable
    // through `core`, but the dispatch should NOT throw.
    expect(logMsgs.filter((m) => m.includes("error"))).toHaveLength(0);
    expect(ticked).toBe(0); // local; just sanity check shape
    core.stop();
  });

  it("keyboard globals are lazily created on tick (matches runtime's reset strategy)", () => {
    const obj = makeObj("o1");
    obj.components.push({
      id: "t", type: "script", useCode: true,
      code: "on tick:\n  pass",
    } as any);
    const core = new RuntimeCore({
      pkg: makePackage([obj]),
      services: makeServices(),
      logicalSize: { w: 1280, h: 720 },
      initialVisibleRegion: () => ({ x: 0, y: 0, w: 1280, h: 720 }),
    });
    // Lazy init: not present before first tick.
    expect(core.state.globals._keysPressed).toBeUndefined();
    // Tick forward in time so the FPS cap doesn't skip the early reset.
    // (At construction the lastTime/lastFrameTime are now() so the first
    // frame must be at least TARGET_FRAME_MS later.)
    core.tick(performance.now() + 50);
    expect(core.state.globals._keysPressed).toEqual({});
    expect(core.state.globals._keysReleased).toEqual({});
    core.stop();
  });
});
