import { describe, expect, it } from "vitest";
import { PROJECT_SCHEMA_VERSION, migrateProjectData } from "./projectSchema";

describe("project schema migration", () => {
  it("creates a safe default scene and stamps the current schema", () => {
    const result = migrateProjectData({ id: "project-1", name: "Legacy", assets: [] });

    expect(result.changed).toBe(true);
    expect(result.project.schemaVersion).toBe(PROJECT_SCHEMA_VERSION);
    expect(result.project.scenes).toHaveLength(1);
    expect(result.project.scenes[0].name).toBe("scene 1");
  });

  it("repairs duplicate scene IDs and names without dropping scene data", () => {
    const result = migrateProjectData({
      id: "project-2",
      schemaVersion: PROJECT_SCHEMA_VERSION,
      scenes: [
        { id: "same", name: "Level", objects: [], variables: [] },
        { id: "same", name: "Level", objects: [], variables: [] },
      ],
    });

    expect(result.project.scenes.map((scene) => scene.id)).toEqual(["same", "same_2"]);
    expect(result.project.scenes.map((scene) => scene.name)).toEqual(["Level", "Level 2"]);
  });
});
