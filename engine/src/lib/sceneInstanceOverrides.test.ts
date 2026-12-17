/**
 * Scene composition Fasa 2 — per-instance OVERRIDES + composition-aware
 * autocomplete variables.
 *
 * Model (same semantics as Unity prefab overrides / Godot instance overrides):
 *   - A `type:"scene"` anchor is a LIVE reference to the source scene;
 *   - `sceneInstance.overrides[srcObjId]` patches ONLY that instance's copy;
 *   - the source scene objects must NEVER be mutated by resolving;
 *   - a second instance of the same scene must stay untouched;
 *   - removing the patch reverts the instance to the source values.
 *
 * The editor writes these patches through updateSelectedObject's virtual
 * branch; these tests pin the RESOLVER side (what every view — editor canvas,
 * hierarchy, run, export — will show) plus collectCompositionGlobalVars.
 */
import { describe, expect, it } from "vitest";
import { resolveSceneInstances, makeVirtualInstanceId, isVirtualInstanceId, SCENE_INSTANCE_MAX_DEPTH } from "./sceneInstances";
import { collectCompositionGlobalVars } from "./widgetProjectScripts";
import type { RenderObject } from "./types";

/** Source "UI" scene: joystick with a script child (widget shape). */
function makeUiObjects(): RenderObject[] {
  const scriptChild: RenderObject = {
    id: "joy_script",
    name: "script",
    parentId: "joystick",
    transform: { x: 0, y: 0, sX: 50, sY: 50, rot: 0 },
    color: "#e2a04a",
    components: [{
      type: "script", id: "comp_joy", name: "JoyScript", code: 'on tick:\n  g.joy_x = 1\n  g.shared = 2',
    } as any],
    children: [],
  };
  const joystick: RenderObject = {
    id: "joystick",
    name: "Joystick",
    parentId: "panel",
    transform: { x: 40, y: 60, sX: 120, sY: 120, rot: 0 },
    color: "#888888",
    components: [{ type: "sprite", id: "comp_spr", color: "#888888" } as any],
    props: { opacity: 1 },
    children: [scriptChild],
  };
  const panel: RenderObject = {
    id: "panel",
    name: "Panel",
    parentId: null,
    transform: { x: 0, y: 0, sX: 200, sY: 200, rot: 0 },
    color: "#333333",
    components: [],
    children: [joystick],
  };
  return [panel];
}

function makeScenes(overrides1?: Record<string, any>, overrides2?: Record<string, any>) {
  const uiScene = { id: "scene_ui", name: "UI", objects: makeUiObjects() };
  const anchor1: RenderObject = {
    id: "a1", name: "UI 1", type: "scene", parentId: null,
    sceneInstance: { sceneId: "scene_ui", ...(overrides1 ? { overrides: overrides1 } : {}) },
    transform: { x: 0, y: 0, sX: 120, sY: 120, rot: 0 },
    color: "#4ac5e2", components: [], children: [],
  } as any;
  const anchor2: RenderObject = {
    id: "a2", name: "UI 2", type: "scene", parentId: null,
    sceneInstance: { sceneId: "scene_ui", ...(overrides2 ? { overrides: overrides2 } : {}) },
    transform: { x: 400, y: 0, sX: 120, sY: 120, rot: 0 },
    color: "#4ac5e2", components: [], children: [],
  } as any;
  const mainScene = { id: "scene_main", name: "Main", objects: [anchor1, anchor2] };
  return { scenes: [uiScene, mainScene] as any[], uiScene, mainScene };
}

/** Resolved lookup helpers — anchor → Panel(root UI) → Joystick → script. */
const vPanel = (res: any, i: number) => res.objects[i].children![0];
const vJoy = (res: any, i: number) => vPanel(res, i).children![0];
const vScript = (res: any, i: number) => vJoy(res, i).children![0];

describe("virtual instance ids", () => {
  it("round-trips make/isVirtualInstanceId", () => {
    const vid = makeVirtualInstanceId("a1", "joystick");
    expect(vid).toBe("a1__inst_joystick");
    expect(isVirtualInstanceId(vid)).toBe(true);
    expect(isVirtualInstanceId("a1")).toBe(false);
    // Source ids that merely contain underscores are NOT virtual.
    expect(isVirtualInstanceId("a1_inst_joystick")).toBe(false);
  });
});

