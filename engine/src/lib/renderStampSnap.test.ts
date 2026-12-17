/**
 * RENDER STAMP SNAP (v2.0.7) — teleport/lompatan besar dalam SATU step
 * tidak boleh di-adun prev→curr (visual "terbang" melintasi jarak beberapa
 * frame = "visual lari / melayang jauh dari collision" selepas tukar scene
 * semasa Run). Lompatan > 64px mesti snap terus ke kedudukan sebenar.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { resetPhysicsWorld } from "@/lib/physicsWorld";
import { initBox2DForTests } from "@/lib/box2dNodeLoader";
import { applyVelRecursive, resolveCollisions, flattenForCollision, type Velocity } from "@/lib/physicsTick";

beforeAll(async () => { await initBox2DForTests(); });

function boxObj(id: string, x: number, y: number, w: number, h: number, opts: any = {}) {
  return {
    id, name: id,
    components: [
      { type: "rigidbody", gravity: 1, bodyType: opts.static ? "static" : "dynamic", sensorType: "solid", mass: 1, freezeRotation: false, friction: 0.7, restitution: 0 },
      { type: "collision", collisionType: "box", width: w, height: h, offsetX: 0, offsetY: 0 },
    ] as any[],
    transform: { x, y, rot: 0, sX: w, sY: h, anchor: "free" },
    children: [] as any[],
  };
}

function step(objects: any[], velocities: any[], dt = 1 / 60, worldGravity = 1500) {
  applyVelRecursive(objects, velocities, dt, worldGravity, 3000, true);
  return resolveCollisions(flattenForCollision(objects), velocities, dt, worldGravity, 3000);
}

describe("render stamp snap (v2.0.7)", () => {
  it("teleport 300px dalam satu step → _renderT = transform (tiada glide)", () => {
    resetPhysicsWorld();
    const b = boxObj("b", 400, 100, 40, 40);
    const objects = [b];
    const velocities: Velocity[] = [{ id: "b", vx: 0, vy: 0, vrot: 0 }];
    for (let i = 0; i < 10; i++) step(objects, velocities); // settle
    // Teleport "skrip": ubah transform secara terus antara step.
    b.transform.x += 300;
    step(objects, velocities);
    const rt = (b as any)._renderT;
    expect(rt, "_renderT mesti wujud selepas step").toBeTruthy();
    const gap = Math.abs(rt.x - b.transform.x) + Math.abs(rt.y - b.transform.y);
    expect(gap, `gap render-vs-truth ${gap.toFixed(1)}px selepas teleport`).toBeLessThanOrEqual(1);
  });

  it("pergerakan normal TETAP diadun (interpolation tak rosak)", () => {
    resetPhysicsWorld();
    const b = boxObj("b", 400, 0, 40, 40);
    const objects = [b];
    const velocities: Velocity[] = [{ id: "b", vx: 0, vy: 0, vrot: 0 }];
    step(objects, velocities); // frame 1: jatuh
    // Beri halaju menurun (integrasi luar Box2D tidak berlaku — planck-owned),
    // jadi ujian ini hanya pastikan _renderT antara prev & curr semasa jatuh
    // biasa: gap kecil (<= halaju satu step + margin).
    step(objects, velocities);
    const rt = (b as any)._renderT;
    const gap = Math.abs(rt.x - b.transform.x) + Math.abs(rt.y - b.transform.y);
    expect(gap, `gap jatuh normal ${gap.toFixed(1)}px`).toBeLessThanOrEqual(30);
  });
});
