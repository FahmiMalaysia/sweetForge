// @ts-nocheck
/**
 * collisionMath — Shared collision math module.
 *
 * Supports 3 collider shapes:
 *  - box      (rotated rectangle, treated as 4-vertex polygon)
 *  - circle   (true circle, distance-based)
 *  - polygon  (arbitrary convex polygon, SAT-based)
 *
 * All functions return null when no collision, or { overlap, normalX, normalY }
 * where (normalX, normalY) is the unit vector pointing FROM object A TO object B,
 * and `overlap` is the minimum penetration depth (>= 0).
 *
 * Both physicsTick.ts (server-side resolution) and scriptEngine.ts (script-side
 * `collide_with`) import from this module so detection is consistent everywhere.
 */

export interface Vec2 { x: number; y: number; }
export interface CollisionResult {
  overlap: number;
  normalX: number; // unit, points from A to B
  normalY: number;
}

/** Rotate a point around origin (0,0) by angle in radians. */
export function rotatePoint(p: Vec2, angle: number): Vec2 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c };
}

/**
 * World-space vertices for a polygon collider.
 * Applies obj.transform.rot (degrees) + offset.
 * Falls back to a 50x50 square if no points defined.
 */
export function getWorldPolygon(obj: any, coll: any): Vec2[] {
  const angle = ((obj.transform?.rot || 0) * Math.PI) / 180;
  const ox = (obj.transform?.x || 0) + (coll.offsetX || 0);
  const oy = (obj.transform?.y || 0) + (coll.offsetY || 0);
  const raw = (coll.points && coll.points.length >= 3
    ? coll.points
    : [{ x: -25, y: -25 }, { x: 25, y: -25 }, { x: 25, y: 25 }, { x: -25, y: 25 }]);
  return raw.map((p: any) => {
    const r = rotatePoint({ x: Number(p.x || 0), y: Number(p.y || 0) }, angle);
    return { x: r.x + ox, y: r.y + oy };
  });
}

/** World-space circle: center + radius. */
export function getWorldCircle(obj: any, coll: any): { cx: number; cy: number; r: number } {
  const d = Math.max(5, Number(coll.width || coll.height || 50));
  return {
    cx: (obj.transform?.x || 0) + (coll.offsetX || 0),
    cy: (obj.transform?.y || 0) + (coll.offsetY || 0),
    r: d / 2,
  };
}

/** World-space corners for a box collider (rotated rectangle as 4-vertex polygon). */
export function getWorldBox(obj: any, coll: any): Vec2[] {
  const angle = ((obj.transform?.rot || 0) * Math.PI) / 180;
  const ox = (obj.transform?.x || 0) + (coll.offsetX || 0);
  const oy = (obj.transform?.y || 0) + (coll.offsetY || 0);
  const w = Math.max(5, Number(coll.width || 50));
  const h = Math.max(5, Number(coll.height || w));
  const corners: Vec2[] = [
    { x: -w / 2, y: -h / 2 },
    { x: w / 2, y: -h / 2 },
    { x: w / 2, y: h / 2 },
    { x: -w / 2, y: h / 2 },
  ];
  return corners.map((p) => {
    const r = rotatePoint(p, angle);
    return { x: r.x + ox, y: r.y + oy };
  });
}

/** Returns polygon vertices for box/polygon colliders, empty array for circle. */
export function getWorldPoly(obj: any, coll: any): Vec2[] {
  const t = coll.collisionType || "box";
  if (t === "circle") return [];
  if (t === "polygon") return getWorldPolygon(obj, coll);
  return getWorldBox(obj, coll);
}

