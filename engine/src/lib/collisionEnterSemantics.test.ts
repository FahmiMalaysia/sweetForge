/**
 * REPRO: user reports `on collision_enter("ground")` printing "hello" MORE
 * THAN ONCE for a single fall onto a static ground. Also related symptoms:
 * object penetrates slightly on landing then gets pushed back up (micro-hop),
 * and visible gaps between resting objects.
 *
 * This test simulates the real per-frame path (applyPhysicsStep) and counts
 * enter/exit events per pair. A correct engine fires enter EXACTLY ONCE per
 * sustained contact episode.
 */
import { describe, expect, it, beforeAll } from "vitest";
import { buildRuntimeObjectState } from "./runtimeBootstrap";
import { applyPhysicsStep } from "./runtime-core";
import { resolveSceneInstances } from "./sceneInstances";
import { resetPhysicsWorld } from "./physicsWorld";
import { initBox2DForTests } from "./box2dNodeLoader";

beforeAll(async () => { await initBox2DForTests(); });

function buildScene(boxY: number, boxRot: number, groundY = 500, restitution = 0) {
  const ground = {
    id: "ground_1", name: "ground", parentId: null,
    transform: { x: 400, y: groundY, sX: 600, sY: 40, rot: 0, opacity: 1 },
    color: "#888888",
    components: [
      { type: "sprite", id: "spr_ground", color: "#888888", tint: false },
      { type: "rigidbody", id: "rb_ground", bodyType: "static", sensorType: "solid", mass: 0, friction: 0.4, restitution: 0 },
      { type: "collision", id: "coll_ground", collisionType: "box", width: 600, height: 40, offsetX: 0, offsetY: 0 },
    ],
    children: [],
    props: {},
  };
  const box = {
    id: "box_1", name: "box", parentId: null,
    transform: { x: 400, y: boxY, sX: 40, sY: 40, rot: boxRot, opacity: 1 },
    color: "#ff0000",
    components: [
      { type: "sprite", id: "spr_box", color: "#ff0000", tint: false },
      { type: "rigidbody", id: "rb_box", bodyType: "dynamic", sensorType: "solid", mass: 1, friction: 0.3, restitution },
      { type: "collision", id: "coll_box", collisionType: "box", width: 40, height: 40, offsetX: 0, offsetY: 0 },
    ],
    children: [],
    props: {},
  };
  return [ground, box];
}

interface EventLog { type: string; target: string; frame: number }

function runScenario(label: string, boxY: number, boxRot: number, frames = 240, restitution = 0) {
  const editorObjects = buildScene(boxY, boxRot, 500, restitution) as any[];
  const partial: any = buildRuntimeObjectState(editorObjects);
  const state: any = {
    ...partial,
    globals: { world_gravity: 1500, terminal_velocity: 3000 },
    globalRAM: {},
    camera: { x: 0, y: 0, targetId: null, smooth: 0, offsetX: 0, offsetY: 0 },
    typewriters: {}, cameraShake: { intensity: 0, until: 0 },
    streamSceneQueue: [], streamCompleted: [], loadingProgress: {},
    createdIds: [], runtimeErrors: [], debugVars: {},
    activeSceneId: "scene1", storagePrefix: "test:",
    localization: { defaultLocale: "en", locales: {} },
    activeLocale: "en", pendingSceneRef: null,
    allObjectNames: ["ground", "box"],
    allSoundNames: [],
  };
  const log: EventLog[] = [];
  const fireEvent = (eventType: string, targetId?: string) => {
    log.push({ type: eventType, target: targetId || "", frame: -1 });
  };
  const dt = 1 / 60;
  let enterCount = 0;
  let exitCount = 0;
  const enterFrames: number[] = [];
  const exitFrames: number[] = [];
  for (let f = 0; f < frames; f++) {
    const before = log.length;
    applyPhysicsStep(state, dt, f * 16.6667, fireEvent);
    for (let i = before; i < log.length; i++) log[i].frame = f;
    for (let i = before; i < log.length; i++) {
      const e = log[i];
      if (e.target !== "box_1") continue;
      if (e.type === "event_collision_enter") { enterCount++; enterFrames.push(f); }
      if (e.type === "event_collision_exit") { exitCount++; exitFrames.push(f); }
    }
  }
  const box_rt = state.objects.find((o: any) => o.id === "box_1");
  console.log(`[${label}] enter=${enterCount} frames=${JSON.stringify(enterFrames)} | exit=${exitCount} frames=${JSON.stringify(exitFrames)} | finalY=${box_rt.transform.y.toFixed(2)} finalRot=${(box_rt.transform.rot || 0).toFixed(2)}`);
  return { enterCount, exitCount, enterFrames, exitFrames };
}

