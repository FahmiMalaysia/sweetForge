// @vitest-environment happy-dom
/**
 * Phase B Comprehensive Test Suite:
 *  - 14 unified schema-backed API families (self, target, by_id, getter snapshot)
 *  - All 16 merged text fields
 *  - Positional text / text_obj shorthands without breaking kwargs mode
 *  - Aliases, enums, bounds validation
 *  - readOnly & scriptVisible: false rejection
 *  - ui_value / set_ui_value + get_property / set_property
 *  - Tree-walker vs bytecode VM parity
 *  - Legacy API absence from registry, palette, and runtime dispatcher
 *  - Retained operational APIs still work
 *  - 4 UI events (ui_change, ui_submit, ui_focus, ui_blur — bare & named)
 *    across tree-walker, bytecode VM, UIControlView, RunPreview/useScriptRunner wiring,
 *    and real StandaloneGame exported runtime DOM interactions
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { parseScript, runEvent, execBuiltinCall, type Ctx } from "./scriptEngine";
import { compileProgram, runBytecodeEvent } from "./bytecode";
import { SCRIPT_EVENTS, SCRIPT_FUNCTIONS } from "./scriptApiRegistry";
import { buildBlockPalette } from "./scriptBlocks";
import { createUIControlObject } from "./objectFactories";
import { UIControlView } from "@/app/components/UIControlView";
import { StandaloneGame } from "@/export-runtime/entry";

function makeCtx(objects: any[], extra: Partial<Ctx> = {}): Ctx {
  return {
    globals: { _allObjectNames: objects.map((o) => o.name) } as Record<string, any>,
    locals: {} as Record<string, any>,
    objects,
    velocities: [] as any[],
    camera: { x: 0, y: 0, targetId: null, smooth: 0 },
    globalRAM: {} as Record<string, any>,
    storagePrefix: "phaseB:",
    assets: [
      { id: "a1", name: "hero.png", url: "data:image/png;base64,HERO" },
      { id: "a2", name: "tiles.png", url: "data:image/png;base64,TILES" },
    ],
    animationClips: [{ id: "clip_run", name: "run", loop: true, fps: 12 }],
    scenes: [{ id: "s1", name: "Main" }],
    _activeSceneId: "s1",
    loadSceneTarget: null,
    localization: { defaultLocale: "en", locales: ["en"], entries: { greet: { en: "Hello!" } } } as any,
    activeLocale: "en",
    setLocale: (l: string) => l,
    translate: (k: string, f?: string) => (k === "greet" ? "Hello!" : (f ?? k)),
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

function makeRichObjects() {
  const input = createUIControlObject("text_input", 0, [], []);
  input.id = "ui1";
  input.name = "Username";
  input.uiControl!.value = "initial";
  const hero = {
    id: "hero1",
    name: "Hero",
    type: "object",
    tags: ["player"],
    color: "#112233",
    transform: { x: 10, y: 20, sX: 60, sY: 80, rot: 0, opacity: 1, z: 1, ui: false, anchor: "free", visible: true },
    clip: { shape: "rect", inset: { t: 0, r: 0, b: 0, l: 0, radius: 0 }, points: [] },
    grid: { columns: 2, cellW: 32, cellH: 32, gapX: 4, gapY: 4, align: "start", repeat: 1 },
    tilemap: { assetUrl: "", tileW: 16, tileH: 16, cellW: 16, cellH: 16, chunks: {}, rev: 1 },
    parallax: { factorX: 0.5, factorY: 0.25 },
    scroll: { x: 0, y: 0, contentW: 400, contentH: 400, direction: "both", dragScroll: true, scrollbar: "auto" },
    components: [
      { id: "sp1", type: "sprite", color: "#ffffff", assetUrl: "data:image/png;base64,OLD", frameRect: { x: 0, y: 0, w: 8, h: 8 }, tint: false, stretch: false, tile: false, tileScale: 1, tileOffsetX: 0, tileOffsetY: 0 },
      { id: "rb1", type: "rigidbody", bodyType: "dynamic", sensorType: "solid", gravity: 1, mass: 1, freezeRotation: false, friction: 0.3, restitution: 0.1 },
      { id: "col1", type: "collision", collisionType: "box", width: 50, height: 50, offsetX: 0, offsetY: 0, layer: 1, mask: 65535 },
      { id: "txt1", type: "text", text: "Start", fontSize: 16, color: "#ffffff", fontFamily: "Arial", shadow: false, outlineWidth: 0, outlineColor: "#000000", align: "left", valign: "top", wrap: "wrap", lineHeight: 1.2, letterSpacing: 0, bbcode: false, visibleChars: -1, opacity: 1, translationKey: "" },
      { id: "an1", type: "animation", clipId: "clip_run", frames: [], fps: 12, playing: false, autoplay: false, loop: true, speed: 1 },
      { id: "wh1", type: "wheel", targetId: "car", stiffness: 5, damping: 1, travel: 10, collide: false, axisX: 0, axisY: 1, travelMin: -10, travelMax: 10, moveX: false, moveY: true, travelMinX: -5, travelMaxX: 5 },
    ],
    uiControl: input.uiControl,
    children: [],
  };
  const other = {
    id: "other2",
    name: "Score",
    type: "object",
    tags: [],
    color: "#abcdef",
    transform: { x: 500, y: 500, sX: 100, sY: 40, rot: 0, opacity: 1, z: 2, ui: true, anchor: "free", visible: true },
    clip: { shape: "rect", inset: { t: 0, r: 0, b: 0, l: 0, radius: 0 }, points: [] },
    grid: { columns: 3, cellW: 40, cellH: 40, gapX: 2, gapY: 2, align: "start", repeat: 1 },
    tilemap: { assetUrl: "", tileW: 16, tileH: 16, cellW: 16, cellH: 16, chunks: {}, rev: 1 },
    parallax: { factorX: 1, factorY: 1 },
    scroll: { x: 0, y: 0, contentW: 300, contentH: 300, direction: "both", dragScroll: false, scrollbar: "auto" },
    components: [
      { id: "sp2", type: "sprite", color: "#00ff00" },
      { id: "rb2", type: "rigidbody", bodyType: "dynamic", sensorType: "solid", gravity: 1, mass: 2, freezeRotation: false, friction: 0.4, restitution: 0.2 },
      { id: "col2", type: "collision", collisionType: "box", width: 40, height: 40, offsetX: 0, offsetY: 0, layer: 1, mask: 65535 },
      { id: "txt2", type: "text", text: "0", fontSize: 18, color: "#ffffff", fontFamily: "Arial", shadow: false, outlineWidth: 0, outlineColor: "#000000", align: "center", valign: "middle", wrap: "nowrap", lineHeight: 1.2, letterSpacing: 0, bbcode: false, visibleChars: -1, opacity: 1, translationKey: "" },
      { id: "an2", type: "animation", clipId: "", frames: [], fps: 10, playing: false, autoplay: false, loop: false, speed: 1 },
      { id: "wh2", type: "wheel", targetId: "", stiffness: 4, damping: 1, travel: 8, collide: false, axisX: 0, axisY: 1, travelMin: -8, travelMax: 8, moveX: false, moveY: true, travelMinX: -4, travelMaxX: 4 },
    ],
    uiControl: { ...input.uiControl!, value: "score_init" },
    children: [],
  };
  return { hero, other };
}

describe("Phase B — 14 unified API families (self, _obj, _obj_by_id, snapshot)", () => {
  const cases: Array<{ fn: string; kwargs: Record<string, any>; checkKey: string; expected: any }> = [
    { fn: "object", kwargs: { color: "#ff00ff" }, checkKey: "color", expected: "#ff00ff" },
    { fn: "transform", kwargs: { x: 123, y: 456, rot: 30, opacity: 0.5 }, checkKey: "x", expected: 123 },
    { fn: "sprite", kwargs: { color: "#123456", tint: true, assetUrl: "hero.png" }, checkKey: "color", expected: "#123456" },
    { fn: "rigidbody", kwargs: { mass: 7.5, bodyType: "kinematic", restitution: 0.6 }, checkKey: "mass", expected: 7.5 },
    { fn: "collision", kwargs: { collisionType: "circle", layer: 3, mask: 5 }, checkKey: "collisionType", expected: "circle" },
    { fn: "text", kwargs: { text: "Updated", fontSize: 24 }, checkKey: "text", expected: "Updated" },
    { fn: "animation", kwargs: { fps: 24, loop: false, speed: 1.5 }, checkKey: "fps", expected: 24 },
    { fn: "wheel", kwargs: { stiffness: 12, damping: 2, moveX: true, travelMaxX: 15 }, checkKey: "stiffness", expected: 12 },
    { fn: "ui_control", kwargs: { placeholder: "Enter name", disabled: true }, checkKey: "placeholder", expected: "Enter name" },
    { fn: "clip", kwargs: { clipShape: "polygon" }, checkKey: "clipShape", expected: "polygon" },
    { fn: "grid", kwargs: { columns: 5, gapX: 10 }, checkKey: "columns", expected: 5 },
    { fn: "tilemap", kwargs: { tileW: 32, tileH: 32 }, checkKey: "tileW", expected: 32 },
    { fn: "parallax", kwargs: { factorX: 0.2, factorY: 0.8 }, checkKey: "factorX", expected: 0.2 },
    { fn: "scroll", kwargs: { x: 50, y: 75, dragScroll: false }, checkKey: "x", expected: 50 },
  ];

  it("executes all 14 families across self, _obj, _obj_by_id and returns snapshot dict", () => {
    for (const c of cases) {
      const { hero, other } = makeRichObjects();
      const ctx = makeCtx([hero, other]);
      // self set + snapshot
      execBuiltinCall(c.fn, [], c.kwargs, ctx);
      const selfSnap = execBuiltinCall(c.fn, [], {}, ctx);
      expect(selfSnap, `${c.fn}() snapshot`).toBeTruthy();
      expect(selfSnap[c.checkKey], `${c.fn}().${c.checkKey}`).toBe(c.expected);
      // target _obj set + snapshot
      execBuiltinCall(`${c.fn}_obj`, ["Score"], c.kwargs, ctx);
      const objSnap = execBuiltinCall(`${c.fn}_obj`, ["Score"], {}, ctx);
      expect(objSnap[c.checkKey], `${c.fn}_obj().${c.checkKey}`).toBe(c.expected);
      // target _obj_by_id set + snapshot (fresh object set)
      const fresh = makeRichObjects();
      const ctx2 = makeCtx([fresh.hero, fresh.other]);
      execBuiltinCall(`${c.fn}_obj_by_id`, ["other2"], c.kwargs, ctx2);
      const idSnap = execBuiltinCall(`${c.fn}_obj_by_id`, ["other2"], {}, ctx2);
      expect(idSnap[c.checkKey], `${c.fn}_obj_by_id().${c.checkKey}`).toBe(c.expected);
    }
  });

  it("clears sprite.frameRect when sprite assetUrl mutates via registry onMutate", () => {
    const { hero } = makeRichObjects();
    const ctx = makeCtx([hero]);
    expect((hero.components[0] as any).frameRect).not.toBeNull();
    execBuiltinCall("sprite", ["hero.png"], {}, ctx);
    expect((hero.components[0] as any).assetUrl).toBe("data:image/png;base64,HERO");
    expect((hero.components[0] as any).frameRect).toBeNull();
  });

  it("supports all 16 merged text fields + positional text/text_obj shorthands + kwargs mode", () => {
    const { hero, other } = makeRichObjects();
    const ctx = makeCtx([hero, other]);
    // Positional self & target shorthands
    execBuiltinCall("text", ["Hello"], {}, ctx);
    expect((hero.components.find((c) => c.type === "text") as any).text).toBe("Hello");
    execBuiltinCall("text_obj", ["Score", "100"], { color: "#ff0", fontSize: 28 }, ctx);
    const scoreText = other.components.find((c) => c.type === "text") as any;
    expect(scoreText.text).toBe("100");
    expect(scoreText.color).toBe("#ff0");
    expect(scoreText.fontSize).toBe(28);
    // Pure kwargs mode still works
    execBuiltinCall("text", [], {
      text: "Full",
      fontSize: 22,
      color: "#00ffcc",
      fontFamily: "Verdana",
      shadow: true,
      outlineWidth: 2,
      outlineColor: "#111111",
      align: "center",
      valign: "bottom",
      wrap: "nowrap",
      lineHeight: 1.8,
      letterSpacing: 3,
      bbcode: true,
      visibleChars: 2,
      opacity: 0.75,
      translationKey: "greet",
    }, ctx);
    const snap = execBuiltinCall("text", [], {}, ctx);
    expect(snap).toMatchObject({
      text: "Full",
      fontSize: 22,
      color: "#00ffcc",
      fontFamily: "Verdana",
      shadow: true,
      outlineWidth: 2,
      outlineColor: "#111111",
      align: "center",
      valign: "bottom",
      wrap: "nowrap",
      lineHeight: 1.8,
      letterSpacing: 3,
      bbcode: true,
      visibleChars: 2,
      opacity: 0.75,
      translationKey: "greet",
    });
    expect(execBuiltinCall("text_obj", ["Score"], {}, ctx).text).toBe("100");
  });

  it("validates aliases, enums, bounds, readOnly, and scriptVisible: false through registry", () => {
    const { hero } = makeRichObjects();
    const ctx = makeCtx([hero]);
    // Aliases
    execBuiltinCall("transform", [], { position_x: 77, rotation: 15, alpha: 2.5 }, ctx);
    expect(hero.transform.x).toBe(77);
    expect(hero.transform.rot).toBe(15);
    expect(hero.transform.opacity).toBe(1); // clamped by registry bounds
    execBuiltinCall("rigidbody", [], { body_type: "static" }, ctx);
    expect((hero.components.find((c) => c.type === "rigidbody") as any).bodyType).toBe("static");
    execBuiltinCall("collision", [], { shape: "polygon" }, ctx);
    expect((hero.components.find((c) => c.type === "collision") as any).collisionType).toBe("polygon");
    // Invalid enum rejected with warning
    const warnBefore = ctx.runtimeErrors!.length;
    execBuiltinCall("rigidbody", [], { bodyType: "floating_ghost" }, ctx);
    expect((hero.components.find((c) => c.type === "rigidbody") as any).bodyType).toBe("static");
    expect(ctx.runtimeErrors!.length).toBeGreaterThan(warnBefore);
    // readOnly & scriptVisible: false rejected
    const errBefore = ctx.runtimeErrors!.length;
    execBuiltinCall("object", [], { id: "hacked_id" }, ctx);
    execBuiltinCall("tilemap", [], { chunks: { fake: true } }, ctx);
    expect(hero.id).toBe("hero1");
    expect((hero.tilemap as any).chunks).toEqual({});
    expect(ctx.runtimeErrors!.length).toBeGreaterThan(errBefore);
  });

  it("ui_value, set_ui_value, get_property, and set_property work cleanly via registry", () => {
    const { hero, other } = makeRichObjects();
    const ctx = makeCtx([hero, other]);
    expect(execBuiltinCall("ui_value", [], {}, ctx)).toBe("initial");
    expect(execBuiltinCall("ui_value", ["Score"], {}, ctx)).toBe("score_init");
    expect(execBuiltinCall("set_ui_value", ["new_self"], {}, ctx)).toBe(true);
    expect(execBuiltinCall("set_ui_value", ["Score", "999"], {}, ctx)).toBe(true);
    expect(hero.uiControl!.value).toBe("new_self");
    expect(other.uiControl!.value).toBe("999");
    execBuiltinCall("set_property", ["Hero", "transform.position_x", 321], {}, ctx);
    expect(execBuiltinCall("get_property", ["Hero", "transform.x"], {}, ctx)).toBe(321);
  });
});

describe("Phase B — tree-walker vs bytecode VM parity", () => {
  it("produces identical mutations, snapshots, and ui_value results in both VMs", () => {
    const script = [
      "on run:",
      '    transform(x=88, scale=2, opacity=0.6)',
      '    text_obj("Score", "500", color="#ffff00", font_size=30)',
      '    g.tx = transform()["x"]',
      '    g.t_val = text_obj("Score")["text"]',
      '    set_ui_value("typed_ok")',
      '    g.u_val = ui_value()',
      '    set_property("Score", "transform.y", 77)',
      '    g.py = get_property("Score", "transform.y")',
    ].join("\n");
    const ast = parseScript(script);
    const compiled = compileProgram(ast);

    const tw = makeRichObjects();
    const twCtx = makeCtx([tw.hero, tw.other]);
    runEvent(ast, "event_run", twCtx);

    const bc = makeRichObjects();
    const bcCtx = makeCtx([bc.hero, bc.other]);
    runBytecodeEvent(compiled, "event_run", bcCtx, undefined, undefined, execBuiltinCall);

    expect(bcCtx.globals.tx).toBe(twCtx.globals.tx);
    expect(bcCtx.globals.t_val).toBe(twCtx.globals.t_val);
    expect(bcCtx.globals.u_val).toBe(twCtx.globals.u_val);
    expect(bcCtx.globals.py).toBe(twCtx.globals.py);
    expect(bc.hero.transform.sX).toBe(2);
    expect(bc.hero.transform.sY).toBe(2);
    expect(bc.hero.transform.opacity).toBe(0.6);
    expect(bc.other.transform.y).toBe(77);
  });
});

describe("Phase B — legacy API absence & retained operational APIs", () => {
  const removedLegacy = [
    "set_text", "set_text_obj", "set_text_obj_by_id", "set_text_visible", "set_text_color",
    "set_text_font", "set_text_size", "set_text_align", "set_text_opacity", "style_text",
    "set_sprite", "set_sprite_obj", "set_rigidbody", "set_gravity", "set_collision",
    "set_collision_layer", "get_collision_layer", "get_collision_mask", "set_wheel_limits",
    "set_opacity", "set_layer", "set_stretch", "position", "position_obj", "scale", "scale_obj",
    "rotation", "rotation_obj", "opacity", "opacity_obj", "color", "color_obj",
    "scroll_to", "create_obj", "typewriter", "typewriter_obj", "pause_typewriter",
    "resume_typewriter", "stop_typewriter", "get_position_x", "get_position_y", "get_scroll_x",
    "get_scroll_y", "get_sprite_url", "get_color", "get_opacity", "get_rotation", "get_scale_x",
    "get_scale_y", "get_z", "get_name", "get_id", "get_text", "get_text_color", "get_text_size",
    "get_text_font", "get_text_align", "get_prop", "set", "get",
  ];

  it("removes legacy APIs from scriptApiRegistry, scriptBlocks palette, and execCall", () => {
    const fnNames = new Set(SCRIPT_FUNCTIONS.map((f) => f.name));
    const paletteCodes = buildBlockPalette().map((b) => b.code);
    for (const legacy of removedLegacy) {
      expect(fnNames.has(legacy), `registry must not contain ${legacy}`).toBe(false);
      const re = new RegExp(`^${legacy}\\s*\\(`);
      expect(paletteCodes.some((c) => re.test(c)), `palette must not contain ${legacy}`).toBe(false);
    }
    const { hero } = makeRichObjects();
    const beforeX = hero.transform.x;
    const beforeText = (hero.components.find((c) => c.type === "text") as any).text;
    const ctx = makeCtx([hero]);
    execBuiltinCall("position", [999, 999], {}, ctx);
    execBuiltinCall("set_text", ["NOPE"], {}, ctx);
    execBuiltinCall("set_collision_layer", ["Hero"], { mask: 0 }, ctx);
    expect(hero.transform.x).toBe(beforeX);
    expect((hero.components.find((c) => c.type === "text") as any).text).toBe(beforeText);
    expect((hero.components.find((c) => c.type === "collision") as any).mask).toBe(65535);
  });

  it("keeps operational APIs working (anim, text_write/pause/resume/skip, velocity, wheel_joint, tr, create)", () => {
    const { hero, other } = makeRichObjects();
    const ctx = makeCtx([hero, other]);
    execBuiltinCall("play_anim", ["run"], {}, ctx);
    expect(execBuiltinCall("is_anim_playing", ["run"], {}, ctx)).toBe(true);
    execBuiltinCall("stop_anim", [], {}, ctx);
    expect(execBuiltinCall("is_anim_playing", ["run"], {}, ctx)).toBe(false);

    execBuiltinCall("text_write", ["Hello World"], { cps: 10 }, ctx);
    expect(execBuiltinCall("is_text_writing", [], {}, ctx)).toBe(true);
    execBuiltinCall("text_pause", [], {}, ctx);
    execBuiltinCall("text_resume", [], {}, ctx);
    execBuiltinCall("text_skip", [], {}, ctx);
    expect(execBuiltinCall("is_text_writing", [], {}, ctx)).toBe(false);

    execBuiltinCall("velocity", [120, -40], {}, ctx);
    expect(execBuiltinCall("get_velocity_x", [], {}, ctx)).toBe(120);
    expect(execBuiltinCall("get_velocity_y", [], {}, ctx)).toBe(-40);
    execBuiltinCall("apply_force", [10, 0], {}, ctx);
    execBuiltinCall("apply_torque", [5], {}, ctx);
    expect(execBuiltinCall("is_grounded", [], {}, ctx)).toBe(false);
    expect(execBuiltinCall("collide_with", ["Score"], {}, ctx)).toBe(false);
    expect(execBuiltinCall("tr", ["greet"], {}, ctx)).toBe("Hello!");
    execBuiltinCall("create", ["Score"], { x: 10, y: 12 }, ctx);
    expect(ctx.objects.length).toBe(3);
  });
});

describe("Phase B — 4 UI events (tree-walker, bytecode VM, UIControlView, RunPreview wiring, export runtime)", () => {
  it("registers all 4 UI events (bare + named) in SCRIPT_EVENTS", () => {
    const names = new Set(SCRIPT_EVENTS.map((e) => e.name));
    for (const ev of ["ui_change", "ui_submit", "ui_focus", "ui_blur"]) {
      expect(names.has(ev)).toBe(true);
    }
    expect(SCRIPT_EVENTS.some((e) => e.insertText === 'ui_change("control_name"):')).toBe(true);
    expect(SCRIPT_EVENTS.some((e) => e.insertText === 'ui_submit("input_name"):')).toBe(true);
    expect(SCRIPT_EVENTS.some((e) => e.insertText === 'ui_focus("input_name"):')).toBe(true);
    expect(SCRIPT_EVENTS.some((e) => e.insertText === 'ui_blur("input_name"):')).toBe(true);
  });

  it("enforces 2-pass UI event routing parity across tree-walker & bytecode VM", () => {
    const code = [
      "on ui_change:",
      "    g.direct = g.direct + 1",
      'on ui_change("Username"):',
      "    g.named = g.named + 1",
      'on ui_change("Other"):',
      "    g.wrong = g.wrong + 1",
    ].join("\n");
    const ast = parseScript(code);
    const compiled = compileProgram(ast);

    const runTwoPass = (vm: "tw" | "bc") => {
      const ctx = makeCtx([], { globals: { direct: 0, named: 0, wrong: 0 } });
      if (vm === "tw") {
        runEvent(ast, "event_ui_change", ctx, undefined, undefined); // Pass 1: direct
        runEvent(ast, "event_ui_change", ctx, "Username", "Username"); // Pass 2: broadcast
      } else {
        runBytecodeEvent(compiled, "event_ui_change", ctx, undefined, undefined, execBuiltinCall);
        runBytecodeEvent(compiled, "event_ui_change", ctx, "Username", "Username", execBuiltinCall);
      }
      return ctx.globals;
    };
    expect(runTwoPass("tw")).toEqual({ direct: 1, named: 1, wrong: 0 });
    expect(runTwoPass("bc")).toEqual({ direct: 1, named: 1, wrong: 0 });
  });

  it("UIControlView fires onChange, onSubmit, onFocus, and onBlur when interactive", () => {
    const onChange = vi.fn();
    const onSubmit = vi.fn();
    const onFocus = vi.fn();
    const onBlur = vi.fn();
    const inputObj = createUIControlObject("text_input", 0, [], []);
    const prevActEnv = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    try {
      act(() => {
        root.render(
          React.createElement(UIControlView, {
            config: inputObj.uiControl!,
            interactive: true,
            onChange,
            onSubmit,
            onFocus,
            onBlur,
          }),
        );
      });
      const input = container.querySelector("input") as HTMLInputElement;
      expect(input).not.toBeNull();
      act(() => {
        input.focus();
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
        setter.call(input, "Alice");
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
        input.blur();
      });
      expect(onFocus).toHaveBeenCalledTimes(1);
      expect(onChange).toHaveBeenCalledWith("Alice");
      expect(onSubmit).toHaveBeenCalledWith("Alice");
      expect(onBlur).toHaveBeenCalledTimes(1);
    } finally {
      act(() => root.unmount());
      container.remove();
      (globalThis as any).IS_REACT_ACT_ENVIRONMENT = prevActEnv;
    }
  });

  it("RunPreview & useScriptRunner wire all 4 UI events for root and child controls", () => {
    const runPreviewSrc = readFileSync(resolve(__dirname, "../app/components/panels/RunPreview.tsx"), "utf8");
    const runnerSrc = readFileSync(resolve(__dirname, "./useScriptRunner.ts"), "utf8");
    for (const ev of ["event_ui_change", "event_ui_submit", "event_ui_focus", "event_ui_blur"]) {
      expect(runnerSrc).toContain(`eventType === "${ev}"`);
      expect(runPreviewSrc).toContain(`"${ev}"`);
    }
    expect(runPreviewSrc).toMatch(/fireUIEvent\("event_ui_submit", obj/);
    expect(runPreviewSrc).toMatch(/fireUIEvent\("event_ui_submit", child/);
  });

  it("exported StandaloneGame runtime fires all 4 UI events from real DOM interactions", () => {
    const mkCtrl = (id: string, name: string, kind: "text_input" | "dropdown" | "toggle" | "tab") => {
      const o = createUIControlObject(kind, 0, [], []);
      o.id = id;
      o.name = name;
      o.uiControl!.options = [{ label: "A", value: "a" }, { label: "B", value: "b" }];
      o.uiControl!.value = kind === "toggle" ? false : "a";
      return {
        ...o,
        components: [
          {
            id: `${id}-sc`,
            type: "script",
            useCode: true,
            code: [
              "on ui_change:",
              `    g.${name}_chg = g.ui_event_value`,
              "on ui_submit:",
              `    g.${name}_sub = g.ui_event_value`,
              "on ui_focus:",
              `    g.${name}_foc = g.event_target_name`,
              "on ui_blur:",
              `    g.${name}_blr = g.event_target_name`,
            ].join("\n"),
          },
        ],
        children: [],
      };
    };
    const listener = {
      id: "listener",
      name: "Listener",
      transform: { x: 0, y: 0, sX: 10, sY: 10, rot: 0, opacity: 1, z: 0, ui: true, anchor: "free", visible: true },
      components: [
        {
          id: "l-sc",
          type: "script",
          useCode: true,
          code: [
            'on ui_change("UserInput"):',
            "    g.named_chg = g.ui_event_value",
            'on ui_submit("UserInput"):',
            "    g.named_sub = g.ui_event_value",
            'on ui_focus("UserInput"):',
            "    g.named_foc = g.event_target_id",
            'on ui_blur("UserInput"):',
            "    g.named_blr = g.event_target_id",
          ].join("\n"),
        },
      ],
      children: [],
    };
    const project = {
      id: "p-ui",
      name: "UITest",
      assets: [],
      animationClips: [],
      activeSceneId: "s1",
      scenes: [{ id: "s1", name: "Main", objects: [mkCtrl("in1", "UserInput", "text_input"), mkCtrl("dd1", "Choice", "dropdown"), mkCtrl("tg1", "Switch", "toggle"), mkCtrl("tb1", "Tabs", "tab"), listener] }],
    };
    const root = document.createElement("div");
    root.id = "app";
    document.body.appendChild(root);
    const game = new StandaloneGame({ format: "applet-engine-game-package", version: 1, engineSchemaVersion: 1, project } as any, root);
    game.start();

    const input = root.querySelector("input.sweetforge-ui-input") as HTMLInputElement;
    input.value = "Bob";
    input.dispatchEvent(new FocusEvent("focus"));
    input.dispatchEvent(new Event("input"));
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    input.dispatchEvent(new FocusEvent("blur"));

    const select = root.querySelector("select") as HTMLSelectElement;
    select.value = "b";
    select.dispatchEvent(new FocusEvent("focus"));
    select.dispatchEvent(new Event("change"));
    select.dispatchEvent(new FocusEvent("blur"));

    const toggleBtn = root.querySelector('button[role="switch"]') as HTMLButtonElement;
    toggleBtn.dispatchEvent(new FocusEvent("focus"));
    toggleBtn.click();
    toggleBtn.dispatchEvent(new FocusEvent("blur"));

    const tabBtns = root.querySelectorAll('button[role="tab"]');
    (tabBtns[1] as HTMLButtonElement).dispatchEvent(new FocusEvent("focus"));
    (tabBtns[1] as HTMLButtonElement).click();
    (tabBtns[1] as HTMLButtonElement).dispatchEvent(new FocusEvent("blur"));

    const g = (game as any).state.globals;
    expect(g.UserInput_chg).toBe("Bob");
    expect(g.UserInput_sub).toBe("Bob");
    expect(g.UserInput_foc).toBe("UserInput");
    expect(g.UserInput_blr).toBe("UserInput");
    expect(g.named_chg).toBe("Bob");
    expect(g.named_sub).toBe("Bob");
    expect(g.named_foc).toBe("in1");
    expect(g.named_blr).toBe("in1");
    expect(g.Choice_chg).toBe("b");
    expect(g.Choice_foc).toBe("Choice");
    expect(g.Choice_blr).toBe("Choice");
    expect(g.Switch_chg).toBe(true);
    expect(g.Switch_foc).toBe("Switch");
    expect(g.Switch_blr).toBe("Switch");
    expect(g.Tabs_chg).toBe("b");
    expect(g.Tabs_foc).toBe("Tabs");
    expect(g.Tabs_blr).toBe("Tabs");

    game.stop();
    root.remove();
  });
});
