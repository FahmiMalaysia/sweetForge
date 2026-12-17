/**
 * Verifies collision_enter fires correctly with the exact scenario
 * the user described: Pokok with collision_enter handler + Player colliding.
 */
import { describe, expect, it, vi, beforeAll } from "vitest";
import { parseScript, runEvent, execBuiltinCall, type Ctx } from "./scriptEngine";
import { buildRuntimeObjectState } from "./runtimeBootstrap";
import { flattenForCollision, resolveCollisions } from "./physicsTick";
import { executeEventDispatch } from "./runtime-core";
import { initBox2DForTests } from "./box2dNodeLoader";

beforeAll(async () => { await initBox2DForTests(); });

function buildScene() {
  const pokok = {
    id: "pokok_1", name: "Pokok", parentId: null,
    transform: { x: 100, y: 100, sX: 50, sY: 50, rot: 0, opacity: 1 },
    color: "#8B4513",
    components: [
      { type: "sprite", id: "spr_pokok", color: "#8B4513", tint: false },
      {
        type: "script", id: "script_pokok", name: "Script", useCode: true,
        code: `on collision_enter("Node 1.Player"):
    self.props.sentuh = True
    print("COLLISION ENTER FIRED!")
    if g.click:
        self.props.hp -= 10
        g.click = False
        if self.props.hp <= 0:
            destroy()

on collision_exit("Node 1.Player"):
    self.props.sentuh = False`,
        localVars: [],
        nodes: [], wires: [],
      },
    ],
    children: [],
    props: { hp: 100 },
  };
  const player = {
    id: "player_1", name: "Player", parentId: "node1",
    transform: { x: 100, y: 80, sX: 30, sY: 30, rot: 0, opacity: 1 },
    color: "#00ff00",
    components: [
      { type: "rigidbody", id: "rb_player", bodyType: "dynamic", sensorType: "solid", mass: 1, gravity: 0, friction: 0.3, restitution: 0 },
      { type: "collision", id: "coll_player", collisionType: "box", width: 30, height: 30, offsetX: 0, offsetY: 0 },
    ],
    children: [],
  };
  const node1 = {
    id: "node1", name: "Node 1", parentId: null,
    transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0, opacity: 1 },
    color: "#fff", components: [], children: [player],
  };
  return { editorObjects: [node1, pokok], pokok, player, node1 };
}

