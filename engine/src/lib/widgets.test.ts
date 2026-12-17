import { describe, expect, it, vi } from "vitest";
import { parseScript, runEvent, extractFunctions, type Ctx } from "./scriptEngine";
import { JOYSTICK_SCRIPT_CODE, createJoystickWidget, JOYSTICK_WIDGET_ASSETS, BAR_SCRIPT_CODE, createBarWidget } from "./widgets";

function makeCtx(): Ctx {
  const joy = createJoystickWidget(["existing"], (p: string) => `${p}_1`, (p: string) => p);
  // Place the joystick away from origin to exercise world coordinates.
  joy.transform.x = 100;
  joy.transform.y = 50;
  // The joystick script lives on its "Script" CHILD object (visible in the
  // hierarchy), so `self` = that child and `self.parent` = the joystick.
  const scriptObj = joy.children[1];
  return {
    globals: {},
    locals: {},
    objects: [joy],
    velocities: [],
    objId: scriptObj.id,
    camera: { x: 0, y: 0, targetId: null, smooth: 0 },
    globalRAM: {},
    storagePrefix: "test:",
    assets: [],
    scenes: [{ id: "menu", name: "Menu" }],
    loadSceneTarget: null,
    streamSceneQueue: [],
    loadingProgress: {},
    streamCompleted: [],
    waitUntil: 0,
    functions: {},
    log: vi.fn(),
    playSound: vi.fn(),
  };
}

