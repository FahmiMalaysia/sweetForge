/**
 * REPRO 2 — user's EXACT scene from screenshots:
 *   Scene 1
 *   ├── Node 1
 *   │   ├── child 2 (purple bar, dynamic, drops onto the tilted bar)
 *   │   └── child 1 (pink bar ~14° tilted, dynamic)
 *   │       └── script 1 (script-only child, the user's script)
 *   └── ground (static)
 *
 * Script (on script-only child of child 1):
 *   on collision_enter("ground"):
 *       print("hello " + _collisionId)
 *   on collision_exit("ground"):
 *       print("woi " + _collisionId)
 *
 * User log shows "hello c_0ea6dbfc" x10 — SAME id, many times.
 * Counts REAL prints through the canonical executeEventDispatch.
 */
import { describe, expect, it, beforeAll } from "vitest";
import { buildRuntimeObjectState } from "./runtimeBootstrap";
import { applyPhysicsStep, executeEventDispatch } from "./runtime-core";
import { resetPhysicsWorld } from "./physicsWorld";
import { initBox2DForTests } from "./box2dNodeLoader";

beforeAll(async () => { await initBox2DForTests(); });

const USER_SCRIPT = `on collision_enter("ground"):
    print("hello " + _collisionId)

on collision_exit("ground"):
    print("woi " + _collisionId)`;

function barObj(id: string, name: string, x: number, y: number, w: number, h: number, rot: number, bodyType: string) {
  return {
    id, name, parentId: null,
    transform: { x, y, sX: w, sY: h, rot, opacity: 1 },
    color: "#ff9ad5",
    components: [
      { type: "sprite", id: "spr_" + id, color: "#ff9ad5", tint: false },
      { type: "rigidbody", id: "rb_" + id, bodyType, sensorType: "solid", mass: 1, gravity: 1, friction: 0.3, restitution: 0 },
      { type: "collision", id: "coll_" + id, collisionType: "box", width: w, height: h, offsetX: 0, offsetY: 0 },
    ],
    children: [],
    props: {},
  };
}

function buildScene() {
  const ground = barObj("ground_1", "ground", 400, 700, 700, 40, 0, "static");
  const child1 = barObj("child1_1", "child 1", 400, 480, 500, 80, 14, "dynamic");
  const scriptChild = {
    id: "script1_1", name: "script 1", parentId: "child1_1",
    transform: { x: 0, y: 0, sX: 10, sY: 10, rot: 0, opacity: 1 },
    components: [
      { type: "script", id: "script_c1", name: "New Script", useCode: true, code: USER_SCRIPT, localVars: [], nodes: [], wires: [] },
    ],
    children: [], props: {},
  };
  (child1.children as any[]).push(scriptChild);
  const child2 = barObj("child2_1", "child 2", 480, 330, 180, 90, 0, "dynamic");
  const node1 = {
    id: "node1", name: "Node 1", parentId: null,
    transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0, opacity: 1 },
    color: "#fff", components: [], children: [child1, child2],
  };
  return [node1, ground] as any[];
}