function runScenarioG(label: string, boxY: number, groundRot: number, frames = 240) {
  const editorObjects = buildScene(boxY, 0) as any[];
  (editorObjects[0] as any).transform.rot = groundRot;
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
    allObjectNames: ["ground", "box"], allSoundNames: [],
  };
  const log: EventLog[] = [];
  const fireEvent = (eventType: string, targetId?: string) => { log.push({ type: eventType, target: targetId || "", frame: -1 }); };
  const dt = 1 / 60;
  let enterCount = 0, exitCount = 0; const enterFrames: number[] = [], exitFrames: number[] = [];
  for (let f = 0; f < frames; f++) {
    const before = log.length;
    applyPhysicsStep(state, dt, f * 16.6667, fireEvent);
    for (let i = before; i < log.length; i++) log[i].frame = f;
    for (let i = before; i < log.length; i++) {
      const e = log[i];
      if (e.target !== "box_1") continue;
      if (e.type === "event_collision_enter") { enterCount++; enterFrames.push(f); }
      if (e.type === "event_collision_exit") { exitCount++; exitFrames.push(f); }
    }
  }
  console.log(`[${label}] enter=${enterCount} frames=${JSON.stringify(enterFrames)} | exit=${exitCount} frames=${JSON.stringify(exitFrames)}`);
  return { enterCount, exitCount, enterFrames, exitFrames };
}

