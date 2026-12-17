// @vitest-environment happy-dom
/**
 * Test the new canonical pattern:
 *   func("target", "prop") → GET from target
 *   func("target", prop=value) → SET on target
 *   func("prop") → GET from owner
 *   func(prop=value) → SET on owner
 *   func("target") → GET main value from target
 *   func() → GET main value from owner
 */
import { describe, it, expect } from "vitest";
import { parseScript, runEvent } from "./scriptEngine";

function makeCtx() {
  const objects = [
    {
      id: "player",
      name: "Player",
      transform: { x: 100, y: 50, sX: 2, sY: 3, rot: 45, opacity: 0.5, z: 10, ui: false, anchor: "free", visible: true },
      color: "#fff",
      components: [
        { id: "psp", type: "sprite", color: "#ff0000", assetUrl: "player.png" },
        { id: "ptx", type: "text", text: "Hello", color: "#00ff00", fontSize: 20, fontFamily: "Arial", align: "center" },
      ],
      children: [],
    },
    {
      id: "self",
      name: "Self",
      transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0, opacity: 1, z: 0, ui: false, anchor: "free", visible: true },
      color: "#000",
      components: [],
      children: [],
    },
  ];
  return {
    globals: {} as Record<string, any>,
    locals: {} as Record<string, any>,
    objects,
    velocities: [{ id: "player", vx: 5, vy: 7, vrot: 1 }],
    camera: {} as any,
    globalRAM: {} as any,
    storagePrefix: "test:",
    assets: [] as any[],
    animationClips: [] as any[],
    scenes: [] as any[],
    _activeSceneId: "",
    loadSceneTarget: null as string | null,
    localization: null as any,
    activeLocale: "en",
    setLocale: (l: string) => l,
    translate: (k: string, f?: string) => f ?? k,
    waitUntil: 0,
    functions: {},
    typewriters: {},
    streamSceneQueue: [],
    loadingProgress: {},
    streamCompleted: [],
    createdIds: [] as string[],
    runtimeErrors: [] as any[],
    audioElements: {},
    setCameraShake: () => {},
    log: () => {},
    playSound: () => {},
    stopSound: () => {},
    pauseSound: () => {},
    resumeSound: () => {},
    setVolume: () => {},
    loopSound: () => {},
    _allObjectNames: [],
    _allSoundNames: [],
    cameraShake: { intensity: 0, until: 0 },
    objId: "self",
  } as any;
}

