/**
 * SCENE INSTANCE PHYSICS — regression tests for "objek rigidbody dalam Scene
 * Sub bila di-embed ke Scene Main".
 *
 * BUG (fixed here): the run renderer places instance children at
 *   world = anchorPos + childLocal   (flattenWithWorldTransform),
 * but the Box2D world used to create bodies from the RAW child transform
 * (local coords). Physics therefore happened at a different place than what
 * the player saw — embedded objects fell through Main's floor, rested in
 * empty space, or never touched Main's world objects.
 *
 * FIX: flattenForCollision() stamps each object with its parent-chain world
 * offset (_pwx/_pwy/_pwrot) and physicsWorld simulates + writes back in
 * WORLD space. These tests lock that contract in.
 *
 * Tick flow mirrors the real runtimes (RuntimeCore.applyPhysicsStep /
 * export entry.ts): integrate non-owned objects, then Box2D step.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { resolveSceneInstances } from "@/lib/sceneInstances";
import { resolveCollisions, flattenForCollision, applyVelRecursive } from "@/lib/physicsTick";
import { resetPhysicsWorld } from "@/lib/physicsWorld";
import { initBox2DForTests } from "@/lib/box2dNodeLoader";

beforeAll(async () => { await initBox2DForTests(); });

function bodyObj(id: string, x: number, y: number, w: number, h: number, opts: any = {}) {
  return {
    id, name: id,
    components: [
      {
        type: "rigidbody",
        gravity: 1,
        bodyType: opts.static ? "static" : "dynamic",
        sensorType: "solid",
        mass: opts.mass ?? 1,
        freezeRotation: opts.freezeRotation ?? false,
        friction: opts.friction ?? 0.3,
        restitution: opts.restitution ?? 0,
      },
      { type: "collision", collisionType: "box", width: w, height: h, offsetX: 0, offsetY: 0 },
    ],
    transform: { x, y, rot: opts.rot ?? 0, sX: w, sY: h, anchor: "free" },
    children: [],
  };
}

function sceneAnchor(id: string, sceneId: string, x: number, y: number, rot = 0) {
  return {
    id, name: id,
    type: "scene",
    sceneInstance: { sceneId },
    transform: { x, y, rot, sX: 120, sY: 120, anchor: "free" },
    components: [],
  };
}

function collectIds(objs: any[], acc: string[] = []): string[] {
  for (const o of objs || []) { acc.push(o.id); collectIds(o.children || [], acc); }
  return acc;
}

/** One engine tick — mirrors RuntimeCore.applyPhysicsStep. */
function step(objects: any[], velocities: any[], dt = 1 / 60, worldGravity = 1500) {
  applyVelRecursive(objects, velocities, dt, worldGravity, 3000, true);
  return resolveCollisions(flattenForCollision(objects), velocities, dt, worldGravity, 3000);
}

function makeVelocities(objs: any[]) {
  return collectIds(objs).map((id) => ({ id, vx: 0, vy: 0, vrot: 0 }));
}

const SETTLE_TICKS = 90;

