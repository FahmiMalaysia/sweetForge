/**
 * KOMPONEN WHEEL (v1.5.7) — SEMAKAN PENUH SISTEM TAYAR.
 *
 * Ujian untuk ciri baharu hasil semakan (bukan sekadar skrip):
 *  1. computeSuspensionStiffness — nilai EKSAK mengikut b2LinearStiffness
 *     Box2D 2.4.1 (jisim terkurang mA·mB/(mA+mB) — pepijat v1.5.6 dibetulkan).
 *  2. Komponen "wheel" di Inspector → wheel joint TANPA skrip; tayar sebagai
 *     ANAK badan kereta (children array) — pola Godot VehicleWheel3D.
 *  3. Guard: komponen tanpa target & tanpa parent → tiada sambungan, tiada crash.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { parseScript, runEvent } from "@/lib/scriptEngine";
import {
  applyVelRecursive,
  resolveCollisions,
  flattenForCollision,
  type Velocity,
} from "@/lib/physicsTick";
import {
  resetPhysicsWorld,
  computeSuspensionStiffness,
  syncWheelComponents,
  hasWheelJoint,
} from "@/lib/physicsWorld";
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

function wheelComp(targetId = "", extra: any = {}) {
  return { type: "wheel", id: `cw_${Math.random().toString(36).slice(2, 7)}`, targetId, stiffness: 4, damping: 0.6, travel: 10, collide: false, axisX: 0, axisY: 1, ...extra };
}

/** Kereta dengan tayar sebagai ANAK (children array) + komponen wheel.
 * Transform anak = LOKAL relatif parent (macam drag dalam kanvas): parent
 * di (400,400) → tayar kiri local (-28,14) = world (372,414). */
function makeCarNested(opts: { explicitTarget?: boolean; noTarget?: boolean } = {}) {
  const chassis = boxObj("car", 400, 400, 80, 24, { mass: 3, name: "car" });
  const wheelL = boxObj("tire_l", -28, 14, 12, 12, { mass: 0.5, circle: true, friction: 0.9, name: "tire_l" });
  const wheelR = boxObj("tire_r", 28, 14, 12, 12, { mass: 0.5, circle: true, friction: 0.9, name: "tire_r" });
  const target = opts.noTarget ? "" : (opts.explicitTarget ? "car" : "");
  (wheelL.components as any[]).push(wheelComp(target));
  (wheelR.components as any[]).push(wheelComp(target));
  chassis.children = [wheelL, wheelR];
  const ground = boxObj("ground", 400, 470, 3000, 20, { static: true, name: "ground" });
  return { chassis, wheelL, wheelR, ground, objects: [chassis, ground] };
}

function collectIds(objs: any[], acc: string[] = []): string[] {
  for (const o of objs || []) { acc.push(o.id); collectIds(o.children || [], acc); }
  return acc;
}

function collectNames(objs: any[], acc: string[] = []): string[] {
  for (const o of objs || []) { acc.push(o.name); collectNames(o.children || [], acc); }
  return acc;
}

function makeVelocities(objs: any[]): Velocity[] {
  return collectIds(objs).map((id) => ({ id, vx: 0, vy: 0, vrot: 0 }));
}

function step(objects: any[], velocities: any[], dt = 1 / 60, worldGravity = 1500) {
  applyVelRecursive(objects, velocities, dt, worldGravity, 3000, true);
  return resolveCollisions(flattenForCollision(objects), velocities, dt, worldGravity, 3000);
}