describe("per-instance overrides (resolver side)", () => {
  it("no overrides → both instances expand identical content", () => {
    const { scenes } = makeScenes();
    const res = resolveSceneInstances(scenes, "scene_main");
    expect(res.errors).toEqual([]);
    const vJoy1v = vJoy(res, 0);
    const vJoy2v = vJoy(res, 1);
    expect(vJoy1v.id).toBe("a1__inst_joystick");
    expect(vJoy2v.id).toBe("a2__inst_joystick");
    expect(vJoy1v.transform.x).toBe(vJoy2v.transform.x);
    expect(vJoy1v.name).toBe(vJoy2v.name);
  });

  it("override on instance #1 changes ONLY instance #1 (position/name/color)", () => {
    const { scenes } = makeScenes({
      joystick: { name: "Joystick P1", color: "#ff0000", transform: { x: 999, y: 111 } },
    });
    const res = resolveSceneInstances(scenes, "scene_main");
    const vJoy1 = vJoy(res, 0);
    const vJoy2 = vJoy(res, 1);
    // Instance 1 patched…
    expect(vJoy1.name).toBe("Joystick P1");
    expect(vJoy1.color).toBe("#ff0000");
    expect(vJoy1.transform.x).toBe(999);
    expect(vJoy1.transform.y).toBe(111);
    // …instance 2 keeps source values.
    expect(vJoy2.name).toBe("Joystick");
    expect(vJoy2.color).toBe("#888888");
    expect(vJoy2.transform.x).toBe(40);
    expect(vJoy2.transform.y).toBe(60);
    // Un-overridden keys survive (sX/sY/rot from source).
    expect(vJoy1.transform.sX).toBe(120);
    expect(vJoy1.transform.rot).toBe(0);
  });

  it("override NEVER mutates the source scene objects (purity)", () => {
    const { scenes, uiScene } = makeScenes({ joystick: { transform: { x: 777 } } });
    const snapshot = JSON.parse(JSON.stringify(uiScene.objects));
    resolveSceneInstances(scenes, "scene_main");
    expect(JSON.stringify(uiScene.objects)).toBe(JSON.stringify(snapshot));
  });

  it("props override merges shallowly onto source props", () => {
    const { scenes } = makeScenes({ joystick: { props: { opacity: 0.5, extra: "hi" } } });
    const res = resolveSceneInstances(scenes, "scene_main");
    const vJoy1 = vJoy(res, 0) as any;
    expect(vJoy1.props.opacity).toBe(0.5);
    expect(vJoy1.props.extra).toBe("hi");
    const vJoy2 = vJoy(res, 1) as any;
    expect(vJoy2.props.opacity).toBe(1);
    expect(vJoy2.props.extra).toBeUndefined();
  });

  it("visible:false override hides one instance's content only", () => {
    const { scenes } = makeScenes({ joystick: { visible: false } });
    const res = resolveSceneInstances(scenes, "scene_main");
    const vJoy1 = vJoy(res, 0) as any;
    expect(vJoy1.transform.visible).toBe(false);
    const vJoy2 = vJoy(res, 1) as any;
    expect(vJoy2.transform.visible).toBeUndefined();
  });

  it("reset (empty overrides) reverts the instance to source values", () => {
    const { scenes } = makeScenes({}, { joystick: { transform: { x: 1234 } } });
    const patched = resolveSceneInstances(scenes, "scene_main");
    expect(vJoy(patched, 1).transform.x).toBe(1234);
    // Simulate the editor's "Reset override" — drop the patch entirely.
    (scenes[1].objects[1] as any).sceneInstance.overrides = {};
    const reverted = resolveSceneInstances(scenes, "scene_main");
    expect(vJoy(reverted, 1).transform.x).toBe(40);
  });

  it("override applies to the SCRIPT CHILD too (any depth under the anchor)", () => {
    const { scenes } = makeScenes({
      joy_script: { name: "renamed script", transform: { y: 9 } },
    });
    const res = resolveSceneInstances(scenes, "scene_main");
    const vScript1 = vScript(res, 0);
    expect(vScript1.name).toBe("renamed script");
    expect(vScript1.transform.y).toBe(9);
    // Other instance untouched.
    const vScript2 = vScript(res, 1);
    expect(vScript2.name).toBe("script");
    expect(vScript2.transform.y).toBe(0);
  });

  it("override bookkeeping maps survive: anchors + virtualToSource", () => {
    const { scenes } = makeScenes();
    const res = resolveSceneInstances(scenes, "scene_main");
    expect(res.anchors.get("a1__inst_joystick")).toBe("a1");
    expect(res.anchors.get("a1__inst_joy_script")).toBe("a1");
    expect(res.virtualToSource.get("a1__inst_joystick")).toBe("joystick");
    expect(res.virtualToSource.get("a1__inst_joy_script")).toBe("joy_script");
  });

  it("editor working copy wins over registry copy (sceneObjects param)", () => {
    const { scenes } = makeScenes();
    // Editor passes its LIVE working copy of Main's objects.
    const liveCopy: RenderObject[] = JSON.parse(JSON.stringify(scenes[1].objects));
    (liveCopy[0] as any).sceneInstance.overrides = { joystick: { transform: { x: 55 } } };
    const res = resolveSceneInstances(scenes, "scene_main", liveCopy);
    expect(vJoy(res, 0).transform.x).toBe(55);
  });
});

