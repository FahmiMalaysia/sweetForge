/**
 * Tests for self.child / self.child(n) / self.child.props — child hierarchy
 * traversal, mirroring self.parent(n) but going DOWN the tree.
 */
import { describe, expect, it, vi } from "vitest";
import { parseScript, runEvent, type Ctx } from "./scriptEngine";

function makeCtx(): Ctx {
  // Structure: World → Player → Weapon → Bullet → Spark
  const spark = {
    id: "spark", name: "Spark", parentId: "bullet",
    transform: { x: 0, y: 0, sX: 2, sY: 2, rot: 0, opacity: 1 },
    color: "#fff", components: [], props: { energy: 42 }, children: [],
  };
  const bullet = {
    id: "bullet", name: "Bullet", parentId: "weapon",
    transform: { x: 10, y: 0, sX: 5, sY: 5, rot: 0, opacity: 1 },
    color: "#fff", components: [], props: { speed: 300 }, children: [spark],
  };
  const weapon = {
    id: "weapon", name: "Weapon", parentId: "player",
    transform: { x: 10, y: 0, sX: 5, sY: 5, rot: 0, opacity: 1 },
    color: "#fff", components: [], props: { ammo: 30 }, children: [bullet],
  };
  const player = {
    id: "player", name: "Player", parentId: "world",
    transform: { x: 50, y: 50, sX: 30, sY: 30, rot: 0, opacity: 1 },
    color: "#00ff00", components: [], props: { hp: 100 }, children: [weapon],
  };
  const world = {
    id: "world", name: "World", parentId: null,
    transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0, opacity: 1 },
    color: "#fff", components: [], props: {}, children: [player],
  };
  return {
    globals: {}, locals: {},
    objects: [world],
    velocities: [],
    objId: "world",
    camera: { x: 0, y: 0, targetId: null, smooth: 0 },
    globalRAM: {}, storagePrefix: "test:", assets: [], scenes: [],
    loadSceneTarget: null, streamSceneQueue: [], loadingProgress: {},
    streamCompleted: [], waitUntil: 0, functions: {},
    log: vi.fn(), playSound: vi.fn(),
  } as any;
}

describe("self.child / self.child(n) / self.child.props", () => {
  it("self.child(1) returns first child", () => {
    const ctx = makeCtx();
    (ctx as any).objId = "world";
    runEvent(parseScript("on run:\n    l.name = self.child(1).name"), "event_run", ctx);
    expect((ctx.locals as any).name).toBe("Player");
  });

  it("self.child(2) returns grandchild (first child's first child)", () => {
    const ctx = makeCtx();
    (ctx as any).objId = "world";
    runEvent(parseScript("on run:\n    l.name = self.child(2).name"), "event_run", ctx);
    expect((ctx.locals as any).name).toBe("Weapon");
  });

  it("self.child(3) returns great-grandchild", () => {
    const ctx = makeCtx();
    (ctx as any).objId = "world";
    runEvent(parseScript("on run:\n    l.name = self.child(3).name"), "event_run", ctx);
    expect((ctx.locals as any).name).toBe("Bullet");
  });

  it("self.child(4) returns 4 levels deep", () => {
    const ctx = makeCtx();
    (ctx as any).objId = "world";
    runEvent(parseScript("on run:\n    l.name = self.child(4).name"), "event_run", ctx);
    expect((ctx.locals as any).name).toBe("Spark");
  });

  it("self.child(5) returns null when no child at that depth", () => {
    const ctx = makeCtx();
    (ctx as any).objId = "world";
    runEvent(parseScript("on run:\n    l.result = self.child(5)"), "event_run", ctx);
    expect((ctx.locals as any).result).toBeNull();
  });

  it("self.child(1).props.NAME reads child's property", () => {
    const ctx = makeCtx();
    (ctx as any).objId = "world";
    runEvent(parseScript("on run:\n    l.hp = self.child(1).props.hp"), "event_run", ctx);
    expect((ctx.locals as any).hp).toBe(100);
  });

  it("self.child(2).props.NAME reads grandchild's property", () => {
    const ctx = makeCtx();
    (ctx as any).objId = "world";
    runEvent(parseScript("on run:\n    l.ammo = self.child(2).props.ammo"), "event_run", ctx);
    expect((ctx.locals as any).ammo).toBe(30);
  });

  it("self.child(4).props.NAME reads deep child's property", () => {
    const ctx = makeCtx();
    (ctx as any).objId = "world";
    runEvent(parseScript("on run:\n    l.energy = self.child(4).props.energy"), "event_run", ctx);
    expect((ctx.locals as any).energy).toBe(42);
  });

  it("self.child.props.NAME — no-arg form defaults to depth=1", () => {
    const ctx = makeCtx();
    (ctx as any).objId = "world";
    runEvent(parseScript("on run:\n    l.hp = self.child.props.hp"), "event_run", ctx);
    expect((ctx.locals as any).hp).toBe(100);
  });

  it("self.child(1).props.NAME += 1 — modifies child's property in-place", () => {
    const ctx = makeCtx();
    (ctx as any).objId = "world";
    runEvent(parseScript("on run:\n    self.child(1).props.hp += 5"), "event_run", ctx);
    // Player is world's first child — hp should be 105
    const player = (ctx.objects[0] as any).children[0];
    expect(player.props.hp).toBe(105);
  });

  it("self.child(4).props.NAME -= 1 — modifies deep child's property", () => {
    const ctx = makeCtx();
    (ctx as any).objId = "world";
    runEvent(parseScript("on run:\n    self.child(4).props.energy -= 10"), "event_run", ctx);
    // Spark is 4 levels deep — energy should be 32
    const spark = (ctx.objects[0] as any).children[0].children[0].children[0].children[0];
    expect(spark.props.energy).toBe(32);
  });

  it("self.child() with no args returns first child (depth=1)", () => {
    const ctx = makeCtx();
    (ctx as any).objId = "world";
    runEvent(parseScript("on run:\n    l.name = self.child().name"), "event_run", ctx);
    expect((ctx.locals as any).name).toBe("Player");
  });

  it("self.child(1).child(1) — chained child access = self.child(2)", () => {
    const ctx = makeCtx();
    (ctx as any).objId = "world";
    runEvent(parseScript("on run:\n    l.name = self.child(1).child(1).name"), "event_run", ctx);
    expect((ctx.locals as any).name).toBe("Weapon");
  });

  it("child traversal from non-root object", () => {
    const ctx = makeCtx();
    (ctx as any).objId = "player";
    runEvent(parseScript("on run:\n    l.name = self.child(1).name"), "event_run", ctx);
    expect((ctx.locals as any).name).toBe("Weapon");

    runEvent(parseScript("on run:\n    l.name = self.child(2).name"), "event_run", ctx);
    expect((ctx.locals as any).name).toBe("Bullet");
  });
});
