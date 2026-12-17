import { describe, expect, it } from "vitest";
import {
  GAME_PACKAGE_FORMAT,
  buildGamePackage,
  parseGamePackage,
  stringifyGamePackage,
} from "./gamePackage";

const baseProject = {
  id: "package-test",
  name: "Package Test",
  scenes: [{ id: "menu", name: "Menu", objects: [], variables: [] }],
  assets: [],
  joysticks: [],
  gameSettings: {
    appName: "Package Test",
    packageName: "com.example.packagetest",
    startupSceneId: "menu",
  },
};

describe("game package", () => {
  it("creates and parses an editor-independent package", () => {
    const result = buildGamePackage(baseProject, new Date("2026-01-01T00:00:00Z"));
    expect(result.ready).toBe(true);
    expect(result.package.format).toBe(GAME_PACKAGE_FORMAT);
    expect(result.package.exportedAt).toBe("2026-01-01T00:00:00.000Z");
    expect(result.package.assetManifest).toEqual([]);

    const parsed = parseGamePackage(stringifyGamePackage(result.package));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.package.project.scenes[0].id).toBe("menu");
  });

  it("preserves an explicit landscape canvas when app orientation is portrait", () => {
    const result = buildGamePackage({
      ...baseProject,
      resolutionMode: "landscape",
      gameSettings: { ...baseProject.gameSettings, orientation: "portrait" },
    });
    const parsed = parseGamePackage(stringifyGamePackage(result.package));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.package.project.resolutionMode).toBe("landscape");
      expect(parsed.package.project.gameSettings.orientation).toBe("portrait");
    }
  });

  it("migrates packages without a logical mode from a fixed portrait orientation", () => {
    const { resolutionMode: _unused, ...legacyProject } = {
      ...baseProject,
      resolutionMode: undefined,
      gameSettings: { ...baseProject.gameSettings, orientation: "portrait" },
    } as any;
    const result = buildGamePackage(legacyProject);
    const parsed = parseGamePackage(stringifyGamePackage(result.package));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.package.project.resolutionMode).toBe("portrait");
  });

  it("records deterministic metadata for embedded assets", () => {
    const result = buildGamePackage({
      ...baseProject,
      assets: [{ id: "sprite", name: "sprite.png", url: "data:image/png;base64,AAAA" }],
    });
    expect(result.package.assetManifest[0]).toMatchObject({
      id: "sprite",
      mime: "image/png",
      embedded: true,
    });
    expect(result.package.assetManifest[0].hash).toMatch(/^fnv1a-/);
  });

  it("reports unused assets without blocking a portable package", () => {
    const result = buildGamePackage({
      ...baseProject,
      assets: [{ id: "unused", name: "unused.png", url: "data:image/png;base64,AAAA" }],
    });
    expect(result.ready).toBe(true);
    expect(result.issues.some((issue) => issue.code === "ASSET_UNUSED")).toBe(true);
    expect(result.package.assetManifest[0].used).toBe(false);
  });

  it("converts legacy visual scripts to portable code without touching editor data", () => {
    const project = {
      ...baseProject,
      scenes: [{
        id: "menu",
        name: "Menu",
        variables: [],
        objects: [{
          id: "node",
          name: "Node",
          transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0 },
          color: "#fff",
          components: [{
            id: "visual-script",
            type: "script",
            useCode: false,
            nodes: [{ id: "event", type: "event_run", params: {} }],
            wires: [],
            localVars: [],
          }],
          children: [],
        }],
      }],
    };
    const result = buildGamePackage(project);
    const exported = result.package.project.scenes[0].objects[0].components[0];
    expect(exported.useCode).toBe(true);
    expect(exported.code).toContain("on run:");
    expect(result.issues.some((issue) => issue.code === "VISUAL_SCRIPT_MIGRATED")).toBe(true);
    expect(project.scenes[0].objects[0].components[0].useCode).toBe(false);
  });

  it("repairs a package with duplicate scene names before export", () => {
    const result = buildGamePackage({
      ...baseProject,
      scenes: [
        { id: "one", name: "Level", objects: [], variables: [] },
        { id: "two", name: "Level", objects: [], variables: [] },
      ],
      gameSettings: { ...baseProject.gameSettings, startupSceneId: "one" },
    });

    // Schema migration repairs names deterministically before package validation.
    expect(result.ready).toBe(true);
    expect(result.issues.some((issue) => issue.code === "MIGRATED")).toBe(true);
  });
});
