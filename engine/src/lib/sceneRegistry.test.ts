import { describe, expect, it } from "vitest";
import {
  createEditorScene,
  deleteEditorScene,
  makeUniqueSceneName,
  switchEditorScene,
} from "./sceneRegistry";

const object = (id: string, name: string) => ({
  id,
  name,
  transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0 },
  color: "#fff",
  components: [],
  children: [],
}) as any;

describe("scene registry", () => {
  it("persists unsaved active-scene edits before switching", () => {
    const scenes = [
      { id: "menu", name: "Menu", objects: [object("old", "Old")], variables: [] },
      { id: "game", name: "Game", objects: [object("player", "Player")], variables: [] },
    ];
    const transition = switchEditorScene(scenes, "menu", [object("new", "New")], [], "game");

    expect(transition?.scenes.find((scene) => scene.id === "menu")?.objects[0].name).toBe("New");
    expect(transition?.activeScene.id).toBe("game");
    expect(transition?.activeScene.objects[0].name).toBe("Player");
  });

  it("deletes a scene without losing unsaved active-scene data or active selection", () => {
    const scenes = [
      { id: "menu", name: "Menu", objects: [object("old", "Old")], variables: [] },
      { id: "game", name: "Game", objects: [object("player", "Player")], variables: [] },
      { id: "credits", name: "Credits", objects: [], variables: [] },
    ];

    const deletedInactive = deleteEditorScene(
      scenes,
      "game",
      [object("edited-player", "Edited Player")],
      [],
      "credits",
    );
    expect(deletedInactive.scenes.map((scene) => scene.id)).toEqual(["menu", "game"]);
    expect(deletedInactive.scenes.find((scene) => scene.id === "game")?.objects[0].name).toBe("Edited Player");
    expect(deletedInactive.nextActiveSceneId).toBe("game");

    const deletedActive = deleteEditorScene(
      scenes,
      "game",
      [object("edited-player", "Edited Player")],
      [],
      "game",
    );
    expect(deletedActive.scenes.map((scene) => scene.id)).toEqual(["menu", "credits"]);
    expect(deletedActive.nextActiveSceneId).toBe("menu");
  });

  it("creates readable unique scene names", () => {
    const scenes = [
      { id: "1", name: "scene", objects: [], variables: [] },
      { id: "2", name: "scene 2", objects: [], variables: [] },
    ];
    expect(makeUniqueSceneName(scenes, "scene")).toBe("scene 3");

    const created = createEditorScene(scenes, "1", [], [], "3", [object("root", "GameNode")], "scene");
    expect(created.activeScene.name).toBe("scene 3");
    expect(created.scenes).toHaveLength(3);
  });
});
