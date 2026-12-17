/**
 * END-TO-END TEST: Rigidbody Physics — Mass, Torque, Bounce.
 *
 * Verify actual RESULT (variable values, velocity changes) for each feature.
 * NOTE: Contact physics is LINEAR-ONLY — contacts never apply torque.
 * Rotation is script-driven (apply_torque / apply_force with offset).
 */
import { describe, it, expect, beforeAll } from "vitest";
import { parseScript, runEvent, execBuiltinCall } from "@/lib/scriptEngine";
import {
  applyVelRecursive,
  resolveCollisions,
  flattenForCollision,
  computeInertia,
  applyTorqueToVelocity,
  type Velocity,
} from "@/lib/physicsTick";
import { initBox2DForTests } from "@/lib/box2dNodeLoader";

beforeAll(async () => { await initBox2DForTests(); });

function makeMockCtx(objects: any[], velocities: any[]) {
  return {
    globals: { _allObjectNames: objects.map(o => o.name) },
    locals: {},
    scriptLocals: {},
    scopeMap: {},
    functions: {},
    objId: objects[0]?.id || "",
    objects,
    velocities,
    camera: { x: 0, y: 0, targetId: null, smooth: 0 },
    cameraShake: { intensity: 0, until: 0 },
    log: () => {},
  };
}

describe("RIGIDBODY — set_rigidbody API", () => {
  it("set mass + freezeRotation + restitution fields", () => {
    const obj = {
      id: "p1", name: "player",
      components: [{ type: "rigidbody", gravity: 1, bodyType: "dynamic", sensorType: "solid" }],
      transform: { x: 0, y: 0, rot: 0, sX: 1, sY: 1 },
      children: [],
    };
    const ctx = makeMockCtx([obj], []);

    execBuiltinCall("set_rigidbody", ["player"], {
      mass: 2.5,
      freezeRotation: true,
      restitution: 0.5,
    }, ctx);

    const rb = obj.components[0];
    expect(rb.mass).toBe(2.5);
    expect(rb.freezeRotation).toBe(true);
    expect(rb.restitution).toBe(0.5);
  });

  it("auto-create rigidbody if missing", () => {
    const obj = {
      id: "o1", name: "enemy",
      components: [],
      transform: { x: 0, y: 0, rot: 0, sX: 1, sY: 1 },
      children: [],
    };
    const ctx = makeMockCtx([obj], []);

    execBuiltinCall("set_rigidbody", ["enemy"], { mass: 3 }, ctx);

    const rb = obj.components.find((c: any) => c.type === "rigidbody");
    expect(rb).toBeDefined();
    expect(rb.mass).toBe(3);
    expect(rb.bodyType).toBe("dynamic");
  });
});

describe("RIGIDBODY — computeInertia (moment of inertia)", () => {
  it("default mass=1, 50x50 box → I = 1 × (2500+2500)/12 ≈ 416.67", () => {
    const rb = { mass: 1 };
    const coll = { width: 50, height: 50 };
    const I = computeInertia(rb, coll);
    // I = 1 * (2500 + 2500) / 12 = 5000/12 ≈ 416.67
    expect(I).toBeCloseTo(416.67, 1);
  });

  it("heavier mass → higher inertia (harder to spin)", () => {
    const rbLight = { mass: 1 };
    const rbHeavy = { mass: 5 };
    const coll = { width: 50, height: 50 };
    const ILight = computeInertia(rbLight, coll);
    const IHeavy = computeInertia(rbHeavy, coll);
    expect(IHeavy).toBeGreaterThan(ILight * 4);  // ~5x
  });
});

