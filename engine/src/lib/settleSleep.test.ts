/**
 * SETTLE & SLEEP — regression tests for the "getaran kecil walau sepatutnya
 * ia berhenti" fix. PHYSICS IS NOW PLANCK.JS (Box2D) — see physicsWorld.ts.
 *
 * Engine behaviours locked in here:
 *  1. A box resting flat on a floor stops moving completely (sleeps, rot=0,
 *     frozen transform) — no eternal sink→pop vibration.
 *  2. A perfectly centred stack does NOT spontaneously topple — it settles
 *     and sleeps with rot = 0.
 *  3. Toppling still works (covered in properContactPhysics.test.ts).
 *  4. A sleeping stack is woken by a hard impact from above.
 *  5. A sleeping body wakes when its support disappears (no floating).
 *  6. A script velocity write wakes a sleeping body.
 *
 * Tick flow mirrors the real runtimes (entry.ts / RuntimeCore): integrate
 * non-owned objects, then let the Planck world simulate + resolve.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { resolveCollisions, flattenForCollision, applyVelRecursive } from "@/lib/physicsTick";
import { resetPhysicsWorld } from "@/lib/physicsWorld";
import { initBox2DForTests } from "@/lib/box2dNodeLoader";

beforeAll(async () => { await initBox2DForTests(); });

function body(id: string, x: number, y: number, w: number, h: number, opts: any = {}) {
  return {
    id, name: id,
    components: [
      {
        type: "rigidbody",
        gravity: 1, bodyType: opts.static ? "static" : "dynamic", sensorType: "solid",
        mass: opts.mass ?? 1,
        freezeRotation: opts.freezeRotation ?? false,
        friction: opts.friction ?? 0.3,
        restitution: opts.restitution ?? 0,
      },
      { type: "collision", collisionType: "box", width: w, height: h, offsetX: 0, offsetY: 0 },
    ],
    transform: { x, y, rot: opts.rot ?? 0, sX: 1, sY: 1 },
    children: [],
  };
}

/** One engine tick — the shared runtime physics step. */
function step(objects: any[], velocities: any[], dt = 1 / 60, worldGravity = 1500) {
  applyVelRecursive(objects, velocities, dt, worldGravity, 3000, true);
  return resolveCollisions(flattenForCollision(objects), velocities, dt, worldGravity, 3000);
}

const asleep = (vel: any) => vel.vx === 0 && vel.vy === 0 && (vel.vrot || 0) === 0;

