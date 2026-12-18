/**
 * Anchor Utilities — responsive layout math shared by the editor and runtime.
 *
 * Coordinate convention
 * ---------------------
 * The game uses a logical canvas whose origin is at its centre:
 *   x = -logicalWidth / 2 ... +logicalWidth / 2
 *   y = -logicalHeight / 2 ... +logicalHeight / 2
 *
 * `free` gameplay objects keep that absolute, centre-relative coordinate.
 * A free object with `ui=true` instead uses top-left screen offsets. For an
 * anchored object, Transform.x/y are offsets from the selected screen anchor.
 * The object is positioned by this module, never by hard-coded device pixels.
 * Edge anchors use the object's edge as the pivot, so (0, 0) at `tl` really
 * means the object's top-left edge is at the visible top-left edge — it is not
 * placed half outside the screen.
 */
import type { AnchorPreset, Transform } from "./types";

export type VisibleRegion = {
  left: number;
  top: number;
  right: number;
  bottom: number;
  w: number;
  h: number;
};

const finite = (value: unknown, fallback = 0): number => {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
};

/** Normalized anchor point [0..1, 0..1] inside a visible region. */
export function getAnchorNorm(anchor: AnchorPreset): { x: number; y: number } {
  switch (anchor) {
    case "tl": return { x: 0, y: 0 };
    case "tc": return { x: 0.5, y: 0 };
    case "tr": return { x: 1, y: 0 };
    case "ml": return { x: 0, y: 0.5 };
    case "mc": return { x: 0.5, y: 0.5 };
    case "mr": return { x: 1, y: 0.5 };
    case "bl": return { x: 0, y: 1 };
    case "bc": return { x: 0.5, y: 1 };
    case "br": return { x: 1, y: 1 };
    case "free":
    case "stretch":
    default:
      return { x: 0.5, y: 0.5 };
  }
}

/** True when a transform participates in screen/layout positioning. */
export function isAnchored(anchor: AnchorPreset | undefined, ui = false): boolean {
  return ui || (anchor !== undefined && anchor !== "free");
}

/**
 * Convert a desired display-centre movement during a resize into the authoring
 * x/y offset change required by applyAnchor(). Edge anchors and UI/free objects
 * already move their displayed centre as their half-size changes, so applying
 * the usual free-object centre shift on top of that would make the gizmo drift.
 */
export function getAnchorScaleOffsetDelta(
  transform: Pick<Transform, "anchor" | "ui" | "sX" | "sY">,
  nextSX: number,
  nextSY: number,
  desiredCenterDelta: { x: number; y: number },
): { x: number; y: number } {
  const anchor = transform.anchor || "free";
  const oldSX = Math.abs(finite(transform.sX));
  const oldSY = Math.abs(finite(transform.sY));
  const dx = Math.abs(finite(nextSX)) - oldSX;
  const dy = Math.abs(finite(nextSY)) - oldSY;

  let correctionX = 0;
  let correctionY = 0;
  if (anchor === "free" && transform.ui) {
    correctionX = dx / 2;
    correctionY = dy / 2;
  } else if (anchor !== "free" && anchor !== "stretch") {
    const norm = getAnchorNorm(anchor);
    correctionX = norm.x === 0 ? dx / 2 : norm.x === 1 ? -dx / 2 : 0;
    correctionY = norm.y === 0 ? dy / 2 : norm.y === 1 ? -dy / 2 : 0;
  }

  return {
    x: desiredCenterDelta.x - correctionX,
    y: desiredCenterDelta.y - correctionY,
  };
}

/** Return the centre-relative full logical canvas region. */
export function fullLogicalRegion(logicalSize: { w: number; h: number }): VisibleRegion {
  const w = Math.max(0, finite(logicalSize.w));
  const h = Math.max(0, finite(logicalSize.h));
  return {
    left: -w / 2,
    top: -h / 2,
    right: w / 2,
    bottom: h / 2,
    w,
    h,
  };
}

/**
 * Calculate the visible logical region from the actual runtime scale.
 * This is useful when the caller already measured the viewport and its scale.
 */
export function computeVisibleRegion(
  runScale: { x: number; y: number },
  logicalSize: { w: number; h: number },
  deviceSize: { w: number; h: number },
): VisibleRegion {
  const logicalW = Math.max(0, finite(logicalSize.w));
  const logicalH = Math.max(0, finite(logicalSize.h));
  const sx = Math.abs(finite(runScale.x, 1)) || 1;
  const sy = Math.abs(finite(runScale.y, 1)) || 1;
  const visW = Math.min(logicalW, Math.max(0, finite(deviceSize.w) / sx));
  const visH = Math.min(logicalH, Math.max(0, finite(deviceSize.h) / sy));
  return {
    left: -visW / 2,
    top: -visH / 2,
    right: visW / 2,
    bottom: visH / 2,
    w: visW,
    h: visH,
  };
}

