/**
 * COLLISION LAYER & MASK (v1.5.9 — pola Godot).
 *
 * Ujian fizik SEBENAR (Box2D C++ WASM) untuk ciri layer/mask:
 *  - layer 1–32 → categoryBits 1 << (layer-1); mask → maskBits (bitmask)
 *  - hukum dua-hala Godot: A langgar B iff (A.cat & B.mask) ≠ 0
 *    DAN (B.cat & A.mask) ≠ 0 — disahkan untuk BOX, CIRCLE dan POLYGON
 *  - set_collision_layer() berfungsi SEMASA game berjalan (runtime)
 *  - get_collision_layer()/get_collision_mask() baca nilai semasa
 */
import { describe, it, expect, beforeAll } from "vitest";
import { parseScript, runEvent } from "@/lib/scriptEngine";
import {
  applyVelRecursive,
  resolveCollisions,
  flattenForCollision,
  type Velocity,
} from "@/lib/physicsTick";
import { resetPhysicsWorld } from "@/lib/physicsWorld";
import { initBox2DForTests } from "@/lib/box2dNodeLoader";

beforeAll(async () => { await initBox2DForTests(); });

function obj(
  id: string,
  x: number,
  y: number,
  shape: "box" | "circle" | "polygon",
  opts: any = {},
) {
  const w = opts.w ?? 30;
  const h = opts.h ?? 30;
  const coll: any = { type: "collision", collisionType: shape, offsetX: 0, offsetY: 0, width: w, height: h };
  if (shape === "circle") { coll.width = w; coll.height = w; }
  if (shape === "polygon") {
    coll.points = [{ x: -w / 2, y: -h / 2 }, { x: w / 2, y: -h / 2 }, { x: w / 2, y: h / 2 }, { x: -w / 2, y: h / 2 }];
  }
  if (opts.layer !== undefined) coll.layer = opts.layer;
  if (opts.mask !== undefined) coll.mask = opts.mask;
  return {
    id, name: id,
    components: [
      {
        type: "rigidbody",
        gravity: 1,
        bodyType: opts.static ? "static" : "dynamic",
        sensorType: opts.sensor || "solid",
        mass: opts.mass ?? 1,
        freezeRotation: false,
        friction: 0.7,
        restitution: 0,
      },
      coll,
    ],
    transform: { x, y, rot: 0, sX: w, sY: h, anchor: "free" },
    children: [],
  };
}

function collectIds(objs: any[], acc: string[] = []): string[] {
  for (const o of objs || []) { acc.push(o.id); collectIds(o.children || [], acc); }
  return acc;
}

function step(objects: any[], velocities: any[], dt = 1 / 60, worldGravity = 1500) {
  applyVelRecursive(objects, velocities, dt, worldGravity, 3000, true);
  return resolveCollisions(flattenForCollision(objects), velocities, dt, worldGravity, 3000);
}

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

/** Jatuhkan `id` dari atas lantai statik dan pulangkan y selepas SETTLE tick. */
function dropAndSettle(objects: any[], id: string, settle = 45): { finalY: number; startY: number } {
  const velocities: Velocity[] = collectIds(objects).map((vid) => ({ id: vid, vx: 0, vy: 0, vrot: 0 }));
  const target = objects.find((o) => o.id === id)!;
  const startY = target.transform.y;
  for (let i = 0; i < settle; i++) step(objects, velocities);
  return { finalY: target.transform.y, startY };
}

