// @vitest-environment happy-dom
/**
 * Phase E — Run/Stop Cleanup & Full Regression Test Suite
 *
 * Covers all 15 mandatory checks:
 *  1. runtime objects cleared
 *  2. runStateRef.current fully reset (GameEngineApp contract + StandaloneGame state)
 *  3. runObjects cleared (setRunObjects([]) in handleStopRun)
 *  4. physics bodies cleared (real Box2D world)
 *  5. wheel joints cleared (real Box2D world)
 *  6. engine diagnostics cleared (drainEngineDiagnostics)
 *  7. compile cache cleared (programCache & useScriptRunner.clearCompileCache)
 *  8. scene streaming / loading state cleared
 *  9. stale async callbacks / timers do not mutate state after Stop
 * 10. Run -> Stop -> Run works cleanly from fresh state
 * 11. editor project state remains unchanged after Run -> Mutate -> Stop -> Run
 * 12. export-runtime stop() clears all runtime state
 * 13. exported runtime restarts cleanly after stop()
 * 14. DOM/UI/input/joystick/viewport event listeners do not accumulate/duplicate
 * 15. persistent player localStorage data (save_storage / clear_storage) survives Stop/restart
 * Plus:
 *  - repeated stop() calls are safe & idempotent (event_stop fires at most once)
 *  - stop() before start() is safe & does not throw or fire event_stop
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { StandaloneGame } from "@/export-runtime/entry";
import { initBox2DForTests } from "@/lib/box2dNodeLoader";
import {
  getWheelDebugInfo,
  hasPhysicsBody,
  hasWheelJoint,
  requestWheelJoint,
  resetPhysicsWorld,
  stepPhysicsWorld,
  syncPhysicsBodies,
} from "@/lib/physicsWorld";
import { drainEngineDiagnostics, pushEngineDiagnostic } from "@/lib/errorReporter";
import { createUIControlObject } from "@/lib/objectFactories";
import { processStreamQueueInState } from "@/lib/runtime-core";

const ENGINE_ROOT = path.resolve(__dirname, "../..");

function makeTestProject() {
  const inputControl = createUIControlObject("text_input", 0);
  inputControl.id = "ui_input";
  inputControl.name = "PlayerName";
  inputControl.transform = { x: 200, y: 180, sX: 1, sY: 1, rot: 0 };
  inputControl.uiControl!.value = "Hero";

  return {
    id: "proj_phase_e",
    name: "Phase E Test",
    resolutionMode: "landscape",
    assets: [],
    animationClips: [],
    joysticks: [
      { id: "joy_1", name: "move", x: 120, y: 500, size: 80, knobSize: 30 },
    ],
    gameSettings: {
      packageName: "phase_e_test",
      startupSceneId: "scene_main",
      displayMode: "fit",
    },
    scenes: [
      {
        id: "scene_main",
        name: "Main",
        variables: [
          { name: "score", type: "number", value: 0 },
          { name: "key_hits", type: "number", value: 0 },
          { name: "stop_count", type: "number", value: 0 },
          { name: "run_count", type: "number", value: 0 },
        ],
        objects: [
          {
            id: "chassis",
            name: "Chassis",
            transform: { x: 300, y: 200, sX: 1, sY: 1, rot: 0 },
            components: [
              { id: "c_col", type: "collision", shape: "box", width: 80, height: 30 },
              { id: "c_rb", type: "rigidbody", bodyType: "dynamic", mass: 2 },
              {
                id: "c_script",
                type: "script",
                useCode: true,
                code: [
                  "on run:",
                  "    g.run_count = g.run_count + 1",
                  "    save_storage(\"player_best\", 777)",
                  "    say(\"booted\")",
                  "on key(\"down\"):",
                  "    g.key_hits = g.key_hits + 1",
                  "on stop:",
                  "    g.stop_count = g.stop_count + 1",
                ].join("\n"),
              },
            ],
            children: [],
          },
          {
            id: "wheel",
            name: "Wheel",
            transform: { x: 300, y: 230, sX: 1, sY: 1, rot: 0 },
            components: [
              { id: "w_col", type: "collision", shape: "circle", width: 28, height: 28 },
              { id: "w_rb", type: "rigidbody", bodyType: "dynamic", mass: 0.5 },
              { id: "w_comp", type: "wheel", bodyTarget: "Chassis", stiffness: 20, damping: 2, travelMin: -20, travelMax: 20 },
            ],
            children: [],
          },
          inputControl,
        ],
      },
      {
        id: "scene_level2",
        name: "Level2",
        variables: [],
        objects: [
          {
            id: "l2_box",
            name: "L2Box",
            transform: { x: 100, y: 100, sX: 1, sY: 1, rot: 0 },
            components: [],
            children: [],
          },
        ],
      },
    ],
  };
}

function makePackage(project: any) {
  return {
    format: "applet-engine-game-package",
    version: 1,
    engineSchemaVersion: 1,
    project: structuredClone(project),
  } as any;
}

describe("Phase E: Run/Stop Cleanup & Full Regression", () => {
  beforeAll(async () => {
    await initBox2DForTests();
  });

  beforeEach(() => {
    document.body.innerHTML = '<div id="app"></div>';
    localStorage.clear();
    resetPhysicsWorld();
    drainEngineDiagnostics();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    resetPhysicsWorld();
    drainEngineDiagnostics();
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  it("resetPhysicsWorld clears real Box2D bodies, wheel joints, and is safe when called repeatedly", () => {
    // Safe when already empty / repeated
    expect(() => resetPhysicsWorld()).not.toThrow();
    expect(() => resetPhysicsWorld()).not.toThrow();

    const chassis = {
      id: "ph_chassis",
      name: "Chassis",
      transform: { x: 200, y: 200, sX: 1, sY: 1, rot: 0 },
      components: [
        { type: "collision", shape: "box", width: 80, height: 30 },
        { type: "rigidbody", bodyType: "dynamic", mass: 2 },
      ],
      children: [],
    };
    const wheel = {
      id: "ph_wheel",
      name: "Wheel",
      transform: { x: 200, y: 230, sX: 1, sY: 1, rot: 0 },
      components: [
        { type: "collision", shape: "circle", width: 28, height: 28 },
        { type: "rigidbody", bodyType: "dynamic", mass: 0.5 },
      ],
      children: [],
    };

    const objs = [chassis, wheel];
    const vels = [
      { id: "ph_chassis", vx: 0, vy: 0 },
      { id: "ph_wheel", vx: 0, vy: 0 },
    ];
    requestWheelJoint("ph_wheel", "ph_chassis", { stiffness: 15, damping: 2, travelMin: -20, travelMax: 20 }, true);
    stepPhysicsWorld(objs, vels, 1 / 60, 900);
    expect(syncPhysicsBodies(objs, vels, 900)).toBe(true);

    expect(hasPhysicsBody("ph_chassis")).toBe(true);
    expect(hasPhysicsBody("ph_wheel")).toBe(true);
    expect(hasWheelJoint("ph_wheel")).toBe(true);
    expect(getWheelDebugInfo().length).toBeGreaterThan(0);

    resetPhysicsWorld();
    expect(hasPhysicsBody("ph_chassis")).toBe(false);
    expect(hasPhysicsBody("ph_wheel")).toBe(false);
    expect(hasWheelJoint("ph_wheel")).toBe(false);
    expect(getWheelDebugInfo()).toHaveLength(0);
    // Editor-style config untouched
    expect(chassis.components[1].mass).toBe(2);
    expect(wheel.components[0].width).toBe(28);

    // Repeated reset stays safe
    expect(() => resetPhysicsWorld()).not.toThrow();
  });

  it("StandaloneGame.stop() clears runtime objects, state, physics, wheel joints, diagnostics, compile cache, streaming, DOM, and preserves localStorage", () => {
    vi.useFakeTimers();
    const project = makeTestProject();
    const projectBefore = structuredClone(project);
    const pkg = makePackage(project);
    const root = document.getElementById("app")!;
    const game = new StandaloneGame(pkg, root);

    game.start();
    const state = (game as any).state;
    expect(state.objects.length).toBeGreaterThan(0);
    expect(state.globals.run_count).toBe(1);
    expect((game as any).programCache.size).toBeGreaterThan(0);

    // Populate physics bodies, wheel joint, diagnostics, streaming, UI/object mutations, and pending script tasks
    syncPhysicsBodies(state.objects, state.velocities, 900);
    requestWheelJoint("wheel", "chassis", { stiffness: 15, damping: 2, travelMin: -20, travelMax: 20 }, true);
    stepPhysicsWorld(state.objects, state.velocities, 1 / 60, 900);
    expect(hasPhysicsBody("chassis")).toBe(true);
    expect(hasWheelJoint("wheel")).toBe(true);

    pushEngineDiagnostic("phaseE_diag", "stale diagnostic");
    state.streamSceneQueue.push("Level2");
    state.streamCompleted.push("OldScene");
    state.loadingProgress.Level2 = 0.4;
    state.createdIds.push("temp_spawned");
    state.debugVars.foo = "bar";
    state.globalRAM.session = "dirty";
    state.runtimeErrors.push("boom");
    state.locals.chassis = { temp: 123 };
    state.camera.x = 555;
    state.cameraShake = { intensity: 9, until: Date.now() + 5000 };
    (game as any).scriptTasks.push({ id: "fake_task", waitUntil: Date.now() + 9999 });
    expect((game as any).uiControlCache.size).toBeGreaterThan(0);
    expect(root.querySelector(".applet-joystick")).not.toBeNull();
    // Ensure persistent localStorage was written by save_storage
    const saveKey = `${state.storagePrefix}player_best`;
    expect(localStorage.getItem(saveKey)).toBe("777");

    // Mutate runtime object transform, component & UI value during Run
    const runChassis = state.objects.find((o: any) => o.id === "chassis");
    runChassis.transform.x = 999;
    runChassis.components.find((c: any) => c.type === "rigidbody").mass = 99;
    const runInput = state.objects.find((o: any) => o.id === "ui_input");
    runInput.uiControl.value = "MutatedName";

    // Trigger stop()
    game.stop();

    // Runtime state cleared
    const stoppedState = (game as any).state;
    expect(stoppedState.running).toBe(false);
    expect(stoppedState.paused).toBe(false);
    expect(stoppedState.objects).toEqual([]);
    expect(stoppedState.inactiveObjects).toEqual([]);
    expect(stoppedState.globals).toEqual({});
    expect(stoppedState.locals).toEqual({});
    expect(stoppedState.velocities).toEqual([]);
    expect(stoppedState.globalRAM).toEqual({});
    expect(stoppedState.debugVars).toEqual({});
    expect(stoppedState.createdIds).toEqual([]);
    expect(stoppedState.streamSceneQueue).toEqual([]);
    expect(stoppedState.streamCompleted).toEqual([]);
    expect(stoppedState.loadingProgress).toEqual({});
    expect(stoppedState.runtimeErrors).toEqual([]);
    expect(stoppedState.camera.x).toBe(0);
    expect(stoppedState.cameraShake.intensity).toBe(0);

    // Physics, wheel joints, diagnostics, compile cache, tasks, UI cache & DOM layers cleared
    expect(hasPhysicsBody("chassis")).toBe(false);
    expect(hasPhysicsBody("wheel")).toBe(false);
    expect(hasWheelJoint("wheel")).toBe(false);
    expect(getWheelDebugInfo()).toHaveLength(0);
    expect(drainEngineDiagnostics()).toEqual([]);
    expect((game as any).programCache.size).toBe(0);
    expect((game as any).scriptTasks).toHaveLength(0);
    expect((game as any).uiControlCache.size).toBe(0);
    expect((game as any).worldLayer.children.length).toBe(0);
    expect((game as any).controlLayer.children.length).toBe(0);
    expect((game as any)._msgTimer).toBe(0);

    // Advance timers — stale message timer must not mutate DOM or throw
    vi.advanceTimersByTime(10000);
    expect((game as any).messages.textContent).toBe("");

    // Persistent localStorage survives stop() untouched
    expect(localStorage.getItem(saveKey)).toBe("777");

    // Original editor project snapshot is untouched
    expect(project).toEqual(projectBefore);
  });

  it("supports clean Run -> Mutate -> Stop -> Run restart without leaking state or duplicating DOM/input listeners", () => {
    const project = makeTestProject();
    const projectSnapshot = structuredClone(project);
    const pkg = makePackage(project);
    const root = document.getElementById("app")!;
    const game = new StandaloneGame(pkg, root);

    // Session 1
    game.start();
    const s1 = (game as any).state;
    const saveKey = `${s1.storagePrefix}player_best`;
    s1.globals.score = 42;
    s1.globalRAM.leaked = "from_s1";
    s1.objects.find((o: any) => o.id === "chassis").transform.x = 777;
    s1.objects.find((o: any) => o.id === "ui_input").uiControl.value = "Dirty";
    pushEngineDiagnostic("s1_diag", "from s1");
    syncPhysicsBodies(s1.objects, s1.velocities, 900);
    requestWheelJoint("wheel", "chassis", { stiffness: 15, damping: 2, travelMin: -20, travelMax: 20 }, true);
    stepPhysicsWorld(s1.objects, s1.velocities, 1 / 60, 900);

    // Simulate active joystick drag before stopping mid-drag
    const joy1 = root.querySelector<HTMLElement>(".applet-joystick")!;
    joy1.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 7, clientX: 120, clientY: 500, bubbles: true }));

    // Dispatch key while running — should increment once
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));
    expect(s1.globals.key_hits).toBe(1);

    game.stop();

    // Session 1 diagnostic must be gone immediately after Stop
    expect(drainEngineDiagnostics()).toEqual([]);

    // Events after Stop must NOT mutate stopped state or trigger handlers
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));
    window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 7, clientX: 150, clientY: 500 }));
    expect((game as any).state.globals).toEqual({});
    expect((game as any).state.objects).toEqual([]);

    // Session 2 — restart on the exact same instance
    game.start();
    const s2 = (game as any).state;
    expect(s2.running).toBe(true);
    expect(s2.globals.run_count).toBe(1); // fresh from package, not 2
    expect(s2.globals.score).toBe(0); // no leak from s1
    expect(s2.globalRAM).toEqual({});
    expect(s2.objects.find((o: any) => o.id === "chassis").transform.x).toBe(300); // original transform
    expect(s2.objects.find((o: any) => o.id === "ui_input").uiControl.value).toBe("Hero");
    // No session 1 diagnostic leaks into session 2
    expect(drainEngineDiagnostics().some((d) => d.key === "s1_diag")).toBe(false);
    expect(hasPhysicsBody("chassis")).toBe(false);
    expect(hasWheelJoint("wheel")).toBe(false);
    // Joysticks must NOT duplicate across restart
    expect(root.querySelectorAll(".applet-joystick")).toHaveLength(1);
    // Exactly one keydown listener fires (not 2x)
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));
    expect(s2.globals.key_hits).toBe(1);
    // localStorage save survived Stop and Restart
    expect(localStorage.getItem(saveKey)).toBe("777");
    // Editor project remains byte-identical
    expect(project).toEqual(projectSnapshot);

    game.stop();
  });

  it("handles stop() before start() and repeated stop() calls safely without firing duplicate event_stop", () => {
    const project = makeTestProject();
    const pkg = makePackage(project);
    const root = document.getElementById("app")!;

    // Case A: stop() before start()
    const earlyGame = new StandaloneGame(pkg, root);
    expect(() => earlyGame.stop()).not.toThrow();
    expect(() => earlyGame.stop()).not.toThrow();
    expect((earlyGame as any).state.running).toBe(false);
    expect((earlyGame as any).state.objects).toEqual([]);

    // Case B: start() -> stop() -> stop() -> stop()
    const game = new StandaloneGame(pkg, root);
    const spy = vi.spyOn(game as any, "executeEvent");
    game.start();
    spy.mockClear();
    game.stop();
    game.stop();
    game.stop();
    const stopCalls = spy.mock.calls.filter((c) => c[0] === "event_stop");
    expect(stopCalls).toHaveLength(1);
  });

  it("ignores stale stream queue mutations after stop", () => {
    const stoppedState: any = {
      scenes: [{ id: "s2", name: "Level2", objects: [] }],
      activeSceneId: "",
      objects: [],
      inactiveObjects: [],
      globals: {},
      locals: {},
      velocities: [],
      streamSceneQueue: ["Level2"],
      streamCompleted: [],
      loadingProgress: { Level2: 0.5 },
      running: false,
      isStopped: true,
    };
    // Simulate clearing queue on Stop before an async callback drains it
    stoppedState.streamSceneQueue = [];
    stoppedState.streamCompleted = [];
    stoppedState.loadingProgress = {};

    const onEvent = vi.fn();
    processStreamQueueInState(
      stoppedState,
      () => ({ ok: true as const, scene: { id: "s2", name: "Level2", objects: [], variables: [] } }),
      () => 1,
      onEvent,
      () => {},
    );
    expect(onEvent).not.toHaveBeenCalled();
    expect(stoppedState.loadingProgress).toEqual({});
    expect(stoppedState.streamCompleted).toEqual([]);
  });

  it("GameEngineApp handleStopRun and useScriptRunner clearCompileCache wire all required Phase E cleanups", () => {
    const appSrc = readFileSync(path.join(ENGINE_ROOT, "src/app/components/GameEngineApp.tsx"), "utf8");
    const runnerSrc = readFileSync(path.join(ENGINE_ROOT, "src/lib/useScriptRunner.ts"), "utf8");

    // Extract handleStopRun body
    const stopStart = appSrc.indexOf("const handleStopRun = async");
    expect(stopStart).toBeGreaterThan(-1);
    const stopEnd = appSrc.indexOf("const toggleFullScreen =", stopStart);
    expect(stopEnd).toBeGreaterThan(stopStart);
    const stopBody = appSrc.slice(stopStart, stopEnd);

    // 1–8. Mandatory cleanup invocations inside handleStopRun
    expect(stopBody).toContain("runSessionSeqRef.current += 1");
    expect(stopBody).toContain("clearTimeout(runBootTimerRef.current)");
    expect(stopBody).toContain("prevState.isStopped = true");
    expect(stopBody).toContain("prevState.running = false");
    expect(stopBody).toContain('prevState.streamSessionId = ""');
    expect(stopBody).toContain("scriptTasksRef.current = []");
    expect(stopBody).toContain("clearCompileCache()");
    expect(stopBody).toContain("resetPhysicsWorld()");
    expect(stopBody).toContain("drainEngineDiagnostics()");
    expect(stopBody).toContain("runStateRef.current = createEmptyRunState(true)");
    expect(stopBody).toContain("setRunObjects([])");
    expect(stopBody).toContain("setRuntimeErrors([])");

    // Ensure cleanup happens BEFORE playOnly early return
    const playOnlyIdx = stopBody.indexOf("if (playOnly)");
    expect(playOnlyIdx).toBeGreaterThan(stopBody.indexOf("resetPhysicsWorld()"));
    expect(playOnlyIdx).toBeGreaterThan(stopBody.indexOf("drainEngineDiagnostics()"));
    expect(playOnlyIdx).toBeGreaterThan(stopBody.indexOf("clearCompileCache()"));
    expect(playOnlyIdx).toBeGreaterThan(stopBody.indexOf("setRunObjects([])"));
    expect(playOnlyIdx).toBeGreaterThan(stopBody.indexOf("createEmptyRunState(true)"));

    // Verify handleRun guards its deferred boot timer with sessionSeq and isStopped
    const runStart = appSrc.indexOf("const handleRun = async");
    const runEnd = appSrc.indexOf("const didAutoStartRef", runStart);
    const runBody = appSrc.slice(runStart, runEnd);
    expect(runBody).toContain("const sessionSeq = ++runSessionSeqRef.current");
    expect(runBody).toContain("runBootTimerRef.current = setTimeout(");
    expect(runBody).toContain("if (runStateRef.current.isStopped || runSessionSeqRef.current !== sessionSeq) return;");
    expect(runBody).toContain("if (runSessionSeqRef.current !== sessionSeq) return;");

    // Verify createEmptyRunState resets all temporary fields
    const emptyStart = appSrc.indexOf("const createEmptyRunState =");
    const emptyEnd = appSrc.indexOf("const runStateRef = useRef", emptyStart);
    const emptyBody = appSrc.slice(emptyStart, emptyEnd);
    for (const field of [
      "globals",
      "globalRAM",
      "locals",
      "objects",
      "inactiveObjects",
      "velocities",
      "camera",
      "cameraShake",
      "debugVars",
      "createdIds",
      "streamSceneQueue",
      "streamCompleted",
      "loadingProgress",
      "streamSessionId",
      "runtimeErrors",
      "prevErrorSig",
      "pendingSceneLoad",
      "pendingSceneRef",
      "isChangingScene",
      "anchorDeltaMap",
      "audioElements",
      "physicsContacts",
      "physicsContactKeys",
      "physicsContactMap",
      "physicsContactGrace",
    ]) {
      expect(emptyBody).toContain(`${field}:`);
    }

    // Verify useScriptRunner.clearCompileCache clears compile cache, script tasks, and stream preload tasks
    const clearStart = runnerSrc.indexOf("const clearCompileCache =");
    const clearEnd = runnerSrc.indexOf("return { runNode", clearStart);
    const clearBody = runnerSrc.slice(clearStart, clearEnd);
    expect(clearBody).toContain("compileCacheRef.current.clear()");
    expect(clearBody).toContain("scriptTasksRef.current = []");
    expect(clearBody).toContain("streamAssetTasksRef.current.clear()");

    // Ensure localStorage is never cleared by handleStopRun (strip comments first)
    const stopCodeOnly = stopBody.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    expect(stopCodeOnly).not.toContain("localStorage");
    expect(stopCodeOnly).not.toContain("clear_storage");
  });
});
