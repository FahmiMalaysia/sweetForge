import { describe, expect, it, vi } from "vitest";
import { parseScript, runEvent, type Ctx } from "./scriptEngine";

function makeContext(): Ctx {
  return {
    globals: {},
    locals: {},
    objects: [
      {
        id: "parent",
        name: "Parent",
        transform: { x: 100, y: 50, sX: 1, sY: 1, rot: 30 },
        color: "#fff",
        components: [],
        children: [
          {
            id: "child",
            name: "Child",
            parentId: "parent",
            transform: { x: 10, y: 20, sX: 1, sY: 1, rot: 5 },
            color: "#fff",
            components: [],
            children: [],
          },
        ],
      },
      {
        id: "self",
        name: "Self",
        transform: { x: 0, y: 0, sX: 50, sY: 50, rot: 0 },
        color: "#fff",
        components: [],
        children: [],
      },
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

describe("transform world coordinates (Python API)", () => {
  it("get_world_x/y/rotation walk the parent chain (orbit — offset di-putar ikut rot parent)", () => {
    const ctx = makeContext();
    runEvent(
      parseScript('on run:\n    g.wx = get_world_x("Child")\n    g.wy = get_world_y("Child")\n    g.wr = get_world_rotation("Child")'),
      "event_run",
      ctx,
    );
    // v2.0.2 ORBIT: world = parent(100,50,rot30) + R(30°)·(10,20)
    //  x = 100 + 10·cos30 − 20·sin30 = 98.66025403784439
    //  y =  50 + 10·sin30 + 20·cos30 = 72.32050807568877
    expect((ctx.globals as any).wx).toBeCloseTo(98.66025403784439, 6);
    expect((ctx.globals as any).wy).toBeCloseTo(72.32050807568877, 6);
    expect((ctx.globals as any).wr).toBe(35); // rot kekal aditif: 30 + 5
  });

  it("transform_obj() snapshot x/y stay LOCAL (parent-relative)", () => {
    const ctx = makeContext();
    runEvent(
      parseScript('on run:\n    g.t = transform_obj("Child")\n    g.lx = g.t["x"]\n    g.ly = g.t["y"]'),
      "event_run",
      ctx,
    );
    expect((ctx.globals as any).lx).toBe(10);
    expect((ctx.globals as any).ly).toBe(20);
  });

  it("object attributes world_x / world_y / world_rot work in expressions", () => {
    const ctx = makeContext();
    runEvent(
      parseScript('on run:\n    g.ax = Child.world_x\n    g.ay = Child.world_y\n    g.ar = Child.world_rot'),
      "event_run",
      ctx,
    );
    // v2.0.2 ORBIT: sama dengan test get_world_* di atas.
    expect((ctx.globals as any).ax).toBeCloseTo(98.66025403784439, 6);
    expect((ctx.globals as any).ay).toBeCloseTo(72.32050807568877, 6);
    expect((ctx.globals as any).ar).toBe(35);
  });

  it("transform() accepts opacity / ui / anchor / scale (consistent with editor)", () => {
    const ctx = makeContext();
    runEvent(
      parseScript('on run:\n    transform(opacity=0.5, ui=True, anchor="tl", scale=2)'),
      "event_run",
      ctx,
    );
    const t = ctx.objects.find((o: any) => o.id === "self")!.transform as any;
    expect(t.opacity).toBe(0.5);
    expect(t.ui).toBe(true);
    expect(t.anchor).toBe("tl");
    expect(t.sX).toBe(2);
    expect(t.sY).toBe(2);
  });

  it("transform() clamps opacity to 0..1 and transforms named objects", () => {
    const ctx = makeContext();
    runEvent(
      parseScript('on run:\n    transform_obj("Child", x=99, opacity=5, ui=False)'),
      "event_run",
      ctx,
    );
    const child = ctx.objects.find((o: any) => o.id === "parent")!.children[0];
    expect(child.transform.x).toBe(99);
    expect(child.transform.opacity).toBe(1); // clamped
    expect(child.transform.ui).toBe(false);
  });

  it("visible attribute: default true, read/write via transform() and attributes", () => {
    const ctx = makeContext();
    // default = visible
    runEvent(
      parseScript('on run:\n    g.vis_default = Self.visible'),
      "event_run",
      ctx,
    );
    expect((ctx.globals as any).vis_default).toBe(true);

    // transform(visible=False)
    runEvent(
      parseScript('on run:\n    transform(visible=False)'),
      "event_run",
      ctx,
    );
    const self = ctx.objects.find((o: any) => o.id === "self")!.transform as any;
    expect(self.visible).toBe(false);

    // read back as False
    runEvent(
      parseScript('on run:\n    g.vis_off = Self.visible'),
      "event_run",
      ctx,
    );
    expect((ctx.globals as any).vis_off).toBe(false);

    // attribute write turns it back on
    runEvent(
      parseScript('on run:\n    Self.visible = True'),
      "event_run",
      ctx,
    );
    expect(self.visible).toBe(true);
  });
});
