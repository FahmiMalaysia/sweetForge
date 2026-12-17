/**
 * ARRAY (LIST) SYNTAX ANALYSIS — Python-style list behaviour in the engine.
 *
 * Laporan pengguna: "analisis adakah array syntax python itu berfungsi
 * dengan baik?" — fail ini ialah ANALISIS boleh-jalan: setiap `it()` ialah
 * satu ciri Python yang didokumenkan (header scriptEngine.ts + registry
 * SCRIPT_METHODS). Keputusan lulus/gagal = jawapan analisis.
 *
 * Dokumen sumber:
 *  - scriptEngine.ts header: Lists, index read/write, len(), for-each
 *  - scriptApiRegistry SCRIPT_METHODS: array.append(x), array.len(),
 *    array.length (alias)
 */
import { describe, it, expect } from "vitest";
import { parseScript, runEvent } from "@/lib/scriptEngine";

function makeCtx(objects: any[] = []) {
  return {
    globals: { _allObjectNames: objects.map((o) => o.name) } as Record<string, any>,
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
    objId: objects[0]?.id || "",
  } as any;
}

function run(code: string) {
  const ctx = makeCtx();
  runEvent(parseScript(code), "event_run", ctx);
  return ctx;
}

describe("ANALYSIS: Python-style list (array) syntax", () => {
  it("create + read: g.items = [1, 2, 3]; g.items[1] → 2", () => {
    const ctx = run("on run:\n    g.items = [1, 2, 3]\n    g.second = g.items[1]");
    expect(ctx.globals.items).toEqual([1, 2, 3]);
    expect(ctx.globals.second).toBe(2);
  });

  it("index write: g.items[0] = 99", () => {
    const ctx = run("on run:\n    g.items = [1, 2, 3]\n    g.items[0] = 99");
    expect(ctx.globals.items[0]).toBe(99);
  });

  it("len() — length of list", () => {
    const ctx = run("on run:\n    g.items = [10, 20, 30]\n    g.n = len(g.items)");
    expect(ctx.globals.n).toBe(3);
  });

  it("mixed types in one list", () => {
    const ctx = run('on run:\n    g.mixed = [1, "two", True]\n    g.t = g.mixed[1]');
    expect(ctx.globals.mixed[0]).toBe(1);
    expect(ctx.globals.t).toBe("two");
    expect(ctx.globals.mixed[2]).toBe(true);
  });

  it("nested list + chained index: g.grid[1][0]", () => {
    const ctx = run("on run:\n    g.grid = [[1, 2], [3, 4]]\n    g.v = g.grid[1][0]");
    expect(ctx.globals.v).toBe(3);
  });

  it("for-in over list", () => {
    const ctx = run("on run:\n    g.total = 0\n    g.items = [1, 2, 3]\n    for item in g.items:\n        g.total += item");
    expect(ctx.globals.total).toBe(6);
  });

  it("append method: g.items.append(4)", () => {
    const ctx = run("on run:\n    g.items = [1, 2, 3]\n    g.items.append(4)\n    g.n = len(g.items)");
    expect(ctx.globals.items).toEqual([1, 2, 3, 4]);
    expect(ctx.globals.n).toBe(4);
  });

  it("arithmetic on list items (index read inside expression)", () => {
    const ctx = run("on run:\n    g.items = [10, 5]\n    g.diff = g.items[0] - g.items[1]");
    expect(ctx.globals.diff).toBe(5);
  });

  it("list survives between on run and on tick (same ctx)", () => {
    const ctx = makeCtx();
    runEvent(parseScript("on run:\n    g.wave = [1, 2]"), "event_run", ctx);
    runEvent(parseScript("on tick:\n    g.wave.append(3)"), "event_tick", ctx);
    expect(ctx.globals.wave).toEqual([1, 2, 3]);
  });

  it("empty list + conditional append", () => {
    const ctx = run("on run:\n    g.hits = []\n    if True:\n        g.hits.append(7)");
    expect(ctx.globals.hits).toEqual([7]);
  });

  it("list of dicts (game pattern: inventory)", () => {
    const ctx = run('on run:\n    g.inv = [{"name": "sword", "dmg": 5}]\n    g.dmg = g.inv[0]["dmg"]');
    expect(ctx.globals.dmg).toBe(5);
  });

  it("negative index — Python a[-1] = last item", () => {
    const ctx = run("on run:\n    g.items = [1, 2, 3]\n    g.last = g.items[-1]");
    expect(ctx.globals.last).toBe(3);
  });
});
