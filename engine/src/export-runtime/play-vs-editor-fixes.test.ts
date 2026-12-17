// @vitest-environment happy-dom
/**
 * Regression tests for "Play published game ≠ editor preview" bugs.
 *
 * Each test verifies ONE divergence between the editor's RunPreview.tsx /
 * GameEngineApp.tsx behavior and the standalone runtime (entry.ts).
 *
 * Tests cover:
 *   1. Camera shake offset sign (-shakeX, not +shakeX)
 *   2. Custom fonts registered via FontFace API at startup
 *   3. _animationName / _animationId globals set before event_animation_finish
 *   4. event_collision_exit fires PER-OBJECT (with collision globals), not broadcast
 *   5. FIT-mode right-aligns the stage (transformOrigin 100% 50%, not center)
 *   6. FPS cap: ticks faster than TARGET_FRAME_MS are skipped
 *   7. dt clamp range matches editor: [1/120, 1/15] (not [0.001, 0.1])
 *   8. visibilitychange listener attached so deviceSize re-measures on tab refocus
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { StandaloneGame } from "@/export-runtime/entry";
import type { GamePackage } from "@/lib/gamePackage";

// ---------- helpers ----------

function makeBaseProject(overrides: {
  displayMode?: "cover" | "fit";
  orientation?: "landscape" | "portrait";
  objects?: any[];
  fonts?: any[];
  assets?: any[];
  animationClips?: any[];
} = {}): any {
  return {
    id: "play-vs-editor-test",
    name: "Test Game",
    resolutionMode: overrides.orientation || "landscape",
    assets: overrides.assets || [],
    joysticks: [],
    animationClips: overrides.animationClips || [],
    fonts: overrides.fonts || [],
    gameSettings: {
      appName: "Test",
      packageName: "com.test.game",
      version: "1.0.0",
      orientation: overrides.orientation || "landscape",
      displayMode: overrides.displayMode || "cover",
      themeColor: "#000000",
      startupSceneId: "scene1",
    },
    scenes: [
      {
        id: "scene1",
        name: "Scene 1",
        variables: [],
        objects: overrides.objects || [
          {
            id: "bg",
            name: "Background",
            type: "node",
            color: "#222",
            transform: {
              x: 0, y: 0, sX: 1280, sY: 720, rot: 0,
              z: -1, anchor: "free", opacity: 1, ui: false, visible: true,
            },
            components: [{ id: "bg-sp", type: "sprite", color: "#222266" }],
            children: [],
            visible: true,
          },
        ],
      },
    ],
  };
}

function makePackage(project: any): GamePackage {
  return {
    format: "applet-engine-game-package",
    version: 1,
    engineSchemaVersion: 1,
    project,
  } as unknown as GamePackage;
}

// happy-dom default viewport: 1024 × 768
// logical landscape: 1280 × 720
//   scaleX = 1024/1280 = 0.8
//   scaleY = 768/720 = 1.0667
//   cover scale = max = 1.0667  →  visible 960 × 720
//   fit   scale = min = 0.8     →  visible 1280 × 720 (letterbox top/bot)

describe("play vs editor — camera shake sign", () => {
  let originalApp: HTMLElement | null;
  let root: HTMLElement;

  beforeEach(() => {
    originalApp = document.getElementById("app");
    if (originalApp) originalApp.remove();
    root = document.createElement("div");
    root.id = "app";
    document.body.appendChild(root);
  });

  afterEach(() => {
    const app = document.getElementById("app");
    if (app) app.remove();
    if (originalApp) document.body.appendChild(originalApp);
  });

  it("non-UI object SUBTRACTS shake offset (matches editor)", () => {
    // Editor: RunPreview.tsx:683  →  logicalW/2 + safeX - cam.x - shakeX
    // Runtime (before fix):        logicalW/2 + x - cam.x + shakeX  ← WRONG
    // Runtime (after fix):          logicalW/2 + x - cam.x - shakeX  ← matches
    //
    // Setup: non-UI object at world (0,0), camera at (0,0), shake offset (50, 0).
    // Expected screenX = 640 + 0 - 0 - 50 = 590  (object appears shifted LEFT)
    // If bug present: screenX = 640 + 0 - 0 + 50 = 690  (object shifted RIGHT)
    const project = makeBaseProject({
      objects: [{
        id: "obj1",
        name: "Obj1",
        type: "node",
        color: "#fff",
        transform: { x: 0, y: 0, sX: 100, sY: 100, rot: 0, z: 0, anchor: "free", opacity: 1, ui: false, visible: true },
        components: [{ id: "sp1", type: "sprite", color: "#fff" }],
        children: [],
        visible: true,
      }],
    });
    const pkg = makePackage(project);
    const game = new StandaloneGame(pkg, root);
    game.start();
    // Inject shake offset directly.
    (game as any).state.camera._shakeOffsetX = 50;
    (game as any).state.camera._shakeOffsetY = 0;
    // Trigger a render via private render() call.
    (game as any).render();
    const group = root.querySelector(".applet-group") as HTMLElement | null;
    expect(group).not.toBeNull();
    const left = parseFloat(group!.style.left);
    // screenX = 640 + 0 - 0 - 50 = 590
    expect(left).toBe(590);
    game.stop();
  });

  it("UI object IGNORES shake offset (matches editor)", () => {
    // UI objects are camera-independent — shake must not move them.
    // The UI object gets BAKED by syncAnchorsToRuntime: transform.x becomes
    // visibleRegion.left + authorX + sX/2 = -480 + 0 + 50 = -430 (in cover
    // mode with happy-dom's 1024×768 viewport, logical 1280×720).
    // So screenX = 640 + (-430) = 210 regardless of shake.
    //
    // To verify shake is IGNORED, we test the SAME object WITH and WITHOUT
    // shake — both should produce the same screenX.
    const project = makeBaseProject({
      objects: [{
        id: "ui1",
        name: "UI1",
        type: "node",
        color: "#fff",
        transform: { x: 0, y: 0, sX: 100, sY: 100, rot: 0, z: 0, anchor: "free", opacity: 1, ui: true, visible: true },
        components: [{ id: "sp1", type: "sprite", color: "#fff" }],
        children: [],
        visible: true,
      }],
    });
    const pkg = makePackage(project);
    const game = new StandaloneGame(pkg, root);
    game.start();
    // No shake.
    (game as any).state.camera._shakeOffsetX = 0;
    (game as any).state.camera._shakeOffsetY = 0;
    (game as any).render();
    const group = root.querySelector(".applet-group") as HTMLElement | null;
    expect(group).not.toBeNull();
    const leftNoShake = parseFloat(group!.style.left);
    // Now WITH shake.
    (game as any).state.camera._shakeOffsetX = 999;
    (game as any).state.camera._shakeOffsetY = 999;
    (game as any).render();
    const group2 = root.querySelector(".applet-group") as HTMLElement | null;
    const leftWithShake = parseFloat(group2!.style.left);
    // UI ignores shake → both positions must be identical.
    expect(leftWithShake).toBe(leftNoShake);
    game.stop();
  });
});

describe("play vs editor — custom font registration", () => {
  let originalApp: HTMLElement | null;
  let root: HTMLElement;
  let fontFaceSpy: any;
  let originalFontFace: any;

  beforeEach(() => {
    originalApp = document.getElementById("app");
    if (originalApp) originalApp.remove();
    root = document.createElement("div");
    root.id = "app";
    document.body.appendChild(root);

    // Spy on FontFace constructor so we can verify the runtime uses it.
    originalFontFace = (globalThis as any).FontFace;
    fontFaceSpy = vi.fn().mockImplementation(function (family: string, url: string) {
      return {
        family,
        url,
        load: () => Promise.resolve({}),
      };
    });
    (globalThis as any).FontFace = fontFaceSpy;
    // document.fonts.add mock
    if (!(document as any).fonts) {
      (document as any).fonts = { add: vi.fn(), check: () => true, ready: Promise.resolve() };
    }
  });

  afterEach(() => {
    const app = document.getElementById("app");
    if (app) app.remove();
    if (originalApp) document.body.appendChild(originalApp);
    (globalThis as any).FontFace = originalFontFace;
  });

  it("registers fonts listed in project.fonts", () => {
    const fakeFontDataUrl = "data:font/ttf;base64,AAAA";
    const project = makeBaseProject({
      fonts: [{ id: "f1", family: "PixelFont", name: "PixelFont", url: fakeFontDataUrl }],
    });
    const pkg = makePackage(project);
    const game = new StandaloneGame(pkg, root);
    game.start();
    expect(fontFaceSpy).toHaveBeenCalled();
    const lastCall = fontFaceSpy.mock.calls[fontFaceSpy.mock.calls.length - 1];
    expect(lastCall[0]).toBe("PixelFont");
    expect(lastCall[1]).toContain("data:font/ttf");
    game.stop();
  });

  it("registers fonts detected in project.assets (mime font/*)", () => {
    const fakeFontDataUrl = "data:font/woff2;base5AAAA";
    const project = makeBaseProject({
      assets: [{
        id: "af1",
        name: "TitleFont",
        family: "TitleFont",
        url: fakeFontDataUrl,
        mime: "font/woff2",
      }],
      fonts: [], // empty fonts list — fonts should be picked up from assets
    });
    const pkg = makePackage(project);
    const game = new StandaloneGame(pkg, root);
    game.start();
    expect(fontFaceSpy).toHaveBeenCalled();
    const callArg = fontFaceSpy.mock.calls[0]?.[0];
    expect(callArg).toBe("TitleFont");
    game.stop();
  });

  it("does NOT throw when FontFace API is unavailable", () => {
    (globalThis as any).FontFace = undefined;
    const project = makeBaseProject({
      fonts: [{ id: "f1", family: "MissingFont", url: "data:font/ttf;base64,AAAA" }],
    });
    const pkg = makePackage(project);
    // Should not throw — just silently fall back.
    expect(() => {
      const game = new StandaloneGame(pkg, root);
      game.start();
      game.stop();
    }).not.toThrow();
  });
});

describe("play vs editor — animation finish globals", () => {
  let originalApp: HTMLElement | null;
  let root: HTMLElement;
  const originalRaf = globalThis.requestAnimationFrame;
  const originalCancel = globalThis.cancelAnimationFrame;
  let scheduled: FrameRequestCallback[] = [];

  beforeEach(() => {
    originalApp = document.getElementById("app");
    if (originalApp) originalApp.remove();
    root = document.createElement("div");
    root.id = "app";
    document.body.appendChild(root);
    scheduled = [];
    globalThis.requestAnimationFrame = vi.fn((cb: FrameRequestCallback) => {
      scheduled.push(cb);
      return scheduled.length;
    }) as any;
    globalThis.cancelAnimationFrame = vi.fn() as any;
  });

  afterEach(() => {
    globalThis.requestAnimationFrame = originalRaf;
    globalThis.cancelAnimationFrame = originalCancel;
    const app = document.getElementById("app");
    if (app) app.remove();
    if (originalApp) document.body.appendChild(originalApp);
  });

  it("sets _animationName + _animationId before event_animation_finish fires", () => {
    // Build a project with a 2-frame animation, autoplay off, loop off,
    // that finishes immediately on first tick. We capture event firing
    // by adding a script component that listens to event_animation_finish
    // and writes globals into a runtime-side observable place.
    const frame1 = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkAAIAAAoAAv/lxKUAAAAASUVORK5CYII=";
    const frame2 = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkAAIAAAoAAv/lxKUAAAAASUVORK5CYII=";
    const project = makeBaseProject({
      assets: [
        { id: "fa", name: "f1", url: frame1, mime: "image/png" },
        { id: "fb", name: "f2", url: frame2, mime: "image/png" },
      ],
      animationClips: [{
        id: "clipA",
        name: "Walk",
        fps: 12,
        frameAssetIds: ["fa", "fb"],
      }],
      objects: [{
        id: "an1",
        name: "AnimObj",
        type: "node",
        color: "#fff",
        transform: { x: 0, y: 0, sX: 100, sY: 100, rot: 0, z: 0, anchor: "free", opacity: 1, ui: false, visible: true },
        components: [
          { id: "an-sp", type: "sprite" },
          { id: "an-anim", type: "animation", clipId: "clipA", clipName: "Walk", playing: true, loop: false, fps: 12, speed: 1, _idx: 0, _lastTime: 0 },
          {
            id: "an-script",
            type: "script",
            useCode: true,
            // On animation finish, capture globals into globalRAM.
            code: `on animation_finish:
    g._capturedName = g._animationName
    g._capturedId = g._animationId`,
            localVars: [],
          },
        ],
        children: [],
        visible: true,
      }],
    });
    const pkg = makePackage(project);
    const game = new StandaloneGame(pkg, root);
    game.start();
    // Force a finish: set _idx so the next tick exceeds frames.length.
    const obj = (game as any).state.objects[0];
    const animComp = obj.components.find((c: any) => c.type === "animation");
    // Set _lastTime far in the past so delay threshold is exceeded.
    animComp._lastTime = -10000;
    animComp._idx = 1;  // last index, next step will exceed frames.length (2)
    // Run a tick with a large time gap to advance the animation.
    (game as any).tick(5000);
    // Check that _animationName and _animationId were set in globals.
    const g: any = (game as any).state.globals;
    expect(g._capturedName).toBe("Walk");
    expect(g._capturedId).toBe("clipA");
    game.stop();
  });
});

describe("play vs editor — collision exit per-object", () => {
  let originalApp: HTMLElement | null;
  let root: HTMLElement;
  const originalRaf = globalThis.requestAnimationFrame;
  const originalCancel = globalThis.cancelAnimationFrame;

  beforeEach(() => {
    originalApp = document.getElementById("app");
    if (originalApp) originalApp.remove();
    root = document.createElement("div");
    root.id = "app";
    document.body.appendChild(root);
    globalThis.requestAnimationFrame = vi.fn(() => 1) as any;
    globalThis.cancelAnimationFrame = vi.fn() as any;
  });

  afterEach(() => {
    globalThis.requestAnimationFrame = originalRaf;
    globalThis.cancelAnimationFrame = originalCancel;
    const app = document.getElementById("app");
    if (app) app.remove();
    if (originalApp) document.body.appendChild(originalApp);
  });

  it("fires event_collision_exit on BOTH objects with collision globals", () => {
    // Two objects with collision. We directly inject a fake "previous-tick
    // contact" into the runtime's contactKeys Map, then run a tick where the
    // objects are APART (no collision detected) — exit should fire on BOTH
    // objects with proper collision globals set.
    //
    // This bypasses the physics collision-detection pipeline (we're testing
    // the EXIT LOGIC, not the detection).
    const project = makeBaseProject({
      objects: [
        {
          id: "a",
          name: "ObjA",
          type: "node",
          color: "#fff",
          transform: { x: 0, y: 0, sX: 100, sY: 100, rot: 0, z: 0, anchor: "free", opacity: 1, ui: false, visible: true },
          components: [
            { id: "a-sp", type: "sprite", color: "#ff0000" },
            { id: "a-col", type: "collision", collisionType: "rect", width: 100, height: 100, offsetX: 0, offsetY: 0 },
            {
              id: "a-exit-script",
              type: "script",
              useCode: true,
              code: `on collision_exit:
    g._aSawExit = 1
    g._aExitOther = g._collisionName
    g._aExitSelf  = g._collisionSelfName`,
              localVars: [],
            },
          ],
          children: [],
          visible: true,
        },
        {
          id: "b",
          name: "ObjB",
          type: "node",
          color: "#fff",
          transform: { x: 5000, y: 0, sX: 100, sY: 100, rot: 0, z: 0, anchor: "free", opacity: 1, ui: false, visible: true },
          components: [
            { id: "b-sp", type: "sprite", color: "#0000ff" },
            { id: "b-col", type: "collision", collisionType: "rect", width: 100, height: 100, offsetX: 0, offsetY: 0 },
            {
              id: "b-exit-script",
              type: "script",
              useCode: true,
              code: `on collision_exit:
    g._bSawExit = 1
    g._bExitOther = g._collisionName
    g._bExitSelf  = g._collisionSelfName`,
              localVars: [],
            },
          ],
          children: [],
          visible: true,
        },
      ],
    });
    const pkg = makePackage(project);
    const game = new StandaloneGame(pkg, root);
    game.start();
    // PHASE-2: the contact map now lives on the SHARED state
    // (state.physicsContactMap — runtime-core/collisionEvents.ts), not on
    // the shell. Inject a fake previous-tick contact (as if A and B had
    // collided last tick).
    const fakeContact = {
      key: "a|b",
      aId: "a", bId: "b",
      aName: "ObjA", bName: "ObjB",
      normalX: 1, normalY: 0,
      overlapX: 40, overlapY: 0,
    };
    (game as any).state.physicsContactMap = new Map([["a|b", fakeContact]]);
    // Run a tick — B is at x=5000, so no collision will be detected this tick.
    // EXIT HYSTERESIS (contact flicker fix): the pair now counts down a
    // 4-frame grace window before exit fires, so tick past the grace.
    for (let i = 1; i <= 6; i++) {
      (game as any).tick((game as any).lastTime + 20 * i);
    }
    const g: any = (game as any).state.globals;
    expect(g._aSawExit).toBe(1);
    expect(g._bSawExit).toBe(1);
    expect(g._aExitOther).toBe("ObjB");
    expect(g._aExitSelf).toBe("ObjA");
    expect(g._bExitOther).toBe("ObjA");
    expect(g._bExitSelf).toBe("ObjB");
    game.stop();
  });
});

describe("play vs editor — FIT-mode alignment", () => {
  let originalApp: HTMLElement | null;
  let root: HTMLElement;

  beforeEach(() => {
    originalApp = document.getElementById("app");
    if (originalApp) originalApp.remove();
    root = document.createElement("div");
    root.id = "app";
    document.body.appendChild(root);
  });

  afterEach(() => {
    const app = document.getElementById("app");
    if (app) app.remove();
    if (originalApp) document.body.appendChild(originalApp);
  });

  it("FIT mode uses right-aligned transformOrigin (100% 50%)", () => {
    // Editor RunPreview.tsx:434-441 in fit mode:
    //   right: 0; transformOrigin: 100% 50%; transform: translateY(-50%) scale(s)
    // Runtime (before fix): always translate(-50%, -50%) + center origin
    // Runtime (after fix):  right-aligns in fit mode
    const project = makeBaseProject({
      displayMode: "fit",
      objects: [{
        id: "obj1",
        name: "Obj1",
        type: "node",
        color: "#fff",
        transform: { x: 0, y: 0, sX: 100, sY: 100, rot: 0, z: 0, anchor: "free", opacity: 1, ui: false, visible: true },
        components: [{ id: "sp1", type: "sprite", color: "#fff" }],
        children: [],
        visible: true,
      }],
    });
    const pkg = makePackage(project);
    const game = new StandaloneGame(pkg, root);
    game.start();
    const stage = root.querySelector(".applet-stage") as HTMLElement | null;
    expect(stage).not.toBeNull();
    // FIT mode should right-align (transformOrigin contains "100%")
    expect(stage!.style.transformOrigin).toContain("100%");
    expect(stage!.style.transformOrigin).toContain("50%");
    // And use translateY(-50%) (NOT translate(-50%, -50%))
    expect(stage!.style.transform).toContain("translateY(-50%)");
    expect(stage!.style.transform).not.toContain("translate(-50%, -50%)");
    game.stop();
  });

  it("COVER mode uses centered transformOrigin (center center)", () => {
    const project = makeBaseProject({
      displayMode: "cover",
      objects: [{
        id: "obj1",
        name: "Obj1",
        type: "node",
        color: "#fff",
        transform: { x: 0, y: 0, sX: 100, sY: 100, rot: 0, z: 0, anchor: "free", opacity: 1, ui: false, visible: true },
        components: [{ id: "sp1", type: "sprite", color: "#fff" }],
        children: [],
        visible: true,
      }],
    });
    const pkg = makePackage(project);
    const game = new StandaloneGame(pkg, root);
    game.start();
    const stage = root.querySelector(".applet-stage") as HTMLElement | null;
    expect(stage).not.toBeNull();
    expect(stage!.style.transformOrigin).toBe("center center");
    expect(stage!.style.transform).toContain("translate(-50%, -50%)");
    game.stop();
  });
});

describe("play vs editor — FPS cap + dt clamp", () => {
  let originalApp: HTMLElement | null;
  let root: HTMLElement;
  const originalRaf = globalThis.requestAnimationFrame;
  const originalCancel = globalThis.cancelAnimationFrame;

  beforeEach(() => {
    originalApp = document.getElementById("app");
    if (originalApp) originalApp.remove();
    root = document.createElement("div");
    root.id = "app";
    document.body.appendChild(root);
    globalThis.requestAnimationFrame = vi.fn(() => 1) as any;
    globalThis.cancelAnimationFrame = vi.fn() as any;
  });

  afterEach(() => {
    globalThis.requestAnimationFrame = originalRaf;
    globalThis.cancelAnimationFrame = originalCancel;
    const app = document.getElementById("app");
    if (app) app.remove();
    if (originalApp) document.body.appendChild(originalApp);
  });

  it("FPS cap: tick called with 5ms gap is SKIPPED (target = 16.67ms)", () => {
    // The first tick after start() always runs (lastFrameTime=0 → gap is
    // huge). So we call tick ONCE to warm up + set lastFrameTime, then call
    // tick again 5ms later to verify it's skipped.
    //
    // We use ABSOLUTE timestamps captured before the warmup tick (not
    // `lastTime + N` which would be relative to the dynamically-updated
    // lastTime, which changes after each tick).
    const project = makeBaseProject();
    const pkg = makePackage(project);
    const game = new StandaloneGame(pkg, root);
    game.start();
    const g: any = (game as any).state.globals;
    const t0 = (game as any).lastTime;
    // Warm-up tick at t0 + 20 (gap is huge because lastFrameTime=0).
    (game as any).tick(t0 + 20);
    const deltaAfterWarmup = g.delta;
    expect(deltaAfterWarmup).toBeDefined();
    // Second tick at t0 + 25 (5ms after warmup tick).
    // lastFrameTime is now t0+20, so gap = 5ms < 16.67ms target → SKIPPED.
    // delta should NOT change because tick body didn't run.
    (game as any).tick(t0 + 25);
    expect(g.delta).toBe(deltaAfterWarmup);
    game.stop();
  });

  it("FPS cap: tick called with 20ms gap RUNS the body (target = 16.67ms)", () => {
    const project = makeBaseProject();
    const pkg = makePackage(project);
    const game = new StandaloneGame(pkg, root);
    game.start();
    const g: any = (game as any).state.globals;
    // 20ms > 16.67ms target → tick body should execute and set delta.
    (game as any).tick((game as any).lastTime + 20);
    expect(typeof g.delta).toBe("number");
    // delta should be within editor-matching clamp [1/120, 1/15]
    expect(g.delta).toBeGreaterThanOrEqual(1 / 120 - 0.0001);
    expect(g.delta).toBeLessThanOrEqual(1 / 15 + 0.0001);
    game.stop();
  });

  it("dt clamp: real frame gap of 200ms is CLAMPED to 1/15 (not 0.1)", () => {
    // Editor: Math.max(1/120, Math.min(frameDt, 1/15)) → 1/15 = 0.0667
    // Runtime (before fix): Math.min(0.1, Math.max(0.001, ...)) → 0.1 (wrong)
    // Runtime (after fix):  matches editor → 1/15
    const project = makeBaseProject();
    const pkg = makePackage(project);
    const game = new StandaloneGame(pkg, root);
    game.start();
    const g: any = (game as any).state.globals;
    // 200ms frame gap → frameDt = 0.2, clamped to 1/15 = 0.0667
    (game as any).tick((game as any).lastTime + 200);
    expect(g.delta).toBeCloseTo(1 / 15, 4);
    game.stop();
  });
});

describe("play vs editor — visibilitychange listener", () => {
  let originalApp: HTMLElement | null;
  let root: HTMLElement;
  const originalAddEventListener = document.addEventListener.bind(document);
  const originalRemoveEventListener = document.removeEventListener.bind(document);

  beforeEach(() => {
    originalApp = document.getElementById("app");
    if (originalApp) originalApp.remove();
    root = document.createElement("div");
    root.id = "app";
    document.body.appendChild(root);
  });

  afterEach(() => {
    const app = document.getElementById("app");
    if (app) app.remove();
    if (originalApp) document.body.appendChild(originalApp);
  });

  it("attaches visibilitychange listener in start() and detaches in stop()", () => {
    const project = makeBaseProject();
    const pkg = makePackage(project);
    const game = new StandaloneGame(pkg, root);
    // Spy on document.addEventListener
    const addSpy = vi.spyOn(document, "addEventListener");
    const removeSpy = vi.spyOn(document, "removeEventListener");
    game.start();
    // Verify visibilitychange was added.
    const addCalls = addSpy.mock.calls.map((c) => c[0]);
    expect(addCalls).toContain("visibilitychange");
    game.stop();
    // Verify visibilitychange was removed in stop().
    const removeCalls = removeSpy.mock.calls.map((c) => c[0]);
    expect(removeCalls).toContain("visibilitychange");
    addSpy.mockRestore();
    removeSpy.mockRestore();
  });
});
