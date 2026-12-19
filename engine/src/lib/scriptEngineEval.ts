/*
 * scriptEngineEval — signals, builtin methods, transform aliases,
 * registry-driven property helpers, runtime attr engine, evalAst/execStmts, ads bridge.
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
import { findObjectByIdInTree, findObjectById, makeRuntimeId, cloneObjectTreeWithNewIds, initRuntimeForObjectTree, resolveRelativeRefs, findObjectByNameAll, findObjectByName, flattenObjects, normalizeKeyName, keyState, getWorldTransform, measureContentBounds, clampScroll, runtimeCreateObject, findAnimationClip, stopAnimationOn, isAnimationPlayingOn, scriptCollisionBounds, scriptBoundsOverlap, joystickStateFromTouch, writeJoystickGlobals, isGroundedByName, storagePrefix, readPersistentStorage, evalCallArgument, execCallAndReturn, playAnimationOn, resolveAnimSelfTarget } from "./scriptEngineHelpers";
import { execCall } from "./scriptEngineCall";

export const CALL_UNHANDLED = Symbol("SF_CALL_UNHANDLED");

export class BreakSignal {}
export class ContinueSignal {}
export class ReturnSignal { value: any; constructor(v: any) { this.value = v; } }

export const COMPONENT_TYPES = new Set(["sprite", "rigidbody", "collision", "text", "animation", "script"]);

export type EngineProxy = { __engineProxy: "position" | "scale" | "size"; __target: any };

export function isEngineProxy(v: any): v is EngineProxy {
  return !!v && typeof v === "object" && typeof v.__engineProxy === "string" && !!v.__target;
}

export function isRenderObjectLike(v: any): boolean {
  return !!v && typeof v === "object" && !!v.transform && Array.isArray(v.components);
}

/** Helper used by list/dict comprehension to bind the loop variable(s).
 *  If secondaryVar is set, `value` is treated as a tuple/array of [k, v].
 *  Otherwise, `value` is assigned directly to varName. */
export function assignCompVar(ctx: Ctx, varName: string, secondaryVar: string | null, value: any, secondaryValue?: any): void {
  if (secondaryVar) {
    ctx.locals[varName] = value;
    ctx.locals[secondaryVar] = secondaryValue;
  } else {
    ctx.locals[varName] = value;
  }
}

export function isTransformLike(v: any): boolean {
  return !!v && typeof v === "object" && "x" in v && "y" in v && ("sX" in v || "sY" in v || "rot" in v);
}

/**
 * Apply a Python-style format spec to a value.
 * Supported specs:
 *   - .Nf    → fixed-point with N decimals (e.g. ".2f" → 3.14)
 *   - .Ne    → scientific notation
 *   - 0Nd    → zero-padded integer with N digits (e.g. "03d" → "042")
 *   - Nd     → space-padded integer with N digits
 *   - >N     → right-align in N chars
 *   - <N     → left-align in N chars
 *   - ^N     → center in N chars
 */
export function applyFormatSpec(value: any, spec: string): string {
  if (value == null) return "";
  // float spec: .Nf
  let m = /^\.(\d+)f$/.exec(spec);
  if (m) {
    const decimals = parseInt(m[1], 10);
    return Number(value).toFixed(decimals);
  }
  // scientific: .Ne
  m = /^\.(\d+)e$/.exec(spec);
  if (m) {
    const decimals = parseInt(m[1], 10);
    return Number(value).toExponential(decimals);
  }
  // zero-padded int: 0Nd
  m = /^0(\d+)d$/.exec(spec);
  if (m) {
    const width = parseInt(m[1], 10);
    const num = Math.trunc(Number(value));
    return String(num).padStart(width, "0");
  }
  // space-padded int: Nd
  m = /^(\d+)d$/.exec(spec);
  if (m) {
    const width = parseInt(m[1], 10);
    const num = Math.trunc(Number(value));
    return String(num).padStart(width, " ");
  }
  // right-align: >N
  m = /^>(\d+)$/.exec(spec);
  if (m) {
    const width = parseInt(m[1], 10);
    return String(value).padStart(width, " ");
  }
  // left-align: <N
  m = /^<(\d+)$/.exec(spec);
  if (m) {
    const width = parseInt(m[1], 10);
    return String(value).padEnd(width, " ");
  }
  // center-align: ^N
  m = /^\^(\d+)$/.exec(spec);
  if (m) {
    const width = parseInt(m[1], 10);
    const s = String(value);
    const total = width - s.length;
    if (total <= 0) return s;
    const left = Math.floor(total / 2);
    const right = total - left;
    return " ".repeat(left) + s + " ".repeat(right);
  }
  // Percentage: .N%
  m = /^\.(\d+)%$/.exec(spec);
  if (m) {
    const decimals = parseInt(m[1], 10);
    return (Number(value) * 100).toFixed(decimals) + "%";
  }
  // Fallback: just stringify
  return String(value);
}

/* ------------------------------------------------------------------
 * POSTFIX PSEUDO-CALLS — shared handler (tree-walker + bytecode VM).
 *
 * parsePostfix wraps slices and method calls as pseudo-calls:
 *   arr[0:3]        → __slice__(arr, start, stop, step)
 *   dict.get(k, d)  → __method__(dict, "get", k, d)
 *   (expr)(args)    → __call__(expr, ...args)
 *
 * FIX (BYTECODE PARITY BUG — critical): sebelum ni pseudo-calls ini HANYA
 * di-handle dalam evalAst (tree-walker). Tapi BYTECODE VM delegate SEMUA
 * CALL_BUILTIN ke execBuiltinCall → execCall — yang TAK tahu pun pasal
 * pseudo-calls ni. Akibatnya `arr.append(x)`, `dict.get(k)`, `s.upper()`,
 * dan slice `arr[0:2]` semua senyap return undefined bila game berjalan
 * through bytecode (editor preview + exported game!). Handler ini kongsi
 * oleh kedua-dua path supaya parity kekal.
 * ------------------------------------------------------------------ */
export function execPostfixPseudoCall(
  name: string,
  args: any[],
  kwargs: Record<string, any>,
  ctx: Ctx,
): { handled: boolean; value?: any } {
  // __slice__(target, start, stop, step) — Python slice syntax arr[0:3]
  if (name === "__slice__") {
    const target = args[0];
    const start = args[1] === null ? undefined : args[1];
    const stop = args[2] === null ? undefined : args[2];
    const step = args[3] === null ? undefined : args[3];
    if (typeof target === "string") {
      // String slice — Python semantics with negative indices.
      const len = target.length;
      const s = typeof start === "number" ? (start < 0 ? Math.max(0, len + start) : start) : 0;
      const e = typeof stop === "number" ? (stop < 0 ? Math.max(0, len + stop) : stop) : len;
      if (step !== undefined && step !== 1) {
        const out: string[] = [];
        const st = step > 0 ? 1 : -1;
        for (let i = s; st > 0 ? i < e : i > e; i += step) {
          if (i >= 0 && i < len) out.push(target[i]);
        }
        return { handled: true, value: out.join("") };
      }
      return { handled: true, value: target.slice(s, e) };
    }
    if (Array.isArray(target)) {
      const len = target.length;
      const s = typeof start === "number" ? (start < 0 ? Math.max(0, len + start) : start) : 0;
      const e = typeof stop === "number" ? (stop < 0 ? Math.max(0, len + stop) : stop) : len;
      if (step !== undefined && step !== 1) {
        const out: any[] = [];
        const st = step > 0 ? 1 : -1;
        for (let i = s; st > 0 ? i < e : i > e; i += step) {
          if (i >= 0 && i < len) out.push(target[i]);
        }
        return { handled: true, value: out };
      }
      return { handled: true, value: target.slice(s, e) };
    }
    return { handled: true, value: target };
  }

  // __method__(target, methodName, ...args) — Python-style method call.
  if (name === "__method__") {
    const target = args[0];
    const methodName = String(args[1]);
    const methodArgs = args.slice(2);
    return { handled: true, value: callBuiltinMethod(target, methodName, methodArgs, kwargs, ctx) };
  }

  // __call__(target, ...args) — call a function-typed value directly.
  if (name === "__call__") {
    const target = args[0];
    const callArgs = args.slice(1);
    if (typeof target === "function") {
      return { handled: true, value: target(...callArgs) };
    }
    return { handled: true, value: null };
  }

  return { handled: false };
}

/* ------------------------------------------------------------------ */

/**
 * Dispatch a Python-style method call on a built-in type.
 * Called via `__method__` pseudo-call from parsePostfix.
 *
 * Supported targets:
 *   - Array: append, pop, len, count, index, insert, remove, reverse, sort, copy, extend, clear
 *   - String: upper, lower, strip, lstrip, rstrip, split, replace, find, startswith, endswith,
 *             contains, format, count, index, join
 *   - Dict: get, keys, values, items, pop, has, update, clear, copy
 */