describe("RIGIDBODY — apply_torque API", () => {
  it("positive torque → vrot increases (clockwise spin)", () => {
    const obj = {
      id: "p1", name: "player",
      components: [
        { type: "rigidbody", gravity: 1, bodyType: "dynamic", sensorType: "solid", mass: 1 },
        { type: "collision", collisionType: "box", width: 50, height: 50, offsetX: 0, offsetY: 0 },
      ],
      transform: { x: 0, y: 0, rot: 0, sX: 1, sY: 1 },
      children: [],
    };
    const velocities = [{ id: "p1", vx: 0, vy: 0, vrot: 0 }];
    const ctx = makeMockCtx([obj], velocities);

    execBuiltinCall("apply_torque", ["player", 100], {}, ctx);

    expect(velocities[0].vrot).toBeGreaterThan(0);
  });

  it("negative torque → vrot decreases (counter-clockwise)", () => {
    const obj = {
      id: "p1", name: "player",
      components: [
        { type: "rigidbody", gravity: 1, bodyType: "dynamic", sensorType: "solid", mass: 1 },
        { type: "collision", collisionType: "box", width: 50, height: 50, offsetX: 0, offsetY: 0 },
      ],
      transform: { x: 0, y: 0, rot: 0, sX: 1, sY: 1 },
      children: [],
    };
    const velocities = [{ id: "p1", vx: 0, vy: 0, vrot: 0 }];
    const ctx = makeMockCtx([obj], velocities);

    execBuiltinCall("apply_torque", ["player", -100], {}, ctx);

    expect(velocities[0].vrot).toBeLessThan(0);
  });

  it("freezeRotation=true → torque ignored (vrot stays 0)", () => {
    const obj = {
      id: "p1", name: "player",
      components: [
        { type: "rigidbody", gravity: 1, bodyType: "dynamic", sensorType: "solid", mass: 1, freezeRotation: true },
        { type: "collision", collisionType: "box", width: 50, height: 50, offsetX: 0, offsetY: 0 },
      ],
      transform: { x: 0, y: 0, rot: 0, sX: 1, sY: 1 },
      children: [],
    };
    const velocities = [{ id: "p1", vx: 0, vy: 0, vrot: 0 }];
    const ctx = makeMockCtx([obj], velocities);

    execBuiltinCall("apply_torque", ["player", 1000], {}, ctx);

    expect(velocities[0].vrot).toBe(0);  // frozen!
  });

  it("heavier mass → less angular acceleration for same torque", () => {
    // Δvrot = torque / inertia × dt
    // Heavier mass → higher inertia → lower Δvrot
    const obj1 = {
      id: "p1", name: "light",
      components: [
        { type: "rigidbody", gravity: 1, bodyType: "dynamic", sensorType: "solid", mass: 1 },
        { type: "collision", collisionType: "box", width: 50, height: 50, offsetX: 0, offsetY: 0 },
      ],
      transform: { x: 0, y: 0, rot: 0, sX: 1, sY: 1 },
      children: [],
    };
    const obj2 = {
      id: "p2", name: "heavy",
      components: [
        { type: "rigidbody", gravity: 1, bodyType: "dynamic", sensorType: "solid", mass: 5 },
        { type: "collision", collisionType: "box", width: 50, height: 50, offsetX: 0, offsetY: 0 },
      ],
      transform: { x: 0, y: 0, rot: 0, sX: 1, sY: 1 },
      children: [],
    };
    const v1 = [{ id: "p1", vx: 0, vy: 0, vrot: 0 }];
    const v2 = [{ id: "p2", vx: 0, vy: 0, vrot: 0 }];
    const ctx1 = makeMockCtx([obj1], v1);
    const ctx2 = makeMockCtx([obj2], v2);

    execBuiltinCall("apply_torque", ["light", 100], {}, ctx1);
    execBuiltinCall("apply_torque", ["heavy", 100], {}, ctx2);

    // Heavy should have LESS vrot change (5x mass → 5x inertia → 1/5 vrot)
    expect(v2[0].vrot).toBeLessThan(v1[0].vrot);
    expect(v1[0].vrot / v2[0].vrot).toBeCloseTo(5, 1);
  });
});

