/**
 * JITTER PROBE — ukur getaran menegak (bob) + wobble rotasi bagi kotak yang
 * SLIDE atas ground dengan kelajuan malar (simulasi pergerakan joystick /
 * set_velocity dari script).
 *
 * Laporan user: "kalau aku gerak objek, nampak turun naik 1-2 pixel".
 * Hipotesis: geseran sentuh sudut bawah → torque → pitch kecil (1-2°) →
 * center kotak terangkat (w/2)·sin(θ) ≈ 0.9px @ θ=1° untuk kotak 100px.
 *
 * Run: npx vitest run src/lib/jitterProbe.test.ts
 */
import { describe, it, expect, beforeAll } from "vitest";
import { resolveCollisions, flattenForCollision, applyVelRecursive } from "@/lib/physicsTick";
import { resetPhysicsWorld } from "@/lib/physicsWorld";
import { initBox2DForTests } from "@/lib/box2dNodeLoader";

beforeAll(async () => { await initBox2DForTests(); });

function makeScene(opts: { boxW?: number; boxH?: number; vx?: number; freezeRotation?: boolean; friction?: number }) {
  const boxW = opts.boxW ?? 100;
  const boxH = opts.boxH ?? 100;
  const ground = {
    id: "ground", name: "ground",
    components: [
      { type: "rigidbody", gravity: 0, bodyType: "static", sensorType: "solid", friction: 0.3 },
      { type: "collision", collisionType: "box", width: 2000, height: 60, offsetX: 0, offsetY: 0 },
    ],
    transform: { x: 0, y: 300, rot: 0, sX: 1, sY: 1 },
    children: [],
  };
  const box = {
    id: "box", name: "box",
    components: [
      { type: "rigidbody", gravity: 1, bodyType: "dynamic", sensorType: "solid", mass: 1,
        freezeRotation: opts.freezeRotation ?? false, friction: opts.friction ?? 0.3,
        restitution: 0 },
      { type: "collision", collisionType: "box", width: boxW, height: boxH, offsetX: 0, offsetY: 0 },
    ],
    transform: { x: -300, y: 150, rot: 0, sX: 1, sY: 1 },
    children: [],
  };
  const velocities = [
    { id: "box", vx: opts.vx ?? 150, vy: 0, vrot: 0 },
    { id: "ground", vx: 0, vy: 0, vrot: 0 },
  ];
  return { objects: [ground, box], velocities, box };
}

function runTicks(scene: any, n: number, vx: number, dt: number = 1 / 60) {
  const worldGravity = 1500;
  const ys: number[] = [];
  const rots: number[] = [];
  const xs: number[] = [];
  for (let i = 0; i < n; i++) {
    // "script" menetapkan vx setiap frame (pergerakan pemain), vy dibiarkan
    // pada nilai solver — macam joystick platformer sebenar.
    const v = scene.velocities.find((vv: any) => vv.id === "box");
    v.vx = vx;
    applyVelRecursive(scene.objects, scene.velocities, dt, worldGravity, 3000, true);
    resolveCollisions(flattenForCollision(scene.objects), scene.velocities, dt, worldGravity, 3000);
    ys.push(scene.box.transform.y);
    rots.push(scene.box.transform.rot);
    xs.push(scene.box.transform.x);
  }
  return { ys, rots, xs };
}

function stats(ys: number[]) {
  const settled = ys.slice(Math.floor(ys.length * 0.4));
  const min = Math.min(...settled);
  const max = Math.max(...settled);
  const med = [...settled].sort((a, b) => a - b)[Math.floor(settled.length / 2)];
  return { min, max, med, bob: max - min };
}

