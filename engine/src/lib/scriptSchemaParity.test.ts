import { describe, it, expect } from "vitest";
import {
  PROPERTY_SCHEMA_GROUPS,
  PROPERTY_SCHEMA_MAP,
  getPublicObjectProperties,
  getPublicPropertyGroups,
  getPropertyGroup,
  readGroupSnapshot,
} from "./propertySchemaRegistry";
import {
  OBJECT_PROPERTIES,
  PROPERTY_GROUPS,
  SCRIPT_ALL_FUNCTIONS,
} from "./scriptApiRegistry";
import { runtimeGetAttr } from "./scriptEngine";
import type { ComponentType, RenderObject } from "./types";

const REAL_COMPONENT_TYPES: ComponentType[] = [
  "sprite",
  "rigidbody",
  "collision",
  "text",
  "animation",
  "wheel",
  "script",
];

const FORBIDDEN_PUBLIC_TOKENS = [
  "allowAddComponent",
  "_instanceOf",
  "_instanceId",
  "_instanceSrcId",
  "frameRect",
  "editorMode",
  "visualCodeSnapshot",
  "_idx",
  "_lastTime",
  "_elapsed",
  "_finished",
];

describe("scriptSchemaParity", () => {
  it("registers all 7 real ComponentType groups including wheel", () => {
    for (const type of REAL_COMPONENT_TYPES) {
      const grp = getPropertyGroup(type);
      expect(grp, `Missing schema group for component "${type}"`).toBeDefined();
      expect(grp?.kind).toBe("component");
    }
    expect(getPropertyGroup("script")?.scriptVisible).toBe(false);
    expect(getPropertyGroup("wheel")?.scriptVisible).toBe(true);
  });

  it("enforces mandatory scriptVisible separation on internal/editor-only fields", () => {
    const objGroup = PROPERTY_SCHEMA_MAP.object;
    for (const key of ["allowAddComponent", "_instanceOf", "_instanceId", "_instanceSrcId"]) {
      const f = objGroup.fields.find((x) => x.key === key);
      expect(f, `object.${key} must exist in registry`).toBeDefined();
      expect(f?.scriptVisible).toBe(false);
      expect(f?.inspectorVisible).toBe(false);
      expect(f?.readOnly).toBe(true);
    }

    for (const key of ["id", "type", "parentId", "children", "components"]) {
      const f = objGroup.fields.find((x) => x.key === key);
      expect(f, `object.${key} must exist in registry`).toBeDefined();
      expect(f?.scriptVisible).toBe(true);
      expect(f?.readOnly).toBe(true);
    }

    const spriteFrameRect = PROPERTY_SCHEMA_MAP.sprite.fields.find((f) => f.key === "frameRect");
    expect(spriteFrameRect?.scriptVisible).toBe(false);
    expect(spriteFrameRect?.readOnly).toBe(true);

    const animPlaying = PROPERTY_SCHEMA_MAP.animation.fields.find((f) => f.key === "playing");
    expect(animPlaying?.scriptVisible).toBe(false);
    expect(animPlaying?.readOnly).toBe(true);

    for (const key of ["_idx", "_lastTime", "_elapsed", "_finished", "frames"]) {
      const f = PROPERTY_SCHEMA_MAP.animation.fields.find((x) => x.key === key);
      expect(f?.scriptVisible).toBe(false);
      expect(f?.readOnly).toBe(true);
    }

    for (const f of PROPERTY_SCHEMA_MAP.script.fields) {
      expect(f.scriptVisible, `script.${f.key} must not be scriptVisible`).toBe(false);
      expect(f.readOnly).toBe(true);
    }
    for (const key of ["code", "editorMode", "visualCodeSnapshot"]) {
      expect(PROPERTY_SCHEMA_MAP.script.fields.some((f) => f.key === key)).toBe(true);
    }

    for (const key of ["chunks", "collision", "patterns", "animations", "patternAnimations", "terrains", "rev"]) {
      const f = PROPERTY_SCHEMA_MAP.tilemap.fields.find((x) => x.key === key);
      expect(f?.scriptVisible).toBe(false);
      expect(f?.readOnly).toBe(true);
    }

    const overrides = PROPERTY_SCHEMA_MAP.sceneInstance.fields.find((f) => f.key === "overrides");
    expect(overrides?.scriptVisible).toBe(false);
    expect(overrides?.readOnly).toBe(true);
  });

  it("keeps internal fields out of SCRIPT_ALL_FUNCTIONS, OBJECT_PROPERTIES, PROPERTY_GROUPS, and public projections", () => {
    const publicGroups = getPublicPropertyGroups();
    const publicObjProps = getPublicObjectProperties();

    expect(publicGroups.script).toBeUndefined();
    expect(PROPERTY_GROUPS.script).toBeUndefined();

    // animation.playing must be gone from both public projection and PROPERTY_GROUPS
    expect(publicGroups.animation.some((p) => p.name === "playing")).toBe(false);
    expect(PROPERTY_GROUPS.animation.some((p) => p.name === "playing")).toBe(false);

    // script.code / editorMode / visualCodeSnapshot / frameRect / allowAddComponent / _* must never appear
    for (const [groupName, fields] of Object.entries(PROPERTY_GROUPS)) {
      for (const f of fields) {
        expect(FORBIDDEN_PUBLIC_TOKENS, `Forbidden field "${groupName}.${f.name}" in PROPERTY_GROUPS`).not.toContain(f.name);
        expect(f.name.startsWith("_"), `Internal underscore field "${groupName}.${f.name}" leaked into PROPERTY_GROUPS`).toBe(false);
        if (groupName === "animation") {
          expect(f.name).not.toBe("playing");
        }
        if (groupName === "tilemap") {
          expect(["chunks", "collision", "patterns", "animations", "patternAnimations", "terrains", "rev"]).not.toContain(f.name);
        }
        if (groupName === "sceneInstance") {
          expect(f.name).not.toBe("overrides");
        }
      }
    }

    for (const p of [...OBJECT_PROPERTIES, ...publicObjProps]) {
      expect(FORBIDDEN_PUBLIC_TOKENS, `Forbidden object property "${p.name}"`).not.toContain(p.name);
      expect(p.name).not.toBe("script");
      expect(p.name.startsWith("_")).toBe(false);
    }

    for (const fn of SCRIPT_ALL_FUNCTIONS) {
      expect(FORBIDDEN_PUBLIC_TOKENS).not.toContain(fn.name);
      expect(fn.name).not.toBe("allowAddComponent");
      expect(fn.name).not.toBe("visualCodeSnapshot");
      expect(fn.name).not.toBe("editorMode");
    }
  });

  it("exposes wheel, uiControl (33 fields), transform.visible, and public config groups automatically", () => {
    expect(PROPERTY_GROUPS.wheel.length).toBeGreaterThanOrEqual(13);
    expect(PROPERTY_GROUPS.uiControl.length).toBe(33);
    expect(PROPERTY_GROUPS.transform.some((p) => p.name === "visible")).toBe(true);
    expect(PROPERTY_GROUPS.parallax.some((p) => p.name === "factorX")).toBe(true);
    expect(PROPERTY_GROUPS.grid.some((p) => p.name === "columns")).toBe(true);
    expect(PROPERTY_GROUPS.tilemap.some((p) => p.name === "tileW")).toBe(true);
    expect(PROPERTY_GROUPS.scroll.some((p) => p.name === "x")).toBe(true);
    expect(PROPERTY_GROUPS.sceneInstance.some((p) => p.name === "sceneId")).toBe(true);
    expect(OBJECT_PROPERTIES.some((p) => p.name === "wheel")).toBe(true);
    expect(OBJECT_PROPERTIES.some((p) => p.name === "uiControl")).toBe(true);
  });

  it("keeps readGroupSnapshot strictly filtered to scriptVisible fields", () => {
    const obj: RenderObject = {
      id: "snap_obj",
      name: "SnapObj",
      type: "node",
      color: "#ffffff",
      transform: { x: 0, y: 0, sX: 32, sY: 32, rot: 0, opacity: 1, z: 0 },
      components: [
        {
          id: "a1",
          type: "animation",
          clipId: "walk",
          fps: 12,
          autoplay: true,
          loop: false,
          speed: 1.5,
          playing: true,
          frames: [],
          _idx: 3,
          _lastTime: 99,
          _elapsed: 0.4,
          _finished: false,
        },
        {
          id: "s1",
          type: "script",
          name: "Logic",
          nodes: [],
          wires: [],
          code: "secret()",
          editorMode: "code",
          visualCodeSnapshot: "snap",
        },
        {
          id: "sp1",
          type: "sprite",
          color: "#ff0000",
          assetUrl: "hero.png",
          frameRect: { x: 0, y: 0, w: 32, h: 32 },
        },
      ],
    };

    const snapAnim = readGroupSnapshot(obj, "animation");
    expect(snapAnim).toEqual({ clipId: "walk", fps: 12, autoplay: true, loop: false, speed: 1.5 });
    expect("playing" in snapAnim!).toBe(false);
    expect("_idx" in snapAnim!).toBe(false);
    expect("frames" in snapAnim!).toBe(false);
    expect("id" in snapAnim!).toBe(false);

    const snapScript = readGroupSnapshot(obj, "script");
    expect(snapScript).toBeNull();

    const snapSprite = readGroupSnapshot(obj, "sprite");
    expect(snapSprite).not.toBeNull();
    expect("frameRect" in snapSprite!).toBe(false);
    expect(snapSprite!.color).toBe("#ff0000");
  });

  it("has zero duplicate keys or aliases within any schema group", () => {
    for (const group of PROPERTY_SCHEMA_GROUPS) {
      const seen = new Set<string>();
      for (const f of group.fields) {
        expect(seen.has(f.key), `Duplicate key "${group.id}.${f.key}"`).toBe(false);
        seen.add(f.key);
      }
      for (const f of group.fields) {
        for (const alias of f.aliases || []) {
          expect(seen.has(alias), `Alias collision "${group.id}.${alias}"`).toBe(false);
          seen.add(alias);
        }
      }
    }
  });

  it("recognizes wheel component and hides script component in runtimeGetAttr", () => {
    const obj: RenderObject = {
      id: "car_1",
      name: "Car",
      type: "node",
      color: "#fff",
      transform: { x: 0, y: 0, sX: 64, sY: 32, rot: 0, opacity: 1, z: 0 },
      components: [
        {
          id: "w1",
          type: "wheel",
          targetId: "car_1",
          stiffness: 6,
          damping: 0.7,
        },
        {
          id: "sc1",
          type: "script",
          name: "AI",
          nodes: [],
          wires: [],
          code: "secret_fn()",
          editorMode: "code",
          visualCodeSnapshot: "nodes_here",
        },
      ],
    };

    const wheel = runtimeGetAttr(obj, "wheel");
    expect(wheel).toBeTruthy();
    expect(runtimeGetAttr(wheel, "stiffness")).toBe(6);
    expect(runtimeGetAttr(obj, "script")).toBeUndefined();
  });
});