describe("RIGIDBODY — apply_force API", () => {
  it("force at center (offset=0) → pure linear, no torque", () => {
    const obj = {
      id: "p1", name: "player",
      components: [
        { type: "rigidbody", gravity: 1, bodyType: "dynamic", sensorType: "solid", mass: 1 },
        { type: "collision", collisionType: "box", width: 50, height: 50, offsetX: 0, offsetY: 0 },
      ],
      transform: { x: 0, y: 0, rot: 0, sX: 1, sY: 1 },
      children: [],
    };
    const velocities = [{ id: "p1", vx: 0, vy: 0, vrot: 0 }];
    const ctx = makeMockCtx([obj], velocities);

    execBuiltinCall("apply_force", ["player"], {
      fx: 100, fy: 0, offset_x: 0, offset_y: 0,
    }, ctx);

    expect(velocities[0].vx).toBeGreaterThan(0);  // linear force applied
    expect(velocities[0].vrot).toBe(0);  // no torque (offset = 0)
  });

  it("force off-center → generates torque (object spins)", () => {
    const obj = {
      id: "p1", name: "player",
      components: [
        { type: "rigidbody", gravity: 1, bodyType: "dynamic", sensorType: "solid", mass: 1 },
        { type: "collision", collisionType: "box", width: 50, height: 50, offsetX: 0, offsetY: 0 },
      ],
      transform: { x: 0, y: 0, rot: 0, sX: 1, sY: 1 },
      children: [],
    };
    const velocities = [{ id: "p1", vx: 0, vy: 0, vrot: 0 }];
    const ctx = makeMockCtx([obj], velocities);

    // Force UP at right side (offset_x=25) → object spins clockwise
    // τ = offset_x × F_y - offset_y × F_x = 25 × (-500) - 0 × 0 = -12500
    // Negative torque = counter-clockwise in standard math, but engine may flip.
    execBuiltinCall("apply_force", ["player"], {
      fx: 0, fy: -500, offset_x: 25, offset_y: 0,
    }, ctx);

    expect(velocities[0].vy).toBeLessThan(0);  // linear force up
    expect(velocities[0].vrot).not.toBe(0);  // torque generated
  });

  it("heavier mass → less linear acceleration for same force (F=ma)", () => {
    const light = {
      id: "p1", name: "light",
      components: [
        { type: "rigidbody", gravity: 1, bodyType: "dynamic", sensorType: "solid", mass: 1 },
        { type: "collision", collisionType: "box", width: 50, height: 50, offsetX: 0, offsetY: 0 },
      ],
      transform: { x: 0, y: 0, rot: 0, sX: 1, sY: 1 },
      children: [],
    };
    const heavy = {
      id: "p2", name: "heavy",
      components: [
        { type: "rigidbody", gravity: 1, bodyType: "dynamic", sensorType: "solid", mass: 10 },
        { type: "collision", collisionType: "box", width: 50, height: 50, offsetX: 0, offsetY: 0 },
      ],
      transform: { x: 0, y: 0, rot: 0, sX: 1, sY: 1 },
      children: [],
    };
    const v1 = [{ id: "p1", vx: 0, vy: 0, vrot: 0 }];
    const v2 = [{ id: "p2", vx: 0, vy: 0, vrot: 0 }];
    const ctx1 = makeMockCtx([light], v1);
    const ctx2 = makeMockCtx([heavy], v2);

    execBuiltinCall("apply_force", ["light"], { fx: 100, fy: 0 }, ctx1);
    execBuiltinCall("apply_force", ["heavy"], { fx: 100, fy: 0 }, ctx2);

    // Light should accelerate 10x more than heavy
    expect(v1[0].vx).toBeGreaterThan(v2[0].vx);
    expect(v1[0].vx / v2[0].vx).toBeCloseTo(10, 1);
  });
});

