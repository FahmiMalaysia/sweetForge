/**
 * WHEEL HARD LIMITS + MOVE X/Y (v1.5.11).
 *
 * Aduan pengguna: "bila melantun tayar boleh naik melebihi yang dev ingin,
 * bila kereta jatuh tayar jatuh laju sehingga terlepas dari had; had min/max
 * tak tahu di mana". Punca yang dibetulkan & DIKUNCI oleh ujian ini (fizik
 * SEBENAR — Box2D C++ WASM):
 *   1. Solver sahaja melepaskan tayar 8–14px di luar had 3px pada hentaman
 *      → HAD KERAS selepas setiap step (≤ 0.5px + bundar).
 *   2. Tayar ANAK badan kereta ditulis balik dengan offset parent LAPUK →
 *      terkehadapan v·dt dan diteleport setiap frame (hanyut X 30–50px).
 *   3. Had yang disunting di Inspector tak berkuat kuasa pada Run kedua
 *      (sambungan lama diguna semula).
 *   4. Move X / Move Y: paksi OFF dikunci, paksi ON dalam min..max; paksi
 *      ikut BADAN KERETA.
 *   5. Renderer: anak mewarisi delta interpolasi parent.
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
  syncWheelComponents,
  getWheelDebugInfo,
  setWheelJointMotor,
} from "@/lib/physicsWorld";
import { initBox2DForTests } from "@/lib/box2dNodeLoader";
import {
  resolveWheelFrame,
  explicitWheelFields,
  wheelLimitField,
  isLegacyWheelAxis,
} from "@/lib/wheelLimits";
import { applyRenderInterpolation, flattenWithWorldTransform } from "@/lib/childUtils";
import { drainEngineDiagnostics } from "@/lib/errorReporter";

beforeAll(async () => { await initBox2DForTests(); });

/** Toleransi had keras: 0.5px (WHEEL_CLAMP_TOL) + 0.25px bundar/solver. */
const HARD_TOL = 0.75;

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
    ] as any[],
    transform: { x, y, rot: opts.rot ?? 0, sX: opts.circle ? w * 2 : w, sY: opts.circle ? h * 2 : h, anchor: "free" },
    children: [] as any[],
  };
}

function wheelComp(extra: any = {}) {
  return { type: "wheel", id: `cw_${Math.random().toString(36).slice(2, 7)}`, targetId: "", stiffness: 4, damping: 0.6, collide: false, ...extra };
}

function collectIds(objs: any[], acc: string[] = []): string[] {
  for (const o of objs || []) { acc.push(o.id); collectIds(o.children || [], acc); }
  return acc;
}

function step(objects: any[], velocities: any[], dt = 1 / 60, worldGravity = 1500) {
  applyVelRecursive(objects, velocities, dt, worldGravity, 3000, true);
  return resolveCollisions(flattenForCollision(objects), velocities, dt, worldGravity, 3000);
}

/** Kereta 2 tayar. nested=true → tayar ANAK badan kereta (setup disyorkan). */
function makeCar(dropY: number, comp: any, opts: { nested?: boolean; restitution?: number } = {}) {
  const nested = opts.nested !== false;
  const car = boxObj("car", 400, dropY, 80, 24, { mass: 3 });
  const mk = (id: string, lx: number) => {
    const w = boxObj(id, nested ? lx : 400 + lx, nested ? 14 : dropY + 14, 12, 12, { mass: 0.5, circle: true, friction: 0.9, restitution: opts.restitution ?? 0 });
    w.components.push(wheelComp({ targetId: nested ? "" : "car", ...comp }));
    return w;
  };
  const wl = mk("wl", -28), wr = mk("wr", 28);
  const ground = boxObj("ground", 400, 470, 6000, 20, { static: true });
  const objects = nested ? [car, ground] : [car, wl, wr, ground];
  if (nested) car.children = [wl, wr];
  const velocities: Velocity[] = ["car", "wl", "wr", "ground"].map((id) => ({ id, vx: 0, vy: 0, vrot: 0 }));
  /** Anjakan tayar dalam BINGKAI badan kereta (px) relatif kedudukan rehat. */
  const travel = (w: any, restX: number) => {
    if (nested) {
      // v2.0.2 ORBIT: world offset anak = R(carRot)·local — jadi LOCAL sudah
      // adalah offset dalam frame badan kereta (write-back songsang R(−rot)
      // telah terkandung). Tiada putaran tambahan diperlukan.
      return { x: w.transform.x - restX, y: w.transform.y - 14 };
    }
    const r = -(car.transform.rot || 0) * Math.PI / 180;
    const ox = w.transform.x - car.transform.x;
    const oy = w.transform.y - car.transform.y;
    return {
      x: ox * Math.cos(r) - oy * Math.sin(r) - restX,
      y: ox * Math.sin(r) + oy * Math.cos(r) - 14,
    };
  };
  return { car, wl, wr, ground, objects, velocities, travel };
}