export function callBuiltinMethod(target: any, methodName: string, args: any[], kwargs: Record<string, any>, ctx?: Ctx): any {
  // === ARRAY methods ===
  if (Array.isArray(target)) {
    switch (methodName) {
      case "append":
        target.push(args[0]);
        return null;
      case "pop": {
        const idx = typeof args[0] === "number" ? args[0] : target.length - 1;
        if (idx < 0 || idx >= target.length) return null;
        return target.splice(idx, 1)[0];
      }
      case "len":
      case "length":
      case "count": {
        // count() with arg = count occurrences; without arg = length
        if (methodName === "count" && args.length > 0) {
          return target.filter((x: any) => x === args[0]).length;
        }
        return target.length;
      }
      case "insert":
        if (typeof args[0] === "number" && args[0] >= 0 && args[0] <= target.length) {
          target.splice(args[0], 0, args[1]);
        }
        return null;
      case "remove": {
        const i = target.indexOf(args[0]);
        if (i >= 0) target.splice(i, 1);
        return null;
      }
      case "reverse":
        target.reverse();
        return null;
      case "sort":
        target.sort((a: any, b: any) => (a > b ? 1 : a < b ? -1 : 0));
        return null;
      case "copy":
        return [...target];
      case "extend":
        if (Array.isArray(args[0])) target.push(...args[0]);
        return null;
      case "clear":
        target.length = 0;
        return null;
      case "index":
        return target.indexOf(args[0]);
      case "first":
        return target[0];
      case "last":
        return target[target.length - 1];
      case "join":
        return target.join(typeof args[0] === "string" ? args[0] : "");
      default:
        return undefined;
    }
  }

  // === STRING methods ===
  if (typeof target === "string") {
    switch (methodName) {
      case "upper":
        return target.toUpperCase();
      case "lower":
        return target.toLowerCase();
      case "strip":
      case "trim":
        return target.trim();
      case "lstrip":
        return target.replace(/^\s+/, "");
      case "rstrip":
        return target.replace(/\s+$/, "");
      case "split": {
        const sep = typeof args[0] === "string" ? args[0] : undefined;
        return sep !== undefined ? target.split(sep) : target.split(/\s+/).filter((s: string) => s.length > 0);
      }
      case "replace":
        return target.split(String(args[0])).join(String(args[1] ?? ""));
      case "find":
        return target.indexOf(String(args[0]));
      case "startswith":
        return target.startsWith(String(args[0]));
      case "endswith":
        return target.endsWith(String(args[0]));
      case "contains":
        return target.includes(String(args[0]));
      case "count": {
        if (!args[0]) return 0;
        const sub = String(args[0]);
        if (sub === "") return 0;
        let count = 0, pos = 0;
        while ((pos = target.indexOf(sub, pos)) !== -1) { count++; pos += sub.length; }
        return count;
      }
      case "index":
        return target.indexOf(String(args[0]));
      case "format":
        // Simple {} substitution: "Hello {}".format("World")
        return target.replace(/\{\}/g, () => String(args.shift() ?? ""));
      case "len":
      case "length":
        return target.length;
      case "char":
      case "char_at":
        return target[args[0]] || "";
      default:
        return undefined;
    }
  }

  // === RENDER-OBJECT methods (must come BEFORE generic dict block) ===
  // Special method calls on render objects (parsed as `__method__(target, name, ...args)`).
  // Render objects have their own attribute access (runtimeGetAttr/runtimeSetAttr),
  // so dict methods like .get/.has/.keys don't apply to them — only to plain dicts.
  // We intercept here to handle `self.parent(n)` and `self.child(n)` for
  // multi-level hierarchy traversal.
  if (isRenderObjectLike(target)) {
    switch (methodName) {
      case "parent": {
        // self.parent(n) — multi-level parent traversal shorthand.
        //   self.parent     → returns immediate parent (handled by runtimeGetAttr)
        //   self.parent()   → returns immediate parent (depth=1, same as no arg)
        //   self.parent(1) → returns immediate parent
        //   self.parent(2) → grandparent (parent of parent)
        //   self.parent(5) → 5 levels up
        //
        // This is the OFFICIAL shorthand for multi-level traversal.
        // Legacy `self.parent.parent.parent...` chains still work via
        // runtimeGetAttr, but `self.parent(n)` is preferred for deep hierarchies.
        if (!ctx) return null;
        let depth = 1;
        if (args.length > 0 && typeof args[0] === "number") {
          depth = Math.max(1, Math.floor(args[0]));
        }
        let current: any = target;
        for (let i = 0; i < depth; i++) {
          if (!current || !current.parentId) return null;
          current = findObjectById(ctx, current.parentId);
          if (!current) return null;
        }
        return current;
      }
      case "child": {
        // self.child(n) — multi-level child traversal shorthand.
        //   self.child       → returns first child (handled by runtimeGetAttr)
        //   self.child()     → returns first child (depth=1)
        //   self.child(1)    → returns first child
        //   self.child(2)    → returns first child's first child (grandchild)
        //   self.child(5)    → 5 levels down (following first child each time)
        //
        // For accessing a SPECIFIC child by name, use attribute access:
        //   self.Knob        → child named "Knob"
        //   self.Clip.Fill   → dot-path traversal
        //
        // self.child(n) follows the FIRST child at each level — useful for
        // deep widget hierarchies where you know the structure but not the
        // names. For named access, use self.child_name instead.
        //
        // self.child.props.variable → access props on the first child
        // (self.child returns the child object, then .props accesses its props)
        if (!ctx) return null;
        let depth = 1;
        if (args.length > 0 && typeof args[0] === "number") {
          depth = Math.max(1, Math.floor(args[0]));
        }
        let current: any = target;
        for (let i = 0; i < depth; i++) {
          if (!current || !current.children || current.children.length === 0) return null;
          current = current.children[0];  // follow first child
        }
        return current;
      }
      case "play_anim": {
        // self.play_anim("walk") / self.parent.play_anim("walk") — main
        // animasi pada object handle ini. kwargs: loop, restart, speed.
        // Script-only child → redirect ke parent (sama macam command
        // play_anim — script node takde sprite, animasi tak nampak).
        if (!ctx) return null;
        const animTarget = isScriptOnlyObject(target) && target.parentId
          ? (findObjectById(ctx, target.parentId) || target)
          : target;
        return playAnimationOn(ctx, animTarget, String(args[0] || ""), kwargs);
      }
      case "stop_anim": {
        // self.parent.stop_anim() — henti animasi pada object ini.
        // Script-only child → redirect ke parent (sama macam play_anim).
        if (!ctx) return null;
        const stopTarget = isScriptOnlyObject(target) && target.parentId
          ? (findObjectById(ctx, target.parentId) || target)
          : target;
        stopAnimationOn(stopTarget);
        return null;
      }
      case "is_anim_playing": {
        // self.parent.is_anim_playing("walk") → True/False.
        if (!ctx) return false;
        return isAnimationPlayingOn(target, args[0] !== undefined ? String(args[0]) : undefined, ctx);
      }
      // Render objects don't have other "method calls" — everything else
      // falls through to undefined (they use attribute access, not methods).
      default:
        return undefined;
    }
  }

  // === DICT methods ===
  if (target && typeof target === "object" && !Array.isArray(target)) {
    switch (methodName) {
      case "get": {
        const key = String(args[0]);
        if (key in target) return target[key];
        return args.length > 1 ? args[1] : null;
      }
      case "keys":
        return Object.keys(target);
      case "values":
        return Object.values(target);
      case "items": {
        // Return list of [key, value] tuples (as lists).
        return Object.entries(target).map(([k, v]) => [k, v]);
      }
      case "pop": {
        const key = String(args[0]);
        if (key in target) {
          const v = target[key];
          delete target[key];
          return v;
        }
        return args.length > 1 ? args[1] : null;
      }
      case "has":
      case "contains":
        return String(args[0]) in target;
      case "update":
        if (args[0] && typeof args[0] === "object") Object.assign(target, args[0]);
        return null;
      case "clear":
        for (const k of Object.keys(target)) delete target[k];
        return null;
      case "copy":
        return { ...target };
      case "len":
      case "length":
      case "count":
        return Object.keys(target).length;
      default:
        return undefined;
    }
  }

  // === Number methods (rare) ===
  if (typeof target === "number") {
    switch (methodName) {
      case "abs": return Math.abs(target);
      case "int": return Math.floor(target);
      case "float": return parseFloat(String(target));
      case "str": return String(target);
      default: return undefined;
    }
  }

  return undefined;
}

export function getTransformAlias(t: any, name: string): any {
  switch (name) {
    case "x": case "position_x": case "local_x": return t.x;
    case "y": case "position_y": case "local_y": return t.y;
    case "sX": case "sx": case "scale_x": case "width": case "w": return t.sX;
    case "sY": case "sy": case "scale_y": case "height": case "h": return t.sY;
    case "rot": case "rotation": case "angle": return t.rot;
    case "opacity": case "alpha": return t.opacity ?? 1;
    case "z": case "zIndex": case "z_index": return t.z ?? 0;
    case "ui": case "screen_space": return !!t.ui;
    case "anchor": return t.anchor ?? "free";
    case "visible": case "visibility": return t.visible !== false;
    default: return t[name];
  }
}

export function setTransformAlias(t: any, name: string, value: any): boolean {
  switch (name) {
    case "x": case "position_x": case "local_x": t.x = Number(value); return true;
    case "y": case "position_y": case "local_y": t.y = Number(value); return true;
    case "sX": case "sx": case "scale_x": case "width": case "w": t.sX = Number(value); return true;
    case "sY": case "sy": case "scale_y": case "height": case "h": t.sY = Number(value); return true;
    case "rot": case "rotation": case "angle": t.rot = Number(value); return true;
    case "opacity": case "alpha": t.opacity = Math.max(0, Math.min(1, Number(value))); return true;
    case "z": case "zIndex": case "z_index": t.z = Number(value); return true;
    case "ui": case "screen_space": t.ui = Boolean(value); return true;
    case "anchor": t.anchor = String(value || "free"); return true;
    case "visible": case "visibility": t.visible = Boolean(value); return true;
    default: return false;
  }
}

/**
 * Shared kwargs applier for the transform() family of Python builtins.
 * Keeps transform() / transform_obj() / transform_obj_by_id() consistent —
 * they all accept the SAME keywords: x, y, sX, sY, rot, z, opacity, ui, anchor
 * (plus the lowercase snake_case aliases handled by setTransformAlias).
 */
export function applyTransformKwargs(target: any, kwargs: Record<string, any>): void {
  if (!target || !target.transform) return;
  const t = target.transform;
  for (const key of Object.keys(kwargs)) {
    if (key === "scale") {
      // scale(x) or scale(x, y) — uniform or per-axis, common shorthand.
      const v = kwargs.scale;
      if (typeof v === "number") {
        t.sX = v;
        t.sY = v;
      } else if (Array.isArray(v) && v.length >= 2) {
        t.sX = Number(v[0]);
        t.sY = Number(v[1]);
      }
      continue;
    }
    if (key === "width" || key === "height") {
      setTransformAlias(t, key, kwargs[key]);
      continue;
    }
    if (key === "opacity" || key === "alpha") {
      t.opacity = Math.max(0, Math.min(1, Number(kwargs[key])));
      continue;
    }
    if (key === "ui" || key === "screen_space") {
      t.ui = Boolean(kwargs[key]);
      continue;
    }
    if (key === "anchor") {
      t.anchor = String(kwargs[key] || "free");
      continue;
    }
    if (key === "visible" || key === "visibility") {
      t.visible = Boolean(kwargs[key]);
      continue;
    }
    setTransformAlias(t, key, kwargs[key]);
  }
}

