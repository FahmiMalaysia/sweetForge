/**
 * Tests for self-context positional-arg API fixes (Section 2 of audit).
 *
 * These verify that the user's natural syntax works without kwargs:
 *   velocity(100)           → SET self vx=100
 *   position(100, 200)       → SET self x=100, y=200
 *   scale(2)                 → SET self sX=sY=2 (uniform)
 *   rotation(45)             → SET self rot=45
 *   opacity(0.5)             → SET self opacity=0.5
 *   color("red")             → SET self color (when no obj named "red")
 *   text("Hello")            → SET self text (when no obj named "Hello")
 *   transform(100, 200, 45)  → SET self x, y, rot
 *
 * And that getters default to SELF when no arg is given:
 *   get_position_x()         → return self.transform.x
 *   get_velocity_x()         → return self's vx
 *
 * Also: Python `==` semantic for boolean-vs-number.
 */
import { describe, expect, it, vi } from "vitest";
import { execBuiltinCall, parseScript, runEvent, type Ctx } from "./scriptEngine";

function makeContext(): Ctx {
  return {
    globals: {},
    locals: {},
    objects: [
      {
        id: "self",
        name: "Self",
        transform: { x: 0, y: 0, sX: 50, sY: 50, rot: 0, opacity: 1 },
        color: "#fff",
        components: [],
        children: [],
      } as any,
      {
        id: "player",
        name: "Player",
        transform: { x: 100, y: 200, sX: 1, sY: 1, rot: 0, opacity: 1 },
        color: "#00ff00",
        components: [{ type: "sprite", color: "#00ff00" }],
        children: [],
      } as any,
    ],
    velocities: [],
    objId: "self",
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

describe("SELF-CONTEXT POSITIONAL-ARG API FIXES", () => {
  it("velocity(100) sets self vx=100 (positional shorthand)", () => {
    const ctx = makeContext();
    execBuiltinCall("velocity", [100], {}, ctx);
    const vel = ctx.velocities.find((v: any) => v.id === "self");
    expect(vel).toBeDefined();
    expect(vel!.vx).toBe(100);
    expect(vel!.vy).toBe(0);
  });

  it("velocity(100, 200) sets self vx=100, vy=200 (positional shorthand)", () => {
    const ctx = makeContext();
    execBuiltinCall("velocity", [100, 200], {}, ctx);
    const vel = ctx.velocities.find((v: any) => v.id === "self");
    expect(vel!.vx).toBe(100);
    expect(vel!.vy).toBe(200);
  });

  it("velocity(100, 200, 5) sets self vx, vy, vrot (positional shorthand)", () => {
    const ctx = makeContext();
    execBuiltinCall("velocity", [100, 200, 5], {}, ctx);
    const vel = ctx.velocities.find((v: any) => v.id === "self");
    expect(vel!.vx).toBe(100);
    expect(vel!.vy).toBe(200);
    expect(vel!.vrot).toBe(5);
  });

  it("velocity(vx=100) kwarg form still works (backward compat)", () => {
    const ctx = makeContext();
    execBuiltinCall("velocity", [], { vx: 100 }, ctx);
    const vel = ctx.velocities.find((v: any) => v.id === "self");
    expect(vel!.vx).toBe(100);
  });

  it("velocity('vx') getter returns self's vx (backward compat)", () => {
    const ctx = makeContext();
    ctx.velocities.push({ id: "self", vx: 42, vy: 0, vrot: 0 });
    const result = execBuiltinCall("velocity", ["vx"], {}, ctx);
    expect(result).toBe(42);
  });

  it("velocity() no-arg getter returns self's {vx, vy, vrot}", () => {
    const ctx = makeContext();
    ctx.velocities.push({ id: "self", vx: 10, vy: 20, vrot: 30 });
    const result = execBuiltinCall("velocity", [], {}, ctx);
    expect(result).toEqual({ vx: 10, vy: 20, vrot: 30 });
  });

  it("position(100, 200) sets self x=100, y=200 (positional shorthand)", () => {
    const ctx = makeContext();
    execBuiltinCall("position", [100, 200], {}, ctx);
    const self = ctx.objects.find((o: any) => o.id === "self") as any;
    expect(self.transform.x).toBe(100);
    expect(self.transform.y).toBe(200);
  });

  it("position(100) sets only self x=100 (y unchanged)", () => {
    const ctx = makeContext();
    execBuiltinCall("position", [100], {}, ctx);
    const self = ctx.objects.find((o: any) => o.id === "self") as any;
    expect(self.transform.x).toBe(100);
    expect(self.transform.y).toBe(0); // unchanged
  });

  it("position() no-arg returns self {x, y}", () => {
    const ctx = makeContext();
    const self = ctx.objects.find((o: any) => o.id === "self") as any;
    self.transform.x = 42;
    self.transform.y = 99;
    const result = execBuiltinCall("position", [], {}, ctx);
    expect(result).toEqual({ x: 42, y: 99 });
  });

  it("position('Player') getter still works (backward compat)", () => {
    const ctx = makeContext();
    const result = execBuiltinCall("position", ["Player"], {}, ctx);
    expect(result).toEqual({ x: 100, y: 200 });
  });

  it("position_obj('Player', 50, 60) sets Player x=50, y=60 (positional shorthand)", () => {
    const ctx = makeContext();
    execBuiltinCall("position_obj", ["Player", 50, 60], {}, ctx);
    const player = ctx.objects.find((o: any) => o.id === "player") as any;
    expect(player.transform.x).toBe(50);
    expect(player.transform.y).toBe(60);
  });

  it("scale(2) sets self sX=sY=2 (uniform positional)", () => {
    const ctx = makeContext();
    execBuiltinCall("scale", [2], {}, ctx);
    const self = ctx.objects.find((o: any) => o.id === "self") as any;
    expect(self.transform.sX).toBe(2);
    expect(self.transform.sY).toBe(2);
  });

  it("scale(2, 3) sets self sX=2, sY=3 (per-axis positional)", () => {
    const ctx = makeContext();
    execBuiltinCall("scale", [2, 3], {}, ctx);
    const self = ctx.objects.find((o: any) => o.id === "self") as any;
    expect(self.transform.sX).toBe(2);
    expect(self.transform.sY).toBe(3);
  });

  it("rotation(45) sets self rot=45 (positional shorthand)", () => {
    const ctx = makeContext();
    execBuiltinCall("rotation", [45], {}, ctx);
    const self = ctx.objects.find((o: any) => o.id === "self") as any;
    expect(self.transform.rot).toBe(45);
  });

  it("opacity(0.5) sets self opacity=0.5 (positional shorthand)", () => {
    const ctx = makeContext();
    execBuiltinCall("opacity", [0.5], {}, ctx);
    const self = ctx.objects.find((o: any) => o.id === "self") as any;
    expect(self.transform.opacity).toBe(0.5);
  });

  it("opacity(1.5) clamps to 1 (positional shorthand with clamp)", () => {
    const ctx = makeContext();
    execBuiltinCall("opacity", [1.5], {}, ctx);
    const self = ctx.objects.find((o: any) => o.id === "self") as any;
    expect(self.transform.opacity).toBe(1);
  });

  it("color('red') sets self color (when no obj named 'red' exists)", () => {
    const ctx = makeContext();
    execBuiltinCall("color", ["red"], {}, ctx);
    const self = ctx.objects.find((o: any) => o.id === "self") as any;
    expect(self.color).toBe("red");
  });

  it("color('#ff0000') sets self color (hex)", () => {
    const ctx = makeContext();
    execBuiltinCall("color", ["#ff0000"], {}, ctx);
    const self = ctx.objects.find((o: any) => o.id === "self") as any;
    expect(self.color).toBe("#ff0000");
  });

  it("color('Player') still gets Player's color (backward compat)", () => {
    const ctx = makeContext();
    const result = execBuiltinCall("color", ["Player"], {}, ctx);
    expect(result).toBe("#00ff00");
  });

  it("text('Hello') sets self text (creates text component if missing)", () => {
    const ctx = makeContext();
    execBuiltinCall("text", ["Hello"], {}, ctx);
    const self = ctx.objects.find((o: any) => o.id === "self") as any;
    const textComp = self.components.find((c: any) => c.type === "text");
    expect(textComp).toBeDefined();
    expect(textComp.text).toBe("Hello");
  });

  it("transform(100, 200) sets self x=100, y=200 (positional shorthand)", () => {
    const ctx = makeContext();
    execBuiltinCall("transform", [100, 200], {}, ctx);
    const self = ctx.objects.find((o: any) => o.id === "self") as any;
    expect(self.transform.x).toBe(100);
    expect(self.transform.y).toBe(200);
  });

  it("transform(100, 200, 45) sets self x, y, rot", () => {
    const ctx = makeContext();
    execBuiltinCall("transform", [100, 200, 45], {}, ctx);
    const self = ctx.objects.find((o: any) => o.id === "self") as any;
    expect(self.transform.x).toBe(100);
    expect(self.transform.y).toBe(200);
    expect(self.transform.rot).toBe(45);
  });

  it("transform(scale=2) kwarg form still works (backward compat)", () => {
    const ctx = makeContext();
    execBuiltinCall("transform", [], { scale: 2 }, ctx);
    const self = ctx.objects.find((o: any) => o.id === "self") as any;
    expect(self.transform.sX).toBe(2);
    expect(self.transform.sY).toBe(2);
  });
});

describe("GETTER APIs DEFAULT TO SELF", () => {
  it("get_position_x() returns self.transform.x (no arg)", () => {
    const ctx = makeContext();
    const self = ctx.objects.find((o: any) => o.id === "self") as any;
    self.transform.x = 42;
    const result = execBuiltinCall("get_position_x", [], {}, ctx);
    expect(result).toBe(42);
  });

  it("get_position_x('Player') still returns Player's x (backward compat)", () => {
    const ctx = makeContext();
    const result = execBuiltinCall("get_position_x", ["Player"], {}, ctx);
    expect(result).toBe(100);
  });

  it("get_velocity_x() returns self's vx (no arg)", () => {
    const ctx = makeContext();
    ctx.velocities.push({ id: "self", vx: 77, vy: 0, vrot: 0 });
    const result = execBuiltinCall("get_velocity_x", [], {}, ctx);
    expect(result).toBe(77);
  });

  it("get_color() returns self's color (no arg)", () => {
    const ctx = makeContext();
    const self = ctx.objects.find((o: any) => o.id === "self") as any;
    self.color = "#abcdef";
    const result = execBuiltinCall("get_color", [], {}, ctx);
    expect(result).toBe("#abcdef");
  });

  it("get_opacity() returns self's opacity (no arg)", () => {
    const ctx = makeContext();
    const self = ctx.objects.find((o: any) => o.id === "self") as any;
    self.transform.opacity = 0.7;
    const result = execBuiltinCall("get_opacity", [], {}, ctx);
    expect(result).toBe(0.7);
  });

  it("get_rotation() returns self's rot (no arg)", () => {
    const ctx = makeContext();
    const self = ctx.objects.find((o: any) => o.id === "self") as any;
    self.transform.rot = 33;
    const result = execBuiltinCall("get_rotation", [], {}, ctx);
    expect(result).toBe(33);
  });

  it("get_name() returns self's name (no arg)", () => {
    const ctx = makeContext();
    const result = execBuiltinCall("get_name", [], {}, ctx);
    expect(result).toBe("Self");
  });

  it("get_id() returns self's id (no arg)", () => {
    const ctx = makeContext();
    const result = execBuiltinCall("get_id", [], {}, ctx);
    expect(result).toBe("self");
  });

  it("has_component('rigidbody') checks self (single arg)", () => {
    const ctx = makeContext();
    const self = ctx.objects.find((o: any) => o.id === "self") as any;
    self.components = [{ type: "rigidbody" }];
    const result = execBuiltinCall("has_component", ["rigidbody"], {}, ctx);
    expect(result).toBe(true);
  });

  it("has_component('Player', 'sprite') still works (two args)", () => {
    const ctx = makeContext();
    const result = execBuiltinCall("has_component", ["Player", "sprite"], {}, ctx);
    expect(result).toBe(true);
  });
});

describe("PYTHON ==/!= SEMANTICS (boolean vs number)", () => {
  it("1 == True evaluates to True (Python semantic)", () => {
    const ctx = makeContext();
    runEvent(parseScript("on run:\n    g.r = (1 == True)"), "event_run", ctx);
    expect((ctx.globals as any).r).toBe(true);
  });

  it("0 == False evaluates to True (Python semantic)", () => {
    const ctx = makeContext();
    runEvent(parseScript("on run:\n    g.r = (0 == False)"), "event_run", ctx);
    expect((ctx.globals as any).r).toBe(true);
  });

  it("True == 1 evaluates to True (Python semantic)", () => {
    const ctx = makeContext();
    runEvent(parseScript("on run:\n    g.r = (True == 1)"), "event_run", ctx);
    expect((ctx.globals as any).r).toBe(true);
  });

  it("g.flag = True; if g.flag == True: still works (the user's Pokok script pattern)", () => {
    const ctx = makeContext();
    runEvent(parseScript("on run:\n    g.flag = True\n    g.hit = False\n    if g.flag == True and g.hit == False:\n        g.matched = True"), "event_run", ctx);
    expect((ctx.globals as any).matched).toBe(true);
  });

  it("'1' == 1 stays False (no string coercion)", () => {
    const ctx = makeContext();
    runEvent(parseScript("on run:\n    g.r = ('1' == 1)"), "event_run", ctx);
    expect((ctx.globals as any).r).toBe(false);
  });

  it("1 != True evaluates to False (Python semantic)", () => {
    const ctx = makeContext();
    runEvent(parseScript("on run:\n    g.r = (1 != True)"), "event_run", ctx);
    expect((ctx.globals as any).r).toBe(false);
  });
});

describe("SELF-CONTEXT APPLY_FORCE / APPLY_TORQUE / SET_RIGIDBODY / SET_COLLISION", () => {
  it("set_collision('box', width=50, height=50) sets self (NEW self-context)", () => {
    const ctx = makeContext();
    // No object named "box" exists, so first arg is treated as collType.
    execBuiltinCall("set_collision", ["box"], { width: 50, height: 50 }, ctx);
    const self = ctx.objects.find((o: any) => o.id === "self") as any;
    const coll = self.components.find((c: any) => c.type === "collision");
    expect(coll).toBeDefined();
    expect(coll.collisionType).toBe("box");
    expect(coll.width).toBe(50);
    expect(coll.height).toBe(50);
  });

  it("set_collision('Player', 'circle', width=50) still works (backward compat)", () => {
    const ctx = makeContext();
    execBuiltinCall("set_collision", ["Player", "circle"], { width: 50 }, ctx);
    const player = ctx.objects.find((o: any) => o.id === "player") as any;
    const coll = player.components.find((c: any) => c.type === "collision");
    expect(coll).toBeDefined();
    expect(coll.collisionType).toBe("circle");
    expect(coll.width).toBe(50);
  });

  it("set_rigidbody(mass=2) sets self (NEW self-context)", () => {
    const ctx = makeContext();
    execBuiltinCall("set_rigidbody", [], { mass: 2 }, ctx);
    const self = ctx.objects.find((o: any) => o.id === "self") as any;
    const rb = self.components.find((c: any) => c.type === "rigidbody");
    expect(rb).toBeDefined();
    expect(rb.mass).toBe(2);
  });

  it("set_rigidbody('Player', mass=3) still works (backward compat)", () => {
    const ctx = makeContext();
    execBuiltinCall("set_rigidbody", ["Player"], { mass: 3 }, ctx);
    const player = ctx.objects.find((o: any) => o.id === "player") as any;
    const rb = player.components.find((c: any) => c.type === "rigidbody");
    expect(rb).toBeDefined();
    expect(rb.mass).toBe(3);
  });
});
