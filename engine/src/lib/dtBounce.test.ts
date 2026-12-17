/**
 * DIAGNOSTIC 4 — reproduce the BROWSER bounce with VARIABLE dt.
 * Dev-mode frames mix dt≈1/60 with jank spikes up to the 1/15 kernel clamp.
 * The fixed-dt tests were rock stable, so the remaining browser bounce must
 * come from the dt distribution. Simulate: 80% 1/60, 20% 1/15 (deterministic
 * pattern), drop Box2 from 55 units onto Box1-on-floor, track extents.
 */
import { describe, it, beforeAll } from "vitest";
import { resolveCollisions, flattenForCollision, applyDynamicForces } from "@/lib/physicsTick";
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
        freezeRotation: false,
        friction: opts.friction ?? 0.3,
        restitution: opts.restitution ?? 0,
      },
      { type: "collision", collisionType: "box", width: w, height: h, offsetX: 0, offsetY: 0 },
    ],
    transform: { x, y, rot: 0, sX: 1, sY: 1 },
    children: [],
  };
}

describe("variable dt bounce reproduction", () => {
  it("drop onto stack with mixed dt", () => {
    const floor = body("floor", 0, 200, 400, 40, { static: true });
    const box1 = body("box1", 0, 155, 50, 50);
    const box2 = body("box2", 0, 50, 50, 50);
    const objects = [floor, box1, box2];
    const velocities = [
      { id: "floor", vx: 0, vy: 0, vrot: 0 },
      { id: "box1", vx: 0, vy: 0, vrot: 0 },
      { id: "box2", vx: 0, vy: 0, vrot: 0 },
    ];
    const velMap = new Map(velocities.map((v) => [v.id, v]));
    let frame = 0;
    for (let i = 0; i < 600; i++) {
      // deterministic mixed dt: every 5th frame is a jank spike (1/15)
      const dt = (i % 5 === 4) ? 1 / 15 : 1 / 60;
      const walk = (obj: any) => {
        const vel = velMap.get(obj.id);
        if (vel) {
          const integrate = applyDynamicForces(obj, vel, dt, 1500, 3000) &&
            (vel.vx !== 0 || vel.vy !== 0 || (vel.vrot || 0) !== 0);
          if (integrate) {
            obj.transform.x += vel.vx * dt;
            obj.transform.y += vel.vy * dt;
            obj.transform.rot = (obj.transform.rot || 0) + (vel.vrot || 0) * dt;
          }
        }
        for (const c of obj.children || []) walk(c);
      };
      for (const o of objects) walk(o);
      resolveCollisions(flattenForCollision(objects), velocities, dt);
      frame++;
      if (i % 30 === 0 || i > 560) {
        const y1 = box1.transform.y.toFixed(2), y2 = box2.transform.y.toFixed(2);
        const b1 = (box1.transform.y + 25).toFixed(2);
        console.log(`f${i} (dt=${(dt * 1000).toFixed(1)}ms): box1.y=${y1} bottom=${b1} box2.y=${y2} sl1=${!!velocities[1]._asleep} sl2=${!!velocities[2]._asleep}`);
      }
    }
  });
});
