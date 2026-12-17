import { describe, expect, it } from "vitest";
import {
  RuntimeSceneController,
  resolveRuntimeSceneReference,
} from "./runtimeSceneController";

const scenes = [
  { id: "menu-id", name: "Menu", objects: [], variables: [] },
  { id: "game-id", name: "Game", objects: [], variables: [] },
];

describe("RuntimeSceneController", () => {
  it("resolves scene IDs before friendly names", () => {
    expect(resolveRuntimeSceneReference(scenes, "game-id")).toMatchObject({ ok: true, by: "id" });
    expect(resolveRuntimeSceneReference(scenes, "menu")).toMatchObject({ ok: true, scene: { id: "menu-id" } });
  });

  it("queues a transition and instantiates only after consumption", () => {
    const controller = new RuntimeSceneController(scenes, "menu-id");
    controller.request("Game");
    expect(controller.activeSceneId).toBe("menu-id");

    const instance = controller.consumePending("en");
    expect(instance?.scene.id).toBe("game-id");
    expect(instance?.globals._active_scene_name).toBe("Game");
    expect(controller.activeSceneId).toBe("game-id");
    expect(controller.consumePending("en")).toBeNull();
  });

  it("uses the last valid queued scene request", () => {
    const controller = new RuntimeSceneController(scenes, "menu-id");
    controller.request("menu-id");
    controller.request("game-id");
    expect(controller.consumePending("en")?.scene.id).toBe("game-id");
  });
});