// ============================================================
// REGISTRY-DRIVEN COMPONENT API HELPERS (v2.0.14)
//
// "Apa yang wujud di Properties itulah yang script boleh kawal" —
// semua kwargs keluarga component/ui_control diproses oleh
// applyGroupKwargs yang membaca PROPERTY_GROUPS + PROPERTY_ALIASES
// (scriptApiRegistry.ts). Bila field baharu ditambah pada schema
// dan didaftarkan, ia automatik boleh dikawal melalui kod — tiada
// API manual perlu ditambah.
// ============================================================
export type GroupProp = { name: string; detail: string; type?: string; key?: string };

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  let prev = new Array(n + 1).fill(0).map((_, i) => i);
  for (let i = 1; i <= m; i++) {
    const curr = [i];
    for (let j = 1; j <= n; j++) {
      curr[j] = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    prev = curr;
  }
  return prev[n];
}

/** Cadangan nama paling hampir (Levenshtein) untuk mesej amaran. */
export function closestRegistryName(input: string, candidates: string[]): string | undefined {
  const lower = input.toLowerCase();
  let best: string | undefined;
  let bestDist = Infinity;
  for (const c of candidates) {
    const d = levenshtein(lower, c.toLowerCase());
    if (d < bestDist) { bestDist = d; best = c; }
  }
  const threshold = Math.max(2, Math.floor(lower.length / 3));
  return bestDist <= threshold ? best : undefined;
}

/** Resolve kwarg kepada canonical data field dalam kumpulan registry.
 *  Pulang { key } bila dikenali, atau { error } dengan cadangan bila typo. */
export function resolveGroupKwarg(group: string, kwarg: string): { key: string } | { error: string } {
  const props = ((PROPERTY_GROUPS as Record<string, GroupProp[]>)[group]) || [];
  const aliases = ((PROPERTY_ALIASES as Record<string, Record<string, string>>)[group]) || {};
  if (aliases[kwarg]) return { key: aliases[kwarg] };
  const hit = props.find((p) => p.name === kwarg);
  if (hit) return { key: hit.key || hit.name };
  const allNames = [...props.map((p) => p.name), ...Object.keys(aliases)];
  const suggestion = closestRegistryName(kwarg, allNames);
  return {
    error: suggestion
      ? `'${kwarg}' bukan property ${group}. Cadangan: '${suggestion}'.`
      : `'${kwarg}' bukan property ${group}. Semak senarai property dalam Guide.`,
  };
}

/** Apply kwargs ke data component/uiControl mengikut registry kumpulan.
 *  Kwarg tak dikenali → amaran debug (game terus jalan, bukan crash). */
export function applyGroupKwargs(ctx: Ctx, group: string, data: any, kwargs: Record<string, any>, apiName: string): void {
  if (!data) return;
  for (const k of Object.keys(kwargs)) {
    const r = resolveGroupKwarg(group, k);
    if ("error" in r) {
      reportWarning(ctx, `${apiName}: ${r.error}`);
      continue;
    }
    data[r.key] = kwargs[k];
  }
}

export const LIFECYCLE_COMPONENT_TYPES = ["sprite", "rigidbody", "collision", "text", "animation", "wheel"];
export const COMPONENT_REGISTRY_GROUP: Record<string, string> = {
  sprite: "sprite",
  rigidbody: "rigidbody",
  collision: "collision",
  text: "text",
  animation: "animation",
  // wheel — tiada group registry; kwargs di-apply raw (wheel_joint API meliputi)
};

/** Normalize argumen jenis component: "ui"/"ui_control"/"ui-control" → "ui". */
export function normalizeComponentTypeArg(raw: string): string | null {
  const t = String(raw || "").trim().toLowerCase().replace(/-/g, "_");
  if (t === "ui" || t === "ui_control" || t === "uicontrol") return "ui";
  return LIFECYCLE_COMPONENT_TYPES.includes(t) ? t : null;
}

/** Dapat component jenis tertentu — CIPTA automatik jika tiada (macam
 *  set_text/set_rigidbody) supaya "component yang tak wujud" tak buat
 *  script gagal. ID ikut urutan c1, c2, ... macam editor. */
export function ensureComponent(target: any, type: string): any {
  if (!target) return null;
  target.components = target.components || [];
  let comp = target.components.find((c: any) => c.type === type);
  if (!comp) {
    comp = createComponent(type as any, {
      existingComponentIds: (target.components || []).map((c: any) => c.id),
    });
    target.components.push(comp);
  }
  return comp;
}

/** Resolve nama aset Resources → URL (sama semantik dengan set_sprite). */
export function resolveSpriteAssetUrl(ctx: Ctx, raw: string, apiName: string): string | null {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (/^(data:|https?:\/\/|blob:|\/)/i.test(s)) return s;
  const lower = s.toLowerCase();
  const stripExt = (n: string) => n.replace(/\.[^/.]+$/, "").toLowerCase();
  const assets = ctx.assets || [];
  const exact = assets.find((a: any) =>
    String(a.name || "").toLowerCase() === lower || String(a.id || "").toLowerCase() === lower
  );
  if (exact?.url) return String(exact.url);
  const noExt = assets.find((a: any) => stripExt(String(a.name || "")) === stripExt(lower));
  if (noExt?.url) return String(noExt.url);
  reportWarning(ctx, `${apiName}: image asset "${s}" not found in Resources.`);
  return null;
}

/** Medan data objek yang diketahui (path pertama set_property/get_property).
 *  Head di luar senarai ini yang MENYERUPAI entri di sini dianggap typo →
 *  amaran + sekat (elak cipta data sampah senyap). Head betul-betul asing
 *  (data custom pengguna) dibenarkan seperti sebelumnya. */
export const KNOWN_OBJECT_PATHS = new Set([
  "transform", "color", "components", "props", "uiControl", "tags", "tag", "layer", "groups",
  "children", "parentId", "name", "id", "type", "scroll", "grid", "parallax", "tilemap",
  "clipShape", "clipInset", "clipPoints", "sceneInstance", "visible", "anchor", "z", "ui",
  "opacity", "width", "height", "scale", "size", "position", "pos", "rotation", "rot",
  "angle", "velocity", "sprite", "rigidbody", "collision", "text", "animation", "script",
  "wheel", "grounded", "ground_name", "x", "y", "sX", "sY",
]);

/** Validasi dot-path property (set_property/get_property) lawan registry.
 *  Pulang true = teruskan; false = typo dikesan (amaran dah direport). */
export function validatePropertyPath(ctx: Ctx, propPath: string, apiName: string): boolean {
  const parts = String(propPath || "").split(".").filter(Boolean);
  if (parts.length === 0) return true;
  const head = parts[0];
  const groupNames = Object.keys(PROPERTY_GROUPS);
  if (groupNames.includes(head)) {
    if (parts.length >= 2) {
      const r = resolveGroupKwarg(head, parts[1]);
      if ("error" in r) {
        reportWarning(ctx, `${apiName}: ${r.error}`);
        return false;
      }
    }
    return true;
  }
  if (KNOWN_OBJECT_PATHS.has(head)) return true;
  const suggestion = closestRegistryName(head, [...groupNames, ...Array.from(KNOWN_OBJECT_PATHS)]);
  if (suggestion) {
    reportWarning(ctx, `${apiName}: path '${head}' tidak wujud pada objek. Cadangan: '${suggestion}'.`);
    return false;
  }
  return true;
}

/**
 * Canonical dynamic property getter for the custom Python runtime.
 * This is the object model. Both tree-walker and bytecode VM should call this.
 */
