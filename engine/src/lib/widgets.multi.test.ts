/**
 * Multi-instance widget tests: verifies that two Joysticks (or two Bars)
 * get DIFFERENT variable prefixes and don't fight over the same globals.
 */
import { describe, expect, it, vi } from "vitest";
import { parseScript, runEvent, extractFunctions, type Ctx } from "./scriptEngine";
import { createJoystickWidget, createBarWidget, buildJoystickScript, buildBarScript, nextWidgetPrefix } from "./widgets";

function makeJoyCtx(joy: any) {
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
  } as Ctx;
}

describe("multi-instance Joystick prefix", () => {
  it("nextWidgetPrefix returns joy, joy2, joy3 ...", () => {
    expect(nextWidgetPrefix([], "Joystick", "joy")).toBe("joy");
    expect(nextWidgetPrefix(["Joystick"], "Joystick", "joy")).toBe("joy2");
    expect(nextWidgetPrefix(["Joystick", "Joystick2"], "Joystick", "joy")).toBe("joy3");
    // Non-matching names don't count.
    expect(nextWidgetPrefix(["Cube", "Bar"], "Joystick", "joy")).toBe("joy");
  });

  it("two joysticks get different prefixes and don't share globals", () => {
    // Simulate adding 2 joysticks to the same parent. The FIRST one sees an
    // empty sibling list (gets prefix "joy"); the SECOND one sees ["Joystick"]
    // (gets prefix "joy2").
    const joy1 = createJoystickWidget([], (p) => `${p}_1`, (p, _n) => p);
    const joy2 = createJoystickWidget(["Joystick"], (p) => `${p}_2`, (p, _n) => p);

    // joy1 should use prefix "joy", joy2 should use prefix "joy2".
    const code1 = joy1.children[1].components.find((c: any) => c.type === "script").code;
    const code2 = joy2.children[1].components.find((c: any) => c.type === "script").code;
    expect(code1).toContain("g.joy_x");
    expect(code1).not.toContain("g.joy2_x");
    expect(code2).toContain("g.joy2_x");
    expect(code2).not.toContain("g.joy_x");

    // Parse both — confirm no syntax errors after substitution.
    expect(() => parseScript(code1)).not.toThrow();
    expect(() => parseScript(code2)).not.toThrow();
  });

  it("populates joy_mag, joy_ang, joy_deg on touch move (default prefix)", () => {
    const joy = createJoystickWidget(["existing"], (p) => `${p}_1`, (p) => p);
    joy.transform.x = 100;
    joy.transform.y = 50;
    const ctx = makeJoyCtx(joy);
    const code = joy.children[1].components.find((c: any) => c.type === "script").code;
    const program = parseScript(code);
    runEvent(program, "event_run", ctx);

    // touch down at center-right (dx=30, dy=0) → mag = 0.5, ang = 0, deg = 0
    (ctx.globals as any).touchdown_x = 130;
    (ctx.globals as any).touchdown_y = 50;
    (ctx.globals as any).last_touch_x = 130;
    (ctx.globals as any).last_touch_y = 50;
    runEvent(program, "event_screen_touch", ctx, "down");
    expect((ctx.globals as any).joy_x).toBeCloseTo(0.5, 3);
    expect((ctx.globals as any).joy_mag).toBeCloseTo(0.5, 3);
    expect((ctx.globals as any).joy_ang).toBeCloseTo(0, 3);
    expect((ctx.globals as any).joy_deg).toBeCloseTo(0, 3);

    // drag straight down (dx=0, dy=60 → clamped to radius 60, mag=1, ang=pi/2, deg=90)
    (ctx.globals as any).last_touch_x = 100;
    (ctx.globals as any).last_touch_y = 1000;
    runEvent(program, "event_screen_touch", ctx, "move");
    expect((ctx.globals as any).joy_y).toBeCloseTo(1, 3);
    expect((ctx.globals as any).joy_mag).toBeCloseTo(1, 3);
    expect((ctx.globals as any).joy_ang).toBeCloseTo(Math.PI / 2, 3);
    expect((ctx.globals as any).joy_deg).toBeCloseTo(90, 1);

    // release → mag, ang, deg all zero
    runEvent(program, "event_screen_touch", ctx, "up");
    expect((ctx.globals as any).joy_mag).toBe(0);
    expect((ctx.globals as any).joy_ang).toBe(0);
    expect((ctx.globals as any).joy_deg).toBe(0);
  });

  it("two joysticks in the same world can be controlled independently", () => {
    // Two joysticks at different positions, with different prefixes.
    // joy1: empty siblings → prefix "joy"; joy2: ["Joystick"] → prefix "joy2".
    const joy1 = createJoystickWidget([], (p) => `${p}_a`, (p, _n) => p);
    joy1.transform.x = 100;
    joy1.transform.y = 50;
    const joy2 = createJoystickWidget(["Joystick"], (p) => `${p}_b`, (p, _n) => p);
    joy2.transform.x = 500;
    joy2.transform.y = 50;

    // Build a shared globals object that both scripts will read/write.
    const globals: any = {};
    const ctx1 = { ...makeJoyCtx(joy1), globals } as any;
    const ctx2 = { ...makeJoyCtx(joy2), globals } as any;

    const code1 = joy1.children[1].components.find((c: any) => c.type === "script").code;
    const code2 = joy2.children[1].components.find((c: any) => c.type === "script").code;
    const prog1 = parseScript(code1);
    const prog2 = parseScript(code2);

    runEvent(prog1, "event_run", ctx1);
    runEvent(prog2, "event_run", ctx2);

    // Touch joy1 at (130, 50) → joy_x = 0.5, joy2_x should NOT be set.
    globals.touchdown_x = 130;
    globals.touchdown_y = 50;
    globals.last_touch_x = 130;
    globals.last_touch_y = 50;
    runEvent(prog1, "event_screen_touch", ctx1, "down");
    expect(globals.joy_x).toBeCloseTo(0.5, 3);
    expect(globals.joy2_x).toBe(0); // untouched by joy1

    // Touch joy2 at (530, 50): dx = 30, radius = 60 → joy2_x = 0.5.
    globals.touchdown_x = 530;
    globals.touchdown_y = 50;
    globals.last_touch_x = 530;
    globals.last_touch_y = 50;
    runEvent(prog2, "event_screen_touch", ctx2, "down");
    expect(globals.joy2_x).toBeCloseTo(0.5, 3);
    expect(globals.joy_x).toBeCloseTo(0.5, 3); // unchanged

    // Release joy1 → joy_x = 0, joy2_x unchanged.
    runEvent(prog1, "event_screen_touch", ctx1, "up");
    expect(globals.joy_x).toBe(0);
    expect(globals.joy2_x).toBeCloseTo(0.5, 3);
  });
});

