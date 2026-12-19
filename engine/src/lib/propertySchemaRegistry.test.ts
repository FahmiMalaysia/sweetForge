import { describe, it, expect } from "vitest";
import {
  applyGroupKwargs,
  findSimilarField,
  getPropertyBySchema,
  resolveSchemaPath,
  setPropertyBySchema,
  type SchemaDiagnosticCtx,
} from "./propertySchemaRegistry";
import {
  parseScript,
  runEvent,
  runtimeGetAttr,
  runtimeSetAttr,
} from "./scriptEngine";
import type { RenderObject } from "./types";

function makeTestObject(): RenderObject {
  return {
    id: "obj_player",
    name: "Player",
    type: "node",
    color: "#ffffff",
    parentId: "obj_root",
    children: [],
    allowAddComponent: false,
    _instanceOf: "tpl_player",
    _instanceId: "inst_1",
    _instanceSrcId: "src_1",
    transform: { x: 10, y: 20, sX: 50, sY: 50, rot: 0, opacity: 1, z: 0, anchor: "free", visible: true },
    components: [
      {
        id: "sp_1",
        type: "sprite",
        color: "#00ff00",
        assetUrl: "hero.png",
        stretch: false,
        tile: true,
        tileScale: 2,
        frameRect: { x: 0, y: 0, w: 16, h: 16 },
      },
      {
        id: "rb_1",
        type: "rigidbody",
        gravity: 1,
        bodyType: "dynamic",
        sensorType: "solid",
        mass: 2,
        freezeRotation: false,
        restitution: 0.3,
        friction: 0.4,
      },
      {
        id: "col_1",
        type: "collision",
        collisionType: "box",
        points: [],
        offsetX: 0,
        offsetY: 0,
        width: 50,
        height: 50,
        layer: 1,
        mask: 65535,
      },
      {
        id: "txt_1",
        type: "text",
        text: "Score",
        translationKey: "hud.score",
        fontSize: 20,
        color: "#ffffff",
        fontFamily: "sans-serif",
      },
      {
        id: "anim_1",
        type: "animation",
        clipId: "idle",
        fps: 12,
        autoplay: true,
        loop: true,
        speed: 1,
        playing: true,
        _idx: 2,
      },
      {
        id: "wh_1",
        type: "wheel",
        targetId: "obj_player",
        axisX: 0,
        axisY: 1,
        stiffness: 4,
        damping: 0.6,
      },
      {
        id: "sc_1",
        type: "script",
        name: "PlayerScript",
        nodes: [],
        wires: [],
        code: "var secret = 42",
        editorMode: "code",
        visualCodeSnapshot: "snapshot_data",
      },
    ],
    uiControl: {
      kind: "toggle",
      label: "Sound",
      value: true,
      backgroundColor: "#222222",
      textColor: "#ffffff",
      borderColor: "#444444",
      borderWidth: 1,
      cornerRadius: 6,
      padding: 8,
      fontFamily: "sans-serif",
      fontSize: 16,
      opacity: 1,
      hoverColor: "#333333",
      activeColor: "#444444",
      disabledColor: "#555555",
      accentColor: "#4a90e2",
    },
    grid: { columns: 3, cellW: 64, cellH: 64, gapX: 8, gapY: 8, align: "start" },
    tilemap: {
      assetUrl: "tiles.png",
      tileW: 16,
      tileH: 16,
      cellW: 32,
      cellH: 32,
      chunks: {},
      collision: {},
      rev: 5,
    },
    parallax: { factorX: 0.5, factorY: 0.25 },
    scroll: { x: 0, y: 0, contentW: 200, contentH: 400, direction: "both", dragScroll: true },
    sceneInstance: { sceneId: "sc_menu", visible: true, overrides: { a: { name: "OverrideA" } } },
  };
}