// ================= 1. HAD KERAS =================
describe("HAD KERAS — tayar tak pernah keluar min/max", () => {
  for (const nested of [false, true]) {
    const label = nested ? "tayar ANAK kereta" : "tayar root + targetId";
    it(`jatuh 1500px, had ±3 (${label}) — setiap tick dalam had, X terkunci`, () => {
      resetPhysicsWorld();
      const { objects, velocities, wl, wr, travel, car } = makeCar(-1100, { moveX: false, moveY: true, travelMin: -3, travelMax: 3 }, { nested });
      expect(syncWheelComponents(objects)).toBe(2);
      let impactSeen = false;
      for (let i = 0; i < 400; i++) {
        step(objects, velocities);
        for (const [w, rx] of [[wl, -28], [wr, 28]] as const) {
          const t = travel(w, rx);
          expect(t.y, `tick ${i}: Y ${t.y.toFixed(2)}`).toBeGreaterThanOrEqual(-3 - HARD_TOL);
          expect(t.y, `tick ${i}: Y ${t.y.toFixed(2)}`).toBeLessThanOrEqual(3 + HARD_TOL);
          expect(Math.abs(t.x), `tick ${i}: X hanyut ${t.x.toFixed(2)}`).toBeLessThanOrEqual(HARD_TOL);
        }
        if (car.transform.y > 400) impactSeen = true;
      }
      expect(impactSeen, "kereta mesti sampai ke lantai").toBe(true);
      // Kereta mendarat rata — had keras tak boleh memusingkannya.
      expect(Math.abs(car.transform.rot || 0)).toBeLessThan(2);
    });
  }

  it("tayar melantun (restitution 0.8) — kereta melantun tapi tayar kekal dalam had", () => {
    resetPhysicsWorld();
    const { objects, velocities, wl, wr, travel, car } = makeCar(-1100, { moveX: false, moveY: true, travelMin: -3, travelMax: 3 }, { restitution: 0.8 });
    syncWheelComponents(objects);
    let bounced = false;
    let landed = false;
    for (let i = 0; i < 500; i++) {
      step(objects, velocities);
      if (car.transform.y > 420) landed = true;
      if (landed && car.transform.y < 200) bounced = true;
      for (const [w, rx] of [[wl, -28], [wr, 28]] as const) {
        const t = travel(w, rx);
        expect(t.y, `tick ${i}`).toBeGreaterThanOrEqual(-3 - HARD_TOL);
        expect(t.y, `tick ${i}`).toBeLessThanOrEqual(3 + HARD_TOL);
        expect(Math.abs(t.x), `tick ${i}`).toBeLessThanOrEqual(HARD_TOL);
      }
    }
    expect(bounced, "tayar melantun → kereta mesti melantun semula").toBe(true);
  });

  it("frame perlahan (30fps = 2 step/frame) — had dikuatkuasakan SETIAP step", () => {
    resetPhysicsWorld();
    const { objects, velocities, wl, travel } = makeCar(-1100, { moveX: false, moveY: true, travelMin: -3, travelMax: 3 });
    syncWheelComponents(objects);
    for (let i = 0; i < 200; i++) {
      step(objects, velocities, 1 / 30);
      const t = travel(wl, -28);
      expect(t.y).toBeGreaterThanOrEqual(-3 - HARD_TOL);
      expect(t.y).toBeLessThanOrEqual(3 + HARD_TOL);
    }
  });

  it("had tak simetri min=-2/max=12 — tayar tergantung berhenti TEPAT di max", () => {
    resetPhysicsWorld();
    const car = boxObj("car", 400, 100, 80, 24, { static: true });
    const w = boxObj("w", 400, 130, 12, 12, { mass: 0.5, circle: true });
    w.components.push(wheelComp({ targetId: "car", stiffness: 0, damping: 0, moveX: false, moveY: true, travelMin: -2, travelMax: 12 }));
    const objects = [car, w];
    const velocities: Velocity[] = collectIds(objects).map((id) => ({ id, vx: 0, vy: 0, vrot: 0 }));
    syncWheelComponents(objects);
    for (let i = 0; i < 120; i++) {
      step(objects, velocities);
      expect(w.transform.y - 130).toBeLessThanOrEqual(12 + HARD_TOL);
    }
    expect(w.transform.y - 130).toBeGreaterThan(12 - HARD_TOL);
    expect(Math.abs(w.transform.x - 400)).toBeLessThanOrEqual(HARD_TOL);
  });
});