export function runtimeGetAttr(target: any, name: string, ctx?: Ctx): any {
  if (target == null) return undefined;

  if (isEngineProxy(target)) {
    const t = target.__target.transform || target.__target;
    if (target.__engineProxy === "position") {
      if (name === "x") return t.x;
      if (name === "y") return t.y;
    }
    if (target.__engineProxy === "scale" || target.__engineProxy === "size") {
      if (["x", "width", "w", "sX", "scale_x"].includes(name)) return t.sX;
      if (["y", "height", "h", "sY", "scale_y"].includes(name)) return t.sY;
    }
    return getTransformAlias(t, name);
  }

  if (Array.isArray(target)) {
    if (name === "length" || name === "count") return target.length;
    if (name === "first") return target[0];
    if (name === "last") return target[target.length - 1];
    return (target as any)[name];
  }

  if (isRenderObjectLike(target)) {
    const t = target.transform;
    // SCROLL container — read current content offset.
    if (name === "scroll_x") return (target as any).scroll?.x ?? 0;
    if (name === "scroll_y") return (target as any).scroll?.y ?? 0;
    // WORLD coordinates — child x/y are LOCAL (relative to parent). world_*
    // walks the parent chain with the SAME additive composition the engine
    // uses (matches flattenWithWorldTransform in childUtils.ts), so runtime
    // == editor preview. Requires ctx to resolve parents.
    if (name === "world_x" || name === "world_y" || name === "world_rot" || name === "world_rotation") {
      const w = getWorldTransform(target, ctx as Ctx);
      if (name === "world_x") return w.x;
      if (name === "world_y") return w.y;
      return w.rot;
    }
    // Natural object aliases: player.x, player.width, player.rotation, player.opacity
    if (["x", "y", "position_x", "position_y", "local_x", "local_y", "sX", "sY", "sx", "sy", "scale_x", "scale_y", "width", "height", "w", "h", "rot", "rotation", "angle", "opacity", "alpha", "z", "zIndex", "z_index", "ui", "screen_space", "anchor", "visible", "visibility"].includes(name)) {
      return getTransformAlias(t, name);
    }
    if (name === "position" || name === "pos") return { __engineProxy: "position", __target: target };
    if (name === "scale") return { __engineProxy: "scale", __target: target };
    if (name === "size") return { __engineProxy: "size", __target: target };
    if (name === "transform") return t;
    if (name === "children") return target.children || [];
    // self.child → returns the FIRST child (or null if no children).
    // For multi-level: self.child(2) — see callBuiltinMethod case "child".
    if (name === "child") return (target.children || [])[0] || null;
    if (name === "components") return target.components || [];
    if (name === "props" || name === "data") {
      // === SCRIPT-ONLY CHILD REDIRECT (CRITICAL FIX) ===
      // When the target is a script-only child (object whose only components
      // are scripts) AND it has a parent, redirect `props` access to the
      // PARENT's props. This makes:
      //   - `self.props.hp = 100` write to parent.props.hp (not script-only child)
      //   - `self.props.hp -= 1` decrement parent.props.hp ✓
      //
      // Rationale: users attach scripts to a parent (e.g. Enemy), expecting
      // `self.props.X` to refer to the parent's data. Without redirect,
      // writing to `self.props.X` would silently modify an invisible
      // script-only child's props — leaving the parent's props untouched.
      //
      // This is a TARGETED redirect — only `props` access is redirected.
      // Other `self.X` accesses (e.g. `self.parent`, `self.name`, `self.sX`)
      // still return the script-only child's own attributes, so widget
      // scripts using `self.parent.X` patterns still work.
      if (isScriptOnlyObject(target) && target.parentId) {
        const parent = findObjectByIdInTree(ctx?.objects || [], target.parentId);
        if (parent) {
          if (!parent.props) parent.props = {};
          return parent.props;
        }
      }
      if (!target.props) target.props = {};
      return target.props;
    }
    if (name === "tags") {
      if (!target.tags) target.tags = [];
      return target.tags;
    }
    if (name === "tag") return (target.tags || [])[0] || "";
    if (name === "layer") return target.layer || "default";
    if (name === "group" || name === "groups") {
      if (!target.groups) target.groups = [];
      return target.groups;
    }
    if (name === "parent") return ctx ? findObjectById(ctx, target.parentId || "") : null;
    if (name === "velocity") return ctx ? (ctx.velocities.find((v: any) => v.id === target.id) || null) : null;
    if (name === "grounded" || name === "is_grounded") return !!target._grounded;
    if (name === "ground_id") return target._groundId || "";
    if (name === "ground_name") return target._groundName || "";
    if (COMPONENT_TYPES.has(name)) return (target.components || []).find((c: any) => c.type === name) || null;

    // Child access: node.enemy
    const child = (target.children || []).find((c: any) => c.name === name) ||
      (target.children || []).find((c: any) => String(c.name).toLowerCase() === name.toLowerCase());
    if (child) return child;

    return target[name];
  }

  if (isTransformLike(target)) {
    return getTransformAlias(target, name);
  }

  // Component/object direct property aliases
  if (typeof target === "object") {
    if (target.type === "sprite") {
      if (name === "url" || name === "image" || name === "asset") return target.assetUrl;
      if (name === "stretch") return !!target.stretch;
    }
    if (target.type === "rigidbody") {
      if (name === "body" || name === "body_type" || name === "bodyType") return target.bodyType;
      if (name === "sensor" || name === "sensor_type" || name === "sensorType") return target.sensorType;
    }
    if (target.type === "collision") {
      if (name === "kind" || name === "shape" || name === "collision_type" || name === "collisionType") return target.collisionType;
    }
    if (target.type === "text") {
      if (name === "value" || name === "content") return target.text;
      if (name === "size") return target.fontSize;
      if (name === "font") return target.fontFamily;
    }
  }

  return target[name];
}

/** Canonical dynamic property setter paired with runtimeGetAttr(). */
export function runtimeSetAttr(target: any, name: string, value: any, ctx?: Ctx): boolean {
  if (target == null) return false;

  if (isEngineProxy(target)) {
    const t = target.__target.transform || target.__target;
    if (target.__engineProxy === "position") {
      if (name === "x") { t.x = Number(value); return true; }
      if (name === "y") { t.y = Number(value); return true; }
    }
    if (target.__engineProxy === "scale" || target.__engineProxy === "size") {
      if (["x", "width", "w", "sX", "scale_x"].includes(name)) { t.sX = Number(value); return true; }
      if (["y", "height", "h", "sY", "scale_y"].includes(name)) { t.sY = Number(value); return true; }
    }
    return setTransformAlias(t, name, value);
  }

  if (isRenderObjectLike(target)) {
    // SCROLL container — write content offset (clamped).
    if (name === "scroll_x" || name === "scroll_y") {
      const sc = (target as any).scroll || ((target as any).scroll = { x: 0, y: 0 });
      const axis = name === "scroll_x" ? "x" : "y";
      sc[axis] = clampScroll(target, axis, Number(value) || 0, ctx);
      return true;
    }
    if (setTransformAlias(target.transform, name, value)) return true;
    if (name === "name") { target.name = String(value); return true; }
    if (name === "color") { target.color = String(value); return true; }
    if (name === "layer") { target.layer = String(value || "default"); return true; }
    if (name === "tag") { target.tags = [String(value)]; return true; }
    if (name === "tags") { target.tags = Array.isArray(value) ? value.map(String) : [String(value)]; return true; }
    if (name === "group" || name === "groups") { target.groups = Array.isArray(value) ? value.map(String) : [String(value)]; return true; }
    if (name === "props" || name === "data") { target.props = value && typeof value === "object" ? value : {}; return true; }
    target[name] = value;
    return true;
  }

  if (isTransformLike(target) && setTransformAlias(target, name, value)) return true;

  if (typeof target === "object") {
    if (target.type === "sprite") {
      if (name === "url" || name === "image" || name === "asset") { target.assetUrl = String(value); return true; }
    }
    if (target.type === "rigidbody") {
      if (name === "body" || name === "body_type" || name === "bodyType") { target.bodyType = String(value); return true; }
      if (name === "sensor" || name === "sensor_type" || name === "sensorType") { target.sensorType = String(value); return true; }
    }
    if (target.type === "collision") {
      if (name === "kind" || name === "shape" || name === "collision_type" || name === "collisionType") { target.collisionType = String(value); return true; }
    }
    if (target.type === "text") {
      if (name === "value" || name === "content") { target.text = String(value); return true; }
      if (name === "size") { target.fontSize = Math.max(1, Number(value)); return true; }
      if (name === "font") { target.fontFamily = String(value); return true; }
    }
    target[name] = value;
    return true;
  }
  return false;
}

export function runtimeResolveAuto(ctx: Ctx, name: string): any {
  // Auto-scope (bare `NAME` read) — legacy lookup order:
  // 1. locals (per-object state)
  // 2. globals (shared state)
  // 3. magic names (delta, current_time, etc.)
  // 4. object-by-name lookup
  if (name in ctx.locals) return ctx.locals[name];
  if (name in ctx.globals) return ctx.globals[name];
  if (name === "delta") return ctx.globals.delta ?? 1 / 60;
  if (name === "current_time" || name === "current_time_ms") return performance.now();
  if (name === "current_time_sec") return performance.now() / 1000;
  if (name === "last_touch_x") return ctx.globals._lastTouchX ?? ctx.globals.last_touch_x ?? 0;
  if (name === "last_touch_y") return ctx.globals._lastTouchY ?? ctx.globals.last_touch_y ?? 0;
  if (name === "last_touch_screen_x") return ctx.globals._lastTouchScreenX ?? ctx.globals.last_touch_screen_x ?? 0;
  if (name === "last_touch_screen_y") return ctx.globals._lastTouchScreenY ?? ctx.globals.last_touch_screen_y ?? 0;
  if (name === "touchdown_x") return ctx.globals._touchdownX ?? ctx.globals.touchdown_x ?? 0;
  if (name === "touchdown_y") return ctx.globals._touchdownY ?? ctx.globals.touchdown_y ?? 0;
  // MULTI-TOUCH: per-finger tracking. The engine maintains a dict
  // g._touches keyed by pointerId, where each entry is { x, y, screen_x,
  // screen_y }. Scripts can read the position of a SPECIFIC finger even
  // while another finger is touching elsewhere on the screen.
  //   t = g._touches[g.joy_tid]
  //   if t: tx = t.x
  // touch_id = the pointerId of the CURRENT screen_touch event (down/move/up).
  // touch_count = how many fingers are currently down.
  if (name === "touch_id") return ctx.globals._currentTouchId ?? ctx.globals.touch_id ?? 0;
  if (name === "touch_count") {
    const touches = ctx.globals._touches;
    if (touches && typeof touches === "object") return Object.keys(touches).length;
    return ctx.globals.touch_count ?? 0;
  }
  if (name === "touchdown_screen_x") return ctx.globals._touchdownScreenX ?? ctx.globals.touchdown_screen_x ?? 0;
  if (name === "touchdown_screen_y") return ctx.globals._touchdownScreenY ?? ctx.globals.touchdown_screen_y ?? 0;
  if (name === "touchdelta_x") return ctx.globals._touchDeltaX ?? ctx.globals.touchdelta_x ?? 0;
  if (name === "touchdelta_y") return ctx.globals._touchDeltaY ?? ctx.globals.touchdelta_y ?? 0;
  if (name === "touchdelta_screen_x") return ctx.globals._touchDeltaScreenX ?? ctx.globals.touchdelta_screen_x ?? 0;
  if (name === "touchdelta_screen_y") return ctx.globals._touchDeltaScreenY ?? ctx.globals.touchdelta_screen_y ?? 0;
  if (name === "event_target_name") return ctx.globals._eventTargetName ?? "";
  if (name === "event_target_id") return ctx.globals._eventTargetId ?? "";
  if (name === "key_name") return ctx.globals._lastKeyName ?? "";
  if (name === "key_raw") return ctx.globals._lastKeyRaw ?? "";
  if (name === "key_type") return ctx.globals._lastKeyType ?? "";
  if (name.startsWith("key_")) return !!(ctx.globals._keysDown && ctx.globals._keysDown[name.slice(4)]);
  if (name === "collision_name") return ctx.globals._collisionName ?? "";
  if (name === "collision_id") return ctx.globals._collisionId ?? "";
  if (name === "collision_self_name") return ctx.globals._collisionSelfName ?? "";
  if (name === "collision_self_id") return ctx.globals._collisionSelfId ?? "";
  if (name === "collision_normal_x") return ctx.globals._collisionNormalX ?? 0;
  if (name === "collision_normal_y") return ctx.globals._collisionNormalY ?? 0;
  if (name === "collision_overlap_x") return ctx.globals._collisionOverlapX ?? 0;
  if (name === "collision_overlap_y") return ctx.globals._collisionOverlapY ?? 0;
  if (name === "animation_name" || name === "anim_name") return ctx.globals._animationName ?? "";
  if (name === "animation_id" || name === "anim_id") return ctx.globals._animationId ?? "";

  // Ads API magic names — allow bare usage without parentheses:
  //   if has_ads: → checks an optional native ads bridge; false when absent
  //   play_ad     → requests a default interstitial through the bridge
  if (name === "has_ads") return checkAdsAvailableSync();
  if (name === "play_ad") return triggerPlayAd("interstitial");

  return findObjectByName(ctx, name);
}

