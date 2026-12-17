/**
 * CONTACT PHYSICS — Integration Tests
 *
 * PHYSICS IS NOW PLANCK.JS (Box2D) — physicsWorld.ts. The historical fixes
 * this file guarded are now INHERENT to the library:
 *  - Off-balance objects topple (contact impulses at contact points, τ = r×J)
 *  - Centred contacts produce zero torque → platformer floors stay stable
 *  - freezeRotation bodies never rotate from contacts
 *
 * Engine-specific contracts kept on top of the library:
 *  - Side contacts are frictionless (wall-slide contract — see
 *    wallSlideGravity.test.ts); floor/ceiling contacts keep friction.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { resolveCollisions, flattenForCollision, applyVelRecursive } from "@/lib/physicsTick";
import { resetPhysicsWorld } from "@/lib/physicsWorld";
import { initBox2DForTests } from "@/lib/box2dNodeLoader";

beforeAll(async () => { await initBox2DForTests(); });

function makeScene(opts: {
  boxX: number; boxY: number; boxW?: number; boxH?: number;
  platX: number; platY: number; platW?: number; platH?: number;
  mass?: number; gravity?: number;
  freezeRotation?: boolean; friction?: number; restitution?: number;
}) {
  const boxW = opts.boxW ?? 50;
  const boxH = opts.boxH ?? 50;
  const platW = opts.platW ?? 100;
  const platH = opts.platH ?? 20;
  const platform = {
    id: "plat", name: "platform",
    components: [
      { type: "rigidbody", gravity: 0, bodyType: "static", sensorType: "solid", friction: 0.3 },
      { type: "collision", collisionType: "box", width: platW, height: platH, offsetX: 0, offsetY: 0 },
    ],
    transform: { x: opts.platX, y: opts.platY, rot: 0, sX: 1, sY: 1 },
    children: [],
  };
  const box = {
    id: "box", name: "box",
    components: [
      {
        type: "rigidbody", gravity: opts.gravity ?? 1, bodyType: "dynamic", sensorType: "solid",
        mass: opts.mass ?? 1,
        freezeRotation: opts.freezeRotation ?? false,
        friction: opts.friction ?? 0.3,
        restitution: opts.restitution ?? 0,
      },
      { type: "collision", collisionType: "box", width: boxW, height: boxH, offsetX: 0, offsetY: 0 },
    ],
    transform: { x: opts.boxX, y: opts.boxY, rot: 0, sX: 1, sY: 1 },
    children: [],
  };
  const velocities = [
    { id: "box", vx: 0, vy: 0, vrot: 0 },
    { id: "plat", vx: 0, vy: 0, vrot: 0 },
  ];
  return { objects: [platform, box], velocities, box, platform };
}

/** One engine tick — the shared runtime physics step (planck owns dynamics). */
function runTicks(scene: any, n: number, dt: number = 1 / 60) {
  const worldGravity = 1500;
  for (let i = 0; i < n; i++) {
    applyVelRecursive(scene.objects, scene.velocities, dt, worldGravity, 3000, true);
    resolveCollisions(flattenForCollision(scene.objects), scene.velocities, dt, worldGravity, 3000);
  }
}

