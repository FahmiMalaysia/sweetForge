/*
 * scriptEngineHelpers — object lookup, runtime creation, key/joystick/storage helpers.
 * Split out of scriptEngine.ts (v2.0.14) — byte-identical code move.
 */

/**
 * Python-like script engine (custom built, no external library).
 *
 * UPGRADED — supports much more Python syntax now:
 *
 *   # Direct variable assignment (no need set_var()!)
 *   g.score = 0
 *   g.f = 1
 *   g.result = 1 + g.f
 *   l.counter = 0
 *   print(g.result)             # → 2
 *
 *   # Augmented assignment
 *   g.score += 10
 *   g.hp -= damage
 *   g.pos_x *= 2
 *
 *   # Lists
 *   g.items = [1, 2, 3]
 *   g.items[0] = 99
 *   print(g.items[1])           # → 2
 *   print(len(g.items))         # → 3
 *
 *   # Dicts
 *   g.config = {"speed": 5, "hp": 100}
 *   print(g.config["speed"])    # → 5
 *
 *   # f-strings (basic)
 *   print(f"Score: {g.score}, HP: {g.hp}")
 *
 *   # Ternary
 *   g.status = "alive" if g.hp > 0 else "dead"
 *
 *   # Function definitions
 *   def double(x):
 *       return x * 2
 *   print(double(5))            # → 10
 *
 *   # for-each over list
 *   for item in g.items:
 *       print(item)
 *
 *   # Multi-arg print
 *   print("a", "b", g.score)
 *
 *   # Math functions
 *   g.angle = 45
 *   g.sin_v = sin(g.angle * 3.14159 / 180)
 *   g.sq = sqrt(16)             # → 4
 *   g.pow = pow(2, 10)          # → 1024
 *
 * Standard events & functions documented below.
 */

import { evalExpr } from "./evalUtils";
import { requestWheelJoint, setWheelJointMotor, setWheelJointLimits } from "./physicsWorld";
import { parseRichText } from "./richText";
import { hasGameTranslation, resolveGameLocale, translateGameText, type GameLocalizationSettings } from "./gameI18n";
import { testCollision, aabbBounds } from "./collisionMath";
import {
  reportError,
  reportWarning,
  requireObjectFound,
  requireSoundFound,
  requireNumber,
  type ErrorReporterCtx,
  drainEngineDiagnostics } from "./errorReporter";
import { isScriptOnlyObject, createComponent, createUIControlConfig } from "./objectFactories";
import { PROPERTY_GROUPS, PROPERTY_ALIASES } from "./scriptApiRegistry";
import { composeChildWorld, childLocalFromWorld } from "./childUtils";


import type { Ctx, Expr, Stmt, Program, Token, EventDef } from "./scriptEngine";
import { applyFormatSpec, assignCompVar, isEngineProxy, isRenderObjectLike, isTransformLike, applyTransformKwargs, getTransformAlias, setTransformAlias, applyGroupKwargs, ensureComponent, resolveSpriteAssetUrl, validatePropertyPath, normalizeComponentTypeArg, resolveGroupKwarg, closestRegistryName, levenshtein, runtimeGetAttr, runtimeSetAttr, runtimeResolveAuto, runtimeFindObjectById, evalAst, execStmts, execPostfixPseudoCall, callBuiltinMethod, CALL_UNHANDLED, COMPONENT_TYPES, LIFECYCLE_COMPONENT_TYPES, COMPONENT_REGISTRY_GROUP, checkAdsAvailableSync, normalizeAdType, triggerPlayAd } from "./scriptEngineEval";
import type { EngineProxy, GroupProp, RuntimeAdType, RuntimeAdsWindow } from "./scriptEngineEval";
import { execCall } from "./scriptEngineCall";

export function findObjectByIdInTree(objects: any[], id: string): any {
  if (!id) return null;
  for (const o of objects || []) {
    if (o.id === id) return o;
    const found = findObjectByIdInTree(o.children || [], id);
    if (found) return found;
  }
  return null;
}

export function findObjectById(ctx: Ctx, id: string): any {
  // Active objects always win; inactive LocalStorage trees are lookup-only fallback.
  return findObjectByIdInTree(ctx.objects || [], id)
    || findObjectByIdInTree(ctx.inactiveObjects || [], id);
}

export function makeRuntimeId(prefix = "obj"): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function cloneObjectTreeWithNewIds(src: any, parentId: string | null): any {
  const clone = JSON.parse(JSON.stringify(src));
  function rewrite(node: any, pid: string | null) {
    node.id = makeRuntimeId("obj");
    node.parentId = pid;
    if (node.children && node.children.length > 0) {
      node.children.forEach((child: any) => rewrite(child, node.id));
    }
  }
  rewrite(clone, parentId);
  return clone;
}