export function runtimeFindObjectById(ctx: Ctx, id: string): any {
  return findObjectById(ctx, id);
}

export function evalAst(expr: Expr, ctx: Ctx): any {
  switch (expr.kind) {
    case "num": return expr.value;
    case "str": return expr.value;
    case "bool": return expr.value;
    case "none": return null;
    case "self": {
      // FIX (SELF BUG): `self` returned only the object's NAME (a string), so
      // `self.world_x` / `self.Knob` / `self.name` were all unusable. Return
      // the full object — it powers widget scripts (joystick) and matches how
      // every other object reference behaves.
      //
      // NOTE: `self` returns the SCRIPT-ONLY CHILD itself (NOT redirected to
      // parent). This keeps widget scripts (joystick, bar, HP bar) working —
      // they use `self.parent.X` patterns to access the parent's transform
      // and children. If we redirected `self` to the parent, all those
      // widget scripts would break (they'd access the parent's parent
      // instead of the parent).
      //
      // For `self.props.NAME` to modify the PARENT's props (the user's
      // expectation when writing `self.props.hp -= 1` on a script-only
      // child), see runtimeGetAttr — it has a targeted redirect for `props`
      // access on script-only children.
      return findObjectById(ctx, ctx.objId || "");
    }
    case "var": {
      if (expr.scope === "l") return ctx.locals[expr.name];
      if (expr.scope === "auto") {
        return runtimeResolveAuto(ctx, expr.name);
      }
      return ctx.globals[expr.name];
    }
    case "list": return expr.items.map(it => evalAst(it, ctx));
    case "dict": {
      const d: Record<string, any> = {};
      for (const p of expr.pairs) {
        const k = evalAst(p.key, ctx);
        d[String(k)] = evalAst(p.value, ctx);
      }
      return d;
    }
    case "index": {
      const target = evalAst(expr.target, ctx);
      const idx = evalAst(expr.index, ctx);
      if (target == null) return undefined;
      // PYTHON NEGATIVE INDEX (v1.5.9): a[-1] = item terakhir untuk list
      // dan string — sebelum ini JS semantics pulangkan undefined senyap.
      if (typeof idx === "number" && Number.isInteger(idx) && idx < 0 &&
          (Array.isArray(target) || typeof target === "string") &&
          Math.abs(idx) <= target.length) {
        return target[target.length + idx];
      }
      return target[idx];
    }
    case "attr": {
      const target = evalAst(expr.target, ctx);
      return runtimeGetAttr(target, expr.name, ctx);
    }
    case "unop": {
      const v = evalAst(expr.operand, ctx);
      if (expr.op === "-") return -v;
      if (expr.op === "!") return !v;
      if (expr.op === "~") return ~v;
      return v;
    }
    case "binop": {
      const l = evalAst(expr.left, ctx);
      const r = evalAst(expr.right, ctx);
      switch (expr.op) {
        case "+": return (typeof l === "string" || typeof r === "string") ? String(l) + String(r) : l + r;
        case "-": return l - r;
        case "*": return l * r;
        // FIX (ZERO DIVISION — Python semantics): dahulu 1/0 pulang Infinity
        // senyap (JS semantics) — try/except tidak pernah dapat memusat
        // bahagi-dengan-sifar dan game berjalan dengan nilai lapuk.
        // Python menolak dengan ZeroDivisionError; ikut Python.
        case "/":
          if (r === 0) throw new Error("ZeroDivisionError: division by zero");
          return l / r;
        case "%":
          if (r === 0) throw new Error("ZeroDivisionError: modulo by zero");
          return l % r;
        case "//":
          if (r === 0) throw new Error("ZeroDivisionError: integer division or modulo by zero");
          return Math.floor(l / r);
        case "**": return Math.pow(l, r);
        case "==":
          // Python semantic: 1 == True → True (bool is subclass of int).
          // In JS strict ===, 1 === true → false. We bridge the gap by
          // allowing loose equality ONLY when one side is a boolean and the
          // other is a number (Python int/bool coercion). All other types
          // stay strict (so "1" == 1 stays false — strings aren't coerced).
          if (typeof l === "boolean" && typeof r === "number") return Number(l) === r;
          if (typeof r === "boolean" && typeof l === "number") return l === Number(r);
          return l === r;
        case "!=":
          if (typeof l === "boolean" && typeof r === "number") return Number(l) !== r;
          if (typeof r === "boolean" && typeof l === "number") return l !== Number(r);
          return l !== r;
        case ">":
        case "<":
        case ">=":
        case "<=": {
          // ANALYSIS FIX (l.left sentiasa false): perbandingan objek/diksi
          // dengan nombor dalam JS menghasilkan NaN → sentiasa false TANPA
          // sebarang amaran. Pemula tersalah guna get_velocity() (pulangkan
          // {vx, vy, vrot}) dan berfikir enjin rosak. Beri amaran runtime
          // (dedup oleh errorReporter) supaya punca nampak jelas.
          const lObj = l !== null && typeof l === "object";
          const rObj = r !== null && typeof r === "object";
          if (lObj || rObj) {
            reportWarning(
              ctx,
              `Comparison "${lObj ? "table" : typeof l} ${expr.op} ${rObj ? "table" : typeof r}" is always false — get_velocity() returns {vx, vy, vrot}; use get_velocity_x() or get_velocity_y() for a numeric value.`,
            );
            return false;
          }
          return expr.op === ">" ? l > r : expr.op === "<" ? l < r : expr.op === ">=" ? l >= r : l <= r;
        }
        case "&&": return l && r;
        case "||": return l || r;
        case "&": return l & r;
        case "|": return l | r;
        case "^": return l ^ r;
        case "<<": return l << r;
        case ">>": return l >> r;
        case "is": return l === r;
        case "in": {
          // Python 'in' operator — supports arrays, strings, and dict/object.
          if (Array.isArray(r)) return r.includes(l);
          if (typeof r === "string") return r.includes(String(l));
          if (r && typeof r === "object") return String(l) in r;
          return false;
        }
      }
      return undefined;
    }
    case "ternary": {
      return evalAst(expr.cond, ctx) ? evalAst(expr.ifTrue, ctx) : evalAst(expr.ifFalse, ctx);
    }
    case "listcomp": {
      // [expr for var in iter] or [expr for var in iter if cond]
      // Supports tuple destructuring: [v for k, v in dict.items()]
      const iterable = evalAst(expr.iterable, ctx);
      const result: any[] = [];
      const savedLocals = ctx.locals;
      ctx.locals = { ...savedLocals };
      try {
        if (Array.isArray(iterable)) {
          for (const item of iterable) {
            if (expr.secondaryVar && Array.isArray(item) && item.length >= 2) {
              ctx.locals[expr.varName] = item[0];
              ctx.locals[expr.secondaryVar] = item[1];
            } else {
              ctx.locals[expr.varName] = item;
            }
            if (expr.filter && !evalAst(expr.filter, ctx)) continue;
            result.push(evalAst(expr.expr, ctx));
          }
        } else if (iterable && typeof iterable === "object") {
          // Iterable is a dict-like — iterate entries
          for (const [k, v] of Object.entries(iterable)) {
            if (expr.secondaryVar) {
              ctx.locals[expr.varName] = k;
              ctx.locals[expr.secondaryVar] = v;
            } else {
              ctx.locals[expr.varName] = v;
            }
            if (expr.filter && !evalAst(expr.filter, ctx)) continue;
            result.push(evalAst(expr.expr, ctx));
          }
        } else if (typeof iterable === "number") {
          for (let i = 0; i < iterable; i++) {
            ctx.locals[expr.varName] = i;
            if (expr.filter && !evalAst(expr.filter, ctx)) continue;
            result.push(evalAst(expr.expr, ctx));
          }
        }
      } finally {
        ctx.locals = savedLocals;
      }
      return result;
    }
    case "dictcomp": {
      // {k: v for var in iter} or {k: v for k, v in iter}
      const iterable = evalAst(expr.iterable, ctx);
      const result: Record<string, any> = {};
      const savedLocals = ctx.locals;
      ctx.locals = { ...savedLocals };
      try {
        if (Array.isArray(iterable)) {
          for (const item of iterable) {
            if (expr.secondaryVar && Array.isArray(item) && item.length >= 2) {
              ctx.locals[expr.varName] = item[0];
              ctx.locals[expr.secondaryVar] = item[1];
            } else {
              ctx.locals[expr.varName] = item;
            }
            if (expr.filter && !evalAst(expr.filter, ctx)) continue;
            const k = String(evalAst(expr.keyExpr, ctx));
            result[k] = evalAst(expr.valueExpr, ctx);
          }
        } else if (iterable && typeof iterable === "object") {
          for (const [k, v] of Object.entries(iterable)) {
            if (expr.secondaryVar) {
              ctx.locals[expr.varName] = k;
              ctx.locals[expr.secondaryVar] = v;
            } else {
              ctx.locals[expr.varName] = v;
            }
            if (expr.filter && !evalAst(expr.filter, ctx)) continue;
            const kk = String(evalAst(expr.keyExpr, ctx));
            result[kk] = evalAst(expr.valueExpr, ctx);
          }
        }
      } finally {
        ctx.locals = savedLocals;
      }
      return result;
    }
    case "fstring": {
      let s = "";
      for (const part of expr.parts) {
        if ("literal" in part) s += part.literal;
        else {
          const v = evalAst(part.expr, ctx);
          if (part.formatSpec) {
            s += applyFormatSpec(v, part.formatSpec);
          } else {
            s += String(v);
          }
        }
      }
      return s;
    }
    case "call": {
      // Expression-level function calls (math + user-defined functions)
      const fn = expr.name;
      const args = expr.args.map((arg, index) => evalCallArgument(fn, index, arg, ctx));
      const kwargs: Record<string, any> = {};
      for (const k in expr.kwargs || {}) kwargs[k] = evalAst(expr.kwargs[k], ctx);

      // === POSTFIX PSEUDO-CALLS (set by parsePostfix) ===
      // __slice__ / __method__ / __call__ — syntax sugar for slices and
      // method calls. Shared handler (also used by execCall) keeps the
      // tree-walker and the bytecode VM in parity.
      const pseudo = execPostfixPseudoCall(fn, args, kwargs, ctx);
      if (pseudo.handled) return pseudo.value;

      // User-defined function?
      if (ctx.functions[fn]) {
        const fnDef = ctx.functions[fn];
        const savedLocals = ctx.locals;
        const newLocals: Record<string, any> = {};
        for (let i = 0; i < fnDef.params.length; i++) {
          // FIX (DEFAULT ARGS SEBENAR): hujah hilang → nilaikan nilai default
          // pada masa call (konteks pemanggil — globals tetap kelihatan).
          if (args[i] !== undefined) {
            newLocals[fnDef.params[i]] = args[i];
          } else if ((fnDef as any).defaults?.[i]) {
            newLocals[fnDef.params[i]] = evalAst((fnDef as any).defaults[i], ctx);
          } else {
            newLocals[fnDef.params[i]] = undefined;
          }
        }
        const savedInFunction = ctx.inFunction;
        ctx.locals = newLocals;
        ctx.inFunction = true;
        let retVal: any = null;
        try {
          execStmts(fnDef.body, ctx);
        } catch (sig) {
          if (sig instanceof ReturnSignal) retVal = sig.value;
          else throw sig;
        }
        ctx.locals = savedLocals;
        ctx.inFunction = savedInFunction;
        return retVal;
      }

      // Built-in math functions
      if (fn === "abs") return Math.abs(args[0]);
      if (fn === "min") return Math.min(...args);
      if (fn === "max") return Math.max(...args);
      if (fn === "get_var") {
        // get_var("nyawa") → read a global by NAME (string). Lets widgets
        // bind to a variable the developer chooses at runtime.
        const name = String(args[0] || "");
        return name ? ctx.globals[name] : undefined;
      }
      if (fn === "int") return Math.floor(args[0]);
      if (fn === "float") return parseFloat(args[0]) || 0;
      if (fn === "str") return String(args[0]);
      if (fn === "len") return args[0]?.length ?? 0;
      if (fn === "random") return Math.random() * (args[1] - args[0]) + (args[0] || 0);
      if (fn === "random_int") return Math.floor(Math.random() * (args[1] - args[0] + 1)) + args[0];
      if (fn === "random_choice") {
        const arr = args[0];
        if (Array.isArray(arr) && arr.length > 0) return arr[Math.floor(Math.random() * arr.length)];
        return undefined;
      }
      if (fn === "sin") return Math.sin(args[0]);
      if (fn === "cos") return Math.cos(args[0]);
      if (fn === "tan") return Math.tan(args[0]);
      if (fn === "asin") return Math.asin(args[0]);
      if (fn === "acos") return Math.acos(args[0]);
      if (fn === "atan") return Math.atan(args[0]);
      if (fn === "atan2") return Math.atan2(args[0], args[1]);
      if (fn === "sqrt") return Math.sqrt(args[0]);
      if (fn === "pow") return Math.pow(args[0], args[1]);
      if (fn === "floor") return Math.floor(args[0]);
      if (fn === "ceil") return Math.ceil(args[0]);
      if (fn === "round") return Math.round(args[0]);
      if (fn === "log") return Math.log(args[0]);
      if (fn === "log10") return Math.log10(args[0]);
      if (fn === "exp") return Math.exp(args[0]);
      if (fn === "sign") return Math.sign(args[0]);
      if (fn === "clamp") return Math.max(args[1], Math.min(args[2], args[0]));
      if (fn === "lerp") return args[0] + (args[1] - args[0]) * args[2];
      if (fn === "dist") return Math.sqrt((args[0]-args[2])**2 + (args[1]-args[3])**2);
      if (fn === "range") {
        // range(stop) → [0,1,...,stop-1]
        // range(start, stop) → [start,...,stop-1]
        // range(start, stop, step)
        // FIX (H3): Clamp range length to prevent memory exhaustion.
        // `range(1e9)` previously allocated a 1-billion-element array.
        const MAX_RANGE_LEN = 100000;
        if (args.length === 1) {
          const len = Math.min(MAX_RANGE_LEN, Math.max(0, Math.floor(args[0])));
          return Array.from({length: len}, (_, i) => i);
        }
        if (args.length === 2) {
          const len = Math.min(MAX_RANGE_LEN, Math.max(0, Math.floor(args[1] - args[0])));
          return Array.from({length: len}, (_, i) => args[0] + i);
        }
        const [start, stop, step] = args;
        const result: number[] = [];
        if (step > 0) for (let v = start; v < stop && result.length < MAX_RANGE_LEN; v += step) result.push(v);
        else if (step < 0) for (let v = start; v > stop && result.length < MAX_RANGE_LEN; v += step) result.push(v);
        return result;
      }
      if (fn === "sum") return Array.isArray(args[0]) ? args[0].reduce((a: number, b: number) => a + b, 0) : 0;
      if (fn === "avg") return Array.isArray(args[0]) && args[0].length ? args[0].reduce((a: number, b: number) => a + b, 0) / args[0].length : 0;
      if (fn === "sorted") return Array.isArray(args[0]) ? [...args[0]].sort((a: any, b: any) => (a > b ? 1 : a < b ? -1 : 0)) : [];
      if (fn === "reversed") return Array.isArray(args[0]) ? [...args[0]].reverse() : [];
      if (fn === "list") return Array.isArray(args[0]) ? [...args[0]] : [args[0]];
      if (fn === "keys") return args[0] && typeof args[0] === "object" ? Object.keys(args[0]) : [];
      if (fn === "values") return args[0] && typeof args[0] === "object" ? Object.values(args[0]) : [];
      if (fn === "type") {
        const v = args[0];
        if (v === null) return "NoneType";
        if (Array.isArray(v)) return "list";
        return typeof v;
      }
      // ====== STRING PRIMITIVES ======
      // Building blocks untuk custom text effects (typewriter with pauses, scramble, etc).
      // Beginner: guna typewriter() built-in. Advanced: guna primitives untuk full control.
      if (fn === "string_char") {
        // string_char("Hello", 0) → "H". Negative index: dari belakang (-1 = last).
        const s = String(args[0] || "");
        let idx = Math.floor(Number(args[1] || 0));
        if (idx < 0) idx = s.length + idx;
        return idx >= 0 && idx < s.length ? s[idx] : "";
      }
      if (fn === "string_length") {
        return String(args[0] ?? "").length;
      }

      // === GETTER FUNCTIONS for _obj API ===
      // These functions support both GET and SET modes. When called as
      // expression (RHS of assignment), they should return the value.
      // We re-route to execCall which handles both modes.
      // Note: execCall handles set_var, set_local, velocity_obj, etc.
      // For getters, execCall returns the value via its switch cases.
      const GETTER_FNS = new Set([
        "velocity_obj", "velocity_obj_by_id", "velocity",
        "position_obj", "position_obj_by_id", "position",
        "color_obj", "color_obj_by_id", "color",
        "text_obj", "text_obj_by_id", "text",
        "scale_obj", "scale_obj_by_id", "scale",
        "rotation_obj", "rotation_obj_by_id", "rotation",
        "opacity_obj", "opacity_obj_by_id", "opacity",
        "world_obj", "world_obj_by_id",
        "create_obj", "create",
        "get_velocity", "get_position", "get_color", "get_text",
        "get_scale", "get_rotation", "get_opacity", "get_sprite_url",
        "get_position_x", "get_position_y", "get_velocity_x", "get_velocity_y",
        "obj_exists", "obj_count", "find_obj", "find_obj_by_id",
        "has_tag", "has_storage", "load_storage", "load_ram",
        "is_grounded", "collide_with", "is_anim_playing",
        "is_scene_loaded", "get_loading_progress", "get_active_scene",
        "camera_get", "get_locale", "available_locales", "has_translation",
        "get", "get_property", "has_ads", "play_ad",
        // Component & UI Control families (v2.0.14) — supaya boleh dipanggil
        // dalam kedudukan expression (g.v = ui_value(...), dsb.)
        "sprite", "sprite_obj", "rigidbody", "rigidbody_obj",
        "collision", "collision_obj", "animation", "animation_obj",
        "ui_control", "ui_control_obj", "ui_control_by_id",
        "ui_value", "set_ui_value", "close_keyboard",
        "add_component", "remove_component", "has_component",
        "component_obj", "component_count",
      ]);
      if (GETTER_FNS.has(fn)) {
        // Use execCall to handle this — execCall returns the value via its
        // switch cases. We pass the already-evaluated args/kwargs.
        return execCall(expr as any, ctx, args, kwargs);
      }
      if (fn === "string_slice") {
        // string_slice("Hello", 0, 3) → "Hel". Negative end: dari belakang.
        const s = String(args[0] || "");
        let start = Math.floor(Number(args[1] || 0));
        let end = args[2] !== undefined ? Math.floor(Number(args[2])) : s.length;
        if (start < 0) start = s.length + start;
        if (end < 0) end = s.length + end;
        return s.slice(start, end);
      }
      if (fn === "string_find") {
        // string_find("Hello World", "World") → 6. Returns -1 kal tak jumpa.
        const s = String(args[0] || "");
        const sub = String(args[1] || "");
        return s.indexOf(sub);
      }
      if (fn === "string_replace") {
        // string_replace("Hello", "l", "L") → "HeLLo". Replace ALL occurrences.
        const s = String(args[0] || "");
        const old_ = String(args[1] || "");
        const new_ = String(args[2] ?? "");
        return old_ ? s.split(old_).join(new_) : s;
      }
      if (fn === "string_upper") {
        return String(args[0] ?? "").toUpperCase();
      }
      if (fn === "string_lower") {
        return String(args[0] ?? "").toLowerCase();
      }
      if (fn === "string_concat") {
        // string_concat("Hello", " ", "World") → "Hello World". Multiple args.
        return args.map(a => String(a ?? "")).join("");
      }
      if (fn === "string_split") {
        // string_split("a,b,c", ",") → ["a", "b", "c"]
        const s = String(args[0] || "");
        const sep = String(args[1] ?? "");
        return sep ? s.split(sep) : [s];
      }
      if (fn === "string_repeat") {
        // string_repeat("ab", 3) → "ababab"
        const s = String(args[0] || "");
        const n = Math.max(0, Math.floor(Number(args[1] || 0)));
        return s.repeat(n);
      }
      if (fn === "string_trim") {
        // string_trim("  hello  ") → "hello". Buang whitespace depan/belakang.
        return String(args[0] ?? "").trim();
      }
      if (fn === "string_starts") {
        // string_starts("Hello", "He") → true
        return String(args[0] || "").startsWith(String(args[1] || ""));
      }
      if (fn === "string_ends") {
        // string_ends("Hello", "lo") → true
        return String(args[0] || "").endsWith(String(args[1] || ""));
      }
      if (fn === "string_contains") {
        // string_contains("Hello World", "World") → true
        return String(args[0] || "").includes(String(args[1] || ""));
      }
      // ====== END STRING PRIMITIVES ======
      // ====== DYNAMIC GETTERS (expression-level) ======
      if (fn === "is_text_writing") {
        const targetName = args[0] !== undefined ? String(args[0]) : "";
        const targetIds = targetName
          ? findObjectByNameAll(ctx, targetName).map((o: any) => o.id)
          : [ctx.objId];
        if (!ctx.typewriters) return false;
        return targetIds.some((tid: string) => {
          const tw = ctx.typewriters?.[tid];
          return !!(tw && !tw.done);
        });
      }
      // Boleh digunakan dalam expression: g.x = get_position_x("player")
      // atau: print_debug(get_position_x("player"))
      if (fn === "get_position_x") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        return t ? t.transform.x : 0;
      }
      if (fn === "get_position_y") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        return t ? t.transform.y : 0;
      }
      // WORLD coordinates — get_position_x/y return LOCAL (parent-relative).
      // get_world_x/y/rotation walk the parent chain (same additive model as
      // the editor), so a child's world position is its real on-screen spot.
      if (fn === "get_world_x") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        return t ? getWorldTransform(t, ctx).x : 0;
      }
      if (fn === "get_world_y") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        return t ? getWorldTransform(t, ctx).y : 0;
      }
      if (fn === "get_world_rotation") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        return t ? getWorldTransform(t, ctx).rot : 0;
      }
      if (fn === "get_scroll_x") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        return t ? ((t as any).scroll?.x ?? 0) : 0;
      }
      if (fn === "get_scroll_y") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        return t ? ((t as any).scroll?.y ?? 0) : 0;
      }
      if (fn === "get_velocity_x") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        if (!t) return 0;
        const v = ctx.velocities.find((vv: any) => vv.id === t.id);
        return v ? v.vx : 0;
      }
      // COLLISION LAYER/MASK getters (v1.5.9 — pola Godot). Layer = nombor
      // 1–32 (default 1); mask = bitmask (default 65535 = semua lapisan).
      if (fn === "get_collision_layer") {
        const t = findObjectByName(ctx, String(args[0] || "")) || obj;
        const c = t?.components?.find((cc: any) => cc.type === "collision");
        return c ? (c.layer ?? 1) : 1;
      }
      if (fn === "get_collision_mask") {
        const t = findObjectByName(ctx, String(args[0] || "")) || obj;
        const c = t?.components?.find((cc: any) => cc.type === "collision");
        return c ? (c.mask ?? 65535) : 65535;
      }
      if (fn === "get_velocity_y") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        if (!t) return 0;
        const v = ctx.velocities.find((vv: any) => vv.id === t.id);
        return v ? v.vy : 0;
      }
      if (fn === "get_text") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        if (!t) return "";
        const tc = t.components?.find((c: any) => c.type === "text");
        return tc?.text ?? "";
      }
      if (fn === "get_sprite_url") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        if (!t) return "";
        const sc = t.components?.find((c: any) => c.type === "sprite");
        return sc?.assetUrl ?? "";
      }
      if (fn === "get_color") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        if (!t) return "";
        const sc = t.components?.find((c: any) => c.type === "sprite");
        return sc?.color ?? "";
      }
      if (fn === "get_opacity") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        return t ? (t.transform.opacity ?? 1) : 1;
      }
      if (fn === "get_rotation") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        return t ? t.transform.rot : 0;
      }
      if (fn === "get_scale_x") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        return t ? t.transform.sX : 0;
      }
      if (fn === "get_scale_y") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        return t ? t.transform.sY : 0;
      }
      if (fn === "get_z") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        return t ? (t.transform.z ?? 0) : 0;
      }
      if (fn === "get_name") {
        const tid = String(args[0] || "");
        const t = findObjectById(ctx, tid) || findObjectByName(ctx, tid);
        return t ? t.name : "";
      }
      if (fn === "get_id") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        return t ? t.id : "";
      }
      if (fn === "get_text_color") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        if (!t) return "";
        const tc = t.components?.find((c: any) => c.type === "text");
        return tc?.color ?? "";
      }
      if (fn === "get_text_size") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        if (!t) return 0;
        const tc = t.components?.find((c: any) => c.type === "text");
        return tc?.fontSize ?? 0;
      }
      if (fn === "get_text_font") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        if (!t) return "";
        const tc = t.components?.find((c: any) => c.type === "text");
        return tc?.fontFamily ?? "";
      }
      if (fn === "get_text_align") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        if (!t) return "";
        const tc = t.components?.find((c: any) => c.type === "text");
        return tc?.align ?? "center";
      }
      if (fn === "has_component") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        if (!t) return false;
        const compType = String(args[1] || "");
        return (t.components || []).some((c: any) => c.type === compType);
      }
      // Generic path getter (same as the statement-level get_property) — lets
      // scripts write `g.fx = get_property("Parallax", "parallax.factorX")`.
      // Dot-notation (Parallax.parallax.factorX) is the preferred shorthand.
      if (fn === "get_property") {
        const nameOrPath = String(args[0] || "");
        const propPath = String(args[1] || "");
        const target = findObjectByName(ctx, nameOrPath);
        if (!target) return null;
        const parts = propPath.split(".");
        let current: any = target;
        for (const p of parts) {
          if (current === null || current === undefined) return null;
          current = current[p];
        }
        return current;
      }
      // ====== END DYNAMIC GETTERS ======
      if (fn === "get_prop") {
        const propName = String(args[0] || "");
        const targetName = String(args[1] || "");
        const target = targetName
          ? findObjectByName(ctx, targetName)
          : findObjectById(ctx, ctx.objId || "");
        if (!target) return undefined;
        if (propName === "x") return target.transform.x;
        if (propName === "y") return target.transform.y;
        if (propName === "sX" || propName === "width") return target.transform.sX;
        if (propName === "sY" || propName === "height") return target.transform.sY;
        if (propName === "rot") return target.transform.rot;
        if (propName === "z") return target.transform.z || 0;
        if (propName === "opacity") return target.transform.opacity ?? 1;
        if (propName === "name") return target.name;
        if (propName === "id") return target.id;
        return undefined;
      }
      if (fn === "find_obj") {
        const targetName = String(args[0] || "");
        return findObjectByName(ctx, targetName)?.id || null;
      }
      if (fn === "find_obj_by_id") {
        // Return object name by ID (or null if not found).
        // Useful for verifying an object exists: if find_obj_by_id("o3"): ...
        const target = findObjectById(ctx, String(args[0] || ""));
        return target ? target.name : null;
      }
      if (fn === "obj_exists") {
        const key = String(args[0] || "");
        const byId = findObjectById(ctx, key);
        const byName = findObjectByName(ctx, key);
        return !!(byId || byName);
      }
      if (fn === "obj_count") {
        const targetName = String(args[0] || "");
        if (!targetName) return ctx.objects.length;
        return findObjectByNameAll(ctx, targetName).length;
      }
      if (fn === "collide_with") {
        const targetName = String(args[0] || "");
        const self = findObjectById(ctx, ctx.objId || "");
        if (!self) return false;
        const collA = self.components?.find((c: any) => c.type === "collision");
        if (!collA) return false;
        for (const other of ctx.objects) {
          if (other.id === self.id) continue;
          if (targetName && other.name !== targetName) continue;
          const collB = other.components?.find((c: any) => c.type === "collision");
          if (!collB) continue;
          // AABB broad-phase first (cheap) — only run precise shape test if
          // AABBs overlap. This is consistent with physicsTick.ts.
          const bA = scriptCollisionBounds(self, collA);
          const bB = scriptCollisionBounds(other, collB);
          if (!scriptBoundsOverlap(bA, bB)) continue;
          // Precise shape-vs-shape test (SAT for polygon, distance for circle,
          // closest-point for circle/polygon).
          if (testCollision(self, collA, other, collB)) return true;
        }
        return false;
      }
      if (fn === "is_anim_playing") {
        const targetName = args.length >= 2 ? String(args[0] || "") : "";
        const clipName = args.length >= 2 ? String(args[1] || "") : (args[0] !== undefined ? String(args[0]) : "");
        // Redirect yang sama macam play_anim — lihat resolveAnimSelfTarget.
        const target = targetName ? findObjectByName(ctx, targetName) : resolveAnimSelfTarget(ctx);
        return isAnimationPlayingOn(target, clipName, ctx);
      }
      if (fn === "key_down") return keyState(ctx, String(args[0] || ""), "down");
      if (fn === "key_pressed") return keyState(ctx, String(args[0] || ""), "pressed");
      if (fn === "key_released") return keyState(ctx, String(args[0] || ""), "released");
      if (fn === "create") return runtimeCreateObject(ctx, args, kwargs);
      if (fn === "has_tag") {
        const target = findObjectByName(ctx, String(args[0] || ""));
        return !!target && (target.tags || []).includes(String(args[1] || ""));
      }
      if (fn === "is_grounded") {
        return isGroundedByName(ctx, args[0] !== undefined ? String(args[0]) : undefined);
      }
      if (fn === "touch_joystick") {
        return joystickStateFromTouch(
          ctx,
          String(args[0] || ""),
          String(args[1] || ""),
          Number(args[2] ?? kwargs.radius ?? 50),
          Number(kwargs.deadzone ?? 0.1),
          Number(kwargs.outer_radius ?? 0),
          String(kwargs.var ?? args[3] ?? "joy"),
          false,
        );
      }
      // g.xxx / l.xxx variable lookup (in case it slips through as call)
      if (fn.startsWith("g.") || fn.startsWith("l.")) {
        return fn.startsWith("g.") ? ctx.globals[fn.slice(2)] : ctx.locals[fn.slice(2)];
      }
      return undefined;
    }
  }
}

