/**
 * Child Object Helpers — utility functions untuk parent-child hierarchy.
 *
 * Children inherit parent transform (position + rotation).
 * Python access via dot notation: "parent.child" or "parent.child.grandchild"
 *
 * SEMUA function recursive — support unlimited nesting depth.
 */

import type { RenderObject } from "./types";
import { generateId, DUMMY_COLORS, genUniqueId } from "./utils";

/**
 * v2.0.2 CHILD ORBIT SEMANTICS — anak ikut posisi SEBENAR parent.
 *
 * Dahulu: world = parentPos + local (komposisi aditif murni — offset anak
 * TIDAK diputar bila parent berputar). Wheel/disc child badan kereta yang
 * diputar 90° kekal di sisi kiri/kanan sedangkan roda sebenar kini di
 * atas/bawah — "child statik, hanya berputar, tak ikut posisi sebenar".
 *
 * Sekarang: world = parentPos + R(parentWorldRot) · local  (offset di-putar
 * keliling pivot parent — orbit). worldRot kekal aditif:
 * worldRot = parentWorldRot + localRot.
 *
 * Ketepatan konvensyen: ruang skrin y-ke-bawah; matriks putaran yang sama
 * dengan canvas ctx.rotate(θ): (lx,ly) → (lx·cosθ − ly·sinθ, lx·sinθ + ly·cosθ).
 * Untuk ROOT (prot = 0) dan parent tak berputar, hasil identik dengan
 * komposisi lama — tingkah laku projek sedia ada tidak berubah.
 */

/** Putar offset lokal oleh rotasi darjah (ruang skrin, konvensyen canvas). */
export function rotateOffsetDeg(lx: number, ly: number, rotDeg: number): { x: number; y: number } {
  const th = ((Number(rotDeg) || 0) * Math.PI) / 180;
  const c = Math.cos(th);
  const s = Math.sin(th);
  return { x: lx * c - ly * s, y: lx * s + ly * c };
}

/** Posisi world anak = parent + R(parentRot) · local. */
export function composeChildWorld(
  px: number,
  py: number,
  prot: number,
  lx: number,
  ly: number,
): { x: number; y: number } {
  const r = rotateOffsetDeg(lx, ly, prot);
  return { x: px + r.x, y: py + r.y };
}

/** Songsang: local anak daripada world position + frame parent. */
export function childLocalFromWorld(
  wx: number,
  wy: number,
  px: number,
  py: number,
  prot: number,
): { x: number; y: number } {
  const r = rotateOffsetDeg(wx - px, wy - py, -(Number(prot) || 0));
  return { x: r.x, y: r.y };
}

/** Create a child object with default values + guaranteed unique ID. */
export function createChildObject(
  name: string,
  existingChildIds: string[] = [],
): RenderObject {
  return {
    id: genUniqueId("c"),
    name,
    transform: {
      x: 0,
      y: 0,
      sX: 50,
      sY: 50,
      rot: 0,
      anchor: "free",
    },
    color: DUMMY_COLORS[0],
    components: [],
    children: [],
    parentId: null,
  };
}

/**
 * Find object by dot notation path: "parent.child.grandchild"
 * Searches root objects + all children recursively (unlimited depth).
 */
export function findByPath(objects: RenderObject[], path: string): RenderObject | null {
  if (!path) return null;
  const parts = path.split(".");
  const rootName = parts[0];
  const rootLower = rootName.toLowerCase();

  let current: RenderObject | null = objects.find(o => o.name === rootName) ||
    objects.find(o => o.name.toLowerCase() === rootLower) || null;
  if (!current) return null;

  for (let i = 1; i < parts.length; i++) {
    if (!current.children || current.children.length === 0) return null;
    const childName = parts[i];
    const childLower = childName.toLowerCase();
    current = current.children.find(c => c.name === childName) ||
      current.children.find(c => c.name.toLowerCase() === childLower) || null;
    if (!current) return null;
  }
  return current;
}

/**
 * Find object by ID anywhere in tree (recursive). Returns {obj, parent} atau null.
 * parent null bermakna obj itu root object.
 */
