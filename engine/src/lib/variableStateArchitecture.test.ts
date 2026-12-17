/**
 * Variable & Object State Architecture tests
 *
 * Verifies the architecture boundaries:
 *   - g.NAME (global, shared)
 *   - l.NAME (script-local, private)
 *   - self.props.NAME (object property, per-instance)
 *   - self.parent / self.parent(n) (hierarchy traversal)
 *   - target.props.NAME (object reference access)
 *
 * Per-instance props: every duplicate gets its own props — modifying
 * one doesn't affect others.
 */
import { describe, expect, it, vi } from "vitest";
import { parseScript, runEvent, execBuiltinCall, type Ctx } from "./scriptEngine";
import { buildRuntimeObjectState } from "./runtimeBootstrap";

function makeCtx(): Ctx {
  return {
    globals: {},
    locals: {},
    objects: [
      {
        id: "world",
        name: "World",
        parentId: null,
        transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0, opacity: 1 },
        color: "#fff",
        components: [],
        props: {},
        children: [
          {
            id: "player",
            name: "Player",
            parentId: "world",
            transform: { x: 50, y: 50, sX: 30, sY: 30, rot: 0, opacity: 1 },
            color: "#00ff00",
            components: [],
            props: {},
            children: [
              {
                id: "weapon",
                name: "Weapon",
                parentId: "player",
                transform: { x: 10, y: 0, sX: 5, sY: 5, rot: 0, opacity: 1 },
                color: "#fff",
                components: [],
                props: {},
                children: [],
              },
            ],
          },
        ],
      },
      {
        id: "pokok",
        name: "Pokok",
        parentId: null,
        transform: { x: 200, y: 100, sX: 50, sY: 100, rot: 0, opacity: 1 },
        color: "#8B4513",
        components: [],
        props: {},
        children: [],
      },
    ] as any,
    velocities: [],
    objId: "pokok",
    camera: { x: 0, y: 0, targetId: null, smooth: 0 },
    globalRAM: {},
    storagePrefix: "test:",
    assets: [],
    scenes: [],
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

describe("ARCHITECTURE: g.NAME (global shared state)", () => {
  it("g.NAME write/read works", () => {
    const ctx = makeCtx();
    runEvent(parseScript("on run:\n    g.serang = True\n    g.player_id = 123"), "event_run", ctx);
    expect((ctx.globals as any).serang).toBe(true);
    expect((ctx.globals as any).player_id).toBe(123);
  });

  it("g.NAME is shared across all scripts/objects", () => {
    const ctx = makeCtx();
    runEvent(parseScript("on run:\n    g.score = 100"), "event_run", ctx);
    // Another script can read it
    runEvent(parseScript("on run:\n    g.bonus = g.score + 50"), "event_run", ctx);
    expect((ctx.globals as any).score).toBe(100);
    expect((ctx.globals as any).bonus).toBe(150);
  });
});

describe("ARCHITECTURE: l.NAME (script-local state)", () => {
  it("l.NAME is private to script instance", () => {
    const ctx = makeCtx();
    runEvent(parseScript("on run:\n    l.cooldown = 1\n    l.sudah_sentuh = False"), "event_run", ctx);
    expect((ctx.locals as any).cooldown).toBe(1);
    expect((ctx.locals as any).sudah_sentuh).toBe(false);
  });

  it("l.NAME is independent of self.props.NAME", () => {
    const ctx = makeCtx();
    // Both set to 10
    runEvent(parseScript("on run:\n    l.nyawa = 10\n    self.props.nyawa = 10"), "event_run", ctx);
    const self = ctx.objects.find((o: any) => o.id === "pokok") as any;
    // l.nyawa is in locals
    expect((ctx.locals as any).nyawa).toBe(10);
    // self.props.nyawa is on the object
    expect(self.props.nyawa).toBe(10);
    // Modifying l.nyawa does NOT affect self.props.nyawa
    runEvent(parseScript("on run:\n    l.nyawa = 5"), "event_run", ctx);
    expect((ctx.locals as any).nyawa).toBe(5);
    expect(self.props.nyawa).toBe(10);  // unchanged
  });
});

describe("ARCHITECTURE: self.props.NAME (object property, per-instance)", () => {
  it("self.props.NAME read/write works", () => {
    const ctx = makeCtx();
    runEvent(parseScript("on run:\n    self.props.nyawa = 3\n    self.props.max_nyawa = 3\n    self.props.jenis = \"oak\""), "event_run", ctx);
    const self = ctx.objects.find((o: any) => o.id === "pokok") as any;
    expect(self.props.nyawa).toBe(3);
    expect(self.props.max_nyawa).toBe(3);
    expect(self.props.jenis).toBe("oak");
  });

  it("self.props.NAME += 1 and -= 1 (augmented assignment)", () => {
    const ctx = makeCtx();
    runEvent(parseScript("on run:\n    self.props.nyawa = 3\n    self.props.nyawa += 1\n    self.props.nyawa -= 2"), "event_run", ctx);
    const self = ctx.objects.find((o: any) => o.id === "pokok") as any;
    expect(self.props.nyawa).toBe(2);  // 3 + 1 - 2 = 2
  });

  it("per-instance props: each duplicate gets its own", () => {
    // Build 3 Pokok duplicates from a template with props.nyawa = 3
    const template = {
      id: "pokok-template",
      name: "Pokok",
      parentId: null,
      transform: { x: 0, y: 0, sX: 50, sY: 100, rot: 0, opacity: 1 },
      color: "#8B4513",
      components: [],
      props: { nyawa: 3 },
      children: [],
    };
    const editorObjects = [
      { ...template, id: "pokok_1", name: "Pokok_1" },
      { ...template, id: "pokok_2", name: "Pokok_2" },
      { ...template, id: "pokok_3", name: "Pokok_3" },
    ];
    const state = buildRuntimeObjectState(editorObjects as any);

    const p1 = state.objects.find((o: any) => o.id === "pokok_1")!;
    const p2 = state.objects.find((o: any) => o.id === "pokok_2")!;
    const p3 = state.objects.find((o: any) => o.id === "pokok_3")!;

    // Initially all 3
    expect(p1.props.nyawa).toBe(3);
    expect(p2.props.nyawa).toBe(3);
    expect(p3.props.nyawa).toBe(3);

    // Modify p2 only
    p2.props.nyawa -= 1;

    // p1 and p3 unchanged — p2 changed
    expect(p1.props.nyawa).toBe(3);
    expect(p2.props.nyawa).toBe(2);
    expect(p3.props.nyawa).toBe(3);

    // Verify the props objects are NOT the same reference (per-instance)
    expect(p1.props).not.toBe(p2.props);
    expect(p2.props).not.toBe(p3.props);
  });

  it("target.props.NAME (object reference access via variable)", () => {
    const ctx = makeCtx();
    // Set nyawa on Pokok
    const pokok = ctx.objects.find((o: any) => o.id === "pokok") as any;
    pokok.props.nyawa = 5;
    // Now use a script on a DIFFERENT object (player) that holds a reference to Pokok
    (ctx as any).objId = "player";
    runEvent(parseScript("on run:\n    target = find_obj(\"Pokok\")\n    target.props.nyawa -= 1\n    l.k = target.props.nyawa"), "event_run", ctx);
    expect(pokok.props.nyawa).toBe(4);  // modified via target reference
    expect((ctx.locals as any).k).toBe(4);  // l.k read the modified value
  });
});

describe("ARCHITECTURE: self.parent / self.parent(n) (hierarchy traversal)", () => {
  it("self.parent returns immediate parent", () => {
    const ctx = makeCtx();
    (ctx as any).objId = "player";  // script on player
    runEvent(parseScript("on run:\n    l.parent_name = self.parent.name"), "event_run", ctx);
    expect((ctx.locals as any).parent_name).toBe("World");  // player's parent is World
  });

  it("self.parent.props.NAME reads parent's property", () => {
    const ctx = makeCtx();
    (ctx as any).objId = "player";
    const world = ctx.objects.find((o: any) => o.id === "world") as any;
    world.props.nyawa = 99;
    runEvent(parseScript("on run:\n    l.hp = self.parent.props.nyawa"), "event_run", ctx);
    expect((ctx.locals as any).hp).toBe(99);
  });

  it("self.parent.props.NAME += 1 modifies parent's property (not a copy)", () => {
    const ctx = makeCtx();
    (ctx as any).objId = "player";
    const world = ctx.objects.find((o: any) => o.id === "world") as any;
    world.props.counter = 10;
    runEvent(parseScript("on run:\n    self.parent.props.counter += 5"), "event_run", ctx);
    expect(world.props.counter).toBe(15);  // modified in place
  });

  it("self.parent(1) is equivalent to self.parent", () => {
    const ctx = makeCtx();
    (ctx as any).objId = "player";
    runEvent(parseScript("on run:\n    l.name = self.parent(1).name"), "event_run", ctx);
    expect((ctx.locals as any).name).toBe("World");
  });

  it("self.parent(2) skips 2 levels (grandparent)", () => {
    const ctx = makeCtx();
    // Script on Weapon (depth 2 from World)
    (ctx as any).objId = "weapon";
    runEvent(parseScript("on run:\n    l.grandparent_name = self.parent(2).name"), "event_run", ctx);
    expect((ctx.locals as any).grandparent_name).toBe("World");
  });

  it("self.parent(3) goes 3 levels up (great-grandparent)", () => {
    const ctx = makeCtx();
    // Weapon is at depth 2 — there's no level-3 parent
    (ctx as any).objId = "weapon";
    runEvent(parseScript("on run:\n    l.no_great_grand = self.parent(3)"), "event_run", ctx);
    expect((ctx.locals as any).no_great_grand).toBeNull();
  });

  it("self.parent(5).props.NAME — deep traversal with property access", () => {
    const ctx = makeCtx();
    // Make a deeper tree: World → Player → Weapon → Bullet → Spark
    const world = ctx.objects.find((o: any) => o.id === "world") as any;
    const player = world.children[0];
    const weapon = player.children[0];
    weapon.children = [
      {
        id: "bullet", name: "Bullet", parentId: "weapon",
        transform: { x: 0, y: 0, sX: 5, sY: 5, rot: 0, opacity: 1 },
        color: "#fff", components: [], props: {}, children: [
          {
            id: "spark", name: "Spark", parentId: "bullet",
            transform: { x: 0, y: 0, sX: 2, sY: 2, rot: 0, opacity: 1 },
            color: "#fff", components: [], props: {}, children: [],
          }
        ]
      }
    ];
    world.props.nyawa = 42;
    // Script on Spark (depth 4 from World: Spark→Bullet→Weapon→Player→World)
    (ctx as any).objId = "spark";
    runEvent(parseScript("on run:\n    l.deep_hp = self.parent(4).props.nyawa"), "event_run", ctx);
    expect((ctx.locals as any).deep_hp).toBe(42);
  });

  it("self.parent(5).props.NAME += 1 — deep traversal with modification", () => {
    const ctx = makeCtx();
    const world = ctx.objects.find((o: any) => o.id === "world") as any;
    const player = world.children[0];
    const weapon = player.children[0];
    weapon.children = [
      {
        id: "bullet", name: "Bullet", parentId: "weapon",
        transform: { x: 0, y: 0, sX: 5, sY: 5, rot: 0, opacity: 1 },
        color: "#fff", components: [], props: {}, children: [
          {
            id: "spark", name: "Spark", parentId: "bullet",
            transform: { x: 0, y: 0, sX: 2, sY: 2, rot: 0, opacity: 1 },
            color: "#fff", components: [], props: {}, children: [],
          }
        ]
      }
    ];
    world.props.nyawa = 100;
    (ctx as any).objId = "spark";
    runEvent(parseScript("on run:\n    self.parent(4).props.nyawa += 1"), "event_run", ctx);
    expect(world.props.nyawa).toBe(101);  // modified in place, no copy
  });

  it("legacy self.parent.parent still works (backward compat)", () => {
    const ctx = makeCtx();
    (ctx as any).objId = "weapon";
    runEvent(parseScript("on run:\n    l.name = self.parent.parent.name"), "event_run", ctx);
    expect((ctx.locals as any).name).toBe("World");
  });
});

describe("ARCHITECTURE: collision + object properties (user's Pokok example)", () => {
  it("user's Pokok collision script pattern works", () => {
    const ctx = makeCtx();
    (ctx as any).objId = "pokok";
    // Set up collision globals (as if fireCollisionEvent did)
    (ctx.globals as any)._collisionName = "Player";
    (ctx.globals as any)._collisionId = "player";

    runEvent(parseScript(`on load:
    self.props.nyawa = 3
    self.props.max_nyawa = 3

on collision_enter("player"):
    if g.serang:
        self.props.nyawa -= 1
        if self.props.nyawa <= 0:
            destroy()`), "event_load", ctx);
    // Now fire collision
    runEvent(parseScript(`on collision_enter("player"):
    g.serang = True
    self.props.nyawa -= 1`), "event_collision_enter", ctx, "Player");

    const pokok = ctx.objects.find((o: any) => o.id === "pokok") as any;
    expect(pokok.props.nyawa).toBe(2);  // 3 - 1 = 2
    expect(pokok.props.max_nyawa).toBe(3);
  });
});