describe("multi-instance Bar prefix", () => {
  it("nextWidgetPrefix returns bar, bar2, bar3 ...", () => {
    expect(nextWidgetPrefix([], "Bar", "bar")).toBe("bar");
    expect(nextWidgetPrefix(["Bar"], "Bar", "bar")).toBe("bar2");
    expect(nextWidgetPrefix(["Bar", "Bar2"], "Bar", "bar")).toBe("bar3");
  });

  it("two bars get different prefixes and don't share globals", () => {
    // bar1: empty siblings → prefix "bar"; bar2: ["Bar"] → prefix "bar2".
    const bar1 = createBarWidget([], (p) => `${p}_1`, (p, _n) => p);
    const bar2 = createBarWidget(["Bar"], (p) => `${p}_2`, (p, _n) => p);
    const code1 = bar1.children[1].components.find((c: any) => c.type === "script").code;
    const code2 = bar2.children[1].components.find((c: any) => c.type === "script").code;
    expect(code1).toContain("g.bar_val");
    expect(code1).not.toContain("g.bar2_val");
    expect(code2).toContain("g.bar2_val");
    expect(code2).not.toContain("g.bar_val");
    expect(() => parseScript(code1)).not.toThrow();
    expect(() => parseScript(code2)).not.toThrow();
  });

  it("two bars can show different values independently", () => {
    // bar1: empty siblings → prefix "bar"; bar2: ["Bar"] → prefix "bar2".
    const bar1 = createBarWidget([], (p) => `${p}_1`, (p, _n) => p);
    const bar2 = createBarWidget(["Bar"], (p) => `${p}_2`, (p, _n) => p);
    const globals: any = {};
    const ctx1 = { ...makeJoyCtx(bar1), globals } as any;
    const ctx2 = { ...makeJoyCtx(bar2), globals } as any;
    const code1 = bar1.children[1].components.find((c: any) => c.type === "script").code;
    const code2 = bar2.children[1].components.find((c: any) => c.type === "script").code;
    const prog1 = parseScript(code1);
    const prog2 = parseScript(code2);
    (ctx1 as any).functions = extractFunctions(prog1);
    (ctx2 as any).functions = extractFunctions(prog2);

    runEvent(prog1, "event_run", ctx1);
    runEvent(prog2, "event_run", ctx2);

    // Set bar1 to 50% (val=50), bar2 to 25% (val=25).
    globals.bar_val = 50;
    globals.bar2_val = 25;
    runEvent(prog1, "event_tick", ctx1);
    runEvent(prog2, "event_tick", ctx2);

    const fill1 = bar1.children[0].children[0];
    const fill2 = bar2.children[0].children[0];
    expect(fill1.transform.x).toBeCloseTo(-100, 3); // 50% → -100
    expect(fill2.transform.x).toBeCloseTo(-150, 3); // 25% → -150
  });
});

