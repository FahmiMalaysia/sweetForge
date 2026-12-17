/**
 * WALL-SLIDE GRAVITY REGRESSION TEST
 *
 * Bug report (user): player next to a platform/wall. Without pressing
 * left/right the player falls (gravity). But WHILE pressing left/right
 * (script sets vx=±300 every tick) the player "doesn't fall" — as if a
 * hidden script sets vy=0.
 *
 * ENGINE CONTRACT (platformer): side contacts (mostly-vertical wall faces)
 * are FRICTIONLESS — implemented in physicsWorld.ts via planck's preSolve
 * (contact.setFriction(0) when |normal.x| > 0.7). Friction only applies to
 * floor/ceiling contacts so objects don't slide forever.
 *
 * PHYSICS IS NOW PLANCK.JS (Box2D) — resolveCollisions owns gravity,
 * integration and contact response for dynamic bodies. The tick below
 * mirrors the real runtime: script writes velocity → shared physics step.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { resolveCollisions, flattenForCollision, applyVelRecursive } from "@/lib/physicsTick";
import { resetPhysicsWorld } from "@/lib/physicsWorld";
import { initBox2DForTests } from "@/lib/box2dNodeLoader";

beforeAll(async () => { await initBox2DForTests(); });

const DT = 1 / 60;
const WORLD_GRAVITY = 1500;

function makeWallScene() {
  // Tall static wall to the RIGHT of the player.
  // Wall: 100x900, center x=180 → left edge at 130, spans y=50..950.
  const wall = {
    id: "wall", name: "Wall",
    components: [
      { type: "rigidbody", gravity: 0, bodyType: "static", sensorType: "solid", friction: 0.3 },
      { type: "collision", collisionType: "box", width: 100, height: 900, offsetX: 0, offsetY: 0 },
    ],
    transform: { x: 180, y: 500, rot: 0, sX: 1, sY: 1 },
    children: [],
  };
  // Player: 50x50 dynamic box. Start at x=100 → right edge at 125,
  // 5px away from the wall's left edge (130).
  const player = {
    id: "player", name: "Player",
    components: [
      {
        type: "rigidbody", gravity: 1, bodyType: "dynamic", sensorType: "solid",
        mass: 1, freezeRotation: true, friction: 0.3, restitution: 0,
      },
      { type: "collision", collisionType: "box", width: 50, height: 50, offsetX: 0, offsetY: 0 },
    ],
    transform: { x: 100, y: 100, rot: 0, sX: 1, sY: 1 },
    children: [],
  };
  const velocities = [
    { id: "player", vx: 0, vy: 0, vrot: 0 },
    { id: "wall", vx: 0, vy: 0, vrot: 0 },
  ];
  return { objects: [wall, player], velocities, player, wall };
}

/** One engine tick — mirrors runtime order: script sets vx → shared physics step. */
function tick(scene: any, holdVx: number) {
  const vel = scene.velocities.find((v: any) => v.id === "player");
  // === script on tick equivalent: velocity_obj("Player", vx=holdVx) ===
  vel.vx = holdVx;
  // === physics: planck owns gravity + integration + contacts ===
  const flat = flattenForCollision(scene.objects);
  applyVelRecursive(flat, scene.velocities, DT, WORLD_GRAVITY, 3000, true);
  resolveCollisions(flat, scene.velocities, DT, WORLD_GRAVITY, 3000);
}