function makeDiag() {
  const warnings: string[] = [];
  const effects: string[] = [];
  const ctx: SchemaDiagnosticCtx = {
    warn: (m) => warnings.push(m),
    onMutate: (eff) => effects.push(eff),
  };
  return { ctx, warnings, effects };
}

function makeEngineCtx(obj: RenderObject) {
  const diagnostics: Array<{ level: string; message: string }> = [];
  const logs: Array<{ message: string; level?: string }> = [];
  const ctx: any = {
    objects: [obj],
    selfObject: obj,
    objId: obj.id,
    globals: {},
    locals: {},
    scriptLocals: {},
    scopeMap: {},
    functions: {},
    velocities: [],
    pressedKeys: new Set<string>(),
    justPressedKeys: new Set<string>(),
    justReleasedKeys: new Set<string>(),
    mouse: { x: 0, y: 0, down: false, justPressed: false, justReleased: false, rightDown: false, rightJustPressed: false, rightJustReleased: false, wheelX: 0, wheelY: 0 },
    camera: { x: 0, y: 0, zoom: 1, rot: 0, targetId: null, smooth: 1 },
    cameraShake: { intensity: 0, duration: 0, elapsed: 0 },
    dt: 0.016,
    time: 0,
    logs,
    pendingCreates: [],
    pendingDestroys: [],
    pendingErrors: diagnostics,
    onDiagnostic: (d: any) => diagnostics.push(d),
    log: (message: string, level?: string) => logs.push({ message, level }),
  };
  return { ctx, diagnostics, logs };
}

