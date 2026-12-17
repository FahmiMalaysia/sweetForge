/**
 * EXIT HYSTERESIS REGRESSION — contact flicker fix.
 *
 * USER BUG: a bar wedged against another body while resting on the ground
 * micro-separates for 1-3 frames (solver angular slop on long levers). The
 * old code fired exit + a fresh enter for EVERY micro-separation, so
 * `on collision_enter("ground")` printed many times for ONE continuous
 * touch. Fixed by a 4-frame exit grace window in
 * fireCollisionEventsForContacts (see the fix comment there).
 *
 * These tests drive the shared event pipeline directly with synthetic
 * contact lists to lock the semantics in:
 *   1. vanish 1-4 frames → NO exit, NO re-enter (same episode)
 *   2. vanish 5+ frames  → exit fires, next touch = fresh enter
 *   3. sustained touch   → exactly ONE enter (unchanged behaviour)
 */
import { describe, expect, it } from "vitest";
import { fireCollisionEventsForContacts } from "./runtime-core";

function mkContact(key: string, aId: string, bId: string, bName: string) {
  return { key, aId, aName: aId, bId, bName, normalX: 0, normalY: 1, overlapX: 5, overlapY: 0, sensor: false };
}

function makeState(): any {
  return {
    globals: {},
    physicsContactMap: new Map(),
    physicsContactGrace: new Map(),
  };
}

/** Run the pipeline for a sequence of per-frame contact arrays; count events. */
function run(frames: any[][], opts: { findObjMissing?: boolean } = {}) {
  const state = makeState();
  const counts: Record<string, number> = { enter: 0, stay: 0, exit: 0 };
  const findObj = (id: string) => (opts.findObjMissing ? undefined : { id, name: id });
  for (const contacts of frames) {
    fireCollisionEventsForContacts(state, contacts, findObj, (type: string) => {
      const t = type.replace("event_collision_", "");
      counts[t] = (counts[t] || 0) + 1;
    });
  }
  return counts;
}

describe("collision exit hysteresis (flicker fix)", () => {
  it("micro-separation (1-4 frames) stays ONE episode: 1 enter, 0 exit", () => {
    const c = () => [mkContact("a|g", "a", "g", "ground")];
    const none: any[] = [];
    // touch, vanish 1f, back, vanish 3f, back, vanish 2f, back, then rest
    const counts = run([c(), none, c(), none, none, none, c(), none, none, c(), c(), c()]);
    // NOTE: enter counted on BOTH mirrored sides (engine fires per-object),
    // so a single enter episode = 2 here.
    expect(counts.enter).toBe(2);
    expect(counts.exit).toBe(0);
  });

  it("real separation (5+ frames) fires exit, then a fresh enter", () => {
    const c = () => [mkContact("a|g", "a", "g", "ground")];
    const none: any[] = [];
    const counts = run([c(), c(), c(), none, none, none, none, none, none, c(), c()]);
    expect(counts.enter).toBe(4); // 2 episodes × both sides
    expect(counts.exit).toBe(2);  // 1 episode × both sides
  });

  it("sustained touch = exactly one enter (regression of original semantics)", () => {
    const c = () => [mkContact("a|g", "a", "g", "ground")];
    const counts = run([c(), c(), c(), c(), c(), c()]);
    expect(counts.enter).toBe(2);
    expect(counts.exit).toBe(0);
    expect(counts.stay).toBe(12);
  });

  it("exit fires with the LAST-KNOWN contact globals after grace expiry", () => {
    const state = makeState();
    const seen: any[] = [];
    const findObj = (id: string) => ({ id, name: id });
    const c = mkContact("a|g", "a", "g", "ground");
    fireCollisionEventsForContacts(state, [c], findObj, () => {});
    for (let i = 0; i < 6; i++) {
      fireCollisionEventsForContacts(state, [], findObj, (type: string) => {
        if (type === "event_collision_exit") seen.push(state.globals._collisionId);
      });
    }
    // exit fired exactly once (per side) after the 4-frame grace, with the
    // last-known other-object id (not undefined/garbage).
    expect(seen.filter((x) => x === "g").length).toBe(1);
  });

  it("grace map does not leak stale entries after exit fires", () => {
    const state = makeState();
    const findObj = (id: string) => ({ id, name: id });
    const c = mkContact("a|g", "a", "g", "ground");
    fireCollisionEventsForContacts(state, [c], findObj, () => {});
    for (let i = 0; i < 6; i++) {
      fireCollisionEventsForContacts(state, [], findObj, () => {});
    }
    expect((state as any).physicsContactGrace.size).toBe(0);
  });
});
