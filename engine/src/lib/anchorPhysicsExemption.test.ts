/**
 * ANCHOR ↔ PHYSICS EXEMPTION (v2.0.6) — laporan pengguna:
 * "tiba-tiba visual lari, kereta melayang, kedudukan tayar dengan visual
 * wheel tak konsisten". PUNCA: syncAnchorsToRuntime() berjalan SETIAP TICK
 * (runtime-core/loop.ts) SEBELUM fizik dan menulis semula transform OBJEK
 * FIZIK yang ada anchor ≠ "free" ke posisi terkunci skrin → fizik tulis
 * balik → SetTransform gate teleport badan → wheel joint lawan → kereta
 * "melayang", tayar terpisah dari visual. Fix: objek dengan Rigidbody/Wheel
 * DIKECUALIKAN daripada bake; HUD anak ber-anchor masih dibake.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { syncAnchorsToRuntime, fullLogicalRegion, isAnchored } from "@/lib/anchorUtils";
import { resetPhysicsWorld, syncWheelComponents, setWheelJointMotor } from "@/lib/physicsWorld";
import { initBox2DForTests } from "@/lib/box2dNodeLoader";
import { applyVelRecursive, resolveCollisions, flattenForCollision, type Velocity } from "@/lib/physicsTick";
import { composeChildWorld } from "@/lib/childUtils";

beforeAll(async () => { await initBox2DForTests(); });

function boxObj(id: string, x: number, y: number, w: number, h: number, opts: any = {}) {
  return {
    id, name: id,
    components: (opts.noPhysics ? [] : [
      { type: "rigidbody", gravity: opts.gravity ?? 1, bodyType: opts.static ? "static" : "dynamic", sensorType: "solid", mass: opts.mass ?? 1, freezeRotation: opts.freezeRotation ?? false, friction: opts.friction ?? 0.7, restitution: 0 },
      { type: "collision", collisionType: opts.circle ? "circle" : "box", width: opts.circle ? w * 2 : w, height: opts.circle ? h * 2 : h, offsetX: 0, offsetY: 0 },
    ]) as any[],
    transform: { x, y, rot: 0, sX: opts.circle ? w * 2 : w, sY: opts.circle ? h * 2 : h, anchor: opts.anchor ?? "free", ui: !!opts.ui },
    children: opts.children ?? ([] as any[]),
  };
}

function step(objects: any[], velocities: any[], dt = 1 / 60, worldGravity = 1500) {
  applyVelRecursive(objects, velocities, dt, worldGravity, 3000, true);
  return resolveCollisions(flattenForCollision(objects), velocities, dt, worldGravity, 3000);
}

describe("anchor bake tidak menulis objek fizik (v2.0.6)", () => {
  it("kereta ber-anchor TIDAK di-bake; HUD (tiada rigidbody) MASIH di-bake", () => {
    const car = boxObj("car", 900, 380, 480, 140, { mass: 3, anchor: "center" });
    const hud = boxObj("hud", 0, 0, 100, 30, { noPhysics: true, anchor: "top-left", ui: true });
    const objects = [car, hud];
    const map = new Map<string, any>();
    const region = fullLogicalRegion({ w: 1280, h: 720 });
    syncAnchorsToRuntime(objects, region, { w: 1280, h: 720 }, map);
    // Kereta fizik: transform TIDAK disentuh (kekal 900,380 walaupun anchor center).
    expect(car.transform.x).toBe(900);
    expect(car.transform.y).toBe(380);
    // HUD (tiada fizik): DIBAKE — delta anchor diterapkan + entry map dicipta.
    expect(map.has("hud")).toBe(true);
    expect(map.has("car")).toBe(false); // fizik tidak dilacak oleh bake
    expect(isAnchored("center", false)).toBe(true); // dulu memang di-bake — kini dikecualikan hanya untuk fizik
  });

  it("sim tick penuh: kereta ber-anchor jatuh & rehat di tanah secara normal, tayar terkurung", () => {
    resetPhysicsWorld();
    // Tanah PANJANG — kereta meluncur ~1500px dalam 300 frame, jangan biarkan
    // ia keluar hujung platform (itu bukan bug, cuma jatuh dari dunia).
    const ground = boxObj("ground", 600, 460, 3200, 40, { static: true, friction: 0.8 });
    const car = boxObj("car", 400, 200, 80, 24, { mass: 3, friction: 0.5, anchor: "center" });
    const disc = boxObj("disc", -28, 14, 12, 12, { mass: 0.5, circle: true, friction: 0.9 });
    disc.components.push({ type: "wheel", id: "cw", targetId: "", stiffness: 4, damping: 0.6, collide: false, moveX: false, moveY: true, travelMin: -10, travelMax: 10 });
    car.children.push(disc);
    const objects = [ground, car];
    const velocities: Velocity[] = [
      { id: "ground", vx: 0, vy: 0, vrot: 0 },
      { id: "car", vx: 0, vy: 0, vrot: 0 },
      { id: "disc", vx: 0, vy: 0, vrot: 0 },
    ];
    expect(syncWheelComponents(objects)).toBe(1);
    setWheelJointMotor("disc", 220, 60);
    const map = new Map<string, any>();
    const region = fullLogicalRegion({ w: 1280, h: 720 });
    const restRadius = Math.hypot(-28, 14);
    let maxRadius = 0;
    let minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < 300; i++) {
      // SUSUNAN KERNEL SEBENAR: anchor bake dulu, baru fizik.
      syncAnchorsToRuntime(objects, region, { w: 1280, h: 720 }, map);
      step(objects, velocities);
      const w = composeChildWorld(car.transform.x, car.transform.y, car.transform.rot || 0, disc.transform.x, disc.transform.y);
      maxRadius = Math.max(maxRadius, Math.hypot(w.x - car.transform.x, w.y - car.transform.y));
      minY = Math.min(minY, car.transform.y); maxY = Math.max(maxY, car.transform.y);
    }
    // Kereta: jatuh (pernah > 260) dan rehat DI TANAH (~425), BUKAN terpaku
    // di posisi anchor awal (200) — bake tidak menulisnya lagi.
    expect(maxY).toBeGreaterThan(260);
    expect(car.transform.y).toBeGreaterThan(380);
    expect(car.transform.y).toBeLessThan(470);
    // Tayar terkurung walaupun dengan bake setiap tick (tiada pergaduhan).
    expect(maxRadius).toBeLessThanOrEqual(restRadius + 10 + 15);
  });
});
