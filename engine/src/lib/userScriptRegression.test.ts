// @vitest-environment happy-dom
/**
 * Regression test — user's platformer game script that originally failed.
 * Tests:
 * 1. `set_var("started", true)` works
 * 2. Bare variable assignment (no g./l. prefix) — auto scope
 * 3. `jump == False` (single = should be required, == is a bug user wrote)
 *    The engine should accept this as a comparison statement (no-op) OR
 *    we add a friendly error/warning.
 * 4. `obj_touch("down", "Node 1.left")` with dot-notation name
 * 5. `(left || right) == False` parens with logical OR
 * 6. velocity_obj with kwargs vx, vy
 * 7. camera_follow with smooth kwarg
 */
import { describe, it, expect } from "vitest";
import { parseScript, runEvent } from "./scriptEngine";

function makeCtx(objects: any[] = [], velocities: any[] = []) {
  return {
    globals: {} as Record<string, any>,
    locals: {} as Record<string, any>,
    objects,
    velocities,
    camera: {} as any,
    globalRAM: {} as any,
    storagePrefix: "test:",
    assets: [] as any[],
    animationClips: [] as any[],
    scenes: [] as any[],
    _activeSceneId: "",
    loadSceneTarget: null as string | null,
    localization: null as any,
    activeLocale: "en",
    setLocale: (l: string) => l,
    translate: (k: string, f?: string) => f ?? k,
    waitUntil: 0,
    functions: {} as Record<string, any>,
    typewriters: {} as any,
    streamSceneQueue: [] as any[],
    loadingProgress: {} as Record<string, any>,
    streamCompleted: [] as any[],
    createdIds: [] as string[],
    runtimeErrors: [] as any[],
    audioElements: {} as Record<string, any>,
    setCameraShake: () => {},
    log: () => {},
    playSound: () => {},
    stopSound: () => {},
    pauseSound: () => {},
    resumeSound: () => {},
    setVolume: () => {},
    loopSound: () => {},
    _allObjectNames: [] as string[],
    _allSoundNames: [] as string[],
    cameraShake: { intensity: 0, until: 0 },
    objId: "self",
  } as any;
}

const USER_SCRIPT = `# Python-like script
on run:
    set_var("started", true)
    left = False
    right = False
    jump = False

on obj_touch("down", "Node 1.left"):
  left = True
on obj_touch("up", "Node 1.left"):
  left = False
on obj_touch("down", "Node 1.right"):
  right = True
on obj_touch("up", "Node 1.right"):
  right = False
on obj_touch("down", "Node 1.Jump"):
  jump = True
on obj_touch("up", "Node 1.Jump"):
  jump = False

#Player
on tick:
  camera_follow("Node 1.Player", smooth=6)
  if right == True:
    velocity_obj("Node 1.Player", vx=300)
  if left == True:
    velocity_obj("Node 1.Player", vx=-300)
  if (left || right) == False:
    velocity_obj("Node 1.Player", vx=0)
  if jump == True:
    velocity_obj("Node 1.Player", vy=-500)
    jump = False`;