export function initRuntimeForObjectTree(obj: any, ctx: Ctx, rootVx = 0, rootVy = 0) {
  const ensureVel = (id: string, vx = 0, vy = 0) => {
    let vel = ctx.velocities.find((v: any) => v.id === id);
    if (!vel) {
      vel = { id, vx, vy, vrot: 0 };
      ctx.velocities.push(vel);
    } else {
      vel.vx = vx;
      vel.vy = vy;
      if (vel.vrot === undefined) vel.vrot = 0;
    }
  };
  const initOne = (node: any, isRoot: boolean) => {
    ensureVel(node.id, isRoot ? rootVx : 0, isRoot ? rootVy : 0);
    if (ctx.allLocals) {
      ctx.allLocals[node.id] = ctx.allLocals[node.id] || {};
      for (const comp of node.components || []) {
        if (comp.type === "script") {
          for (const lv of comp.localVars || []) {
            let val: any = lv.value;
            if (typeof val === "string") {
              if (val === "true" || val === "True") val = true;
              else if (val === "false" || val === "False") val = false;
              else if (!isNaN(Number(val)) && val.trim() !== "") val = Number(val);
            }
            ctx.allLocals[node.id][lv.name] = val;
          }
        }
      }
    }
    for (const child of node.children || []) initOne(child, false);
  };
  initOne(obj, true);
}

/**
 * RELATIVE REFS — "self" / "parent" / "grandparent" / "parent.parent" (NEW).
 * Resolve nama relativ dari object skrip semasa (ctx.objId).
 * Konsisten dengan gaya command lain (velocity_obj("player", vx=...)):
 * SEMUA command *_obj (dan rujukan nama dalam expression) terima nama relativ:
 *   "self"        → object skrip ini
 *   "parent"      → parent terus
 *   "grandparent" → 2 tingkat ke atas
 *   "parent.parent" / "self.parent.parent" → chain ke atas (any depth)
 * Bekerja dengan clone jugak — setiap clone resolve parent Masing-masing
 * (sebab resolve dari ctx.objId, bukan nama global). Kekal juga bentuk
 * attribute style self.parent untuk baca property (props, transform).
 * Returns array of matches, atau null kalau bukan relative name.
 */
export function resolveRelativeRefs(ctx: Ctx, nameOrPath: string): any[] | null {
  if (!ctx?.objId) return null;
  const selfObj = findObjectById(ctx, ctx.objId);
  if (!selfObj) return null;
  const low = String(nameOrPath).trim().toLowerCase();
  const isRelChain = low === "self" || low === "parent" || low === "grandparent" ||
    (low.includes(".") && low.split(".").every((p) => p === "self" || p === "parent"));
  if (!isRelChain) return null;
  let cur: any = selfObj;
  if (low === "grandparent") {
    for (let i = 0; i < 2 && cur; i++) {
      cur = cur.parentId ? findObjectById(ctx, cur.parentId) : null;
    }
  } else if (low !== "self") {
    for (const p of low.split(".")) {
      if (p === "self") { cur = selfObj; continue; }
      cur = cur?.parentId ? findObjectById(ctx, cur.parentId) : null;
      if (!cur) return [];
    }
  }
  return [cur].filter(Boolean);
}