// ================= 2. TAYAR ANAK — OFFSET PARENT LAPUK =================
describe("tayar ANAK badan kereta — tiada lagi 'tayar jatuh lebih laju'", () => {
  it("jatuh bebas 1s (tiada lantai): transform lokal tayar kekal di rehat, X tak hanyut, kereta tak berpusing", () => {
    resetPhysicsWorld();
    const car = boxObj("car", 400, -5000, 80, 24, { mass: 3 });
    const wl = boxObj("wl", -28, 14, 12, 12, { mass: 0.5, circle: true });
    const wr = boxObj("wr", 28, 14, 12, 12, { mass: 0.5, circle: true });
    wl.components.push(wheelComp({ moveX: false, moveY: true, travelMin: -10, travelMax: 10 }));
    wr.components.push(wheelComp({ moveX: false, moveY: true, travelMin: -10, travelMax: 10 }));
    car.children = [wl, wr];
    const objects = [car];
    const velocities: Velocity[] = collectIds(objects).map((id) => ({ id, vx: 0, vy: 0, vrot: 0 }));
    syncWheelComponents(objects);
    for (let i = 0; i < 60; i++) {
      step(objects, velocities);
      // Dahulu: lokal y = 14 + v·dt (sampai +25px pada 1500px/s) dan terus naik.
      expect(Math.abs(wl.transform.y - 14), `tick ${i}: lokal y ${wl.transform.y.toFixed(2)}`).toBeLessThan(1.5);
      expect(Math.abs(wl.transform.x + 28), `tick ${i}: lokal x ${wl.transform.x.toFixed(2)}`).toBeLessThan(0.5);
    }
    const vCar = velocities.find((v) => v.id === "car")!.vy;
    const vW = velocities.find((v) => v.id === "wl")!.vy;
    expect(vCar).toBeGreaterThan(1300); // ~1500 px/s selepas 1s
    expect(Math.abs(vCar - vW), "tayar & kereta jatuh SEIRAMA").toBeLessThan(5);
    expect(Math.abs(car.transform.rot || 0), "dahulu kereta berpusing ~-24° kerana teleport tayar").toBeLessThan(0.5);
  });

  it("kereta dipandu laju (motor) — tayar anak kekal di bawah kereta, bukan terkehadapan", () => {
    resetPhysicsWorld();
    const { objects, velocities, wl, wr, car, travel } = makeCar(424, { moveX: false, moveY: true, travelMin: -6, travelMax: 6 });
    syncWheelComponents(objects);
    for (let i = 0; i < 40; i++) step(objects, velocities);
    expect(setWheelJointMotor("wl", 600, 80)).toBe(true);
    expect(setWheelJointMotor("wr", 600, 80)).toBe(true);
    const startX = car.transform.x;
    for (let i = 0; i < 180; i++) {
      step(objects, velocities);
      for (const [w, rx] of [[wl, -28], [wr, 28]] as const) {
        expect(Math.abs(travel(w, rx).x), `tick ${i}`).toBeLessThanOrEqual(HARD_TOL);
      }
    }
    expect(car.transform.x - startX, "kereta mesti bergerak ke kanan").toBeGreaterThan(150);
  });
});