describe("SCENE INSTANCE PHYSICS (Box2D world space)", () => {
  it("embedded dynamic box falls onto MAIN's own floor — physics in world coords", () => {
    resetPhysicsWorld();
    // Sub scene: ONLY a dynamic box (no floor of its own — it must land on
    // whatever is below it in the HOST world).
    const subScene = {
      id: "sub", name: "Sub", variables: [],
      objects: [bodyObj("sub_box", 100, 100, 50, 50)],
    };
    // Main scene: a floor in WORLD coords + the Sub instance at (250,150).
    const mainScene = {
      id: "main", name: "Main", variables: [],
      objects: [
        bodyObj("main_floor", 250, 520, 600, 20, { static: true }),
        sceneAnchor("anchor1", "sub", 250, 150),
      ],
    };
    const resolved = resolveSceneInstances([subScene, mainScene] as any, "main").objects;
    const objects = JSON.parse(JSON.stringify(resolved));
    const velocities = makeVelocities(objects);

    for (let i = 0; i < SETTLE_TICKS; i++) step(objects, velocities);

    // RENDER world position = anchor offset + local transform (renderer rule).
    const anchorX = 250, anchorY = 150;
    const anchorNode: any = objects[1]; // anchor root
    const boxObj = (anchorNode.children || []).find((c: any) => c.id.endsWith("sub_box"));
    const worldX = Number(boxObj.transform.x) + anchorX;
    const worldY = Number(boxObj.transform.y) + anchorY;

    // Floor top edge: 520 - 10 = 510. Box half-height 25 → resting centre 485.
    expect(Math.abs(worldY - 485)).toBeLessThan(4);
    // X must not drift (no horizontal forces).
    expect(Math.abs(worldX - 350)).toBeLessThan(4);
    // Grounded against the MAIN floor (world interaction works).
    expect((boxObj as any)._grounded).toBe(true);
  });

  it("embedded box rests on the SUB-scene's own floor — both shifted by the anchor", () => {
    resetPhysicsWorld();
    const subScene = {
      id: "sub", name: "Sub", variables: [],
      objects: [
        bodyObj("sub_box", 100, 200, 50, 50),
        bodyObj("sub_floor", 100, 400, 300, 20, { static: true }),
      ],
    };
    const mainScene = {
      id: "main", name: "Main", variables: [],
      objects: [sceneAnchor("anchor1", "sub", 300, 100)],
    };
    const resolved = resolveSceneInstances([subScene, mainScene] as any, "main").objects;
    const objects = JSON.parse(JSON.stringify(resolved));
    const velocities = makeVelocities(objects);

    for (let i = 0; i < SETTLE_TICKS; i++) step(objects, velocities);

    const anchorX = 300, anchorY = 100;
    const anchorNode: any = objects[0];
    const box = (anchorNode.children || []).find((c: any) => c.id.endsWith("sub_box"));
    const floor = (anchorNode.children || []).find((c: any) => c.id.endsWith("sub_floor"));
    // Sub floor top: 400-10=390 local → world 390+100=490. Box centre rests at 490-25=465 world.
    const boxWorldY = Number(box.transform.y) + anchorY;
    expect(Math.abs(boxWorldY - 465)).toBeLessThan(4);
    // Floor must NOT have moved (static).
    expect(Number(floor.transform.y)).toBeCloseTo(400, 0);
    // Relative geometry preserved: box centre 35px above floor centre (design 400-365).
    const boxWorld = Number(box.transform.y) + anchorY;
    const floorWorld = Number(floor.transform.y) + anchorY;
    expect(Math.abs((floorWorld - boxWorld) - 35)).toBeLessThan(4);
  });

  it("TWO instances of the same scene get independent bodies (no id collision)", () => {
    resetPhysicsWorld();
    const subScene = {
      id: "sub", name: "Sub", variables: [],
      objects: [bodyObj("sub_box", 100, 100, 50, 50)],
    };
    const mainScene = {
      id: "main", name: "Main", variables: [],
      objects: [
        bodyObj("main_floor", 250, 520, 800, 20, { static: true }),
        sceneAnchor("anchorA", "sub", 100, 150),
        sceneAnchor("anchorB", "sub", 400, 150),
      ],
    };
    const resolved = resolveSceneInstances([subScene, mainScene] as any, "main").objects;
    const objects = JSON.parse(JSON.stringify(resolved));
    const velocities = makeVelocities(objects);

    for (let i = 0; i < SETTLE_TICKS; i++) step(objects, velocities);

    const anchorA: any = objects[1];
    const anchorB: any = objects[2];
    const boxA = (anchorA.children || []).find((c: any) => c.id.endsWith("sub_box"));
    const boxB = (anchorB.children || []).find((c: any) => c.id.endsWith("sub_box"));
    // Both rest on the main floor (world y 485), each under its own anchor X.
    const wA = Number(boxA.transform.y) + 150;
    const wB = Number(boxB.transform.y) + 150;
    expect(Math.abs(wA - 485)).toBeLessThan(4);
    expect(Math.abs(wB - 485)).toBeLessThan(4);
    const wxA = Number(boxA.transform.x) + 100;
    const wxB = Number(boxB.transform.x) + 400;
    expect(Math.abs(wxA - 200)).toBeLessThan(4);
    expect(Math.abs(wxB - 500)).toBeLessThan(4);
  });

  it("root objects (no parent) behave EXACTLY as before — no offset regression", () => {
    resetPhysicsWorld();
    const floor = bodyObj("floor", 100, 300, 400, 20, { static: true });
    const box = bodyObj("box", 100, 265, 50, 50);
    const objects = [floor, box];
    const velocities = makeVelocities(objects);
    for (let i = 0; i < 60; i++) step(objects, velocities);
    // Box rests with centre ~265 (floor top 290, half 25).
    expect(Math.abs(Number(box.transform.y) - 265)).toBeLessThan(4);
  });
});
