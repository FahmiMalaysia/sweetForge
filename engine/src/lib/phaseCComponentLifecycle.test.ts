// @vitest-environment happy-dom
/**
 * Phase B Review Fixes + Phase C Component Lifecycle API Test Suite:
 *  - world() & world_obj() restored (self, target, axis scalar, rotated orbit, TW/BC parity)
 *  - Export runtime UI DOM reuse across repeated render() frames (no lost focus, no spurious focus/blur)
 *  - add_component / remove_component / has_component (uniform 2-arg)
 *  - All 6 attachable types incl. wheel; invalid type & duplicate rejection
 *  - Safe handling of "script" component
 *  - Auto-add collision when adding rigidbody
 *  - Wheel joint cleanup on remove_component("...", "wheel")
 *  - Real Box2D syncBodies / body creation & destruction on add/remove rigidbody & collision
 *  - Tree-walker vs bytecode VM parity
 *  - Editor project state remains unmutated after Run lifecycle mutations
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { execBuiltinCall, parseScript, runEvent, type Ctx } from "./scriptEngine";
import { compileProgram, runBytecodeEvent } from "./bytecode";
import { SCRIPT_FUNCTIONS } from "./scriptApiRegistry";
import { buildBlockPalette } from "./scriptBlocks";
import { createUIControlObject } from "./objectFactories";
import { StandaloneGame } from "@/export-runtime/entry";
import { initBox2DForTests } from "./box2dNodeLoader";
import {
  hasPhysicsBody,
  hasWheelJoint,
  requestWheelJoint,
  resetPhysicsWorld,
  stepPhysicsWorld,
} from "./physicsWorld";

beforeAll(async () => {
  await initBox2DForTests();
});

function makeCtx(objects: any[], extra: Partial<Ctx> = {}): Ctx {
  return {
    globals: { _allObjectNames: objects.map((o) => o.name), world_gravity: 1500 } as Record<string, any>,
    locals: {} as Record<string, any>,
    objects,
    velocities: [] as any[],
    camera: { x: 0, y: 0, targetId: null, smooth: 0 },
    globalRAM: {},
    storagePrefix: "phaseC:",
    assets: [],
    animationClips: [],
    scenes: [{ id: "s1", name: "Main" }],
    _activeSceneId: "s1",
    loadSceneTarget: null,
    localization: null,
    activeLocale: "en",
    setLocale: (l: string) => l,
    translate: (k: string, f?: string) => f ?? k,
    waitUntil: 0,
    functions: {},
    typewriters: {},
    streamSceneQueue: [],
    loadingProgress: {},
    streamCompleted: [],
    createdIds: [],
    runtimeErrors: [],
    audioElements: {},
    setCameraShake: () => {},
    log: vi.fn(),
    playSound: vi.fn(),
    stopSound: vi.fn(),
    pauseSound: vi.fn(),
    resumeSound: vi.fn(),
    setVolume: vi.fn(),
    loopSound: vi.fn(),
    _allObjectNames: objects.map((o) => o.name),
    _allSoundNames: [],
    cameraShake: { intensity: 0, until: 0 },
    objId: objects[0]?.id || "",
    ...extra,
  } as any;
}

function makePlainObj(id: string, name: string, extra: Record<string, any> = {}) {
  return {
    id,
    name,
    type: "object",
    transform: { x: 0, y: 0, sX: 64, sY: 48, rot: 0, opacity: 1, z: 0, ui: false, anchor: "free", visible: true },
    color: "#ffffff",
    components: [],
    children: [],
    ...extra,
  };
}

describe("Phase B Review — restored world() / world_obj()", () => {
  it("exposes world and world_obj in registry & block palette", () => {
    const names = new Set(SCRIPT_FUNCTIONS.map((f) => f.name));
    expect(names.has("world")).toBe(true);
    expect(names.has("world_obj")).toBe(true);
    const paletteCodes = buildBlockPalette().map((b) => b.code);
    expect(paletteCodes.some((c) => /^world\(/.test(c))).toBe(true);
    expect(paletteCodes.some((c) => /^world_obj\(/.test(c))).toBe(true);
  });

  it("computes rotated parent orbit world transform in both tree-walker and bytecode VM", () => {
    const script = [
      "on run:",
      '    g.w_self = world()',
      '    g.w_child = world_obj("Child")',
      '    g.wx = world_obj("Child", "wx")',
      '    g.wy = world_obj("Child", "wy")',
      '    g.wrot = world_obj("Child", "wrot")',
      '    g.wx_short = world("Child", "x")',
    ].join("\n");
    const ast = parseScript(script);
    const compiled = compileProgram(ast);

    const run = (vm: "tw" | "bc") => {
      const child = {
        ...makePlainObj("child1", "Child"),
        parentId: "parent1",
        transform: { x: 10, y: 20, sX: 10, sY: 10, rot: 15, opacity: 1, z: 0, ui: false, anchor: "free", visible: true },
      };
      const parent = {
        ...makePlainObj("parent1", "Parent"),
        transform: { x: 100, y: 50, sX: 10, sY: 10, rot: 90, opacity: 1, z: 0, ui: false, anchor: "free", visible: true },
        children: [child],
      };
      const ctx = makeCtx([parent], { objId: "parent1" });
      if (vm === "tw") runEvent(ast, "event_run", ctx);
      else runBytecodeEvent(compiled, "event_run", ctx, undefined, undefined, execBuiltinCall);
      return ctx.globals;
    };

    const tw = run("tw");
    const bc = run("bc");
    // parent(100,50,90°) + R(90°)(10,20) = (80, 60, 105°)
    expect(tw.w_self).toEqual({ x: 100, y: 50, rot: 90 });
    expect(tw.w_child.x).toBeCloseTo(80, 6);
    expect(tw.w_child.y).toBeCloseTo(60, 6);
    expect(tw.w_child.rot).toBe(105);
    expect(tw.wx).toBeCloseTo(80, 6);
    expect(tw.wy).toBeCloseTo(60, 6);
    expect(tw.wrot).toBe(105);
    expect(tw.wx_short).toBeCloseTo(80, 6);
    expect(bc).toEqual(tw);
  });
});

describe("Phase B Review — export-runtime UI DOM reuse across repeated render() frames", () => {
  it("preserves focused input element and prevents spurious ui_focus/ui_blur events on re-render", () => {
    const inputObj = createUIControlObject("text_input", 0, [], []);
    inputObj.id = "in1";
    inputObj.name = "NameInput";
    inputObj.uiControl!.value = "abc";
    const ctrl = {
      ...inputObj,
      components: [
        {
          id: "in1-sc",
          type: "script",
          useCode: true,
          code: [
            "on ui_focus:",
            "    g.focus_count = g.focus_count + 1",
            "on ui_blur:",
            "    g.blur_count = g.blur_count + 1",
            "on ui_change:",
            "    g.change_val = g.ui_event_value",
          ].join("\n"),
        },
      ],
      children: [],
    };
    const project = {
      id: "p-dom",
      name: "DomReuseTest",
      assets: [],
      animationClips: [],
      activeSceneId: "s1",
      scenes: [{ id: "s1", name: "Main", objects: [ctrl] }],
    };
    const root = document.createElement("div");
    root.id = "app";
    document.body.appendChild(root);
    const game = new StandaloneGame({ format: "applet-engine-game-package", version: 1, engineSchemaVersion: 1, project } as any, root);
    game.start();
    (game as any).state.globals.focus_count = 0;
    (game as any).state.globals.blur_count = 0;

    const inputBefore = root.querySelector("input.sweetforge-ui-input") as HTMLInputElement;
    expect(inputBefore).not.toBeNull();
    inputBefore.focus();
    expect(document.activeElement).toBe(inputBefore);
    expect((game as any).state.globals.focus_count).toBe(1);
    expect((game as any).state.globals.blur_count).toBe(0);

    // Simulate multiple animation-frame renders while focused & typing
    (game as any).render();
    (game as any).render();
    inputBefore.value = "abcdef";
    inputBefore.dispatchEvent(new Event("input"));
    (game as any).render();

    const inputAfter = root.querySelector("input.sweetforge-ui-input") as HTMLInputElement;
    expect(inputAfter).toBe(inputBefore);
    expect(document.activeElement).toBe(inputBefore);
    expect(inputAfter.value).toBe("abcdef");
    expect((game as any).state.globals.focus_count).toBe(1);
    expect((game as any).state.globals.blur_count).toBe(0);
    expect((game as any).state.globals.change_val).toBe("abcdef");

    // Genuine blur triggers ui_blur once
    inputAfter.blur();
    expect((game as any).state.globals.blur_count).toBe(1);

    game.stop();
    root.remove();
  });
});

describe("Phase C — Component Lifecycle API", () => {
  it("add_component supports all 6 attachable types with schema-validated kwargs", () => {
    const obj = makePlainObj("hero1", "Hero");
    const ctx = makeCtx([obj]);

    expect(execBuiltinCall("add_component", ["Hero", "sprite"], { color: "#ff0000" }, ctx)).toBe(true);
    expect(execBuiltinCall("add_component", ["Hero", "text"], { text: "Hi", fontSize: 22 }, ctx)).toBe(true);
    expect(execBuiltinCall("add_component", ["Hero", "animation"], { fps: 24, loop: false }, ctx)).toBe(true);
    expect(execBuiltinCall("add_component", ["Hero", "wheel"], { stiffness: 11, damping: 0.9 }, ctx)).toBe(true);
    expect(execBuiltinCall("add_component", ["Hero", "rigidbody"], { mass: 4.5, restitution: 0.4 }, ctx)).toBe(true);

    // rigidbody auto-adds collision matching transform sX/sY (64x48)
    expect(execBuiltinCall("has_component", ["Hero", "sprite"], {}, ctx)).toBe(true);
    expect(execBuiltinCall("has_component", ["Hero", "text"], {}, ctx)).toBe(true);
    expect(execBuiltinCall("has_component", ["Hero", "animation"], {}, ctx)).toBe(true);
    expect(execBuiltinCall("has_component", ["Hero", "wheel"], {}, ctx)).toBe(true);
    expect(execBuiltinCall("has_component", ["Hero", "rigidbody"], {}, ctx)).toBe(true);
    expect(execBuiltinCall("has_component", ["Hero", "collision"], {}, ctx)).toBe(true);

    const coll = obj.components.find((c: any) => c.type === "collision") as any;
    expect(coll.width).toBe(64);
    expect(coll.height).toBe(48);
    expect((obj.components.find((c: any) => c.type === "sprite") as any).color).toBe("#ff0000");
    expect((obj.components.find((c: any) => c.type === "rigidbody") as any).mass).toBe(4.5);
    expect((obj.components.find((c: any) => c.type === "wheel") as any).stiffness).toBe(11);
  });

  it("rejects invalid types, duplicates, and script component mutation safely", () => {
    const obj = makePlainObj("hero1", "Hero", {
      components: [{ id: "sc1", type: "script", code: "on run:\n    pass", useCode: true }],
    });
    const ctx = makeCtx([obj]);

    // Invalid component type
    expect(execBuiltinCall("add_component", ["Hero", "magic_aura"], {}, ctx)).toBe(false);
    expect(execBuiltinCall("remove_component", ["Hero", "magic_aura"], {}, ctx)).toBe(false);
    expect(execBuiltinCall("has_component", ["Hero", "magic_aura"], {}, ctx)).toBe(false);

    // Script component rejected safely (no compile/mutation claim, original script intact)
    expect(execBuiltinCall("add_component", ["Hero", "script"], { code: "evil()" }, ctx)).toBe(false);
    expect(execBuiltinCall("remove_component", ["Hero", "script"], {}, ctx)).toBe(false);
    expect(execBuiltinCall("has_component", ["Hero", "script"], {}, ctx)).toBe(true);
    expect((obj.components[0] as any).code).toBe("on run:\n    pass");

    // Duplicate prevention
    expect(execBuiltinCall("add_component", ["Hero", "sprite"], {}, ctx)).toBe(true);
    expect(execBuiltinCall("add_component", ["Hero", "sprite"], {}, ctx)).toBe(false);
    expect(obj.components.filter((c: any) => c.type === "sprite").length).toBe(1);
    expect(ctx.runtimeErrors!.length).toBeGreaterThanOrEqual(5);
  });

  it("has_component enforces uniform 2-arg signature and resolves by name, ID, and relative refs", () => {
    const child = {
      ...makePlainObj("child1", "Child", { components: [{ id: "sp1", type: "sprite", color: "#fff" }] }),
      parentId: "parent1",
    };
    const parent = makePlainObj("parent1", "Parent", {
      components: [{ id: "wh1", type: "wheel", targetId: "car" }],
      children: [child],
    });
    const ctx = makeCtx([parent], { objId: "child1" });

    expect(execBuiltinCall("has_component", ["Child", "sprite"], {}, ctx)).toBe(true);
    expect(execBuiltinCall("has_component", ["child1", "sprite"], {}, ctx)).toBe(true);
    expect(execBuiltinCall("has_component", ["parent", "wheel"], {}, ctx)).toBe(true);
    expect(execBuiltinCall("has_component", ["parent1", "wheel"], {}, ctx)).toBe(true);
    expect(execBuiltinCall("has_component", ["sprite"], {}, ctx)).toBe(false); // 1-arg rejected
  });

  it("removes components cleanly, clears wheel joint, and syncs real Box2D bodies", () => {
    resetPhysicsWorld();
    const car = makePlainObj("car1", "Car", {
      components: [
        { id: "rb_c", type: "rigidbody", bodyType: "static", sensorType: "solid", gravity: 0, mass: 1 },
        { id: "col_c", type: "collision", collisionType: "box", width: 80, height: 24, offsetX: 0, offsetY: 0 },
      ],
    });
    const tire = makePlainObj("tire1", "Tire", {
      transform: { x: 0, y: 40, sX: 20, sY: 20, rot: 0, opacity: 1, z: 0, ui: false, anchor: "free", visible: true },
    });
    const ctx = makeCtx([car, tire]);

    // Step once to initialize Box2D world with car
    stepPhysicsWorld([car, tire], [], 1 / 60, 1500);
    expect(hasPhysicsBody("car1")).toBe(true);
    expect(hasPhysicsBody("tire1")).toBe(false);

    // Add rigidbody to tire -> auto-adds collision & syncPhysicsBodies creates live Box2D body immediately
    expect(execBuiltinCall("add_component", ["Tire", "rigidbody"], { mass: 1, gravity: 1 }, ctx)).toBe(true);
    expect(hasPhysicsBody("tire1")).toBe(true);
    const startY = tire.transform.y;
    for (let i = 0; i < 10; i++) stepPhysicsWorld([car, tire], ctx.velocities, 1 / 60, 1500);
    expect(tire.transform.y).toBeGreaterThan(startY); // falls under gravity!

    // Add wheel + request live wheel joint, then remove wheel -> clears joint immediately
    expect(execBuiltinCall("add_component", ["Tire", "wheel"], { targetId: "car1" }, ctx)).toBe(true);
    requestWheelJoint("tire1", "car1", { stiffness: 4, damping: 0.6 });
    expect(hasWheelJoint("tire1")).toBe(true);
    expect(execBuiltinCall("remove_component", ["Tire", "wheel"], {}, ctx)).toBe(true);
    expect(hasWheelJoint("tire1")).toBe(false);
    expect(execBuiltinCall("has_component", ["Tire", "wheel"], {}, ctx)).toBe(false);

    // Remove rigidbody + collision -> syncPhysicsBodies destroys Box2D body immediately
    expect(execBuiltinCall("remove_component", ["Tire", "rigidbody"], {}, ctx)).toBe(true);
    expect(execBuiltinCall("remove_component", ["Tire", "collision"], {}, ctx)).toBe(true);
    expect(hasPhysicsBody("tire1")).toBe(false);
    expect(Array.isArray(tire.components)).toBe(true);
    expect(tire.components).toHaveLength(0);

    // Remove non-existent component returns false
    expect(execBuiltinCall("remove_component", ["Tire", "sprite"], {}, ctx)).toBe(false);
  });

  it("maintains tree-walker vs bytecode VM parity for all 3 lifecycle functions", () => {
    const code = [
      "on run:",
      '    g.a1 = add_component("Hero", "text", text="Ready")',
      '    g.a_dup = add_component("Hero", "text")',
      '    g.h1 = has_component("Hero", "text")',
      '    g.a_bad = add_component("Hero", "script")',
      '    g.r1 = remove_component("Hero", "text")',
      '    g.h2 = has_component("Hero", "text")',
    ].join("\n");
    const ast = parseScript(code);
    const compiled = compileProgram(ast);

    const run = (vm: "tw" | "bc") => {
      const hero = makePlainObj("hero1", "Hero");
      const ctx = makeCtx([hero]);
      if (vm === "tw") runEvent(ast, "event_run", ctx);
      else runBytecodeEvent(compiled, "event_run", ctx, undefined, undefined, execBuiltinCall);
      return { globals: ctx.globals, comps: hero.components.length };
    };

    const expected = {
      globals: { a1: true, a_dup: false, h1: true, a_bad: false, r1: true, h2: false },
      comps: 0,
    };
    expect(run("tw")).toMatchObject(expected);
    expect(run("bc")).toMatchObject(expected);
  });

  it("does not mutate editor project objects when lifecycle APIs run inside StandaloneGame", () => {
    const authoredObj = makePlainObj("box1", "Box", {
      components: [
        {
          id: "b-sc",
          type: "script",
          useCode: true,
          code: [
            "on run:",
            '    add_component("Box", "sprite", color="#00ff00")',
            '    add_component("Box", "rigidbody", mass=2)',
          ].join("\n"),
        },
      ],
    });
    const project = {
      id: "p-iso",
      name: "IsolationTest",
      assets: [],
      animationClips: [],
      activeSceneId: "s1",
      scenes: [{ id: "s1", name: "Main", objects: [authoredObj] }],
    };
    const snapshotBefore = JSON.stringify(project);
    const root = document.createElement("div");
    root.id = "app";
    document.body.appendChild(root);
    const game = new StandaloneGame({ format: "applet-engine-game-package", version: 1, engineSchemaVersion: 1, project } as any, root);
    game.start();

    const runtimeBox = (game as any).state.objects.find((o: any) => o.id === "box1");
    expect(runtimeBox.components.some((c: any) => c.type === "sprite")).toBe(true);
    expect(runtimeBox.components.some((c: any) => c.type === "rigidbody")).toBe(true);
    expect(runtimeBox.components.some((c: any) => c.type === "collision")).toBe(true);

    // Authored editor project remains strictly untouched
    expect(JSON.stringify(project)).toBe(snapshotBefore);

    game.stop();
    root.remove();
  });
});