// ================= 3. MOVE X / MOVE Y =================
describe("Move X / Move Y", () => {
  function hanging(comp: any, opts: { rot?: number } = {}) {
    resetPhysicsWorld();
    const car = boxObj("car", 400, 100, 80, 24, { static: true, rot: opts.rot ?? 0 });
    const w = boxObj("w", 400, 140, 12, 12, { mass: 0.5, circle: true });
    w.components.push(wheelComp({ targetId: "car", stiffness: 0, damping: 0, ...comp }));
    const objects = [car, w];
    const velocities: Velocity[] = collectIds(objects).map((id) => ({ id, vx: 0, vy: 0, vrot: 0 }));
    syncWheelComponents(objects);
    return { car, w, objects, velocities };
  }

  it("Move Y sahaja (default tayar): turun ke max, X terkunci walau ditolak ke tepi", () => {
    const { w, objects, velocities } = hanging({ moveX: false, moveY: true, travelMin: -5, travelMax: 8 });
    for (let i = 0; i < 90; i++) {
      velocities.find((v) => v.id === "w")!.vx = 400; // tolak ke kanan setiap frame
      step(objects, velocities);
      expect(Math.abs(w.transform.x - 400), `tick ${i}`).toBeLessThanOrEqual(HARD_TOL);
      expect(w.transform.y - 140).toBeLessThanOrEqual(8 + HARD_TOL);
    }
    expect(w.transform.y - 140).toBeGreaterThan(8 - HARD_TOL);
  });

  it("Move X sahaja: Y terkunci (graviti tak menjatuhkan), X dalam minX..maxX", () => {
    const { w, objects, velocities } = hanging({ moveX: true, moveY: false, travelMinX: -4, travelMaxX: 9 });
    let maxX = -1e9;
    for (let i = 0; i < 90; i++) {
      velocities.find((v) => v.id === "w")!.vx = 300;
      step(objects, velocities);
      expect(Math.abs(w.transform.y - 140), `tick ${i}: Y ${w.transform.y}`).toBeLessThanOrEqual(HARD_TOL);
      expect(w.transform.x - 400).toBeLessThanOrEqual(9 + HARD_TOL);
      maxX = Math.max(maxX, w.transform.x - 400);
    }
    expect(maxX).toBeGreaterThan(9 - HARD_TOL);
    for (let i = 0; i < 90; i++) {
      velocities.find((v) => v.id === "w")!.vx = -300;
      step(objects, velocities);
      expect(w.transform.x - 400).toBeGreaterThanOrEqual(-4 - HARD_TOL);
    }
    expect(w.transform.x - 400).toBeLessThan(-4 + HARD_TOL);
  });

  it("Move X + Move Y: tayar bebas dalam KOTAK min/max kedua-dua paksi", () => {
    const { w, objects, velocities } = hanging({ moveX: true, moveY: true, travelMin: -3, travelMax: 7, travelMinX: -5, travelMaxX: 11 });
    for (let i = 0; i < 120; i++) {
      velocities.find((v) => v.id === "w")!.vx = 300;
      step(objects, velocities);
      const dx = w.transform.x - 400, dy = w.transform.y - 140;
      expect(dx, `tick ${i}`).toBeLessThanOrEqual(11 + HARD_TOL);
      expect(dx).toBeGreaterThanOrEqual(-5 - HARD_TOL);
      expect(dy, `tick ${i}`).toBeLessThanOrEqual(7 + HARD_TOL);
      expect(dy).toBeGreaterThanOrEqual(-3 - HARD_TOL);
    }
    // Graviti + tolakan kanan → berakhir di penjuru (maxX, maxY).
    expect(w.transform.x - 400).toBeGreaterThan(11 - HARD_TOL);
    expect(w.transform.y - 140).toBeGreaterThan(7 - HARD_TOL);
  });

  it("Move X + Move Y dengan spring: tayar kembali ke kedudukan rehat & motor memacu kereta", () => {
    resetPhysicsWorld();
    const { objects, velocities, car, wl, wr, travel } = makeCar(424, { moveX: true, moveY: true, travelMin: -6, travelMax: 6, travelMinX: -4, travelMaxX: 4 });
    syncWheelComponents(objects);
    for (let i = 0; i < 60; i++) step(objects, velocities);
    expect(setWheelJointMotor("wl", 200, 40)).toBe(true);
    expect(setWheelJointMotor("wr", 200, 40)).toBe(true);
    const startX = car.transform.x;
    for (let i = 0; i < 180; i++) {
      step(objects, velocities);
      for (const [w, rx] of [[wl, -28], [wr, 28]] as const) {
        const t = travel(w, rx);
        expect(Math.abs(t.x), `tick ${i}`).toBeLessThanOrEqual(4 + HARD_TOL);
        expect(Math.abs(t.y), `tick ${i}`).toBeLessThanOrEqual(6 + HARD_TOL);
      }
    }
    expect(car.transform.x - startX, "motor manual (mod X+Y) mesti menggerakkan kereta").toBeGreaterThan(40);
  });

  it("kedua-dua OFF: tayar terkunci di tempat (hanya berpusing)", () => {
    const { w, objects, velocities } = hanging({ moveX: false, moveY: false, travelMin: -20, travelMax: 20 });
    for (let i = 0; i < 90; i++) {
      velocities.find((v) => v.id === "w")!.vx = 300;
      step(objects, velocities);
      expect(Math.abs(w.transform.x - 400), `tick ${i}`).toBeLessThanOrEqual(HARD_TOL);
      expect(Math.abs(w.transform.y - 140), `tick ${i}`).toBeLessThanOrEqual(HARD_TOL);
    }
  });

  it("paksi ikut BADAN KERETA: kereta diputar 90° + Move Y → paksi Y kereta mendatar di dunia", () => {
    // rot 90° (ikut jam): Y-bawah kereta = arah −X dunia. Graviti (Y dunia)
    // tak boleh menggerakkan tayar; tolakan ke kiri dunia boleh, sehingga max.
    const { w, objects, velocities } = hanging({ moveX: false, moveY: true, travelMin: -5, travelMax: 8 }, { rot: 90 });
    for (let i = 0; i < 90; i++) {
      velocities.find((v) => v.id === "w")!.vx = -300;
      step(objects, velocities);
      expect(Math.abs(w.transform.y - 140), `tick ${i}: graviti tak boleh gerakkan`).toBeLessThanOrEqual(HARD_TOL);
      expect(400 - w.transform.x).toBeLessThanOrEqual(8 + HARD_TOL);
    }
    expect(400 - w.transform.x).toBeGreaterThan(8 - HARD_TOL);
  });

  it("model LAMA (tiada moveX/moveY): axisX/axisY + travelMin/Max kekal berfungsi", () => {
    const { w, objects, velocities } = hanging({ axisX: 0, axisY: 1, travelMin: -5, travelMax: 8 });
    expect(getWheelDebugInfo().length).toBe(0); // belum dibina
    for (let i = 0; i < 90; i++) {
      step(objects, velocities);
      expect(w.transform.y - 140).toBeLessThanOrEqual(8 + HARD_TOL);
    }
    expect(w.transform.y - 140).toBeGreaterThan(8 - HARD_TOL);
    const info = getWheelDebugInfo();
    expect(info.length).toBe(1);
    expect(info[0].mode).toBe("legacy");
    expect(info[0].t1).toBeGreaterThan(8 - HARD_TOL);
  });

  it("skrip: wheel_joint(move_x=…, travel_min_x=…) + wheel_obj(travel_min_x=, travel_max_x=)", () => {
    resetPhysicsWorld();
    const car = boxObj("car", 400, 100, 80, 24, { static: true, name: "car" });
    const w = boxObj("tire", 400, 140, 12, 12, { mass: 0.5, circle: true, name: "tire" });
    const objects = [car, w];
    const ctx: any = {
      globals: { _allObjectNames: ["car", "tire"] }, locals: {}, objects, velocities: [], camera: {}, globalRAM: {},
      storagePrefix: "test:", assets: [], animationClips: [], scenes: [], _activeSceneId: "", loadSceneTarget: null,
      localization: null, activeLocale: "en", setLocale: (l: string) => l, translate: (k: string, f?: string) => f ?? k,
      waitUntil: 0, functions: {}, typewriters: {}, streamSceneQueue: [], loadingProgress: {}, streamCompleted: [],
      createdIds: [], runtimeErrors: [], audioElements: {}, setCameraShake: () => {}, log: () => {}, playSound: () => {},
      stopSound: () => {}, pauseSound: () => {}, resumeSound: () => {}, setVolume: () => {}, loopSound: () => {},
      _allObjectNames: [], _allSoundNames: [], cameraShake: { intensity: 0, until: 0 }, objId: "car",
    };
    runEvent(parseScript('on run:\n    wheel_joint("tire", "car", stiffness=0, move_x=True, move_y=False, travel_min_x=-3, travel_max_x=3)\n    wheel_obj("tire", travel_min_x=-2, travel_max_x=14)'), "event_run", ctx);
    expect(ctx.runtimeErrors.filter((e: any) => e.type === "error").length).toBe(0);
    const velocities: Velocity[] = collectIds(objects).map((id) => ({ id, vx: 0, vy: 0, vrot: 0 }));
    for (let i = 0; i < 90; i++) {
      velocities.find((v) => v.id === "tire")!.vx = 300;
      step(objects, velocities);
      expect(w.transform.x - 400).toBeLessThanOrEqual(14 + HARD_TOL);
      expect(Math.abs(w.transform.y - 140)).toBeLessThanOrEqual(HARD_TOL);
    }
    expect(w.transform.x - 400).toBeGreaterThan(14 - HARD_TOL);
  });
});