export function execStmts(stmts: Stmt[], ctx: Ctx) {
  for (const s of stmts) {
    execStmt(s, ctx);
  }
}

export function execStmt(stmt: Stmt, ctx: Ctx) {
  switch (stmt.kind) {
    case "expr": {
      const e = stmt.expr;
      if (e.kind === "call") {
        execCall(e, ctx);
      } else {
        evalAst(e, ctx);
      }
      return;
    }
    case "pass": return;
    case "break": throw new BreakSignal();
    case "continue": throw new ContinueSignal();
    case "return": throw new ReturnSignal(stmt.value ? evalAst(stmt.value, ctx) : null);
    case "assign": {
      const newValue = evalAst(stmt.value, ctx);
      assignTo(stmt.target, stmt.op, newValue, ctx);
      return;
    }
    case "if": {
      for (const branch of stmt.branches) {
        if (branch.cond === null || evalAst(branch.cond, ctx)) {
          execStmts(branch.body, ctx);
          return;
        }
      }
      return;
    }
    case "for": {
      const iterable = evalAst(stmt.iterable, ctx);
      // Build a list of items to iterate, normalising arrays, dicts, strings,
      // and numbers (Python range-like). When the iterable is a dict and
      // the loop has a secondaryVar (for k, v in dict.items()), we emit
      // [k, v] pairs.
      let items: any[] = [];
      const hasSecondary = !!(stmt as any).secondaryVar;
      if (Array.isArray(iterable)) {
        items = iterable;
      } else if (iterable && typeof iterable === "object" && !Array.isArray(iterable)) {
        // Dict iteration — produce [key, value] pairs.
        items = Object.entries(iterable).map(([k, v]) => hasSecondary ? [k, v] : v);
      } else if (typeof iterable === "number") {
        items = Array.from({length: Math.min(Math.floor(iterable), 10000)}, (_, i) => i);
      } else if (typeof iterable === "string") {
        items = iterable.split("");
      }
      const limit = Math.min(items.length, 10000);
      for (let i = 0; i < limit; i++) {
        const item = items[i];
        if (hasSecondary && Array.isArray(item) && item.length === 2) {
          ctx.locals[stmt.varName] = item[0];
          ctx.locals[(stmt as any).secondaryVar] = item[1];
        } else {
          ctx.locals[stmt.varName] = item;
        }
        try {
          execStmts(stmt.body, ctx);
        } catch (sig) {
          if (sig instanceof BreakSignal) break;
          if (sig instanceof ContinueSignal) continue;
          throw sig;
        }
      }
      return;
    }
    case "while": {
      let iter = 0;
      while (evalAst(stmt.cond, ctx)) {
        iter++;
        if (iter > 10000) break;
        try {
          execStmts(stmt.body, ctx);
        } catch (sig) {
          if (sig instanceof BreakSignal) break;
          if (sig instanceof ContinueSignal) continue;
          throw sig;
        }
      }
      return;
    }
    case "funcdef": {
      ctx.functions[stmt.name] = { params: stmt.params, defaults: stmt.defaults, body: stmt.body };
      return;
    }
    case "try": {
      // FIX (TRY/EXCEPT SEBENAR): badan try dijalankan; ralat runtime
      // (bukan signal kawalan) → badan except PERTAMA. ReturnSignal dsb.
      // mesti dibiarkan naik supaya return/break/continue dalam try
      // kekal berfungsi.
      try {
        execStmts(stmt.body, ctx);
      } catch (error) {
        if (error instanceof ReturnSignal || error instanceof BreakSignal || error instanceof ContinueSignal) throw error;
        const exceptBody = stmt.exceptBodies[0];
        if (!exceptBody) throw error;
        execStmts(exceptBody, ctx);
      }
      return;
    }
  }
}

