import { describe, expect, it, vi } from "vitest";
import { parseScript, runEvent, type Ctx } from "./scriptEngine";
import { createUIControlConfig } from "./objectFactories";

function makeContext(): Ctx {
  return {
    globals: {},
    locals: {},
    objects: [
      {
        id: "self",
        name: "Self",
        transform: { x: 0, y: 0, sX: 50, sY: 50, rot: 0 },
        color: "#fff",
        components: [],
        children: [],
      },
      {
        id: "player",
        name: "player",
        transform: { x: 10, y: 20, sX: 30, sY: 30, rot: 0 },
        color: "#fff",
        components: [],
        children: [],
      },
      {
        id: "btn",
        name: "btnMusic",
        transform: { x: 0, y: 0, sX: 120, sY: 40, rot: 0 },
        color: "#fff",
        components: [],
        uiControl: createUIControlConfig("toggle"),
        children: [],
      },
    ] as any,
    velocities: [],
    objId: "self",
    camera: { x: 0, y: 0, targetId: null, smooth: 0 },
    globalRAM: {},
    storagePrefix: "test:",
    assets: [{ id: "a1", name: "hero.png", url: "data:image/png;base64,AAA" }],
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

function findObj(ctx: Ctx, id: string): any {
  return (ctx.objects as any[]).find((o) => o.id === id);
}

function run(ctx: Ctx, code: string, eventName = "event_run", eventArg?: string) {
  runEvent(parseScript(code), eventName, ctx, eventArg);
}

describe("Component property families (v2.0.14)", () => {
  it("sprite() auto-creates the component and applies registry kwargs", () => {
    const ctx = makeContext();
    run(ctx, 'on run:\n    sprite(color="#ff0000", tile=True, tile_scale=3)');
    const comp = findObj(ctx, "self").components.find((c: any) => c.type === "sprite");
    expect(comp).toBeDefined();
    expect(comp.color).toBe("#ff0000");
    expect(comp.tile).toBe(true);
    expect(comp.tileScale).toBe(3);
  });

  it("sprite_obj() resolves asset names from Resources and targets other objects", () => {
    const ctx = makeContext();
    run(ctx, 'on run:\n    sprite_obj("player", image="hero.png", tint="#8cf")');
    const comp = findObj(ctx, "player").components.find((c: any) => c.type === "sprite");
    expect(comp.assetUrl).toBe("data:image/png;base64,AAA");
    expect(comp.tint).toBe("#8cf");
  });

  it("sprite typo kwarg warns with suggestion instead of silently writing junk", () => {
    const ctx = makeContext();
    run(ctx, 'on run:\n    sprite(colorr="#ff0000")');
    const comp = findObj(ctx, "self").components.find((c: any) => c.type === "sprite");
    expect(comp).toBeDefined();
    expect(comp.colorr).toBeUndefined();
    expect(ctx.log).toHaveBeenCalledWith(
      expect.stringContaining("Cadangan: 'color'"),
      expect.anything(),
    );
  });

  it("text() creates the component, sets value via alias and clears i18 key", () => {
    const ctx = makeContext();
    const self = findObj(ctx, "self");
    self.components.push({ id: "t0", type: "text", text: "Old", fontSize: 10, color: "#fff", translationKey: "menu.play" });
    run(ctx, 'on run:\n    text(value="Hello", size=24, align="center")');
    const comp = self.components.find((c: any) => c.type === "text");
    expect(comp.text).toBe("Hello");
    expect(comp.fontSize).toBe(24);
    expect(comp.align).toBe("center");
    expect(comp.translationKey).toBeUndefined();
  });

  it("text_obj() positional form targets another object", () => {
    const ctx = makeContext();
    run(ctx, 'on run:\n    text_obj("player", "Score!")');
    const comp = findObj(ctx, "player").components.find((c: any) => c.type === "text");
    expect(comp).toBeDefined();
    expect(comp.text).toBe("Score!");
  });

  it("rigidbody()/collision() auto-create with registry fields", () => {
    const ctx = makeContext();
    run(ctx, 'on run:\n    rigidbody(mass=2, restitution=0.5)\n    collision(shape="box", width=40, height=20)');
    const rb = findObj(ctx, "self").components.find((c: any) => c.type === "rigidbody");
    const col = findObj(ctx, "self").components.find((c: any) => c.type === "collision");
    expect(rb.mass).toBe(2);
    expect(rb.restitution).toBe(0.5);
    expect(col.collisionType).toBe("box");
    expect(col.width).toBe(40);
  });

  it("animation() resolves clip NAME into clipId", () => {
    const ctx = makeContext();
    (ctx as any).animationClips = [{ id: "clip_1", name: "walk" }];
    run(ctx, 'on run:\n    animation(clip="walk", loop=True)');
    const comp = findObj(ctx, "self").components.find((c: any) => c.type === "animation");
    expect(comp.clipId).toBe("clip_1");
    expect(comp.loop).toBe(true);
  });
});

describe("UI Control family (v2.0.14)", () => {
  it("ui_control_obj() writes any registry property onto the existing config", () => {
    const ctx = makeContext();
    run(ctx, 'on run:\n    ui_control_obj("btnMusic", label="GO", cornerRadius=16, accentColor="#7c6cff")');
    const ui = findObj(ctx, "btn").uiControl;
    expect(ui.label).toBe("GO");
    expect(ui.cornerRadius).toBe(16);
    expect(ui.accentColor).toBe("#7c6cff");
    expect(ui.kind).toBe("toggle"); // tidak tersentuh
  });

  it("ui_control_obj() auto-creates a default config when missing", () => {
    const ctx = makeContext();
    run(ctx, 'on run:\n    ui_control_obj("player", backgroundColor="#222222")');
    const ui = findObj(ctx, "player").uiControl;
    expect(ui).toBeDefined();
    expect(ui.backgroundColor).toBe("#222222");
    expect(ui.kind).toBe("toggle");
  });

  it("ui_value()/set_ui_value() read and write the control value", () => {
    const ctx = makeContext();
    run(ctx, 'on run:\n    g.v = ui_value("btnMusic")\n    set_ui_value("btnMusic", True)\n    g.v2 = ui_value("btnMusic")');
    expect(ctx.globals.v).toBe(false);
    expect(ctx.globals.v2).toBe(true);
  });

  it("ui events filter by control name via the event arg", () => {
    const ctx = makeContext();
    const program = parseScript(
      [
        "on ui_change(\"btnMusic\"):",
        "    g.hit = (g.hit or 0) + 1",
        "",
        "on ui_change:",
        "    g.anyHit = (g.anyHit or 0) + 1",
      ].join("\n"),
    );
    runEvent(program, "event_ui_change", ctx, "btnMusic");
    expect(ctx.globals.hit).toBe(1);
    expect(ctx.globals.anyHit).toBe(1);
    // Nama control lain → handler berfilter tidak jalan, handler umum jalan.
    runEvent(program, "event_ui_change", ctx, "btnStart");
    expect(ctx.globals.hit).toBe(1);
    expect(ctx.globals.anyHit).toBe(2);
  });

  it("close_keyboard() reports success (blur aktif bila DOM wujud)", () => {
    const ctx = makeContext();
    run(ctx, "on run:\n    g.kb = close_keyboard()");
    expect(ctx.globals.kb).toBe(true);
    // Dalam environment browser, activeElement diblur — di node env fungsi
    // kekal selamat (no-op).
  });
});

describe("Component lifecycle (v2.0.14)", () => {
  it("add_component creates, is idempotent, and adjusts existing", () => {
    const ctx = makeContext();
    run(ctx, 'on run:\n    add_component("player", "rigidbody", mass=1)\n    add_component("player", "rigidbody", mass=9)');
    const player = findObj(ctx, "player");
    const comps = player.components.filter((c: any) => c.type === "rigidbody");
    expect(comps.length).toBe(1);
    expect(comps[0].mass).toBe(9);
  });

  it("add_component('obj', 'ui') creates the uiControl and applies kwargs", () => {
    const ctx = makeContext();
    run(ctx, 'on run:\n    add_component("player", "ui", backgroundColor="#101010")');
    const ui = findObj(ctx, "player").uiControl;
    expect(ui).toBeDefined();
    expect(ui.backgroundColor).toBe("#101010");
  });

  it("add_component self variant uses only the type argument", () => {
    const ctx = makeContext();
    run(ctx, 'on run:\n    add_component("sprite", color="#00ff00")');
    const comp = findObj(ctx, "self").components.find((c: any) => c.type === "sprite");
    expect(comp).toBeDefined();
    expect(comp.color).toBe("#00ff00");
  });

  it("remove_component deletes and warns when missing", () => {
    const ctx = makeContext();
    run(ctx, 'on run:\n    g.r1 = remove_component("player", "sprite")\n    add_component("player", "sprite", color="#f00")\n    g.r2 = remove_component("player", "sprite")\n    g.has = has_component("player", "sprite")');
    expect(ctx.globals.r1).toBe(false);
    expect(ctx.globals.r2).toBe(true);
    expect(ctx.globals.has).toBe(false);
    expect(ctx.log).toHaveBeenCalledWith(
      expect.stringContaining("has no 'sprite' component"),
      expect.anything(),
    );
  });

  it("component_obj returns a usable reference for set()/get(), or None", () => {
    const ctx = makeContext();
    run(ctx, 'on run:\n    add_component("player", "collision", width=10)\n    c = component_obj("player", "collision")\n    set(c, width=120, height=40)\n    g.w = get(c, "width")\n    g.none1 = component_obj("player", "animation")');
    expect(ctx.globals.w).toBe(120);
    expect(ctx.globals.none1).toBe(null);
  });

  it("component_count counts components", () => {
    const ctx = makeContext();
    run(ctx, 'on run:\n    add_component("player", "sprite")\n    add_component("player", "rigidbody")\n    g.n = component_count("player")');
    expect(ctx.globals.n).toBe(2);
  });
});

describe("set_property / get_property path validation (v2.0.14)", () => {
  it("typo on a known group is blocked with a warning instead of creating junk", () => {
    const ctx = makeContext();
    run(ctx, 'on run:\n    set_property("player", "collsion.width", 10)');
    const player = findObj(ctx, "player");
    expect((player as any).collsion).toBeUndefined();
    expect(ctx.log).toHaveBeenCalledWith(
      expect.stringContaining("Cadangan: 'collision'"),
      expect.anything(),
    );
  });

  it("valid group paths still work, including uiControl", () => {
    const ctx = makeContext();
    run(ctx, 'on run:\n    set_property("btnMusic", "uiControl.cornerRadius", 8)\n    set_property("player", "transform.visible", False)\n    g.cr = get_property("btnMusic", "uiControl.cornerRadius")');
    expect(findObj(ctx, "btn").uiControl.cornerRadius).toBe(8);
    expect(findObj(ctx, "player").transform.visible).toBe(false);
    expect(ctx.globals.cr).toBe(8);
  });

  it("unknown custom paths stay permissive (backward compatible)", () => {
    const ctx = makeContext();
    run(ctx, 'on run:\n    set_property("player", "myCustomData.hp", 5)\n    g.hp = get_property("player", "myCustomData.hp")');
    expect(ctx.globals.hp).toBe(5);
  });
});