function runUserScene(
  label: string,
  frames = 300,
  opts: { tilt?: number; child2Static?: boolean; friction?: number; c2w?: number; c2h?: number; c1w?: number; c1h?: number; overlapGround?: number } = {},
) {
  resetPhysicsWorld();
  const tilt = opts.tilt ?? 14;
  const friction = opts.friction ?? 0.3;
  const c1w = opts.c1w ?? 500, c1h = opts.c1h ?? 80;
  const editorObjects = buildSceneWith(tilt, friction, opts) as any[];
  const partial: any = buildRuntimeObjectState(editorObjects);
  const state: any = {
    ...partial,
    globals: { world_gravity: 1500, terminal_velocity: 3000 },
    globalRAM: {}, camera: { x: 0, y: 0, targetId: null, smooth: 0, offsetX: 0, offsetY: 0 },
    typewriters: {}, cameraShake: { intensity: 0, until: 0 },
    streamSceneQueue: [], streamCompleted: [], loadingProgress: {},
    createdIds: [], runtimeErrors: [], debugVars: {},
    activeSceneId: "scene1", storagePrefix: "test:",
    localization: { defaultLocale: "en", locales: {} }, activeLocale: "en", pendingSceneRef: null,
    allObjectNames: ["ground", "child 1", "child 2", "script 1", "Node 1"],
    allSoundNames: [],
  };

  const prints: string[] = [];
  const evLog: string[] = [];
  const services: any = {
    log: (msg: string) => prints.push(String(msg)),
    playSound: () => {}, stopSound: () => {}, pauseSound: () => {},
    resumeSound: () => {}, setVolume: () => {}, loopSound: () => {},
    setCameraShake: () => {}, resolveSetLocale: (l: string) => l,
    translate: (k: string, f?: string) => f || k,
    now: () => 0, requestFrame: () => 0, cancelFrame: () => {},
    renderTick: () => {},
  };
  const programCache = new Map();
  const scriptTasks: any[] = [];
  const postHooks = { processCreatedObjects: () => {}, applyPendingScene: () => {} };
  const fireEvent = (eventType: string, targetObjectId?: string, targetName?: string) => {
    if (targetObjectId === "child1_1" && targetName === "ground") {
      evLog.push(eventType.replace("event_collision_", ""));
    }
    executeEventDispatch(
      state, programCache, services,
      { assets: [], animationClips: [], scenes: [] },
      scriptTasks, postHooks, () => {},
      eventType, targetName, targetObjectId
    );
  };

  const dt = 1 / 60;
  for (let f = 0; f < frames; f++) {
    applyPhysicsStep(state, dt, f * 16.6667, fireEvent);
  }
  const hello = prints.filter((p) => p.startsWith("hello")).length;
  const woi = prints.filter((p) => p.startsWith("woi")).length;
  const node1 = state.objects.find((o: any) => o.id === "node1");
  const c1 = node1.children.find((c: any) => c.id === "child1_1");
  const enters = evLog.filter((e) => e === "enter").length;
  const exits = evLog.filter((e) => e === "exit").length;
  console.log(`[${label}] prints: hello=${hello} woi=${woi} | raw child1↔ground: enter=${enters} exit=${exits}`);
  console.log(`[${label}] child1 final: y=${Number(c1.transform.y).toFixed(1)} rot=${Number(c1.transform.rot || 0).toFixed(1)}`);
  return { hello, woi, enters, exits };
}

function buildSceneWith(tilt: number, friction: number, opts: { child2Static?: boolean; c2w?: number; c2h?: number; c1w?: number; c1h?: number; overlapGround?: number }) {
  const c1w = opts.c1w ?? 500, c1h = opts.c1h ?? 80;
  const c2w = opts.c2w ?? 180, c2h = opts.c2h ?? 90;
  const c2Type = opts.child2Static ? "static" : "dynamic";
  // child1 centre: tilt the bar, sink its low tip into the ground if requested
  const groundTop = 680;
  const child1 = barObj("child1_1", "child 1", 400, 480, c1w, c1h, tilt, "dynamic");
  (child1.components.find((c: any) => c.type === "rigidbody") as any).friction = friction;
  (child1.components.find((c: any) => c.type === "collision") as any).width = c1w;
  (child1.components.find((c: any) => c.type === "collision") as any).height = c1h;
  const scriptChild = {
    id: "script1_1", name: "script 1", parentId: "child1_1",
    transform: { x: 0, y: 0, sX: 10, sY: 10, rot: 0, opacity: 1 },
    components: [
      { type: "script", id: "script_c1", name: "New Script", useCode: true, code: USER_SCRIPT, localVars: [], nodes: [], wires: [] },
    ],
    children: [], props: {},
  };
  (child1.children as any[]).push(scriptChild);
  const ground = barObj("ground_1", "ground", 400, 700, 700, 40, 0, "static");
  const child2 = barObj("child2_1", "child 2", 480, 330, c2w, c2h, 0, c2Type);
  const node1 = {
    id: "node1", name: "Node 1", parentId: null,
    transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0, opacity: 1 },
    color: "#fff", components: [], children: [child1, child2],
  };
  void groundTop;
  return [node1, ground];
}

describe("REPRO 2 — user's exact wedged scene", () => {
  it("V1: baseline geometry", () => {
    runUserScene("V1 tilt14 fr0.3");
  });
  it("V2: steeper tilt 25deg", () => {
    runUserScene("V2 tilt25", 300, { tilt: 25 });
  });
  it("V3: slippery (friction 0)", () => {
    runUserScene("V3 fr0", 300, { friction: 0 });
  });
  it("V4: child2 STATIC wall", () => {
    runUserScene("V4 c2 static", 300, { child2Static: true });
  });
  it("V5: heavy big purple bar", () => {
    runUserScene("V5 c2 big", 300, { c2w: 300, c2h: 150 });
  });
  it("V6: long thin bar (600x40)", () => {
    runUserScene("V6 thin", 300, { c1w: 600, c1h: 40 });
  });
});