/** Apply assignment to a target expr (var, index, attr). */
export function assignTo(target: Expr, op: string, newValue: any, ctx: Ctx) {
  const applyOp = (oldVal: any, val: any) => {
    switch (op) {
      case "=": return val;
      case "+=": return (typeof oldVal === "string" || typeof val === "string") ? String(oldVal) + String(val) : oldVal + val;
      case "-=": return oldVal - val;
      case "*=": return oldVal * val;
      case "/=": return oldVal / val;
      case "%=": return oldVal % val;
      case "//=": return Math.floor(oldVal / val);
      case "**=": return Math.pow(oldVal, val);
      case "&=": return oldVal & val;
      case "|=": return oldVal | val;
      case "^=": return oldVal ^ val;
      default: return val;
    }
  };

  if (target.kind === "var") {
    let container: any;
    let key = target.name;
    if (target.scope === "g") {
      // Explicit `g.NAME = ...` → always write to globals (shared).
      container = ctx.globals;
    } else if (target.scope === "l") {
      // Explicit `l.NAME = ...` → write to per-object locals.
      // (Shared by every script on the SAME object — matches the bytecode
      // VM's STORE_L, which also writes ctx.locals. Parity fixed.)
      container = ctx.locals;
    } else {
      // Auto-scope (bare `NAME = ...`):
      // - inside a def/function: locals
      // - outside: write to whichever container already has it (defaults to globals if new)
      container = ctx.inFunction ? ctx.locals : (key in ctx.locals ? ctx.locals : ctx.globals);
    }
    container[key] = applyOp(container[key], newValue);
    return;
  }

  // TUPLE/LIST UNPACKING: a, b = 1, 2  OR  a, b, c = some_list
  // The target is a `list` AST node (kind:"list") with N items, and we
  // distribute the values from `newValue` (which may be an array or any
  // iterable) across the targets.
  if (target.kind === "list") {
    let values: any[];
    if (Array.isArray(newValue)) {
      values = newValue;
    } else if (newValue && typeof newValue === "object" && typeof newValue[Symbol.iterator] === "function") {
      values = Array.from(newValue as Iterable<any>);
    } else {
      // Can't unpack a non-iterable — assign the whole value to the first
      // target only (lenient fallback).
      values = [newValue];
    }
    for (let i = 0; i < target.items.length; i++) {
      const subTarget = target.items[i];
      const v = values[i];
      assignTo(subTarget, "=", v, ctx);
    }
    return;
  }

  if (target.kind === "index") {
    const container = evalAst(target.target, ctx);
    const key = evalAst(target.index, ctx);
    if (container == null) return;
    // PYTHON NEGATIVE INDEX (v1.5.9): a[-1] = 99 — tulis item terakhir.
    let effKey = key;
    if (typeof key === "number" && key < 0 &&
        (Array.isArray(container) || typeof container === "string") &&
        Math.abs(key) <= container.length) {
      effKey = container.length + key;
    }
    container[effKey] = applyOp(container[effKey], newValue);
    return;
  }

  if (target.kind === "attr") {
    const obj = evalAst(target.target, ctx);
    if (obj == null) return;
    const oldVal = runtimeGetAttr(obj, target.name, ctx);
    runtimeSetAttr(obj, target.name, applyOp(oldVal, newValue), ctx);
    return;
  }
}