// ================= 4. SUNTINGAN INSPECTOR BERKUAT KUASA PADA RUN SETERUSNYA =================
describe("Run kedua dalam sesi editor yang sama", () => {
  function oneRun(limit: number, wheelY = 130) {
    // Objek baharu (klon) dengan ID SAMA — macam editor memulakan Run lagi.
    const car = boxObj("car", 400, 100, 80, 24, { static: true });
    const w = boxObj("w", 400, wheelY, 12, 12, { mass: 0.5, circle: true });
    w.components.push(wheelComp({ targetId: "car", stiffness: 0, damping: 0, moveX: false, moveY: true, travelMin: -limit, travelMax: limit }));
    const objects = [car, w];
    const velocities: Velocity[] = collectIds(objects).map((id) => ({ id, vx: 0, vy: 0, vrot: 0 }));
    syncWheelComponents(objects);
    for (let i = 0; i < 120; i++) step(objects, velocities);
    return w.transform.y - wheelY;
  }

  it("had baharu dipakai TANPA reset dunia (dahulu had Run pertama kekal)", () => {
    resetPhysicsWorld();
    expect(oneRun(5)).toBeCloseTo(5, 0);
    // Dev tukar had 5 → 40 di Inspector, Run lagi (dunia fizik TIDAK direset):
    const second = oneRun(40);
    expect(second, `had baharu 40 mesti dipakai (dapat ${second.toFixed(1)})`).toBeGreaterThan(40 - HARD_TOL);
    expect(second).toBeLessThanOrEqual(40 + HARD_TOL);
  });

  it("tayar dialih di editor antara Run → titik rehat ikut kedudukan BAHARU", () => {
    resetPhysicsWorld();
    expect(oneRun(5, 130)).toBeCloseTo(5, 0);
    const second = oneRun(5, 150); // tayar dialih 20px ke bawah
    expect(second).toBeGreaterThan(5 - HARD_TOL);
    expect(second).toBeLessThanOrEqual(5 + HARD_TOL);
  });
});