describe("propertySchemaRegistry read/write/validation", () => {
  it("resolves canonical paths and aliases across object, transform, components, and configs", () => {
    const obj = makeTestObject();
    const r1 = resolveSchemaPath(obj, "transform.alpha");
    expect(r1.ok && r1.mode === "schema" && r1.field.key).toBe("opacity");
    const r2 = resolveSchemaPath(obj, "sprite.image");
    expect(r2.ok && r2.mode === "schema" && r2.field.key).toBe("assetUrl");
    const r3 = resolveSchemaPath(obj, "rigidbody.body_type");
    expect(r3.ok && r3.mode === "schema" && r3.field.key).toBe("bodyType");
    const r4 = resolveSchemaPath(obj, "collision.shape");
    expect(r4.ok && r4.mode === "schema" && r4.field.key).toBe("collisionType");
    const r5 = resolveSchemaPath(obj, "text.value");
    expect(r5.ok && r5.mode === "schema" && r5.field.key).toBe("text");
    const r6 = resolveSchemaPath(obj, "uiControl.background_color");
    expect(r6.ok && r6.mode === "schema" && r6.field.key).toBe("backgroundColor");
    const r7 = resolveSchemaPath(obj, "parallax.factor_x");
    expect(r7.ok && r7.mode === "schema" && r7.field.key).toBe("factorX");
    const r8 = resolveSchemaPath(obj, "wheel.travel_min");
    expect(r8.ok && r8.mode === "schema" && r8.field.key).toBe("travelMin");
  });

  it("handles read/write, read-only guards, bounds clamping, bounds rejection, and enum suggestions", () => {
    const obj = makeTestObject();
    const { ctx, warnings, effects } = makeDiag();

    // Read/write happy paths
    expect(setPropertyBySchema(obj, "parallax.factorX", 0.75, ctx)).toBe(true);
    expect(getPropertyBySchema(obj, "parallax.factorX", ctx)).toBe(0.75);
    expect(setPropertyBySchema(obj, "uiControl.background_color", "#112233", ctx)).toBe(true);
    expect(getPropertyBySchema(obj, "uiControl.backgroundColor", ctx)).toBe("#112233");

    // Read-only rejection
    for (const path of ["id", "type", "parentId", "children", "components", "uiControl.kind", "sceneInstance.sceneId"]) {
      const ok = setPropertyBySchema(obj, path, "MUTATED", ctx);
      expect(ok, `${path} must reject writes`).toBe(false);
    }
    expect(obj.id).toBe("obj_player");
    expect(obj.type).toBe("node");
    expect(obj.uiControl?.kind).toBe("toggle");
    expect(obj.sceneInstance?.sceneId).toBe("sc_menu");

    // Bounds clamping
    setPropertyBySchema(obj, "transform.opacity", 2.5, ctx);
    expect(obj.transform.opacity).toBe(1);
    setPropertyBySchema(obj, "transform.opacity", -1, ctx);
    expect(obj.transform.opacity).toBe(0);
    setPropertyBySchema(obj, "text.fontSize", 0.2, ctx);
    expect((obj.components[3] as any).fontSize).toBe(1);
    setPropertyBySchema(obj, "rigidbody.mass", -5, ctx);
    expect((obj.components[1] as any).mass).toBe(0.01);
    setPropertyBySchema(obj, "wheel.damping", 9, ctx);
    expect((obj.components[5] as any).damping).toBe(1);

    // Bounds rejection (collision layer/mask & NaN)
    expect(setPropertyBySchema(obj, "collision.layer", 0, ctx)).toBe(false);
    expect(setPropertyBySchema(obj, "collision.layer", 33, ctx)).toBe(false);
    expect((obj.components[2] as any).layer).toBe(1);
    expect(setPropertyBySchema(obj, "collision.mask", 70000, ctx)).toBe(false);
    expect((obj.components[2] as any).mask).toBe(65535);
    expect(setPropertyBySchema(obj, "transform.x", Number.NaN, ctx)).toBe(false);
    expect(obj.transform.x).toBe(10);

    // Enum validation + typo suggestion
    expect(setPropertyBySchema(obj, "rigidbody.bodyType", "statc", ctx)).toBe(false);
    expect(warnings.some((w) => w.includes("Did you mean") && w.includes("static"))).toBe(true);
    expect(setPropertyBySchema(obj, "transform.anchor", "top-mid", ctx)).toBe(false);

    // Unknown property fuzzy match
    expect(setPropertyBySchema(obj, "sprite.strtch", true, ctx)).toBe(false);
    expect(warnings.some((w) => w.includes("stretch"))).toBe(true);
    const wheelRes = resolveSchemaPath(obj, "wheel.damping");
    expect(wheelRes.ok && wheelRes.mode === "schema" && findSimilarField(wheelRes.group, "dampng")).toBe("damping");

    // Side effects
    setPropertyBySchema(obj, "sprite.stretch", true, ctx);
    expect((obj.components[0] as any).stretch).toBe(true);
    expect((obj.components[0] as any).tile).toBe(false);

    setPropertyBySchema(obj, "text.text", "New Text", ctx);
    expect((obj.components[3] as any).text).toBe("New Text");
    expect((obj.components[3] as any).translationKey).toBeUndefined();

    setPropertyBySchema(obj, "wheel.stiffness", 10, ctx);
    expect((obj.components[5] as any).stiffness).toBe(10);
    expect(effects).toContain("rebuild_physics");
  });

  it("blocks internal / non-scriptVisible fields on both read and write via schema and runtime helpers", () => {
    const obj = makeTestObject();
    const { ctx, warnings } = makeDiag();

    const blockedPaths = [
      "allowAddComponent",
      "_instanceOf",
      "_instanceId",
      "_instanceSrcId",
      "sprite.frameRect",
      "animation.playing",
      "animation._idx",
      "animation.frames",
      "script.code",
      "script.editorMode",
      "script.visualCodeSnapshot",
      "tilemap.chunks",
      "tilemap.rev",
      "sceneInstance.overrides",
    ];

    for (const path of blockedPaths) {
      expect(getPropertyBySchema(obj, path, ctx), `${path} read must be blocked`).toBeUndefined();
      expect(setPropertyBySchema(obj, path, "HACK", ctx), `${path} write must be blocked`).toBe(false);
    }
    expect(warnings.length).toBeGreaterThanOrEqual(blockedPaths.length);
    expect(obj.allowAddComponent).toBe(false);
    expect(obj._instanceOf).toBe("tpl_player");
    expect((obj.components[0] as any).frameRect).toEqual({ x: 0, y: 0, w: 16, h: 16 });
    expect((obj.components[4] as any).playing).toBe(true);
    expect((obj.components[6] as any).code).toBe("var secret = 42");
    expect((obj.components[6] as any).editorMode).toBe("code");
    expect((obj.components[6] as any).visualCodeSnapshot).toBe("snapshot_data");
  });

  it("enforces schema rules inside scriptEngine runtimeGetAttr, runtimeSetAttr, get_property, set_property, and runEvent", () => {
    const obj = makeTestObject();
    const { ctx } = makeEngineCtx(obj);

    // Blocked internal fields via runtimeGetAttr / runtimeSetAttr
    expect(runtimeGetAttr(obj, "allowAddComponent", ctx)).toBeUndefined();
    expect(runtimeSetAttr(obj, "allowAddComponent", true, ctx)).toBe(false);
    expect(runtimeGetAttr(obj, "_instanceOf", ctx)).toBeUndefined();
    expect(runtimeSetAttr(obj, "_customSecret", 123, ctx)).toBe(false);
    expect(runtimeGetAttr(obj, "script", ctx)).toBeUndefined();

    // Sub-object tracking via WeakMap without polluting object keys
    const sprite = runtimeGetAttr(obj, "sprite", ctx);
    expect(runtimeGetAttr(sprite, "frameRect", ctx)).toBeUndefined();
    expect(runtimeSetAttr(sprite, "frameRect", { x: 1, y: 1, w: 1, h: 1 }, ctx)).toBe(false);
    expect(runtimeSetAttr(sprite, "stretch", true, ctx)).toBe(true);
    expect(sprite.tile).toBe(false);

    const anim = runtimeGetAttr(obj, "animation", ctx);
    expect(runtimeGetAttr(anim, "playing", ctx)).toBeUndefined();
    expect(runtimeSetAttr(anim, "playing", false, ctx)).toBe(false);

    const ui = runtimeGetAttr(obj, "uiControl", ctx);
    expect(runtimeSetAttr(ui, "opacity", 4, ctx)).toBe(true);
    expect(ui.opacity).toBe(1);
    expect(runtimeSetAttr(ui, "kind", "tooltip", ctx)).toBe(false);
    expect(ui.kind).toBe("toggle");

    // End-to-end script execution with set_property & get_property
    const prog = parseScript(`
on run:
    set_property("Player", "parallax.factorX", 0.9)
    set_property("Player", "id", "hacked")
    set_property("Player", "script.code", "evil()")
    g.fx = get_property("Player", "parallax.factorX")
    g.secret = get_property("Player", "script.code")
    g.playing = get_property("Player", "animation.playing")
    g.allow = get_property("Player", "allowAddComponent")
`);
    runEvent(prog, "event_run", ctx);
    expect(ctx.globals.fx).toBe(0.9);
    expect(ctx.globals.secret).toBeNull();
    expect(ctx.globals.playing).toBeNull();
    expect(ctx.globals.allow).toBeNull();
    expect(obj.id).toBe("obj_player");
    expect((obj.components[6] as any).code).toBe("var secret = 42");
  });

  it("supports applyGroupKwargs with typo warnings and side effects", () => {
    const obj = makeTestObject();
    const { ctx } = makeDiag();
    const textComp = obj.components[3] as any;
    const res = applyGroupKwargs(obj, "text", { value: "Hello", font_size: 28, algin: "left" }, ctx);
    expect(res.applied).toBe(2);
    expect(textComp.text).toBe("Hello");
    expect(textComp.translationKey).toBeUndefined();
    expect(textComp.fontSize).toBe(28);
    expect(res.warnings.some((w) => w.includes("align"))).toBe(true);
  });
});