export function findObjectByNameAll(ctx: Ctx, nameOrPath: string): any[] {
  if (!nameOrPath) return [];
  // CRASH SAFETY: guard against null/undefined ctx atau ctx.objects.
  // Sebelum ni, kalau ctx null → "Cannot read properties of null" crash.
  if (!ctx?.objects) return [];
  // Relative refs ("parent" dll) — sama macam findObjectByName, supaya
  // SET-mode commands (velocity_obj SET, destroy_obj) pun support relativ.
  const relRefs = resolveRelativeRefs(ctx, nameOrPath);
  if (relRefs) return relRefs;
  // Keep active results first. Inactive LocalStorage templates remain searchable,
  // but are never part of runtime event/physics/render iteration.
  const searchableObjects = [...(ctx.objects || []), ...(ctx.inactiveObjects || [])];
  const result: any[] = [];
  const traverseAll = (objs: any[], pred: (o: any) => boolean) => {
    for (const o of objs || []) {
      if (pred(o)) result.push(o);
      traverseAll(o.children || [], pred);
    }
  };
  if (nameOrPath.startsWith("#")) {
    const tag = nameOrPath.slice(1);
    traverseAll(searchableObjects, (o) => (o.tags || []).includes(tag));
    return result;
  }
  if (nameOrPath.startsWith(".")) {
    const layer = nameOrPath.slice(1);
    traverseAll(searchableObjects, (o) => (o.layer || "default") === layer || (o.groups || []).includes(layer));
    return result;
  }
  if (nameOrPath.includes(".")) {
    // Dot notation — path (parent.child.attr).
    // REVERTED: Sebelum ni saya "fix" supaya exact name match dulu, tapi itu
    // salah — dot notation memang patut jadi path lookup. Kalau user ada
    // object literally bernama "Node 1.left", itu salah naming — mereka
    // patut guna parent "Node 1" dengan child "left".
    const t = findObjectByName(ctx, nameOrPath);
    return t ? [t] : [];
  }
  // Plain name — search SEMUA objects recursive (root + nested child, any depth).
  // Sebelum ni hanya root → child dengan nama sama tak jumpa.
  const lower = nameOrPath.toLowerCase();
  function traverse(objs: any[]) {
    for (const o of objs) {
      if (o.name === nameOrPath || o.name.toLowerCase() === lower) {
        result.push(o);
      }
      if (o.children && o.children.length > 0) traverse(o.children);
    }
  }
  traverse(searchableObjects);
  return result;
}

export function findObjectByName(ctx: Ctx, nameOrPath: string): any {
  if (!nameOrPath) return null;
  // CRASH SAFETY: guard against null/undefined ctx atau ctx.objects.
  if (!ctx?.objects) return null;
  if (nameOrPath.startsWith("#") || nameOrPath.startsWith(".")) {
    return findObjectByNameAll(ctx, nameOrPath)[0] || null;
  }

  // === RELATIVE REFS — "self" / "parent" / "grandparent" (NEW) ===
  // Lihat resolveRelativeRefs di atas untuk docs.
  const relRefs = resolveRelativeRefs(ctx, nameOrPath);
  if (relRefs) return relRefs[0] || null;

  const findFirstByNameRecursive = (objs: any[], name: string): any => {
    const lower = name.toLowerCase();
    for (const o of objs || []) {
      if (o.name === name || String(o.name || "").toLowerCase() === lower) return o;
      const found = findFirstByNameRecursive(o.children || [], name);
      if (found) return found;
    }
    return null;
  };

  // Dot notation = path notation (parent.child.attr).
  // REVERTED my wrong "fix" — dot IS supposed to be path lookup.
  // "Node 1.left" means: find object "Node 1", then access child "left".
  const parts = nameOrPath.split(".").filter(Boolean);
  if (parts.length === 0) return null;

  let current = findFirstByNameRecursive(ctx.objects, parts[0]);
  if (!current) current = findFirstByNameRecursive(ctx.inactiveObjects || [], parts[0]);
  if (!current) return null;

  for (let i = 1; i < parts.length; i++) {
    current = runtimeGetAttr(current, parts[i], ctx);
    if (!current) return null;
  }
  return current;
}

/**
 * Helper: flatten objects tree untuk iteration (include children recursively).
 * Returns flat array with world-space transform info.
 */
export function flattenObjects(objects: any[]): any[] {
  const result: any[] = [];
  function traverse(obj: any, parentOffset: { x: number; y: number; rot: number } | null) {
    const worldX = parentOffset ? parentOffset.x + obj.transform.x : obj.transform.x;
    const worldY = parentOffset ? parentOffset.y + obj.transform.y : obj.transform.y;
    const worldRot = parentOffset ? parentOffset.rot + obj.transform.rot : obj.transform.rot;
    result.push({ ...obj, _worldX: worldX, _worldY: worldY, _worldRot: worldRot });
    if (obj.children) {
      for (const child of obj.children) {
        traverse(child, { x: worldX, y: worldY, rot: worldRot });
      }
    }
  }
  for (const obj of objects) traverse(obj, null);
  return result;
}

export function normalizeKeyName(key: string): string {
  const k = String(key || "").toLowerCase();
  const aliases: Record<string, string> = {
    " ": "space",
    "spacebar": "space",
    "arrowleft": "left",
    "arrowright": "right",
    "arrowup": "up",
    "arrowdown": "down",
    "escape": "esc",
    "control": "ctrl",
  };
  return (aliases[k] || k).replace(/[^a-z0-9_]/g, "_");
}

export function keyState(ctx: Ctx, key: string, kind: "down" | "pressed" | "released") {
  const k = normalizeKeyName(key);
  const mapName = kind === "down" ? "_keysDown" : kind === "pressed" ? "_keysPressed" : "_keysReleased";
  return !!(ctx.globals as any)[mapName]?.[k];
}