/** Point-in-polygon test (ray casting). */
export function pointInPolygon(p: Vec2, verts: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = verts.length - 1; i < verts.length; j = i++) {
    const xi = verts[i].x, yi = verts[i].y;
    const xj = verts[j].x, yj = verts[j].y;
    const intersect =
      yi > p.y !== yj > p.y &&
      p.x < ((xj - xi) * (p.y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** SAT polygon vs polygon. Returns null or { overlap, normal } (normal from A to B). */
export function satPolyPoly(vertsA: Vec2[], vertsB: Vec2[]): CollisionResult | null {
  if (vertsA.length < 3 || vertsB.length < 3) return null;
  const axes: Vec2[] = [];
  for (const verts of [vertsA, vertsB]) {
    for (let i = 0; i < verts.length; i++) {
      const p1 = verts[i];
      const p2 = verts[(i + 1) % verts.length];
      const edge = { x: p2.x - p1.x, y: p2.y - p1.y };
      const len = Math.hypot(edge.x, edge.y);
      if (len < 1e-6) continue;
      axes.push({ x: -edge.y / len, y: edge.x / len });
    }
  }
  let minOverlap = Infinity;
  let minAxis: Vec2 = { x: 1, y: 0 };
  for (const axis of axes) {
    let minA = Infinity, maxA = -Infinity;
    for (const v of vertsA) {
      const d = v.x * axis.x + v.y * axis.y;
      if (d < minA) minA = d;
      if (d > maxA) maxA = d;
    }
    let minB = Infinity, maxB = -Infinity;
    for (const v of vertsB) {
      const d = v.x * axis.x + v.y * axis.y;
      if (d < minB) minB = d;
      if (d > maxB) maxB = d;
    }
    const overlap = Math.min(maxA, maxB) - Math.max(minA, minB);
    if (overlap <= 0) return null;
    if (overlap < minOverlap) {
      minOverlap = overlap;
      minAxis = axis;
    }
  }
  // Make normal point from A to B (using centroid direction).
  let cAx = 0, cAy = 0, cBx = 0, cBy = 0;
  for (const v of vertsA) { cAx += v.x; cAy += v.y; }
  for (const v of vertsB) { cBx += v.x; cBy += v.y; }
  cAx /= vertsA.length; cAy /= vertsA.length;
  cBx /= vertsB.length; cBy /= vertsB.length;
  if ((cBx - cAx) * minAxis.x + (cBy - cAy) * minAxis.y < 0) {
    minAxis = { x: -minAxis.x, y: -minAxis.y };
  }
  return { overlap: minOverlap, normalX: minAxis.x, normalY: minAxis.y };
}

/** Circle vs circle. Normal from A (c1) to B (c2). */
export function circleCircle(c1: { cx: number; cy: number; r: number }, c2: { cx: number; cy: number; r: number }): CollisionResult | null {
  const dx = c2.cx - c1.cx;
  const dy = c2.cy - c1.cy;
  const dist = Math.hypot(dx, dy);
  const rsum = c1.r + c2.r;
  if (dist >= rsum) return null;
  if (dist < 1e-6) return { overlap: rsum, normalX: 1, normalY: 0 };
  return { overlap: rsum - dist, normalX: dx / dist, normalY: dy / dist };
}

/**
 * Circle vs polygon. Normal returned points FROM polygon TO circle.
 * Caller is responsible for flipping if they want A=circle, B=polygon.
 */
export function circlePolygon(c: { cx: number; cy: number; r: number }, verts: Vec2[]): CollisionResult | null {
  if (verts.length < 3) return null;
  let closestDistSq = Infinity;
  let closestX = 0, closestY = 0;
  for (let i = 0; i < verts.length; i++) {
    const a = verts[i];
    const b = verts[(i + 1) % verts.length];
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const abLenSq = abx * abx + aby * aby;
    let t = 0;
    if (abLenSq > 1e-6) {
      t = ((c.cx - a.x) * abx + (c.cy - a.y) * aby) / abLenSq;
      t = Math.max(0, Math.min(1, t));
    }
    const px = a.x + abx * t;
    const py = a.y + aby * t;
    const dx = c.cx - px;
    const dy = c.cy - py;
    const distSq = dx * dx + dy * dy;
    if (distSq < closestDistSq) {
      closestDistSq = distSq;
      closestX = px;
      closestY = py;
    }
  }
  const dist = Math.sqrt(closestDistSq);
  const inside = pointInPolygon({ x: c.cx, y: c.cy }, verts);
  if (inside) {
    // Center inside polygon — push circle out toward closest edge.
    const dx = c.cx - closestX;
    const dy = c.cy - closestY;
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) return { overlap: c.r, normalX: 1, normalY: 0 };
    return { overlap: c.r + dist, normalX: dx / len, normalY: dy / len };
  }
  if (dist >= c.r) return null;
  if (dist < 1e-6) return { overlap: c.r, normalX: 1, normalY: 0 };
  // Normal points from polygon (closest point) to circle center.
  const dx = c.cx - closestX;
  const dy = c.cy - closestY;
  return { overlap: c.r - dist, normalX: dx / dist, normalY: dy / dist };
}

/**
 * Generic collision test between two objects' colliders.
 * Returns { overlap, normalX, normalY } where normal points FROM objA TO objB.
 * Returns null if no collision.
 */
export function testCollision(objA: any, collA: any, objB: any, collB: any): CollisionResult | null {
  const typeA = collA.collisionType || "box";
  const typeB = collB.collisionType || "box";

  // Circle vs Circle
  if (typeA === "circle" && typeB === "circle") {
    const c1 = getWorldCircle(objA, collA);
    const c2 = getWorldCircle(objB, collB);
    return circleCircle(c1, c2);
  }

  // Circle (A) vs Polygon (B)
  if (typeA === "circle" && typeB !== "circle") {
    const c = getWorldCircle(objA, collA);
    const verts = getWorldPoly(objB, collB);
    // circlePolygon returns normal pointing FROM poly TO circle.
    // We want FROM A (circle) TO B (poly) → flip.
    const r = circlePolygon(c, verts);
    if (!r) return null;
    return { overlap: r.overlap, normalX: -r.normalX, normalY: -r.normalY };
  }

  // Polygon (A) vs Circle (B)
  if (typeA !== "circle" && typeB === "circle") {
    const verts = getWorldPoly(objA, collA);
    const c = getWorldCircle(objB, collB);
    // circlePolygon returns normal pointing FROM poly TO circle = FROM A TO B. Correct.
    return circlePolygon(c, verts);
  }

  // Polygon vs Polygon (both boxes and polygons go through SAT)
  const vA = getWorldPoly(objA, collA);
  const vB = getWorldPoly(objB, collB);
  return satPolyPoly(vA, vB);
}

/**
 * computeContactPoint — world-space contact point between two colliders that
 * testCollision() already reported as overlapping.
 *
 * WHY: the physics solver needs the contact POINT to apply impulses with
 * torque (τ = r × J). Without it, impulses are applied at the centre of mass
 * and off-centre objects (e.g. a cube hanging halfway off a pole) never
 * topple — the "static equilibrium looks wrong" bug.
 *
 * Strategy (poly vs poly): collect every vertex of A inside B, every vertex
 * of B inside A, and all edge-edge intersection points, then average them —
 * this approximates the contact manifold centre. A box resting flat on the
 * floor yields 2 bottom corners → average sits under the COM (zero torque).
 * A box hanging off an edge yields a corner cluster OUTSIDE the COM →
 * non-zero torque → it tips.
 *
 * Circle involvement: use the point on the non-circle shape closest to the
 * circle centre (recomputed here — circlePolygon does not return it).
 * Circle vs circle: point midway between the two surfaces along the centre
 * line.
 *
 * Always returns a finite point (falls back to the midpoint between shape
 * centres for degenerate cases) so the solver can rely on it.
 */
export function computeContactPoint(objA: any, collA: any, objB: any, collB: any): Vec2 {
  const typeA = collA.collisionType || "box";
  const typeB = collB.collisionType || "box";

  // --- circle vs circle: midpoint of the overlapping surfaces ---
  if (typeA === "circle" && typeB === "circle") {
    const c1 = getWorldCircle(objA, collA);
    const c2 = getWorldCircle(objB, collB);
    const dx = c2.cx - c1.cx;
    const dy = c2.cy - c1.cy;
    const dist = Math.hypot(dx, dy);
    if (dist < 1e-6) return { x: c1.cx, y: c1.cy };
    const t = c1.r / (c1.r + c2.r);
    return { x: c1.cx + dx * t, y: c1.cy + dy * t };
  }

  // --- circle vs poly: closest point on the poly to the circle centre ---
  if (typeA === "circle" || typeB === "circle") {
    const circleObj = typeA === "circle" ? objA : objB;
    const circleColl = typeA === "circle" ? collA : collB;
    const polyObj = typeA === "circle" ? objB : objA;
    const polyColl = typeA === "circle" ? collB : collA;
    const c = getWorldCircle(circleObj, circleColl);
    const verts = getWorldPoly(polyObj, polyColl);
    let bestDistSq = Infinity;
    let bestX = c.cx, bestY = c.cy;
    for (let i = 0; i < verts.length; i++) {
      const a = verts[i];
      const b = verts[(i + 1) % verts.length];
      const abx = b.x - a.x, aby = b.y - a.y;
      const abLenSq = abx * abx + aby * aby;
      let t = 0;
      if (abLenSq > 1e-6) {
        t = ((c.cx - a.x) * abx + (c.cy - a.y) * aby) / abLenSq;
        t = Math.max(0, Math.min(1, t));
      }
      const px = a.x + abx * t, py = a.y + aby * t;
      const dx = c.cx - px, dy = c.cy - py;
      const distSq = dx * dx + dy * dy;
      if (distSq < bestDistSq) { bestDistSq = distSq; bestX = px; bestY = py; }
    }
    return { x: bestX, y: bestY };
  }

  // --- poly vs poly: manifold approximation ---
  const vA = getWorldPoly(objA, collA);
  const vB = getWorldPoly(objB, collB);
  const pts: Vec2[] = [];
  for (const v of vA) if (pointInPolygon(v, vB)) pts.push(v);
  for (const v of vB) if (pointInPolygon(v, vA)) pts.push(v);
  // Edge-edge intersections (catches the "+"-style contacts where no vertex
  // is inside the other shape).
  for (let i = 0; i < vA.length; i++) {
    const a1 = vA[i], a2 = vA[(i + 1) % vA.length];
    for (let j = 0; j < vB.length; j++) {
      const b1 = vB[j], b2 = vB[(j + 1) % vB.length];
      const hit = segmentIntersection(a1, a2, b1, b2);
      if (hit) pts.push(hit);
    }
  }
  if (pts.length > 0) {
    let sx = 0, sy = 0;
    for (const p of pts) { sx += p.x; sy += p.y; }
    return { x: sx / pts.length, y: sy / pts.length };
  }
  // Fallback: midpoint between the two shape centres (finite, stable).
  let cAx = 0, cAy = 0, cBx = 0, cBy = 0;
  for (const v of vA) { cAx += v.x; cAy += v.y; }
  for (const v of vB) { cBx += v.x; cBy += v.y; }
  if (vA.length > 0) { cAx /= vA.length; cAy /= vA.length; }
  if (vB.length > 0) { cBx /= vB.length; cBy /= vB.length; }
  return { x: (cAx + cBx) / 2, y: (cAy + cBy) / 2 };
}

/** Segment-segment intersection point, or null if the segments don't cross. */
export function segmentIntersection(p1: Vec2, p2: Vec2, p3: Vec2, p4: Vec2): Vec2 | null {
  const d1x = p2.x - p1.x, d1y = p2.y - p1.y;
  const d2x = p4.x - p3.x, d2y = p4.y - p3.y;
  const denom = d1x * d2y - d1y * d2x;
  if (Math.abs(denom) < 1e-9) return null; // parallel
  const t = ((p3.x - p1.x) * d2y - (p3.y - p1.y) * d2x) / denom;
  const u = ((p3.x - p1.x) * d1y - (p3.y - p1.y) * d1x) / denom;
  if (t < -1e-6 || t > 1 + 1e-6 || u < -1e-6 || u > 1 + 1e-6) return null;
  return { x: p1.x + d1x * t, y: p1.y + d1y * t };
}

/**
 * AABB bounds for an object's collider — used for fast broad-phase pre-check
 * and for the resting-contact detection (object exactly on top of floor).
 * Same shape as old `collisionBounds` so existing code can keep using it.
 */
export function aabbBounds(obj: any, coll: any) {
  const ox = coll.offsetX || 0;
  const oy = coll.offsetY || 0;
  if (coll.collisionType === "circle") {
    const d = Math.max(5, Number(coll.width || coll.height || 50));
    return {
      left: (obj.transform?.x || 0) + ox - d / 2,
      right: (obj.transform?.x || 0) + ox + d / 2,
      top: (obj.transform?.y || 0) + oy - d / 2,
      bottom: (obj.transform?.y || 0) + oy + d / 2,
      width: d,
      height: d,
    };
  }
  if (coll.collisionType === "polygon" && coll.points && coll.points.length >= 3) {
    // For rotated polygons we still need AABB of the rotated vertices.
    const angle = ((obj.transform?.rot || 0) * Math.PI) / 180;
    const verts = coll.points.map((p: any) => {
      const c = Math.cos(angle), s = Math.sin(angle);
      const x = Number(p.x || 0), y = Number(p.y || 0);
      return { x: x * c - y * s, y: x * s + y * c };
    });
    const xs = verts.map((v: any) => v.x);
    const ys = verts.map((v: any) => v.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minY = Math.min(...ys), maxY = Math.max(...ys);
    return {
      left: (obj.transform?.x || 0) + ox + minX,
      right: (obj.transform?.x || 0) + ox + maxX,
      top: (obj.transform?.y || 0) + oy + minY,
      bottom: (obj.transform?.y || 0) + oy + maxY,
      width: maxX - minX,
      height: maxY - minY,
    };
  }
  // box (rotated rectangle)
  const angle = ((obj.transform?.rot || 0) * Math.PI) / 180;
  const w = Math.max(5, Number(coll.width || 50));
  const h = Math.max(5, Number(coll.height || w));
  const corners = [
    { x: -w / 2, y: -h / 2 },
    { x: w / 2, y: -h / 2 },
    { x: w / 2, y: h / 2 },
    { x: -w / 2, y: h / 2 },
  ].map((p) => {
    const c = Math.cos(angle), s = Math.sin(angle);
    return { x: p.x * c - p.y * s, y: p.x * s + p.y * c };
  });
  const xs = corners.map((v) => v.x);
  const ys = corners.map((v) => v.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  return {
    left: (obj.transform?.x || 0) + ox + minX,
    right: (obj.transform?.x || 0) + ox + maxX,
    top: (obj.transform?.y || 0) + oy + minY,
    bottom: (obj.transform?.y || 0) + oy + maxY,
    width: maxX - minX,
    height: maxY - minY,
  };
}
