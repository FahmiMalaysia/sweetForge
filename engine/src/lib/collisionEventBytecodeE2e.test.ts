/**
 * END-TO-END COLLISION EVENT TEST via BYTECODE VM
 *
 * Same scenarios as collisionEventE2e.test.ts but exercises the BYTECODE
 * path (the actual VM used by the editor's runtime + exported games).
 */
import { describe, expect, it, vi } from "vitest";
import { parseScript, type Ctx } from "./scriptEngine";
import { compileProgram, runBytecodeEvent } from "./bytecode";

function makeCtxWithLantaiAndPlayer(): Ctx {
  const lantai = {
    id: "lantai-id",
    name: "lantai",
    parentId: "node1-id",
    transform: { x: 0, y: 100, sX: 200, sY: 20, rot: 0, opacity: 1 },
    components: [],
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
    components: [],
    children: [],
  };
  return {
    globals: {},
    locals: {},
    objects: [node1, player],
    velocities: [],
    objId: "lantai-id",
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

function execCollision(script: string, ctx: Ctx, otherName: string) {
  const program = parseScript(script);
  const compiled = compileProgram(program);
  return runBytecodeEvent(
    compiled,
    "event_collision_enter",
    ctx,
    otherName,  // touchType (the OTHER obj's name)
    otherName,  // targetName
    (name, args, kwargs, ctx) => {
      // Built-in dispatcher — handle print/say/log here so we can verify
      // the script actually executed.
      if (name === "print" || name === "say" || name === "log") {
        (ctx as any).log(args.join(" "));
      }
    }
  );
}

describe("COLLISION EVENT via BYTECODE VM (editor runtime path)", () => {
  it("on collision_enter('Node 1.lantai') fires via bytecode VM when player collides with lantai", () => {
    const ctx = makeCtxWithLantaiAndPlayer();
    (ctx as any).objId = "lantai-id";

    execCollision(
      `on collision_enter("Node 1.lantai"):
    print("hello")`,
      ctx,
      "Player"
    );

    expect((ctx as any).log).toHaveBeenCalled();
    expect((ctx as any).log.mock.calls[0][0]).toContain("hello");
  });

  it("on collision_enter('lantai') fires via bytecode VM (script owner name)", () => {
    const ctx = makeCtxWithLantaiAndPlayer();
    (ctx as any).objId = "lantai-id";

    execCollision(
      `on collision_enter("lantai"):
    print("hit lantai")`,
      ctx,
      "Player"
    );

    expect((ctx as any).log).toHaveBeenCalled();
    expect((ctx as any).log.mock.calls[0][0]).toContain("hit lantai");
  });

  it("on collision_enter('Player') fires via bytecode VM (standard semantics)", () => {
    const ctx = makeCtxWithLantaiAndPlayer();
    (ctx as any).objId = "lantai-id";

    execCollision(
      `on collision_enter("Player"):
    print("player hit me")`,
      ctx,
      "Player"
    );

    expect((ctx as any).log).toHaveBeenCalled();
    expect((ctx as any).log.mock.calls[0][0]).toContain("player hit me");
  });

  it("on collision_enter: (no filter) fires via bytecode VM", () => {
    const ctx = makeCtxWithLantaiAndPlayer();
    (ctx as any).objId = "lantai-id";

    execCollision(
      `on collision_enter:
    print("any collision")`,
      ctx,
      "Player"
    );

    expect((ctx as any).log).toHaveBeenCalled();
    expect((ctx as any).log.mock.calls[0][0]).toContain("any collision");
  });

  it("on collision_enter('unknown') does NOT fire (negative test)", () => {
    const ctx = makeCtxWithLantaiAndPlayer();
    (ctx as any).objId = "lantai-id";

    execCollision(
      `on collision_enter("unknown_obj"):
    print("should not fire")`,
      ctx,
      "Player"
    );

    expect((ctx as any).log).not.toHaveBeenCalled();
  });
});