describe("OBJ PATTERN — GET/SET via _obj", () => {
  it("velocity_obj('Player') returns full velocity object", () => {
    const ctx = makeCtx();
    runEvent(
      parseScript('on run:\n    g.v = velocity_obj("Player")'),
      "event_run",
      ctx,
    );
    expect(ctx.globals.v.vx).toBe(5);
    expect(ctx.globals.v.vy).toBe(7);
  });

  it("velocity_obj('Player', 'vx') returns specific component", () => {
    const ctx = makeCtx();
    runEvent(
      parseScript('on run:\n    g.vx = velocity_obj("Player", "vx")'),
      "event_run",
      ctx,
    );
    expect(ctx.globals.vx).toBe(5);
  });

  it("velocity_obj('Player', vx=100) SETS velocity", () => {
    const ctx = makeCtx();
    runEvent(
      parseScript('on run:\n    velocity_obj("Player", vx=100)'),
      "event_run",
      ctx,
    );
    expect(ctx.velocities.find((v: any) => v.id === "player")!.vx).toBe(100);
  });

  it("velocity('vx') gets OWNER velocity (no target = owner)", () => {
    const ctx = makeCtx();
    ctx.velocities.push({ id: "self", vx: 9, vy: 0, vrot: 0 });
    runEvent(
      parseScript('on run:\n    g.svx = velocity("vx")'),
      "event_run",
      ctx,
    );
    expect(ctx.globals.svx).toBe(9);
  });

  it("position_obj('Player', 'x') gets position", () => {
    const ctx = makeCtx();
    runEvent(
      parseScript('on run:\n    g.px = position_obj("Player", "x")'),
      "event_run",
      ctx,
    );
    expect(ctx.globals.px).toBe(100);
  });

  it("position_obj('Player', x=300) SETS position", () => {
    const ctx = makeCtx();
    runEvent(
      parseScript('on run:\n    position_obj("Player", x=300, y=400)'),
      "event_run",
      ctx,
    );
    expect(ctx.objects[0].transform.x).toBe(300);
    expect(ctx.objects[0].transform.y).toBe(400);
  });

  it("color_obj('Player') gets sprite color", () => {
    const ctx = makeCtx();
    runEvent(
      parseScript('on run:\n    g.c = color_obj("Player")'),
      "event_run",
      ctx,
    );
    expect(ctx.globals.c).toBe("#ff0000");
  });

  it("color_obj('Player', '#00ff00') SETS sprite color", () => {
    const ctx = makeCtx();
    runEvent(
      parseScript('on run:\n    color_obj("Player", "#00ff00")'),
      "event_run",
      ctx,
    );
    expect(ctx.objects[0].components[0].color).toBe("#00ff00");
  });

  it("text_obj('Player') gets text", () => {
    const ctx = makeCtx();
    runEvent(
      parseScript('on run:\n    g.t = text_obj("Player")'),
      "event_run",
      ctx,
    );
    expect(ctx.globals.t).toBe("Hello");
  });

  it("text_obj('Player', 'Bye', color='#fff', size=30) SETS text + props", () => {
    const ctx = makeCtx();
    runEvent(
      parseScript('on run:\n    text_obj("Player", "Bye", color="#fff", size=30, font="Verdana")'),
      "event_run",
      ctx,
    );
    const tc = ctx.objects[0].components[1];
    expect(tc.text).toBe("Bye");
    expect(tc.color).toBe("#fff");
    expect(tc.fontSize).toBe(30);
    expect(tc.fontFamily).toBe("Verdana");
  });

  it("destroy() destroys owner (self)", () => {
    const ctx = makeCtx();
    runEvent(
      parseScript("on run:\n    destroy()"),
      "event_run",
      ctx,
    );
    const self = ctx.objects.find((o: any) => o.id === "self");
    expect(self._destroyed).toBe(true);
  });

  it("destroy_obj('Player') destroys target", () => {
    const ctx = makeCtx();
    runEvent(
      parseScript('on run:\n    destroy_obj("Player")'),
      "event_run",
      ctx,
    );
    const player = ctx.objects.find((o: any) => o.id === "player");
    expect(player._destroyed).toBe(true);
  });

  it("create_obj('Player', x=50, y=60) creates clone", () => {
    const ctx = makeCtx();
    runEvent(
      parseScript('on run:\n    create_obj("Player", x=50, y=60)'),
      "event_run",
      ctx,
    );
    const clones = ctx.objects.filter((o: any) => o.id !== "player" && o.id !== "self");
    expect(clones.length).toBe(1);
    expect(clones[0].transform.x).toBe(50);
    expect(clones[0].transform.y).toBe(60);
  });

  it("world_obj('Player') gets world position", () => {
    const ctx = makeCtx();
    runEvent(
      parseScript('on run:\n    g.w = world_obj("Player")\n    g.wx = world_obj("Player", "wx")'),
      "event_run",
      ctx,
    );
    expect(ctx.globals.w.x).toBe(100);
    expect(ctx.globals.wx).toBe(100);
  });

  it("scale_obj('Player', 'sX') gets scale", () => {
    const ctx = makeCtx();
    runEvent(
      parseScript('on run:\n    g.sx = scale_obj("Player", "sX")'),
      "event_run",
      ctx,
    );
    expect(ctx.globals.sx).toBe(2);
  });

  it("scale_obj('Player', sX=10) SETS scale", () => {
    const ctx = makeCtx();
    runEvent(
      parseScript('on run:\n    scale_obj("Player", sX=10, sY=20)'),
      "event_run",
      ctx,
    );
    expect(ctx.objects[0].transform.sX).toBe(10);
    expect(ctx.objects[0].transform.sY).toBe(20);
  });

  it("rotation_obj('Player') gets rotation", () => {
    const ctx = makeCtx();
    runEvent(
      parseScript('on run:\n    g.r = rotation_obj("Player")'),
      "event_run",
      ctx,
    );
    expect(ctx.globals.r.rot).toBe(45);
  });

  it("rotation_obj('Player', 90) SETS rotation", () => {
    const ctx = makeCtx();
    runEvent(
      parseScript('on run:\n    rotation_obj("Player", 90)'),
      "event_run",
      ctx,
    );
    expect(ctx.objects[0].transform.rot).toBe(90);
  });

  it("opacity_obj('Player') gets opacity", () => {
    const ctx = makeCtx();
    runEvent(
      parseScript('on run:\n    g.o = opacity_obj("Player")'),
      "event_run",
      ctx,
    );
    expect(ctx.globals.o).toBe(0.5);
  });

  it("opacity_obj('Player', 1) SETS opacity", () => {
    const ctx = makeCtx();
    runEvent(
      parseScript('on run:\n    opacity_obj("Player", 1)'),
      "event_run",
      ctx,
    );
    expect(ctx.objects[0].transform.opacity).toBe(1);
  });
});