describe("REPRO collision enter flicker", () => {
  it("A: straight box falls onto static ground -> enter exactly once", () => {
    resetPhysicsWorld();
    const r = runScenario("A rot0 drop160px", 340, 0);
    expect(r.enterCount).toBe(1);
    expect(r.exitCount).toBe(0);
  });

  it("B: tilted box (15deg) falls onto static ground -> enter exactly once", () => {
    resetPhysicsWorld();
    const r = runScenario("B rot15 drop160px", 340, 15);
    expect(r.enterCount).toBe(1);
    expect(r.exitCount).toBe(0);
  });

  it("C: straight box falls from high (fast impact) -> enter exactly once", () => {
    resetPhysicsWorld();
    const r = runScenario("C rot0 drop460px", 40, 0);
    expect(r.enterCount).toBe(1);
    expect(r.exitCount).toBe(0);
  });

  it("D: embedded sub-scene box falls onto Main ground -> enter exactly once", () => {
    resetPhysicsWorld();
    const subScene = {
      id: "sub", name: "Sub", variables: [],
      objects: [{
        id: "sub_box", name: "box", parentId: null,
        transform: { x: 100, y: 100, sX: 40, sY: 40, rot: 0, opacity: 1 },
        components: [
          { type: "rigidbody", id: "rb1", bodyType: "dynamic", sensorType: "solid", mass: 1, friction: 0.3, restitution: 0 },
          { type: "collision", id: "c1", collisionType: "box", width: 40, height: 40, offsetX: 0, offsetY: 0 },
        ],
        children: [], props: {},
      }],
    };
    const mainScene = {
      id: "main", name: "Main", variables: [],
      objects: [
        {
          id: "ground_1", name: "ground", parentId: null,
          transform: { x: 300, y: 500, sX: 600, sY: 40, rot: 0, opacity: 1 },
          components: [
            { type: "rigidbody", id: "rb2", bodyType: "static", sensorType: "solid", mass: 0, friction: 0.4, restitution: 0 },
            { type: "collision", id: "c2", collisionType: "box", width: 600, height: 40, offsetX: 0, offsetY: 0 },
          ],
          children: [], props: {},
        },
        { id: "anchor1", name: "SubAnchor", type: "scene", sceneInstance: { sceneId: "sub" }, transform: { x: 300, y: 300, sX: 120, sY: 120, rot: 0, anchor: "free" }, components: [], children: [] },
      ],
    };
    const resolved = resolveSceneInstances([subScene, mainScene] as any, "main").objects as any[];
    const partial: any = buildRuntimeObjectState(JSON.parse(JSON.stringify(resolved)));
    const state: any = {
      ...partial,
      globals: { world_gravity: 1500, terminal_velocity: 3000 },
      globalRAM: {}, camera: { x: 0, y: 0, targetId: null, smooth: 0, offsetX: 0, offsetY: 0 },
      typewriters: {}, cameraShake: { intensity: 0, until: 0 },
      streamSceneQueue: [], streamCompleted: [], loadingProgress: {},
      createdIds: [], runtimeErrors: [], debugVars: {},
      activeSceneId: "main", storagePrefix: "test:",
      localization: { defaultLocale: "en", locales: {} }, activeLocale: "en", pendingSceneRef: null,
      allObjectNames: ["ground", "box"], allSoundNames: [],
    };
    const log: EventLog[] = [];
    const fireEvent = (eventType: string, targetId?: string) => { log.push({ type: eventType, target: targetId || "", frame: -1 }); };
    const dt = 1 / 60;
    let enterCount = 0, exitCount = 0; const enterFrames: number[] = [], exitFrames: number[] = [];
    for (let f = 0; f < 240; f++) {
      const before = log.length;
      applyPhysicsStep(state, dt, f * 16.6667, fireEvent);
      for (let i = before; i < log.length; i++) log[i].frame = f;
      for (let i = before; i < log.length; i++) {
        const e = log[i];
        if (!e.target.includes("sub_box") && !e.target.endsWith("box_1")) continue;
        if (!e.target.includes("box")) continue;
        if (e.type === "event_collision_enter") { enterCount++; enterFrames.push(f); }
        if (e.type === "event_collision_exit") { exitCount++; exitFrames.push(f); }
      }
    }
    console.log(`[D embedded] enter=${enterCount} frames=${JSON.stringify(enterFrames)} | exit=${exitCount} frames=${JSON.stringify(exitFrames)}`);
    expect(enterCount).toBe(1);
    expect(exitCount).toBe(0);
  });

  it("E: bouncy box (restitution 0.5) -> enter fires per real bounce (documented)", () => {
    resetPhysicsWorld();
    const r = runScenario("E restitution0.5", 340, 0, 240, 0.5);
    console.log(`[E] enter=${r.enterCount} (real bounces are LEGITIMATE enter events)`);
    expect(r.enterCount).toBeGreaterThanOrEqual(1);
  });

  it("F: box spawns PENETRATING the ground -> enter exactly once", () => {
    resetPhysicsWorld();
    // box centre 500 = ground top (480+... ground top 480; box bottom 520 -> 40px penetration)
    const r = runScenario("F spawn-penetrate40px", 500, 0);
    expect(r.enterCount).toBe(1);
    expect(r.exitCount).toBe(0);
  });

  it("G: tilted GROUND (10deg) -> enter exactly once", () => {
    resetPhysicsWorld();
    const r = runScenarioG("G ground rot10", 340, 10);
    expect(r.enterCount).toBe(1);
    expect(r.exitCount).toBe(0);
  });

  it("H: TWO ground tiles named 'ground', box lands across the seam", () => {
    resetPhysicsWorld();
    const groundL = {
      id: "ground_L", name: "ground", parentId: null,
      transform: { x: 300, y: 500, sX: 300, sY: 40, rot: 0, opacity: 1 },
      color: "#888888",
      components: [
        { type: "rigidbody", id: "rb_gl", bodyType: "static", sensorType: "solid", mass: 0, friction: 0.4, restitution: 0 },
        { type: "collision", id: "c_gl", collisionType: "box", width: 300, height: 40, offsetX: 0, offsetY: 0 },
      ],
      children: [], props: {},
    };
    const groundR = {
      id: "ground_R", name: "ground", parentId: null,
      transform: { x: 601, y: 500, sX: 300, sY: 40, rot: 0, opacity: 1 },
      color: "#888888",
      components: [
        { type: "rigidbody", id: "rb_gr", bodyType: "static", sensorType: "solid", mass: 0, friction: 0.4, restitution: 0 },
        { type: "collision", id: "c_gr", collisionType: "box", width: 300, height: 40, offsetX: 0, offsetY: 0 },
      ],
      children: [], props: {},
    };
    const box = {
      id: "box_1", name: "box", parentId: null,
      transform: { x: 450, y: 340, sX: 40, sY: 40, rot: 0, opacity: 1 },
      color: "#ff0000",
      components: [
        { type: "rigidbody", id: "rb_box", bodyType: "dynamic", sensorType: "solid", mass: 1, friction: 0.3, restitution: 0 },
        { type: "collision", id: "coll_box", collisionType: "box", width: 40, height: 40, offsetX: 0, offsetY: 0 },
      ],
      children: [], props: {},
    };
    const partial: any = buildRuntimeObjectState([groundL, groundR, box] as any[]);
    const state: any = {
      ...partial,
      globals: { world_gravity: 1500, terminal_velocity: 3000 },
      globalRAM: {}, camera: { x: 0, y: 0, targetId: null, smooth: 0, offsetX: 0, offsetY: 0 },
      typewriters: {}, cameraShake: { intensity: 0, until: 0 },
      streamSceneQueue: [], streamCompleted: [], loadingProgress: {},
      createdIds: [], runtimeErrors: [], debugVars: {},
      activeSceneId: "scene1", storagePrefix: "test:",
      localization: { defaultLocale: "en", locales: {} }, activeLocale: "en", pendingSceneRef: null,
      allObjectNames: ["ground", "ground", "box"], allSoundNames: [],
    };
    const log: EventLog[] = [];
    const fireEvent = (eventType: string, targetId?: string, targetName?: string) => { log.push({ type: eventType, target: targetId || "", name: targetName || "", frame: -1 }); };
    const dt = 1 / 60;
    let enterCount = 0, exitCount = 0; const enterFrames: string[] = [];
    for (let f = 0; f < 240; f++) {
      const before = log.length;
      applyPhysicsStep(state, dt, f * 16.6667, fireEvent as any);
      for (let i = before; i < log.length; i++) log[i].frame = f;
      for (let i = before; i < log.length; i++) {
        const e: any = log[i];
        if (e.target !== "box_1") continue;
        if (e.type === "event_collision_enter") { enterCount++; enterFrames.push(`f${f}:${e.name}`); }
        if (e.type === "event_collision_exit") { exitCount++; }
      }
    }
    console.log(`[H seam 2 grounds] enter=${enterCount} (${enterFrames.join(", ")}) | exit=${exitCount}`);
    // DOCUMENTS the semantics: one enter PER PAIR. Two named "ground" tiles
    // touched simultaneously = 2 enters = 2 "hello" prints for the user.
    expect(enterCount).toBeGreaterThanOrEqual(1);
  });

  it("I: terminal-velocity drop (3000px/s) onto static ground -> enter exactly once", () => {
    resetPhysicsWorld();
    // Drop 2000px -> impact ~2450px/s (capped 3000). Per-step travel ~40px.
    const r = runScenario("I terminal drop", 0 - 1520, 0, 300);
    expect(r.enterCount).toBe(1);
    expect(r.exitCount).toBe(0);
  });

  it("K: POLYGON ground (drawn shape) -> enter exactly once", () => {
    resetPhysicsWorld();
    const ground = {
      id: "ground_poly", name: "ground", parentId: null,
      transform: { x: 400, y: 500, sX: 600, sY: 40, rot: 0, opacity: 1 },
      color: "#888888",
      components: [
        { type: "rigidbody", id: "rb_gp", bodyType: "static", sensorType: "solid", mass: 0, friction: 0.4, restitution: 0 },
        { type: "collision", id: "c_gp", collisionType: "polygon", offsetX: 0, offsetY: 0,
          points: [{ x: -300, y: -20 }, { x: 300, y: -20 }, { x: 300, y: 20 }, { x: -300, y: 20 }] },
      ],
      children: [], props: {},
    };
    const box = {
      id: "box_1", name: "box", parentId: null,
      transform: { x: 400, y: 340, sX: 40, sY: 40, rot: 0, opacity: 1 },
      color: "#ff0000",
      components: [
        { type: "rigidbody", id: "rb_box", bodyType: "dynamic", sensorType: "solid", mass: 1, friction: 0.3, restitution: 0 },
        { type: "collision", id: "coll_box", collisionType: "box", width: 40, height: 40, offsetX: 0, offsetY: 0 },
      ],
      children: [], props: {},
    };
    const partial: any = buildRuntimeObjectState([ground, box] as any[]);
    const state: any = {
      ...partial,
      globals: { world_gravity: 1500, terminal_velocity: 3000 },
      globalRAM: {}, camera: { x: 0, y: 0, targetId: null, smooth: 0, offsetX: 0, offsetY: 0 },
      typewriters: {}, cameraShake: { intensity: 0, until: 0 },
      streamSceneQueue: [], streamCompleted: [], loadingProgress: {},
      createdIds: [], runtimeErrors: [], debugVars: {},
      activeSceneId: "scene1", storagePrefix: "test:",
      localization: { defaultLocale: "en", locales: {} }, activeLocale: "en", pendingSceneRef: null,
      allObjectNames: ["ground", "box"], allSoundNames: [],
    };
    const log: EventLog[] = [];
    const fireEvent = (eventType: string, targetId?: string) => { log.push({ type: eventType, target: targetId || "", frame: -1 }); };
    const dt = 1 / 60;
    let enterCount = 0, exitCount = 0; const enterFrames: number[] = [], exitFrames: number[] = [];
    for (let f = 0; f < 240; f++) {
      const before = log.length;
      applyPhysicsStep(state, dt, f * 16.6667, fireEvent);
      for (let i = before; i < log.length; i++) log[i].frame = f;
      for (let i = before; i < log.length; i++) {
        const e = log[i];
        if (e.target !== "box_1") continue;
        if (e.type === "event_collision_enter") { enterCount++; enterFrames.push(f); }
        if (e.type === "event_collision_exit") { exitCount++; exitFrames.push(f); }
      }
    }
    console.log(`[K polygon ground] enter=${enterCount} frames=${JSON.stringify(enterFrames)} | exit=${exitCount}`);
    expect(enterCount).toBe(1);
    expect(exitCount).toBe(0);
  });
});