/**
 * Compute WORLD transform of an object by walking up its parent chain.
 * FIX (SPAWN POINT BUG): Used by runtimeCreateObject to get the correct
 * base position/rotation when spawning relative to a child object.
 *
 * Composition model: ADDITIVE (parent.x + child.x, parent.rot + child.rot).
 * This matches the engine's existing flattenWithWorldTransform in childUtils.ts
 * and the editor's preview rendering. (Note: this is a simplification — true
 * rigid-body transform composition would rotate the child's offset by the
 * parent's rotation. Since v2.0.2 the engine composes children ORBIT-style
 * (world = parent + R(parentRot)·local) everywhere — renderer, physics and
 * scripts share one semantics, so runtime == editor preview.)
 *
 * Cycle safety: track visited parentIds to prevent infinite loops if the
 * tree is malformed (circular parentId references).
 */
export function getWorldTransform(obj: any, ctx?: Ctx): { x: number; y: number; rot: number } {
  if (!obj || !obj.transform) return { x: 0, y: 0, rot: 0 };
  const local = { x: obj.transform.x || 0, y: obj.transform.y || 0, rot: obj.transform.rot || 0 };
  if (!ctx) return { ...local }; // no context → return local (root-relative)
  // v2.0.2 ORBIT: world = parentWorld + R(parentWorldRot)·local — konsisten
  // dengan flattenWithWorldTransform (renderer) & flattenForCollision (physics).
  let currentId = obj.parentId;
  const visited = new Set<string>();
  while (currentId && !visited.has(currentId)) {
    visited.add(currentId);
    const parent = findObjectById(ctx, currentId);
    if (!parent || !parent.transform) break;
    const pw = getWorldTransform(parent, ctx);
    const w = composeChildWorld(pw.x, pw.y, pw.rot, local.x, local.y);
    local.x = w.x;
    local.y = w.y;
    local.rot = pw.rot + (obj.transform.rot || 0);
    currentId = parent.parentId;
  }
  return { x: local.x, y: local.y, rot: local.rot };
}

/**
 * Auto-measure a scroll object's content bounds from its children (raw
 * additive transforms). Grid children are laid out by cell, so measure their
 * cell extents instead when the container is a grid.
 */
export function measureContentBounds(obj: any): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = 0, minY = 0, maxX = 0, maxY = 0;
  const walk = (o: any, ox: number, oy: number) => {
    const t = o.transform || {};
    const x = ox + Number(t.x || 0);
    const y = oy + Number(t.y || 0);
    const w = Math.abs(t.sX ?? 50) / 2;
    const h = Math.abs(t.sY ?? 50) / 2;
    minX = Math.min(minX, x - w); maxX = Math.max(maxX, x + w);
    minY = Math.min(minY, y - h); maxY = Math.max(maxY, y + h);

    // FIX (GRID IN SCROLL): grid children are laid out in cells, matching
    // flattenWithWorldTransform, not stacked at the grid's own position.
    const ownGrid = o.grid;
    if (ownGrid) {
      const columns = Math.max(1, Number(ownGrid.columns || 1));
      const cellW = Math.max(1, Number(ownGrid.cellW || 64));
      const cellH = Math.max(1, Number(ownGrid.cellH || 64));
      const gapX = Math.max(0, Number(ownGrid.gapX || 0));
      const gapY = Math.max(0, Number(ownGrid.gapY || 0));
      const gridW = columns * cellW + (columns - 1) * gapX;
      const alignX = ownGrid.align === "center" ? -gridW / 2 : -Math.abs(Number(t.sX || 0)) / 2;
      (o.children || []).forEach((c: any, ci: number) => {
        const col = ci % columns;
        const row = Math.floor(ci / columns);
        walk(c, x + alignX + col * (cellW + gapX) + cellW / 2,
                y - Math.abs(Number(t.sY || 0)) / 2 + row * (cellH + gapY) + cellH / 2);
      });
    } else {
      (o.children || []).forEach((c: any) => walk(c, x, y));
    }
  };
  (obj.children || []).forEach((c: any) => walk(c, 0, 0));
  return { minX, minY, maxX, maxY };
}

/** Clamp a scroll offset to [0, maxScroll] along one axis. */
export function clampScroll(obj: any, axis: "x" | "y", value: number, ctx?: Ctx): number {
  void ctx;
  const sc = (obj as any).scroll || {};
  const viewport = Math.abs(Number(obj.transform?.[axis === "x" ? "sX" : "sY"] ?? 0));
  let content = Number(axis === "x" ? sc.contentW : sc.contentH);
  if (!content || content <= 0) {
    const b = measureContentBounds(obj);
    content = axis === "x" ? b.maxX - b.minX : b.maxY - b.minY;
  }
  const maxScroll = Math.max(0, content - viewport);
  return Math.max(0, Math.min(maxScroll, value));
}