describe("multi-touch: per-finger tracking", () => {
  it("two joysticks track independent fingers simultaneously", () => {
    // Two joysticks, each captures its OWN touch_id. Moving finger 2 must NOT
    // affect joystick 1, and lifting finger 2 must NOT release joystick 1.
    const joy1 = createJoystickWidget([], (p) => `${p}_a`, (p, _n) => p);
    joy1.transform.x = 100;
    joy1.transform.y = 50;
    const joy2 = createJoystickWidget(["Joystick"], (p) => `${p}_b`, (p, _n) => p);
    joy2.transform.x = 500;
    joy2.transform.y = 50;

    const globals: any = {};
    const ctx1 = { ...makeJoyCtx(joy1), globals } as any;
    const ctx2 = { ...makeJoyCtx(joy2), globals } as any;

    const code1 = joy1.children[1].components.find((c: any) => c.type === "script").code;
    const code2 = joy2.children[1].components.find((c: any) => c.type === "script").code;
    const prog1 = parseScript(code1);
    const prog2 = parseScript(code2);

    runEvent(prog1, "event_run", ctx1);
    runEvent(prog2, "event_run", ctx2);

    // Finger 1 (touch_id=1) lands on joy1 at (130, 50): dx=30 → joy_x = 0.5
    globals._touches = { 1: { x: 130, y: 50 } };
    globals.touch_id = 1;
    globals.touchdown_x = 130;
    globals.touchdown_y = 50;
    runEvent(prog1, "event_screen_touch", ctx1, "down");
    expect(globals.joy_on).toBe(true);
    expect(globals.joy_tid).toBe(1);
    expect(globals.joy_x).toBeCloseTo(0.5, 3);

    // Finger 2 (touch_id=2) lands on joy2 at (530, 50): dx=30 → joy2_x = 0.5
    globals._touches = { 1: { x: 130, y: 50 }, 2: { x: 530, y: 50 } };
    globals.touch_id = 2;
    globals.touchdown_x = 530;
    globals.touchdown_y = 50;
    runEvent(prog2, "event_screen_touch", ctx2, "down");
    expect(globals.joy2_on).toBe(true);
    expect(globals.joy2_tid).toBe(2);
    expect(globals.joy2_x).toBeCloseTo(0.5, 3);
    // joy1 must still be active and unchanged.
    expect(globals.joy_on).toBe(true);
    expect(globals.joy_tid).toBe(1);
    expect(globals.joy_x).toBeCloseTo(0.5, 3);

    // Finger 2 moves far right (touch_id=2): joy2 should update to x=1, joy1 unchanged.
    globals._touches = { 1: { x: 130, y: 50 }, 2: { x: 5000, y: 50 } };
    globals.touch_id = 2;
    runEvent(prog1, "event_screen_touch", ctx1, "move"); // joy1's move handler — should skip (touch_id mismatch)
    runEvent(prog2, "event_screen_touch", ctx2, "move"); // joy2's move handler — should update
    expect(globals.joy2_x).toBeCloseTo(1, 3);
    expect(globals.joy_x).toBeCloseTo(0.5, 3); // joy1 unchanged

    // Finger 1 moves far right (touch_id=1): joy1 should update to x=1, joy2 unchanged.
    globals._touches = { 1: { x: 5000, y: 50 }, 2: { x: 5000, y: 50 } };
    globals.touch_id = 1;
    runEvent(prog2, "event_screen_touch", ctx2, "move"); // joy2's move handler — should skip
    runEvent(prog1, "event_screen_touch", ctx1, "move"); // joy1's move handler — should update
    expect(globals.joy_x).toBeCloseTo(1, 3);
    expect(globals.joy2_x).toBeCloseTo(1, 3); // joy2 unchanged (was already 1)

    // Finger 2 lifts (touch_id=2): joy2 should release, joy1 should stay active.
    globals.touch_id = 2;
    delete globals._touches[2];
    runEvent(prog1, "event_screen_touch", ctx1, "up"); // joy1's up — should skip
    runEvent(prog2, "event_screen_touch", ctx2, "up"); // joy2's up — should release
    expect(globals.joy2_on).toBe(false);
    expect(globals.joy2_tid).toBe(0);
    expect(globals.joy2_x).toBe(0);
    expect(globals.joy_on).toBe(true); // joy1 STILL active
    expect(globals.joy_tid).toBe(1);
    expect(globals.joy_x).toBeCloseTo(1, 3); // joy1 unchanged
  });

  it("legacy single-touch mode (no touch_id set) still works", () => {
    // Older engines that don't populate g.touch_id or g._touches must still
    // work — the per-finger guard is skipped when joy_tid is 0/undefined.
    const joy = createJoystickWidget([], (p) => `${p}_1`, (p) => p);
    joy.transform.x = 100;
    joy.transform.y = 50;
    const ctx = makeJoyCtx(joy);
    const code = joy.children[1].components.find((c: any) => c.type === "script").code;
    const program = parseScript(code);
    runEvent(program, "event_run", ctx);

    // Touch down (no touch_id, no _touches — legacy).
    (ctx.globals as any).touchdown_x = 130;
    (ctx.globals as any).touchdown_y = 50;
    (ctx.globals as any).last_touch_x = 130;
    (ctx.globals as any).last_touch_y = 50;
    runEvent(program, "event_screen_touch", ctx, "down");
    expect((ctx.globals as any).joy_on).toBe(true);

    // Move far right (legacy): knob should clamp to +60, joy_x = 1.
    (ctx.globals as any).last_touch_x = 1000;
    (ctx.globals as any).last_touch_y = 50;
    runEvent(program, "event_screen_touch", ctx, "move");
    const knob = (ctx.objects as any)[0].children[0];
    expect(knob.transform.x).toBeCloseTo(60, 5);
    expect((ctx.globals as any).joy_x).toBeCloseTo(1, 5);
  });
});

describe("buildJoystickScript / buildBarScript helper functions", () => {
  it("substitutes the placeholder into real Python identifiers", () => {
    const joyL = buildJoystickScript("joyL");
    expect(joyL).toContain("g.joyL_x");
    expect(joyL).not.toContain("JOYV");
    expect(joyL).not.toContain("g.joy_x");

    const barHP = buildBarScript("hp");
    expect(barHP).toContain("g.hp_val");
    expect(barHP).not.toContain("BARV");
    expect(barHP).not.toContain("g.bar_val");
  });
});
