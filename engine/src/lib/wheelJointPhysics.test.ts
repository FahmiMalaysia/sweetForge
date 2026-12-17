/**
 * WHEEL JOINT — SISTEM TAYAR KERETA (Box2D b2WheelJoint).
 *
 * Ujian fizik SEBENAR (Box2D C++ WASM) untuk ciri baharu v1.5.5:
 *  - tayar tersambung ke badan kereta dengan suspensi spring
 *  - motor positif → kereta bergerak KANAN (+x); negatif → kiri (tanda enjin)
 *  - suspensi menahan graviti — tayar tidak terlepak/tanggal
 *  - badan/rosak tayar → sambungan dibina semula automatik, tiada crash
 *  - guard wheel_joint (objek sama / tiada sambungan → amaran, bukan crash)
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

function boxObj(id: string, x: number, y: number, w: number, h: number, opts: any = {}) {
  return {
    id, name: opts.name || id,
    components: [
      {
        type: "rigidbody",
        gravity: 1,
        bodyType: opts.static ? "static" : "dynamic",
        sensorType: "solid",
        mass: opts.mass ?? 1,
        freezeRotation: opts.freezeRotation ?? false,
        friction: opts.friction ?? 0.7,
        restitution: opts.restitution ?? 0,
      },
      { type: "collision", collisionType: opts.circle ? "circle" : "box", width: opts.circle ? w * 2 : w, height: opts.circle ? h * 2 : h, offsetX: 0, offsetY: 0 },
    ],
    transform: { x, y, rot: 0, sX: opts.circle ? w * 2 : w, sY: opts.circle ? h * 2 : h, anchor: "free" },
    children: [],
  };
}

function makeCar() {
  // Kereta: badan + 2 tayar bulat (bawah kiri/kanan), tanah statik.
  const chassis = boxObj("car", 400, 400, 80, 24, { mass: 3, name: "car" });
  const wheelL = boxObj("tire_l", 372, 414, 12, 12, { mass: 0.5, circle: true, friction: 0.9, name: "tire_l" });
  const wheelR = boxObj("tire_r", 428, 414, 12, 12, { mass: 0.5, circle: true, friction: 0.9, name: "tire_r" });
  const ground = boxObj("ground", 400, 470, 3000, 20, { static: true, name: "ground" });
  return { chassis, wheelL, wheelR, ground, objects: [chassis, wheelL, wheelR, ground] };
}

function collectIds(objs: any[], acc: string[] = []): string[] {
  for (const o of objs || []) { acc.push(o.id); collectIds(o.children || [], acc); }
  return acc;
}

function makeVelocities(objs: any[]): Velocity[] {
  return collectIds(objs).map((id) => ({ id, vx: 0, vy: 0, vrot: 0 }));
}

function step(objects: any[], velocities: any[], dt = 1 / 60, worldGravity = 1500) {
  applyVelRecursive(objects, velocities, dt, worldGravity, 3000, true);
  return resolveCollisions(flattenForCollision(objects), velocities, dt, worldGravity, 3000);
}

function attachWheels(objects: any[]) {
  // Skrip pengguna sebenar: sambung kedua-dua tayar pada on run.
  const ctx = makeCtx(objects);
  runEvent(
    parseScript('on run:\n    wheel_joint("tire_l", "car", axis_y=1)\n    wheel_joint("tire_r", "car", axis_y=1)'),
    "event_run",
    ctx,
  );
  expect(ctx.runtimeErrors.filter((e: any) => e.type === "error").length).toBe(0);
}

function drive(objects: any[], speed: number) {
  const ctx = makeCtx(objects);
  // speed px/s + max_torque 40 N·m (unit TERUS — tiada skala tersembunyi).
  runEvent(
    parseScript(`on run:\n    set_wheel_motor("tire_l", speed=${speed}, max_torque=40)\n    set_wheel_motor("tire_r", speed=${speed}, max_torque=40)`),
    "event_run",
    ctx,
  );
  expect(ctx.runtimeErrors.filter((e: any) => e.type === "error").length).toBe(0);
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

const SETTLE = 40;
const DRIVE_TICKS = 150;

describe("WHEEL JOINT — sistem tayar kereta (Box2D sebenar)", () => {
  it("motor positif → kereta bergerak ke KANAN, tayar kekal tersambung", () => {
    resetPhysicsWorld();
    const { objects } = makeCar();
    const velocities = makeVelocities(objects);
    attachWheels(objects);
    for (let i = 0; i < SETTLE; i++) step(objects, velocities);
    const chassis = objects[0];
    const wheelL = objects[1];
    const wheelR = objects[2];
    const x0 = chassis.transform.x;
    const dxL0 = wheelL.transform.x - chassis.transform.x;
    const dyL0 = wheelL.transform.y - chassis.transform.y;

    drive(objects, 180);
    for (let i = 0; i < DRIVE_TICKS; i++) step(objects, velocities);

    // 1) Bergerak ke kanan (tanda enjin: positif = kanan)
    expect(chassis.transform.x - x0).toBeGreaterThan(40);
    // 2) Tayar masih TERsambung — offset relatif badan dalamhad munasabah
    //    (suspenisi boleh rehat sedikit, spin boleh slip, tapi jauh).
    expect(Math.abs((wheelL.transform.x - chassis.transform.x) - dxL0)).toBeLessThan(45);
    expect(Math.abs((wheelL.transform.y - chassis.transform.y) - dyL0)).toBeLessThan(25);
    expect(Math.abs((wheelR.transform.x - chassis.transform.x) + dxL0)).toBeLessThan(45); // kanan ≈ cermin kiri
    expect(Math.abs(wheelR.transform.x - chassis.transform.x)).toBeGreaterThan(10);
    // 3) Tiada NaN (simulator sihat)
    expect(Number.isFinite(chassis.transform.x)).toBe(true);
    expect(Number.isFinite(wheelL.transform.y)).toBe(true);
  });

  it("motor negatif → kereta bergerak ke KIRI", () => {
    resetPhysicsWorld();
    const { objects } = makeCar();
    const velocities = makeVelocities(objects);
    attachWheels(objects);
    for (let i = 0; i < SETTLE; i++) step(objects, velocities);
    const chassis = objects[0];
    const x0 = chassis.transform.x;

    drive(objects, -180);
    for (let i = 0; i < DRIVE_TICKS; i++) step(objects, velocities);

    expect(chassis.transform.x - x0).toBeLessThan(-40);
  });

  it("tanpa motor — suspensi menahan kereta, tayar tak terlepak, tak merayap", () => {
    resetPhysicsWorld();
    const { objects } = makeCar();
    const velocities = makeVelocities(objects);
    attachWheels(objects);
    for (let i = 0; i < SETTLE; i++) step(objects, velocities);
    const chassis = objects[0];
    const wheelL = objects[1];
    const x0 = chassis.transform.x;
    const dx0 = wheelL.transform.x - chassis.transform.x;
    const dy0 = wheelL.transform.y - chassis.transform.y;

    for (let i = 0; i < 180; i++) step(objects, velocities);

    // Tak merayap tanpa pacuan
    expect(Math.abs(chassis.transform.x - x0)).toBeLessThan(6);
    // Suspensi menahan: jarak tayar↔badan hampir asal (rehat spring sedikit)
    expect(Math.abs((wheelL.transform.x - chassis.transform.x) - dx0)).toBeLessThan(10);
    expect(Math.abs((wheelL.transform.y - chassis.transform.y) - dy0)).toBeLessThan(12);
  });

  it("tayar dirosakkan semasa jalan → sambungan dibina semula/toleran, TIADA crash", () => {
    resetPhysicsWorld();
    const { objects } = makeCar();
    const velocities = makeVelocities(objects);
    attachWheels(objects);
    for (let i = 0; i < SETTLE; i++) step(objects, velocities);
    drive(objects, 180);
    for (let i = 0; i < 30; i++) step(objects, velocities);

    // Rosakkan tayar kiri (destroy_obj style: keluar dari senarai — syncBodies
    // akan DestroyBody dan Box2D memusnahkan sambungan sekali).
    objects.splice(1, 1);

    // Terus melangkah mesti TIDAK baling exception (pointer lapuk dsb.)
    for (let i = 0; i < 90; i++) step(objects, velocities);
    const chassis = objects[0];
    expect(Number.isFinite(chassis.transform.x)).toBe(true);
    // Kereta masih dijana tayar kanan (sambungan hidup)
    expect(chassis.transform.x).toBeGreaterThan(400);
  });

  it("wheel_joint pada badan yang dibina semula (signature change) → sambungan auto kembali", () => {
    resetPhysicsWorld();
    const { objects } = makeCar();
    const velocities = makeVelocities(objects);
    attachWheels(objects);
    for (let i = 0; i < SETTLE; i++) step(objects, velocities);
    const chassis = objects[0];
    const x0 = chassis.transform.x;

    // Tukar mass badan → signature berubah → Box2D badan di-RECREATE
    // (sambungan lama mati) → materialize mesti bina semula automatik.
    const rb = chassis.components.find((c: any) => c.type === "rigidbody");
    rb!.mass = 4;
    for (let i = 0; i < SETTLE; i++) step(objects, velocities);

    drive(objects, 180);
    for (let i = 0; i < DRIVE_TICKS; i++) step(objects, velocities);
    // Kalau sambungan TIDAK dibina semula, kereta tak boleh jalan (tayar
    // tertanggal fiziknya). Bergerak = sambungan hidup semula.
    expect(chassis.transform.x - x0).toBeGreaterThan(40);
  });

  it("speed px/s BEBAS-SAIZ: tayar besar (r=24) & kecil (r=12) → kelajuan hampir sama", () => {
    // Buktikan tiada hardcode unit: ω dikira daripada radius sebenar bentuk
    // tayar, jadi saiz tayar tak menukar kelajuan tanah sasaran.
    const jalan = (r: number) => {
      resetPhysicsWorld();
      const chassis = boxObj("car", 400, 400, 80, 24, { mass: 3, name: "car" });
      const wOff = r + 16;
      const wheelL = boxObj("tire_l", 400 - wOff, 412, r, r, { mass: 0.5, circle: true, friction: 0.9, name: "tire_l" });
      const wheelR = boxObj("tire_r", 400 + wOff, 412, r, r, { mass: 0.5, circle: true, friction: 0.9, name: "tire_r" });
      const ground = boxObj("ground", 400, 480, 3000, 20, { static: true, name: "ground" });
      const objects = [chassis, wheelL, wheelR, ground];
      const velocities = makeVelocities(objects);
      attachWheels(objects);
      for (let i = 0; i < SETTLE; i++) step(objects, velocities);
      drive(objects, 180);
      for (let i = 0; i < 120; i++) step(objects, velocities);
      return chassis.transform.x;
    };
    const xKecil = jalan(12);
    const xBesar = jalan(24);
    expect(xKecil - 400).toBeGreaterThan(60);
    expect(Math.abs(xBesar - xKecil)).toBeLessThan(80);
  });

  it("GUARD: set_wheel_motor tanpa wheel_joint → amaran, bukan crash", () => {
    const ctx = makeCtx();
    runEvent(parseScript('on run:\n    set_wheel_motor("tire_x", speed=10, max_torque=100)'), "event_run", ctx);
    const warn = ctx.runtimeErrors.find((e: any) => e.type === "warning" && String(e.msg).includes("wheel_joint"));
    expect(warn).toBeTruthy();
  });

  it('GUARD: wheel_joint("tayar", "tayar") → amaran objek sama', () => {
    const ctx = makeCtx();
    ctx.objects = [makeCar().chassis];
    ctx.objId = ctx.objects[0].id;
    ctx.globals._allObjectNames = ctx.objects.map((o: any) => o.name);
    runEvent(parseScript('on run:\n    wheel_joint("car", "car")'), "event_run", ctx);
    const warn = ctx.runtimeErrors.find((e: any) => e.type === "warning" && String(e.msg).includes("same object"));
    expect(warn).toBeTruthy();
  });
});
