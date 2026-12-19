import { describe, expect, it, vi } from "vitest";
import { flattenWithWorldTransform } from "./childUtils";
import { parseScript, runEvent, type Ctx } from "./scriptEngine";
import type { RenderObject } from "./types";

function obj(id: string, x: number, y: number, sX = 50, sY = 50, extra: any = {}): RenderObject {
  return {
    id,
    name: id,
    transform: { x, y, sX, sY, rot: 0, anchor: "free" },
    color: "#fff",
    components: [],
    children: [],
    ...extra,
  } as RenderObject;
}

describe("scroll offset in flattenWithWorldTransform", () => {
  it("shifts children by the scroll offset (no wrapper)", () => {
    const scroll = obj("scroll", 100, 50, 200, 100, {
      type: "scroll",
      scroll: { x: 30, y: 10 },
      children: [obj("child", 0, 0, 20, 20)],
    });
    const flat = flattenWithWorldTransform([scroll]);
    const child = flat.find((f) => f.obj.id === "child");
    // child world = scroll world + child.local − scroll offset
    expect(child.worldX).toBe(100 + 0 - 30);
    expect(child.worldY).toBe(50 + 0 - 10);
  });

  it("grid auto-positions children by index", () => {
    const grid = obj("grid", 0, 0, 300, 200, {
      type: "grid",
      grid: { columns: 3, cellW: 64, cellH: 64, gapX: 8, gapY: 8, align: "start" },
      children: [
        obj("a", 0, 0, 20, 20),
        obj("b", 0, 0, 20, 20),
        obj("c", 0, 0, 20, 20),
        obj("d", 0, 0, 20, 20),
      ],
    });
    const flat = flattenWithWorldTransform([grid]);
    const a = flat.find((f) => f.obj.id === "a");
    const b = flat.find((f) => f.obj.id === "b");
    const d = flat.find((f) => f.obj.id === "d");
    // a = col0 row0, b = col1 row0, d = col0 row1
    expect(b.worldX - a.worldX).toBe(64 + 8); // cellW + gapX
    expect(d.worldY - a.worldY).toBe(64 + 8); // cellH + gapY
  });

  it("Grid repeat clones a template from data and applies generic property bindings", () => {
    const template = obj("template", 0, 0, 40, 30, { props: { title: "default" } });
    const grid = obj("repeat-grid", 0, 0, 200, 100, {
      type: "grid",
      props: {},
      grid: {
        columns: 2, cellW: 40, cellH: 30, gapX: 5, gapY: 6,
        repeat: {
          sourcePath: "self.grid.repeat.data",
          templateObjectId: "template",
          keyField: "id",
          data: [{ id: "one", title: "Alpha" }, { id: "two", title: "Beta" }, { id: "three", title: "Gamma" }],
          bindings: [{ targetPath: "self.props.title", sourcePath: "title" }],
        },
      },
      children: [template],
    });
    const flat = flattenWithWorldTransform([grid]);
    const copies = flat.filter((f) => f.obj.id.startsWith("template__repeat_"));
    expect(copies).toHaveLength(3);
    expect(copies.map((f) => f.obj.props.title)).toEqual(["Alpha", "Beta", "Gamma"]);
    expect(copies.map((f) => f.obj.id)).toEqual(["template__repeat_one", "template__repeat_two", "template__repeat_three"]);
    expect(flat.some((f) => f.obj.id === "template")).toBe(false);
    expect(copies[1].worldX - copies[0].worldX).toBe(45);
    expect(copies[2].worldY - copies[0].worldY).toBe(36);
  });

});

describe("scroll Python API", () => {
  function makeCtx(): Ctx {
    return {
      globals: {},
      locals: {},
      objects: [
        {
          id: "scroll1",
          name: "Scroll1",
          type: "scroll",
          transform: { x: 0, y: 0, sX: 100, sY: 100, rot: 0 },
          scroll: { x: 0, y: 0, contentW: 300, contentH: 300 },
          color: "#fff",
          components: [],
          children: [],
        },
        { id: "self", name: "Self", transform: { x: 0, y: 0, sX: 50, sY: 50, rot: 0 }, color: "#fff", components: [], children: [] },
      ] as any,
      velocities: [],
      objId: "self",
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

  it("scroll_obj clamps to maxScroll and scroll_obj snapshot reads back", () => {
    const ctx = makeCtx();
    runEvent(
      parseScript('on run:\n    scroll_obj("Scroll1", x=999, y=500)\n    g.sc = scroll_obj("Scroll1")\n    g.sx = g.sc["x"]\n    g.sy = g.sc["y"]'),
      "event_run",
      ctx,
    );
    // maxScroll = content(300) - viewport(100) = 200
    expect((ctx.globals as any).sx).toBe(200);
    expect((ctx.globals as any).sy).toBe(200);
  });

  it("obj.scroll_x / obj.scroll_y attributes read and write", () => {
    const ctx = makeCtx();
    runEvent(
      parseScript('on run:\n    Scroll1.scroll_x = 40\n    g.sx = Scroll1.scroll_x\n    g.sy = Scroll1.scroll_y'),
      "event_run",
      ctx,
    );
    expect((ctx.globals as any).sx).toBe(40);
    expect((ctx.globals as any).sy).toBe(0);
  });
});

describe("scroll content measure with grid inside (fix: scrollbar/max-limit)", () => {
  it("clamps scroll by the grid's EXPANDED cell extents, not the grid box", () => {
    // A scroll (viewport 200x200) containing a GRID (columns=3, cell 64, gap 8)
    // with 12 items (4 rows). Content height must be 4*64 + 3*8 = 280 > 200,
    // so maxScroll on Y must be 80 (not 0 — the old bug measured the grid as
    // one 64x64 box and never scrolled).
    const scroll = {
      id: "scroll1",
      name: "Scroll1",
      type: "scroll",
      transform: { x: 0, y: 0, sX: 200, sY: 200, rot: 0, anchor: "free" },
      scroll: { x: 0, y: 0, contentW: 0, contentH: 0 },
      color: "#fff",
      components: [],
      children: [
        {
          id: "grid1",
          name: "Grid1",
          type: "grid",
          transform: { x: 0, y: 0, sX: 200, sY: 200, rot: 0, anchor: "free" },
          grid: { columns: 3, cellW: 64, cellH: 64, gapX: 8, gapY: 8, align: "start" },
          color: "#fff",
          components: [],
          children: Array.from({ length: 12 }, (_, i) => ({
            id: `item${i}`,
            name: `item${i}`,
            transform: { x: 0, y: 0, sX: 64, sY: 64, rot: 0, anchor: "free" },
            color: "#fff",
            components: [],
            children: [],
          })),
        },
      ],
    };
    const ctx: Ctx = {
      globals: {}, locals: {}, objects: [scroll], velocities: [],
      objId: "scroll1", camera: { x: 0, y: 0, targetId: null, smooth: 0 },
      globalRAM: {}, storagePrefix: "t", assets: [], scenes: [{ id: "menu", name: "Menu" }],
      loadSceneTarget: null, streamSceneQueue: [], loadingProgress: {}, streamCompleted: [],
      waitUntil: 0, functions: {}, log: vi.fn(), playSound: vi.fn(),
    };
    runEvent(parseScript('on run:\n    scroll(y=999)'), "event_run", ctx);
    // Content height = 4 rows: 4*64 + 3*8 = 280. maxScroll = 280 - 200 = 80.
    expect((scroll as any).scroll.y).toBe(80);
  });
});
