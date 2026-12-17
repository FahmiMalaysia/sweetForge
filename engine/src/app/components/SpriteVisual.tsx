"use client";

import React from "react";
import { getSpriteTintColorMatrix, type SheetFrameRect } from "@/lib/spriteRender";
import { SpriteTintFilterDefs, useSpriteTintFilterId } from "./SpriteTintFilter";
import { SheetFrameView } from "./SheetFrameView";

/**
 * Shared sprite renderer used by the editor and Run preview. A plain image is
 * used in every non-tiled mode so the source alpha channel remains intact;
 * `object-fit` controls contain/stretch behavior without painting the image's
 * transparent pixels. Tiling is handled separately by TiledSprite.
 *
 * Sprite-sheet mode: bila `frameRect` ada, render sub-rectangle frame daripada
 * image yang sama (tanpa crop — jimat memori) melalui SheetFrameView.
 */
export interface SpriteVisualProps {
  assetUrl: string;
  color?: string;
  tint?: boolean;
  objectFit?: "object-fill" | "object-contain";
  opacity?: number;
  alt?: string;
  /** Frame aktif sprite sheet (runtime state daripada animation playback). */
  frameRect?: SheetFrameRect | null;
}

export function SpriteVisual({
  assetUrl,
  color,
  tint = false,
  objectFit = "object-contain",
  opacity = 1,
  alt = "",
  frameRect = null,
}: SpriteVisualProps) {
  const safeOpacity = Number.isFinite(opacity) ? Math.min(1, Math.max(0, opacity)) : 1;
  const tintFilterId = useSpriteTintFilterId();
  const tintMatrix = tint && color ? getSpriteTintColorMatrix(color) : null;
  const tintFilter = tintMatrix ? `url(#${tintFilterId})` : undefined;

  if (frameRect) {
    return (
      <div className="relative w-full h-full pointer-events-none">
        <SpriteTintFilterDefs id={tintFilterId} matrix={tintMatrix} />
        {/* FIX (SCALE BUG): sheet frame guna mode "fill" — frame memenuhi
            objek penuh, jadi bila objek di-scale, sprite BERUBAH saiz ikut
            kedua-dua paksi. Dulu guna "contain" (letterbox): frame lebih
            tinggi dari lebar buat scaling X axis tak nampak kesan — sprite
            kekal saiz walau objek dibesarkan (bug laporan user). */}
        <SheetFrameView
          url={assetUrl}
          rect={frameRect}
          mode="fill"
          className="w-full h-full"
          style={{ opacity: safeOpacity, filter: tintFilter }}
        />
      </div>
    );
  }

  return (
    <div className="relative w-full h-full pointer-events-none">
      <SpriteTintFilterDefs id={tintFilterId} matrix={tintMatrix} />
      <img
        src={assetUrl}
        alt={alt}
        className={`w-full h-full ${objectFit}`}
        style={{ opacity: safeOpacity, filter: tintFilter }}
        draggable={false}
      />
    </div>
  );
}