describe("joystick widget script", () => {
  it("builds a composite tree (Joystick + Knob + VISIBLE Script object) with real PNG sprites", () => {
    const joy = createJoystickWidget([], (p: string) => `x_${p}`, (p: string) => p);
    expect(joy.type).toBeUndefined(); // cube-style (no special container type)
    expect(joy.children.length).toBe(2);
    expect(joy.children[0].name).toBe("Knob");
    // The script is a REAL child object the user can see & click in the
    // hierarchy — not a hidden component on the parent.
    expect(joy.children[1].name).toBe("Script");
    expect(joy.components.find((c: any) => c.type === "script")).toBeUndefined();
    const scriptChild = joy.children[1];
    expect(scriptChild.components.find((c: any) => c.type === "script")).toBeTruthy();
    expect(scriptChild.parentId).toBe(joy.id);
    // Both parts use the embedded PNG data URLs (transparent-background circle).
    const baseSprite = joy.components.find((c: any) => c.type === "sprite");
    const knobSprite = joy.children[0].components.find((c: any) => c.type === "sprite");
    expect(baseSprite.assetUrl).toContain("data:image/png;base64,");
    expect(knobSprite.assetUrl).toContain("data:image/png;base64,");
    expect(baseSprite.assetUrl).not.toBe(knobSprite.assetUrl);
  });

  it("widget assets have fixed ids + isWidgetAsset flag (reuse-safe)", () => {
    expect(JOYSTICK_WIDGET_ASSETS.length).toBe(2);
    expect(JOYSTICK_WIDGET_ASSETS[0].id).toBe("__widget_joystick_base");
    expect(JOYSTICK_WIDGET_ASSETS[1].id).toBe("__widget_joystick_knob");
    expect(JOYSTICK_WIDGET_ASSETS.every((a) => a.isWidgetAsset === true)).toBe(true);
    expect(JOYSTICK_WIDGET_ASSETS.every((a) => a.url.startsWith("data:image/png;base64,"))).toBe(true);
  });

  it("inits globals on run", () => {
    const ctx = makeCtx();
    const program = parseScript(JOYSTICK_SCRIPT_CODE);
    runEvent(program, "event_run", ctx);
    expect((ctx.globals as any).joy_r).toBe(60);
    expect((ctx.globals as any).joy_x).toBe(0);
  });

  it("auto-matches the touch radius to the joystick size (resize-safe)", () => {
    const ctx = makeCtx();
    const joy = (ctx.objects as any)[0];
    // Simulate the developer resizing the joystick in the editor.
    joy.transform.sX = 200;
    joy.transform.sY = 200;
    const program = parseScript(JOYSTICK_SCRIPT_CODE);
    runEvent(program, "event_run", ctx);
    // radius = self.sX / 2 → no more hardcoded 60 that breaks after resizing.
    expect((ctx.globals as any).joy_r).toBeCloseTo(100, 5);
  });

  it("drags the knob inside the circle and clamps with direction (angle follows, no freeze)", () => {
    const ctx = makeCtx();
    const program = parseScript(JOYSTICK_SCRIPT_CODE);
    runEvent(program, "event_run", ctx);

    // touch down inside (center + 30px right)
    (ctx.globals as any).touchdown_x = 130;
    (ctx.globals as any).touchdown_y = 50;
    // FIX: script now reads last_touch_x/y in move — set them too.
    (ctx.globals as any).last_touch_x = 130;
    (ctx.globals as any).last_touch_y = 50;
    runEvent(program, "event_screen_touch", ctx, "down");
    expect((ctx.globals as any).joy_on).toBe(true);

    // drag far right beyond the radius → knob clamps to +60, output = +1
    // FIX: script reads last_touch_x/y (not touchmove_x/y) for reliability.
    (ctx.globals as any).last_touch_x = 1000;
    (ctx.globals as any).last_touch_y = 50;
    runEvent(program, "event_screen_touch", ctx, "move");
    const knob = (ctx.objects as any)[0].children[0];
    expect(knob.transform.x).toBeCloseTo(60, 5);
    expect(knob.transform.y).toBeCloseTo(0, 5);
    expect((ctx.globals as any).joy_x).toBeCloseTo(1, 5);

    // drag far left → negative output (limit supports negative)
    (ctx.globals as any).last_touch_x = -1000;
    runEvent(program, "event_screen_touch", ctx, "move");
    expect((ctx.globals as any).joy_x).toBeCloseTo(-1, 5);

    // drag diagonal beyond → knob follows the angle, stays at radius
    (ctx.globals as any).last_touch_x = 1000;
    (ctx.globals as any).last_touch_y = 1000; // far down-right
    runEvent(program, "event_screen_touch", ctx, "move");
    const dx = knob.transform.x;
    const dy = knob.transform.y;
    expect(Math.hypot(dx, dy)).toBeCloseTo(60, 5); // still at the edge
    expect(dx).toBeGreaterThan(0);
    expect(dy).toBeGreaterThan(0);
    expect((ctx.globals as any).joy_x).toBeCloseTo(dx / 60, 5);
    expect((ctx.globals as any).joy_y).toBeCloseTo(dy / 60, 5);

    // release → snap back
    runEvent(program, "event_screen_touch", ctx, "up");
    expect(knob.transform.x).toBe(0);
    expect((ctx.globals as any).joy_x).toBe(0);
  });

  it("survives missing on-run init (joy_r fallback in every handler)", () => {
    const ctx = makeCtx();
    const program = parseScript(JOYSTICK_SCRIPT_CODE);
    // NOTE: no event_run fired — simulates joystick added after game start.
    (ctx.globals as any).touchdown_x = 130;
    (ctx.globals as any).touchdown_y = 50;
    (ctx.globals as any).last_touch_x = 130;
    (ctx.globals as any).last_touch_y = 50;
    runEvent(program, "event_screen_touch", ctx, "down");
    // joy_r auto-initialized inside the handler → touch inside detected.
    expect((ctx.globals as any).joy_r).toBe(60);
    expect((ctx.globals as any).joy_on).toBe(true);
  });

  it("moves knob immediately on touch-down (instant visual feedback)", () => {
    const ctx = makeCtx();
    const program = parseScript(JOYSTICK_SCRIPT_CODE);
    runEvent(program, "event_run", ctx);
    // touch down at edge of radius (60px right of center)
    (ctx.globals as any).touchdown_x = 160; // joystick at x=100, so dx=60
    (ctx.globals as any).touchdown_y = 50;
    runEvent(program, "event_screen_touch", ctx, "down");
    const knob = (ctx.objects as any)[0].children[0];
    // Knob should have moved immediately on down (not waiting for move event).
    expect(knob.transform.x).toBeCloseTo(60, 5);
    expect((ctx.globals as any).joy_x).toBeCloseTo(1, 5);
  });

  it("tick handler keeps knob synced while joy_on is True", () => {
    const ctx = makeCtx();
    const program = parseScript(JOYSTICK_SCRIPT_CODE);
    runEvent(program, "event_run", ctx);
    // touch down to activate
    (ctx.globals as any).touchdown_x = 130;
    (ctx.globals as any).touchdown_y = 50;
    (ctx.globals as any).last_touch_x = 130;
    (ctx.globals as any).last_touch_y = 50;
    runEvent(program, "event_screen_touch", ctx, "down");
    // Simulate a missed screen_touch(move) — only last_touch_x/y updates.
    (ctx.globals as any).last_touch_x = 200;
    (ctx.globals as any).last_touch_y = 50;
    // tick should pick up the new position and move the knob.
    runEvent(program, "event_tick", ctx);
    const knob = (ctx.objects as any)[0].children[0];
    // dx = 200 - 100 = 100, but clamped to joy_r=60 → knob.x = 60.
    expect(knob.transform.x).toBeCloseTo(60, 5);
    expect((ctx.globals as any).joy_x).toBeCloseTo(1, 5);
  });

  it("ignores touches outside the big circle", () => {
    const ctx = makeCtx();
    const program = parseScript(JOYSTICK_SCRIPT_CODE);
    runEvent(program, "event_run", ctx);
    (ctx.globals as any).touchdown_x = 1000; // far away
    (ctx.globals as any).touchdown_y = 1000;
    runEvent(program, "event_screen_touch", ctx, "down");
    expect((ctx.globals as any).joy_on).toBe(false);
  });
});

