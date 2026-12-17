/**
 * Shared collision-event firing.
 *
 * SINGLE SOURCE for both shells — extracted from the editor's
 * `GameEngineApp.tsx` applyPhysics collision block and `entry.ts`
 * `applyPhysics`, which had drifted:
 *   - Editor stored `_collisionTags` / `_collisionGroups` as ARRAYS
 *     (the scriptEngine `matchCollisionFilter` contract expects arrays:
 *     `Array.isArray(tags) && tags.includes(tag)`); the export runtime
 *     joined them into a string, breaking `#tag` / `.layer` filters in
 *     exported games. Canonical here = ARRAYS.
 *   - Editor resolved names with object-lookup fallbacks; export didn't.
 *     Canonical here = WITH fallbacks.
 *
 * Contact semantics (kept identical to both previous copies):
 *   - enter fires on BOTH objects when the pair key is new this frame.
 *   - stay fires on BOTH objects every colliding frame.
 *   - exit fires on BOTH objects of pairs present last frame, gone now.
 *   - globals describe the OTHER object (mirrored per firing side);
 *     the contact normal points from other → self.
 */
import type { RuntimeState } from "./types";

export type CollisionFireFn = (
  eventType: string,
  targetObjectId: string | undefined,
  targetName?: string
) => void;

export function fireCollisionEventsForContacts(
  state: RuntimeState,
  contacts: any[],
  findObj: (id: string) => any,
  fireEvent: CollisionFireFn,
): Map<string, any> {
  const prevMap: Map<string, any> =
    (state as any).physicsContactMap || new Map();
  const nextMap = new Map<string, any>();
  for (const contact of contacts) nextMap.set(contact.key, contact);

  // === EXIT HYSTERESIS (CONTACT FLICKER FIX) ===
  // USER REPORT: "on collision_enter print lebih dari 1 hello" — a bar
  // resting on the ground while wedged against another body keeps micro-
  // separating for 1-3 frames (solver angular slop on long levers, corner
  // rocking). Each separation fired exit, the re-touch fired enter again →
  // the user's enter handler ran many times for ONE continuous touch.
  //
  // FIX: a pair that vanishes for ≤ GRACE_FRAMES consecutive frames is
  // treated as ONE touch episode — no exit fires, and its return does NOT
  // re-fire enter. Real separations (bounces, hops, walking away) keep the
  // pair absent for many frames (a 1px hop at 300px/s is already ~9 frames
  // airtime) and still get their exit + fresh enter.
  const GRACE_FRAMES = 4;
  const grace: Map<string, { gone: number; contact: any }> =
    (state as any).physicsContactGrace || new Map();

  const fireCollisionEvent = (eventName: string, contact: any, mirrored: boolean) => {
    const selfId = mirrored ? contact.bId : contact.aId;
    const otherId = mirrored ? contact.aId : contact.bId;
    const selfObj = findObj(selfId);
    const otherObj = findObj(otherId);
    const g: any = state.globals;
    g._collisionName =
      (mirrored ? contact.aName : contact.bName) || otherObj?.name || "";
    g._collisionId = otherId || "";
    g._collisionTags = otherObj?.tags || [];
    g._collisionLayer = otherObj?.layer || "default";
    g._collisionGroups = otherObj?.groups || [];
    g._collisionSelfName =
      (mirrored ? contact.bName : contact.aName) || selfObj?.name || "";
    g._collisionSelfId = selfId || "";
    // Contact normal points from other → self.
    g._collisionNormalX = mirrored ? -(contact.normalX || 0) : contact.normalX || 0;
    g._collisionNormalY = mirrored ? -(contact.normalY || 0) : contact.normalY || 0;
    g._collisionOverlapX = contact.overlapX || 0;
    g._collisionOverlapY = contact.overlapY || 0;
    // Fire on the SELF object only (per-object targeting, not broadcast).
    fireEvent(eventName, selfId, g._collisionName);
  };

  for (const contact of contacts) {
    if (grace.has(contact.key)) {
      // Re-established within the grace window — SAME episode: no new enter.
      grace.delete(contact.key);
    } else if (!prevMap.has(contact.key)) {
      fireCollisionEvent("event_collision_enter", contact, false);
      fireCollisionEvent("event_collision_enter", contact, true);
    }
    fireCollisionEvent("event_collision_stay", contact, false);
    fireCollisionEvent("event_collision_stay", contact, true);
  }

  // Exit candidates: pairs freshly gone (in prevMap) AND pairs already
  // counting down in grace (they left prevMap in an earlier frame).
  const considerExit = (key: string, oldContact: any) => {
    if (nextMap.has(key)) return;
    const gEntry = grace.get(key);
    const gone = (gEntry ? gEntry.gone : 0) + 1;
    if (gone <= GRACE_FRAMES) {
      grace.set(key, { gone, contact: oldContact });
      return;
    }
    grace.delete(key);
    fireCollisionEvent("event_collision_exit", oldContact, false);
    fireCollisionEvent("event_collision_exit", oldContact, true);
  };
  for (const [oldKey, oldContact] of prevMap.entries()) {
    considerExit(oldKey, oldContact);
  }
  for (const [gKey, gEntry] of [...grace.entries()]) {
    considerExit(gKey, gEntry.contact);
  }

  (state as any).physicsContactMap = nextMap;
  (state as any).physicsContactGrace = grace;
  return nextMap;
}
