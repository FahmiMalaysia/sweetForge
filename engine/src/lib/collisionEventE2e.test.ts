/**
 * END-TO-END COLLISION EVENT TEST
 *
 * Reproduces the user's exact bug: `on collision_enter("Node 1.lantai"):` does
 * NOT fire even when the script owner is being collided with by another
 * object. The bug is in runBytecodeEvent's filter logic at line 1245.
 */
import { describe, expect, it, vi } from "vitest";
import { parseScript, runEvent, type Ctx } from "./scriptEngine";

function makeCtxWithLantaiAndPlayer(): Ctx {
  // Scene: Node 1 has a child named "lantai" (the floor). Player overlaps it.
  const lantai = {
    id: "lantai-id",
    name: "lantai",
    parentId: "node1-id",
    transform: { x: 0, y: 100, sX: 200, sY: 20, rot: 0, opacity: 1 },
    components: [
      { type: "rigidbody", bodyType: "static", sensorType: "solid", mass: 1 },
      { type: "collision", collisionType: "box", width: 200, height: 20, offsetX: 0, offsetY: 0 },
      {
        type: "script",
        useCode: true,
        code: `on collision_enter("Node 1.lantai"):
    print("hello")`,
      },
    ],
    children: [],
  };
  const node1 = {
    id: "node1-id",
    name: "Node 1",
    parentId: null,
    transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0, opacity: 1 },
    components: [],
    children: [lantai],
  };
  const player = {
    id: "player-id",
    name: "Player",
    parentId: null,
    transform: { x: 50, y: 90, sX: 30, sY: 30, rot: 0, opacity: 1 },
    components: [
      { type: "rigidbody", bodyType: "dynamic", sensorType: "solid", mass: 1 },
      { type: "collision", collisionType: "box", width: 30, height: 30, offsetX: 0, offsetY: 0 },
    ],
    children: [],
  };
  return {
    globals: {},
    locals: {},
    objects: [node1, player],
    velocities: [
      { id: "player-id", vx: 0, vy: 100, vrot: 0 },
      { id: "lantai-id", vx: 0, vy: 0, vrot: 0 },
    ],
    objId: "lantai-id",  // The script is OWNED by the lantai object
    camera: { x: 0, y: 0, targetId: null, smooth: 0 },
    globalRAM: {},
    storagePrefix: "test:",
    assets: [],
    scenes: [],
    loadSceneTarget: null,
    streamSceneQueue: [],
    loadingProgress: {},
    streamCompleted: [],
    waitUntil: 0,
    functions: {},
    log: vi.fn(),
    playSound: vi.fn(),
  } as any;
}

describe("COLLISION EVENT DISPATCH (user's exact scenario)", () => {
  it("on collision_enter('Node 1.lantai') fires when player collides with lantai", () => {
    const ctx = makeCtxWithLantaiAndPlayer();

    // Set globals the way GameEngineApp.fireCollisionEvent does:
    // (mirrored=true → selfId=bId=lantai-id, otherId=aId=player-id)
    // g._collisionName = contact.aName = "Player"
    (ctx.globals as any)._collisionName = "Player";
    (ctx.globals as any)._collisionId = "player-id";

    // Set objId to the script owner (lantai)
    (ctx as any).objId = "lantai-id";

    // Run the collision event with targetName = "Player" (the other object's name)
    // — exactly what executeScripts("event_collision_enter", "lantai-id", undefined, "Player") calls.
    runEvent(
      parseScript(`on collision_enter("Node 1.lantai"):
    print("hello")`),
      "event_collision_enter",
      ctx,
      "Player",  // touchType — this is what's passed to event filter as "touchType"
      "Player",  // targetName
    );

    // The script should have called print() which routes to ctx.log().
    expect((ctx as any).log).toHaveBeenCalled();
    const logCall = (ctx as any).log.mock.calls[0];
    expect(logCall[0]).toContain("hello");
  });

  it("on collision_enter('lantai') also fires when contact._collisionName is 'lantai'", () => {
    const ctx = makeCtxWithLantaiAndPlayer();

    // For the simpler form `on collision_enter("lantai")`:
    (ctx.globals as any)._collisionName = "lantai";
    (ctx as any).objId = "lantai-id";

    // But wait — when the SCRIPT is on lantai, and the player collides WITH
    // lantai, the OTHER object is the player. So _collisionName = "Player",
    // not "lantai". The script filter "lantai" should NOT match because the
    // other object is Player, not lantai.
    //
    // Unless the user wants to detect lantai from the player's script.
    // Let's set up the player as the script owner instead.
    (ctx as any).objId = "player-id";
    (ctx.globals as any)._collisionName = "lantai";  // other obj's name

    runEvent(
      parseScript(`on collision_enter("lantai"):
    print("hit lantai")`),
      "event_collision_enter",
      ctx,
      "lantai",
      "lantai",
    );

    expect((ctx as any).log).toHaveBeenCalled();
    const logCall = (ctx as any).log.mock.calls[0];
    expect(logCall[0]).toContain("hit lantai");
  });

  it("on collision_enter('Node 1.lantai') fires even when filter has parent.child path", () => {
    const ctx = makeCtxWithLantaiAndPlayer();
    (ctx as any).objId = "player-id";  // player's script
    (ctx.globals as any)._collisionName = "lantai";  // other obj's name (just "lantai")

    runEvent(
      parseScript(`on collision_enter("Node 1.lantai"):
    print("via dot path")`),
      "event_collision_enter",
      ctx,
      "lantai",  // touchType (the actual other obj's name)
      "lantai",  // targetName
    );

    // filterLast === actualLast: "lantai" === "lantai" → should match
    expect((ctx as any).log).toHaveBeenCalled();
  });
});