function makeCtx(objects: any[] = []) {
  return {
    globals: { _allObjectNames: collectNames(objects) } as Record<string, any>,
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

function drive(objects: any[], speed: number) {
  const ctx = makeCtx(objects);
  runEvent(
    parseScript(`on run:\n    set_wheel_motor("tire_l", speed=${speed}, max_torque=40)\n    set_wheel_motor("tire_r", speed=${speed}, max_torque=40)`),
    "event_run",
    ctx,
  );
  return ctx;
}

const SETTLE = 40;

// ================= 1. FORMULA EKSAK (b2LinearStiffness Box2D 2.4.1) =================
describe("computeSuspensionStiffness — formula b2LinearStiffness (b2_joint.cpp)", () => {
  it("jisim terkurang mA·mB/(mA+mB) bila kedua-dua dinamik", () => {
    // m = 3×0.5/3.5 = 0.428571…; ω = 2π×4; k = m·ω²; c = 2·m·ζ·ω
    // Nilai eksak dihitung berasingan (bukan formula JS yang diuji):
    const r = computeSuspensionStiffness(3, 0.5, 4, 0.6);
    expect(r.stiffness).toBeCloseTo(270.7091492870224, 6);
    expect(r.damping).toBeCloseTo(12.925409774769433, 6);
  });

  it("chassis statik (jisim 0) → guna jisim roda sahaja", () => {
    const r = computeSuspensionStiffness(0, 2, 2, 0.5);
    expect(r.stiffness).toBeCloseTo(315.82734083485946, 6);
    expect(r.damping).toBeCloseTo(25.132741228718345, 6);
  });

  it("kedua-dua jisim 0 → lantai 0.05 kg (guard ÷0, bukan larasan rasa)", () => {
    const r = computeSuspensionStiffness(0, 0, 4, 0.6);
    expect(r.stiffness).toBeCloseTo(31.582734083485946, 5);
    expect(r.damping).toBeCloseTo(1.5079644737231006, 5);
  });

  it("stiffness 0 Hz → keras (k=0, c=0) — semantik Box2D", () => {
    const r = computeSuspensionStiffness(3, 0.5, 0, 0.6);
    expect(r.stiffness).toBe(0);
    expect(r.damping).toBe(0);
  });
});

// ================= 2. KOMPONEN WHEEL → JOINT TANPA SKRIP =================
describe("syncWheelComponents — komponen wheel di Inspector", () => {
  it("tayar ANAK kereta (children) + komponen wheel → joint wujud & kereta bergerak", () => {
    resetPhysicsWorld();
    const { chassis, objects } = makeCarNested();
    const velocities = makeVelocities(objects);
    // Init runtime (runtimeBootstrap panggil ini) — TANPA wheel_joint() skrip:
    expect(syncWheelComponents(objects)).toBe(2);
    expect(hasWheelJoint("tire_l")).toBe(true);
    expect(hasWheelJoint("tire_r")).toBe(true);
    for (let i = 0; i < SETTLE; i++) step(objects, velocities);
    const ctx = drive(objects, 180);
    expect(ctx.runtimeErrors.filter((e: any) => e.type === "error").length).toBe(0);
    for (let i = 0; i < 120; i++) step(objects, velocities);
    // Kereta bergerak ke kanan — sambungan fizik hidup walau TANPA skrip:
    expect(chassis.transform.x - 400).toBeGreaterThan(60);
  });

  it("targetId eksplisit (bukan parent) → sambungan tetap dibina", () => {
    resetPhysicsWorld();
    const { objects } = makeCarNested({ explicitTarget: true });
    expect(syncWheelComponents(objects)).toBe(2);
    expect(hasWheelJoint("tire_l")).toBe(true);
    expect(hasWheelJoint("tire_r")).toBe(true);
    resetPhysicsWorld();
  });

  it("GUARD: komponen tanpa target & tanpa parent → 0 sambungan, tiada crash", () => {
    resetPhysicsWorld();
    const { objects } = makeCarNested({ noTarget: true });
    // Tayar anak tapi target diberi kosong SECARA EKSPLISIT dalam komponen
    // dan fallback parent tetap dipakai — jadi ini kes "anak dengan parent":
    expect(syncWheelComponents(objects)).toBe(2);
    // Objek TERASING dengan komponen wheel tanpa parent:
    const loner = boxObj("loner", 800, 300, 12, 12, { mass: 0.5, circle: true, name: "loner" });
    (loner.components as any[]).push(wheelComp(""));
    expect(syncWheelComponents([loner])).toBe(0);
    expect(hasWheelJoint("loner")).toBe(false);
    resetPhysicsWorld();
  });
});