export function runtimeCreateObject(ctx: Ctx, args: any[], kwargs: Record<string, any>): any {
  const tplName = String(args[0] || "");
  const tpl = findObjectByName(ctx, tplName);
  if (!tpl) return null;

  const parentName = kwargs.parent !== undefined ? String(kwargs.parent || "") : "";
  const parent = parentName ? findObjectByName(ctx, parentName) : null;
  const clone = cloneObjectTreeWithNewIds(tpl, parent ? parent.id : null);

  const relName = kwargs.relative_to !== undefined ? String(kwargs.relative_to || "") : "";
  const rel = relName ? findObjectByName(ctx, relName) : null;
  // FIX (SPAWN POINT BUG): Previously this read `rel.transform.x/y/rot` directly,
  // which are LOCAL coordinates relative to rel's parent. When `rel` is a child
  // object (e.g. "muzzle" attached to a rotated "player"), the spawn position
  // and direction were wrong because the parent's offset & rotation were not
  // accounted for.
  //
  // Now: compute rel's WORLD transform by walking up its parent chain
  // (additive composition — matches the engine's flattenWithWorldTransform
  // behavior in childUtils.ts). Then use world coordinates as the base.
  // If `parent` is also specified, convert the world position back to
  // parent's local frame so the spawned clone is correctly positioned
  // relative to its new parent.
  const relWorld = rel ? getWorldTransform(rel, ctx) : null;
  const parentWorld = parent ? getWorldTransform(parent, ctx) : null;
  const baseX = relWorld ? relWorld.x : clone.transform.x;
  const baseY = relWorld ? relWorld.y : clone.transform.y;
  const rotDeg = relWorld ? (relWorld.rot || 0) : (clone.transform.rot || 0);
  const rot = rotDeg * Math.PI / 180;
  const offX = Number(kwargs.offset_x ?? 0);
  const offY = Number(kwargs.offset_y ?? 0);
  const forward = Number(kwargs.forward ?? 0);
  const side = Number(kwargs.side ?? 0);
  const local = kwargs.local !== false;
  let dx = offX + forward;
  let dy = offY + side;
  if (local && rel) {
    const localX = offX + Math.cos(rot) * forward + Math.cos(rot + Math.PI / 2) * side;
    const localY = offY + Math.sin(rot) * forward + Math.sin(rot + Math.PI / 2) * side;
    dx = localX;
    dy = localY;
  }

  // Compute desired WORLD position of the clone.
  // - If `kwargs.x/y` given: treated as local-to-parent (if parent) or world (if no parent).
  //   So if parent is specified, kwargs.x is local → world = parentWorld.x + kwargs.x.
  //   If no parent, kwargs.x is world directly.
  // - Else if `rel` given: world = relWorld + offset (dx, dy).
  // - Else: use clone's own transform (already local or world appropriately).
  let worldX: number;
  let worldY: number;
  let worldRot: number;
  if (kwargs.x !== undefined || kwargs.y !== undefined) {
    // v2.0.2 ORBIT: kwargs.x/y adalah LOCAL kepada parent → world =
    // parentWorld + R(parentRot)·(lx, ly), bukan tambahan linear lagi.
    // Axis yang tiada kwargs guna local transform clone sendiri.
    const lx = kwargs.x !== undefined ? Number(kwargs.x) : clone.transform.x;
    const ly = kwargs.y !== undefined ? Number(kwargs.y) : clone.transform.y;
    const cw = parentWorld
      ? composeChildWorld(parentWorld.x, parentWorld.y, parentWorld.rot, lx, ly)
      : { x: lx, y: ly };
    worldX = cw.x;
    worldY = cw.y;
  } else if (rel) {
    worldX = baseX + dx;
    worldY = baseY + dy;
  } else {
    worldX = clone.transform.x;
    worldY = clone.transform.y;
  }
  if (kwargs.rot !== undefined) {
    worldRot = parentWorld ? parentWorld.rot + Number(kwargs.rot) : Number(kwargs.rot);
  } else if (kwargs.inherit_rot && rel) {
    worldRot = rotDeg;
  } else {
    worldRot = parentWorld ? parentWorld.rot + (clone.transform.rot || 0) : (clone.transform.rot || 0);
  }

  // Now convert world → clone's local frame.
  // - If parent specified: clone is a child of parent → local = world - parentWorld.
  // - If no parent: clone is a root object → local = world.
  if (parent && parentWorld) {
    // v2.0.2 ORBIT inverse: local = R(−parentRot)·(world − parent).
    const lw = childLocalFromWorld(worldX, worldY, parentWorld.x, parentWorld.y, parentWorld.rot);
    clone.transform.x = lw.x;
    clone.transform.y = lw.y;
    clone.transform.rot = worldRot - parentWorld.rot;
  } else {
    clone.transform.x = worldX;
    clone.transform.y = worldY;
    clone.transform.rot = worldRot;
  }
  if (kwargs.sX !== undefined) clone.transform.sX = Number(kwargs.sX);
  if (kwargs.sY !== undefined) clone.transform.sY = Number(kwargs.sY);
  if (kwargs.rot !== undefined) clone.transform.rot = Number(kwargs.rot);
  if (kwargs.opacity !== undefined) clone.transform.opacity = Number(kwargs.opacity);
  if (kwargs.name !== undefined) clone.name = String(kwargs.name);
  if (kwargs.layer !== undefined) clone.layer = String(kwargs.layer || "default");
  if (kwargs.tags !== undefined) clone.tags = Array.isArray(kwargs.tags) ? kwargs.tags.map(String) : [String(kwargs.tags)];
  if (kwargs.props !== undefined && kwargs.props && typeof kwargs.props === "object") clone.props = JSON.parse(JSON.stringify(kwargs.props));

  if (parent) {
    parent.children = parent.children || [];
    parent.children.push(clone);
  } else {
    ctx.objects.push(clone);
  }

  initRuntimeForObjectTree(clone, ctx, Number(kwargs.vx) || 0, Number(kwargs.vy) || 0);
  const setVrot = (node: any, isRoot: boolean) => {
    if (isRoot && kwargs.vrot !== undefined) {
      const vel = ctx.velocities.find((v: any) => v.id === node.id);
      if (vel) vel.vrot = Number(kwargs.vrot) || 0;
    }
    for (const c of node.children || []) setVrot(c, false);
  };
  setVrot(clone, true);

  const ids: string[] = [];
  const collectIds = (node: any) => {
    ids.push(node.id);
    for (const c of node.children || []) collectIds(c);
  };
  collectIds(clone);
  ctx.createdIds = ctx.createdIds || [];
  ctx.createdIds.push(...ids);
  ctx.globals._lastCreatedId = clone.id;
  return clone.id;
}

