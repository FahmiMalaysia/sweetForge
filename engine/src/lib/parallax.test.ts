import { describe, expect, it, vi } from "vitest";
import { parseScript, runEvent, type Ctx } from "./scriptEngine";
import { computeParallaxFactors } from "./childUtils";
import type { RenderObject } from "./types";

function obj(id: string, x: number, y: number, extra: any = {}, children: RenderObject[] = []): RenderObject {
  return {
    id,
    name: id,
    transform: { x, y, sX: 50, sY: 50, rot: 0, anchor: "free" },
    color: "#fff",
    components: [],
    children,
    ...extra,
  } as RenderObject;
}

function makeCtx(parallax: any): Ctx {
  return {
    globals: {},
    locals: {},
    objects: [parallax],
    velocities: [],
    objId: parallax.id,
    camera: { x: 0, y: 0, targetId: null, smooth: 0 },
    globalRAM: {},
    storagePrefix: "test:",
    assets: [],
    scenes: [{ id: "menu", name: "Menu" }],
    loadSceneTarget: null,
    streamSceneQueue: [],
    loadingProgress: {},
    streamCompleted: [],
    waitUntil: 0,
    functions: {},
    log: vi.fn(),
    playSound: vi.fn(),
  };
}

describe("parallax factors (render-only, inherited)", () => {
  it("inherits + composes factor down the tree", () => {
    const tree = [
      obj("far", 0, 0, { type: "parallax", parallax: { factorX: 0.5, factorY: 0.5 } }, [
        obj("mountain", 0, 0, {}, [obj("peak", 0, 0)]),
      ]),
      obj("player", 0, 0),
    ];
    const factors = computeParallaxFactors(tree);
    expect(factors.get("far")?.x).toBe(0.5);
    expect(factors.get("mountain")?.x).toBe(0.5);
    expect(factors.get("peak")?.x).toBe(0.5); // inherited
    expect(factors.get("player")?.x).toBe(1); // normal
  });

  it("nested parallax composes (0.5 × 0.5 = 0.25)", () => {
    const tree = [
      obj("a", 0, 0, { type: "parallax", parallax: { factorX: 0.5, factorY: 0.5 } }, [
        obj("b", 0, 0, { type: "parallax", parallax: { factorX: 0.5, factorY: 0.5 } }, [
          obj("c", 0, 0),
        ]),
      ]),
    ];
    const factors = computeParallaxFactors(tree);
    expect(factors.get("c")?.x).toBeCloseTo(0.25, 5);
  });
});

describe("parallax Python access — generic dot-notation, NO new builtin", () => {
  it("reads obj.parallax.factorX via plain attribute path", () => {
    const p = obj("Parallax", 0, 0, { type: "parallax", parallax: { factorX: 0.4, factorY: 0.6 } });
    const ctx = makeCtx(p);
    runEvent(parseScript("on run:\n    g.fx = Parallax.parallax.factorX\n    g.fy = Parallax.parallax.factorY"), "event_run", ctx);
    expect((ctx.globals as any).fx).toBe(0.4);
    expect((ctx.globals as any).fy).toBe(0.6);
  });

  it("writes obj.parallax.factorX = 0.9 via plain attribute assignment", () => {
    const p = obj("Parallax", 0, 0, { type: "parallax", parallax: { factorX: 0.4, factorY: 0.6 } });
    const ctx = makeCtx(p);
    runEvent(parseScript("on run:\n    Parallax.parallax.factorX = 0.9"), "event_run", ctx);
    expect((ctx.objects as any)[0].parallax.factorX).toBe(0.9);
    expect((ctx.objects as any)[0].parallax.factorY).toBe(0.6); // untouched
  });

  it("generic set_property / get_property work for parallax too (no new fn)", () => {
    const p = obj("Parallax", 0, 0, { type: "parallax", parallax: { factorX: 0.4, factorY: 0.6 } });
    const ctx = makeCtx(p);
    runEvent(
      parseScript('on run:\n    set_property("Parallax", "parallax.factorY", 0.2)\n    g.fy = get_property("Parallax", "parallax.factorY")'),
      "event_run",
      ctx,
    );
    expect((ctx.globals as any).fy).toBe(0.2);
    expect((ctx.objects as any)[0].parallax.factorY).toBe(0.2);
  });
});