describe("WALL-SLIDE GRAVITY — player must fall while pressing into a wall", () => {
  it("REPRO: pressing right into wall while falling — player must still fall", () => {
    const scene = makeWallScene();
    const startY = scene.player.transform.y;
    // Hold "right" (vx=300) for 60 ticks — player presses into the wall the
    // whole time while gravity acts.
    for (let i = 0; i < 60; i++) tick(scene, 300);
    const fallen = scene.player.transform.y - startY;
    // Free-fall distance over 60 ticks ≈ 750px; allow generous tolerance for
    // contact nudges but the player must fall a LOT — not stick to the wall.
    expect(fallen).toBeGreaterThan(400);
    // Player must remain LEFT of the wall (no tunneling through).
    expect(scene.player.transform.x).toBeLessThan(130);
  });

  it("CONTROL: not pressing (vx=0) — player falls beside the wall", () => {
    const scene = makeWallScene();
    const startY = scene.player.transform.y;
    for (let i = 0; i < 60; i++) tick(scene, 0);
    const fallen = scene.player.transform.y - startY;
    expect(fallen).toBeGreaterThan(500);
  });

  it("Both cases fall at (roughly) the same rate — wall does not glue the player", () => {
    const pressing = makeWallScene();
    const idle = makeWallScene();
    for (let i = 0; i < 60; i++) {
      tick(pressing, 300);
      tick(idle, 0);
    }
    const dPress = pressing.player.transform.y;
    const dIdle = idle.player.transform.y;
    // Side contacts are frictionless → pressing must not slow the fall by
    // more than ~15%.
    expect(dPress).toBeGreaterThan(dIdle * 0.85);
  });

  it("Same on the LEFT side: pressing left into a wall — player still falls", () => {
    // Mirror scene: wall on the LEFT of the player.
    const wall = {
      id: "wall", name: "Wall",
      components: [
        { type: "rigidbody", gravity: 0, bodyType: "static", sensorType: "solid", friction: 0.3 },
        { type: "collision", collisionType: "box", width: 100, height: 900, offsetX: 0, offsetY: 0 },
      ],
      transform: { x: 20, y: 500, rot: 0, sX: 1, sY: 1 },
      children: [],
    };
    const player = {
      id: "player", name: "Player",
      components: [
        {
          type: "rigidbody", gravity: 1, bodyType: "dynamic", sensorType: "solid",
          mass: 1, freezeRotation: true, friction: 0.3, restitution: 0,
        },
        { type: "collision", collisionType: "box", width: 50, height: 50, offsetX: 0, offsetY: 0 },
      ],
      transform: { x: 100, y: 100, rot: 0, sX: 1, sY: 1 },
      children: [],
    };
    const velocities = [
      { id: "player", vx: 0, vy: 0, vrot: 0 },
      { id: "wall", vx: 0, vy: 0, vrot: 0 },
    ];
    const scene = { objects: [wall, player], velocities, player };
    const startY = player.transform.y;
    for (let i = 0; i < 60; i++) tick(scene, -300);
    expect(player.transform.y - startY).toBeGreaterThan(400);
    // Player stays right of the wall's right edge (70).
    expect(player.transform.x).toBeGreaterThan(70);
  });

  it("Floor friction STILL works: sliding box on floor decelerates (no infinite slide)", () => {
    // Floor contacts (vertical normal) keep friction — objects must not
    // slide forever. Box sliding right on a long platform.
    const platform = {
      id: "plat", name: "Platform",
      components: [
        { type: "rigidbody", gravity: 0, bodyType: "static", sensorType: "solid", friction: 0.3 },
        { type: "collision", collisionType: "box", width: 2000, height: 20, offsetX: 0, offsetY: 0 },
      ],
      transform: { x: 1000, y: 200, rot: 0, sX: 1, sY: 1 },
      children: [],
    };
    const box = {
      id: "box", name: "Box",
      components: [
        {
          type: "rigidbody", gravity: 1, bodyType: "dynamic", sensorType: "solid",
          mass: 1, freezeRotation: true, friction: 0.3, restitution: 0,
        },
        { type: "collision", collisionType: "box", width: 50, height: 50, offsetX: 0, offsetY: 0 },
      ],
      transform: { x: 200, y: 160, rot: 0, sX: 1, sY: 1 },
      children: [],
    };
    const velocities = [
      { id: "box", vx: 500, vy: 0, vrot: 0 },
      { id: "plat", vx: 0, vy: 0, vrot: 0 },
    ];
    const scene = { objects: [platform, box], velocities, box };
    // Let it land first.
    for (let i = 0; i < 10; i++) {
      const flat = flattenForCollision(scene.objects);
      applyVelRecursive(flat, velocities, DT, WORLD_GRAVITY, 3000, true);
      resolveCollisions(flat, velocities, DT, WORLD_GRAVITY, 3000);
    }
    const vxBefore = velocities[0].vx;
    expect(vxBefore).toBeGreaterThan(400); // still fast after landing
    // Slide for 60 ticks with NO script re-asserting vx.
    for (let i = 0; i < 60; i++) {
      const flat = flattenForCollision(scene.objects);
      applyVelRecursive(flat, velocities, DT, WORLD_GRAVITY, 3000, true);
      resolveCollisions(flat, velocities, DT, WORLD_GRAVITY, 3000);
    }
    // Friction must have slowed it significantly (floor friction intact).
    expect(velocities[0].vx).toBeLessThan(100);
    // And it must still be grounded.
    expect((box as any)._grounded).toBe(true);
  });
});
