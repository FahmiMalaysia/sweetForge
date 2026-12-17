// @ts-nocheck
/**
 * physicsTick — engine tick helpers (camera, typewriter, velocity integration).
 *
 * REBUILT PHYSICS (USER: "ganti balik ah ke cpp"): the hand-written AABB
 * solver that lived here (impulses, Baumgarte correction, custom sleep
 * system) has been REPLACED by Box2D C++ compiled to WebAssembly
 * (box2d-wasm) — the industry-reference 2D rigid-body solver. All
 * rigid-body math (gravity, contact impulses, restitution, friction,
 * stacking, sleeping) now runs inside physicsWorld.ts →
 * stepPhysicsWorld(), driven by resolveCollisions() below.
 *
 * This module keeps:
 *  - resolveCollisions()      — the single physics entry point; delegates to
 *                               the Box2D world and returns the per-frame
 *                               contact list (engine A→B screen convention).
 *  - applyVelRecursive()      — velocity → transform integration for objects
 *                               NOT owned by the physics world (scripts,
 *                               moving non-rigidbody objects). Dynamic
 *                               rigidbodies are skipped (Box2D owns them).
 *  - updateCamera / processTypewriters — untouched engine systems.
 *  - computeInertia / applyTorqueToVelocity — script API helpers
 *                               (apply_torque) — unchanged units/behaviour.
 *                               Velocities land in the Box2D world via the
 *                               physicsWorld sync each frame.
 */

import type { RunState } from "./useScriptRunner";
import { aabbBounds } from "./collisionMath";
import { composeChildWorld } from "./childUtils";
import { stepPhysicsWorld, isPlanckOwned, stampParentRef } from "./physicsWorld";

export type { PhysicsContact } from "./physicsWorld";

export interface Velocity { id: string; vx: number; vy: number; vrot?: number }

// === ANGULAR PHYSICS CONSTANTS ===
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
// Safety clamp for angular velocity (deg/s). 1440°/s = 4 full revolutions per
// second — far above anything gameplay needs, but prevents solver explosions
// (NaN/Infinity spikes) from wedged contacts spinning objects to light speed.
const MAX_SPIN_DEG = 1440;

// Legacy sleep-tuning constants — kept as exports for backward compatibility
// with older imports/tests. Tuning now lives inside Box2D's sleeping system.
export const SLEEP_LINEAR_TOL = 8;   // px/s
export const SLEEP_ANGULAR_TOL = 8;  // deg/s
export const SLEEP_DELAY = 0.4;      // seconds
export const WAKE_IMPACT_VEL = 90;   // px/s

function findObjectByIdRecursive(objs: any[], id: string): any {
  for (const o of objs || []) {
    if (o.id === id) return o;
    const found = findObjectByIdRecursive(o.children || [], id);
    if (found) return found;
  }
  return null;
}

// collisionBounds re-exported from collisionMath (kept for backward compat with
// any external callers). Uses rotated AABB for box/polygon, square AABB for circle.
function collisionBounds(obj: any, coll: any) {
  return aabbBounds(obj, coll);
}

/**
 * Compute moment of inertia for a 2D box rigidbody.
 * Formula: I = mass × (w² + h²) / 12
 * Used by apply_torque (script API) — rotational resistance from shape.
 *
 * If user doesn't set mass or collision, fallback to I=1 (neutral).
 */
export function computeInertia(rb: any, coll: any): number {
  const mass = Math.max(0.01, Number(rb?.mass ?? 1));
  const w = Math.max(5, Number(coll?.width ?? 50));
  const h = Math.max(5, Number(coll?.height ?? w));
  return mass * (w * w + h * h) / 12;
}

/**
 * Apply torque to angular velocity: Δvrot = τ / I × dt
 * I = moment of inertia (computed from mass + shape).
 * Returned vrot is synced into the Planck body by the physics world.
 */
export function applyTorqueToVelocity(
  vel: Velocity,
  torque: number,
  inertia: number,
  dt: number,
): void {
  if (inertia <= 0) inertia = 1;  // safety
  vel.vrot = (vel.vrot || 0) + (torque / inertia) * dt;
}

