/**
 * FAST LOCAL PLAY (STORE) — zip compression option tests.
 *
 * "Play (export)" builds the package with compression:"STORE" (fast, local,
 * never touches disk/network) while real exports keep DEFLATE-9. Both modes
 * must produce a zip that the SAME parser can read back identically —
 * the play pipeline stays 1:1 with the export pipeline.
 */
import { describe, expect, it } from "vitest";
import { buildGamePackageZip, parseGamePackageZip } from "@/lib/gamePackageZip";

function makeProject() {
  // Tiny 1x1 PNG data URL so the assets folder path is exercised.
  const pngBase64 =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  return {
    id: "proj-1",
    name: "Fast Play Test",
    gameSettings: { appName: "Fast Play Test", packageName: "com.test.fastplay" },
    scenes: [
      { id: "scene-1", name: "Scene 1", objects: [] },
    ],
    activeSceneId: "scene-1",
    variables: {},
    assets: [
      { id: "asset-1", name: "dot.png", url: `data:image/png;base64,${pngBase64}` },
    ],
    version: 1,
  };
}

describe("buildGamePackageZip fast (STORE) option", () => {
  it("fast: true produces a parseable zip with identical project content", async () => {
    const project = makeProject();
    const { blob } = await buildGamePackageZip(project, { fast: true });
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.size).toBeGreaterThan(0);

    // ArrayBuffer input — Node's JSZip can't read its own Blob type in the
    // test env (browser handles Blob fine).
    const parsed = await parseGamePackageZip(await blob.arrayBuffer());
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    // The runtime project must round-trip with assets restored to data URLs.
    const rt: any = parsed.package.project;
    expect(rt.name).toBe("Fast Play Test");
    const asset = rt.assets.find((a: any) => a.id === "asset-1");
    expect(asset).toBeTruthy();
    expect(String(asset.url)).toMatch(/^data:image\/png;base64,/);
    expect(asset._zipRef).toBeUndefined();
  });

  it("default (DEFLATE-9) still parses identically — parity between modes", async () => {
    const project = makeProject();
    const deflated = await buildGamePackageZip(project);
    const stored = await buildGamePackageZip(project, { fast: true });

    const p1 = await parseGamePackageZip(await deflated.blob.arrayBuffer());
    const p2 = await parseGamePackageZip(await stored.blob.arrayBuffer());
    expect(p1.ok).toBe(true);
    expect(p2.ok).toBe(true);
    if (!p1.ok || !p2.ok) return;
    // Same project data either way — only compression differs.
    expect(p2.package.project.name).toBe(p1.package.project.name);
    expect(p2.package.project.assets.length).toBe(p1.package.project.assets.length);
    expect(p2.package.project.assets[0].url).toBe(p1.package.project.assets[0].url);
  });

  it("preserves transparent animation frame references and visibility through publish ZIP round-trip", async () => {
    const project: any = makeProject();
    const secondFrame = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNg+M/QAAADggGA8sg/+gAAAABJRU5ErkJggg==";
    project.assets.push({ id: "asset-2", name: "frame-2.png", url: secondFrame });
    project.animationClips = [{
      id: "clip-walk",
      name: "Walk",
      frameAssetIds: ["asset-1", "asset-2"],
      fps: 8,
      loop: true,
    }];
    project.scenes[0].objects = [{
      id: "hidden-parent",
      name: "Hidden Parent",
      transform: { visible: false },
      components: [],
      children: [{
        id: "animated-child",
        name: "Animated Child",
        transform: { visible: true },
        components: [
          {
            id: "sprite",
            type: "sprite",
            assetUrl: project.assets[0].url,
            tint: true,
            color: "#ff00ff",
            tile: true,
            tileScale: 1.25,
            tileOffsetX: 4,
            tileOffsetY: -3,
            // Legacy UV Pan fields must be dropped when a package is rebuilt.
            uvMode: "fit",
            uvX: 90,
            uvY: -40,
          },
          { id: "animation", type: "animation", clipId: "clip-walk", autoplay: true, loop: true },
        ],
        children: [],
      }],
    }];

    const { blob } = await buildGamePackageZip(project);
    const parsed = await parseGamePackageZip(await blob.arrayBuffer());
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const restored: any = parsed.package.project;
    expect(restored.animationClips[0].frameAssetIds).toEqual(["asset-1", "asset-2"]);
    expect(restored.assets.map((asset: any) => asset.url)).toEqual([
      project.assets[0].url,
      secondFrame,
    ]);
    expect(restored.scenes[0].objects[0].transform.visible).toBe(false);
    expect(restored.scenes[0].objects[0].visible).toBe(false);
    expect(restored.scenes[0].objects[0].children[0].transform?.visible).not.toBe(false);
    expect(restored.scenes[0].objects[0].children[0].visible).toBe(true);
    const restoredSprite = restored.scenes[0].objects[0].children[0].components.find(
      (component: any) => component.type === "sprite",
    );
    expect(restoredSprite.tile).toBe(true);
    expect(restoredSprite.tileScale).toBe(1.25);
    expect(restoredSprite.tileOffsetX).toBe(4);
    expect(restoredSprite.tileOffsetY).toBe(-3);
    expect(restoredSprite.uvMode).toBeUndefined();
    expect(restoredSprite.uvX).toBeUndefined();
    expect(restoredSprite.uvY).toBeUndefined();
  });
});