export function findAnimationClip(ctx: Ctx, nameOrId: string): any {
  const key = String(nameOrId || "");
  return (ctx.animationClips || []).find((c: any) => c.id === key || c.name === key) || null;
}

export function ensureAnimationComponent(target: any): any {
  if (!target) return null;
  target.components = target.components || [];
  let anim = target.components.find((c: any) => c.type === "animation");
  if (!anim) {
    anim = { type: "animation", id: makeRuntimeId("anim"), clipId: "", fps: 12, playing: false, loop: true, speed: 1 };
    target.components.push(anim);
  }
  if (!target.components.some((c: any) => c.type === "sprite")) {
    target.components.push({ type: "sprite", id: makeRuntimeId("sprite"), color: "#ffffff" });
  }
  return anim;
}

/**
 * Resolve "self" untuk perintah animasi (play_anim / stop_anim / is_anim_playing).
 *
 * FIX (USER): bila script dipasang sebagai script-only child (node Script
 * di bawah sprite), dulu play_anim() memasang animasi pada node script itu
 * sendiri — node tu tiada sprite, jadi tiada apa yang nampak (laporan:
 * "animation show pada script diri sendiri bukan pada parent").
 *
 * RULE v2 (USER: "ubah juga play animation bukan ke script diri sendiri,
 * sebab ia agak tak konsisten dengan velocity"):
 * BILA-BILA script melekat pada CHILD node (ada parentId), arahan animasi
 * self-context main pada PARENT — BUKAN pada node script itu sendiri.
 *
 * Kenapa diluaskan daripada script-only sahaja? Sebab redirect lama hanya
 * menangkap node yang komponennya 100% script. Node script yang turut
 * membawa komponen lain (contoh paling biasa: user ikut guide lama dan
 * attach komponen Animation pada node script, atau sprite+script child)
 * terlepas dari redirect → play_anim() main "pada script diri sendiri"
 * semula. "Script diri sendiri" memang bukan target animasi yang berguna —
 * node tu bukan benda yang user nampak di scene. Dengan rule ni, behavior
 * animasi selari dengan velocity pada script-only child (redirect execCall)
 * dan dengan falsafah engine: script bawah sesuatu bertindak atas owner.
 *
 * Root object (script pada object TIADA parent) tetap target DIRI SENDIRI —
 * itu kes biasa: script pada Player animate Player sendiri.
 *
 * Nak target diri sendiri secara eksplisit dari child script? Guna
 * play_anim_obj("self", "clip") — nama relativ "self" resolve ke object
 * script itu. Widget scripts (joystick/bar) yang guna `self.parent.X`
 * tak terjejas — mereka akses attribute secara eksplisit.
 */