describe("CONTACT PHYSICS — Stability (no regression)", () => {

  it("Test 1: box centered on platform → stable, no rotation, grounded", () => {
    const scene = makeScene({ boxX: 50, boxY: 165, platX: 50, platY: 200 });
    runTicks(scene, 60);
    // Contact strip is centred under the COM → zero torque.
    expect(Math.abs(scene.box.transform.rot)).toBeLessThan(0.5);
    // Box should still be on platform
    expect(scene.box.transform.y).toBeLessThan(200);
    expect((scene.box as any)._grounded).toBe(true);
  });

  it("Test 2: box pushed across platform while sliding → no significant friction spin", () => {
    // Box sliding right along a platform. μ·g deceleration (450px/s²) is far
    // below the tip threshold g·(w/h) = 1500px/s², so the box rocks at most
    // slightly while stopping — it must NOT tumble.
    const scene = makeScene({ boxX: 50, boxY: 165, platX: 50, platY: 200 });
    scene.velocities[0].vx = 120;  // slide right
    runTicks(scene, 120);
    expect(Math.abs(scene.box.transform.rot)).toBeLessThan(10);
    // Box actually moved right (friction may slow it, but it moves)
    expect(scene.box.transform.x).toBeGreaterThan(50);
  });

  it("Test 4: box in air → falls straight, no spin", () => {
    const scene = makeScene({ boxX: 50, boxY: 0, platX: 9999, platY: 9999 });
    runTicks(scene, 30);
    // Should have fallen (gravity)
    expect(scene.box.transform.y).toBeGreaterThan(0);
    // Should NOT have rotated (no contact = no torque source at all)
    expect(Math.abs(scene.box.transform.rot)).toBeLessThan(0.1);
  });

  it("Test 5: box lands flat, centred → stays flat", () => {
    const scene = makeScene({ boxX: 50, boxY: 50, platX: 50, platY: 200 });
    runTicks(scene, 120);  // enough time to fall + land
    // Landing impulse hits the manifold centre = COM → no spin
    expect(Math.abs(scene.box.transform.rot)).toBeLessThan(2);
  });

  it("Test 7: freezeRotation=true → vrot forced to 0 even when off-balance", () => {
    const scene = makeScene({
      boxX: 65, boxY: 165, platX: 30, platY: 200, platW: 60,
      freezeRotation: true,
    });
    scene.velocities[0].vrot = 25;  // try to spin it
    runTicks(scene, 30);
    expect(scene.velocities[0].vrot).toBe(0);
    expect(Math.abs(scene.box.transform.rot)).toBeLessThan(1);
  });

  it("Test 8: multiple physics cycles don't accumulate state", () => {
    for (let cycle = 0; cycle < 5; cycle++) {
      const scene = makeScene({ boxX: 50, boxY: 165, platX: 50, platY: 200 });
      runTicks(scene, 30);
      expect(isFinite(scene.box.transform.rot)).toBe(true);
      expect(isFinite(scene.box.transform.x)).toBe(true);
    }
  });
});

