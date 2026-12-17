/**
 * END-TO-END SCRIPT TEST — Run user script sebenar & verify RESULT.
 *
 * Test ni jalankan script EXACT macam user tulis, dan check yang:
 * 1. Variables (`left`, `right`, `jump`) di-share antara event handlers
 * 2. obj_touch event fires dan trigger handler
 * 3. velocity_obj affects object position
 * 4. camera_follow updates camera target
 *
 * Bukan just "no error" — kita verify RESULT sebenar.
 */
import { describe, it, expect } from "vitest";
import {
  parseScript,
  runEvent,
  execBuiltinCall,
  type Program,
} from "@/lib/scriptEngine";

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

# Player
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
        jump = False
`;

function makeMockCtx(overrides: any = {}) {
  // MIRROR REAL EDITOR STATE — parent "Node 1" with children left/right/Jump/Player.
  // Dot notation "Node 1.left" SHOULD mean: find parent "Node 1", then child "left".
  // (Previous tests had objects literally named "Node 1.left" — that was wrong setup.)
  const node1 = {
    id: "node1",
    name: "Node 1",
    components: [],
    transform: { x: 0, y: 0, rot: 0 },
    children: [],
  };
  const player = { id: "obj1", name: "Player", components: [], transform: { x: 0, y: 0, rot: 0 }, children: [] };
  const left = { id: "obj2", name: "left", components: [], transform: { x: 0, y: 0, rot: 0 }, children: [] };
  const right = { id: "obj3", name: "right", components: [], transform: { x: 0, y: 0, rot: 0 }, children: [] };
  const jump = { id: "obj4", name: "Jump", components: [], transform: { x: 0, y: 0, rot: 0 }, children: [] };
  // Parent "Node 1" contains children.
  node1.children = [player, left, right, jump];

  const objects = [node1];
  const ctx: any = {
    globals: {
      started: false,
      _allObjectNames: ["Node 1", "Node 1.Player", "Node 1.left", "Node 1.right", "Node 1.Jump"],
      ...overrides.globals,
    },
    locals: {},
    allLocals: {},
    functions: {},
    objId: "obj1", // Player
    objects,
    velocities: [
      { id: "obj1", vx: 0, vy: 0, vrot: 0 },
      { id: "obj2", vx: 0, vy: 0, vrot: 0 },
      { id: "obj3", vx: 0, vy: 0, vrot: 0 },
      { id: "obj4", vx: 0, vy: 0, vrot: 0 },
    ],
    camera: {
      x: 0, y: 0, targetId: null, smooth: 0,
      offsetX: 0, offsetY: 0, deadzone: 0,
      limitXMin: null, limitXMax: null,
      limitYMin: null, limitYMax: null,
      zoom: 1,
    },
    cameraShake: { intensity: 0, until: 0 },
    globalRAM: {},
    typewriters: {},
    debugVars: {},
    storagePrefix: "test_",
    assets: [],
    animationClips: [],
    scenes: [],
    activeLocale: "en",
    localization: {},
    runtimeErrors: [],
    log: (msg: string, type?: string) => {
      if (type === "error") console.error("[ctx.log]", msg);
      else console.log("[ctx.log]", msg);
    },
    ...overrides,
  };
  return ctx;
}

describe("END-TO-END USER SCRIPT TEST", () => {
  let program: Program;

  it("parses script tanpa error", () => {
    program = parseScript(USER_SCRIPT);
    console.log("Parsed events:", program.map((e) => e.event));
    expect(program.length).toBeGreaterThan(0);

    // Verify semua events ada
    const events = program.map((e) => e.event);
    expect(events).toContain("event_run");
    expect(events).toContain("event_tick");
    expect(events.filter((e) => e === "event_obj_touch").length).toBe(6);
  });

  it("on run: initialize variables left/right/jump ke False", () => {
    const ctx = makeMockCtx();
    runEvent(program, "event_run", ctx);

    // Verify RESULT
    expect(ctx.globals.started).toBe(true);
    expect(ctx.globals.left).toBe(false);
    expect(ctx.globals.right).toBe(false);
    expect(ctx.globals.jump).toBe(false);
  });

  it("on obj_touch('down', 'Node 1.left') sets left=True", () => {
    const ctx = makeMockCtx();
    // Init dulu
    runEvent(program, "event_run", ctx);
    expect(ctx.globals.left).toBe(false);

    // Trigger obj_touch down on "Node 1.left"
    runEvent(program, "event_obj_touch", ctx, "down", "Node 1.left");

    // Verify RESULT
    expect(ctx.globals.left).toBe(true);
  });

  it("on obj_touch('up', 'Node 1.left') sets left=False", () => {
    const ctx = makeMockCtx();
    runEvent(program, "event_run", ctx);

    // Set left=True dulu
    runEvent(program, "event_obj_touch", ctx, "down", "Node 1.left");
    expect(ctx.globals.left).toBe(true);

    // Trigger up
    runEvent(program, "event_obj_touch", ctx, "up", "Node 1.left");

    // Verify RESULT
    expect(ctx.globals.left).toBe(false);
  });

  it("DEBUG: call camera_follow terus, tengok apa jadi", () => {
    const ctx = makeMockCtx();
    console.log("Before camera_follow - ctx.camera:", ctx.camera);
    console.log("Before - ctx.objects:", ctx.objects.map(o => ({ id: o.id, name: o.name })));

    // Call camera_follow terus via execBuiltinCall
    execBuiltinCall("camera_follow", ["Node 1.Player"], { smooth: 6 }, ctx);
    console.log("After camera_follow - ctx.camera:", ctx.camera);

    // Cuba juga velocity_obj
    execBuiltinCall("velocity_obj", ["Node 1.Player"], { vx: 300 }, ctx);
    const vel = ctx.velocities.find((v: any) => v.id === "obj1");
    console.log("After velocity_obj - player vel:", vel);

    expect(ctx.camera.targetId).toBe("obj1");
    expect(vel.vx).toBe(300);
  });

  it("DEBUG: tengok apa yang tick buat", () => {
    const ctx = makeMockCtx();
    const errors: string[] = [];
    const origLog = ctx.log;
    ctx.log = (msg: string, type?: string) => {
      if (type === "error") errors.push(msg);
      console.log(`[ctx.log ${type || "log"}]`, msg);
    };
    runEvent(program, "event_run", ctx);

    // Set right=True
    runEvent(program, "event_obj_touch", ctx, "down", "Node 1.right");
    console.log("Globals after obj_touch:", { right: ctx.globals.right, left: ctx.globals.left, jump: ctx.globals.jump });

    // Tengok tick handler
    const tickEvents = program.filter((e) => e.event === "event_tick");
    console.log("Tick events in program:", tickEvents.length);
    if (tickEvents.length > 0) {
      console.log("Tick event body length:", tickEvents[0].body.length);
      console.log("Tick body statements:", tickEvents[0].body.map((s: any) => s.kind));
    }

    // Run tick
    runEvent(program, "event_tick", ctx);

    console.log("Errors captured:", errors);
    console.log("After tick - globals:", { right: ctx.globals.right, left: ctx.globals.left, jump: ctx.globals.jump });
    console.log("After tick - camera:", ctx.camera);
    console.log("After tick - velocities:", ctx.velocities);
  });

  it("on tick: camera_follow SET camera.targetId ke Player", () => {
    const ctx = makeMockCtx();

    runEvent(program, "event_run", ctx);
    expect(ctx.camera.targetId).toBe(null);

    runEvent(program, "event_tick", ctx);

    // Verify RESULT — camera sepatutnya follow Player
    console.log("Camera after tick:", ctx.camera);
    expect(ctx.camera.targetId).toBe("obj1");
    expect(ctx.camera.smooth).toBe(6);
  });

  it("on tick: jika left=True, velocity_obj SET vx=-300", () => {
    const ctx = makeMockCtx();

    runEvent(program, "event_run", ctx);
    runEvent(program, "event_obj_touch", ctx, "down", "Node 1.left");
    expect(ctx.globals.left).toBe(true);

    runEvent(program, "event_tick", ctx);

    const playerVel = ctx.velocities.find((v: any) => v.id === "obj1");
    console.log("Player velocity (left):", playerVel);
    expect(playerVel.vx).toBe(-300);
  });

  it("on tick: jika jump=True, velocity_obj SET vy=-500 dan jump reset ke False", () => {
    const ctx = makeMockCtx();

    runEvent(program, "event_run", ctx);
    runEvent(program, "event_obj_touch", ctx, "down", "Node 1.Jump");
    expect(ctx.globals.jump).toBe(true);

    runEvent(program, "event_tick", ctx);

    const playerVel = ctx.velocities.find((v: any) => v.id === "obj1");
    console.log("Player velocity (jump):", playerVel);
    expect(playerVel.vy).toBe(-500);
    // jump sepatutnya reset ke False selepas tick
    expect(ctx.globals.jump).toBe(false);
  });

  it("on tick: jika left=right=False, velocity_obj SET vx=0", () => {
    const ctx = makeMockCtx();

    runEvent(program, "event_run", ctx);
    // Set right=True dulu, then up (release)
    runEvent(program, "event_obj_touch", ctx, "down", "Node 1.right");
    runEvent(program, "event_tick", ctx);
    const playerVel1 = ctx.velocities.find((v: any) => v.id === "obj1");
    expect(playerVel1.vx).toBe(300);

    // Release right
    runEvent(program, "event_obj_touch", ctx, "up", "Node 1.right");
    expect(ctx.globals.right).toBe(false);

    runEvent(program, "event_tick", ctx);

    const playerVel2 = ctx.velocities.find((v: any) => v.id === "obj1");
    console.log("Player velocity (idle):", playerVel2);
    expect(playerVel2.vx).toBe(0);
  });
});

// ============================================================================
// NEW TESTS: obj_touch dispatch fix + local/global keyword
// ============================================================================

describe("OBJ_TOUCH DISPATCH FIX — handler pada object LAIN fires bila button di-click", () => {
  // SCENARIO: Player script watches untuk button touches.
  // Button "Node 1.left" di-click → Player script handler `on obj_touch("down", "Node 1.left")` fires.
  // Sebelum fix: codeModeDispatch pass empty targetName → handler tak fires.
  // Selepas fix: dispatch DUA kali dengan touchedName → handler fires.

  it("handler pada Player fires bila 'Node 1.left' di-touch down", () => {
    // Script yang duduk pada PLAYER (obj.id="obj1"), watching untuk button touches.
    const script = `on obj_touch("down", "Node 1.left"):
    left = True