describe("RIGIDBODY — No contact torque (linear-only contacts)", () => {
  it("moving object on ground → contacts never change vrot (no spin while walking)", () => {
    // Player walking right on a platform. Friction acts at the feet, but
    // contacts must NOT generate torque — the player must stay upright.
    const platform = {
      id: "plat", name: "platform",
      components: [
        { type: "rigidbody", gravity: 0, bodyType: "static", sensorType: "solid", friction: 0.3 },
        { type: "collision", collisionType: "box", width: 300, height: 20, offsetX: 0, offsetY: 0 },
      ],
      transform: { x: 0, y: 200, rot: 0, sX: 1, sY: 1 },
      children: [],
    };
    const player = {
      id: "p1", name: "player",
      components: [
        { type: "rigidbody", gravity: 1, bodyType: "dynamic", sensorType: "solid", mass: 1, friction: 0.3 },
        { type: "collision", collisionType: "box", width: 50, height: 100, offsetX: 0, offsetY: 0 },
      ],
      transform: { x: 0, y: 140, rot: 0, sX: 1, sY: 1 },  // overlapping platform top
      children: [],
    };
    const velocities = [
      { id: "p1", vx: 200, vy: 100, vrot: 0 },  // walking right + falling
      { id: "plat", vx: 0, vy: 0, vrot: 0 },
    ];
    const flat = flattenForCollision([platform, player]);
    for (let i = 0; i < 10; i++) resolveCollisions(flat, velocities);

    // The core regression: contacts must never spin the player.
    expect(velocities[0].vrot).toBe(0);
    // And the object should still be grounded (linear contact works).
    expect(player._grounded).toBe(true);
  });
});

describe("RIGIDBODY — Freeze Rotation", () => {
  it("freezeRotation=true → vrot forced to 0 each frame", () => {
    const parent = {
      id: "parent", name: "parent",
      components: [],
      transform: { x: 0, y: 0, rot: 0, sX: 1, sY: 1 },
      children: [{
        id: "child1", name: "child",
        components: [{ type: "rigidbody", gravity: 0, bodyType: "dynamic", sensorType: "solid", freezeRotation: true }],
        transform: { x: 0, y: 0, rot: 0, sX: 1, sY: 1 },
        children: [],
      }],
    };
    const velocities = [{ id: "child1", vx: 0, vy: 0, vrot: 50 }];

    // Full physics tick: planck owns dynamic bodies (fixedRotation → never
    // gains spin; write-back forces vrot to 0).
    applyVelRecursive([parent], velocities, 0.016, 0, 3000, true);
    resolveCollisions(flattenForCollision([parent]), velocities, 0.016, 0, 3000);

    expect(velocities[0].vrot).toBe(0);  // frozen!
  });
});

