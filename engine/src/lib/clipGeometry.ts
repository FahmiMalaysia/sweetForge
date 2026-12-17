export type ClipPoint = { x: number; y: number };

export interface ClipFrame {
  x: number;
  y: number;
  rotation?: number;
  width: number;
  height: number;
}

export interface ClipShapeData {
  shape?: "rect" | "polygon" | string;
  points?: unknown;
  inset?: number;
}

const DEFAULT_DIMENSION = 50;
const EPSILON = 1e-8;

function finiteNumber(value: unknown, fallback: number): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function dimension(value: unknown): number {
  const parsed = Math.abs(finiteNumber(value, DEFAULT_DIMENSION));
  return parsed > EPSILON ? parsed : DEFAULT_DIMENSION;
}

function safeCenter(value: unknown): number {
  return finiteNumber(value, 0);
}

function safeRotation(value: unknown): number {
  return finiteNumber(value, 0) * (Math.PI / 180);
}

/** A rectangle centered at (0, 0), expressed in the clip object's local pixels. */
export function createDefaultClipPoints(width: number, height: number): ClipPoint[] {
  const halfWidth = dimension(width) / 2;
  const halfHeight = dimension(height) / 2;
  return [
    { x: -halfWidth, y: -halfHeight },
    { x: halfWidth, y: -halfHeight },
    { x: halfWidth, y: halfHeight },
    { x: -halfWidth, y: halfHeight },
  ];
}

/**
 * Return a safe, usable polygon. Old or incomplete polygon clips intentionally
 * fall back to the clip object's bounds so editor, Run, and export agree.
 */
export function getClipPolygonPoints(
  points: unknown,
  width: number,
  height: number,
): ClipPoint[] {
  const clean = Array.isArray(points)
    ? points
        .filter((point): point is Record<string, unknown> => !!point && typeof point === "object")
        .map((point) => ({
          x: finiteNumber(point.x, Number.NaN),
          y: finiteNumber(point.y, Number.NaN),
        }))
        .filter((point) => Number.isFinite(point.x) && Number.isFinite(point.y))
    : [];

  return clean.length >= 3 ? clean : createDefaultClipPoints(width, height);
}

/**
 * Insert at a requested edge, or (for the inspector's Add Vertex button) on
 * the longest edge so the new point is immediately visible and useful.
 */
export function insertClipPolygonVertex(
  points: unknown,
  width: number,
  height: number,
  afterIndex?: number,
): ClipPoint[] {
  const current = getClipPolygonPoints(points, width, height);
  let edgeIndex = Number.isInteger(afterIndex) && afterIndex! >= 0 && afterIndex! < current.length
    ? afterIndex!
    : 0;

  if (!Number.isInteger(afterIndex) || afterIndex! < 0 || afterIndex! >= current.length) {
    let longestLength = -1;
    current.forEach((point, index) => {
      const next = current[(index + 1) % current.length];
      const length = Math.hypot(next.x - point.x, next.y - point.y);
      if (length > longestLength) {
        longestLength = length;
        edgeIndex = index;
      }
    });
  }

  const start = current[edgeIndex];
  const end = current[(edgeIndex + 1) % current.length];
  const midpoint = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
  return [
    ...current.slice(0, edgeIndex + 1),
    midpoint,
    ...current.slice(edgeIndex + 1),
  ];
}

/** Keep polygon clips valid: their editor and runtime require at least 3 points. */
export function removeClipPolygonVertex(
  points: unknown,
  index: number,
  width: number,
  height: number,
): ClipPoint[] {
  const current = getClipPolygonPoints(points, width, height);
  if (current.length <= 3 || !Number.isInteger(index) || index < 0 || index >= current.length) {
    return current;
  }
  return current.filter((_, pointIndex) => pointIndex !== index);
}

/** A stable visual center for the small move handle. */
export function getClipPolygonCenter(points: readonly ClipPoint[]): ClipPoint {
  if (points.length === 0) return { x: 0, y: 0 };
  const sum = points.reduce(
    (center, point) => ({ x: center.x + point.x, y: center.y + point.y }),
    { x: 0, y: 0 },
  );
  return { x: sum.x / points.length, y: sum.y / points.length };
}

function getRectClipPoints(width: number, height: number, inset: unknown): ClipPoint[] {
  const safeWidth = dimension(width);
  const safeHeight = dimension(height);
  const safeInset = Math.max(0, finiteNumber(inset, 0));
  const innerWidth = Math.max(0, safeWidth - safeInset * 2);
  const innerHeight = Math.max(0, safeHeight - safeInset * 2);
  const halfWidth = innerWidth / 2;
  const halfHeight = innerHeight / 2;
  return [
    { x: -halfWidth, y: -halfHeight },
    { x: halfWidth, y: -halfHeight },
    { x: halfWidth, y: halfHeight },
    { x: -halfWidth, y: halfHeight },
  ];
}

function rotate(point: ClipPoint, radians: number): ClipPoint {
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return { x: point.x * cos - point.y * sin, y: point.x * sin + point.y * cos };
}