/**
 * Legacy per-body force step. The custom sleep/gravity/damping system is gone
 * — Planck (Box2D) handles all of it inside the world step. Kept as an export
 * because external callers/tests still reference it: returns FALSE for
 * dynamic rigidbodies (the Planck world owns them — callers must not
 * integrate them), TRUE for everything else (integrate velocity normally).
 */
export function applyDynamicForces(
  obj: any,
  vel: Velocity,
  dt: number,
  worldGravity: number,
  terminalVy: number,
): boolean {
  const rb = obj?.components?.find((c: any) => c.type === "rigidbody");
  if (!rb || rb.bodyType !== "dynamic") return true;
  return false;
}

/**
 * Tilt of a box away from its nearest axis-aligned rest orientation (0° or
 * 90°). A box lying flat on its face or standing on its side is "aligned"
 * (tilt 0); a box balanced on a corner is tilt 45.
 */
export function tiltFromRot(rotDeg: number): number {
  const a = ((rotDeg % 90) + 90) % 90;
  return Math.min(a, 90 - a);
}

/**
 * Apply velocity ke SEMUA objects (recursive — support nested child).
 *
 * REBUILT: objects owned by the Planck physics world (dynamic rigidbodies,
 * kinematic colliders, scripted static movers) are SKIPPED here — the world
 * integrates them and writes transforms back inside resolveCollisions().
 * Integrating them here as well would double their speed.
 */
export function applyVelRecursive(
  objs: any[],
  velocities: Velocity[],
  dt: number,
  worldGravity = 1500,
  terminalVy = 3000,
  includeRoots = false,
) {
  // PERF: build velocity lookup Map once per call (O(n)) so every lookup is O(1).
  const velMap = new Map<string, Velocity>();
  for (let i = 0; i < velocities.length; i++) velMap.set(velocities[i].id, velocities[i]);

  const integrate = (object: any) => {
    const vel = velMap.get(object.id);
    if (vel && !isPlanckOwned(object, vel)) {
      if (vel.vx !== 0 || vel.vy !== 0 || (vel.vrot || 0) !== 0) {
        object.transform = {
          ...object.transform,
          x: Number(object.transform?.x || 0) + vel.vx * dt,
          y: Number(object.transform?.y || 0) + vel.vy * dt,
          rot: Number(object.transform?.rot || 0) + (vel.vrot || 0) * dt,
        };
      }
    }
    for (const child of object.children || []) integrate(child);
  };

  if (includeRoots) {
    for (const object of objs || []) integrate(object);
  } else {
    // Editor preview already integrates roots while producing immutable root
    // references; this compatibility path handles descendants only.
    for (const root of objs || []) {
      for (const child of root.children || []) integrate(child);
    }
  }
}

/**
 * Flatten tree untuk collision check. Include nested child.
 *
 * SCENE COMPOSITION (WORLD-SPACE PHYSICS): setiap objek di-stamp dengan
 * offset world parent-chain nya — _pwx/_pwy/_pwrot (parent world x/y/rot,
 * TANPA transform objek itu sendiri). Renderer (flattenWithWorldTransform)
 * letak anak di world = parentPos + R(parentRot)·local (v2.0.2 ORBIT);
 * Box2D adapter (physicsWorld.ts) guna stamp ni supaya body dicipta/
 * di-simulate/di-write-back dalam ruang WORLD yang sama — kalau tak,
 * rigidbody dalam Scene Sub yang di-embed ke Scene Main berfizik di
 * koordinat lokal sementara renderer lukis di anchor+offset (objek nampak
 * jatuh tembus lantai / bertindih antara instance). Root objects: offset
 * 0 → tingkah laku lama tak berubah.
 *
 * NOTE (v2.0.2): posisi anak di-PUTAR keliling pivot parent mengikut rotasi
 * parent (orbit) — konsisten dengan flattenWithWorldTransform. worldRot
 * kekal aditif (parentRot + rot).
 */