on obj_touch("up", "Node 1.left"):
    left = False
`;
    const ctx = makeMockCtx();
    const prog = parseScript(script);

    // Simulate click pada "Node 1.left" (obj.id="obj2")
    // runEvent akan iterate SEMUA objects, cari handler yang match targetName="Node 1.left"
    runEvent(prog, "event_obj_touch", ctx, "down", "Node 1.left");

    // Verify RESULT — variable `left` SEPATUTNYA jadi True
    expect(ctx.globals.left).toBe(true);
  });

  it("handler pada Player fires bila 'Node 1.Jump' di-touch down", () => {
    const script = `on obj_touch("down", "Node 1.Jump"):
    jump = True
`;
    const ctx = makeMockCtx();
    const prog = parseScript(script);

    runEvent(prog, "event_obj_touch", ctx, "down", "Node 1.Jump");

    expect(ctx.globals.jump).toBe(true);
  });
});

describe("PREFIX SCOPE SYNTAX (g. / l.) — the ONLY syntax", () => {
  it("l.NAME = VALUE write ke ctx.locals (per-object, shared by scripts on that object)", () => {
    const script = `on run:
    l.secret = 42
`;
    const ctx = makeMockCtx();
    const prog = parseScript(script);

    runEvent(prog, "event_run", ctx);

    // Verify RESULT — `secret` SEPATUTNYA di ctx.locals (per-object),
    // BUKAN ctx.globals (shared).
    expect(ctx.locals["secret"]).toBe(42);
    expect(ctx.globals["secret"]).toBeUndefined();
  });

  it("l.NAME READ kembali nilai yang ditulis (read/write konsisten)", () => {
    // Regression: selepas revert, `l.x = 5` + `print(l.x)` mesti konsisten —
    // kedua-duanya di ctx.locals (selepas ini pernah berpecah:
    // write ke scriptLocals tapi read dari locals).
    const script = `on run:
    l.x = 5
    l.y = l.x + 2