describe("RIGIDBODY — Restitution (Bounce)", () => {
  it("restitution=0 → no bounce (velocity cancelled)", () => {
    // Player falling onto platform. restitution=0 → stops on contact.
    const platform = {
      id: "plat", name: "platform",
      components: [
        { type: "rigidbody", gravity: 0, bodyType: "static", sensorType: "solid", restitution: 0 },
        { type: "collision", collisionType: "box", width: 100, height: 20, offsetX: 0, offsetY: 0 },
      ],
      transform: { x: 50, y: 200, rot: 0, sX: 1, sY: 1 },
      children: [],
    };
    const player = {
      id: "p1", name: "player",
      components: [
        { type: "rigidbody", gravity: 0, bodyType: "dynamic", sensorType: "solid", restitution: 0, mass: 1 },
        { type: "collision", collisionType: "box", width: 50, height: 50, offsetX: 0, offsetY: 0 },
      ],
      transform: { x: 50, y: 175, rot: 0, sX: 1, sY: 1 },  // overlapping platform
      children: [],
    };
    const velocities = [
      { id: "p1", vx: 0, vy: 100, vrot: 0 },  // falling down
      { id: "plat", vx: 0, vy: 0, vrot: 0 },
    ];
    const flat = flattenForCollision([platform, player]);
    resolveCollisions(flat, velocities);

    // restitution=0 → vy should be ~0 (absorbed)
    expect(Math.abs(velocities[0].vy)).toBeLessThan(10);
  });

  it("restitution=1 → perfect bounce (velocity reversed)", () => {
    const platform = {
      id: "plat", name: "platform",
      components: [
        { type: "rigidbody", gravity: 0, bodyType: "static", sensorType: "solid", restitution: 1 },
        { type: "collision", collisionType: "box", width: 100, height: 20, offsetX: 0, offsetY: 0 },
      ],
      transform: { x: 50, y: 200, rot: 0, sX: 1, sY: 1 },
      children: [],
    };
    const player = {
      id: "p1", name: "player",
      components: [
        { type: "rigidbody", gravity: 0, bodyType: "dynamic", sensorType: "solid", restitution: 1, mass: 1 },
        { type: "collision", collisionType: "box", width: 50, height: 50, offsetX: 0, offsetY: 0 },
      ],
      transform: { x: 50, y: 175, rot: 0, sX: 1, sY: 1 },
      children: [],
    };
    const velocities = [
      { id: "p1", vx: 0, vy: 300, vrot: 0 },  // falling down fast (3 m/s — above Box2D's 1 m/s restitution threshold)
      { id: "plat", vx: 0, vy: 0, vrot: 0 },
    ];
    const flat = flattenForCollision([platform, player]);
    resolveCollisions(flat, velocities, 1 / 60, 0, 3000);

    // restitution=1 → vy should be ~-300 (bounced up)
    expect(velocities[0].vy).toBeLessThan(0);  // bounced up
    expect(velocities[0].vy).toBeLessThan(-150);  // significant bounce
  });
});

describe("RIGIDBODY — Mass ratio in collision", () => {
  it("heavy B pushes light A more than light B pushes heavy A", () => {
    // Two dynamic bodies colliding horizontally. A mass=1, B mass=10.
    // Make them actually overlap (touching ≠ collision).
    const a = {
      id: "a", name: "light",
      components: [
        { type: "rigidbody", gravity: 0, bodyType: "dynamic", sensorType: "solid", mass: 1 },
        { type: "collision", collisionType: "box", width: 50, height: 50, offsetX: 0, offsetY: 0 },
      ],
      // center x=30 → left=5, right=55
      transform: { x: 30, y: 100, rot: 0, sX: 1, sY: 1 },
      children: [],
    };
    const b = {
      id: "b", name: "heavy",
      components: [
        { type: "rigidbody", gravity: 0, bodyType: "dynamic", sensorType: "solid", mass: 10 },
        { type: "collision", collisionType: "box", width: 50, height: 50, offsetX: 0, offsetY: 0 },
      ],
      // center x=70 → left=45, right=95. Overlap with A: 55-45=10.
      transform: { x: 70, y: 100, rot: 0, sX: 1, sY: 1 },
      children: [],
    };
    const velocities = [
      { id: "a", vx: 0, vy: 0, vrot: 0 },
      { id: "b", vx: 0, vy: 0, vrot: 0 },
    ];
    const axBefore = a.transform.x;
    const bxBefore = b.transform.x;

    const flat = flattenForCollision([a, b]);
    resolveCollisions(flat, velocities);

    const aMoved = Math.abs(a.transform.x - axBefore);
    const bMoved = Math.abs(b.transform.x - bxBefore);

    // A (light, mass=1) should move more than B (heavy, mass=10)
    expect(aMoved).toBeGreaterThan(0);
    expect(bMoved).toBeGreaterThan(0);
    expect(aMoved).toBeGreaterThan(bMoved);
    // Ratio should be ~10:1 (mass B : mass A)
    expect(aMoved / bMoved).toBeGreaterThan(5);  // roughly 10x
  });
});
