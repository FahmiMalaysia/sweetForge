"use client";

import React, { useEffect, useState } from "react";
import {
  DEFAULT_TILE_SIZE,
  getSpriteTintColorMatrix,
  normalizeTileOffset,
  normalizeTileScale,
} from "@/lib/spriteRender";
import { SpriteTintFilterDefs, useSpriteTintFilterId } from "./SpriteTintFilter";

export { DEFAULT_TILE_SIZE, normalizeTileOffset, normalizeTileScale } from "@/lib/spriteRender";

/**
 * Shared sprite renderer for UV repeat / tiled textures.
 *
 * CSS percentage background sizes are relative to the OBJECT, which made the
 * old implementation stretch one texture across the entire object at scale 1.
 * This component resolves the image's intrinsic size once, then uses pixels so
 * a texture keeps a stable tile size in both the editor and the run preview.
 */

export type TileImageSize = {
  width: number;
  height: number;
};

const imageSizeCache = new Map<string, TileImageSize>();

function cssUrl(url: string): string {
  // Quote and escape the URL so data URLs and filenames with quotes remain valid
  // CSS values. React still applies the result through the style object.
  return `url("${url.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/[\r\n]/g, "")}")`;
}

export interface TiledSpriteProps {
  assetUrl: string;
  /** 1 = the image's natural size; 2 = twice as large; 0.5 = half size. */
  tileScale?: number;
  /** Horizontal UV offset in logical pixels. */
  tileOffsetX?: number;
  /** Vertical UV offset in logical pixels. */
  tileOffsetY?: number;
  opacity?: number;
  /** Multiply the texture RGB by `color` while preserving source alpha. */
  tint?: boolean;
  color?: string;
  className?: string;
}

/**
 * Render one repeating texture. The fallback size is deliberately stable while
 * an image is loading, then swaps to its natural size without changing state in
 * the parent object/component.
 */
export function TiledSprite({
  assetUrl,
  tileScale,
  tileOffsetX,
  tileOffsetY,
  opacity = 1,
  tint = false,
  color,
  className = "w-full h-full pointer-events-none",
}: TiledSpriteProps) {
  const tintFilterId = useSpriteTintFilterId("applet-tile-tint");
  const tintMatrix = tint && color ? getSpriteTintColorMatrix(color) : null;
  const tintFilter = tintMatrix ? `url(#${tintFilterId})` : undefined;
  const [loadedSize, setLoadedSize] = useState<{ src: string } & TileImageSize | null>(null);
  const cachedSize = imageSizeCache.get(assetUrl);
  const imageSize = cachedSize || (loadedSize?.src === assetUrl ? loadedSize : undefined);

  useEffect(() => {
    if (!assetUrl || imageSizeCache.has(assetUrl)) return;

    let cancelled = false;
    const image = new Image();
    image.onload = () => {
      if (cancelled || !image.naturalWidth || !image.naturalHeight) return;
      const size = { width: image.naturalWidth, height: image.naturalHeight };
      imageSizeCache.set(assetUrl, size);
      setLoadedSize({ src: assetUrl, ...size });
    };
    // A failed texture still gets the predictable fallback tile size.
    image.onerror = () => undefined;
    image.src = assetUrl;

    return () => {
      cancelled = true;
    };
  }, [assetUrl]);

  const scale = normalizeTileScale(tileScale);
  const width = Math.max(1, (imageSize?.width || DEFAULT_TILE_SIZE) * scale);
  const height = Math.max(1, (imageSize?.height || DEFAULT_TILE_SIZE) * scale);
  const safeOpacity = Number.isFinite(opacity) ? Math.min(1, Math.max(0, opacity)) : 1;

  const tilePosition = `${normalizeTileOffset(tileOffsetX)}px ${normalizeTileOffset(tileOffsetY)}px`;
  const tileSize = `${width}px ${height}px`;

  return (
    <div className="relative w-full h-full pointer-events-none">
      <SpriteTintFilterDefs id={tintFilterId} matrix={tintMatrix} />
      <div
        aria-hidden="true"
        className={className}
        style={{
          backgroundImage: cssUrl(assetUrl),
          backgroundRepeat: "repeat",
          backgroundSize: tileSize,
          backgroundPosition: tilePosition,
          opacity: safeOpacity,
          filter: tintFilter,
        }}
      />
    </div>
  );
}