`;
    const ctx = makeMockCtx();
    const prog = parseScript(script);

    runEvent(prog, "event_run", ctx);

    expect(ctx.locals["x"]).toBe(5);
    expect(ctx.locals["y"]).toBe(7);
  });

  it("g.NAME = VALUE write ke ctx.globals", () => {
    const script = `on run:
    g.score = 100
`;
    const ctx = makeMockCtx();
    const prog = parseScript(script);

    runEvent(prog, "event_run", ctx);

    // Verify RESULT — `score` SEPATUTNYA di ctx.globals
    expect(ctx.globals["score"]).toBe(100);
    expect(ctx.locals["score"]).toBeUndefined();
  });

  it("g.NAME boleh di-read oleh handler lain (shared state)", () => {
    const script = `on run:
    g.movement = 0
on obj_touch("down", "Node 1.right"):
    g.movement = 300
on tick:
    velocity_obj("Node 1.Player", vx=g.movement)
`;
    const ctx = makeMockCtx();
    const prog = parseScript(script);

    // Init
    runEvent(prog, "event_run", ctx);
    expect(ctx.globals.movement).toBe(0);

    // Touch right button
    runEvent(prog, "event_obj_touch", ctx, "down", "Node 1.right");
    expect(ctx.globals.movement).toBe(300);

    // Run tick — should call velocity_obj dengan vx=300
    runEvent(prog, "event_tick", ctx);

    const playerVel = ctx.velocities.find((v: any) => v.id === "obj1");
    console.log("Player velocity (g. prefix):", playerVel);
    expect(playerVel.vx).toBe(300);
  });

  it("l.NAME persist across ticks untuk object yang sama", () => {
    const script = `on run:
    l.counter = 0
