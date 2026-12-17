import { describe, expect, it } from "vitest";
import {
  buildRuntimeObjectState,
  buildRuntimeSceneRegistry,
  selectRuntimeStartupScene,
} from "./runtimeBootstrap";

describe("runtime bootstrap", () => {
  it("uses unsaved active editor state in the runtime scene snapshot", () => {
    const editorObject = {
      id: "o-editor",
      name: "Editor Player",
      transform: { x: 0, y: 0, sX: 10, sY: 10, rot: 0 },
      color: "#fff",
      components: [],
      children: [],
    } as any;
    const scenes = [{
      id: "scene-1",
      name: "Menu",
      objects: [],
      variables: [],
    }];

    const snapshot = buildRuntimeSceneRegistry(scenes, "scene-1", [editorObject], []);
    expect(snapshot[0].objects[0].name).toBe("Editor Player");
    expect(snapshot[0].objects[0]).not.toBe(editorObject);
  });

  it("initializes child locals and velocities recursively", () => {
    const objects = [{
      id: "root",
      name: "Root",
      transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0 },
      color: "#fff",
      components: [{ type: "script", id: "script-root", localVars: [{ name: "hp", value: "5" }] }],
      children: [{
        id: "child",
        name: "Child",
        transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0 },
        color: "#fff",
        components: [{ type: "script", id: "script-child", localVars: [{ name: "enabled", value: "true" }] }],
        children: [],
      }],
    }] as any;

    const state = buildRuntimeObjectState(objects);
    expect(state.velocities.map((velocity) => velocity.id)).toEqual(["root", "child"]);
    expect(state.locals.root.hp).toBe(5);
    expect(state.locals.child.enabled).toBe(true);
  });

  it("prefers configured startup scene and falls back to editor active scene", () => {
    const scenes = [
      { id: "menu", name: "Menu", objects: [], variables: [] },
      { id: "game", name: "Game", objects: [], variables: [] },
    ];
    expect(selectRuntimeStartupScene(scenes, "game", "menu")?.id).toBe("game");
    expect(selectRuntimeStartupScene(scenes, "missing", "menu")?.id).toBe("menu");
  });
});
