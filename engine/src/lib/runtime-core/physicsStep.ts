/**
 * Shared per-frame physics step.
 *
 * SINGLE SOURCE for both shells — extracted from the editor's
 * `GameEngineApp.tsx` applyPhysics body (the reference implementation)
 * and `entry.ts::applyPhysics`, which had drifted:
 *   - Editor integrated ROOT objects immutably (new object refs on change)
 *     then delegated descendants to `applyVelRecursive(includeRoots=false)`;
 *     export integrated everything in place via `includeRoots=true`. The
 *     net math is identical (roots + descendants integrated exactly once,
 *     Planck/Box2D-owned bodies skipped in both). Canonical here = the
 *     editor's immutable-root flow, because the editor's React render
 *     depends on changed root references.
 *   - Export kept its contact-key map on the shell (`this.contactKeys`);
 *     editor kept it on the run state (`physicsContactMap`). Canonical =
 *     `state.physicsContactMap` so both survive scene changes with the
 *     state and tests can inspect it.
 *   - Camera fallback (when shared `updateCamera` throws) existed only in
 *     the export. Canonical here = keep the fallback for BOTH (harmless
 *     safety net, identical formula to physicsTick's smooth follow).
 *
 * Order (per kernel `runTick`): integrate → resolve contacts → collision
 * events → camera. Animations/typewriters/created-objects are separate
 * kernel steps, NOT part of this function.
 */
import {
  applyVelRecursive,
  flattenForCollision,
  resolveCollisions,
  updateCamera,
} from "../physicsTick";
import { isPlanckOwned } from "../physicsWorld";
import { composeChildWorld } from "../childUtils";
import { byId } from "./helpers";
import { fireCollisionEventsForContacts, type CollisionFireFn } from "./collisionEvents";
import type { RuntimeState } from "./types";

export interface PhysicsStepResult {
  contacts: any[];
  nextObjects: any[];
}

export function applyPhysicsStep(
  state: RuntimeState,
  dt: number,
  timeMs: number,
  fireEvent: CollisionFireFn
): PhysicsStepResult {
  const gravity = Number(state.globals.world_gravity ?? 1500);
  const terminal = Number(state.globals.terminal_velocity ?? 3000);
  const velocities = state.velocities;

  // --- Root integration (immutable refs for changed roots) -----------------
  // PERF: velocity lookup Map once per call.
  const velMap = new Map<string, any>();
  for (let i = 0; i < velocities.length; i++) velMap.set(velocities[i].id, velocities[i]);
  const nextObjects = (state.objects || []).map((obj: any) => {
    const vel = velMap.get(obj.id);
    if (vel && isPlanckOwned(obj, vel)) {
      // NEW ENGINE (Box2D C++ WASM): dynamic rigidbodies, kinematic colliders
      // and scripted static movers are simulated inside resolveCollisions() →
      // stepPhysicsWorld() (gravity, contacts, sleeping, transform write-back).
      // Integrating them here too would DOUBLE their speed — skip entirely.
      return obj;
    }
    if (vel && (vel.vx !== 0 || vel.vy !== 0 || (vel.vrot || 0) !== 0)) {
      const newX = obj.transform.x + vel.vx * dt;
      const newY = obj.transform.y + vel.vy * dt;
      const newRot = (obj.transform.rot || 0) + (vel.vrot || 0) * dt;
      if (newX !== obj.transform.x || newY !== obj.transform.y || newRot !== (obj.transform.rot || 0)) {
        return { ...obj, transform: { ...obj.transform, x: newX, y: newY, rot: newRot } };
      }
      return obj; // position unchanged → same reference
    }
    return obj;
  });
  state.objects = nextObjects;

  // --- Descendant integration (children/children-of-children) --------------
  applyVelRecursive(nextObjects, velocities, dt, gravity, terminal);

  // --- Contact resolution (Box2D C++ WASM world step) ----------------------
  const allObjsForCollision = flattenForCollision(nextObjects);
  const contacts = resolveCollisions(allObjsForCollision, velocities, dt, gravity, terminal) || [];

  // --- Collision events (enter/stay/exit, per-object, globals) ------------
  const objByIdLocal = new Map<string, any>();
  for (let i = 0; i < allObjsForCollision.length; i++) {
    objByIdLocal.set(allObjsForCollision[i].id, allObjsForCollision[i]);
  }
  fireCollisionEventsForContacts(state, contacts, (id: string) => objByIdLocal.get(id), fireEvent);

  // --- Camera (follow + deadzone + smooth + shake) -------------------------
  try {
    updateCamera(state as any, nextObjects, dt, timeMs);
  } catch (camErr) {
    // Fallback to inline camera follow if updateCamera fails — identical
    // formula to physicsTick's smooth follow so visual behavior matches.
    console.error("[physicsStep] updateCamera error:", camErr);
    const target = state.camera.targetId ? byId(nextObjects, state.camera.targetId) : null;
    if (target) {
      // WORLD-space target (same rule as updateCamera): instance children
      // live at parentOffset + local — _pwx/_pwy stamped by flattenForCollision.
      // v2.0.2 ORBIT: world = parent + R(parentRot)·local — sama dengan renderer.
      const cw = composeChildWorld(
        Number(target._pwx || 0),
        Number(target._pwy || 0),
        Number(target._pwrot || 0),
        Number(target.transform.x || 0),
        Number(target.transform.y || 0),
      );
      const desiredX = cw.x - Number(state.camera.offsetX || 0);
      const desiredY = cw.y - Number(state.camera.offsetY || 0);
      const smooth = Number(state.camera.smooth || 0);
      if (smooth > 0) {
        const factor = 1.0 - Math.pow(0.5, dt * Math.max(1, 11 - smooth) * 2);
        state.camera.x += (desiredX - state.camera.x) * factor;
        state.camera.y += (desiredY - state.camera.y) * factor;
      } else {
        state.camera.x = desiredX;
        state.camera.y = desiredY;
      }
    }
    const shake = state.cameraShake;
    if (shake && shake.until > timeMs) {
      state.camera._shakeOffsetX = (Math.random() - 0.5) * 2 * shake.intensity;
      state.camera._shakeOffsetY = (Math.random() - 0.5) * 2 * shake.intensity;
    } else if (shake) {
      state.camera._shakeOffsetX = 0;
      state.camera._shakeOffsetY = 0;
    }
  }

  return { contacts, nextObjects };
}