describe("JITTER PROBE — sliding box vertical bob", () => {
  it("measures y-bob + rot wobble for a sliding box", () => {
    const scene = makeScene({ vx: 150 });
    const { ys, rots, xs } = runTicks(scene, 300, 150);
    const s = stats(ys);
    const rotMin = Math.min(...rots.slice(120)), rotMax = Math.max(...rots.slice(120));
    console.log("SLIDING BOX 150px/s:", JSON.stringify({
      yBobPx: +s.bob.toFixed(3),
      yRange: [+s.min.toFixed(2), +s.max.toFixed(2)],
      rotRangeDeg: [+rotMin.toFixed(3), +rotMax.toFixed(3)],
      xLast: +xs[xs.length - 1].toFixed(1),
    }));
    // Informasional — laporan sahaja
    expect(s.bob).toBeGreaterThanOrEqual(0);
  });

  it("measures y-bob with freezeRotation (baseline comparison)", () => {
    const scene = makeScene({ vx: 150, freezeRotation: true });
    const { ys } = runTicks(scene, 300, 150);
    const s = stats(ys);
    console.log("FREEZE-ROT SLIDE:", JSON.stringify({ yBobPx: +s.bob.toFixed(3), yRange: [+s.min.toFixed(2), +s.max.toFixed(2)] }));
    expect(s.bob).toBeGreaterThanOrEqual(0);
  });

  it("measures y-bob fast slide 400px/s", () => {
    const scene = makeScene({ vx: 400 });
    const { ys, rots } = runTicks(scene, 300, 400);
    const s = stats(ys);
    const rotMin = Math.min(...rots.slice(120)), rotMax = Math.max(...rots.slice(120));
    console.log("SLIDING BOX 400px/s:", JSON.stringify({
      yBobPx: +s.bob.toFixed(3),
      rotRangeDeg: [+rotMin.toFixed(3), +rotMax.toFixed(3)],
    }));
    expect(s.bob).toBeGreaterThanOrEqual(0);
  });
});

describe("JITTER PROBE — render interpolation at 120 Hz", () => {
  it("_renderT advances EVERY rendered frame while transform steps every 2nd", () => {
    resetPhysicsWorld();
    const scene = makeScene({ vx: 150, freezeRotation: true });
    const worldGravity = 1500;
    const dt = 1 / 120; // 120 Hz rAF
    const transDeltas: number[] = [];
    const renderDeltas: number[] = [];
    let lastTransY = scene.box.transform.x; // box slides HORIZONTALLY — measure x
    let lastRenderY: number | null = null;
    let zeroDeltaFrames = 0;
    let renderZeroFrames = 0;
    for (let i = 0; i < 240; i++) {
      const v = scene.velocities.find((vv: any) => vv.id === "box");
      v.vx = 150;
      applyVelRecursive(scene.objects, scene.velocities, dt, worldGravity, 3000, true);
      resolveCollisions(flattenForCollision(scene.objects), scene.velocities, dt, worldGravity, 3000);
      transDeltas.push(scene.box.transform.x - lastTransY);
      lastTransY = scene.box.transform.x;
      const rtv = (scene.box as any)._renderT;
      expect(rtv).toBeDefined();
      if (lastRenderY !== null && i > 60) {
        const rd = rtv.x - lastRenderY;
        renderDeltas.push(rd);
        if (Math.abs(rd) < 1e-9) renderZeroFrames++;
      }
      lastRenderY = rtv.x;
    }
    const transZero = transDeltas.slice(60).filter((d) => Math.abs(d) < 1e-9).length;
    console.log("INTERP @120Hz:", JSON.stringify({
      transformStallFrames: transZero,   // frames where authoritative transform did NOT move
      renderStallFrames: renderZeroFrames, // frames where the RENDER transform did not move
    }));
    // Expected BEFORE fix: transform stalls ~half the frames (60Hz steps on
    // a 120Hz loop). AFTER fix: the render stamp advances (nearly) every
    // frame — stall frames only from FP rounding.
    expect(transZero).toBeGreaterThan(30); // physics still fixed-step 60 Hz
    expect(renderZeroFrames).toBeLessThanOrEqual(2); // render advances every frame
  });

  it("teleport via transform does NOT glide — _renderT snaps to new position", () => {
    resetPhysicsWorld();
    const scene = makeScene({ vx: 0, freezeRotation: true });
    const worldGravity = 1500;
    const dt = 1 / 60;
    for (let i = 0; i < 60; i++) {
      applyVelRecursive(scene.objects, scene.velocities, dt, worldGravity, 3000, true);
      resolveCollisions(flattenForCollision(scene.objects), scene.velocities, dt, worldGravity, 3000);
    }
    // Script teleport
    scene.box.transform.x = 200;
    applyVelRecursive(scene.objects, scene.velocities, dt, worldGravity, 3000, true);
    resolveCollisions(flattenForCollision(scene.objects), scene.velocities, dt, worldGravity, 3000);
    const rtv = (scene.box as any)._renderT;
    expect(Math.abs(rtv.x - 200)).toBeLessThan(1); // snapped, not gliding from -300
  });
});