/**
 * Calculate the visible logical region for the runtime display mode.
 *
 * `cover` fills the viewport and crops one axis. `fit` shows the whole logical
 * canvas and therefore has no crop inside the game coordinate system.
 */
export function computeVisibleRegionSimple(
  mode: "cover" | "fit",
  logicalSize: { w: number; h: number },
  deviceSize: { w: number; h: number },
): VisibleRegion {
  const logicalW = Math.max(0, finite(logicalSize.w));
  const logicalH = Math.max(0, finite(logicalSize.h));
  if (mode === "fit") return fullLogicalRegion({ w: logicalW, h: logicalH });

  const deviceW = Math.max(0, finite(deviceSize.w));
  const deviceH = Math.max(0, finite(deviceSize.h));
  if (logicalW === 0 || logicalH === 0 || deviceW === 0 || deviceH === 0) {
    return fullLogicalRegion({ w: logicalW, h: logicalH });
  }

  // Uniform cover scale. One of the two visible dimensions is exactly the
  // logical dimension; the other one is the cropped dimension.
  const scale = Math.max(deviceW / logicalW, deviceH / logicalH) || 1;
  const visW = Math.min(logicalW, deviceW / scale);
  const visH = Math.min(logicalH, deviceH / scale);
  return {
    left: -visW / 2,
    top: -visH / 2,
    right: visW / 2,
    bottom: visH / 2,
    w: visW,
    h: visH,
  };
}

function anchorPoint(region: VisibleRegion, anchor: AnchorPreset): { x: number; y: number } {
  const norm = getAnchorNorm(anchor);
  return {
    x: region.left + norm.x * region.w,
    y: region.top + norm.y * region.h,
  };
}

/**
 * The edge correction keeps edge-anchored objects inside the visible region.
 * For example, at `tr`, the object's right edge (not its centre) is placed at
 * the anchor point. Centre anchors have no correction.
 */
function anchorEdgeCorrection(
  anchor: AnchorPreset,
  transform: Pick<Transform, "sX" | "sY">,
): { x: number; y: number } {
  const norm = getAnchorNorm(anchor);
  const halfW = Math.abs(finite(transform.sX)) / 2;
  const halfH = Math.abs(finite(transform.sY)) / 2;
  return {
    x: norm.x === 0 ? halfW : norm.x === 1 ? -halfW : 0,
    y: norm.y === 0 ? halfH : norm.y === 1 ? -halfH : 0,
  };
}

/**
 * Resolve an authoring transform to a display transform.
 *
 * IMPORTANT: for `tl`..`br`, transform.x/y are offsets from the anchor. This
 * matches the Properties panel and the scripting guide (`tl` + (0,0) means
 * top-left). `stretch` ignores authoring width/height and fills the visible
 * region, including the part of a cover-scaled canvas that is actually visible.
 */
export function applyAnchor(
  transform: Transform,
  visibleRegion: VisibleRegion,
  _logicalSize: { w: number; h: number },
): { x: number; y: number; sX: number; sY: number } {
  const anchor = transform.anchor || "free";
  const x = finite(transform.x);
  const y = finite(transform.y);
  const sX = finite(transform.sX);
  const sY = finite(transform.sY);

  // Gameplay/world objects with no UI flag remain centre-origin world
  // coordinates. This is the invariant that must match editor and Run.
  if (anchor === "free" && !transform.ui) {
    return { x, y, sX, sY };
  }

  if (anchor === "stretch") {
    return {
      x: (visibleRegion.left + visibleRegion.right) / 2,
      y: (visibleRegion.top + visibleRegion.bottom) / 2,
      sX: Math.max(0, finite(visibleRegion.w)),
      sY: Math.max(0, finite(visibleRegion.h)),
    };
  }

  // UI with `anchor=free` uses top-left screen-space offsets. Convert its
  // top-left position to the centre-origin coordinates used by the renderer.
  if (anchor === "free" && transform.ui) {
    return {
      x: visibleRegion.left + x + Math.abs(sX) / 2,
      y: visibleRegion.top + y + Math.abs(sY) / 2,
      sX,
      sY,
    };
  }

  const point = anchorPoint(visibleRegion, anchor);
  const edge = anchorEdgeCorrection(anchor, transform);
  return {
    x: point.x + x + edge.x,
    y: point.y + y + edge.y,
    sX,
    sY,
  };
}