export function resolveAnimSelfTarget(ctx: Ctx): any {
  const self = findObjectById(ctx, ctx.objId || "");
  if (self && self.parentId) {
    const parent = findObjectById(ctx, self.parentId);
    if (parent) return parent;
  }
  return self;
}

export function playAnimationOn(ctx: Ctx, target: any, clipName: string, kwargs: Record<string, any> = {}): boolean {
  if (!target) return false;
  const clip = findAnimationClip(ctx, clipName);
  if (!clip) {
    ctx.log(`Animation '${clipName}' not found`, "error");
    return false;
  }
  const anim = ensureAnimationComponent(target);
  if (!anim) return false;
  const restart = kwargs.restart === true || kwargs.restart === 1 || String(kwargs.restart) === "true";
  const same = anim.clipId === clip.id && anim.playing;
  if (same && !restart) return true;
  anim.clipId = clip.id;
  anim.fps = Number(kwargs.fps ?? clip.fps ?? anim.fps ?? 12);
  anim.loop = kwargs.loop !== undefined ? Boolean(kwargs.loop) : (clip.loop ?? true);
  anim.speed = Number(kwargs.speed ?? anim.speed ?? 1);
  anim.playing = true;
  anim._idx = 0;
  anim._lastTime = 0;
  anim._finished = false;
  anim._finishEventSent = false;
  const sprite = target.components.find((c: any) => c.type === "sprite");
  // Sprite-sheet clip: mula dengan url sheet + frame rect pertama
  // (sub-rect rujukan, bukan crop — 1 image untuk seluruh animasi).
  const sheetAsset = clip.sheetAssetId
    ? ctx.assets.find((a: any) => a.id === clip.sheetAssetId)
    : null;
  const sheetRects = Array.isArray(clip.sheetFrames) ? clip.sheetFrames.filter(Boolean) : [];
  if (sprite && sheetAsset?.url && sheetRects.length) {
    sprite.assetUrl = sheetAsset.url;
    sprite.frameRect = sheetRects[0];
  } else {
    if (sprite) sprite.frameRect = null;
    const firstAsset = ctx.assets.find((a: any) => a.id === clip.frameAssetIds?.[0]);
    if (sprite && firstAsset) sprite.assetUrl = firstAsset.url;
  }
  return true;
}

export function stopAnimationOn(target: any): boolean {
  const anim = target?.components?.find((c: any) => c.type === "animation");
  if (!anim) return false;
  anim.playing = false;
  return true;
}

export function isAnimationPlayingOn(target: any, clipName?: string, ctx?: Ctx): boolean {
  const anim = target?.components?.find((c: any) => c.type === "animation");
  if (!anim || !anim.playing) return false;
  if (!clipName) return true;
  const clip = ctx ? findAnimationClip(ctx, clipName) : null;
  return anim.clipId === clip?.id || anim.clipId === clipName;
}

export function scriptCollisionBounds(obj: any, coll: any) {
  // Delegate to shared collision math (rotated AABB for box/polygon, square for circle).
  // Kept as wrapper so existing call sites keep working.
  return aabbBounds(obj, coll);
}

export function scriptBoundsOverlap(a: any, b: any) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