export function findByIdInTree(
  objects: RenderObject[],
  id: string
): { obj: RenderObject; parent: RenderObject | null } | null {
  // Check root level
  for (const o of objects) {
    if (o.id === id) return { obj: o, parent: null };
  }
  // Recursive search in children
  function search(objs: RenderObject[], parentId: string | null): { obj: RenderObject; parent: RenderObject | null } | null {
    for (const o of objs) {
      if (o.id === id) {
        // Find parent in original tree
        if (parentId) {
          const parent = findByIdInTree(objects, parentId);
          return { obj: o, parent: parent ? parent.obj : null };
        }
        return { obj: o, parent: null };
      }
      if (o.children && o.children.length > 0) {
        const found = search(o.children, o.id);
        if (found) return found;
      }
    }
    return null;
  }
  return search(objects, null);
}

/**
 * Compute inherited parallax camera factors for every object in the tree.
 *
 * A parallax container (type="parallax", parallax.factorX/Y) scales how fast
 * ITS SUBTREE moves with the camera. Factors multiply down the tree (a
 * parallax layer inside another parallax layer composes). Returns a Map of
 * object id → { x, y }. Objects not under any parallax container default 1.
 *
 * Render-only: world coordinates (physics/collision/scripts) are untouched.
 */
export function computeParallaxFactors(objects: RenderObject[]): Map<string, { x: number; y: number }> {
  const map = new Map<string, { x: number; y: number }>();
  function walk(objs: RenderObject[], px: number, py: number) {
    for (const o of objs || []) {
      // FIX: If type="parallax" but config is missing/empty, use defaults (0.5).
      const isPType = (o as any).type === "parallax";
      const cfg = isPType ? ((o as any).parallax || { factorX: 0.5, factorY: 0.5 }) : null;
      const fx = cfg ? px * Number(cfg.factorX ?? 0.5) : px;
      const fy = cfg ? py * Number(cfg.factorY ?? 0.5) : py;
      map.set(o.id, { x: fx, y: fy });
      walk(o.children || [], fx, fy);
    }
  }
  walk(objects, 1, 1);
  return map;
}

/**
 * Flatten objects tree to flat array with world-space coordinates.
 * Children get worldX, worldY, worldRot (parent offset + own position).
 * Recursive — support unlimited nesting depth.
 *
 * @param getPosition Optional callback untuk dapatkan display position sesuatu objek.
 *   Ini penting untuk anchor system — bila parent ada anchor (bukan "free"),
 *   display position berbeza dari raw transform.x/y. Tanpa callback ini,
 *   children akan di-kira berdasarkan raw position parent, menyebabkan
 *   Y (dan X) offset antara editor dan Run.
 *   Callback return {x, y} dalam world space. Untuk root objects, parentX=0, parentY=0.
 *   Jika tak provided, fallback ke raw transform (legacy behaviour).
 */
/**
 * PHYSICS RENDER INTERPOLATION untuk senarai flatten (v1.5.11).
 *
 * Badan fizik membawa `_renderT` (transform LOKAL teradun prev→curr). Dunia
 * anak = dunia parent + lokal anak, jadi anak mesti mewarisi delta adunan
 * SEMUA moyangnya — bukan deltanya sendiri sahaja. Dahulu root dilukis pada
 * kedudukan teradun (sehingga satu step fizik di belakang) tetapi anak pada
 * kedudukan semasa, jadi tayar (anak) kelihatan mendahului badan kereta
 * sebanyak v·dt: makin laju kereta jatuh/melantun, makin jauh tayar
 * "terlepas". Dipanggil oleh RunPreview (editor) dan export-runtime supaya
 * kedua-duanya melukis sama.
 *
 * Senarai mesti dalam tertib flattenWithWorldTransform (parent sebelum anak).
 * Mengubah worldX/worldY/worldRot di tempat dan memulangkan senarai sama.
 */
