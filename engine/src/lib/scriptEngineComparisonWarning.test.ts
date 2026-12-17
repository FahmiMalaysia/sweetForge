// @vitest-environment happy-dom
/**
 * ANALYSIS (kes "l.left sentiasa false"): get_velocity() pulangkan objek
 * {vx, vy, vrot}, jadi `if g.posP < 0` membandingkan TABLE dengan nombor —
 * JS menghasilkan NaN → sentiasa false, senyap. Enjin kini merekod amaran
 * runtime yang menerangkan punca dan menyarankan get_velocity_x().
 */
import { describe, it, expect } from "vitest";
import { parseScript, runEvent } from "./scriptEngine";

function makeCtx() {
  return {
    globals: {} as Record<string, any>,
    locals: {} as Record<string, any>,
    objects: [] as any[],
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
    functions: {} as Record<string, any>,
    typewriters: {} as any,
    streamSceneQueue: [] as any[],
    loadingProgress: {} as Record<string, any>,
    streamCompleted: [] as any[],
    createdIds: [] as string[],
    runtimeErrors: [] as any[],
    audioElements: {} as Record<string, any>,
    setCameraShake: () => {},
    log: () => {},
    playSound: () => {},
    stopSound: () => {},
    pauseSound: () => {},
    resumeSound: () => {},
    setVolume: () => {},
    loopSound: () => {},
    _allObjectNames: [] as string[],
    _allSoundNames: [] as string[],
    cameraShake: { intensity: 0, until: 0 },
    objId: "self",
  } as any;
}

describe("perbandingan table vs nombor — amaran runtime (analisis l.left)", () => {
  it("table < nombor → false + amaran yang menyarankan get_velocity_x", () => {
    const ctx = makeCtx();
    // Simulasi: g.posP = get_velocity("Player") → objek {vx, vy, vrot}.
    ctx.globals.posP = { vx: -300, vy: 0, vrot: 0 };
    runEvent(
      parseScript("on run:\n    if g.posP < 0:\n        l.left = True\n    else:\n        l.left = False\n    print_debug(\"l.left\", l.left)"),
      "event_run",
      ctx,
    );
    expect(ctx.locals.left).toBe(false);
    const warn = ctx.runtimeErrors.find(
      (e: any) => e.type === "warning" && String(e.msg).includes("get_velocity_x"),
    );
    expect(warn).toBeTruthy();
  });

  it("nombor negatif < 0 kekal betul tanpa amaran (tiada regresi)", () => {
    const ctx = makeCtx();
    ctx.globals.posP = -300;
    runEvent(
      parseScript("on run:\n    if g.posP < 0:\n        l.left = True\n    else:\n        l.left = False"),
      "event_run",
      ctx,
    );
    expect(ctx.locals.left).toBe(true);
    expect(ctx.runtimeErrors.filter((e: any) => e.type === "warning").length).toBe(0);
  });

  it("nombor positif → else branch berfungsi (false) tanpa amaran", () => {
    const ctx = makeCtx();
    ctx.globals.posP = 300;
    runEvent(
      parseScript("on run:\n    if g.posP < 0:\n        l.left = True\n    else:\n        l.left = False"),
      "event_run",
      ctx,
    );
    expect(ctx.locals.left).toBe(false);
    expect(ctx.runtimeErrors.filter((e: any) => e.type === "warning").length).toBe(0);
  });
});
