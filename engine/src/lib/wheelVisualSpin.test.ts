/**
 * VISUAL WHEEL SPIN (v2.0.3) — putaran dinamik tanpa freeze & tanpa skrip.
 *
 * Laporan pengguna: "dalam real life disc berpusing — freeze buat tayar tak
 * berputar, spin manual (transform_obj) tak dinamik". Setup DINAMIK yang
 * betul: disc = anak badan kereta (Rigidbody + Collision + Wheel, TIADA
 * freeze), tayar visual = anak disc (tiada fizik). Motor wheel joint
 * memutar badan fizik disc → write-back kemas kini disc.transform.rot
 * setiap frame → renderer orbit (v2.0.2) memutar tayar visual mengikut
 * disc. Ujian ini MENGUNCI tingkah laku tersebut.
 */
import { describe, it, expect, beforeAll } from "vitest";
import {
  resetPhysicsWorld,
  syncWheelComponents,
  setWheelJointMotor,
} from "@/lib/physicsWorld";
import { initBox2DForTests } from "@/lib/box2dNodeLoader";
import { applyVelRecursive, resolveCollisions, flattenForCollision, type Velocity } from "@/lib/physicsTick";
import { flattenWithWorldTransform } from "@/lib/childUtils";

beforeAll(async () => { await initBox2DForTests(); });

const HARD = 0.75;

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

describe("disc berpusing DINAMIK (motor) — tayar visual anak ikut tanpa skrip", () => {
  it("motor memutar disc; tayar visual (anak disc, tiada fizik) ikut rot & posisi disc", () => {
    resetPhysicsWorld();
    const ground = boxObj("ground", 400, 300, 800, 40, { static: true });
    // Badan kereta: freeze rotation (badan kekal tegak — TIDAK sekat disc).
    const car = boxObj("car", 400, 200, 80, 24, { mass: 3, freezeRotation: true });
    const carComp = car.components[0] as any;
    carComp.friction = 0.4;
    // Disc: ANAK badan kereta — Rigidbody + Collision circle + Wheel (TIADA freeze).
    const disc = boxObj("disc", -28, 14, 12, 12, { mass: 0.5, circle: true, friction: 0.9 });
    disc.components.push({ type: "wheel", id: "cw_disc", targetId: "", stiffness: 4, damping: 0.6, collide: false, moveX: false, moveY: true, travelMin: -6, travelMax: 6 });
    car.children.push(disc);
    // Tayar VISUAL: anak disc, TIADA komponen fizik langsung.
    const tire = boxObj("tire", 0, 0, 20, 20, { noPhysics: true });
    tire.transform.sX = 20; tire.transform.sY = 20;
    disc.children.push(tire);

    const objects = [ground, car];
    const velocities: Velocity[] = [
      { id: "ground", vx: 0, vy: 0, vrot: 0 },
      { id: "car", vx: 0, vy: 0, vrot: 0 },
      { id: "disc", vx: 0, vy: 0, vrot: 0 },
    ];
    expect(syncWheelComponents(objects)).toBe(1);

    // Pacu motor — kelajuan tanah sasaran 300 px/s.
    expect(setWheelJointMotor("disc", 300, 80)).toBe(true);
    for (let i = 0; i < 90; i++) step(objects, velocities);

    // 1) Kereta digerakkan oleh motor (bukan skrip posisi).
    expect(car.transform.x, "kereta mesti bergerak ke kanan").toBeGreaterThan(410);
    // 2) Disc benar-benar BERPUTING (dunia nyata: disc berpusing — bukan freeze).
    const discRot = Number(disc.transform.rot || 0);
    expect(Math.abs(discRot), `disc spin ${discRot.toFixed(1)}°`).toBeGreaterThan(30);
    // 3) Tayar visual ikut putaran disc — orbit renderer (v2.0.2):
    //    worldRot(tire) = carRot + discLocalRot + 0.
    const flat = flattenWithWorldTransform(objects as any);
    const byId = (id: string) => flat.find((f: any) => f.obj.id === id)!;
    const carRot = Number(car.transform.rot || 0);
    expect(byId("tire").worldRot).toBeCloseTo(carRot + discRot, 4);
    expect(Math.abs(byId("tire").worldRot), "tayar visual ikut spin disc").toBeGreaterThan(30);
    // 4) Tayar visual kekal MELEKAT pada disc (orbit posisi) walaupun disc
    //    sedang berpusing & kereta bergerak.
    const discItem = byId("disc");
    const dx = byId("tire").worldX - discItem.worldX;
    const dy = byId("tire").worldY - discItem.worldY;
    expect(Math.abs(dx), `tire glued dx ${dx.toFixed(2)}`).toBeLessThanOrEqual(HARD + 0.5);
    expect(Math.abs(dy), `tire glued dy ${dy.toFixed(2)}`).toBeLessThanOrEqual(HARD + 0.5);
  });
});
