import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SpriteVisual } from "../app/components/SpriteVisual";
import { TiledSprite } from "../app/components/TiledSprite";
import {
  DEFAULT_TILE_SIZE,
  getSpriteBackgroundColor,
  getSpriteTintColorMatrix,
  normalizeTileOffset,
  normalizeTileScale,
  resolveSpriteObjectFit,
  sheetFrameInnerStyle,
} from "./spriteRender";

const readSource = (relativePath: string) =>
  fs.readFileSync(path.resolve(__dirname, relativePath), "utf8");

describe("sprite background transparency", () => {
  it("keeps transparent image pixels transparent in contain, stretch, and anchored-fill modes", () => {
    const sprite = { assetUrl: "data:image/png;base64,alpha", color: "#ff00ff" };

    // Background is independent from the geometry mode: alpha always wins.
    expect(getSpriteBackgroundColor(sprite)).toBe("transparent");
    expect(resolveSpriteObjectFit(false, false)).toBe("object-contain");
    expect(getSpriteBackgroundColor(sprite)).toBe("transparent");
    expect(resolveSpriteObjectFit(true, false)).toBe("object-fill");
    expect(getSpriteBackgroundColor(sprite)).toBe("transparent");
    expect(resolveSpriteObjectFit(false, true)).toBe("object-fill");
    expect(getSpriteBackgroundColor(sprite)).toBe("transparent");
  });

  it("preserves transparency as animation frames replace the sprite asset", () => {
    const animatedSprite = { assetUrl: "frame-1.png", color: "#00ff00" };
    for (const frame of ["frame-1.png", "frame-2.png", "frame-3.png"]) {
      animatedSprite.assetUrl = frame;
      expect(getSpriteBackgroundColor(animatedSprite)).toBe("transparent");
    }
  });

  it("uses the configured color for a sprite with no image asset", () => {
    expect(getSpriteBackgroundColor({ color: "#42a5f5" })).toBe("#42a5f5");
    expect(getSpriteBackgroundColor(undefined)).toBe("transparent");
  });

  it("tints RGB without changing source alpha, including semi-transparent tint colors", () => {
    const opaque = getSpriteTintColorMatrix("#ff00ff");
    expect(opaque).toBe("1 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0");
    expect(opaque?.split(/\s+/).slice(15)).toEqual(["0", "0", "0", "1", "0"]);

    const partial = getSpriteTintColorMatrix("rgba(255, 0, 0, 0.5)");
    expect(partial?.split(/\s+/).slice(15)).toEqual(["0", "0", "0", "1", "0"]);
    expect(partial?.split(/\s+/)[6]).toBe("0.5");
    expect(getSpriteTintColorMatrix("not-a-css-color")).toBeNull();
  });

  it("uses plain alpha-safe images outside UV Repeat and preserves tint on tiled textures", () => {
    const plainMarkup = renderToStaticMarkup(
      createElement(SpriteVisual, {
        assetUrl: "plain-transparent.png",
        tint: true,
        color: "#ff00ff",
      }),
    );
    expect(plainMarkup).toContain("<img");
    expect(plainMarkup).not.toContain("background-image");
    expect(plainMarkup).toContain("filter:url(#applet-sprite-tint-");
    expect(plainMarkup).toContain("feColorMatrix");

    const tiledMarkup = renderToStaticMarkup(
      createElement(TiledSprite, {
        assetUrl: "tile-transparent.png",
        tileScale: 2,
        tileOffsetX: 3,
        tileOffsetY: -5,
        tint: true,
        color: "#00ff00",
      }),
    );
    expect(tiledMarkup).toContain("background-repeat:repeat");
    expect(tiledMarkup).toContain("background-size:128px 128px");
    expect(tiledMarkup).toContain("background-position:3px -5px");
    expect(tiledMarkup).toContain("filter:url(#applet-tile-tint-");
    expect(tiledMarkup).toContain("feColorMatrix");
    expect(tiledMarkup).not.toContain("mix-blend-mode");
  });
});

describe("UV Repeat value normalization", () => {
  it("uses the same safe scale and offset limits for editor, Run, and export", () => {
    expect(DEFAULT_TILE_SIZE).toBe(64);
    expect(normalizeTileScale(undefined)).toBe(1);
    expect(normalizeTileScale("not-a-number")).toBe(1);
    expect(normalizeTileScale(0)).toBe(0);
    expect(normalizeTileScale(-2)).toBe(0);
    expect(normalizeTileScale(100)).toBe(64);
    expect(normalizeTileOffset("bad-value")).toBe(0);
    expect(normalizeTileOffset(-12.5)).toBe(-12.5);
    expect(normalizeTileOffset(2_000_000)).toBe(1_000_000);
  });
});

describe("sprite image fit", () => {
  it("uses contain when Stretch Image is off, preserving aspect ratio within the transform bounds", () => {
    expect(resolveSpriteObjectFit(false, false)).toBe("object-contain");
    expect(resolveSpriteObjectFit(undefined, false)).toBe("object-contain");

    const markup = renderToStaticMarkup(
      createElement(SpriteVisual, {
        assetUrl: "portrait.png",
        objectFit: resolveSpriteObjectFit(false, false),
      }),
    );
    expect(markup).toContain('class="w-full h-full object-contain"');
  });

  it("uses fill only for explicit Stretch Image or stretched-anchor behavior", () => {
    expect(resolveSpriteObjectFit(true, false)).toBe("object-fill");
    expect(resolveSpriteObjectFit(false, true)).toBe("object-fill");
  });

  it("uses alpha-preserving tint for plain images in both contain and fill modes", () => {
    const contain = renderToStaticMarkup(createElement(SpriteVisual, {
      assetUrl: "transparent.png",
      objectFit: "object-contain",
      tint: true,
      color: "#ff00ff",
    }));
    const fill = renderToStaticMarkup(createElement(SpriteVisual, {
      assetUrl: "transparent.png",
      objectFit: "object-fill",
      tint: true,
      color: "#ff00ff",
    }));
    expect(contain).toContain('class="w-full h-full object-contain"');
    expect(fill).toContain('class="w-full h-full object-fill"');
    expect(contain).toContain("filter:url(#applet-sprite-tint-");
    expect(fill).toContain("filter:url(#applet-sprite-tint-");
    expect(contain).toContain("feColorMatrix");
    expect(fill).toContain("feColorMatrix");
  });
});