// ================= 5. LOGIK HAD DIKONGSI (gizmo = fizik) =================
describe("wheelLimits — satu sumber kebenaran untuk gizmo & fizik", () => {
  it("resolveWheelFrame: mod & had setiap kombinasi Move X/Y", () => {
    const base = { travelMin: -4, travelMax: 12, travelMinX: -6, travelMaxX: 7 };
    const y = resolveWheelFrame({ ...base, moveX: false, moveY: true });
    expect(y.mode).toBe("y");
    expect([y.a1.x, y.a1.y, y.lo1, y.hi1, y.lo2, y.hi2]).toEqual([0, 1, -4, 12, 0, 0]);
    const x = resolveWheelFrame({ ...base, moveX: true, moveY: false });
    expect(x.mode).toBe("x");
    expect([x.a1.x, x.a1.y, x.lo1, x.hi1, x.lo2, x.hi2]).toEqual([1, 0, -6, 7, 0, 0]);
    const both = resolveWheelFrame({ ...base, moveX: true, moveY: true });
    expect(both.mode).toBe("both");
    expect([both.lo1, both.hi1, both.lo2, both.hi2]).toEqual([-4, 12, -6, 7]);
    const none = resolveWheelFrame({ ...base, moveX: false, moveY: false });
    expect(none.mode).toBe("none");
    expect([none.lo1, none.hi1, none.lo2, none.hi2]).toEqual([0, 0, 0, 0]);
    for (const f of [y, x, both, none]) expect(f.chassisLocal).toBe(true);
  });

  it("projek lama: tiada moveX/moveY → mod legacy (paksi dunia), travel simetri", () => {
    const f = resolveWheelFrame({ axisX: 0, axisY: 1, travel: 10 });
    expect(f.mode).toBe("legacy");
    expect(f.chassisLocal).toBe(false);
    expect([f.lo1, f.hi1]).toEqual([-10, 10]);
    expect(isLegacyWheelAxis({ axisX: 0, axisY: 1 })).toBe(true);
    expect(isLegacyWheelAxis({ moveY: true })).toBe(false);
  });

  it("explicitWheelFields: paksi tegak/mendatar lama → Move X/Y setara; serong → null", () => {
    expect(explicitWheelFields({ axisX: 0, axisY: 1, travelMin: -4, travelMax: 12 })).toMatchObject({ moveX: false, moveY: true, travelMin: -4, travelMax: 12 });
    // paksi ke ATAS (0,−1): +12 sepanjang paksi = 12px ke atas = Y −12
    expect(explicitWheelFields({ axisX: 0, axisY: -1, travelMin: -4, travelMax: 12 })).toMatchObject({ moveX: false, moveY: true, travelMin: -12, travelMax: 4 });
    expect(explicitWheelFields({ axisX: 1, axisY: 0, travelMin: -4, travelMax: 12 })).toMatchObject({ moveX: true, moveY: false, travelMinX: -4, travelMaxX: 12 });
    expect(explicitWheelFields({ axisX: 1, axisY: 1, travel: 10 })).toBeNull();
  });

  it("wheelLimitField: pemegang gizmo → medan komponen yang betul", () => {
    expect(wheelLimitField("y", 1, "lo")).toBe("travelMin");
    expect(wheelLimitField("y", 1, "hi")).toBe("travelMax");
    expect(wheelLimitField("x", 1, "lo")).toBe("travelMinX");
    expect(wheelLimitField("x", 1, "hi")).toBe("travelMaxX");
    expect(wheelLimitField("both", 1, "hi")).toBe("travelMax");
    expect(wheelLimitField("both", 2, "lo")).toBe("travelMinX");
    expect(wheelLimitField("legacy", 1, "lo")).toBe("travelMin");
  });

  it("debug info fizik = bingkai gizmo (had yang dilukis ialah had yang dikuatkuasakan)", () => {
    resetPhysicsWorld();
    const comp = { moveX: true, moveY: true, travelMin: -3, travelMax: 7, travelMinX: -5, travelMaxX: 11 };
    const car = boxObj("car", 400, 100, 80, 24, { static: true });
    const w = boxObj("w", 410, 140, 12, 12, { mass: 0.5, circle: true });
    w.components.push(wheelComp({ targetId: "car", ...comp }));
    const objects = [car, w];
    const velocities: Velocity[] = collectIds(objects).map((id) => ({ id, vx: 0, vy: 0, vrot: 0 }));
    syncWheelComponents(objects);
    step(objects, velocities);
    const info = getWheelDebugInfo()[0];
    const frame = resolveWheelFrame(comp);
    expect(info.mode).toBe(frame.mode);
    expect([info.lo1, info.hi1, info.lo2, info.hi2]).toEqual([frame.lo1, frame.hi1, frame.lo2, frame.hi2]);
    expect([info.a1x, info.a1y, info.a2x, info.a2y].map((n) => Math.round(n * 1e6) / 1e6 + 0)).toEqual([frame.a1.x, frame.a1.y, frame.a2.x, frame.a2.y]);
    // Titik rehat = kedudukan asal tayar relatif pusat kereta (px enjin).
    expect(info.restX).toBeCloseTo(10, 3);
    expect(info.restY).toBeCloseTo(40, 3);
    expect(info.radius).toBeCloseTo(12, 3);
  });
});