export function joystickStateFromTouch(
  ctx: Ctx,
  baseName: string,
  knobName: string,
  radius: number,
  deadzone = 0.1,
  outerRadius = 0,
  varName = "joy",
  reset = false,
) {
  const base = findObjectByName(ctx, baseName);
  const knob = findObjectByName(ctx, knobName);
  const safeRadius = Math.max(1, Number(radius || 1));
  const dz = Math.max(0, Math.min(0.95, Number(deadzone || 0)));
  const stopRadius = Math.max(0, Number(outerRadius || 0));

  if (!base) {
    return { x: 0, y: 0, val: 0, ang: 0, active: false };
  }

  if (reset) {
    if (knob) {
      if (knob.parentId || findObjectByName(ctx, `${baseName}.${knob.name}`)) {
        knob.transform.x = 0;
        knob.transform.y = 0;
      } else {
        knob.transform.x = base.transform.x;
        knob.transform.y = base.transform.y;
      }
    }
    const state = { x: 0, y: 0, val: 0, ang: 0, active: false };
    writeJoystickGlobals(ctx, varName, state);
    return state;
  }

  const useScreen = !!base.transform?.ui;
  const tx = useScreen
    ? (ctx.globals._lastTouchScreenX ?? ctx.globals.last_touch_screen_x ?? 0)
    : (ctx.globals._lastTouchX ?? ctx.globals.last_touch_x ?? 0);
  const ty = useScreen
    ? (ctx.globals._lastTouchScreenY ?? ctx.globals.last_touch_screen_y ?? 0)
    : (ctx.globals._lastTouchY ?? ctx.globals.last_touch_y ?? 0);

  const dx = tx - (base.transform?.x || 0);
  const dy = ty - (base.transform?.y || 0);
  const dist = Math.hypot(dx, dy);
  const angRad = Math.atan2(dy, dx);
  const ang = angRad * 180 / Math.PI;
  const ux = dist > 0 ? dx / dist : 0;
  const uy = dist > 0 ? dy / dist : 0;
  const visualDist = Math.min(dist, safeRadius);
  const knobX = ux * visualDist;
  const knobY = uy * visualDist;

  let val = Math.min(dist / safeRadius, 1);
  if (val < dz) val = 0;
  else val = (val - dz) / (1 - dz);
  if (stopRadius > 0 && dist > stopRadius) val = 0;

  const state = {
    x: ux * val,
    y: uy * val,
    raw_x: dx,
    raw_y: dy,
    knob_x: knobX,
    knob_y: knobY,
    val,
    ang,
    active: val > 0,
  };

  if (knob) {
    // If knob is child of base, local x/y is the offset. If root, world/screen position = base + offset.
    const isChild = knob.parentId === base.id || (base.children || []).some((c: any) => c.id === knob.id);
    knob.transform.x = isChild ? knobX : (base.transform.x + knobX);
    knob.transform.y = isChild ? knobY : (base.transform.y + knobY);
  }
  writeJoystickGlobals(ctx, varName, state);
  return state;
}

export function writeJoystickGlobals(ctx: Ctx, varName: string, state: any) {
  const key = String(varName || "joy").replace(/[^a-zA-Z0-9_]/g, "_");
  ctx.globals[`${key}_x`] = state.x || 0;
  ctx.globals[`${key}_y`] = state.y || 0;
  ctx.globals[`${key}_val`] = state.val || 0;
  ctx.globals[`${key}_ang`] = state.ang || 0;
  ctx.globals[`${key}_active`] = !!state.active;
  ctx.globals[`${key}_knob_x`] = state.knob_x || 0;
  ctx.globals[`${key}_knob_y`] = state.knob_y || 0;
}

export function isGroundedByName(ctx: Ctx, name?: string): boolean {
  const target = name ? findObjectByName(ctx, name) : findObjectById(ctx, ctx.objId || "");
  return !!target?._grounded;
}

export function storagePrefix(ctx: Ctx): string {
  return ctx.storagePrefix || "applet-game:default:";
}

/** Read a namespaced save and migrate legacy `game_` / `ais_game_` keys once. */
export function readPersistentStorage(ctx: Ctx, key: string): string | null {
  const scopedKey = `${storagePrefix(ctx)}${key}`;
  const scoped = localStorage.getItem(scopedKey);
  if (scoped !== null) return scoped;
  const legacy = localStorage.getItem(`game_${key}`) ?? localStorage.getItem(`ais_game_${key}`);
  if (legacy !== null) {
    try { localStorage.setItem(scopedKey, legacy); } catch {}
  }
  return legacy;
}

/**
 * Wrapper that runs execCall and captures the return value.
 * Used by evalAst when getter functions (velocity_obj, position_obj, etc.)
 * are called as expressions (RHS of assignment).
 */
export function execCallAndReturn(call: Extract<Expr, { kind: "call" }>, ctx: Ctx, args: any[], kwargs: Record<string, any>): any {
  return execCall(call, ctx, args, kwargs);
}

export function evalCallArgument(callName: string, index: number, arg: Expr, ctx: Ctx): any {
  // Ad types are enum-like literals, not game variables. Preserve the
  // unquoted shorthand in both expression and statement execution paths.
  if (
    callName === "play_ad" && index === 0 && arg.kind === "var" && arg.scope === "auto" &&
    (arg.name.toLowerCase() === "banner" || arg.name.toLowerCase() === "interstitial")
  ) {
    return arg.name.toLowerCase();
  }
  return evalAst(arg, ctx);
}