// ---------------------------------------------------------------------------
// RUNTIME ANCHOR BAKE
// ---------------------------------------------------------------------------
// Runtime transforms are baked to display coordinates so render, physics,
// camera, touch and scripts all operate on the same position. The delta is
// deliberately independent of transform.x/y: after the first bake x/y hold a
// display position, while the anchor delta remains the same layout correction.
// ---------------------------------------------------------------------------

/**
 * Return the correction that must be added to an anchored author's x/y offset
 * to obtain its display-space centre in the supplied visible region.
 */
export function computeAnchorDelta(
  transform: Transform,
  visibleRegion: VisibleRegion,
  _logicalSize: { w: number; h: number },
): { dx: number; dy: number } {
  const anchor = transform.anchor || "free";
  if (anchor === "stretch") return { dx: 0, dy: 0 };
  if (anchor === "free" && !transform.ui) return { dx: 0, dy: 0 };

  if (anchor === "free" && transform.ui) {
    return {
      dx: visibleRegion.left + Math.abs(finite(transform.sX)) / 2,
      dy: visibleRegion.top + Math.abs(finite(transform.sY)) / 2,
    };
  }

  const point = anchorPoint(visibleRegion, anchor);
  const edge = anchorEdgeCorrection(anchor, transform);
  return { dx: point.x + edge.x, dy: point.y + edge.y };
}

export interface AnchorRuntimeEntry {
  dx: number;
  dy: number;
  anchor?: AnchorPreset;
  ui?: boolean;
  layoutKey?: string;
  stretchW?: number;
  stretchH?: number;
  stretchObjectW?: number;
  stretchObjectH?: number;
  /** Original authoring sX/sY — used to restore size when leaving stretch. */
  originalObjectW?: number;
  originalObjectH?: number;
  /** Last LOCAL display position (parent-relative), used to preserve script movement on resize. */
  lastAppliedX?: number;
  lastAppliedY?: number;
}

/**
 * Bake/synchronise anchors into runtime objects. The operation is idempotent:
 * - first call converts authoring offsets to display coordinates;
 * - a viewport change applies only the delta between the old and new layout;
 * - a script move is preserved because the delta is independent of x/y;
 * - stretch objects are resized to the visible region, not to a hard-coded
 *   phone size.
 *
 * Root objects and children are traversed recursively.
 */
/** (v2.0.6) Objek participant FIZIK: ada Rigidbody atau Wheel. Transform
 * objek ni dimiliki oleh fizik (write-back setiap frame) — anchor bake TIDAK
 * BOLEH menulisnya (dulu bake teleport kereta ke posisi anchor setiap tick,
 * fizik tulis balik, wheel joint lawan → "kereta melayang / tayar terpisah /
 * visual lari"). Anak HUD ber-anchor di bawah objek fizik masih dibake
 * relatif kedudukan live parent. */
function hasRigidbodyOrWheel(obj: any): boolean {
  const comps = obj?.components;
  if (!comps) return false;
  for (let i = 0; i < comps.length; i++) {
    const t = comps[i]?.type;
    if (t === "rigidbody" || t === "wheel") return true;
  }
  return false;
}

