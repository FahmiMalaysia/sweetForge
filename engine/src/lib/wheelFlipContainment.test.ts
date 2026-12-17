/**
 * WHEEL FLIP CONTAINMENT (v2.0.5) — laporan pengguna:
 *   1. "rigidbody anak dalam parent yang ada rigidbody juga rosak"
 *   2. "tayar bersambung boleh terkeluar dari fizik"
 *   3. "kalau kereta terpusing, tayar boleh glitch terpelanting jauh"
 *
 * INVARIANT: tayar bersambung (wheel joint) sentiasa berorbit badan kereta
 * pada radius ≈ |offset rehat| ± travel — TIDAK KIRA berapa derajat kereta
 * berpusing. Radius meletup = tayar "terpelanting jauh". Tajam & mudah diukur.
 */
import { describe, it, expect, beforeAll } from "vitest";
import {
  resetPhysicsWorld,
  syncWheelComponents,
  setWheelJointMotor,
} from "@/lib/physicsWorld";
import { initBox2DForTests } from "@/lib/box2dNodeLoader";
import { applyVelRecursive, resolveCollisions, flattenForCollision, type Velocity } from "@/lib/physicsTick";
import { composeChildWorld } from "@/lib/childUtils";
import { drainEngineDiagnostics } from "@/lib/errorReporter";

beforeAll(async () => { await initBox2DForTests(); });

function boxObj(id: string, x: number, y: number, w: number, h: number, opts: any = {}) {
  return {
    id, name: opts.name || id,
    components: (opts.noPhysics ? [] : [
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
    ]) as any[],
    transform: { x, y, rot: opts.rot ?? 0, sX: opts.circle ? w * 2 : w, sY: opts.circle ? h * 2 : h, anchor: "free" },
    children: [] as any[],
  };
}

function step(objects: any[], velocities: any[], dt = 1 / 60, worldGravity = 1500) {
  applyVelRecursive(objects, velocities, dt, worldGravity, 3000, true);
  return resolveCollisions(flattenForCollision(objects), velocities, dt, worldGravity, 3000);
}

function wheelWorldOf(car: any, wheel: any) {
  return composeChildWorld(car.transform.x, car.transform.y, car.transform.rot || 0, wheel.transform.x, wheel.transform.y);
}