// ================= 6. RENDER: ANAK IKUT INTERPOLASI PARENT =================
describe("applyRenderInterpolation — tayar anak dilukis bersama badan kereta", () => {
  it("anak mewarisi delta adunan parent + deltanya sendiri", () => {
    const wheel: any = { id: "w", transform: { x: -28, y: 14, rot: 30, sX: 24, sY: 24 }, _renderT: { x: -28, y: 13, rot: 20 }, children: [] };
    const plain: any = { id: "p", transform: { x: 5, y: 5, rot: 0, sX: 10, sY: 10 }, children: [] };
    const car: any = { id: "car", transform: { x: 400, y: 300, rot: 10, sX: 80, sY: 24 }, _renderT: { x: 390, y: 275, rot: 8 }, children: [wheel, plain] };
    const other: any = { id: "o", transform: { x: 1, y: 2, rot: 0, sX: 10, sY: 10 }, children: [] };
    const flat = applyRenderInterpolation(flattenWithWorldTransform([car, other] as any));
    const by = (id: string) => flat.find((f: any) => f.obj.id === id)!;
    // kereta: dunia teradun sendiri
    expect([by("car").worldX, by("car").worldY, by("car").worldRot]).toEqual([390, 275, 8]);
    // v2.0.2 ORBIT: dunia mentah tayar = car + R(carRot10°)·(−28,14)
    //  = (369.9943, 308.9252, 40), kemudian + delta kereta (−10,−25,−2)
    //  + delta sendiri (0,−1,−10) → (359.9943, 282.9252, 28)
    expect([by("w").worldX, by("w").worldY, by("w").worldRot]).toEqual([
      359.9943084283212, 282.92515956749685, 28,
    ]);
    // anak tanpa fizik pun ikut parent (orbit: car + R(10°)·(5,5) + delta car)
    expect([by("p").worldX, by("p").worldY]).toEqual([394.0557978767264, 280.79227965339567]);
    // objek lain tak terusik
    expect([by("o").worldX, by("o").worldY]).toEqual([1, 2]);
  });
});