describe("COLLISION_ENTER E2E — user's exact scenario", () => {
  it("collision_enter fires when Player collides with Pokok (filter: 'Node 1.Player')", () => {
    const { editorObjects, pokok } = buildScene();
    const state = buildRuntimeObjectState(editorObjects as any);
    const rs = state.objects;
    const pokok_rt = rs.find((o: any) => o.id === "pokok_1") as any;
    const node1_rt = rs.find((o: any) => o.id === "node1") as any;
    const player_rt = node1_rt.children.find((c: any) => c.id === "player_1") as any;
    // Auto-add should have added Collision + Rigidbody to Pokok
    console.log("Pokok components:", pokok_rt.components.map((c: any) => c.type));

    // Verify auto-add worked
    const coll = pokok_rt.components.find((c: any) => c.type === "collision");
    const rb = pokok_rt.components.find((c: any) => c.type === "rigidbody");
    expect(coll).toBeDefined();
    expect(rb).toBeDefined();

    // Set player velocity to move down (toward Pokok)
    const playerVel = state.velocities.find((v: any) => v.id === "player_1")!;
    playerVel.vy = 100;

    // Position overlap
    player_rt.transform.x = 100;
    player_rt.transform.y = 90;
    pokok_rt.transform.x = 100;
    pokok_rt.transform.y = 100;

    // Run collision detection
    const flat = flattenForCollision(rs);
    const contacts = resolveCollisions(flat, state.velocities, 1/60);
    console.log("Contacts:", contacts.map((c: any) => ({ aName: c.aName, bName: c.bName })));

    // Find contact involving Pokok
    const contact = contacts.find((c: any) => c.aId === "pokok_1" || c.bId === "pokok_1");
    expect(contact).toBeDefined();

    // Simulate fireCollisionEvent with mirrored=true (Pokok is SELF)
    const log = vi.fn();
    const rsState: any = {
      objects: rs,
      locals: state.locals,
      velocities: state.velocities,
      globals: { _collisionName: "Player", _collisionId: "player_1", _collisionTags: [], _collisionLayer: "default", _collisionGroups: [], _collisionSelfName: "Pokok", _collisionSelfId: "pokok_1", _collisionNormalX: 0, _collisionNormalY: -1, _collisionOverlapX: 30, _collisionOverlapY: 10, click: true },
      globalRAM: {},
      camera: { x: 0, y: 0, targetId: null, smooth: 0, offsetX: 0, offsetY: 0 },
      typewriters: {}, cameraShake: { intensity: 0, until: 0 },
      streamSceneQueue: [], streamCompleted: [], loadingProgress: {},
      createdIds: [], runtimeErrors: [], debugVars: {},
      activeSceneId: "scene1", storagePrefix: "test:",
      localization: { defaultLocale: "en", locales: {} },
      activeLocale: "en", pendingSceneRef: null,
      allObjectNames: ["Pokok", "Player", "Node 1"],
      allSoundNames: [],
    };
    const services = {
      log: (msg: string) => log(msg),
      playSound: () => {}, stopSound: () => {}, pauseSound: () => {},
      resumeSound: () => {}, setVolume: () => {}, loopSound: () => {},
      setCameraShake: () => {}, resolveSetLocale: (l: string) => l,
      translate: (k: string, f?: string) => f || k,
      now: () => 0, requestFrame: () => 0, cancelFrame: () => {},
      renderTick: () => {},
    } as any;
    const programCache = new Map();
    const scriptTasks: any[] = [];
    const postHooks = { processCreatedObjects: () => {}, applyPendingScene: () => {} };

    // Dispatch collision_enter on Pokok
    executeEventDispatch(
      rsState, programCache, services,
      { assets: [], animationClips: [], scenes: [] },
      scriptTasks, postHooks, () => {},
      "event_collision_enter",
      "Player",
      "pokok_1"
    );

    console.log("log calls:", log.mock.calls);
    console.log("pokok.props:", pokok_rt.props);

    expect(log).toHaveBeenCalled();
    expect(pokok_rt.props.sentuh).toBe(true);
    expect(pokok_rt.props.hp).toBe(90);  // 100 - 10 (click was true)
  });

  it("parseScript correctly parses on collision_enter('Node 1.Player')", () => {
    const code = `on collision_enter("Node 1.Player"):
    self.props.sentuh = True`;
    const prog = parseScript(code);
    console.log("Parsed events:", JSON.stringify(prog.map((e: any) => ({ event: e.event, touchType: e.touchType, targetName: e.targetName })), null, 2));
    expect(prog.length).toBeGreaterThan(0);
    expect(prog[0].event).toBe("event_collision_enter");
    expect(prog[0].touchType).toBe("Node 1.Player");
  });

  it("collision_enter fires via tree-walker runEvent", () => {
    const ctx: any = {
      globals: { _collisionName: "Player", _collisionId: "player_1" },
      locals: {},
      objects: [
        {
          id: "pokok_1", name: "Pokok", parentId: null,
          transform: { x: 0, y: 0, sX: 50, sY: 50, rot: 0, opacity: 1 },
          color: "#fff", components: [], props: { hp: 100 }, children: [],
        },
      ],
      velocities: [],
      objId: "pokok_1",
      camera: { x: 0, y: 0, targetId: null, smooth: 0 },
      globalRAM: {}, storagePrefix: "test:", assets: [], scenes: [],
      loadSceneTarget: null, streamSceneQueue: [], loadingProgress: {},
      streamCompleted: [], waitUntil: 0, functions: {},
      log: vi.fn(), playSound: vi.fn(),
    };

    runEvent(
      parseScript(`on collision_enter("Node 1.Player"):
    self.props.sentuh = True
    print("FIRED")`),
      "event_collision_enter",
      ctx,
      "Player",  // touchType (the OTHER obj's name)
      "Player",  // targetName
    );

    const pokok = ctx.objects[0];
    console.log("pokok.props:", pokok.props);
    console.log("log calls:", (ctx.log as any).mock.calls);

    expect(pokok.props.sentuh).toBe(true);
    expect((ctx.log as any)).toHaveBeenCalled();
  });
});