export function flattenForCollision(objs: any[]): any[] {
  const result: any[] = [];
  // (v2.0.5) parentObj dihantar turun: setiap objek mendapat RUJUKAN HIDUP
  // ke parentnya (WeakMap dalam physicsWorld — bukan property pada objek,
  // jadi serialisasi projek JSON kekal selamat). Write-back fizik guna ini
  // untuk kira frame parent PASCA-STEP dengan eksak.
  function traverse(arr: any[], px: number, py: number, prot: number, parentObj: any) {
    for (const o of arr) {
      (o as any)._pwx = px;
      (o as any)._pwy = py;
      (o as any)._pwrot = prot;
      stampParentRef(o, parentObj);
      result.push(o);
      if (o.children && o.children.length > 0) {
        // v2.0.2 ORBIT: world pos objek ini = parent + R(parentRot)·local —
        // sama formula dengan renderer. Anak seterusnya mewarisi frame ini.
        const w = composeChildWorld(
          px,
          py,
          prot,
          Number(o.transform?.x || 0),
          Number(o.transform?.y || 0),
        );
        traverse(
          o.children,
          w.x,
          w.y,
          prot + Number(o.transform?.rot || 0),
          o,
        );
      }
    }
  }
  traverse(objs, 0, 0, 0, null);
  return result;
}

/**
 * Physics step — NOW POWERED BY PLANCK.JS (Box2D).
 *
 * The old 3-pass hand-written solver (detect → impulse solve → Baumgarte
 * correction) fought jitter, stack-pumping and penetration oscillation for
 * its whole life. Box2D solves all of that properly: sequential impulses
 * with warm starting, TOI, built-in sleeping, stable stacking.
 *
 * Signature unchanged: (allObjs, velocities, dt, worldGravity, terminalVy)
 * → PhysicsContact[] (per-frame contact list, A→B screen-coord normals,
 * _grounded flags set on dynamic objects — script engine semantics kept).
 */
export function resolveCollisions(
  allObjs: any[],
  velocities: Velocity[],
  dt: number = 1 / 60,
  worldGravity: number = 1500,
  terminalVy: number = 3000,
): PhysicsContact[] {
  return stepPhysicsWorld(allObjs, velocities, dt, worldGravity, terminalVy);
}

/**
 * Update camera — follow target + apply deadzone/smooth + shake + clamp to limits.
 *
 * Camera limits (set via camera_follow kwargs):
 *   limit_x_min, limit_x_max  — clamp camera.x to [min, max]
 *   limit_y_min, limit_y_max  — clamp camera.y to [min, max]
 *   zoom                      — scale factor (1.0 = normal, 2.0 = zoom in)
 *
 * These are stored on the camera object by the script engine's camera_follow
 * case. We read them here every frame and clamp the position after the follow
 * step. This means scripts can update limits at runtime (e.g. unlock a new
 * area when player enters a zone) and the camera will respect the new bounds
 * immediately on the next frame.
 */