/**
 * Helper: find object by name ATAU dot notation path (parent.child.grandchild).
 * Case-insensitive. Returns null kalau tak jumpa.
 *
 * Contoh:
 *   findObjectByName(ctx, "player")           → root object "player"
 *   findObjectByName(ctx, "player.arm")       → child "arm" dalam "player"
 *   findObjectByName(ctx, "player.arm.hand")  → grandchild "hand" dalam "arm" dalam "player"
 */

/**
 * Helper: find ALL objects by name (including children).
 * Returns array. For dot notation "parent.child", returns [child].
 * For plain name "player", returns all root objects with that name.
 */
// ============================================================
// Ads API — optional host/native bridge only. This source tree has no
// ads server or bundled AdMob plugin, so the API fails closed by default.
// ============================================================
export type RuntimeAdType = "banner" | "interstitial";
export type RuntimeAdsWindow = Window & {
  __sweetforgeHasAds?: () => boolean;
  __sweetforgeShowAd?: (adType: RuntimeAdType) => boolean | Promise<boolean>;
};

export function normalizeAdType(value: unknown): RuntimeAdType | null {
  const normalized = String(value ?? "").trim().toLowerCase();
  return normalized === "banner" || normalized === "interstitial" ? normalized : null;
}

export function checkAdsAvailableSync(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const hasAds = (window as RuntimeAdsWindow).__sweetforgeHasAds;
    return typeof hasAds === "function" && hasAds() === true;
  } catch {
    return false;
  }
}

export function triggerPlayAd(adType: RuntimeAdType = "interstitial"): boolean {
  if (typeof window === "undefined") return false;
  try {
    const showAd = (window as RuntimeAdsWindow).__sweetforgeShowAd;
    if (typeof showAd !== "function") return false;

    const result = showAd(adType);
    if (result && typeof (result as Promise<boolean>).then === "function") {
      // The script VM is synchronous. A Promise cannot prove an ad loaded,
      // appeared, or was watched, so fail closed rather than returning true
      // and accidentally granting a reward before completion.
      void Promise.resolve(result).catch((error) => {
        console.warn("play_ad failed:", error);
      });
      return false;
    }
    return result === true;
  } catch (error) {
    console.warn("play_ad failed:", error);
    return false;
  }
}

// ====== Public API ======
