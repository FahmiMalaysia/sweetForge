/*
 * scriptEngineCallCasesC — execCall switch cases (part 3 of 3).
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
import { findObjectByIdInTree, findObjectById, makeRuntimeId, cloneObjectTreeWithNewIds, initRuntimeForObjectTree, resolveRelativeRefs, findObjectByNameAll, findObjectByName, flattenObjects, normalizeKeyName, keyState, getWorldTransform, measureContentBounds, clampScroll, runtimeCreateObject, findAnimationClip, stopAnimationOn, isAnimationPlayingOn, scriptCollisionBounds, scriptBoundsOverlap, joystickStateFromTouch, writeJoystickGlobals, isGroundedByName, storagePrefix, readPersistentStorage, evalCallArgument, execCallAndReturn, playAnimationOn, resolveAnimSelfTarget } from "./scriptEngineHelpers";
import { execCall } from "./scriptEngineCall";

export function execCallCasesC(name: string, args: any[], kwargs: Record<string, any>, ctx: Ctx, obj: any, call: Extract<Expr, { kind: "call" }>): any {
  switch (name) {
    case "world_obj":
    case "world": {
      // Get world position of an object (recursive through parents)
      // world_obj("Player")             → {x, y, rot}
      // world_obj("Player", "wx")        → 100 (world x value)
      const targetName = String(args[0] || "");
      const arg1 = args[1];
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      if (!target) return null;
      let wx = target.transform.x;
      let wy = target.transform.y;
      let wrot = target.transform.rot;
      let current = target;
      while (current.parentId) {
        const parent = findObjectById(ctx, current.parentId);
        if (!parent) break;
        wx += parent.transform.x;
        wy += parent.transform.y;
        wrot += parent.transform.rot;
        current = parent;
      }
      if (arg1 !== undefined && typeof arg1 === "string") {
        // GET specific component
        if (arg1 === "wx" || arg1 === "x") return wx;
        if (arg1 === "wy" || arg1 === "y") return wy;
        if (arg1 === "wrot" || arg1 === "rot") return wrot;
        return 0;
      }
      return { x: wx, y: wy, rot: wrot };
    }
    case "create_obj":
    case "create": {
      // FIX (SHADOWED CASE — critical): this switch punya DUA `case "create"`
      // sebelum ni — yang LEGACY (4413, clone tanpa re-id children) berada
      // ATAS yang modern (runtimeCreateObject). JS switch guna case PERTAMA
      // yang match → `create()` selalu jalankan versi LEGACY → children clone
      // KEPT the template's ids → React key collisions + cloned scripts
      // resolve `self`/`self.parent` ke TEMPLATE punya objects (findObjectById
      // first-match). Kini kedua-dua nama redirect ke runtimeCreateObject
      // (cloneObjectTreeWithNewIds — SEMUA node dapat id baru + initRuntime
      // + relative_to/parent/vx/vy/vrot/tags/props/layer support).
      return runtimeCreateObject(ctx, args, kwargs);
    }
    case "camera_follow": {
      // Camera auto-follow sesuatu object by name.
      // SEMUA objek dengan nama sama akan di-follow — guna yang pertama.
      // Set targetId = null untuk disable follow (manual mode).
      //
      // PARAMETERS (kwargs):
      //   smooth: 0 (instant) hingga 10 (very smooth). Default 0.
      //   offset_x, offset_y: camera target = player pos + offset.
      //     Contoh: offset_y=200 → player render 200px DI BAWAH center screen.
      //     offset_x=-300 → player render 300px DI KIRI center screen.
      //     Default (0, 0) = player di center screen (lama, hardcode).
      //   deadzone: radius dalam mana player boleh gerak TANPA camera follow.
      //     Contoh: deadzone=100 → camera tak gerak selagi player dalam 100px dari
n      //     camera target. Bagus untuk platformer — camera tak jitter bila player
      //     gerak sikit. Default 0 (always follow).
      //   limit_x, limit_y: BOUNDARY clamp — camera tidak boleh melepasi nilai ini.
      //     Berguna untuk platformer dengan saiz dunia tetap (camera tak tunjuk
      //     luar level). Gunakan min/max:
      //       camera_follow("Player", limit_x_min=0, limit_x_max=2000, limit_y_min=0, limit_y_max=1000)
      //     Atau guna list format (older style):
      //       camera_follow("Player", limit_x=[0, 2000], limit_y=[0, 1000])
      //     Default: tiada limit (camera boleh pergi mana-mana).
      const targetName = String(args[0] || "");
      if (!targetName) {
        ctx.camera.targetId = null;
        return;
      }
      const target = findObjectByName(ctx, targetName);
      if (target) {
        ctx.camera.targetId = target.id;
        ctx.camera.smooth = kwargs.smooth !== undefined ? Number(kwargs.smooth) : 0;
        // Offset: camera akan center pada (player.x + offset_x, player.y + offset_y)
        ctx.camera.offsetX = kwargs.offset_x !== undefined ? Number(kwargs.offset_x) : 0;
        ctx.camera.offsetY = kwargs.offset_y !== undefined ? Number(kwargs.offset_y) : 0;
        // Deadzone: camera tak gerak selagi player dalam radius ini dari camera target
        ctx.camera.deadzone = kwargs.deadzone !== undefined ? Number(kwargs.deadzone) : 0;
        // === CAMERA LIMITS (clamping) ===
        // Support 4 formats:
        //   1. limit_x=[min, max]  / limit_y=[min, max]  (array)
        //   2. limit_x_min=0, limit_x_max=2000          (separate)
        //   3. limit_x=2000  (only max — min assumed 0)
        //   4. limit_top/bottom/left/right (alias for y_max/y_min/x_min/x_max)
        const parseLimit = (val: any, separateMin: any, separateMax: any): [number | null, number | null] => {
          if (Array.isArray(val) && val.length === 2) {
            return [Number(val[0]), Number(val[1])];
          }
          if (typeof val === "number") {
            return [0, Number(val)];
          }
          const min = separateMin !== undefined ? Number(separateMin) : null;
          const max = separateMax !== undefined ? Number(separateMax) : null;
          return [min, max];
        };
        const [xMin, xMax] = parseLimit(kwargs.limit_x, kwargs.limit_x_min, kwargs.limit_x_max);
        const [yMin, yMax] = parseLimit(kwargs.limit_y, kwargs.limit_y_min, kwargs.limit_y_max);
        // Aliases: top = y_max, bottom = y_min, left = x_min, right = x_max
        ctx.camera.limitXMin = xMin !== null ? xMin : (kwargs.left !== undefined ? Number(kwargs.left) : null);
        ctx.camera.limitXMax = xMax !== null ? xMax : (kwargs.right !== undefined ? Number(kwargs.right) : null);
        ctx.camera.limitYMin = yMin !== null ? yMin : (kwargs.bottom !== undefined ? Number(kwargs.bottom) : null);
        ctx.camera.limitYMax = yMax !== null ? yMax : (kwargs.top !== undefined ? Number(kwargs.top) : null);
        // Zoom (scale) — 1.0 = normal, 2.0 = zoom 2x in, 0.5 = zoom out 2x
        if (kwargs.zoom !== undefined) ctx.camera.zoom = Number(kwargs.zoom);
        if (kwargs.scale !== undefined) ctx.camera.zoom = Number(kwargs.scale);
      } else {
        ctx.camera.targetId = null;
      }
      return;
    }
    case "camera_set_offset": {
      // Update camera follow offset tanpa re-set target.
      // Bagus bila nak dynamically change offset (contoh: boss fight → camera zoom out).
      if (kwargs.offset_x !== undefined) ctx.camera.offsetX = Number(kwargs.offset_x);
      if (kwargs.offset_y !== undefined) ctx.camera.offsetY = Number(kwargs.offset_y);
      if (kwargs.deadzone !== undefined) ctx.camera.deadzone = Number(kwargs.deadzone);
      // Camera limits juga boleh di-update tanpa re-set target
      if (kwargs.limit_x !== undefined) {
        if (Array.isArray(kwargs.limit_x) && kwargs.limit_x.length === 2) {
          ctx.camera.limitXMin = Number(kwargs.limit_x[0]);
          ctx.camera.limitXMax = Number(kwargs.limit_x[1]);
        }
      }
      if (kwargs.limit_y !== undefined) {
        if (Array.isArray(kwargs.limit_y) && kwargs.limit_y.length === 2) {
          ctx.camera.limitYMin = Number(kwargs.limit_y[0]);
          ctx.camera.limitYMax = Number(kwargs.limit_y[1]);
        }
      }
      if (kwargs.limit_x_min !== undefined) ctx.camera.limitXMin = Number(kwargs.limit_x_min);
      if (kwargs.limit_x_max !== undefined) ctx.camera.limitXMax = Number(kwargs.limit_x_max);
      if (kwargs.limit_y_min !== undefined) ctx.camera.limitYMin = Number(kwargs.limit_y_min);
      if (kwargs.limit_y_max !== undefined) ctx.camera.limitYMax = Number(kwargs.limit_y_max);
      if (kwargs.left !== undefined) ctx.camera.limitXMin = Number(kwargs.left);
      if (kwargs.right !== undefined) ctx.camera.limitXMax = Number(kwargs.right);
      if (kwargs.top !== undefined) ctx.camera.limitYMax = Number(kwargs.top);
      if (kwargs.bottom !== undefined) ctx.camera.limitYMin = Number(kwargs.bottom);
      if (kwargs.zoom !== undefined) ctx.camera.zoom = Number(kwargs.zoom);
      if (kwargs.scale !== undefined) ctx.camera.zoom = Number(kwargs.scale);
      return;
    }
    case "camera_set": {
      // Set camera position manually (x, y). Disable auto-follow.
      // Contoh: camera_set(x=500, y=300)
      //         camera_set(x=0, y=0)  — reset ke origin
      ctx.camera.targetId = null;  // disable follow
      if (kwargs.x !== undefined) ctx.camera.x = Number(kwargs.x);
      if (kwargs.y !== undefined) ctx.camera.y = Number(kwargs.y);
      return;
    }
    case "camera_move": {
      // Move camera by delta (dx, dy). Tidak disable follow.
      // Bagus untuk camera shake atau small adjustments.
      // Contoh: camera_move(dx=10, dy=0)
      if (kwargs.dx !== undefined) ctx.camera.x += Number(kwargs.dx);
      if (kwargs.dy !== undefined) ctx.camera.y += Number(kwargs.dy);
      return;
    }
    case "camera_get": {
      // Baca camera position. Returns dict {x, y, targetId, smooth, limits...}.
      // Contoh: cam = camera_get()  → cam.x, cam.y, cam.zoom, cam.limit_x_min
      return {
        x: ctx.camera.x,
        y: ctx.camera.y,
        targetId: ctx.camera.targetId,
        smooth: ctx.camera.smooth,
        offsetX: ctx.camera.offsetX || 0,
        offsetY: ctx.camera.offsetY || 0,
        deadzone: ctx.camera.deadzone || 0,
        zoom: ctx.camera.zoom || 1,
        limit_x_min: ctx.camera.limitXMin ?? null,
        limit_x_max: ctx.camera.limitXMax ?? null,
        limit_y_min: ctx.camera.limitYMin ?? null,
        limit_y_max: ctx.camera.limitYMax ?? null,
      };
    }
    case "camera_shake": {
      // Camera shake effect — random offset selama 'duration' saat.
      // Contoh: camera_shake(20, 0.3) → shake 20px selama 0.3s
      //         camera_shake(10, 4.2) → shake 10px selama 4.2s
      // FIX: guna setCameraShake callback supaya state ditulis ke runStateRef
      // (persistent), bukan ctx.cameraShake (temporary, hilang antara calls).
      const intensity = Math.max(0, Number(args[0] ?? kwargs.intensity ?? 10));
      const duration = Math.max(0.01, Number(args[1] ?? kwargs.duration ?? 0.3));
      if (ctx.setCameraShake) {
        ctx.setCameraShake(intensity, duration * 1000);
      } else {
        // Fallback: write to ctx.cameraShake (might not persist)
        if (!ctx.cameraShake) ctx.cameraShake = { intensity: 0, until: 0 };
        ctx.cameraShake.intensity = intensity;
        ctx.cameraShake.until = performance.now() + duration * 1000;
      }
      return;
    }
    // FIX: These builtins were ONLY in runtimeGetAttr (used by AST evaluator)
    // but MISSING from execBuiltinCall (used by bytecode VM). This caused them
    // to return undefined in bytecode mode — affecting BOTH editor and standalone.
    // Adding them here ensures they work in both execution paths.
    case "find_obj": {
      // Returns the OBJECT INSTANCE (not just the ID) so callers can do
      // `target = find_obj(name); target.props.nyawa -= 1` directly.
      // Accepts either a NAME or an ID (auto-detect: try by-id first,
      // fall back to by-name).
      const arg = String(args[0] || "");
      if (!arg) return null;
      // Try as ID first (covers `find_obj(collision_id)` pattern)
      const byId = findObjectById(ctx, arg);
      if (byId) return byId;
      // Fall back to by-name (covers `find_obj("Pokok")` pattern)
      const byName = findObjectByName(ctx, arg);
      return byName || null;
    }
    case "find_obj_by_id": {
      // Returns the OBJECT INSTANCE by ID (so callers can do
      // `target.props.NAME` directly without an extra dereference).
      const target = findObjectById(ctx, String(args[0] || ""));
      return target || null;
    }
    case "obj_exists": {
      const key = String(args[0] || "");
      const byId = findObjectById(ctx, key);
      const byName = findObjectByName(ctx, key);
      return !!(byId || byName);
    }
    case "obj_count": {
      const targetName = String(args[0] || "");
      if (!targetName) return ctx.objects?.length || 0;
      return findObjectByNameAll(ctx, targetName).length;
    }
    case "find_obj_all": {
      // Returns ALL object instances with the given name (or tag/layer).
      // Used for the "central manager" pattern: ONE script manages ALL
      // instances of an object type, instead of each instance having its
      // own script. This drastically reduces per-frame script execution:
      //   - Without: 10 Pokok × 1 script = 10 tick scripts per frame
      //   - With: 1 manager script with `for p in find_obj_all("Pokok")`
      //
      // Accepts:
      //   find_obj_all("Pokok")          → all objects named "Pokok"
      //   find_obj_all("#enemy")         → all objects tagged "enemy"
      //   find_obj_all(".platform")      → all objects on layer "platform"
      const nameOrPath = String(args[0] || "");
      if (!nameOrPath) return [];
      return findObjectByNameAll(ctx, nameOrPath);
    }
    case "get_prop": {
      const targetName = String(args[0] || "");
      const propName = String(args[1] || "");
      const target = findObjectByName(ctx, targetName) || findObjectById(ctx, targetName);
      if (!target) return undefined;
      if (propName === "x") return target.transform?.x;
      if (propName === "y") return target.transform?.y;
      if (propName === "name") return target.name;
      if (propName === "id") return target.id;
      return (target as any)[propName];
    }
    case "collide_with": {
      const targetName = String(args[0] || "");
      const self = findObjectById(ctx, ctx.objId || "");
      if (!self) return false;
      const collA = self.components?.find((c: any) => c.type === "collision");
      if (!collA) return false;
      const other = findObjectByName(ctx, targetName);
      if (!other) return false;
      const collB = other.components?.find((c: any) => c.type === "collision");
      if (!collB) return false;
      const ax = Number(self.transform?.x || 0), ay = Number(self.transform?.y || 0);
      const bx = Number(other.transform?.x || 0), by = Number(other.transform?.y || 0);
      const aw = Math.abs(Number(self.transform?.sX || 50)) / 2;
      const ah = Math.abs(Number(self.transform?.sY || 50)) / 2;
      const bw = Math.abs(Number(other.transform?.sX || 50)) / 2;
      const bh = Math.abs(Number(other.transform?.sY || 50)) / 2;
      return Math.abs(ax - bx) < (aw + bw) && Math.abs(ay - by) < (ah + bh);
    }
    case "destroy": {
      if (!obj) return;
      (obj as any)._destroyed = true;
      return;
    }
    // NOTE: `create` / `create_obj` are handled EARLY in this switch (they
    // redirect to runtimeCreateObject). This second case used to be the
    // modern implementation but was SHADOWED by the legacy one above —
    // removed now that the early case delegates correctly.
    case "play_sound": {
      const id = String(args[0] || "");
      const vol = args[1] !== undefined ? Number(args[1]) : 1;
      // Pre-check: does this asset exist? Report if not (dynamic suggestion).
      const stripExt = (n: string) => (n || "").replace(/\.[^/.]+$/, "");
      const found = ctx.assets?.some(
        (a) => a.id === id || a.name === id || stripExt(a.name) === id || a.name === stripExt(id)
      ) ?? false;
      if (!found && id) {
        requireSoundFound(ctx, id, false, "play_sound");
      }
      ctx.playSound(id, vol);
      return;
    }
    case "stop_sound": {
      const id = String(args[0] || "");
      ctx.stopSound?.(id);
      return;
    }
    case "pause_sound": {
      const id = String(args[0] || "");
      ctx.pauseSound?.(id);
      return;
    }
    case "resume_sound": {
      const id = String(args[0] || "");
      ctx.resumeSound?.(id);
      return;
    }
    case "set_volume": {
      const id = String(args[0] || "");
      const vol = args[1] !== undefined ? Number(args[1]) : 1;
      if (!requireNumber(ctx, vol, "vol", "set_volume")) return;
      if (vol < 0 || vol > 1) {
        reportWarning(ctx, `set_volume("${id}", ${vol}) out of range: volume must be between 0 and 1.`);
      }
      ctx.setVolume?.(id, Math.max(0, Math.min(1, vol)));
      return;
    }
    case "loop_sound": {
      const id = String(args[0] || "");
      const loop = args[1] !== undefined ? !!args[1] : true;
      ctx.loopSound?.(id, loop);
      return;
    }
    case "save_ram": {
      // save_ram("key", value) — simpan ke in-memory RAM (volatile, hilang bila app close).
      // RAM boleh transfer data antara scene tanpa persist ke disk.
      const key = String(args[0] || "");
      if (!key) {
        reportWarning(ctx, "save_ram() failed: key cannot be empty.");
        return;
      }
      const value = args[1] === undefined ? null : args[1];
      ctx.globalRAM[key] = value;
      return;
    }
    case "load_ram": {
      // load_ram("key", "varname", default=0) — baca dari RAM ke variable global.
      // Kalau key tak wujud, guna default value (default null kalau tak specified).
      const key = String(args[0] || "");
      const targetVar = String(args[1] || "");
      if (!key || !targetVar) {
        reportWarning(ctx, `load_ram() failed: key and target variable required.`);
        return;
      }
      const defaultVal = kwargs.default !== undefined ? kwargs.default : (args[2] !== undefined ? args[2] : null);
      ctx.globals[targetVar] = (key in ctx.globalRAM) ? ctx.globalRAM[key] : defaultVal;
      return;
    }
    case "save_storage": {
      // save_storage("key", value) — persist ke localStorage (survive app restart).
      // ANDROID APK NOTE: WebView mesti enable setDomStorageEnabled(true) dalam Java,
      // kalau tak localStorage tak akan berfungsi (data hilang/tak tersimpan).
      // Quota ~5MB typically — cukup untuk game state (highscore, settings, save data).
      const key = String(args[0] || "");
      if (!key) {
        reportWarning(ctx, "save_storage() failed: key cannot be empty.");
        return;
      }
      const value = args[1] === undefined ? null : args[1];
      try {
        if (typeof localStorage === "undefined") {
          reportError(ctx, "save_storage() failed: localStorage not available. In Android APK, enable WebSettings.setDomStorageEnabled(true).");
          return;
        }
        localStorage.setItem(`${storagePrefix(ctx)}${key}`, JSON.stringify(value));
      } catch (storageErr: any) {
        // Quota exceeded, private browsing mode, atau WebView storage disabled.
        reportError(ctx, `save_storage("${key}") failed: ${storageErr?.message || "storage error"}. Check WebView DOM storage settings.`);
      }
      return;
    }
    case "load_storage": {
      // load_storage("key", "varname", default=0) — baca dari localStorage.
      // Kalau key tak wujud atau storage error, guna default value.
      const key = String(args[0] || "");
      const targetVar = String(args[1] || "");
      if (!key || !targetVar) {
        reportWarning(ctx, `load_storage() failed: key and target variable required.`);
        return;
      }
      const defaultVal = kwargs.default !== undefined ? kwargs.default : (args[2] !== undefined ? args[2] : null);
      try {
        if (typeof localStorage === "undefined") {
          reportWarning(ctx, "load_storage() failed: localStorage not available. Returning default value.");
          ctx.globals[targetVar] = defaultVal;
          return;
        }
        const raw = readPersistentStorage(ctx, key);
        if (raw === null) {
          ctx.globals[targetVar] = defaultVal;
        } else {
          ctx.globals[targetVar] = JSON.parse(raw);
        }
      } catch (loadErr: any) {
        // JSON parse error (corrupt data) atau storage disabled.
        reportWarning(ctx, `load_storage("${key}") failed: ${loadErr?.message || "parse error"}. Returning default.`);
        ctx.globals[targetVar] = defaultVal;
      }
      return;
    }
    case "has_storage": {
      // has_storage("key") → return True kalau key wujud dalam storage, False kalau takde.
      // Berguna untuk check "first run" (kalau takde save → show tutorial).
      const key = String(args[0] || "");
      if (!key) return false;
      try {
        if (typeof localStorage === "undefined") return false;
        return readPersistentStorage(ctx, key) !== null;
      } catch {
        return false;
      }
    }
    case "clear_storage": {
      // clear_storage("key") — delete satu key dari storage.
      // clear_storage() tanpa args → delete SEMUA game keys (reset save data).
      // Berguna untuk "Reset Progress" button dalam settings.
      try {
        if (typeof localStorage === "undefined") {
          reportWarning(ctx, "clear_storage() failed: localStorage not available.");
          return;
        }
        const key = args[0] !== undefined ? String(args[0]) : null;
        if (key) {
          localStorage.removeItem(`${storagePrefix(ctx)}${key}`);
        } else {
          // Only clear this game's namespaced saves — never another project.
          const prefix = storagePrefix(ctx);
          const toRemove: string[] = [];
          for (let i = 0; i < localStorage.length; i++) {
            const storedKey = localStorage.key(i);
            if (storedKey && storedKey.startsWith(prefix)) toRemove.push(storedKey);
          }
          toRemove.forEach((storedKey) => localStorage.removeItem(storedKey));
        }
      } catch (clearErr: any) {
        reportWarning(ctx, `clear_storage() failed: ${clearErr?.message || "storage error"}`);
      }
      return;
    }
    // ===== Game localization =====
    // tr("menu.play", "Play", player=g.name) → translated string with {player} substitution.
    case "tr":
    case "translate": {
      const key = String(args[0] ?? "");
      const fallback = args.length > 1 && args[1] !== undefined ? String(args[1]) : key;
      const variables: Record<string, unknown> = { ...kwargs };
      if (ctx.translate) return ctx.translate(key, fallback, variables);
      return translateGameText(ctx.localization, key, ctx.activeLocale, fallback, variables);
    }
    case "set_locale": {
      const requested = String(args[0] ?? "");
      if (!requested) return ctx.activeLocale || "";
      const resolved = ctx.setLocale
        ? ctx.setLocale(requested)
        : resolveGameLocale(ctx.localization, requested);
      ctx.activeLocale = resolved;
      return resolved;
    }
    case "get_locale":
      return ctx.activeLocale || resolveGameLocale(ctx.localization);
    case "available_locales":
      return (ctx.localization?.languages || []).map((file) => file.locale);
    case "has_translation":
      return hasGameTranslation(ctx.localization, String(args[0] ?? ""), ctx.activeLocale);

    case "load_scene": {
      const sceneName = String(args[0] || "");
      ctx.loadSceneTarget = sceneName;
      return;
    }
    case "stream_scene": {
      // stream_scene("Level2", signal="level2_loaded")
      // Mirip Godot SceneStreaming — preload scene lain tanpa unload scene semasa.
      // Berguna untuk map besar: preload chunk sebelum player sampai.
      // Scene dimuat secara async (simulasi delay), progress di-track di
n      // ctx.loadingProgress. Bila siap, signal callback di-fire via event_load_scene.
      const sceneName = String(args[0] || "");
      const signalName = String(kwargs.signal || kwargs.on_loaded || `${sceneName}_loaded`);
      if (!sceneName) return;
      if (!ctx.streamSceneQueue) ctx.streamSceneQueue = [];
      if (!ctx.loadingProgress) ctx.loadingProgress = {};
      // Skip kalau dah dalam queue atau dah loaded
      if (ctx.streamSceneQueue.some(q => q.name === sceneName)) return;
      if (ctx.loadingProgress[sceneName] >= 1) return;
      ctx.streamSceneQueue.push({ name: sceneName, signal: signalName });
      ctx.loadingProgress[sceneName] = 0;
      return;
    }
    case "merge_streamed_scene": {
      // merge_streamed_scene("Level2")                           → root, no offset
      // merge_streamed_scene("Level2", parent="Node1")           → child of Node1
      // merge_streamed_scene("Level2", x=500, y=0, rot=90)       → root + transform offset
      // merge_streamed_scene("Level2", parent="World", x=500)    → child + offset
      //
      // UPGRADE: Transform offset support. Bila x/y/rot/sX/sY specified, sebuah
      // wrapper Node auto-created dengan transform tersebut, dan streamed objects
      // attach sebagai children of wrapper. Ini penting untuk map chunking —
      // setiap chunk perlu berada di posisi dunia berbeza.
      //
      // Contoh: Chunk1 di (0,0), Chunk2 di (1000,0), Chunk3 di (2000,0)
      // Gerakkan wrapper → semua objects dalam chunk ikut.
      const sceneName = String(args[0] || "");
      if (!sceneName || !ctx.loadingProgress) return;
      const progress = ctx.loadingProgress[sceneName] ?? 0;
      if (progress < 1) {
        reportWarning(ctx, `merge_streamed_scene("${sceneName}") failed: scene not fully loaded yet (${Math.round(progress * 100)}%). Wait for signal first.`);
        return;
      }
      const parentName = kwargs.parent ? String(kwargs.parent) : (args[1] ? String(args[1]) : "");
      // Transform offset — kalau ada salah satu, auto-create wrapper node.
      const hasOffset = kwargs.x !== undefined || kwargs.y !== undefined ||
                        kwargs.rot !== undefined || kwargs.sX !== undefined || kwargs.sY !== undefined;
      // Validate parent exists (kalau specified).
      if (parentName) {
        const findNode = (objs: any[]): any => {
          for (const o of objs || []) {
            if (o.name === parentName || o.id === parentName) return o;
            if (o.children) {
              const found = findNode(o.children);
              if (found) return found;
            }
          }
          return null;
        };
        const parent = findNode(ctx.objects);
        if (!parent) {
          reportWarning(ctx, `merge_streamed_scene("${sceneName}", parent="${parentName}") failed: parent node "${parentName}" not found in current scene. Attaching to root instead.`);
        }
      }
      // Mark untuk merge — akan di-process oleh useScriptRunner tick
      if (!ctx.streamCompleted) ctx.streamCompleted = [];
      ctx.streamCompleted.push({
        name: sceneName, signal: "", parent: parentName,
        offset: hasOffset ? {
          x: kwargs.x !== undefined ? Number(kwargs.x) : 0,
          y: kwargs.y !== undefined ? Number(kwargs.y) : 0,
          rot: kwargs.rot !== undefined ? Number(kwargs.rot) : 0,
          sX: kwargs.sX !== undefined ? Number(kwargs.sX) : 1,
          sY: kwargs.sY !== undefined ? Number(kwargs.sY) : 1,
        } : null,
      });
      return;
    }
    case "unload_streamed_scene": {
      // unload_streamed_scene("Level2")
      // Buang semua objects yang berasal dari scene streamed tersebut.
      // Berguna untuk open world — unload chunk yang player dah jauh tinggalkan.
      const sceneName = String(args[0] || "");
      if (!sceneName) return;
      if (ctx.loadingProgress) delete ctx.loadingProgress[sceneName];
      // Cancel queued/completed work too; otherwise the old simulated loader
      // could recreate a scene after `unload_streamed_scene()`.
      if (ctx.streamSceneQueue) {
        const pending = ctx.streamSceneQueue.filter((entry) => entry.name !== sceneName);
        ctx.streamSceneQueue.splice(0, ctx.streamSceneQueue.length, ...pending);
      }
      if (ctx.streamCompleted) {
        const pendingMerge = ctx.streamCompleted.filter((entry) => entry.name !== sceneName);
        ctx.streamCompleted.splice(0, ctx.streamCompleted.length, ...pendingMerge);
      }
      // Mark semua objects dengan _streamedFrom === sceneName untuk destroy
      const markStreamedForDestroy = (objs: any[]) => {
        for (const o of objs || []) {
          if (o._streamedFrom === sceneName) o._destroyed = true;
          if (o.children) markStreamedForDestroy(o.children);
        }
      };
      markStreamedForDestroy(ctx.objects);
      return;
    }
    case "get_loading_progress": {
      // get_loading_progress("Level2") → return 0..1 (0=baru mula, 1=siap)
      // Baca progress loading untuk scene yang sedang di-stream.
      // Gunakan untuk display loading bar di UI.
      const sceneName = String(args[0] || "");
      if (!sceneName || !ctx.loadingProgress) return 0;
      return ctx.loadingProgress[sceneName] ?? 0;
    }
    case "is_scene_loaded": {
      // is_scene_loaded("Level2") → return True kalau dah fully loaded, False kalau belum
      const sceneName = String(args[0] || "");
      if (!sceneName || !ctx.loadingProgress) return false;
      return (ctx.loadingProgress[sceneName] ?? 0) >= 1;
    }
    case "get_active_scene": {
      // get_active_scene() → return nama scene semasa
      // Berguna untuk logic yang bergantung pada scene (e.g., music berbeza per scene)
      const activeId = (ctx as any)._activeSceneId || "";
      const scene = ctx.scenes?.find((s: any) => s.id === activeId);
      return scene?.name || "";
    }
    case "play_anim": {
      const clipName = String(args[0] || "");
      // Script-only child (node Script bawah sprite) → animasi main pada
n      // PARENT sprite, bukan pada node script (yang tak nampak).
      return playAnimationOn(ctx, resolveAnimSelfTarget(ctx), clipName, kwargs);
    }
    case "play_anim_obj": {
      const target = findObjectByName(ctx, String(args[0] || ""));
      const clipName = String(args[1] || "");
      return playAnimationOn(ctx, target, clipName, kwargs);
    }
    case "stop_anim": {
      // Redirect yang sama macam play_anim — lihat resolveAnimSelfTarget.
      return stopAnimationOn(resolveAnimSelfTarget(ctx));
    }
    case "stop_anim_obj": {
      const target = findObjectByName(ctx, String(args[0] || ""));
      return stopAnimationOn(target);
    }
    case "is_anim_playing": {
      const targetName = args.length >= 2 ? String(args[0] || "") : "";
      const clipName = args.length >= 2 ? String(args[1] || "") : (args[0] !== undefined ? String(args[0]) : "");
      const target = targetName ? findObjectByName(ctx, targetName) : resolveAnimSelfTarget(ctx);
      return isAnimationPlayingOn(target, clipName, ctx);
    }
    case "key_down": return keyState(ctx, String(args[0] || ""), "down");
    case "key_pressed": return keyState(ctx, String(args[0] || ""), "pressed");
    case "key_released": return keyState(ctx, String(args[0] || ""), "released");
    case "add_tag": {
      const target = findObjectByName(ctx, String(args[0] || ""));
      if (!target) return false;
      const tag = String(args[1] || "");
      if (!target.tags) target.tags = [];
      if (tag && !target.tags.includes(tag)) target.tags.push(tag);
      return true;
    }
    case "remove_tag": {
      const target = findObjectByName(ctx, String(args[0] || ""));
      if (!target || !target.tags) return false;
      const tag = String(args[1] || "");
      target.tags = target.tags.filter((t: string) => t !== tag);
      return true;
    }
    case "has_tag": {
      const target = findObjectByName(ctx, String(args[0] || ""));
      if (!target) return false;
      return (target.tags || []).includes(String(args[1] || ""));
    }
    case "set_layer": {
      const target = findObjectByName(ctx, String(args[0] || ""));
      if (!target) return false;
      target.layer = String(args[1] || "default");
      return true;
    }
    case "is_grounded": {
      return isGroundedByName(ctx, args[0] !== undefined ? String(args[0]) : undefined);
    }
    case "touch_joystick": {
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
    case "reset_joystick": {
      return joystickStateFromTouch(
        ctx,
        String(args[0] || ""),
        String(args[1] || ""),
        Number(args[2] ?? kwargs.radius ?? 50),
        Number(kwargs.deadzone ?? 0.1),
        Number(kwargs.outer_radius ?? 0),
        String(kwargs.var ?? args[3] ?? "joy"),
        true,
      );
    }
    case "wait": {
      // wait(seconds) cannot be implemented safely in the current synchronous
      // tree-walker without a coroutine/scheduler. The old implementation used
      // a busy-loop, which froze the browser/game for the whole wait duration.
      // For now: do NOT block. Warn once and let scripts use timer pattern:
      //   if current_time_sec > g.next_time: ...
      const sec = Math.max(0, Number(args[0] || 0));
      if (sec > 0 && !ctx.globals._waitWarningShown) {
        ctx.globals._waitWarningShown = true;
        ctx.log("wait() is temporarily non-blocking. Use current_time_sec timers until coroutine wait is added.", "error");
      }
      ctx.waitUntil = performance.now() + sec * 1000;
      return;
    }
    // ============================================================
    // ADS API — optional native-host bridge. There is deliberately no
    // platform-server fallback: absent a host bridge, both calls fail closed.
    // ============================================================
    case "has_ads": {
      return checkAdsAvailableSync();
    }
    case "play_ad": {
      const adType = args.length === 0 ? "interstitial" : normalizeAdType(args[0]);
      if (!adType) return false;
      return triggerPlayAd(adType);
    }
    case "say":
    case "print":
    case "log": {
      // Support multiple args: print("a", "b", c) → "a b c"
      // say() is an alias for print() — displays a toast/message in the game.
      if (args.length === 0) {
        ctx.log("");
      } else if (args.length === 1) {
        ctx.log(String(args[0] ?? ""));
      } else {
        ctx.log(args.map(a => typeof a === "string" ? a : String(a ?? "")).join(" "));
      }
      return;
    }
    case "print_debug": {
      // print_debug supports two modes:
      //   print_debug("hp", g.hp)                       -> watch mode: hp = 100
n      //   print_debug("kanan/kiri: ", kanan, "/", kiri) -> line mode: kanan/kiri: false/false
      if (args.length === 0) return;

      const plain = (v: any): string => {
        if (v === undefined) return "undefined";
        if (v === null) return "None";
        if (typeof v === "boolean") return v ? "true" : "false";
        if (typeof v === "string") return v;
        if (Array.isArray(v)) return `[${v.map(plain).join(", ")}]`;
        if (typeof v === "object") {
          try { return JSON.stringify(v); } catch { return String(v); }
        }
        return String(v);
      };

      if (!ctx.debugVars) ctx.debugVars = {};

      // Multi-arg line mode: concatenate exactly, so string separators like "/"
      // work naturally without forced spaces.
      if (args.length >= 3) {
        const line = args.map(plain).join("");
        const key = String(args[0] || "debug").trim() || "debug";
        ctx.debugVars[key] = { value: line, type: "line", fullLine: line } as any;
        return;
      }

      let label: string;
      let value: any;
      if (args.length === 2) {
        label = String(args[0]);
        value = args[1];
      } else {
        label = "_value";
        value = args[0];
      }

      let actualValue = value;
      if (actualValue === undefined) actualValue = 0;
      let typeStr: string;
      if (actualValue === null) typeStr = "null";
      else if (actualValue === undefined) typeStr = "undefined";
      else if (Array.isArray(actualValue)) typeStr = `list[${actualValue.length}]`;
      else if (typeof actualValue === "object") typeStr = "dict";
      else if (typeof actualValue === "string") typeStr = "string";
      else if (typeof actualValue === "boolean") typeStr = "boolean";
      else if (typeof actualValue === "number") typeStr = Number.isInteger(actualValue) ? "int" : "float";
      else typeStr = typeof actualValue;

      let valStr: string;
      if (typeof actualValue === "string") valStr = `"${actualValue}"`;
      else if (actualValue === null) valStr = "None";
      else if (actualValue === undefined) valStr = "undefined";
      else if (Array.isArray(actualValue)) valStr = `[${actualValue.map(v => typeof v === "string" ? `"${v}"` : plain(v)).join(", ")}]`;
      else if (typeof actualValue === "object") valStr = JSON.stringify(actualValue);
      else valStr = plain(actualValue);

      ctx.debugVars[label] = { value: valStr, type: typeStr };
      return;
    }
    case "clear_debug": {
      // Clear semua print_debug variables while preserving the same object
      // reference used by runStateRef. Reassigning ctx.debugVars would only
      // replace the temporary ctx field and the UI would still show stale vars.
      if (ctx.debugVars) {
        for (const k of Object.keys(ctx.debugVars)) delete ctx.debugVars[k];
      }
      return;
    }
    // ====== DYNAMIC GETTERS ======
    // Baca VALUE dari object lain — supaya variable boleh pegang dynamic data, bukan static.
    // Contoh: g.enemy_x = get_position_x("enemy")  ← ambik position real-time
n    case "get_text": {
      // get_text("hp_bar") → return text content from object
      const targetName = String(args[0] || "");
      const target = findObjectByName(ctx, targetName);
      if (!target) {
        requireObjectFound(ctx, targetName, 0, "get_text");
        return "";
      }
      const textComp = target.components?.find((c: any) => c.type === "text");
      if (!textComp) {
        reportWarning(ctx, `get_text("${targetName}") failed: object has no Text component.`);
      }
      return textComp?.text ?? "";
    }
    case "get_position_x": {
      // get_position_x()         → return x position of SELF (the script owner)
      // get_position_x("player") → return x position of named object. Case-insensitive.
      const targetName = String(args[0] || "");
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      if (!target) {
        requireObjectFound(ctx, targetName, 0, "get_position_x");
        return 0;
      }
      return target.transform.x;
    }
    case "get_position_y": {
      const targetName = String(args[0] || "");
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      if (!target) {
        requireObjectFound(ctx, targetName, 0, "get_position_y");
        return 0;
      }
      return target.transform.y;
    }
    case "get_world_x": {
      // get_world_x()            → WORLD x of SELF (local + parent offset)
      // get_world_x("player")    → WORLD x of named object
      const targetName = String(args[0] || "");
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      if (!target) {
        requireObjectFound(ctx, targetName, 0, "get_world_x");
        return 0;
      }
      return getWorldTransform(target, ctx).x;
    }
    case "get_world_y": {
      const targetName = String(args[0] || "");
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      if (!target) {
        requireObjectFound(ctx, targetName, 0, "get_world_y");
        return 0;
      }
      return getWorldTransform(target, ctx).y;
    }
    case "get_world_rotation": {
      const targetName = String(args[0] || "");
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      if (!target) {
        requireObjectFound(ctx, targetName, 0, "get_world_rotation");
        return 0;
      }
      return getWorldTransform(target, ctx).rot;
    }
    case "get_scroll_x": {
      const targetName = String(args[0] || "");
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      return target ? ((target as any).scroll?.x ?? 0) : 0;
    }
    case "get_scroll_y": {
      const targetName = String(args[0] || "");
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      return target ? ((target as any).scroll?.y ?? 0) : 0;
    }
    case "get_velocity_x": {
      // get_velocity_x()         → return vx of SELF
      // get_velocity_x("player") → return vx of named object
      const targetName = String(args[0] || "");
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      if (!target) {
        requireObjectFound(ctx, targetName, 0, "get_velocity_x");
        return 0;
      }
      const vel = ctx.velocities.find((v: any) => v.id === target.id);
      return vel ? vel.vx : 0;
    }
    case "get_velocity_y": {
      const targetName = String(args[0] || "");
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      if (!target) {
        requireObjectFound(ctx, targetName, 0, "get_velocity_y");
        return 0;
      }
      const vel = ctx.velocities.find((v: any) => v.id === target.id);
      return vel ? vel.vy : 0;
    }
    case "get_sprite_url": {
      // get_sprite_url()         → return asset URL of SELF
      // get_sprite_url("player") → return asset URL of named object
      const targetName = String(args[0] || "");
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      if (!target) {
        requireObjectFound(ctx, targetName, 0, "get_sprite_url");
        return "";
      }
      const spriteComp = target.components?.find((c: any) => c.type === "sprite");
      return spriteComp?.assetUrl ?? "";
    }
    case "get_color": {
      // get_color()         → return sprite color of SELF
      // get_color("player") → return sprite color of named object
      const targetName = String(args[0] || "");
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      if (!target) {
        requireObjectFound(ctx, targetName, 0, "get_color");
        return "";
      }
      const spriteComp = target.components?.find((c: any) => c.type === "sprite");
      // Fall back to target.color if no sprite (mirrors `color()` getter behavior).
      return spriteComp?.color ?? target.color ?? "";
    }
    case "get_opacity": {
      // get_opacity()         → return opacity 0..1 of SELF
      // get_opacity("player") → return opacity of named object
      const targetName = String(args[0] || "");
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      if (!target) {
        requireObjectFound(ctx, targetName, 0, "get_opacity");
        return 1;
      }
      return target.transform.opacity ?? 1;
    }
    case "get_rotation": {
      const targetName = String(args[0] || "");
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      if (!target) {
        requireObjectFound(ctx, targetName, 0, "get_rotation");
        return 0;
      }
      return target.transform.rot;
    }
    case "get_scale_x": {
      const targetName = String(args[0] || "");
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      if (!target) {
        requireObjectFound(ctx, targetName, 0, "get_scale_x");
        return 0;
      }
      return target.transform.sX;
    }
    case "get_scale_y": {
      const targetName = String(args[0] || "");
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      if (!target) {
        requireObjectFound(ctx, targetName, 0, "get_scale_y");
        return 0;
      }
      return target.transform.sY;
    }
    case "get_z": {
      const targetName = String(args[0] || "");
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      return target ? (target.transform.z ?? 0) : 0;
    }
    case "get_name": {
      // get_name()         → return name of SELF
      // get_name("o3")      → return name by ID (atau name by name = same)
      const targetId = String(args[0] || "");
      if (!targetId) return obj?.name || "";
      const target = ctx.objects.find((o: any) =>
        o.id === targetId || o.name === targetId
      );
      return target ? target.name : "";
    }
    case "get_id": {
      // get_id()         → return ID of SELF
      // get_id("player") → return ID by name
      const targetName = String(args[0] || "");
      if (!targetName) return obj?.id || "";
      const target = findObjectByName(ctx, targetName);
      return target ? target.id : "";
    }
    case "get_text_color": {
      // get_text_color()         → return text color of SELF
      // get_text_color("hp_bar") → return text color of named object
      const targetName = String(args[0] || "");
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      if (!target) return "";
      const textComp = target.components?.find((c: any) => c.type === "text");
      return textComp?.color ?? "";
    }
    case "get_text_size": {
      const targetName = String(args[0] || "");
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      if (!target) return 0;
      const textComp = target.components?.find((c: any) => c.type === "text");
      return textComp?.fontSize ?? 0;
    }
    case "get_text_font": {
      const targetName = String(args[0] || "");
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      if (!target) return "";
      const textComp = target.components?.find((c: any) => c.type === "text");
      return textComp?.fontFamily ?? "";
    }
    case "get_text_align": {
      const targetName = String(args[0] || "");
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      if (!target) return "";
      const textComp = target.components?.find((c: any) => c.type === "text");
      return textComp?.align ?? "center";
    }
    // has_component diproses oleh case registry-driven (v2.0.14) di atas —
    // case lama dibuang untuk elak label pendua (case pertama menang).
  }
  return CALL_UNHANDLED;
}