export function applyRenderInterpolation<T extends { obj: any; worldX: number; worldY: number; worldRot: number; parentId?: string | null }>(flat: T[]): T[] {
  let cum: Map<string, { dx: number; dy: number; drot: number }> | null = null;
  for (let i = 0; i < flat.length; i++) {
    const item = flat[i];
    const inherited = cum && item.parentId ? cum.get(item.parentId) : undefined;
    let dx = inherited ? inherited.dx : 0;
    let dy = inherited ? inherited.dy : 0;
    let drot = inherited ? inherited.drot : 0;
    const rt = item.obj?._renderT;
    const t = item.obj?.transform;
    if (rt && t) {
      dx += Number(rt.x || 0) - Number(t.x || 0);
      dy += Number(rt.y || 0) - Number(t.y || 0);
      drot += Number(rt.rot || 0) - Number(t.rot || 0);
    }
    if (dx === 0 && dy === 0 && drot === 0) continue;
    item.worldX += dx;
    item.worldY += dy;
    item.worldRot += drot;
    if (item.obj?.children && item.obj.children.length > 0) {
      (cum || (cum = new Map())).set(item.obj.id, { dx, dy, drot });
    }
  }
  return flat;
}

function getPathValue(root: any, path: string): any {
  const parts = String(path || "").replace(/^self\./, "").replace(/^props\./, "props.").split(".").filter(Boolean);
  let value = root;
  for (const part of parts) {
    if (part === "self") continue;
    if (part === "props" && value === root) { value = root?.props; continue; }
    value = value?.[part];
  }
  return value;
}

function setPathValue(root: any, path: string, value: any): void {
  const parts = String(path || "").split(".").filter(Boolean);
  let target = root;
  for (const part of parts.slice(0, -1)) {
    if (part === "self") continue;
    // Descend into a named template child, or into a component by its type.
    if (part === "sprite" || part === "text" || part === "rigidbody" || part === "collision" || part === "script") {
      target = target?.components?.find((c: any) => c.type === part);
    } else if (target?.children && !target?.[part]) {
      target = target.children.find((child: any) => child.name === part || child.id === part);
    } else {
      target = target?.[part];
    }
    if (!target) return;
  }
  const last = parts[parts.length - 1];
  if (last && target) target[last] = value;
}

function gridRepeatChildren(grid: RenderObject): RenderObject[] | null {
  const repeat = (grid as any).grid?.repeat;
  if (!repeat?.templateObjectId || !Array.isArray(repeat.bindings)) return null;
  const template = (grid.children || []).find((child) => child.id === repeat.templateObjectId);
  if (!template) return null;
  const data = getPathValue(grid, repeat.sourcePath);
  if (!Array.isArray(data)) return [];
  const usedIds = new Set<string>();
  return data.map((item: any, index: number) => {
    const rawIdentity = repeat.keyField && item?.[repeat.keyField] != null ? String(item[repeat.keyField]) : String(index);
    const baseIdentity = rawIdentity.replace(/[^a-zA-Z0-9_-]/g, "_") || String(index);
    let identity = baseIdentity;
    if (usedIds.has(identity)) identity = `${identity}_${index}`;
    usedIds.add(identity);
    const clone = JSON.parse(JSON.stringify(template)) as RenderObject;
    const rewriteIds = (node: any, suffix: string, parentId: string) => {
      const oldId = node.id;
      node.id = `${oldId || template.id}__repeat_${suffix}`;
      node.parentId = parentId;
      for (const component of node.components || []) {
        if (component.id) component.id = `${component.id}__repeat_${suffix}`;
      }
      for (const child of node.children || []) rewriteIds(child, suffix, node.id);
    };
    rewriteIds(clone, identity, grid.id);
    clone.name = `${template.name} ${index + 1}`;
    for (const binding of repeat.bindings) {
      if (!binding?.targetPath || !binding?.sourcePath) continue;
      setPathValue(clone, binding.targetPath, getPathValue(item, binding.sourcePath));
    }
    return clone;
  });
}