describe("collectCompositionGlobalVars (autocomplete variable detection)", () => {
  it("includes globals from scenes embedded INTO the active scene", () => {
    const uiScene = {
      id: "scene_ui", name: "UI",
      objects: [{
        id: "joy", name: "Joystick", parentId: null,
        transform: { x: 0, y: 0, sX: 10, sY: 10, rot: 0 }, color: "#fff", components: [],
        children: [{
          id: "joy_s", name: "script", parentId: "joy",
          transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0 }, color: "#fff", components: [],
          children: [],
        }],
      }],
    } as any;
    // Put a script INSIDE the source scene objects.
    (uiScene.objects[0].children[0] as any).components = [{
      type: "script", id: "c1", name: "S", code: 'on tick:\n  g.joy_x = 0',
    } as any];
    const mainAnchor = {
      id: "a1", name: "UI", type: "scene", parentId: null,
      sceneInstance: { sceneId: "scene_ui" },
      transform: { x: 0, y: 0, sX: 10, sY: 10, rot: 0 }, color: "#fff", components: [], children: [],
    } as any;
    const player = {
      id: "player", name: "Player", parentId: null,
      transform: { x: 0, y: 0, sX: 10, sY: 10, rot: 0 }, color: "#fff", components: [],
      children: [],
    } as any;
    (player as any).components = [{
      type: "script", id: "c2", name: "P", code: 'on tick:\n  g.player_x = 1',
    } as any];
    const scenes = [uiScene, { id: "scene_main", name: "Main", objects: [mainAnchor, player] }];
    const vars = collectCompositionGlobalVars(scenes, "scene_main", scenes[1].objects);
    expect(vars).toContain("player_x"); // active scene's own script
    expect(vars).toContain("joy_x");    // embedded source scene's script
  });

  it("REVERSE direction: editing a source scene sees the host scene's globals", () => {
    // Main embeds UI. While editing UI's joystick script (active = UI),
    // globals declared in MAIN must be discovered too.
    const uiScriptObj = {
      id: "joy", name: "Joystick", parentId: null,
      transform: { x: 0, y: 0, sX: 10, sY: 10, rot: 0 }, color: "#fff",
      components: [{ type: "script", id: "c1", name: "S", code: 'on tick:\n  g.joy_x = 0' } as any],
      children: [],
    } as any;
    const uiScene = { id: "scene_ui", name: "UI", objects: [uiScriptObj] };
    const mainAnchor = {
      id: "a1", name: "UI", type: "scene", parentId: null,
      sceneInstance: { sceneId: "scene_ui" },
      transform: { x: 0, y: 0, sX: 10, sY: 10, rot: 0 }, color: "#fff", components: [], children: [],
    } as any;
    const mainPlayer = {
      id: "p", name: "Player", parentId: null,
      transform: { x: 0, y: 0, sX: 10, sY: 10, rot: 0 }, color: "#fff",
      components: [{ type: "script", id: "c2", name: "P", code: 'on tick:\n  g.player_x = 1' } as any],
      children: [],
    } as any;
    const scenes = [uiScene, { id: "scene_main", name: "Main", objects: [mainAnchor, mainPlayer] }];
    // Active = UI (editing joystick script there), exclude the edited object.
    const vars = collectCompositionGlobalVars(scenes, "scene_ui", uiScene.objects, "joy");
    expect(vars).toContain("player_x"); // from Main (reverse direction)
  });

  it("survives cycle references without looping", () => {
    const a = {
      id: "a", name: "A", parentId: null,
      transform: { x: 0, y: 0, sX: 10, sY: 10, rot: 0 }, color: "#fff",
      components: [{ type: "script", id: "c1", name: "S", code: "g.va = 1" } as any],
      children: [],
    } as any;
    const b = {
      id: "b", name: "B", parentId: null,
      transform: { x: 0, y: 0, sX: 10, sY: 10, rot: 0 }, color: "#fff",
      components: [{ type: "script", id: "c2", name: "S", code: "g.vb = 1" } as any],
      children: [],
    } as any;
    const sceneA = { id: "sa", name: "A", objects: [a] };
    const sceneB = { id: "sb", name: "B", objects: [b] };
    a.type = "scene"; (a as any).sceneInstance = { sceneId: "sb" };
    b.type = "scene"; (b as any).sceneInstance = { sceneId: "sa" };
    const scenes = [sceneA, sceneB];
    const vars = collectCompositionGlobalVars(scenes, "sa", sceneA.objects);
    expect(vars).toContain("va");
    expect(vars).toContain("vb");
  });
});

describe("regression guard: nesting depth constant intact", () => {
  it("SCENE_INSTANCE_MAX_DEPTH stays 8 (editor chain walk guard relies on it)", () => {
    expect(SCENE_INSTANCE_MAX_DEPTH).toBe(8);
  });
});