describe("COLLISION LAYER/MASK — Box2D sebenar (box/circle/polygon)", () => {
  it("default (layer 1, mask 65535) — semua bentuk berlabuh di lantai seperti dulu", () => {
    for (const shape of ["box", "circle", "polygon"] as const) {
      resetPhysicsWorld();
      const floor = obj("floor", 400, 470, "box", { static: true, w: 3000, h: 20 });
      const ball = obj("ball", 400, 300, shape, { w: 30, h: 30 });
      const { finalY, startY } = dropAndSettle([floor, ball], "ball");
      // y enjin ke BAWAH: jatuh = y NAIK. Berlabuh = bergerak ke bawah lalu
      // berhenti ATAS permukaan lantai (tak tembus).
      expect(finalY, `${shape}: mesti jatuh ke bawah`).toBeGreaterThan(startY);
      expect(finalY, `${shape}: mesti berlabuh atas lantai (y < 470)`).toBeLessThan(470);
    }
  });

  it("box — mask 0 → tak langgar apa-apa, jatuh tembus lantai", () => {
    resetPhysicsWorld();
    const floor = obj("floor", 400, 470, "box", { static: true, w: 3000, h: 20 });
    const cube = obj("cube", 400, 300, "box", { w: 30, h: 30, mask: 0 });
    const { finalY } = dropAndSettle([floor, cube], "cube", 60);
    expect(finalY, "mask 0 mesti jatuh tembus (y > lantai)").toBeGreaterThan(520);
  });

  it("circle — layer 2 mask 1 vs lantai layer 1 mask 65535 → berlabuh; lantai layer 2 → jatuh tembus", () => {
    // Kes 1: ball(cat=2,mask=1) + floor(cat=1,mask=0xFFFF):
    //   (2 & 0xFFFF)≠0 DAN (1 & 1)≠0 → LANGGAR
    resetPhysicsWorld();
    const floorA = obj("floor", 400, 470, "box", { static: true, w: 3000, h: 20, layer: 1, mask: 65535 });
    const ballA = obj("ball", 400, 300, "circle", { w: 30, layer: 2, mask: 1 });
    const a = dropAndSettle([floorA, ballA], "ball");
    expect(a.finalY, "two-way OK → berlabuh").toBeLessThan(470);

    // Kes 2: ball(cat=2,mask=1) + floor(cat=2,mask=1):
    //   (2 & 1)=0 → TIADA langgar → jatuh tembus
    resetPhysicsWorld();
    const floorB = obj("floor", 400, 470, "box", { static: true, w: 3000, h: 20, layer: 2, mask: 1 });
    const ballB = obj("ball", 400, 300, "circle", { w: 30, layer: 2, mask: 1 });
    const b = dropAndSettle([floorB, ballB], "ball", 60);
    expect(b.finalY, "mask tak mengandungi lapisan lawan → jatuh tembus").toBeGreaterThan(520);
  });

  it("polygon — hukum dua-hala Godot sama seperti box/circle", () => {
    resetPhysicsWorld();
    const floor = obj("floor", 400, 470, "box", { static: true, w: 3000, h: 20, layer: 1, mask: 65535 });
    const poly = obj("poly", 400, 300, "polygon", { w: 34, h: 34, layer: 3, mask: 1 });
    const { finalY } = dropAndSettle([floor, poly], "poly");
    // poly(cat=8, mask=1) vs floor(cat=1, mask=0xFFFF): (8 & 0xFFFF)≠0, (1 & 1)≠0 → berlabuh
    expect(finalY, "polygon berlabuh bila dua-hala dipenuhi").toBeLessThan(470);

    resetPhysicsWorld();
    const floor2 = obj("floor", 400, 470, "box", { static: true, w: 3000, h: 20, layer: 1, mask: 1 });
    const poly2 = obj("poly", 400, 300, "polygon", { w: 34, h: 34, layer: 3, mask: 1 });
    const r2 = dropAndSettle([floor2, poly2], "poly", 60);
    // floor mask 1 TIDAK mengandungi layer 3 → tiada langgar
    expect(r2.finalY, "floor mask tanpa layer 3 → polygon jatuh tembus").toBeGreaterThan(520);
  });

  it("set_collision_layer() SEMASA game berjalan — mask 0 selepas berlabuh → jatuh tembus", () => {
    resetPhysicsWorld();
    const floor = obj("floor", 400, 470, "box", { static: true, w: 3000, h: 20 });
    const cube = obj("cube", 400, 300, "box", { w: 30, h: 30 });
    const objects = [floor, cube];
    const velocities: Velocity[] = collectIds(objects).map((vid) => ({ id: vid, vx: 0, vy: 0, vrot: 0 }));
    for (let i = 0; i < 45; i++) step(objects, velocities);
    const restingY = cube.transform.y;
    expect(restingY).toBeLessThan(470);

    const ctx = makeCtx(objects);
    runEvent(parseScript('on run:\n    set_collision_layer("cube", mask=0)'), "event_run", ctx);
    expect(ctx.runtimeErrors.filter((e: any) => e.type === "error").length).toBe(0);

    for (let i = 0; i < 60; i++) step(objects, velocities);
    expect(cube.transform.y, "selepas mask=0 → jatuh tembus").toBeGreaterThan(520);
  });

  it("set_collision_layer() layer juga boleh ditukar runtime (layer 5 → categoryBits 16)", () => {
    resetPhysicsWorld();
    const floor = obj("floor", 400, 470, "box", { static: true, w: 3000, h: 20, layer: 1, mask: 65535 });
    const poly = obj("poly", 400, 300, "polygon", { w: 34, h: 34, layer: 5, mask: 65535 });
    const objects = [floor, poly];
    const velocities: Velocity[] = collectIds(objects).map((vid) => ({ id: vid, vx: 0, vy: 0, vrot: 0 }));
    for (let i = 0; i < 45; i++) step(objects, velocities);
    expect(poly.transform.y, "cat5(16) & floorMask(0xFFFF) → berlabuh").toBeLessThan(470);

    // Tukar floor mask kepada layer-1 sahaja → layer 5 tak dilanggar lagi
    const ctx = makeCtx(objects);
    runEvent(parseScript('on run:\n    set_collision_layer("floor", mask=1)'), "event_run", ctx);
    for (let i = 0; i < 60; i++) step(objects, velocities);
    expect(poly.transform.y, "floor mask 1 tak mengandungi layer 5 → jatuh tembus").toBeGreaterThan(520);
  });

  it("get_collision_layer/get_collision_mask baca nilai semasa (default & selepas set)", () => {
    resetPhysicsWorld();
    const floor = obj("floor", 400, 470, "box", { static: true, w: 3000, h: 20 });
    const cube = obj("cube", 400, 300, "box", { w: 30, h: 30 });
    const objects = [floor, cube];
    const ctx = makeCtx(objects);
    runEvent(
      parseScript(
        'on run:\n    g.l0 = get_collision_layer("cube")\n    g.m0 = get_collision_mask("cube")\n    set_collision_layer("cube", layer=7, mask=3)\n    g.l1 = get_collision_layer("cube")\n    g.m1 = get_collision_mask("cube")',
      ),
      "event_run",
      ctx,
    );
    expect(ctx.globals.l0).toBe(1);
    expect(ctx.globals.m0).toBe(65535);
    expect(ctx.globals.l1).toBe(7);
    expect(ctx.globals.m1).toBe(3);
    const coll = cube.components.find((c: any) => c.type === "collision");
    expect(coll.layer).toBe(7);
    expect(coll.mask).toBe(3);
  });
});