export function flattenWithWorldTransform(
  objects: RenderObject[],
  getPosition?: (
    obj: RenderObject,
    rawX: number,
    rawY: number,
    depth: number,
    parentX: number,
    parentY: number,
    parentRot: number,
  ) => { x: number; y: number },
): any[] {
  const result: any[] = [];
  // An object is considered "UI / layout-anchored" if it (or any ancestor) has
  // transform.ui=true OR transform.anchor != "free". Such objects pin to the
  // screen (no camera offset). Children MUST inherit this flag — otherwise a
  // knob child of a UI joystick parent would drift away from the parent when
  // the camera moves.
  const isLayoutAnchored = (obj: RenderObject): boolean =>
    !!(obj.transform && (
      obj.transform.ui ||
      (obj.transform.anchor && obj.transform.anchor !== "free")
    ));
  function traverse(obj: RenderObject, parentX: number, parentY: number, parentRot: number, depth: number, parentId: string | null, inheritedUI: boolean) {
    // localStorage is a hierarchy-only inactive shelf. Hide the container and
    // its complete subtree from editor/run render flattening.
    if ((obj as any).type === "localStorage") return;
    // v2.0.2 ORBIT: world = parentPos + R(parentRot)·local — offset anak
    // di-putar keliling pivot parent (ikut rotasi sebenar), bukan lagi
    // tambahan linear. Root & parent tegak → hasil sama seperti lama.
    const raw = composeChildWorld(parentX, parentY, parentRot, obj.transform.x, obj.transform.y);
    const rawX = raw.x;
    const rawY = raw.y;
    // Jika ada getPosition callback, guna anchored position instead.
    // Ini supaya children di-kira dari parent's DISPLAY position,
    // bukan raw transform (yang tak termasuk anchor offset).
    const pos = getPosition
      ? getPosition(obj, rawX, rawY, depth, parentX, parentY, parentRot)
      : { x: rawX, y: rawY };
    const wx = (typeof pos.x === 'number' && !isNaN(pos.x) && isFinite(pos.x)) ? pos.x : 0;
    const wy = (typeof pos.y === 'number' && !isNaN(pos.y) && isFinite(pos.y)) ? pos.y : 0;
    const wr = parentRot + (obj.transform.rot || 0);
    // isUI = true if THIS object OR any ancestor is UI / layout-anchored.
    // This is what callers should use to decide whether to apply camera offset.
    const isUI = inheritedUI || isLayoutAnchored(obj);
    result.push({
      obj,
      worldX: wx,
      worldY: wy,
      worldRot: wr,
      depth,
      parentId,
      isChild: depth > 0,
      isUI,
    });
    if (obj.children) {
      // SCROLL: children of a scroll object are shifted by the scroll offset
      // (content world = viewport world − scroll). No wrapper needed.
      const scrollOff = (obj as any).type === "scroll" && (obj as any).scroll
        ? { x: Number((obj as any).scroll.x || 0), y: Number((obj as any).scroll.y || 0) }
        : null;
      // GRID: children of a grid get auto-layout cell positions.
      const gridCfg = (obj as any).type === "grid" && (obj as any).grid
        ? (obj as any).grid
        : null;
      const repeated = gridCfg?.repeat ? gridRepeatChildren(obj) : null;
      const layoutChildren = repeated ?? obj.children;
      const templateId = repeated ? gridCfg.repeat.templateObjectId : null;
      let childIndex = 0;
      for (const child of layoutChildren) {
        if (templateId && child.id === templateId) continue;
        // Base world origin for this child's local coordinates.
        let cx = wx;
        let cy = wy;
        if (gridCfg) {
          const columns = Math.max(1, Number(gridCfg.columns || 1));
          const cellW = Math.max(1, Number(gridCfg.cellW || 64));
          const cellH = Math.max(1, Number(gridCfg.cellH || 64));
          const gapX = Math.max(0, Number(gridCfg.gapX || 0));
          const gapY = Math.max(0, Number(gridCfg.gapY || 0));
          const col = childIndex % columns;
          const row = Math.floor(childIndex / columns);
          const gridW = columns * cellW + (columns - 1) * gapX;
          const align = gridCfg.align === "center" ? -gridW / 2 : -Math.abs(Number(obj.transform.sX || 0)) / 2;
          // Cell center (grid origin is top-left of the container, center-origin
          // model, matching how the editor centers children via margin-left).
          cx = wx + align + col * (cellW + gapX) + cellW / 2;
          cy = wy - Math.abs(Number(obj.transform.sY || 0)) / 2 + row * (cellH + gapY) + cellH / 2;
        } else if (scrollOff) {
          cx = wx - scrollOff.x;
          cy = wy - scrollOff.y;
        }
        traverse(child, cx, cy, wr, depth + 1, obj.id, isUI);
        childIndex += 1;
      }
    }
  }
  for (const obj of objects) traverse(obj, 0, 0, 0, 0, null, false);
  return result;
}