on tick:
    l.counter = l.counter + 1
`;
    const ctx = makeMockCtx();
    const prog = parseScript(script);

    runEvent(prog, "event_run", ctx);
    expect(ctx.locals["counter"]).toBe(0);

    runEvent(prog, "event_tick", ctx);
    expect(ctx.locals["counter"]).toBe(1);

    runEvent(prog, "event_tick", ctx);
    expect(ctx.locals["counter"]).toBe(2);
  });

  it("auto-scope (tanpa prefix) backward compatible — `right = False` masih jalan", () => {
    const script = `on run:
    right = False
on obj_touch("down", "Node 1.right"):
    right = True
on tick:
    if right == True:
        velocity_obj("Node 1.Player", vx=300)
`;
    const ctx = makeMockCtx();
    const prog = parseScript(script);

    runEvent(prog, "event_run", ctx);
    expect(ctx.globals.right).toBe(false);

    runEvent(prog, "event_obj_touch", ctx, "down", "Node 1.right");
    expect(ctx.globals.right).toBe(true);

    runEvent(prog, "event_tick", ctx);
    const playerVel = ctx.velocities.find((v: any) => v.id === "obj1");
    expect(playerVel.vx).toBe(300);
  });

  it("`global x = 0` (keyword dibuang) kini jadi parse error", () => {
    // Keyword syntax telah DIPADAM — parse mesti gagal supaya user tahu
    // syntax itu tidak lagi wujud (guna g.x = 0).
    const script = `on run:
    global number = 0
`;
    expect(() => parseScript(script)).toThrow();
  });
});

describe("PREFIX SCOPE ADVANCED — per-object isolation + cross-script sharing", () => {
  it("g.NAME dibaca terus oleh object lain tanpa declare (shared globals)", () => {
    // Pre-set global `right` to True (Script 1 set it).
    // Script 2 (object lain) read g.right terus — tiada declare diperlukan.
    const script = `on tick:
    if g.right == True:
        g.right = False