export function syncAnchorsToRuntime(
  objects: any[],
  visibleRegion: VisibleRegion,
  logicalSize: { w: number; h: number },
  map: Map<string, AnchorRuntimeEntry>,
): void {
  const seen = new Set<string>();

  // Bug #1 fix: processObj now takes parentDisplayX/Y so children can be
  // baked to LOCAL coords (parent-relative). The runtime renderer computes
  // a child's world position as `parentDisplayX + child.transform.x`, so
  // for an anchored child to end up at the correct WORLD target we must
  // store `worldTarget - parentDisplayX` in transform.x. Root objects
  // (depth 0) have parentDisplay = (0, 0) so local == world, preserving
  // the existing root behavior.
  function processObj(obj: any, parentDisplayX = 0, parentDisplayY = 0, depth = 0) {
    if (!obj || !obj.transform || !obj.id) return;
    const transform = obj.transform as Transform;
    const anchor = transform.anchor || "free";
    const layoutActive = isAnchored(anchor, !!transform.ui);
    const layoutKey = `${anchor}:${transform.ui ? "ui" : "world"}`;

    // (v2.0.6) PHYSICS EXEMPTION — jangan bake transform objek fizik.
    // Dulu: bake setiap tick menulis semula transform kereta (anchor ≠
    // "free") ke posisi terkunci skrin SEBELUM fizik → fizik tulis balik →
    // SetTransform gate teleport badan → wheel joint lawan balik → kereta
    // "melayang", tayar/disc terpisah dari visual, objek lari lintang
    // papan. Kini: transform objek fizik 100% milik fizik; anak ber-anchor
    // di bawahnya masih dibake relatif kedudukan live (HUD ikut skrin).
    if (hasRigidbodyOrWheel(obj)) {
      const pdx = parentDisplayX + finite(transform.x);
      const pdy = parentDisplayY + finite(transform.y);
      for (const child of obj.children || []) {
        processObj(child, pdx, pdy, depth + 1);
      }
      return;
    }

    // Bug #2 fix: handle anchor switch FROM stretch to a non-layout anchor
    // (e.g. "free" with ui=false). When the new anchor is not layout-active,
    // the main `if (layoutActive)` block below is skipped, so we must restore
    // the original sX/sY here. The map entry is also discarded since this
    // object is no longer layout-tracked.
    if (!layoutActive) {
      const prev = map.get(obj.id);
      if (prev && prev.anchor === "stretch" &&
          prev.originalObjectW !== undefined &&
          prev.originalObjectH !== undefined) {
        transform.sX = prev.originalObjectW;
        transform.sY = prev.originalObjectH;
        map.delete(obj.id);
      }
    }

    if (layoutActive) {
      seen.add(obj.id);
      const previous = map.get(obj.id);

      if (anchor === "stretch") {
        // World-space centre of the visible region (screen centre).
        const worldCx = (visibleRegion.left + visibleRegion.right) / 2;
        const worldCy = (visibleRegion.top + visibleRegion.bottom) / 2;
        // LOCAL centre = world centre minus parent's display position.
        // For root, parentDisplay is 0 so local == world.
        const localCx = worldCx - parentDisplayX;
        const localCy = worldCy - parentDisplayY;
        const nextW = Math.max(0, visibleRegion.w);
        const nextH = Math.max(0, visibleRegion.h);

        // Bug #2 fix: capture the ORIGINAL authoring sX/sY the first time
        // we see this object, so we can restore them when the anchor later
        // switches away from stretch.
        const originalObjectW = previous?.originalObjectW ?? Math.abs(finite(transform.sX));
        const originalObjectH = previous?.originalObjectH ?? Math.abs(finite(transform.sY));

        const regionChanged =
          !previous ||
          previous.layoutKey !== layoutKey ||
          previous.stretchW !== nextW ||
          previous.stretchH !== nextH;

        if (!previous || previous.layoutKey !== layoutKey) {
          // First bake, or anchor switched TO stretch.
          transform.x = localCx;
          transform.y = localCy;
          transform.sX = nextW;
          transform.sY = nextH;
          // Bug #3 fix: stretch + rotation breaks the "fill screen" contract.
          // Zero out rotation so the rectangle actually fills the viewport.
          if (Math.abs(transform.rot || 0) > 0.001) {
            transform.rot = 0;
          }
        } else if (regionChanged) {
          // Viewport changed. Preserve any intentional script movement from
          // the old LOCAL centre while moving the stretch frame to the new
          // viewport centre.
          const userDx = finite(transform.x) - finite(previous.lastAppliedX, localCx);
          const userDy = finite(transform.y) - finite(previous.lastAppliedY, localCy);
          transform.x = localCx + userDx;
          transform.y = localCy + userDy;
          transform.sX = nextW;
          transform.sY = nextH;
        }

        // Auto-resize default colliders to match the stretch frame.
        // Bug #5 fix: use the `_stretchAuto` flag to track which colliders
        // are "auto-managed". On the first bake, only colliders that match
        // the original authoring sX/sY are treated as default. On subsequent
        // bakes, only previously-auto colliders are resized. If a script
        // changes a collider's size, the flag is cleared and the collider
        // becomes custom from then on.
        for (const comp of obj.components || []) {
          if (comp.type !== "collision" || comp.collisionType === "circle" || comp.collisionType === "polygon") continue;
          const offsetClean = Math.abs(finite(comp.offsetX)) < 0.001 && Math.abs(finite(comp.offsetY)) < 0.001;
          const matchesDefault =
            Math.abs(finite(comp.width) - originalObjectW) < 0.001 &&
            Math.abs(finite(comp.height) - originalObjectH) < 0.001;
          const matchesPreviousStretch = previous &&
            Math.abs(finite(comp.width) - previous.stretchW!) < 0.001 &&
            Math.abs(finite(comp.height) - previous.stretchH!) < 0.001;

          // If the collider was auto-resized before but its size no longer
          // matches the previous stretch frame, the user/script changed it —
          // stop tracking it as auto.
          if (comp._stretchAuto && previous && !matchesPreviousStretch) {
            comp._stretchAuto = false;
          }

          const isFirstBake = !previous || previous.layoutKey !== layoutKey;
          if (offsetClean && (comp._stretchAuto || (isFirstBake && matchesDefault))) {
            comp.width = nextW;
            comp.height = nextH;
            comp._stretchAuto = true;
          }
        }

        map.set(obj.id, {
          dx: 0,
          dy: 0,
          anchor,
          ui: !!transform.ui,
          layoutKey,
          stretchW: nextW,
          stretchH: nextH,
          stretchObjectW: nextW,
          stretchObjectH: nextH,
          originalObjectW,
          originalObjectH,
          lastAppliedX: finite(transform.x),
          lastAppliedY: finite(transform.y),
        });
      } else {
        // Non-stretch anchored: tl/tr/mc/etc.
        // computeAnchorDelta returns WORLD delta. Convert to LOCAL delta by
        // subtracting the parent's display position.
        const worldDelta = computeAnchorDelta(transform, visibleRegion, logicalSize);
        const localDeltaX = worldDelta.dx - parentDisplayX;
        const localDeltaY = worldDelta.dy - parentDisplayY;
        let shiftX = localDeltaX;
        let shiftY = localDeltaY;

        if (previous && previous.layoutKey === layoutKey) {
          // After the first call transform.x/y contain LOCAL display
          // coordinates. Only apply the change in layout correction on
          // subsequent calls.
          shiftX = localDeltaX - previous.dx;
          shiftY = localDeltaY - previous.dy;
        } else if (previous) {
          // An anchor changed during a run. Keep the current visual position
          // and establish a new baseline for future viewport changes.
          // Bug #2 fix: if switching FROM stretch, restore the original
          // authoring sX/sY that were saved when stretch was first applied.
          if (previous.anchor === "stretch" &&
              previous.originalObjectW !== undefined &&
              previous.originalObjectH !== undefined) {
            transform.sX = previous.originalObjectW;
            transform.sY = previous.originalObjectH;
            transform.rot = transform.rot || 0;
          }
          shiftX = 0;
          shiftY = 0;
        }

        if (shiftX !== 0 || shiftY !== 0) {
          transform.x = finite(transform.x) + shiftX;
          transform.y = finite(transform.y) + shiftY;
        }

        map.set(obj.id, {
          dx: localDeltaX,
          dy: localDeltaY,
          anchor,
          ui: !!transform.ui,
          layoutKey,
          lastAppliedX: finite(transform.x),
          lastAppliedY: finite(transform.y),
        });
      }
    }

    // Compute this object's display position so children can inherit it.
    // For anchored objects, transform.x is now LOCAL (parent-relative).
    // For free objects, transform.x was already parent-relative.
    // Either way: displayX = parentDisplayX + transform.x.
    const displayX = parentDisplayX + finite(transform.x);
    const displayY = parentDisplayY + finite(transform.y);

    for (const child of obj.children || []) {
      processObj(child, displayX, displayY, depth + 1);
    }
  }

  for (const obj of objects || []) processObj(obj, 0, 0, 0);

  for (const key of Array.from(map.keys())) {
    if (!seen.has(key)) map.delete(key);
  }
}

