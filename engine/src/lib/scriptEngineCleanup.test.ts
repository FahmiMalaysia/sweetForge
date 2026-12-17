// @vitest-environment happy-dom
/**
 * Cleanup 2026 tests:
 *  1. on key("W") — single key, no type
 *  2. on key("W","V") — multiple keys (ANY match)
 *  3. on key("down","w") — backward compat (type + key)
 *  4. Removed aliases (click/tap/press/touch_down/touchdown/keyboard/
 *     anim_finish/touchup) now fall back to event_<name> — they should NOT
 *     fire on touch/key events anymore.
 */
import { describe, it, expect } from "vitest";
import { parseScript, runEvent } from "./scriptEngine";

function makeCtx(objects: any[] = []) {
  return {
    globals: {} as Record<string, any>,
    locals: {} as Record<string, any>,
    objects,
    velocities: [] as any[],
    camera: {} as any,
    globalRAM: {} as any,
    storagePrefix: "test:",
    assets: [] as any[],
    animationClips: [] as any[],
    scenes: [] as any[],
    _activeSceneId: "",
    loadSceneTarget: null as string | null,
    localization: null as any,
    activeLocale: "en",
    setLocale: (l: string) => l,
    translate: (k: string, f?: string) => f ?? k,
    waitUntil: 0,
    functions: {},
    typewriters: {},
    streamSceneQueue: [],
    loadingProgress: {},
    streamCompleted: [],
    createdIds: [] as string[],
    runtimeErrors: [] as any[],
    audioElements: {},
    setCameraShake: () => {},
    log: () => {},
    playSound: () => {},
    stopSound: () => {},
    pauseSound: () => {},
    resumeSound: () => {},
    setVolume: () => {},
    loopSound: () => {},
    _allObjectNames: [],
    _allSoundNames: [],
    cameraShake: { intensity: 0, until: 0 },
  } as any;
}

describe("CLEANUP 2026 — on key multi-key syntax", () => {
  it("on key(\"W\") fires when W pressed (targetName = 'w')", () => {
    const ctx = makeCtx();
    runEvent(
      parseScript('on key("W"):\n    g.fired = 1'),
      "event_key",
      ctx,
      "down",
      "w",
    );
    expect(ctx.globals.fired).toBe(1);
  });

  it("on key(\"W\") does NOT fire for a different key", () => {
    const ctx = makeCtx();
    runEvent(
      parseScript('on key("W"):\n    g.fired = 1'),
      "event_key",
      ctx,
      "down",
      "a",
    );
    expect(ctx.globals.fired).toBeUndefined();
  });

  it("on key(\"W\",\"V\") fires when ANY listed key matches", () => {
    const ctx = makeCtx();
    runEvent(
      parseScript('on key("W", "V"):\n    g.fired = 1'),
      "event_key",
      ctx,
      "down",
      "v",
    );
    expect(ctx.globals.fired).toBe(1);
  });

  it("on key(\"W\",\"B\",\"N\") fires for the 3rd key", () => {
    const ctx = makeCtx();
    runEvent(
      parseScript('on key("W", "B", "N"):\n    g.fired = 1'),
      "event_key",
      ctx,
      "down",
      "n",
    );
    expect(ctx.globals.fired).toBe(1);
  });

  it("on key(\"down\",\"w\") backward compat still works", () => {
    const ctx = makeCtx();
    runEvent(
      parseScript('on key("down", "w"):\n    g.fired = 1'),
      "event_key",
      ctx,
      "down",
      "w",
    );
    expect(ctx.globals.fired).toBe(1);
  });

  it("on key(\"up\",\"w\") fires only on keyup", () => {
    const ctx = makeCtx();
    runEvent(
      parseScript('on key("up", "w"):\n    g.fired = 1'),
      "event_key",
      ctx,
      "down",   // wrong type
      "w",
    );
    expect(ctx.globals.fired).toBeUndefined();
    const ctx2 = makeCtx();
    runEvent(
      parseScript('on key("up", "w"):\n    g.fired = 1'),
      "event_key",
      ctx2,
      "up",
      "w",
    );
    expect(ctx2.globals.fired).toBe(1);
  });
});

describe("CLEANUP 2026 — removed aliases", () => {
  it("on click: no longer maps to event_obj_touch", () => {
    const ctx = makeCtx();
    // After cleanup, "click" is not in the alias map → maps to event_click
    // which the runtime never fires. Touch should NOT trigger it.
    runEvent(
      parseScript("on click:\n    g.fired = 1"),
      "event_obj_touch",
      ctx,
      "down",
      "button",
    );
    expect(ctx.globals.fired).toBeUndefined();
  });

  it("on touch_down: no longer maps to event_obj_touch", () => {
    const ctx = makeCtx();
    runEvent(
      parseScript("on touch_down:\n    g.fired = 1"),
      "event_obj_touch",
      ctx,
      "down",
      "button",
    );
    expect(ctx.globals.fired).toBeUndefined();
  });

  it("on keyboard: no longer maps to event_key", () => {
    const ctx = makeCtx();
    runEvent(
      parseScript('on keyboard:\n    g.fired = 1'),
      "event_key",
      ctx,
      "down",
      "w",
    );
    expect(ctx.globals.fired).toBeUndefined();
  });

  it("on touch_up: STILL works (canonical)", () => {
    const ctx = makeCtx();
    // Real runtime fires event_obj_touch_up on the touched object with an
    // EMPTY targetName (targetObjectId is passed separately). So we call
    // with targetName = "" here.
    runEvent(
      parseScript("on touch_up:\n    g.fired = 1"),
      "event_obj_touch_up",
      ctx,
      "up",
      "",
    );
    expect(ctx.globals.fired).toBe(1);
  });
});
