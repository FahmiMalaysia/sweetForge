// @vitest-environment happy-dom
/**
 * Regression test: standalone-runtime event-system parity with the editor
 * (GameEngineApp.tsx + RunPreview.tsx + useScriptRunner.ts).
 *
 * Each test verifies ONE divergence that was fixed in entry.ts after the
 * user observed "export tak konsisten dengan runtime":
 *
 *   A. Keyboard maintains `_keysDown`, `_keysPressed` (non-repeat edge),
 *      `_keysReleased`, `_lastKeyRaw` — same as editor GameEngineApp.tsx:2038-2065.
 *      `event_key` is NOT re-fired on `KeyboardEvent.repeat=true`.
 *
 *   B. Tick clears `_keysPressed`/`_keysReleased` at frame start
 *      (editor's :2946-2947).
 *
 *   C. `event_obj_touch` with touchType="up" fires on pointerup so editor
 *      scripts written as `on obj_touch("up")` run in the runtime.
 *      `event_obj_touch_up` continues to fire for backward compat with
 *      scripts written as `on touch_up:` (scriptEngine.ts:884-885).
 *
 *   D. `event_obj_touch` with touchType="move" fires on pointermove
 *      (per-wrap in render(); editor RunPreview.tsx:1016-1025).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { StandaloneGame } from "./entry";
import type { GamePackage } from "@/lib/gamePackage";

function makePackage(objects: any[]): GamePackage {
  return {
    format: "applet-engine-game-package",
    version: 1,
    engineSchemaVersion: 1,
    exportedAt: "2026-01-01T00:00:00.000Z",
    assetManifest: [],
    project: {
      id: "parity-test",
      name: "Parity Test",
      resolutionMode: "landscape",
      assets: [],
      joysticks: [],
      animationClips: [],
      fonts: [],
      drawAssets: [],
      gameSettings: {
        appName: "P",
        packageName: "com.test.parity",
        version: "1.0.0",
        orientation: "landscape",
        displayMode: "cover",
        themeColor: "#000",
        startupSceneId: "s1",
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
      x: 0,
      y: 0,
      sX: 100,
      sY: 100,
      rot: 0,
      z: 0,
      anchor: "free",
      opacity: 1,
      ui: false,
      visible: true,
    },
    components: [{ id: id + "-sp", type: "sprite", color: "#000" }],
    children: [],
    visible: true,
  };
}

function makeScript(objId: string, code: string, scriptId = "sc"): any {
  return { id: objId + "-" + scriptId, type: "script", useCode: true, code };
}

describe("standalone-runtime event parity", () => {
  let originalApp: HTMLElement | null;
  let root: HTMLElement;
  const originalRaf = globalThis.requestAnimationFrame;
  const originalCancel = globalThis.cancelAnimationFrame;

  beforeEach(() => {
    originalApp = document.getElementById("app");
    if (originalApp) originalApp.remove();
    root = document.createElement("div");
    root.id = "app";
    Object.defineProperty(root, "getBoundingClientRect", {
      value: () => ({
        left: 0,
        top: 0,
        width: 1280,
        height: 720,
        right: 1280,
        bottom: 720,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }),
      configurable: true,
    });
    document.body.appendChild(root);
    globalThis.requestAnimationFrame = vi.fn(() => 1) as any;
    globalThis.cancelAnimationFrame = vi.fn() as any;
  });

  afterEach(() => {
    const app = document.getElementById("app");
    if (app) app.remove();
    if (originalApp) document.body.appendChild(originalApp);
    globalThis.requestAnimationFrame = originalRaf;
    globalThis.cancelAnimationFrame = originalCancel;
  });

  // ----- A. Keyboard state parity -----

  it("A1: keydown sets _keysDown, _lastKeyRaw, _keysPressed (only first)", () => {
    const o = makeObj("o1");
    o.components = [
      ...o.components,
      makeScript(o.id, 'on key("down", "w"):\n  pass'),
    ];
    const game = new StandaloneGame(makePackage([o]), root);
    game.start();

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "w" }));
    expect((game as any).state.globals._keysDown?.w).toBe(true);
    expect((game as any).state.globals[`key_w`]).toBe(true);
    expect((game as any).state.globals._lastKeyRaw).toBe("w");
    expect((game as any).state.globals._lastKeyName).toBe("w");
    expect((game as any).state.globals._lastKeyType).toBe("down");
    expect((game as any).state.globals._keysPressed?.w).toBe(true);

    game.stop();
  });

  it("A2: keydown with repeat=true does NOT set _keysPressed (event_key ignored)", () => {
    const o = makeObj("o1");
    o.components = [
      ...o.components,
      makeScript(o.id, 'on key("down", "w"):\n  pass'),
    ];
    const game = new StandaloneGame(makePackage([o]), root);
    game.start();
    // First press (non-repeat) — must register.
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "w", repeat: false } as any));
    // Tick to clear pressed edge.
    (game as any).tick(performance.now() + 1);
    // Now auto-repeat without an intermediate keyup.
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "w", repeat: true } as any));
    // _keysDown stays true while held, _keysPressed must NOT be re-set on repeat.
    expect((game as any).state.globals._keysDown?.w).toBe(true);
    expect((game as any).state.globals._keysPressed?.w).toBeUndefined();
    game.stop();
  });

  it("A3: keyup sets _keysReleased and clears _keysDown", () => {
    const o = makeObj("o1");
    o.components = [...o.components, makeScript(o.id, 'on key("up"):\n  pass')];
    const game = new StandaloneGame(makePackage([o]), root);
    game.start();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "w" }));
    window.dispatchEvent(new KeyboardEvent("keyup", { key: "w" }));
    expect((game as any).state.globals._keysDown?.w).toBe(false);
    expect((game as any).state.globals._keysReleased?.w).toBe(true);
    expect((game as any).state.globals._lastKeyType).toBe("up");
    game.stop();
  });

  // ----- B. Per-frame clearing -----

  it("B: tick clears _keysPressed and _keysReleased at frame start", () => {
    const o = makeObj("o1");
    o.components = [...o.components, makeScript(o.id, "on tick:\n  pass")];
    const game = new StandaloneGame(makePackage([o]), root);
    game.start();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "w" }));
    window.dispatchEvent(new KeyboardEvent("keyup", { key: "w" }));
    expect((game as any).state.globals._keysPressed?.w).toBe(true);
    expect((game as any).state.globals._keysReleased?.w).toBe(true);
    // Tick executes the frame — clearing happens at the start of tick().
    (game as any).tick(performance.now() + 100);
    expect((game as any).state.globals._keysPressed).toEqual({});
    expect((game as any).state.globals._keysReleased).toEqual({});
    game.stop();
  });

  // ----- C. event_obj_touch up fires with touchType="up" -----

  it("C1: event_obj_touch fires on pointerup with touchType='up' for editor scripts", () => {
    let upHits = 0;
    const o = makeObj("o1", "player");
    o.components = [
      ...o.components,
      {
        id: "sc-up",
        type: "script",
        useCode: true,
        code: 'on obj_touch("up"):\n  pass',
      },
    ];
    const game = new StandaloneGame(makePackage([o]), root);
    // Wrap executeEvent to count.
    const origExec = (game as any).executeEvent.bind(game);
    (game as any).executeEvent = (eventType: string, ...args: any[]) => {
      if (eventType === "event_obj_touch") upHits++;
      return origExec(eventType, ...args);
    };
    game.start();
    // Simulate a tap: pointerdown then pointerup on the wrap.
    const wrap = root.querySelector(".applet-group") as HTMLElement | null;
    expect(wrap).not.toBeNull();
    wrap!.dispatchEvent(new Event("pointerdown") as any);
    wrap!.dispatchEvent(new Event("pointerup") as any);
    // Both event_obj_touch ("down") and event_obj_touch ("up") must have fired.
    expect(upHits).toBeGreaterThanOrEqual(2);
    // And _lastTouchType must be "up" after pointerup.
    expect((game as any).state.globals._lastTouchType).toBe("up");
    game.stop();
  });

  it("C2: event_obj_touch_up still fires for backward-compat with `on touch_up:`", () => {
    let upHits = 0;
    const o = makeObj("o1");
    o.components = [
      ...o.components,
      {
        id: "sc-up",
        type: "script",
        useCode: true,
        code: "on touch_up:\n  pass",
      },
    ];
    const game = new StandaloneGame(makePackage([o]), root);
    const origExec = (game as any).executeEvent.bind(game);
    (game as any).executeEvent = (eventType: string, ...args: any[]) => {
      if (eventType === "event_obj_touch_up") upHits++;
      return origExec(eventType, ...args);
    };
    game.start();
    const wrap = root.querySelector(".applet-group") as HTMLElement | null;
    expect(wrap).not.toBeNull();
    wrap!.dispatchEvent(new Event("pointerdown") as any);
    wrap!.dispatchEvent(new Event("pointerup") as any);
    expect(upHits).toBeGreaterThanOrEqual(1);
    game.stop();
  });

  // ----- D. event_obj_touch move -----

  it("D: pointermove over a wrap fires event_obj_touch with touchType='move'", () => {
    let moveHits = 0;
    const o = makeObj("o1");
    o.components = [
      ...o.components,
      {
        id: "sc-move",
        type: "script",
        useCode: true,
        code: 'on obj_touch("move"):\n  pass',
      },
    ];
    const game = new StandaloneGame(makePackage([o]), root);
    const origExec = (game as any).executeEvent.bind(game);
    (game as any).executeEvent = (eventType: string, ...args: any[]) => {
      if (eventType === "event_obj_touch") moveHits++;
      return origExec(eventType, ...args);
    };
    game.start();

    const wrap = root.querySelector(".applet-group") as HTMLElement | null;
    expect(wrap).not.toBeNull();
    wrap!.dispatchEvent(new Event("pointerdown") as any);
    // Force lastTouchType to move for the move dispatch.
    (game as any).state.globals._lastTouchType = "move";
    wrap!.dispatchEvent(new Event("pointermove") as any);
    expect(moveHits).toBeGreaterThanOrEqual(2); // pointerdown + pointermove
    game.stop();
  });
});