describe("sprite renderer wiring", () => {
  const editorSource = readSource("../app/components/GameEngineApp.tsx");
  const runPreviewSource = readSource("../app/components/panels/RunPreview.tsx");
  const exportSource = readSource("../export-runtime/entry.ts");

  it("uses the same transparent background policy for editor roots and nested objects", () => {
    expect(editorSource).not.toContain("UV Pan");
    expect(editorSource).toContain("Tile (UV Repeat)");
    expect(editorSource).not.toContain("uvMode");
    expect(editorSource).toContain("getSpriteBackgroundColor(spriteComp)");
    expect(editorSource).toContain("getSpriteBackgroundColor(childSprite)");
    expect(editorSource.match(/getSpriteBackgroundColor\(/g)).toHaveLength(2);
    expect(editorSource).toContain("resolveSpriteObjectFit(spriteComp.stretch, forceSpriteFill)");
    expect(editorSource).toContain("resolveSpriteObjectFit(childSprite.stretch, forceChildFill)");
    expect(editorSource).not.toContain("spriteComp.assetUrl && !spriteComp.stretch");
    expect(editorSource).not.toContain("childSprite.assetUrl && !childSprite.stretch");
  });

  it("uses the same transparent background policy for run-preview roots and nested objects", () => {
    expect(runPreviewSource).not.toContain("uvMode");
    expect(runPreviewSource).toContain("getSpriteBackgroundColor(spriteComp)");
    expect(runPreviewSource).toContain("getSpriteBackgroundColor(childSprite)");
    expect(runPreviewSource.match(/getSpriteBackgroundColor\(/g)).toHaveLength(2);
    expect(runPreviewSource).toContain("resolveSpriteObjectFit(spriteComp.stretch, forceSpriteFill)");
    expect(runPreviewSource).toContain("resolveSpriteObjectFit(childSprite.stretch, forceChildFill)");
    expect(runPreviewSource).not.toContain("spriteComp.assetUrl && !spriteComp.stretch");
    expect(runPreviewSource).not.toContain("childSprite.assetUrl && !childSprite.stretch");
  });

  it("uses alpha-safe image fit and working UV Repeat in the exported runtime", () => {
    expect(exportSource).not.toContain("uvMode");
    expect(exportSource).toContain('spriteLayer.style.backgroundRepeat = "repeat"');
    expect(exportSource).toContain("normalizeTileScale(sprite.tileScale)");
    expect(exportSource).toContain("normalizeTileOffset(sprite.tileOffsetX)");
    expect(exportSource).toContain("getSpriteBackgroundColor(sprite)");
    expect(exportSource).toContain("resolveSpriteObjectFit(sprite.stretch, forceFill)");
    expect(exportSource).toContain("getSpriteTintColorMatrix(sprite.color)");
    expect(exportSource).toContain('matrix.setAttribute("values", tintMatrix)');
    expect(exportSource).not.toContain("sprite.assetUrl && !sprite.stretch");
  });
});

describe("sheetFrameInnerStyle — sprite-sheet cut without crop", () => {
  const rect = { x: 32, y: 16, w: 32, h: 32 };

  it("contain mode: uniform scale with the frame centered in the box", () => {
    const s = sheetFrameInnerStyle(rect, 64, 96, "contain", "sheet.png");
    // scale = min(64/32, 96/32) = 2 → visual 64×64; top = (96-64)/2 = 16.
    expect(s.transform).toBe("scale(2, 2)");
    expect(s.left).toBe("0px");
    expect(s.top).toBe("16px");
    expect(s.width).toBe("32px");
    expect(s.height).toBe("32px");
    expect(s.backgroundPosition).toBe("-32px -16px");
    expect(s.backgroundRepeat).toBe("no-repeat");
    expect(s.transformOrigin).toBe("top left");
  });

  it("fill mode: non-uniform stretch fills the whole box", () => {
    const s = sheetFrameInnerStyle(rect, 96, 64, "fill", "sheet.png");
    expect(s.transform).toBe("scale(3, 2)");
    expect(s.left).toBe("0px");
    expect(s.top).toBe("0px");
  });

  it("references the SAME image url — no copy, memory stays at one bitmap", () => {
    const s = sheetFrameInnerStyle(rect, 64, 64, "contain", "sheet.png");
    expect(s.backgroundImage).toBe('url("sheet.png")');
    expect(s.backgroundSize).toBeUndefined(); // background-size auto = saiz asal
  });

  it("guards against degenerate rects and boxes", () => {
    const s = sheetFrameInnerStyle({ x: 0, y: 0, w: 0, h: 0 }, 0, 0, "contain", "sheet.png");
    expect(Number.isFinite(parseFloat(s.transform.replace("scale(", "").split(",")[0]))).toBe(true);
  });
});