// ================= 7. DIAGNOSTIK: TAYAR TANPA CHASSIS =================
describe("tayar TANPA chassis target — jatuh bebas + amaran diagnostic", () => {
  it("tayar longgar (bukan anak badan kereta, tiada targetId) jatuh MELAMPAUI had & amaran keluar", () => {
    resetPhysicsWorld();
    const ground = boxObj("ground", 400, 300, 800, 40, { static: true });
    const car = boxObj("car", 400, 100, 80, 24, { mass: 3 });
    // Tayar LONGGAR di scene root — bukan anak kereta, tiada targetId.
    const w = boxObj("w", 380, 140, 12, 12, { mass: 0.5, circle: true });
    w.components.push(wheelComp({ moveX: false, moveY: true, travelMin: -6, travelMax: 6 }));
    const objects = [ground, car, w];
    const velocities: Velocity[] = collectIds(objects).map((id) => ({ id, vx: 0, vy: 0, vrot: 0 }));
    // tiada chassis boleh dicapai → 0 sambungan diminta
    expect(syncWheelComponents(objects)).toBe(0);
    for (let i = 0; i < 60; i++) step(objects, velocities);
    // Bukan bug had: sambungan memang tak wujud → tayar jatuh bebas seperti
    // badan biasa, jauh melebihi travelMax 6px (laporan "terlepas dari max").
    expect(w.transform.y - 140).toBeGreaterThan(50);
    // Amaran diagnostic muncul dalam queue engine diagnostics (Debug console).
    const diags = drainEngineDiagnostics();
    expect(diags.some((d) => d.msg.includes("no chassis target"))).toBe(true);
  });
});
