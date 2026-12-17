/**
 * FULL END-TO-END COLLISION TEST — uses the editor's actual dispatch pipeline.
 *
 * This reproduces the user's REAL bug: a script component WITHOUT localVars
 * (no "properties") doesn't fire `on collision_enter`, but a script WITH
 * localVars does fire. We trace the bug through the actual editor dispatch
 * path (subscribed events cache + codeModeDispatch + executeEventDispatch).
 */
import { describe, expect, it, vi } from "vitest";
import { buildRuntimeObjectState } from "./runtimeBootstrap";
import { executeEventDispatch, buildScriptContext } from "./runtime-core";
import { parseScript, execBuiltinCall, type Ctx } from "./scriptEngine";
import { getOrCompileProgram } from "./runtime-core/programCache";

// Minimal editor services for the dispatcher.
function makeEditorServices(log: ReturnType<typeof vi.fn>) {
  return {
    log: (msg: string) => log(msg),
    playSound: () => {},
    stopSound: () => {},
    pauseSound: () => {},
    resumeSound: () => {},
    setVolume: () => {},
    loopSound: () => {},
    setCameraShake: () => {},
    resolveSetLocale: (locale: string) => locale,
    translate: (key: string, fallback?: string) => fallback || key,
    now: () => 0,
    requestFrame: () => 0,
    cancelFrame: () => {},
    renderTick: () => {},
  } as any;
}

// The exact same script component shape the editor creates.
function makeScriptComponent(code: string, withLocalVars: boolean) {
  return {
    type: "script",
    id: "script-comp-1",
    name: "Script 1",
    useCode: true,
    code,
    nodes: [],
    wires: [],
    localVars: withLocalVars ? [{ name: "nyawa", value: 3 }] : [],
  };
}

// Build the exact runtime state the editor builds when you click Run.
function makeRuntimeState(withLocalVars: boolean) {
  // lantai is a child of "Node 1"
  const lantai = {
    id: "lantai-id",
    name: "lantai",
    parentId: "node1-id",
    transform: { x: 0, y: 100, sX: 200, sY: 20, rot: 0, opacity: 1 },
    color: "#fff",
    components: [
      // Rigidbody + collision so it's a valid collider.
      { type: "rigidbody", bodyType: "static", sensorType: "solid", mass: 1, id: "rb-lantai" },
      { type: "collision", collisionType: "box", width: 200, height: 20, offsetX: 0, offsetY: 0, id: "col-lantai" },
      // The script.
      makeScriptComponent(
        `on collision_enter("Node 1.lantai"):
    print("hello")`,
        withLocalVars
      ),
    ],
    children: [],
  };
  const node1 = {
    id: "node1-id",
    name: "Node 1",
    parentId: null,
    transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0, opacity: 1 },
    color: "#fff",
    components: [],
    children: [lantai],
  };
  const player = {
    id: "player-id",
    name: "Player",
    parentId: null,
    transform: { x: 50, y: 90, sX: 30, sY: 30, rot: 0, opacity: 1 },
    color: "#fff",
    components: [
      { type: "rigidbody", bodyType: "dynamic", sensorType: "solid", mass: 1, id: "rb-player" },
      { type: "collision", collisionType: "box", width: 30, height: 30, offsetX: 0, offsetY: 0, id: "col-player" },
    ],
    children: [],
  };

  const editorObjects = [node1, player];
  const state = buildRuntimeObjectState(editorObjects as any);

  // Build the same runtime state shape useScriptRunner uses.
  const rs = {
    objects: state.objects,
    locals: state.locals,
    velocities: state.velocities,
    globals: {},
    globalRAM: {},
    camera: { x: 0, y: 0, targetId: null, smooth: 0, offsetX: 0, offsetY: 0, _shakeOffsetX: 0, _shakeOffsetY: 0 },
    typewriters: {},
    cameraShake: { intensity: 0, until: 0 },
    streamSceneQueue: [],
    streamCompleted: [],
    loadingProgress: {},
    createdIds: [],
    runtimeErrors: [],
    debugVars: {},
    activeSceneId: "scene1",
    storagePrefix: "test:",
    localization: { defaultLocale: "en", locales: {} },
    activeLocale: "en",
    pendingSceneRef: null,
    allObjectNames: ["lantai", "Player", "Node 1"],
    allSoundNames: [],
  } as any;

  // Set collision globals the way GameEngineApp.fireCollisionEvent does:
  // (mirrored=true → selfId=bId=lantai-id, otherId=aId=player-id)
  rs.globals._collisionName = "Player";
  rs.globals._collisionId = "player-id";
  rs.globals._collisionTags = [];
  rs.globals._collisionLayer = "default";
  rs.globals._collisionGroups = [];
  rs.globals._collisionSelfName = "lantai";
  rs.globals._collisionSelfId = "lantai-id";
  rs.globals._collisionNormalX = 0;
  rs.globals._collisionNormalY = -1;
  rs.globals._collisionOverlapX = 30;
  rs.globals._collisionOverlapY = 10;

  return { rs, lantai, node1, player };
}

describe("USER'S EXACT BUG: collision script with NO localVars doesn't fire", () => {
  it("script WITHOUT localVars: collision_enter('Node 1.lantai') SHOULD fire", () => {
    const { rs } = makeRuntimeState(false);
    const log = vi.fn();
    const services = makeEditorServices(log);
    const programCache = new Map();
    const scriptTasks: any[] = [];
    const postHooks = {
      processCreatedObjects: () => {},
      applyPendingScene: () => {},
    };
    const pushYields = () => {};

    // Run dispatch the same way executeScripts does.
    executeEventDispatch(
      rs as any,
      programCache,
      services,
      { assets: [], animationClips: [], scenes: [] },
      scriptTasks,
      postHooks,
      pushYields,
      "event_collision_enter",
      "Player",  // targetName (the OTHER obj's name)
      "lantai-id"  // targetObjectId (the script owner's id)
    );

    // Wire up log via ctx.log — execBuiltinCall routes print() through ctx.log.
    // We need to mock the print call differently. Actually executeEventDispatch
    // uses services.log directly. Let me check.
    expect(log).toHaveBeenCalledWith(expect.stringContaining("hello"));
  });

  it("script WITH localVars: collision_enter('Node 1.lantai') fires (control test)", () => {
    const { rs } = makeRuntimeState(true);
    const log = vi.fn();
    const services = makeEditorServices(log);
    const programCache = new Map();
    const scriptTasks: any[] = [];
    const postHooks = {
      processCreatedObjects: () => {},
      applyPendingScene: () => {},
    };
    const pushYields = () => {};

    executeEventDispatch(
      rs as any,
      programCache,
      services,
      { assets: [], animationClips: [], scenes: [] },
      scriptTasks,
      postHooks,
      pushYields,
      "event_collision_enter",
      "Player",
      "lantai-id"
    );

    expect(log).toHaveBeenCalledWith(expect.stringContaining("hello"));
  });
});