describe("CONTACT PHYSICS — Toppling (static equilibrium)", () => {

  it("Test 3: box hanging off the edge → TIPS and topples", () => {
    // Box 50×50 at x=65 on platform spanning 0..60 — COM (x=65) is OUTSIDE
    // the support strip. Real physics: gravity torque is unbalanced → rotate.
    const scene = makeScene({ boxX: 65, boxY: 165, platX: 30, platY: 200, platW: 60 });
    runTicks(scene, 60);  // 1 second
    expect(Math.abs(scene.box.transform.rot)).toBeGreaterThan(5);
    expect(isFinite(scene.box.transform.rot)).toBe(true);
  });

  it("overhanging box produces angular velocity on contact", () => {
    const scene = makeScene({ boxX: 65, boxY: 165, platX: 30, platY: 200, platW: 60 });
    runTicks(scene, 10);
    expect(Math.abs(scene.velocities[0].vrot || 0)).toBeGreaterThan(0);
  });

  it("cube on a narrow pole with COM outside the pole → falls off (stack scenario)", () => {
    // The user's bug report: cube on top of a tall pole, offset so most of
    // the cube hangs beyond the pole's right edge. It must topple, fall and
    // move away — not freeze upright forever.
    const ground = {
      id: "ground", name: "ground",
      components: [
        { type: "rigidbody", gravity: 0, bodyType: "static", sensorType: "solid", friction: 0.4 },
        { type: "collision", collisionType: "box", width: 300, height: 20, offsetX: 0, offsetY: 0 },
      ],
      transform: { x: 150, y: 300, rot: 0, sX: 1, sY: 1 },
      children: [],
    };
    const pole = {
      id: "pole", name: "pole",
      components: [
        { type: "rigidbody", gravity: 1, bodyType: "dynamic", sensorType: "solid", mass: 2, friction: 0.5 },
        { type: "collision", collisionType: "box", width: 30, height: 100, offsetX: 0, offsetY: 0 },
      ],
      transform: { x: 130, y: 240, rot: 0, sX: 1, sY: 1 },
      children: [],
    };
    const cube = {
      id: "cube", name: "cube",
      components: [
        { type: "rigidbody", gravity: 1, bodyType: "dynamic", sensorType: "solid", mass: 1, friction: 0.4 },
        { type: "collision", collisionType: "box", width: 40, height: 40, offsetX: 0, offsetY: 0 },
      ],
      transform: { x: 150, y: 180, rot: 0, sX: 1, sY: 1 },  // COM 20px right of pole centre
      children: [],
    };
    const objects = [ground, pole, cube];
    const velocities = [
      { id: "ground", vx: 0, vy: 0, vrot: 0 },
      { id: "pole", vx: 0, vy: 0, vrot: 0 },
      { id: "cube", vx: 0, vy: 0, vrot: 0 },
    ];
    // Assert the PEAK rotation across the run — after toppling, falling and
    // landing the cube settles flat (rot → 0), so peak rotation is the
    // evidence of toppling.
    let peakRot = 0;
    const worldGravity = 1500;
    for (let i = 0; i < 120; i++) {
      applyVelRecursive(objects, velocities, 1 / 60, worldGravity, 3000, true);
      resolveCollisions(flattenForCollision(objects), velocities, 1 / 60, worldGravity, 3000);
      peakRot = Math.max(peakRot, Math.abs(cube.transform.rot || 0));
    }
    const cubeVel = velocities.find(v => v.id === "cube");
    // The cube must have rotated significantly (toppled)
    expect(peakRot).toBeGreaterThan(15);
    // and drifted away from its start x (fell off the pole)
    expect(Math.abs(cube.transform.x - 150)).toBeGreaterThan(10);
    expect(isFinite(cube.transform.rot)).toBe(true);
    expect(isFinite(cubeVel.vrot || 0)).toBe(true);
  });

  it("tilt direction is correct: COM right of support → tips clockwise (+rot)", () => {
    const scene = makeScene({ boxX: 65, boxY: 165, platX: 30, platY: 200, platW: 60 });
    runTicks(scene, 45);
    // COM is to the RIGHT of the contact strip → clockwise on screen = +rot
    expect(scene.box.transform.rot).toBeGreaterThan(0);
  });
});

describe("CONTACT PHYSICS — Physics Correctness", () => {

  it("gravity alone produces ZERO angular velocity (no contact)", () => {
    const scene = makeScene({ boxX: 0, boxY: 0, platX: 9999, platY: 9999 });
    runTicks(scene, 60);
    expect(Math.abs(scene.velocities[0].vrot || 0)).toBeLessThan(0.01);
  });

  it("walking player (freezeRotation) — running on a floor produces no spin", () => {
    // Player = freezeRotation box (the platformer recipe) centred on a wide
    // floor, vx re-asserted every tick like the script engine does.
    const scene = makeScene({ boxX: 50, boxY: 165, platX: 50, platY: 200, platW: 400, freezeRotation: true });
    for (let i = 0; i < 30; i++) {
      scene.velocities[0].vx = 300;  // scripts re-assert vx each tick
      runTicks(scene, 1);
    }
    expect(scene.velocities[0].vrot || 0).toBe(0);
    expect(Math.abs(scene.box.transform.rot)).toBeLessThan(1);
  });

  it("no NaN or Infinity in physics state (long stack simulation)", () => {
    const scene = makeScene({ boxX: 65, boxY: 165, platX: 30, platY: 200, platW: 60 });
    runTicks(scene, 300);  // 5 seconds of toppling chaos
    expect(isFinite(scene.box.transform.x)).toBe(true);
    expect(isFinite(scene.box.transform.y)).toBe(true);
    expect(isFinite(scene.box.transform.rot)).toBe(true);
    expect(isFinite(scene.velocities[0].vx)).toBe(true);
    expect(isFinite(scene.velocities[0].vy)).toBe(true);
    expect(isFinite(scene.velocities[0].vrot || 0)).toBe(true);
  });
});