describe("SETTLE & SLEEP (Planck engine)", () => {

  it("box on floor comes to a complete stop: sleeps, rot stays 0, transform frozen", () => {
    const floor = body("floor", 100, 300, 400, 20, { static: true });
    const box = body("box", 100, 265, 50, 50);
    const objects = [floor, box];
    const velocities = [
      { id: "floor", vx: 0, vy: 0, vrot: 0 },
      { id: "box", vx: 0, vy: 0, vrot: 0 },
    ];
    for (let i = 0; i < 300; i++) step(objects, velocities);
    const boxVel = velocities[1];
    // Sleeping: planck zeroes the velocity state (write-back hard-zeros it).
    expect(asleep(boxVel)).toBe(true);
    expect(Math.abs(box.transform.rot || 0)).toBeLessThan(0.01);
    // Frozen: run 120 more frames — transform must not change by even 0.001px
    const frozenY = box.transform.y;
    const frozenX = box.transform.x;
    for (let i = 0; i < 120; i++) step(objects, velocities);
    expect(box.transform.y).toBe(frozenY);
    expect(box.transform.x).toBe(frozenX);
  });

  it("perfectly centred stack of 2 does NOT spontaneously topple — settles with rot=0", () => {
    const floor = body("floor", 100, 300, 400, 20, { static: true });
    const lower = body("lower", 100, 240, 50, 50);
    const upper = body("upper", 100, 190, 50, 50);
    const objects = [floor, lower, upper];
    const velocities = [
      { id: "floor", vx: 0, vy: 0, vrot: 0 },
      { id: "lower", vx: 0, vy: 0, vrot: 0 },
      { id: "upper", vx: 0, vy: 0, vrot: 0 },
    ];
    let peakRot = 0;
    for (let i = 0; i < 300; i++) {
      step(objects, velocities);
      peakRot = Math.max(peakRot, Math.abs(lower.transform.rot || 0), Math.abs(upper.transform.rot || 0));
    }
    // Box2D's symmetric solver keeps a centred stack upright — no pump.
    expect(peakRot).toBeLessThan(3);
    expect(asleep(velocities[1])).toBe(true);
    expect(asleep(velocities[2])).toBe(true);
    expect(Math.abs(upper.transform.rot || 0)).toBeLessThan(0.5);
  });

  it("hard impact wakes a sleeping stack", () => {
    const floor = body("floor", 100, 300, 400, 20, { static: true });
    const box = body("box", 100, 265, 50, 50);
    const objects = [floor, box];
    const velocities = [
      { id: "floor", vx: 0, vy: 0, vrot: 0 },
      { id: "box", vx: 0, vy: 0, vrot: 0 },
    ];
    for (let i = 0; i < 200; i++) step(objects, velocities);
    expect(asleep(velocities[1])).toBe(true);
    const preImpact = { x: box.transform.x, y: box.transform.y };
    // Drop a heavy ball on it from high above
    const ball = body("ball", 100, 0, 30, 30, { mass: 3 });
    objects.push(ball);
    velocities.push({ id: "ball", vx: 0, vy: 0, vrot: 0 });
    for (let i = 0; i < 40; i++) step(objects, velocities);
    // The sleeping box must have been woken by the impact (it gets pushed —
    // the ball compresses the resting contact by a fraction of a pixel).
    const moved = Math.abs(box.transform.x - preImpact.x) + Math.abs(box.transform.y - preImpact.y);
    expect(moved).toBeGreaterThan(0.02);
  });

  it("sleeping body wakes when its support is removed (no floating in place)", () => {
    const floor = body("floor", 100, 300, 400, 20, { static: true });
    const box = body("box", 100, 265, 50, 50);
    const objects = [floor, box];
    const velocities = [
      { id: "floor", vx: 0, vy: 0, vrot: 0 },
      { id: "box", vx: 0, vy: 0, vrot: 0 },
    ];
    for (let i = 0; i < 200; i++) step(objects, velocities);
    expect(asleep(velocities[1])).toBe(true);
    // Remove the floor
    objects.splice(0, 1);
    velocities.splice(0, 1);
    for (let i = 0; i < 30; i++) step(objects, velocities);
    // and it must be FALLING (y increasing, significant downward speed)
    expect(velocities[0].vy).toBeGreaterThan(100);
  });

  it("script velocity write wakes a sleeping body (set velocity → moves again)", () => {
    const floor = body("floor", 100, 300, 400, 20, { static: true });
    const box = body("box", 100, 265, 50, 50);
    const objects = [floor, box];
    const velocities = [
      { id: "floor", vx: 0, vy: 0, vrot: 0 },
      { id: "box", vx: 0, vy: 0, vrot: 0 },
    ];
    for (let i = 0; i < 200; i++) step(objects, velocities);
    expect(asleep(velocities[1])).toBe(true);
    // Script sets velocity (like the velocity() script API does)
    velocities[1].vx = 200;
    const startX = box.transform.x;
    for (let i = 0; i < 10; i++) step(objects, velocities);
    expect(box.transform.x).toBeGreaterThan(startX + 5);
  });

  it("stack settles and sleeps fully (both bodies) — no residual vibration", () => {
    const floor = body("floor", 100, 300, 400, 20, { static: true });
    const lower = body("lower", 100, 240, 50, 50);
    const upper = body("upper", 100, 190, 50, 50);
    const objects = [floor, lower, upper];
    const velocities = [
      { id: "floor", vx: 0, vy: 0, vrot: 0 },
      { id: "lower", vx: 0, vy: 0, vrot: 0 },
      { id: "upper", vx: 0, vy: 0, vrot: 0 },
    ];
    for (let i = 0; i < 240; i++) step(objects, velocities);
    expect(asleep(velocities[1])).toBe(true);
    expect(asleep(velocities[2])).toBe(true);
    const ly = lower.transform.y, uy = upper.transform.y;
    for (let i = 0; i < 60; i++) step(objects, velocities);
    expect(lower.transform.y).toBe(ly);
    expect(upper.transform.y).toBe(uy);
  });

  it("stack settles FAST: asleep within ~2s, no 10s bounce", () => {
    const floor = body("floor", 100, 300, 400, 20, { static: true });
    const lower = body("lower", 100, 240, 50, 50);
    const upper = body("upper", 100, 190, 50, 50);
    const objects = [floor, lower, upper];
    const velocities = [
      { id: "floor", vx: 0, vy: 0, vrot: 0 },
      { id: "lower", vx: 0, vy: 0, vrot: 0 },
      { id: "upper", vx: 0, vy: 0, vrot: 0 },
    ];
    for (let i = 0; i < 120; i++) step(objects, velocities);  // 2 seconds
    expect(asleep(velocities[1])).toBe(true);
    expect(asleep(velocities[2])).toBe(true);
  });

  it("restitution does not cause endless micro-bouncing (bouncy ball settles)", () => {
    const floor = body("floor", 100, 300, 400, 20, { static: true, restitution: 0.8 });
    const ball = body("ball", 100, 100, 30, 30, { restitution: 0.8 });
    const objects = [floor, ball];
    const velocities = [
      { id: "floor", vx: 0, vy: 0, vrot: 0 },
      { id: "ball", vx: 0, vy: 0, vrot: 0 },
    ];
    for (let i = 0; i < 600; i++) step(objects, velocities);  // 10 seconds
    expect(asleep(velocities[1])).toBe(true);
    const frozenY = ball.transform.y;
    for (let i = 0; i < 60; i++) step(objects, velocities);
    expect(ball.transform.y).toBe(frozenY);
  });

  it("applyVelRecursive integrates non-owned descendants (velocity-driven child moves)", () => {
    // Objects NOT owned by the Planck world (no dynamic rigidbody) are still
    // velocity-integrated by applyVelRecursive — scripts move them directly.
    const parent = {
      id: "parent", name: "parent", components: [],
      transform: { x: 0, y: 0, rot: 0, sX: 1, sY: 1 },
      children: [{
        id: "child", name: "child",
        components: [],  // no rigidbody → velocity integration only
        transform: { x: 0, y: 0, rot: 0, sX: 1, sY: 1 },
        children: [],
      }],
    };
    const objects = [parent];
    const velocities = [
      { id: "parent", vx: 0, vy: 0, vrot: 0 },
      { id: "child", vx: 50, vy: 30, vrot: 0 },
    ];
    applyVelRecursive(objects, velocities, 1 / 60, 1500, 3000, false);
    expect(objects[0].children[0].transform.y).toBeGreaterThan(0);
    expect(objects[0].children[0].transform.x).toBeGreaterThan(0);
  });
});
