/**
 * WHEEL TRAVEL LIMITS + FIX "TAYAR JATUH LAJU DARI KERETA" (v1.5.9).
 *
 * Ujian fizik SEBENAR (Box2D C++ WASM):
 *  - had suspensi MIN/MAX tak simetri — tayar TIDAK PERNAH melebihi julat
 *    yang dev tetapkan (cegah bouncing melampau / tayar tergantung jauh)
 *  - travel= lama (simetri) masih berfungsi (backward compatible)
 *  - FIX: tayar bersambung wheel joint mengikut gravityScale BADAN KERETA —
 *    kereta gravity 0.5 + tayar gravity 1.0 → kedua-duanya jatuh SEIRAMA
 *    (dahulu tayar meluru laju dan suspensi kekal keta)
 *  - FIX: tayar mewarisi halaju kereta semasa sambungan dibina
 *  - regression: motor masih menggerakkan kereta dengan had aktif
 *
 * v1.5.11: toleransi diketatkan 12px/4px → 0.75px (had keras selepas setiap
 * step). Ujian Move X/Y + tayar anak: wheelHardLimits.test.ts.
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
        gravity: opts.gravity ?? 1,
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

function attach(objects: any[], script: string) {
  const ctx = makeCtx(objects);
  runEvent(parseScript(script), "event_run", ctx);
  expect(ctx.runtimeErrors.filter((e: any) => e.type === "error").length).toBe(0);
  return ctx;
}

describe("WHEEL TRAVEL LIMITS (min/max tak simetri)", () => {
  it("had min=-3/max=3 — tak melebihi julat WALAUPUN semasa hentaman (had keras ≤0.75px)", () => {
    resetPhysicsWorld();
    const chassis = boxObj("car", 400, 400, 80, 24, { mass: 3, name: "car", gravity: 1 });
    const wheel = boxObj("tire", 400, 414, 12, 12, { mass: 0.5, circle: true, friction: 0.9, name: "tire" });
    const ground = boxObj("ground", 400, 470, 3000, 20, { static: true, name: "ground" });
    const objects = [chassis, wheel, ground];
    attach(objects, 'on run:\n    wheel_joint("tire", "car", axis_y=1, travel_min=-3, travel_max=3)');

    const dy0 = wheel.transform.y - chassis.transform.y;
    const velocities: Velocity[] = collectIds(objects).map((vid) => ({ id: vid, vx: 0, vy: 0, vrot: 0 }));
    const LIMIT = 3;
    // v1.5.11 — HAD KERAS: dahulu solver Box2D sahaja membiarkan hentaman
    // (~350 px/s) menembusi had 6–10px dalam satu step (toleransi lama 12px).
    // Kini enforceWheelLimits mengepit selepas SETIAP step: transien pun
    // mesti dalam had + 0.75px (0.5px toleransi kepit + bundar).
    const TRANSIENT_TOL = 0.75;
    const steady: number[] = [];
    for (let i = 0; i < 150; i++) {
      step(objects, velocities);
      const disp = (wheel.transform.y - chassis.transform.y) - dy0;
      expect(disp, `tick ${i}: transien ${disp.toFixed(1)} mesti dalam had+${TRANSIENT_TOL}`).toBeGreaterThanOrEqual(-LIMIT - TRANSIENT_TOL);
      expect(disp).toBeLessThanOrEqual(LIMIT + TRANSIENT_TOL);
      if (i >= 125) steady.push(disp);
    }
    const worst = Math.max(...steady.map((d) => Math.abs(d)));
    expect(worst, `steady-state |disp| ${worst.toFixed(1)} mesti ≤ had+0.75 (tayar tak menggantung/melebihi julat dev)`).toBeLessThanOrEqual(LIMIT + 0.75);
  });

  it("had tak simetri min=-2/max=12 — tayar boleh turun jauh tapi naik terhad", () => {
    resetPhysicsWorld();
    const chassis = boxObj("car", 400, 150, 80, 24, { mass: 3, name: "car" });
    const wheel = boxObj("tire", 400, 170, 12, 12, { mass: 0.5, circle: true, friction: 0.9, name: "tire" });
    const objects = [chassis, wheel]; // TIADA lantai — kereta jatuh bebas
    attach(objects, 'on run:\n    wheel_joint("tire", "car", axis_y=1, travel_min=-2, travel_max=12)');

    const dy0 = wheel.transform.y - chassis.transform.y;
    const velocities: Velocity[] = collectIds(objects).map((vid) => ({ id: vid, vx: 0, vy: 0, vrot: 0 }));
    const TOL = 0.75; // had keras v1.5.11 (dahulu 4px)
    for (let i = 0; i < 90; i++) {
      step(objects, velocities);
      const disp = (wheel.transform.y - chassis.transform.y) - dy0;
      expect(disp).toBeGreaterThanOrEqual(-2 - TOL);
      expect(disp).toBeLessThanOrEqual(12 + TOL);
    }
  });

  it("travel= lama (simetri ±) masih berfungsi — backward compatible", () => {
    resetPhysicsWorld();
    const chassis = boxObj("car", 400, 150, 80, 24, { mass: 3, name: "car" });
    const wheel = boxObj("tire", 400, 170, 12, 12, { mass: 0.5, circle: true, friction: 0.9, name: "tire" });
    const objects = [chassis, wheel];
    attach(objects, 'on run:\n    wheel_joint("tire", "car", axis_y=1, travel=6)');

    const dy0 = wheel.transform.y - chassis.transform.y;
    const velocities: Velocity[] = collectIds(objects).map((vid) => ({ id: vid, vx: 0, vy: 0, vrot: 0 }));
    const TOL = 0.75; // had keras v1.5.11 (dahulu 4px)
    for (let i = 0; i < 90; i++) {
      step(objects, velocities);
      const disp = (wheel.transform.y - chassis.transform.y) - dy0;
      expect(disp).toBeGreaterThanOrEqual(-6 - TOL);
      expect(disp).toBeLessThanOrEqual(6 + TOL);
    }
  });

  it("set_wheel_limits() ubah had SEMASA game berjalan", () => {
    resetPhysicsWorld();
    const chassis = boxObj("car", 400, 150, 80, 24, { mass: 3, name: "car" });
    const wheel = boxObj("tire", 400, 170, 12, 12, { mass: 0.5, circle: true, friction: 0.9, name: "tire" });
    const objects = [chassis, wheel];
    attach(objects, 'on run:\n    wheel_joint("tire", "car", axis_y=1, travel=20)\n    set_wheel_limits("tire", min=-2, max=2)');

    const dy0 = wheel.transform.y - chassis.transform.y;
    const velocities: Velocity[] = collectIds(objects).map((vid) => ({ id: vid, vx: 0, vy: 0, vrot: 0 }));
    const TOL = 0.75; // had keras v1.5.11 (dahulu 4px)
    for (let i = 0; i < 90; i++) {
      step(objects, velocities);
      const disp = (wheel.transform.y - chassis.transform.y) - dy0;
      expect(disp, "had runtime ±2 mesti dihormati").toBeGreaterThanOrEqual(-2 - TOL);
      expect(disp).toBeLessThanOrEqual(2 + TOL);
    }
  });
});

describe('FIX "tayar jatuh lebih laju dari kereta"', () => {
  it("kereta gravity 0.5 + tayar gravity 1.0 → kedua-dua jatuh SEIRAMA (tiada lagi jurang)", () => {
    resetPhysicsWorld();
    // TIADA lantai — jatuh bebas. Dahulu tayar (gs=1.0) meluru laju daripada
    // kereta (gs=0.5); kini tayar ikut gravityScale badan kereta.
    const chassis = boxObj("car", 400, 150, 80, 24, { mass: 3, name: "car", gravity: 0.5 });
    const wheel = boxObj("tire", 400, 170, 12, 12, { mass: 0.5, circle: true, friction: 0.9, name: "tire", gravity: 1.0 });
    const objects = [chassis, wheel];
    attach(objects, 'on run:\n    wheel_joint("tire", "car", axis_y=1, stiffness=4, damping=0.6)');

    const velocities: Velocity[] = collectIds(objects).map((vid) => ({ id: vid, vx: 0, vy: 0, vrot: 0 }));
    let maxGap = 0;
    for (let i = 0; i < 60; i++) {
      step(objects, velocities);
      const vC = velocities.find((v) => v.id === "car")!;
      const vT = velocities.find((v) => v.id === "tire")!;
      maxGap = Math.max(maxGap, Math.abs(vT.vy - vC.vy));
    }
    // gravity 1500 px/s² × delta 0.5 × 1 s = 750 px/s jurang DAHULU;
    // selepas fix, halaju hampir sama (toleransi bagi spring noise).
    expect(maxGap, `halaju tayar vs kereta mesti hampir sama (max gap ${maxGap.toFixed(0)} px/s)`).toBeLessThan(60);
    // Dan kedudukan relatif kekal hampir asal (susponsi tak diregangkan jauh)
    const dy0 = 170 - 150;
    const dy = wheel.transform.y - chassis.transform.y;
    expect(Math.abs(dy - dy0), `suspensi tak melar jauh (dy-dy0=${(dy - dy0).toFixed(1)}px)`).toBeLessThan(30);
  });

  it("tayar mewarisi halaju kereta semasa sambungan dibina di tengah-jatuh", () => {
    resetPhysicsWorld();
    const chassis = boxObj("car", 400, 150, 80, 24, { mass: 3, name: "car" });
    const wheel = boxObj("tire", 400, 260, 12, 12, { mass: 0.5, circle: true, friction: 0.9, name: "tire" });
    const objects = [chassis, wheel];
    const velocities: Velocity[] = collectIds(objects).map((vid) => ({ id: vid, vx: 0, vy: 0, vrot: 0 }));
    // Jatuhkan 30 tick TANPA sambungan — kereta sudah bergerak laju ke bawah.
    for (let i = 0; i < 30; i++) step(objects, velocities);
    const vC0 = velocities.find((v) => v.id === "car")!.vy;
    expect(vC0, "kereta sudah jatuh dengan laju").toBeGreaterThan(200);

    // Baru SEKARANG sambung tayar (tayar masih ~hampir diam).
    attach(objects, 'on run:\n    wheel_joint("tire", "car", axis_y=1)');
    step(objects, velocities); // materialize + inherit velocity
    const vC = velocities.find((v) => v.id === "car")!.vy;
    const vT = velocities.find((v) => v.id === "tire")!.vy;
    // Selepas beberapa tick, halaju tayar hampir halaju kereta (spring mengejar).
    let worst = 0;
    for (let i = 0; i < 40; i++) {
      step(objects, velocities);
      const gc = velocities.find((v) => v.id === "car")!.vy;
      const gt = velocities.find((v) => v.id === "tire")!.vy;
      worst = Math.max(worst, Math.abs(gc - gt));
    }
    expect(worst, `selepas inherit, tayar kekal seiring (worst gap ${worst.toFixed(0)} px/s)`).toBeLessThan(90);
  });
});

describe("REGRESSION — motor dengan had aktif", () => {
  it("kereta masih bergerak ke kanan dengan travel min/max ditetapkan", () => {
    resetPhysicsWorld();
    const chassis = boxObj("car", 400, 400, 80, 24, { mass: 3, name: "car" });
    const wheelL = boxObj("tire_l", 372, 414, 12, 12, { mass: 0.5, circle: true, friction: 0.9, name: "tire_l" });
    const wheelR = boxObj("tire_r", 428, 414, 12, 12, { mass: 0.5, circle: true, friction: 0.9, name: "tire_r" });
    const ground = boxObj("ground", 400, 470, 3000, 20, { static: true, name: "ground" });
    const objects = [chassis, wheelL, wheelR, ground];
    attach(
      objects,
      'on run:\n    wheel_joint("tire_l", "car", axis_y=1, travel_min=-6, travel_max=6)\n    wheel_joint("tire_r", "car", axis_y=1, travel_min=-6, travel_max=6)\n    set_wheel_motor("tire_l", speed=200, max_torque=40)\n    set_wheel_motor("tire_r", speed=200, max_torque=40)',
    );
    const startX = chassis.transform.x;
    const velocities: Velocity[] = collectIds(objects).map((vid) => ({ id: vid, vx: 0, vy: 0, vrot: 0 }));
    for (let i = 0; i < 150; i++) step(objects, velocities);
    expect(chassis.transform.x, "motor mesti kekal menggerakkan kereta ke kanan").toBeGreaterThan(startX + 40);
  });
});