/** Device presets used by the editor's responsive preview. */
export const DEVICE_PRESETS = [
  { id: "native", label: "Native (16:9)", aspect: 16 / 9, color: "#888888" },
  { id: "tablet", label: "Tablet (4:3)", aspect: 4 / 3, color: "#888888" },
  { id: "tall", label: "Tall (19.5:9)", aspect: 19.5 / 9, color: "#888888" },
  { id: "ultra", label: "Ultra (21:9)", aspect: 21 / 9, color: "#888888" },
] as const;

export type DevicePresetId = (typeof DEVICE_PRESETS)[number]["id"];

/** Calculate the cover-visible region for an editor device preset. */
export function computeDevicePreviewRegion(
  deviceAspect: number,
  logicalSize: { w: number; h: number },
): VisibleRegion {
  const aspect = finite(deviceAspect, 16 / 9) || 16 / 9;
  const gameAspect = finite(logicalSize.w) / (finite(logicalSize.h) || 1);
  let visW: number;
  let visH: number;

  if (gameAspect > aspect) {
    // Game is wider than the device: crop left/right.
    visH = Math.max(0, finite(logicalSize.h));
    visW = visH * aspect;
  } else {
    // Game is taller than the device: crop top/bottom.
    visW = Math.max(0, finite(logicalSize.w));
    visH = visW / aspect;
  }

  return {
    left: -visW / 2,
    top: -visH / 2,
    right: visW / 2,
    bottom: visH / 2,
    w: visW,
    h: visH,
  };
}
