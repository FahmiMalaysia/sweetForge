/*
 * scriptEngineCallCasesB — execCall switch cases (part 2 of 3).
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

export function execCallCasesB(name: string, args: any[], kwargs: Record<string, any>, ctx: Ctx, obj: any, call: Extract<Expr, { kind: "call" }>): any {
  switch (name) {
    case "collision":
    case "collision_obj": {
      const isObjVariant = name === "collision_obj";
      let targets: any[] = [];
      let shapeArg: string | undefined;
      if (isObjVariant) {
        const targetName = String(args[0] ?? "").trim();
        targets = targetName ? findObjectByNameAll(ctx, targetName) : (obj ? [obj] : []);
        if (targetName && targets.length === 0) {
          reportWarning(ctx, `collision_obj: object "${targetName}" not found.`);
          return;
        }
        if (args[1] !== undefined && typeof args[1] === "string") shapeArg = String(args[1]);
      } else if (args.length >= 1 && typeof args[0] === "string" && findObjectByNameAll(ctx, String(args[0])).length > 0) {
        // collision("player", "box", width=50) — target + optional shape
        targets = findObjectByNameAll(ctx, String(args[0]));
        if (typeof args[1] === "string") shapeArg = args[1];
      } else {
        targets = obj ? [obj] : [];
        if (args[0] !== undefined && typeof args[0] === "string") shapeArg = String(args[0]);
      }
      const restKwargs = { ...kwargs };
      if (shapeArg !== undefined && restKwargs.shape === undefined && restKwargs.collisionType === undefined) {
        restKwargs.shape = shapeArg;
      }
      for (const target of targets) {
        const comp = ensureComponent(target, "collision");
        applyGroupKwargs(ctx, "collision", comp, restKwargs, name);
      }
      return;
    }
    // NOTE (v2.0.14): fungsi text()/text_obj() diproses oleh case lama di
    // bawah (dual-mode getter/setter) — SET-mode di situ kini apply kwargs
    // penuh dari registry group "text" melalui applyGroupKwargs. Jangan
    // tambah case "text"/"text_obj" di sini — ia akan MENOVERSHADOW case
    // dual-mode dan mematikan getter `x = text()`.
    case "animation":
    case "animation_obj": {
      const isObjVariant = name === "animation_obj";
      let targets: any[] = [];
      if (isObjVariant) {
        const targetName = String(args[0] ?? "").trim();
        targets = targetName ? findObjectByNameAll(ctx, targetName) : (obj ? [obj] : []);
        if (targetName && targets.length === 0) {
          reportWarning(ctx, `animation_obj: object "${targetName}" not found.`);
          return;
        }
      } else {
        targets = obj ? [obj] : [];
      }
      const restKwargs = { ...kwargs };
      // clip="walk" — resolve NAMA/ID clip → clipId (intercept sebelum applier).
      if (restKwargs.clip !== undefined) {
        const clip = findAnimationClip(ctx, String(restKwargs.clip));
        restKwargs.clipId = clip ? clip.id : String(restKwargs.clip);
        delete restKwargs.clip;
      }
      for (const target of targets) {
        const comp = ensureComponent(target, "animation");
        applyGroupKwargs(ctx, "animation", comp, restKwargs, name);
      }
      return;
    }

    // ============================================================
    // UI CONTROL FAMILY (v2.0.14) — kawal 100% property UIControl
    // dari kod. kwargs diproses dari registry group "uiControl" —
    // field baharu pada UIControlConfig automatik dikawal selepas
    // didaftarkan dalam PROPERTY_GROUPS.
    //   ui_control(label="Music", value=True, cornerRadius=12)
    //   ui_control_obj("btnStart", label="GO", fontSize=32)
    //   ui_control_by_id("<id>", opacity=0.5)
    // Objek tanpa uiControl? Config lalai dicipta automatik.
    // ============================================================
    case "ui_control":
    case "ui_control_obj":
    case "ui_control_by_id": {
      let targets: any[] = [];
      let labelArg: string | undefined;
      if (name === "ui_control_by_id") {
        const idName = String(args[0] ?? "").trim();
        const target = idName ? findObjectById(ctx, idName) : null;
        if (!target) {
          reportWarning(ctx, `ui_control_by_id: object id "${idName}" not found.`);
          return;
        }
        targets = [target];
      } else if (name === "ui_control_obj") {
        const targetName = String(args[0] ?? "").trim();
        targets = targetName ? findObjectByNameAll(ctx, targetName) : (obj ? [obj] : []);
        if (targetName && targets.length === 0) {
          reportWarning(ctx, `ui_control_obj: object "${targetName}" not found.`);
          return;
        }
      } else {
        // ui_control("Music", value=True) — ketik pertama = label (self).
        if (args[0] !== undefined && typeof args[0] === "string" && kwargs.label === undefined) {
          labelArg = String(args[0]);
        }
        targets = obj ? [obj] : [];
      }
      const restKwargs = { ...kwargs };
      if (labelArg !== undefined && restKwargs.label === undefined) restKwargs.label = labelArg;
      for (const target of targets) {
        if (!target.uiControl) target.uiControl = createUIControlConfig("toggle");
        applyGroupKwargs(ctx, "uiControl", target.uiControl, restKwargs, name);
      }
      return;
    }
    case "ui_value": {
      // ui_value("btnMusic") — nilai semasa UI control (True/False/string).
      let target: any = null;
      const arg0 = args[0];
      if (arg0 !== undefined && String(arg0).trim() !== "") {
        target = findObjectByNameAll(ctx, String(arg0).trim())[0] || null;
        if (!target) {
          reportWarning(ctx, `ui_value: object "${arg0}" not found.`);
          return null;
        }
      } else {
        target = obj;
      }
      if (!target?.uiControl) {
        reportWarning(ctx, `ui_value: object "${target?.name || "self"}" has no UI control.`);
        return null;
      }
      return target.uiControl.value;
    }
    case "set_ui_value": {
      // set_ui_value("btnMusic", False) atau set_ui_value(False) untuk self.
      let targets: any[] = [];
      let value: any;
      if (args.length >= 2) {
        const targetName = String(args[0] ?? "").trim();
        targets = targetName ? findObjectByNameAll(ctx, targetName) : (obj ? [obj] : []);
        if (targetName && targets.length === 0) {
          reportWarning(ctx, `set_ui_value: object "${targetName}" not found.`);
          return;
        }
        value = args[1];
      } else {
        targets = obj ? [obj] : [];
        value = args[0];
      }
      for (const target of targets) {
        if (!target.uiControl) target.uiControl = createUIControlConfig("toggle");
        target.uiControl.value = value;
      }
      return;
    }
    case "close_keyboard": {
      // Tutup keyboard device — blur elemen aktif. Keyboard mobile muncul
      // bila input DOM masih fokus, jadi blur cukup (web + WebView).
      try {
        if (typeof document !== "undefined") {
          const el = document.activeElement as HTMLElement | null;
          if (el && typeof el.blur === "function") el.blur();
        }
      } catch {
        // runtime tanpa DOM — noop
      }
      return true;
    }

    // ============================================================
    // COMPONENT LIFECYCLE (v2.0.14)
    //   add_component("player", "rigidbody", mass=2)
    //   add_component("rigidbody", mass=2)          → self
    //   remove_component("player", "rigidbody")
    //   has_component("player", "collision")
    //   component_obj("player", "sprite")           → guna dengan set()/get()
    //   component_count("player")
    // add_component IDEMPOTENT — component sedia ada di-adjust, bukan
    // diduplikasi. Jenis: sprite, rigidbody, collision, text, animation,
    // wheel, ui (uiControl peringkat objek).
    // ============================================================
    case "add_component": {
      const a0 = args[0];
      let typeArg: string | null = null;
      let targets: any[] = [];
      if (typeof a0 === "string") {
        const asType = normalizeComponentTypeArg(a0);
        if (asType) {
          const asType2 = normalizeComponentTypeArg(String(args[1] ?? ""));
          if (asType2) {
            // add_component("nama", "jenis") — a0 kebetulan sama dgn jenis tapi arg1 juga jenis → target.
            typeArg = asType2;
            targets = findObjectByNameAll(ctx, a0);
          } else {
            // add_component("rigidbody", mass=2) → self
            typeArg = asType;
            targets = obj ? [obj] : [];
          }
        } else {
          typeArg = normalizeComponentTypeArg(String(args[1] ?? ""));
          if (!typeArg) {
            reportWarning(ctx, `add_component: component type "${args[1]}" tidak dikenali. Guna: ${[...LIFECYCLE_COMPONENT_TYPES, "ui"].join(", ")}.`);
            return null;
          }
          targets = findObjectByNameAll(ctx, a0);
          if (targets.length === 0) {
            reportWarning(ctx, `add_component: object "${a0}" not found.`);
            return null;
          }
        }
      } else {
        reportWarning(ctx, `add_component: guna add_component(target, "jenis", kwargs...) atau add_component("jenis", kwargs...) untuk self.`);
        return null;
      }
      let last: any = null;
      for (const target of targets) {
        if (typeArg === "ui") {
          if (!target.uiControl) target.uiControl = createUIControlConfig("toggle");
          applyGroupKwargs(ctx, "uiControl", target.uiControl, kwargs, name);
          last = target.uiControl;
        } else {
          const comp = ensureComponent(target, typeArg);
          const group = COMPONENT_REGISTRY_GROUP[typeArg];
          if (group) applyGroupKwargs(ctx, group, comp, kwargs, name);
          else for (const k in kwargs) comp[k] = kwargs[k]; // wheel — raw
          last = comp;
        }
      }
      return last;
    }
    case "remove_component": {
      const typeArg = normalizeComponentTypeArg(String(args[1] ?? args[0] ?? ""));
      if (!typeArg) {
        reportWarning(ctx, `remove_component: component type "${args[1] ?? args[0]}" tidak dikenali. Guna: ${[...LIFECYCLE_COMPONENT_TYPES, "ui"].join(", ")}.`);
        return false;
      }
      const targetName = args[1] !== undefined ? String(args[0] ?? "").trim() : "";
      const targets = targetName ? findObjectByNameAll(ctx, targetName) : (obj ? [obj] : []);
      if (targetName && targets.length === 0) {
        reportWarning(ctx, `remove_component: object "${targetName}" not found.`);
        return false;
      }
      let removed = false;
      for (const target of targets) {
        if (typeArg === "ui") {
          if (target.uiControl !== undefined) { delete target.uiControl; removed = true; }
        } else {
          const idx = (target.components || []).findIndex((c: any) => c.type === typeArg);
          if (idx >= 0) { target.components.splice(idx, 1); removed = true; }
        }
      }
      if (!removed) {
        reportWarning(ctx, `remove_component: object "${targets[0]?.name || "self"}" has no '${typeArg}' component.`);
      }
      return removed;
    }
    case "has_component": {
      const typeArg = normalizeComponentTypeArg(String(args[1] ?? args[0] ?? ""));
      if (!typeArg) return false;
      const targetName = args[1] !== undefined ? String(args[0] ?? "").trim() : "";
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      if (!target) return false;
      if (typeArg === "ui") return !!target.uiControl;
      return (target.components || []).some((c: any) => c.type === typeArg);
    }
    case "component_obj": {
      const typeArg = normalizeComponentTypeArg(String(args[1] ?? args[0] ?? ""));
      if (!typeArg) return null;
      const targetName = args[1] !== undefined ? String(args[0] ?? "").trim() : "";
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      if (!target) return null;
      if (typeArg === "ui") return target.uiControl || null;
      return (target.components || []).find((c: any) => c.type === typeArg) || null;
    }
    case "component_count": {
      const targetName = args[0] !== undefined ? String(args[0]).trim() : "";
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      if (!target) return 0;
      return (target.components || []).length;
    }

    // set_sprite / set_sprite_obj — change Sprite component image, color, tint,
    // stretch, or tile at runtime (resolves Resources asset names automatically).
    //   set_sprite("hero_jump.png")                → self (by asset name or URL)
    //   set_sprite("hero_jump")                    → self (matches without extension)
    //   set_sprite(color="#ff0000", tint=True)     → self properties only
    //   set_sprite("enemy", "enemy_hit.png")       → target object + image
    //   set_sprite_obj("enemy", "enemy_hit.png", color="#ff0000", tint=True)
    case "set_sprite":
    case "set_sprite_obj": {
      const resolveAsset = (raw: string): string | null => {
        const s = raw.trim();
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
        reportWarning(ctx, `${name}: image asset "${s}" not found in Resources.`);
        return null;
      };

      const isObjVariant = name === "set_sprite_obj";
      let targetObjs: any[] = [];
      let imageArg: string | undefined;

      if (isObjVariant) {
        const targetName = String(args[0] ?? "").trim();
        targetObjs = targetName ? findObjectByNameAll(ctx, targetName) : (obj ? [obj] : []);
        if (targetName && targetObjs.length === 0) {
          reportError(ctx, `set_sprite_obj: object "${targetName}" not found.`);
          return;
        }
        if (args[1] !== undefined) imageArg = String(args[1]);
      } else if (args.length >= 2 && typeof args[0] === "string" && typeof args[1] === "string") {
        // Two-string shorthand: set_sprite("enemy", "enemy_hit.png")
        const found = findObjectByNameAll(ctx, args[0].trim());
        if (found.length > 0) {
          targetObjs = found;
          imageArg = args[1];
        } else {
          reportError(ctx, `set_sprite: object "${args[0]}" not found.`);
          return;
        }
      } else {
        targetObjs = obj ? [obj] : [];
        if (args[0] !== undefined) imageArg = String(args[0]);
      }

      if (kwargs.image !== undefined) imageArg = String(kwargs.image);
      else if (kwargs.asset !== undefined) imageArg = String(kwargs.asset);

      let resolvedUrl: string | null | undefined = undefined;
      if (imageArg !== undefined) {
        resolvedUrl = resolveAsset(imageArg);
      }

      for (const target of targetObjs) {
        const spriteComp = target.components?.find((c: any) => c.type === "sprite");
        if (!spriteComp) {
          reportWarning(ctx, `${name}: object "${target.name || target.id}" has no Sprite component.`);
          continue;
        }
        if (kwargs.anim !== undefined) {
          const animComp = target.components?.find((c: any) => c.type === "animation" && c.id === kwargs.anim);
          if (animComp && animComp.frames?.length > 0) {
            spriteComp.assetUrl = animComp.frames[0];
            spriteComp.frameRect = null;
          }
        } else if (resolvedUrl !== undefined && resolvedUrl !== null) {
          spriteComp.assetUrl = resolvedUrl;
          spriteComp.frameRect = null; // clear any previous sprite-sheet crop
        }
        if (kwargs.color !== undefined) spriteComp.color = String(kwargs.color);
        if (kwargs.tint !== undefined) spriteComp.tint = Boolean(kwargs.tint);
        if (kwargs.stretch !== undefined) spriteComp.stretch = Boolean(kwargs.stretch);
        if (kwargs.tile !== undefined) spriteComp.tile = Boolean(kwargs.tile);
        if (kwargs.tile_scale !== undefined) spriteComp.tileScale = Number(kwargs.tile_scale);
        if (kwargs.tile_offset_x !== undefined) spriteComp.tileOffsetX = Number(kwargs.tile_offset_x);
        if (kwargs.tile_offset_y !== undefined) spriteComp.tileOffsetY = Number(kwargs.tile_offset_y);
      }
      return;
    }
    case "set_opacity": {
      if (!obj) return;
      let n = Number(args[0]);
      if (isNaN(n)) n = 1;
      obj.transform.opacity = Math.max(0, Math.min(1, n));
      return;
    }
    case "transform": {
      // SELF-CONTEXT API:
      //   transform(x=100, y=200, rot=45, sX=2, sY=2, opacity=0.5, ...)
      //   transform(100, 200)            → SET self x=100, y=200 (positional shorthand)
      //   transform(100, 200, 45)       → SET self x=100, y=200, rot=45
      //   transform(100, 200, 45, 2)    → SET self x, y, rot, sX=sY=2 (uniform scale)
      //   transform(100, 200, 45, 2, 3) → SET self x, y, rot, sX=2, sY=3
      if (!obj) return;
      // Positional-arg shorthand: when first arg is a number (and no kwargs
      // override it), interpret up to 5 positional args as x, y, rot, sX, sY.
      // This mirrors the natural "transform(x, y, rot, scaleX, scaleY)" form
      // users reach for when they don't know about kwargs.
      if (args.length >= 1 && typeof args[0] === "number") {
        if (kwargs.x === undefined && args.length >= 1) obj.transform.x = Number(args[0]);
        if (kwargs.y === undefined && args.length >= 2 && typeof args[1] === "number") obj.transform.y = Number(args[1]);
        if (kwargs.rot === undefined && args.length >= 3 && typeof args[2] === "number") obj.transform.rot = Number(args[2]);
        if (args.length >= 4 && typeof args[3] === "number") {
          if (typeof args[4] === "number") {
            // (..., sX, sY) — per-axis scale
            if (kwargs.sX === undefined) obj.transform.sX = Number(args[3]);
            if (kwargs.sY === undefined) obj.transform.sY = Number(args[4]);
          } else {
            // (..., sX) — uniform scale
            if (kwargs.sX === undefined) obj.transform.sX = Number(args[3]);
            if (kwargs.sY === undefined) obj.transform.sY = Number(args[3]);
          }
        }
      }
      // Kwargs take precedence (applied after positional defaults).
      applyTransformKwargs(obj, kwargs);
      return;
    }
    case "transform_obj": {
      // transform other object(s) by name. Support SINGLE name atau LIST.
      // MULTIPLE objek dengan nama sama (hasil create()) SEMUA akan kena transform.
      //   transform_obj("Player", x=100, y=200)         → SET via kwargs (existing)
      //   transform_obj("Player", 100, 200)             → SET via positional shorthand (NEW)
      //   transform_obj("Player", 100, 200, 45)         → SET x, y, rot
      //   transform_obj(["Player", "Enemy"], x=100)      → SET multiple (existing)
      const arg0 = args[0];
      const names: string[] = Array.isArray(arg0) ? arg0.map(String) : [String(arg0 || "")];
      for (const targetName of names) {
        const targets = findObjectByNameAll(ctx, targetName);
        for (const target of targets) {
          // Positional shorthand — applies when args[1] is a number.
          if (args.length >= 2 && typeof args[1] === "number") {
            const t = target.transform;
            if (kwargs.x === undefined) t.x = Number(args[1]);
            if (kwargs.y === undefined && args.length >= 3 && typeof args[2] === "number") t.y = Number(args[2]);
            if (kwargs.rot === undefined && args.length >= 4 && typeof args[3] === "number") t.rot = Number(args[3]);
            if (args.length >= 5 && typeof args[4] === "number") {
              if (typeof args[5] === "number") {
                if (kwargs.sX === undefined) t.sX = Number(args[4]);
                if (kwargs.sY === undefined) t.sY = Number(args[5]);
              } else {
                if (kwargs.sX === undefined) t.sX = Number(args[4]);
                if (kwargs.sY === undefined) t.sY = Number(args[4]);
              }
            }
          }
          applyTransformKwargs(target, kwargs);
        }
      }
      return;
    }
    case "transform_obj_by_id": {
      // transform other object(s) by ID. ID unik, jadi find() cukup.
      const arg0 = args[0];
      const ids: string[] = Array.isArray(arg0) ? arg0.map(String) : [String(arg0 || "")];
      for (const targetId of ids) {
        const target = findObjectById(ctx, targetId);
        if (!target) continue;
        applyTransformKwargs(target, kwargs);
      }
      return;
    }
    case "scroll_to": {
      // scroll_to(x=0, y=0) → set scroll offset on SELF (must be a scroll object).
      if (!obj || !(obj as any).scroll) return;
      const sx = kwargs.x !== undefined ? Number(kwargs.x) : Number(args[0] ?? 0);
      const sy = kwargs.y !== undefined ? Number(kwargs.y) : Number(args[1] ?? 0);
      (obj as any).scroll.x = clampScroll(obj, "x", isNaN(sx) ? 0 : sx, ctx);
      (obj as any).scroll.y = clampScroll(obj, "y", isNaN(sy) ? 0 : sy, ctx);
      return;
    }
    case "scroll_obj": {
      // scroll_obj("name", x=0, y=0) → set scroll offset on another scroll object.
      const targetName = String(args[0] || "");
      const targets = findObjectByNameAll(ctx, targetName);
      for (const target of targets) {
        if (!(target as any).scroll) continue;
        const sx = kwargs.x !== undefined ? Number(kwargs.x) : Number(args[1] ?? 0);
        const sy = kwargs.y !== undefined ? Number(kwargs.y) : Number(args[2] ?? 0);
        (target as any).scroll.x = clampScroll(target, "x", isNaN(sx) ? 0 : sx, ctx);
        (target as any).scroll.y = clampScroll(target, "y", isNaN(sy) ? 0 : sy, ctx);
      }
      return;
    }
    case "destroy_obj": {
      // destroy other object(s) by name. SEMUA objek nama sama akan destroy.
      const arg0 = args[0];
      const names: string[] = Array.isArray(arg0) ? arg0.map(String) : [String(arg0 || "")];
      for (const targetName of names) {
        const targets = findObjectByNameAll(ctx, targetName);
        for (const target of targets) {
          (target as any)._destroyed = true;
        }
      }
      return;
    }
    case "destroy_obj_by_id": {
      // destroy other object(s) by ID. ID unik.
      const arg0 = args[0];
      const ids: string[] = Array.isArray(arg0) ? arg0.map(String) : [String(arg0 || "")];
      for (const targetId of ids) {
        const target = findObjectById(ctx, targetId);
        if (target) (target as any)._destroyed = true;
      }
      return;
    }
    case "velocity": {
      // velocity() set velocity pada DIRI SENDIRI.
      // TAK perlu rigidbody — auto-create velocity entry kalau tak wujud.
      // Physics tick akan apply velocity ke transform.x/y.
      //
      // DUAL-MODE:
      //   GET  velocity()             → {vx, vy, vrot} of self
      //   GET  velocity("vx")        → vx value of self
      //   SET  velocity(vx=100)      → set vx on self (kwargs form)
      //   SET  velocity(100)         → set vx=100 on self (positional shorthand)
      //   SET  velocity(100, 200)    → set vx=100, vy=200 on self
      //   SET  velocity(100, 200, 5) → set vx=100, vy=200, vrot=5 on self
      if (!obj) return;
      const hasKwargs = Object.keys(kwargs).length > 0;
      const isGetter = !hasKwargs &&
        (args.length === 0 || (args.length === 1 && typeof args[0] === "string"));
      if (isGetter) {
        let vel = ctx.velocities.find((v: any) => v.id === obj.id);
        if (!vel) {
          vel = { id: obj.id, vx: 0, vy: 0, vrot: 0 };
          ctx.velocities.push(vel);
        }
        if (args.length === 1) {
          const key = String(args[0]);
          if (key === "vx" || key === "vy" || key === "vrot") return vel[key] || 0;
          return 0;
        }
        return { vx: vel.vx, vy: vel.vy, vrot: vel.vrot || 0 };
      }
      let vel = ctx.velocities.find((v: any) => v.id === obj.id);
      if (!vel) {
        vel = { id: obj.id, vx: 0, vy: 0, vrot: 0 };
        ctx.velocities.push(vel);
      }
      // Positional-arg shorthand: velocity(100), velocity(100, 200),
      // velocity(100, 200, 5). The first numeric arg is vx, second is vy,
      // third is vrot. This mirrors the natural "velocity(x, y, rot)" form
      // users reach for when they don't know about kwargs.
      if (!hasKwargs && args.length >= 1 && typeof args[0] === "number") {
        if (args.length >= 1) vel.vx = Number(args[0]) || 0;
        if (args.length >= 2) vel.vy = Number(args[1]) || 0;
        if (args.length >= 3) vel.vrot = Number(args[2]) || 0;
        return;
      }
      if (kwargs.vx !== undefined) vel.vx = Number(kwargs.vx);
      if (kwargs.vy !== undefined) vel.vy = Number(kwargs.vy);
      if (kwargs.vrot !== undefined) vel.vrot = Number(kwargs.vrot);
      return;
    }
    case "velocity_obj": {
      // DUAL-MODE API:
      //   GET  velocity_obj("Player")         → returns {vx, vy, vrot}
      //   GET  velocity_obj("Player", "vx")    → returns vx value
      //   SET  velocity_obj("Player", vx=300) → sets velocity, returns null
      // Support SINGLE name ("player") atau LIST of names (["player", "player1"]).
      const arg0 = args[0];
      const arg1 = args[1];
      const isGetter = (args.length >= 1 && Object.keys(kwargs).length === 0) &&
        (args.length === 1 || (args.length === 2 && typeof arg1 === "string"));
      if (isGetter) {
        const targetName = String(arg0 || "");
        const target = findObjectByName(ctx, targetName);
        if (!target) return null;
        const vel = ctx.velocities.find((v: any) => v.id === target.id);
        if (!vel) return arg1 ? 0 : { vx: 0, vy: 0, vrot: 0 };
        if (arg1) {
          // Return specific component
          const key = String(arg1);
          if (key === "vx" || key === "vy" || key === "vrot") return vel[key] || 0;
          return 0;
        }
        return { vx: vel.vx, vy: vel.vy, vrot: vel.vrot || 0 };
      }
      // SET mode: velocity_obj("Player", vx=300, vy=-500)
      const names: string[] = Array.isArray(arg0)
        ? arg0.map(n => String(n))
        : [String(arg0 || "")];
      for (const targetName of names) {
        const targets = findObjectByNameAll(ctx, targetName);
        for (const target of targets) {
          let vel = ctx.velocities.find((v: any) => v.id === target.id);
          if (!vel) {
            vel = { id: target.id, vx: 0, vy: 0, vrot: 0 };
            ctx.velocities.push(vel);
          }
          if (kwargs.vx !== undefined) vel.vx = Number(kwargs.vx);
          if (kwargs.vy !== undefined) vel.vy = Number(kwargs.vy);
          if (kwargs.vrot !== undefined) vel.vrot = Number(kwargs.vrot);
        }
      }
      return;
    }
    case "velocity_obj_by_id": {
      // Set velocity pada objek LAIN by ID.
      // ID unik per object, jadi find() cukup. Tapi support LIST of ids.
      const arg0 = args[0];
      const ids: string[] = Array.isArray(arg0)
        ? arg0.map(i => String(i))
        : [String(arg0 || "")];
      for (const targetId of ids) {
        const target = findObjectById(ctx, targetId);
        if (!target) continue;
        let vel = ctx.velocities.find((v: any) => v.id === targetId);
        if (!vel) {
          vel = { id: targetId, vx: 0, vy: 0, vrot: 0 };
          ctx.velocities.push(vel);
        }
        if (kwargs.vx !== undefined) vel.vx = Number(kwargs.vx);
        if (kwargs.vy !== undefined) vel.vy = Number(kwargs.vy);
        if (kwargs.vrot !== undefined) vel.vrot = Number(kwargs.vrot);
      }
      return;
    }
    case "get_velocity": {
      // Baca velocity objek lain by name (atau self kalau tak specify).
      // Returns dict {vx, vy, vrot} atau null.
      const targetName = args[0] !== undefined ? String(args[0]) : "";
      const target = targetName
        ? findObjectByName(ctx, targetName)
        : obj;
      if (!target) return null;
      const vel = ctx.velocities.find((v: any) => v.id === target.id);
      if (!vel) return { vx: 0, vy: 0, vrot: 0 };
      return { vx: vel.vx, vy: vel.vy, vrot: vel.vrot || 0 };
    }
    // ============================================================
    // _obj DUAL-MODE APIs (GET + SET in one function)
    //   position_obj("Player")             → {x, y}
    //   position_obj("Player", "x")        → 100
    //   position_obj("Player", x=300)      → sets x=300
    // Same pattern for: scale_obj, rotation_obj, opacity_obj,
    //   color_obj, text_obj
    // ============================================================
    case "position_obj":
    case "position": {
      // SELF-CONTEXT + _obj DUAL-MODE (consistent Python-like API):
      //
      //   position()                       → GET self {x, y}
      //   position(100)                   → SET self x=100 (y unchanged)
      //   position(100, 200)              → SET self x=100, y=200
      //   position("Player")              → GET Player {x, y}
      //   position("Player", "x")         → GET Player.x
      //   position("Player", 100)         → SET Player.x=100  (y unchanged)
      //   position("Player", 100, 200)    → SET Player x=100, y=200
      //   position("Player", x=100, y=200) → SET Player via kwargs
      //   position(x=100, y=200)          → SET self via kwargs
      const isObjVariant = name === "position_obj";
      const arg0 = args[0];
      const arg1 = args[1];
      const hasKwargs = Object.keys(kwargs).length > 0;
      // Resolve target.
      let target: any;
      let positionalStart = 0;  // index in args where positional SET values start
      if (isObjVariant) {
        // _obj variant: arg0 is the target name (or empty → self)
        const targetName = String(arg0 || "");
        target = targetName ? findObjectByName(ctx, targetName) : obj;
        positionalStart = 1;  // args[1], args[2] are x, y
      } else {
        // self variant: arg0 is either a NUMBER (positional self-set)
        // or a STRING (target name for dual-mode).
        if (arg0 === undefined) {
          target = obj;
        } else if (typeof arg0 === "number") {
          target = obj;
          positionalStart = 0;  // args[0], args[1] are x, y
        } else {
          // arg0 is a string — try as target name first.
          const targetName = String(arg0);
          const named = targetName ? findObjectByName(ctx, targetName) : null;
          if (named) {
            target = named;
            positionalStart = 1;
          } else {
            // No object with that name → treat as self-positional-set where
            // the string is interpreted as a coordinate value (rare).
            target = obj;
            positionalStart = 0;
          }
        }
      }
      if (!target) return null;
      // Determine GET vs SET.
      // GET: no kwargs AND args looks like (empty | name | name+field)
      const isPureGetter = !hasKwargs && (
        args.length === 0 ||
        (args.length === 1 && typeof arg0 === "string") ||
        (args.length === 2 && typeof arg0 === "string" && typeof arg1 === "string")
      );
      if (isPureGetter) {
        if (args.length === 2) {
          const key = String(arg1);
          return getTransformAlias(target.transform, key);
        }
        if (args.length === 1 && isObjVariant) {
          // position_obj("Player") → {x, y}
          return { x: target.transform.x, y: target.transform.y };
        }
        if (args.length === 1 && !isObjVariant) {
          // position("Player") — name given as string → GET that obj's pos
n          return { x: target.transform.x, y: target.transform.y };
        }
        // position() — no args, no kwargs → GET self {x, y}
        return { x: target.transform.x, y: target.transform.y };
      }
      // SET mode.
      if (kwargs.x !== undefined) target.transform.x = Number(kwargs.x);
      if (kwargs.y !== undefined) target.transform.y = Number(kwargs.y);
      if (!hasKwargs) {
        // Positional number args after the name (or at start for self-set).
        const xs = args[positionalStart];
        const ys = args[positionalStart + 1];
        if (typeof xs === "number") target.transform.x = Number(xs);
        if (typeof ys === "number") target.transform.y = Number(ys);
      }
      return;
    }
    case "scale_obj":
    case "scale": {
      // SELF-CONTEXT + _obj DUAL-MODE:
      //   scale(2)                        → SET self sX=sY=2 (uniform)
      //   scale(2, 3)                    → SET self sX=2, sY=3
      //   scale()                        → GET self {x: sX, y: sY}
      //   scale("Player")                → GET Player {x: sX, y: sY}
      //   scale("Player", "sX")         → GET Player.sX
      //   scale("Player", 2)            → SET Player sX=sY=2 (uniform)
      //   scale("Player", 2, 3)         → SET Player sX=2, sY=3
      const isObjVariant = name === "scale_obj";
      const arg0 = args[0];
      const arg1 = args[1];
      const hasKwargs = Object.keys(kwargs).length > 0;
      let target: any;
      let positionalStart = 0;
      if (isObjVariant) {
        const targetName = String(arg0 || "");
        target = targetName ? findObjectByName(ctx, targetName) : obj;
        positionalStart = 1;
      } else {
        if (arg0 === undefined) {
          target = obj;
        } else if (typeof arg0 === "number") {
          target = obj;
          positionalStart = 0;
        } else {
          const targetName = String(arg0);
          const named = targetName ? findObjectByName(ctx, targetName) : null;
          target = named || obj;
          positionalStart = named ? 1 : 0;
        }
      }
      if (!target) return null;
      const isPureGetter = !hasKwargs && (
        args.length === 0 ||
        (args.length === 1 && typeof arg0 === "string") ||
        (args.length === 2 && typeof arg0 === "string" && typeof arg1 === "string")
      );
      if (isPureGetter) {
        if (args.length === 2) {
          const key = String(arg1);
          if (key === "x" || key === "sX" || key === "width") return target.transform.sX;
          if (key === "y" || key === "sY" || key === "height") return target.transform.sY;
          return 0;
        }
        return { x: target.transform.sX, y: target.transform.sY };
      }
      if (kwargs.x !== undefined) target.transform.sX = Number(kwargs.x);
      if (kwargs.y !== undefined) target.transform.sY = Number(kwargs.y);
      if (kwargs.sX !== undefined) target.transform.sX = Number(kwargs.sX);
      if (kwargs.sY !== undefined) target.transform.sY = Number(kwargs.sY);
      if (!hasKwargs) {
        const xs = args[positionalStart];
        const ys = args[positionalStart + 1];
        if (typeof xs === "number") {
          if (typeof ys === "number") {
            // scale(2, 3) → sX=2, sY=3
            target.transform.sX = Number(xs);
            target.transform.sY = Number(ys);
          } else {
            // scale(2) → uniform
            target.transform.sX = Number(xs);
            target.transform.sY = Number(xs);
          }
        }
      }
      return;
    }
    case "rotation_obj":
    case "rotation": {
      // SELF-CONTEXT + _obj DUAL-MODE:
      //   rotation(45)                  → SET self rot=45
      //   rotation()                    → GET self {rot}
      //   rotation("Player")           → GET Player {rot}
      //   rotation("Player", "rot")    → GET Player.rot
      //   rotation("Player", 90)       → SET Player.rot=90
      const isObjVariant = name === "rotation_obj";
      const arg0 = args[0];
      const arg1 = args[1];
      const hasKwargs = Object.keys(kwargs).length > 0;
      let target: any;
      let positionalStart = 0;
      if (isObjVariant) {
        const targetName = String(arg0 || "");
        target = targetName ? findObjectByName(ctx, targetName) : obj;
        positionalStart = 1;
      } else {
        if (arg0 === undefined) {
          target = obj;
        } else if (typeof arg0 === "number") {
          target = obj;
          positionalStart = 0;
        } else {
          const targetName = String(arg0);
          const named = targetName ? findObjectByName(ctx, targetName) : null;
          target = named || obj;
          positionalStart = named ? 1 : 0;
        }
      }
      if (!target) return null;
      const isPureGetter = !hasKwargs && (
        args.length === 0 ||
        (args.length === 1 && typeof arg0 === "string") ||
        (args.length === 2 && typeof arg0 === "string" && typeof arg1 === "string")
      );
      if (isPureGetter) {
        if (args.length === 2) {
          return target.transform.rot;
        }
        return { rot: target.transform.rot };
      }
      if (kwargs.rot !== undefined) target.transform.rot = Number(kwargs.rot);
      if (!hasKwargs) {
        const rotVal = args[positionalStart];
        if (typeof rotVal === "number") target.transform.rot = Number(rotVal);
      }
      return;
    }
    case "opacity_obj":
    case "opacity": {
      // SELF-CONTEXT + _obj DUAL-MODE:
      //   opacity(0.5)                  → SET self opacity=0.5
      //   opacity()                    → GET self opacity
      //   opacity("Player")           → GET Player.opacity
      //   opacity("Player", 0.5)       → SET Player.opacity=0.5
      const isObjVariant = name === "opacity_obj";
      const arg0 = args[0];
      const arg1 = args[1];
      const hasKwargs = Object.keys(kwargs).length > 0;
      let target: any;
      let positionalStart = 0;
      if (isObjVariant) {
        const targetName = String(arg0 || "");
        target = targetName ? findObjectByName(ctx, targetName) : obj;
        positionalStart = 1;
      } else {
        if (arg0 === undefined) {
          target = obj;
        } else if (typeof arg0 === "number") {
          target = obj;
          positionalStart = 0;
        } else {
          const targetName = String(arg0);
          const named = targetName ? findObjectByName(ctx, targetName) : null;
          target = named || obj;
          positionalStart = named ? 1 : 0;
        }
      }
      if (!target) return null;
      const isPureGetter = !hasKwargs && (
        args.length === 0 ||
        (args.length === 1 && typeof arg0 === "string") ||
        (args.length === 2 && typeof arg0 === "string" && typeof arg1 === "string")
      );
      if (isPureGetter) {
        return target.transform.opacity ?? 1;
      }
      if (kwargs.opacity !== undefined) {
        target.transform.opacity = Math.max(0, Math.min(1, Number(kwargs.opacity)));
      }
      if (!hasKwargs) {
        const opacityVal = args[positionalStart];
        if (typeof opacityVal === "number") {
          target.transform.opacity = Math.max(0, Math.min(1, Number(opacityVal)));
        }
      }
      return;
    }
    case "color_obj":
    case "color": {
      // SELF-CONTEXT + _obj DUAL-MODE:
      //   color("red")                  → SET self color (when no obj named "red")
      //   color("#ff0000")             → SET self color="#ff0000"
      //   color()                      → GET self color
      //   color("Player")             → GET Player.color
      //   color("Player", "red")      → SET Player.color="red"
      //   color("Player", color="red") → SET Player.color via kwargs
      const isObjVariant = name === "color_obj";
      const arg0 = args[0];
      const arg1 = args[1];
      const hasKwargs = Object.keys(kwargs).length > 0;
      let target: any;
      let positionalValueStart = -1;  // index where the color VALUE starts (if any)
      if (isObjVariant) {
        // color_obj("Player", ...) — first arg must be name
        const targetName = String(arg0 || "");
        target = targetName ? findObjectByName(ctx, targetName) : obj;
        positionalValueStart = 1;  // color value at args[1] if present
      } else {
        // color("red") — is "red" a target name OR a color value?
        if (arg0 === undefined) {
          target = obj;
        } else if (typeof arg0 === "string") {
          const named = findObjectByName(ctx, String(arg0));
          if (named) {
            target = named;  // color("Player") → GET Player.color
            positionalValueStart = 1;
          } else {
            // color("red") — no obj named "red" → SET self color="red"
            target = obj;
            positionalValueStart = 0;
          }
        } else {
          // color(123) — number is not a valid name; treat as self-set.
          // (Unlikely in practice but handle gracefully.)
          target = obj;
          positionalValueStart = 0;
        }
      }
      if (!target) return null;
      const isPureGetter = !hasKwargs && (
        args.length === 0 ||
        (isObjVariant && args.length === 1) ||
        (!isObjVariant && args.length === 1 && positionalValueStart === 1) ||
        (args.length === 2 && ["color", "hex", "value"].includes(String(arg1)))
      );
      if (isPureGetter) {
        const sprite = (target.components || []).find((c: any) => c.type === "sprite");
        return sprite ? (sprite.color || target.color || "#fff") : (target.color || "#fff");
      }
      // SET mode.
      let newColor: any;
      if (hasKwargs) {
        newColor = kwargs.color ?? kwargs.value;
      } else if (positionalValueStart >= 0 && args[positionalValueStart] !== undefined) {
        newColor = args[positionalValueStart];
      }
      if (newColor !== undefined) {
        const sprite = (target.components || []).find((c: any) => c.type === "sprite");
        if (sprite) sprite.color = String(newColor);
        else target.color = String(newColor);
      }
      return;
    }
    case "text_obj":
    case "text": {
      // SELF-CONTEXT + _obj DUAL-MODE:
      //   text("Hello")                → SET self text="Hello" (when no obj named "Hello")
      //   text()                       → GET self text
      //   text("Player")              → GET Player.text
      //   text("Player", "Bye")      → SET Player.text="Bye"
      //   text("Player", "Bye", color="#fff", size=30)
      const isObjVariant = name === "text_obj";
      const arg0 = args[0];
      const arg1 = args[1];
      const hasKwargs = Object.keys(kwargs).length > 0;
      let target: any;
      let positionalValueStart = -1;
      if (isObjVariant) {
        const targetName = String(arg0 || "");
        target = targetName ? findObjectByName(ctx, targetName) : obj;
        positionalValueStart = 1;
      } else {
        if (arg0 === undefined) {
          target = obj;
        } else if (typeof arg0 === "string") {
          const named = findObjectByName(ctx, String(arg0));
          if (named) {
            target = named;
            positionalValueStart = 1;
          } else {
            target = obj;
            positionalValueStart = 0;
          }
        } else {
          target = obj;
          positionalValueStart = 0;
        }
      }
      if (!target) return null;
      const isPureGetter = !hasKwargs && (
        args.length === 0 ||
        (isObjVariant && args.length === 1) ||
        (!isObjVariant && args.length === 1 && positionalValueStart === 1)
      );
      if (isPureGetter) {
        const textComp = (target.components || []).find((c: any) => c.type === "text");
        return textComp ? (textComp.text || "") : "";
      }
      // SET mode (v2.0.14 — registry-driven): kwargs penuh dari group
      // "text" (valign, wrap, lineHeight, bbcode, visibleChars, opacity, ...)
      // melalui applyGroupKwargs; component auto-create jika tiada.
      const textValue = positionalValueStart >= 0 ? args[positionalValueStart] : undefined;
      const comp = ensureComponent(target, "text");
      const restKwargs = { ...kwargs };
      if (textValue !== undefined && restKwargs.value === undefined && restKwargs.text === undefined) {
        restKwargs.value = textValue;
      }
      applyGroupKwargs(ctx, "text", comp, restKwargs, name);
      // Direct runtime write intentionally overrides an inspector i18 key.
      if (restKwargs.value !== undefined || restKwargs.text !== undefined) delete comp.translationKey;
      return;
    }
  }
  return CALL_UNHANDLED;
}
