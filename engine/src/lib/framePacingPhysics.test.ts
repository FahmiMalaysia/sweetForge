import { describe, expect, it, beforeAll } from "vitest";
import { execBuiltinCall } from "./scriptEngine";
import { flattenForCollision, resolveCollisions } from "./physicsTick";
import { initBox2DForTests } from "./box2dNodeLoader";

beforeAll(async () => { await initBox2DForTests(); });

function dynamicBox(id: string, x: number) {
  return {
    id,
    name: id,
    transform: { x, y: 0, rot: 0, sX: 1, sY: 1 },
    components: [
      { type: "rigidbody", bodyType: "dynamic", sensorType: "solid", gravity: 0, mass: 1, restitution: 0 },
      { type: "collision", collisionType: "box", width: 50, height: 50, offsetX: 0, offsetY: 0 },
    ],
    children: [],
  };
}

function forceCtx(delta: number) {
  const object = dynamicBox("player", 0);
  return {
    globals: { delta },
    globalRAM: {},
    locals: {},
    scriptLocals: {},
    scopeMap: {},
    functions: {},
    assets: [],
    scenes: [],
    objId: object.id,
    objects: [object],
    velocities: [{ id: object.id, vx: 0, vy: 0, vrot: 0 }],
    camera: { x: 0, y: 0, targetId: null, smooth: 0 },
    cameraShake: { intensity: 0, until: 0 },
    log: () => undefined,
  } as any;
}

describe("frame pacing + physics regressions", () => {
  it("apply_force integrates with actual delta instead of hard-coded 1/60", () => {
    const at60 = forceCtx(1 / 60);
    const at120 = forceCtx(1 / 120);
    execBuiltinCall("apply_force", [], { fx: 120, fy: 0 }, at60);
    execBuiltinCall("apply_force", [], { fx: 120, fy: 0 }, at120);
    expect(at60.velocities[0].vx).toBeCloseTo(2, 10);
    expect(at120.velocities[0].vx).toBeCloseTo(1, 10);
  });

  it("solves a dynamic pair once rather than A→B and B→A", () => {
    const a = dynamicBox("a", 0);
    const b = dynamicBox("b", 40); // 10 px overlap
    const velocities = [
      { id: "a", vx: 100, vy: 0, vrot: 0 },
      { id: "b", vx: -100, vy: 0, vrot: 0 },
    ];
    const contacts = resolveCollisions(flattenForCollision([a, b]), velocities, 1 / 60);
    expect(contacts).toHaveLength(1);
    expect(contacts[0].key).toBe("a|b");
  });
});