function pointOnSegment(point: ClipPoint, a: ClipPoint, b: ClipPoint): boolean {
  const cross = (point.y - a.y) * (b.x - a.x) - (point.x - a.x) * (b.y - a.y);
  if (Math.abs(cross) > EPSILON) return false;
  const dot = (point.x - a.x) * (b.x - a.x) + (point.y - a.y) * (b.y - a.y);
  if (dot < -EPSILON) return false;
  const lengthSquared = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
  return dot <= lengthSquared + EPSILON;
}

function isConvexPolygon(points: readonly ClipPoint[]): boolean {
  let direction = 0;
  for (let index = 0; index < points.length; index += 1) {
    const a = points[index];
    const b = points[(index + 1) % points.length];
    const c = points[(index + 2) % points.length];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) <= EPSILON) continue;
    const nextDirection = Math.sign(cross);
    if (direction && nextDirection !== direction) return false;
    direction = nextDirection;
  }
  return direction !== 0;
}

function pointInPolygon(point: ClipPoint, polygon: readonly ClipPoint[]): boolean {
  let inside = false;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index++) {
    const current = polygon[index];
    const prior = polygon[previous];
    if (pointOnSegment(point, prior, current)) return true;
    const crosses = (current.y > point.y) !== (prior.y > point.y);
    if (crosses) {
      const xAtY = ((prior.x - current.x) * (point.y - current.y)) / (prior.y - current.y) + current.x;
      if (point.x < xAtY) inside = !inside;
    }
  }
  return inside;
}

function formatPixel(value: number): string {
  const rounded = Math.abs(value) < EPSILON ? 0 : Number(value.toFixed(3));
  return `${rounded}px`;
}

/**
 * Compute the CSS clip-path for one flattened child. Clip geometry is first
 * rotated into world space, then inverse-rotated into the child's local box.
 * This keeps editor Run and published export in sync for rotated clips and
 * children instead of assuming both are axis-aligned.
 */
export function buildClipPathForChild(
  clip: ClipShapeData & { width: number; height: number },
  clipFrame: ClipFrame,
  childFrame: ClipFrame,
): string | undefined {
  const clipWidth = dimension(clip.width);
  const clipHeight = dimension(clip.height);
  const childWidth = dimension(childFrame.width);
  const childHeight = dimension(childFrame.height);
  const clipPoints = clip.shape === "polygon"
    ? getClipPolygonPoints(clip.points, clipWidth, clipHeight)
    : getRectClipPoints(clipWidth, clipHeight, clip.inset);

  const clipRotation = safeRotation(clipFrame.rotation);
  const childRotation = safeRotation(childFrame.rotation);
  const clipX = safeCenter(clipFrame.x);
  const clipY = safeCenter(clipFrame.y);
  const childX = safeCenter(childFrame.x);
  const childY = safeCenter(childFrame.y);

  const childLocalPolygon = clipPoints.map((point) => {
    const rotated = rotate(point, clipRotation);
    const worldX = clipX + rotated.x;
    const worldY = clipY + rotated.y;
    const dx = worldX - childX;
    const dy = worldY - childY;
    // Inverse-rotate the world delta into the child's untransformed box space.
    const local = rotate({ x: dx, y: dy }, -childRotation);
    return { x: local.x + childWidth / 2, y: local.y + childHeight / 2 };
  });

  // A zero-area inset rectangle clips every pixel. Avoid handing browsers a
  // degenerate rotated polygon whose rasterization can vary by implementation.
  if (clip.shape !== "polygon") {
    const inset = Math.max(0, finiteNumber(clip.inset, 0));
    if (clipWidth - inset * 2 <= EPSILON || clipHeight - inset * 2 <= EPSILON) {
      return "polygon(0px 0px, 0px 0px, 0px 0px, 0px 0px)";
    }
  }

  // Convex regions that fully contain the child's box need no CSS clip at all.
  // Besides saving work, this preserves the existing fully-inside behavior.
  if (isConvexPolygon(childLocalPolygon)) {
    const childCorners: ClipPoint[] = [
      { x: 0, y: 0 },
      { x: childWidth, y: 0 },
      { x: childWidth, y: childHeight },
      { x: 0, y: childHeight },
    ];
    if (childCorners.every((corner) => pointInPolygon(corner, childLocalPolygon))) {
      return undefined;
    }
  }

  const minX = Math.min(...childLocalPolygon.map((point) => point.x));
  const maxX = Math.max(...childLocalPolygon.map((point) => point.x));
  const minY = Math.min(...childLocalPolygon.map((point) => point.y));
  const maxY = Math.max(...childLocalPolygon.map((point) => point.y));
  if (maxX < 0 || minX > childWidth || maxY < 0 || minY > childHeight) {
    return "polygon(0px 0px, 0px 0px, 0px 0px, 0px 0px)";
  }

  return `polygon(${childLocalPolygon
    .map((point) => `${formatPixel(point.x)} ${formatPixel(point.y)}`)
    .join(", ")})`;
}