`;
    const ctx = makeMockCtx();
    ctx.globals.right = true;  // pre-existing global dari Script 1
    const prog = parseScript(script);

    runEvent(prog, "event_tick", ctx);

    // After tick: `if g.right == True` was true → `g.right = False` ran.
    expect(ctx.globals.right).toBe(false);
  });

  it("PER-OBJECT ISOLATION: Script 2's `l.left` doesn't see Script 1's `l.left`", () => {
    // Simulate two scripts on different objects.
    // Script 1 (on Player): l.left = True → ctx1.locals
    // Script 2 (on Button): l.left — should NOT see Script 1's left (different object).

    // Script 1 sets local left = True.
    const script1 = `on run:
    l.left = True
`;
    const ctx1 = makeMockCtx();
    ctx1.objId = "obj1"; // Player
    const prog1 = parseScript(script1);
    runEvent(prog1, "event_run", ctx1);
    expect(ctx1.locals["left"]).toBe(true);

    // Script 2 reads l.left — should be undefined, NOT true.
    const script2 = `on run:
    if l.left == True:
        l.left = False
`;
    const ctx2 = makeMockCtx();
    ctx2.objId = "obj2"; // Button (different object, different locals)
    const prog2 = parseScript(script2);
    runEvent(prog2, "event_run", ctx2);

    // Verify — Script 2's `l.left` should be undefined (not True from Script 1).
    expect(ctx2.locals["left"]).toBeUndefined();
    // The `if l.left == True` should NOT have matched → left stays undefined.
  });

  it("USER'S EXACT EXAMPLE (prefix syntax): Script 1 + Script 2 with g.right + l.left", () => {
    // === SCRIPT 1 (on Player) ===
    const script1 = `g.right = False
if g.right == True:
    g.right = False
l.left = True
if l.left == False:
    if g.right == False:
        l.left = False
`;
    const ctx1 = makeMockCtx();
    ctx1.objId = "obj1";
    // Script 1 runs at top-level (not in event) — parse as __init__
    const prog1 = parseScript(script1);
    // Run the __init__ event (top-level statements)
    const initEvent1 = prog1.find((e: any) => e.event === "__init__");
    if (initEvent1) runEvent(prog1, "__init__", ctx1);

    // Verify Script 1 state:
    expect(ctx1.globals.right).toBe(false);  // g.right = False
    expect(ctx1.locals.left).toBe(true);      // l.left = True
    // `if g.right == True` was false → right stays False
    // `if l.left == False` was false → left stays True

    // === SCRIPT 2 (on Button) ===
    const script2 = `if g.right == True:
    g.right = False
`;
    const ctx2 = makeMockCtx();
    // CRITICAL: ctx2 SHARES globals with ctx1 (same globals object).
    ctx2.globals = ctx1.globals;
    ctx2.objId = "obj2";
    const prog2 = parseScript(script2);
    const initEvent2 = prog2.find((e: any) => e.event === "__init__");
    if (initEvent2) runEvent(prog2, "__init__", ctx2);

    // Verify Script 2:
    // g.right reads the SHARED global — still False (preserved from Script 1).
    expect(ctx2.globals.right).toBe(false);
    // Verify Script 1's local is STILL true (not affected by Script 2).
    expect(ctx1.locals.left).toBe(true);
  });

  it("CROSS-SCRIPT SHARING (user's pattern): g.number dikongsi antara script", () => {
    // Script 1 (on Coin): initialize + increment on tick
    const script1 = `g.number = 0
on tick:
    g.number += 1
`;
    const ctx1 = makeMockCtx();
    ctx1.objId = "obj1";
    const prog1 = parseScript(script1);
    runEvent(prog1, "__init__", ctx1);
    expect(ctx1.globals.number).toBe(0);

    // Tick fires → number becomes 1
    runEvent(prog1, "event_tick", ctx1);
    expect(ctx1.globals.number).toBe(1);

    // Script 2 (on Debug object) — shares the same globals object at runtime:
    const script2 = `on tick:
    print_debug("number: ", g.number)
`;
    const ctx2 = makeMockCtx();
    ctx2.globals = ctx1.globals; // same shared globals
    ctx2.objId = "obj2";
    const prog2 = parseScript(script2);
    runEvent(prog2, "event_tick", ctx2); // should NOT crash; reads g.number = 1
    expect(ctx2.globals.number).toBe(1);
  });
});