export function updateCamera(runState: any, nextObjects: any[], dt: number, time: number) {
  const cam = runState.camera;
  if (cam.targetId) {
    const targetObj = findObjectByIdRecursive(nextObjects, cam.targetId);
    if (targetObj) {
      // WORLD-space target: instance children (Scene Sub embedded in Main)
      // live at parentOffset + local — the same rule the renderer uses.
      // _pwx/_pwy are stamped every frame by flattenForCollision().
      // INTERPOLATION: prefer the physics-owned target's _renderT (blended
      // display transform) so the camera tracks what the player actually
      // SEES — following the raw post-step transform made the camera jump
      // in 60 Hz bursts while the sprite moved smoothly on 120 Hz screens,
      // which reads as a 1-2 px relative wobble between player and world.
      const rt = (targetObj as any)._renderT || targetObj.transform;
      // v2.0.2 ORBIT: world = parent + R(parentRot)·local — sama dengan renderer.
      const tw = composeChildWorld(
        Number((targetObj as any)._pwx || 0),
        Number((targetObj as any)._pwy || 0),
        Number((targetObj as any)._pwrot || 0),
        Number(rt.x || 0),
        Number(rt.y || 0),
      );
      const targetX = tw.x - (cam.offsetX || 0);
      const targetY = tw.y - (cam.offsetY || 0);
      const dz = cam.deadzone || 0;
      const dx = targetX - cam.x;
      const dy = targetY - cam.y;
      const distSq = dx * dx + dy * dy;
      if (dz > 0 && distSq < dz * dz) {
        // Player dalam deadzone — camera tak move
      } else if (cam.smooth > 0) {
        const factor = 1.0 - Math.pow(0.5, dt * Math.max(1, 11 - cam.smooth) * 2);
        cam.x += dx * factor;
        cam.y += dy * factor;
      } else {
        cam.x = targetX;
        cam.y = targetY;
      }
    }
  }
  // === CLAMP TO LIMITS (boundary) ===
  // Apply after the follow step so smooth interpolation can't overshoot.
  if (cam.limitXMin !== undefined && cam.limitXMin !== null) {
    if (cam.x < cam.limitXMin) cam.x = cam.limitXMin;
  }
  if (cam.limitXMax !== undefined && cam.limitXMax !== null) {
    if (cam.x > cam.limitXMax) cam.x = cam.limitXMax;
  }
  if (cam.limitYMin !== undefined && cam.limitYMin !== null) {
    if (cam.y < cam.limitYMin) cam.y = cam.limitYMin;
  }
  if (cam.limitYMax !== undefined && cam.limitYMax !== null) {
    if (cam.y > cam.limitYMax) cam.y = cam.limitYMax;
  }
  // Camera shake
  const shake = runState.cameraShake;
  if (shake && shake.until > time) {
    const intensity = shake.intensity;
    cam._shakeOffsetX = (Math.random() - 0.5) * 2 * intensity;
    cam._shakeOffsetY = (Math.random() - 0.5) * 2 * intensity;
  } else if (shake) {
    cam._shakeOffsetX = 0;
    cam._shakeOffsetY = 0;
  }
}

/**
 * Process typewriter animations — reveal char-by-char + cursor blink.
 */
export function processTypewriters(runState: any, time: number, nextObjects: any[]) {
  const typewriters = runState.typewriters;
  if (!typewriters) return;
  const entries = Array.isArray(typewriters)
    ? typewriters.map((tw: any) => [tw.targetObjId || tw.targetObjName || "", tw])
    : Object.entries(typewriters);
  for (const [objId, tw] of entries as any[]) {
    if (tw.done) {
      if (tw.cursor && tw.blinkInterval > 0) {
        tw._blinkAcc = (tw._blinkAcc || 0) + 1;
        if (tw._blinkAcc >= tw.blinkInterval) {
          tw._blinkAcc = 0;
          tw.cursorVisible = !tw.cursorVisible;
        }
      }
      continue;
    }
    if (time < tw.startTime) continue;
    if (tw.charIndex < tw.fullText.length) {
      tw._charAcc = (tw._charAcc || 0) + 1;
      if (tw._charAcc >= tw.speed) {
        tw._charAcc = 0;
        tw.charIndex++;
        if (tw.charIndex >= tw.fullText.length) {
          tw.charIndex = tw.fullText.length;
          tw.done = true;
        }
      }
    }
    // Apply to target object's text component
    {
      const targetObj = findObjectByIdRecursive(nextObjects, objId) || nextObjects.find((o) => o.name === tw.targetObjName);
      if (targetObj) {
        const textComp = targetObj.components?.find((c: any) => c.type === "text");
        if (textComp) {
          let displayText = tw.fullText.slice(0, tw.charIndex);
          if (tw.cursor) {
            if (!tw.done || tw.blink === 0 || tw.cursorVisible) {
              displayText += tw.cursor;
            }
          }
          textComp.text = displayText;
        }
      }
    }
  }
}