describe("User platformer script — regression", () => {
  it("parses without errors", () => {
    const program = parseScript(USER_SCRIPT);
    expect(program.length).toBeGreaterThan(0);
    // Should have: run, 6 obj_touch events, tick = 8 events minimum
    expect(program.length).toBe(8);
  });

  it("run event sets vars and assigns globals", () => {
    const ctx = makeCtx();
    const program = parseScript(USER_SCRIPT);
    runEvent(program, "event_run", ctx);
    expect(ctx.globals.started).toBe(true);
    expect(ctx.globals.left).toBe(false);
    expect(ctx.globals.right).toBe(false);
    expect(ctx.globals.jump).toBe(false);
  });

  it("obj_touch down on Node 1.left sets left=True", () => {
    const ctx = makeCtx();
    const program = parseScript(USER_SCRIPT);
    runEvent(program, "event_run", ctx);
    // Fire touch event on "left" (matching last part of "Node 1.left")
    runEvent(program, "event_obj_touch", ctx, "down", "left");
    expect(ctx.globals.left).toBe(true);
  });

  it("obj_touch up on Node 1.left sets left=False", () => {
    const ctx = makeCtx();
    const program = parseScript(USER_SCRIPT);
    runEvent(program, "event_run", ctx);
    runEvent(program, "event_obj_touch", ctx, "down", "left");
    expect(ctx.globals.left).toBe(true);
    runEvent(program, "event_obj_touch", ctx, "up", "left");
    expect(ctx.globals.left).toBe(false);
  });

  it("obj_touch down on Jump sets jump=True then tick resets it", () => {
    // Build a tree: Node 1 (root) with child "Player"
    // IMPORTANT: must include `components: []` so isRenderObjectLike() returns
    // true and child access via dot-notation works.
    const player = { id: "obj-player", name: "Player", tags: [], transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0 }, children: [], components: [] };
    const node1 = { id: "obj-node1", name: "Node 1", tags: [], transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0 }, children: [player], components: [] };
    const ctx = makeCtx([node1]);
    const program = parseScript(USER_SCRIPT);
    runEvent(program, "event_run", ctx);
    runEvent(program, "event_obj_touch", ctx, "down", "Jump");
    expect(ctx.globals.jump).toBe(true);
    // tick should reset jump and set velocity vy=-500
    runEvent(program, "event_tick", ctx);
    expect(ctx.globals.jump).toBe(false);
    // velocity should be applied (vy=-500) to the player object
    const playerVel = ctx.velocities.find((v: any) => v.id === "obj-player");
    expect(playerVel).toBeTruthy();
    expect(playerVel.vy).toBe(-500);
  });

  it("tick with right=True applies vx=300", () => {
    const player = { id: "obj-player", name: "Player", tags: [], transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0 }, children: [], components: [] };
    const node1 = { id: "obj-node1", name: "Node 1", tags: [], transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0 }, children: [player], components: [] };
    const ctx = makeCtx([node1]);
    const program = parseScript(USER_SCRIPT);
    runEvent(program, "event_run", ctx);
    runEvent(program, "event_obj_touch", ctx, "down", "right");
    expect(ctx.globals.right).toBe(true);
    runEvent(program, "event_tick", ctx);
    const playerVel = ctx.velocities.find((v: any) => v.id === "obj-player");
    expect(playerVel).toBeTruthy();
    expect(playerVel.vx).toBe(300);
  });

  it("tick with no input applies vx=0 (stops player)", () => {
    const player = { id: "obj-player", name: "Player", tags: [], transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0 }, children: [], components: [] };
    const node1 = { id: "obj-node1", name: "Node 1", tags: [], transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0 }, children: [player], components: [] };
    const ctx = makeCtx([node1]);
    const program = parseScript(USER_SCRIPT);
    runEvent(program, "event_run", ctx);
    // No touch events fired — left and right both False
    runEvent(program, "event_tick", ctx);
    const playerVel = ctx.velocities.find((v: any) => v.id === "obj-player");
    expect(playerVel).toBeTruthy();
    expect(playerVel.vx).toBe(0);
  });

  it("camera_follow with smooth kwarg", () => {
    const player = { id: "obj-player", name: "Player", tags: [], transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0 }, children: [], components: [] };
    const node1 = { id: "obj-node1", name: "Node 1", tags: [], transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0 }, children: [player], components: [] };
    const ctx = makeCtx([node1]);
    const program = parseScript(USER_SCRIPT);
    runEvent(program, "event_run", ctx);
    runEvent(program, "event_tick", ctx);
    // camera_follow sets targetId to the player object
    expect(ctx.camera.targetId).toBe("obj-player");
    expect(ctx.camera.smooth).toBe(6);
  });
});