/**
 * Resolve the exact world frame rendered for an object this frame. Camera
 * follow and debug overlays must use the same parent-chain composition and
 * physics interpolation as the renderer; stale `_pwx` stamps are pre-step.
 */
export function getInterpolatedWorldFrame(objects: RenderObject[], objectId: string): any | null {
  if (!objectId) return null;
  const frames = applyRenderInterpolation(flattenWithWorldTransform(objects));
  return frames.find((frame) => frame.obj?.id === objectId) || null;
}

/** Add child to parent object. Returns new parent with child added. */
export function addChildToParent(parent: RenderObject, child: RenderObject): RenderObject {
  child.parentId = parent.id;
  return {
    ...parent,
    children: [...(parent.children || []), child],
  };
}

/**
 * Remove object dari tree by ID (recursive — support any depth).
 * Boleh remove root object atau nested child.
 * Returns new objects array.
 */
export function removeObjectFromTree(objects: RenderObject[], id: string): RenderObject[] {
  // Filter root level
  const filtered = objects.filter(o => o.id !== id);
  if (filtered.length !== objects.length) return filtered;
  // Recursive: remove from children
  return objects.map(o => {
    if (!o.children || o.children.length === 0) return o;
    return { ...o, children: removeObjectFromTree(o.children, id) };
  });
}

/**
 * Update object dalam tree by ID (recursive — support any depth).
 * Returns new objects array.
 */
export function updateObjectInTree(
  objects: RenderObject[],
  id: string,
  updater: (obj: RenderObject) => RenderObject
): RenderObject[] {
  // FIX (INFINITE LOOP BUG): Previously this always returned NEW object
  // references for any parent that had children — even when the updater
  // returned the same reference (no-op) and even when the target id wasn't
  // in that subtree. That defeated the setObjects bail-out check in
  // GameEngineApp.tsx (the `allSame` shallow compare), causing
  // "Maximum update depth exceeded" during corner scale drag.
  //
  // Now: we track whether ANY item actually changed. If nothing changed,
  // we return the original `objects` array reference, which lets the
  // upstream setObjects wrapper detect "no change" and bail out.
  let changed = false;
  const next = objects.map(o => {
    if (o.id === id) {
      const updated = updater(o);
      if (updated !== o) {
        changed = true;
        return updated;
      }
      return o;
    }
    if (o.children && o.children.length > 0) {
      const newChildren = updateObjectInTree(o.children, id, updater);
      if (newChildren !== o.children) {
        changed = true;
        return { ...o, children: newChildren };
      }
    }
    return o;
  });
  // If no item reference changed, return the original array reference.
  // This is what lets setObjects bail out and prevent infinite re-renders.
  return changed ? next : objects;
}

/**
 * Add child to any object in tree by target ID (recursive — support any depth).
 * Returns new objects array.
 */
export function addChildToTree(
  objects: RenderObject[],
  targetId: string,
  newChild: RenderObject
): RenderObject[] {
  return objects.map(o => {
    if (o.id === targetId) {
      return {
        ...o,
        children: [...(o.children || []), { ...newChild, parentId: o.id }],
      };
    }
    if (o.children && o.children.length > 0) {
      return { ...o, children: addChildToTree(o.children, targetId, newChild) };
    }
    return o;
  });
}

/** Remove child from parent by ID (legacy — 1 level only). */
export function removeChildFromParent(parent: RenderObject, childId: string): RenderObject {
  return {
    ...parent,
    children: (parent.children || []).filter(c => c.id !== childId),
  };
}