describe("tayar kekal terkurung bila kereta berpusing/mendarat (containment)", () => {
  it("T1: kereta spin 250°/s + jatuh + mendarat — radius tayar dari pusat kereta TIDAK meletup", () => {
    resetPhysicsWorld();
    const ground = boxObj("ground", 400, 300, 900, 40, { static: true, friction: 0.8 });
    const car = boxObj("car", 400, 120, 80, 24, { mass: 3, friction: 0.5 });
    const disc = boxObj("disc", -28, 14, 12, 12, { mass: 0.5, circle: true, friction: 0.9 });
    disc.components.push({ type: "wheel", id: "cw", targetId: "", stiffness: 4, damping: 0.6, collide: false, moveX: false, moveY: true, travelMin: -6, travelMax: 6 });
    car.children.push(disc);
    const objects = [ground, car];
    const velocities: Velocity[] = [
      { id: "ground", vx: 0, vy: 0, vrot: 0 },
      { id: "car", vx: 0, vy: 0, vrot: 250 }, // kereta terpusing kuat
      { id: "disc", vx: 0, vy: 0, vrot: 0 },
    ];
    expect(syncWheelComponents(objects)).toBe(1);
    const restRadius = Math.hypot(-28, 14);
    const TRAVEL = 6, MARGIN = 15;
    let maxRadius = 0;
    for (let i = 0; i < 360; i++) {
      step(objects, velocities);
      if (i % 3 === 0) {
        const w = wheelWorldOf(car, disc);
        maxRadius = Math.max(maxRadius, Math.hypot(w.x - car.transform.x, w.y - car.transform.y));
      }
    }
    const bound = restRadius + TRAVEL + MARGIN; // ≈ 52px
    console.log(`[T1] restRadius=${restRadius.toFixed(1)} maxRadius=${maxRadius.toFixed(1)} bound=${bound.toFixed(1)}`);
    expect(maxRadius, `radius tayar ${maxRadius.toFixed(1)}px > ${bound.toFixed(1)}px = TERPELANTING`).toBeLessThanOrEqual(bound);
  });

  it("T2: kereta meluncur laju TANPA spin — radius tayar kekal (regresi write-back)", () => {
    resetPhysicsWorld();
    const ground = boxObj("ground", 400, 300, 900, 40, { static: true, friction: 0.05 });
    const car = boxObj("car", 400, 250, 80, 24, { mass: 3, friction: 0.05 });
    const disc = boxObj("disc", -28, 14, 12, 12, { mass: 0.5, circle: true, friction: 0.2 });
    disc.components.push({ type: "wheel", id: "cw", targetId: "", stiffness: 4, damping: 0.6, collide: false, moveX: false, moveY: true, travelMin: -6, travelMax: 6 });
    car.children.push(disc);
    const objects = [ground, car];
    const velocities: Velocity[] = [
      { id: "ground", vx: 0, vy: 0, vrot: 0 },
      { id: "car", vx: 0, vy: 0, vrot: 0 },
      { id: "disc", vx: 0, vy: 0, vrot: 0 },
    ];
    expect(syncWheelComponents(objects)).toBe(1);
    expect(setWheelJointMotor("disc", 400, 60)).toBe(true);
    const restRadius = Math.hypot(-28, 14);
    let maxRadius = 0;
    for (let i = 0; i < 240; i++) {
      step(objects, velocities);
      if (i % 3 === 0) {
        const w = wheelWorldOf(car, disc);
        maxRadius = Math.max(maxRadius, Math.hypot(w.x - car.transform.x, w.y - car.transform.y));
      }
    }
    const bound = restRadius + 6 + 8;
    console.log(`[T2] maxRadius=${maxRadius.toFixed(1)} bound=${bound.toFixed(1)}`);
    expect(maxRadius).toBeLessThanOrEqual(bound);
  });

  it("T3: jatuh laju ke lantai nipis — tayar TIDAK terobos keluar dari fizik (CCD)", () => {
    resetPhysicsWorld();
    const ground = boxObj("ground", 400, 400, 900, 10, { static: true }); // lantai nipis 10px
    const car = boxObj("car", 400, -600, 80, 24, { mass: 3 });
    const disc = boxObj("disc", -28, 14, 12, 12, { mass: 0.5, circle: true });
    disc.components.push({ type: "wheel", id: "cw", targetId: "", stiffness: 4, damping: 0.6, collide: false, moveX: false, moveY: true, travelMin: -6, travelMax: 6 });
    car.children.push(disc);
    const objects = [ground, car];
    const velocities: Velocity[] = [
      { id: "ground", vx: 0, vy: 0, vrot: 0 },
      { id: "car", vx: 0, vy: 0, vrot: 0 },
      { id: "disc", vx: 0, vy: 0, vrot: 0 },
    ];
    expect(syncWheelComponents(objects)).toBe(1);
    const floorBottom = 400 + 5;
    let wheelBelow = 0;
    for (let i = 0; i < 300; i++) {
      step(objects, velocities);
      const w = wheelWorldOf(car, disc);
      if (w.y > floorBottom + 30) wheelBelow++;
    }
    console.log(`[T3] wheelBelow=${wheelBelow} finalWY=${wheelWorldOf(car, disc).y.toFixed(1)} carY=${car.transform.y.toFixed(1)}`);
    expect(wheelBelow, "tayar terobos lantai nipis (tiada CCD)").toBe(0);
  });

  it("T4: rigidbody anak dalam parent rigidbody TANPA sambungan — amaran diagnostic keluar", () => {
    resetPhysicsWorld();
    const ground = boxObj("ground", 400, 300, 900, 40, { static: true });
    const car = boxObj("car", 400, 200, 80, 24, { mass: 3 });
    const loose = boxObj("loose", 10, 0, 16, 16, { mass: 1 }); // anak, tiada wheel
    car.children.push(loose);
    drainEngineDiagnostics();
    const objects = [ground, car];
    const velocities: Velocity[] = collect(objects);
    function collect(objs: any[]): Velocity[] {
      const out: Velocity[] = [];
      const walk = (o: any) => { out.push({ id: o.id, vx: 0, vy: 0, vrot: 0 }); (o.children || []).forEach(walk); };
      objs.forEach(walk);
      return out;
    }
    for (let i = 0; i < 30; i++) step(objects, velocities);
    const diags = drainEngineDiagnostics();
    console.log(`[T4] diags=${JSON.stringify(diags.map(d => d.msg.slice(0, 60)))}`);
    expect(diags.some((d) => d.msg.includes("loose") && d.msg.includes("independently"))).toBe(true);
  });
});