describe("bar widget script", () => {
  function barCtx() {
    const bar = createBarWidget([], (p: string) => `b_${p}`, (p: string) => p);
    return {
      globals: {}, locals: {}, objects: [bar], velocities: [],
      objId: bar.children[1].id, camera: { x: 0, y: 0, targetId: null, smooth: 0 },
      globalRAM: {}, storagePrefix: "t", assets: [], scenes: [{ id: "menu", name: "Menu" }],
      loadSceneTarget: null, streamSceneQueue: [], loadingProgress: {}, streamCompleted: [],
      waitUntil: 0, functions: {}, log: vi.fn(), playSound: vi.fn(),
    } as Ctx;
  }

  it("builds a Bar with a Clip + Fill child + VISIBLE Script object, and refreshes on value change", () => {
    const ctx = barCtx();
    const bar = (ctx.objects as any)[0];
    // Bar -> Clip -> Fill structure (Fill is cropped by the Clip), plus a
    // visible Script object (Bar -> Script) in the hierarchy.
    expect(bar.children.length).toBe(2);
    const clip = bar.children[0];
    expect(clip.name).toBe("Clip");
    expect(clip.type).toBe("clip");
    expect(clip.children.length).toBe(1);
    const fill = clip.children[0];
    expect(fill.name).toBe("Fill");
    // Script is a child object, not a hidden component on the parent.
    expect(bar.components.find((c: any) => c.type === "script")).toBeUndefined();
    const scriptChild = bar.children[1];
    expect(scriptChild.name).toBe("Script");
    expect(scriptChild.components.find((c: any) => c.type === "script")).toBeTruthy();
    expect(scriptChild.parentId).toBe(bar.id);

    const program = parseScript(BAR_SCRIPT_CODE);
    (ctx as any).functions = extractFunctions(program);
    runEvent(program, "event_run", ctx);
    // Full value → Fill.x = 0 (full). Fill has a FIXED width (200).
    expect(fill.transform.sX).toBeCloseTo(200, 5);
    expect(fill.transform.x).toBeCloseTo(0, 5);

    // Damage → Fill SLIDES left (fixed width): x = -200 × (1 - pct).
    (ctx.globals as any).bar_val = 50;
    runEvent(program, "event_tick", ctx);
    expect(fill.transform.sX).toBeCloseTo(200, 5); // width never changes
    expect(fill.transform.x).toBeCloseTo(-100, 5); // pct 0.5 → half out

    // Empty → Fill fully slid out (x = -200), hidden by the Clip.
    (ctx.globals as any).bar_val = 0;
    runEvent(program, "event_tick", ctx);
    expect(fill.transform.x).toBeCloseTo(-200, 5);
  });

  it("binds a named global variable (g.bar_var = 'nyawa') and follows it", () => {
    const ctx = barCtx();
    const bar = (ctx.objects as any)[0];
    const fill = bar.children[0].children[0];

    const program = parseScript(BAR_SCRIPT_CODE);
    (ctx as any).functions = extractFunctions(program);
    runEvent(program, "event_run", ctx);

    // Bind to a global named "nyawa".
    (ctx.globals as any).bar_var = "nyawa";
    (ctx.globals as any).nyawa = 25; // 25/100 = 25%
    runEvent(program, "event_tick", ctx);
    expect(fill.transform.x).toBeCloseTo(-200 * 0.75, 5); // -150

    // Update the variable → the bar follows (no bar_val involved).
    (ctx.globals as any).nyawa = 0;
    runEvent(program, "event_tick", ctx);
    expect(fill.transform.x).toBeCloseTo(-200, 5);
  });
});
