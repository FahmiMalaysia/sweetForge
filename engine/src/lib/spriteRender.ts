/**
 * Resolve the image's object-fit mode. Without Stretch Image (or a stretched
 * screen anchor), contain the bitmap within its transform bounds and preserve
 * its aspect ratio. Fill is reserved for explicit stretch/fill behavior.
 */
export function resolveSpriteObjectFit(
  stretchImage?: boolean | null,
  forceFill?: boolean | null,
): "object-contain" | "object-fill" {
  // Keep both complete utility classes literal so Tailwind can emit them.
  return stretchImage || forceFill ? "object-fill" : "object-contain";
}

export const DEFAULT_TILE_SIZE = 64;
export const MAX_TILE_SCALE = 64;
export const MAX_TILE_OFFSET = 1_000_000;

/** Normalize UV Repeat scale identically in editor, Run, and standalone export. */
export function normalizeTileScale(value: unknown): number {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return 1;
  return Math.min(MAX_TILE_SCALE, Math.max(0, numeric));
}

/** Normalize tile offsets so malformed legacy data cannot produce invalid CSS. */
export function normalizeTileOffset(value: unknown): number {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return 0;
  return Math.min(MAX_TILE_OFFSET, Math.max(-MAX_TILE_OFFSET, numeric));
}

/**
 * Return the wrapper color behind a sprite. Once an image is assigned, the
 * bitmap's own alpha channel must remain authoritative; transform/stretch and
 * anchoring only change image geometry and must not paint transparent pixels.
 * Flat-color sprites (no asset URL) still use their configured color.
 */
export function getSpriteBackgroundColor(
  sprite?: { assetUrl?: string | null; color?: string | null } | null,
): string {
  if (!sprite) return "transparent";
  if (sprite.assetUrl) return "transparent";
  return sprite.color || "transparent";
}

interface ParsedTintColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

function channel(value: string): number | null {
  const input = value.trim();
  const number = Number.parseFloat(input);
  if (!Number.isFinite(number)) return null;
  return Math.max(0, Math.min(1, input.endsWith("%") ? number / 100 : number / 255));
}

function alphaChannel(value: string | undefined): number {
  if (!value) return 1;
  const input = value.trim();
  const number = Number.parseFloat(input);
  if (!Number.isFinite(number)) return 1;
  return Math.max(0, Math.min(1, input.endsWith("%") ? number / 100 : number));
}

function parseTintColor(color: string): ParsedTintColor | null {
  const value = color.trim().toLowerCase();
  if (!value) return null;
  const named: Record<string, string> = {
    black: "#000000",
    white: "#ffffff",
    red: "#ff0000",
    green: "#008000",
    blue: "#0000ff",
    yellow: "#ffff00",
    cyan: "#00ffff",
    magenta: "#ff00ff",
    gray: "#808080",
    grey: "#808080",
    orange: "#ffa500",
    purple: "#800080",
    transparent: "#ffffff00",
  };
  const normalized = named[value] || value;

  if (normalized.startsWith("#")) {
    const hex = normalized.slice(1);
    if (/^[\da-f]{3}$/i.test(hex)) {
      return {
        r: parseInt(hex[0] + hex[0], 16) / 255,
        g: parseInt(hex[1] + hex[1], 16) / 255,
        b: parseInt(hex[2] + hex[2], 16) / 255,
        a: 1,
      };
    }
    if (/^[\da-f]{4}$/i.test(hex)) {
      return {
        r: parseInt(hex[0] + hex[0], 16) / 255,
        g: parseInt(hex[1] + hex[1], 16) / 255,
        b: parseInt(hex[2] + hex[2], 16) / 255,
        a: parseInt(hex[3] + hex[3], 16) / 255,
      };
    }
    if (/^[\da-f]{6}$/i.test(hex) || /^[\da-f]{8}$/i.test(hex)) {
      return {
        r: parseInt(hex.slice(0, 2), 16) / 255,
        g: parseInt(hex.slice(2, 4), 16) / 255,
        b: parseInt(hex.slice(4, 6), 16) / 255,
        a: hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1,
      };
    }
    return null;
  }

  const rgb = /^rgba?\((.*)\)$/i.exec(normalized);
  if (!rgb) return null;
  const parts = rgb[1].split("/");
  let channels = parts[0].trim().split(/[,\s]+/).filter(Boolean);
  let alpha = parts[1]?.trim();
  if (channels.length === 4 && !alpha) alpha = channels.pop() || "";
  if (channels.length !== 3) return null;
  const [r, g, b] = channels.map(channel);
  if (r === null || g === null || b === null) return null;
  return { r, g, b, a: alphaChannel(alpha) };
}

/**
 * Build a per-channel multiply tint as an SVG color matrix. Unlike a colored
 * overlay, this transforms RGB in-place and leaves source alpha exactly as-is,
 * including antialiased/semi-transparent edges.
 */
export function getSpriteTintColorMatrix(color: string): string | null {
  const tint = parseTintColor(color);
  if (!tint) return null;
  const factor = (value: number) => Number((1 - tint.a * (1 - value)).toFixed(6));
  const r = factor(tint.r);
  const g = factor(tint.g);
  const b = factor(tint.b);
  return `${r} 0 0 0 0 0 ${g} 0 0 0 0 0 ${b} 0 0 0 0 0 1 0`;
}

/** Satu petak frame dalam sprite sheet (koordinat pixel image asal). */
export interface SheetFrameRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Sprite-sheet frame display style — "potong tanpa crop".
 *
 * Mengembalikan style DOM/React untuk SATU div yang memaparkan sub-rectangle
 * `rect` daripada image `url`, diskala masuk kotak `boxW × boxH`.
 * Image asal TIDAK diduplikasi: background-image rujuk url yang sama
 * (background-size auto = saiz asal), background-position menggeser supaya
 * hanya petak frame yang nampak, transform:scale menyesuaikan saiz paparan.
 * Satu image dalam memori → berapa-banyak frame animasi pun jimat.
 *
 * - mode "contain": skala seragam (macam object-fit: contain), frame di-center.
 * - mode "fill":    stretch tak seragam penuh kotak (macam object-fit: fill).
 *
 * Style ini boleh dipakai terus sebagai React `style` ATAU
 * `Object.assign(el.style, ...)` dalam runtime DOM tulen (entry.ts).
 */
export function sheetFrameInnerStyle(
  rect: SheetFrameRect,
  boxW: number,
  boxH: number,
  mode: "contain" | "fill",
  url: string,
): Record<string, string> {
  const w = Math.max(0.0001, Number(rect.w) || 0.0001);
  const h = Math.max(0.0001, Number(rect.h) || 0.0001);
  const bw = Math.max(0, Number(boxW) || 0);
  const bh = Math.max(0, Number(boxH) || 0);
  let sx = bw / w;
  let sy = bh / h;
  let left = 0;
  let top = 0;
  if (mode !== "fill") {
    const s = Math.min(sx, sy);
    sx = s;
    sy = s;
    left = (bw - w * s) / 2;
    top = (bh - h * s) / 2;
  }
  return {
    position: "absolute",
    left: `${left}px`,
    top: `${top}px`,
    width: `${w}px`,
    height: `${h}px`,
    backgroundImage: `url("${String(url).replace(/"/g, '\\"')}")`,
    backgroundRepeat: "no-repeat",
    backgroundPosition: `${-Number(rect.x) || 0}px ${-Number(rect.y) || 0}px`,
    transform: `scale(${sx}, ${sy})`,
    transformOrigin: "top left",
  };
}
