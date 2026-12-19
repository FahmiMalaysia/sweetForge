/*
 * scriptEngineCallCasesA — execCall switch cases (part 1 of 3).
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

export function execCallCasesA(name: string, args: any[], kwargs: Record<string, any>, ctx: Ctx, obj: any, call: Extract<Expr, { kind: "call" }>): any {
  switch (name) {
    case "get_resolution_mode": {
      return ctx.globals.resolution_mode === "portrait" ? "portrait" : "landscape";
    }
    case "set_resolution_mode": {
      const requestedMode = String(args[0] ?? kwargs.mode ?? "").trim().toLowerCase();
      if (requestedMode !== "landscape" && requestedMode !== "portrait") {
        ctx.log?.('set_resolution_mode expects "landscape" or "portrait"', "error");
        return false;
      }
      if (!ctx.setResolutionMode) {
        ctx.log?.("set_resolution_mode is not supported by this runtime", "error");
        return false;
      }
      const applied = ctx.setResolutionMode(requestedMode);
      if (applied === false) return false;
      ctx.globals.resolution_mode = requestedMode;
      return true;
    }
    case "set_var": {
      const varName = String(args[0]);
      const val = args[1];
      ctx.globals[varName] = val;
      return;
    }
    case "set_local": {
      const varName = String(args[0]);
      const val = args[1];
      ctx.locals[varName] = val;
      return;
    }
    // ============================================================
    // set() — Dynamic property setter (Roblox/Lua style).
    //
    // Cara guna:
    //   p = node.enemy.collision       # p = reference ke collision component
    //   set(p, "box", width=50, height=80)   # set type + multiple props
    //   set(p, width=100)                    # set satu prop saja
    //   set(node.enemy.transform, x=100, y=200, rot=45)
    //
    // Argumen pertama = reference ke object/component/transform.
    // Argumen kedua (optional) = type/string (untuk component, set type).
    // Kwargs selepas itu = properties lain yang nak di-set.
    // ============================================================
    case "set": {
      if (args.length === 0) return;
      const target = args[0];
      if (target == null || typeof target !== "object") return;

      // Kalau ada argumen kedua (string), treat sebagai "type" atau "collisionType"
      if (args.length >= 2 && typeof args[1] === "string") {
        const typeVal = args[1];
        if ("type" in target && "collisionType" in target) {
          // Collision component
n          target.collisionType = typeVal;
        } else if ("bodyType" in target) {
          // Rigidbody
          target.bodyType = typeVal;
        }
      }

      // Apply semua kwargs
      for (const key in kwargs) {
        if (key === "type" || key === "collisionType") {
          if ("collisionType" in target) target.collisionType = kwargs[key];
        } else {
          target[key] = kwargs[key];
        }
      }
      return;
    }
    // ============================================================
    // get() — Dynamic property getter (Roblox/Lua style).
    //
    // Cara guna:
    //   p = node.enemy.collision
    //   w = get(p, "width")            # dapatkan width
    //   x = get(node.enemy.transform, "x")
    // ============================================================
    case "get": {
      if (args.length === 0) return undefined;
      const target = args[0];
      if (target == null) return undefined;
      if (args.length < 2) return target;
      const key = String(args[1]);
      return target[key];
    }
    // ============================================================
    // DYNAMIC PROPERTY SETTERS — support dot notation, deep nesting.
    // User boleh set properties mana-mana object/component guna kod.
    // TIDAK akan rosak velocity/rigidbody — hanya modify object properties.
    // ============================================================

    // set_gravity("Node.player", 2) — set gravity pada rigidbody mana-mana object
    case "set_gravity": {
      const nameOrPath = String(args[0] || "");
      const gravity = Number(args[1]);
      const targets = findObjectByNameAll(ctx, nameOrPath);
      for (const target of targets) {
        let rb = target.components?.find((c: any) => c.type === "rigidbody");
        if (rb) {
          rb.gravity = gravity;
        }
      }
      return;
    }

    // === RIGIDBODY PHYSICS API ===
    // set_rigidbody — configure mass, freeze rotation, restitution.
    //   set_rigidbody("player", mass=2, freezeRotation=False, restitution=0.5)
    case "set_rigidbody": {
      // set_rigidbody("player", mass=1, restitution=0.5, freezeRotation=True)
      // set_rigidbody(mass=1)         → SET on SELF (NEW)
      const nameOrPath = String(args[0] || "");
      // If first positional arg is missing OR doesn't match any object, default to self.
      const hasNamedTarget = nameOrPath !== "" && findObjectByNameAll(ctx, nameOrPath).length > 0;
      const targets = hasNamedTarget
        ? findObjectByNameAll(ctx, nameOrPath)
        : (obj ? [obj] : []);
      for (const target of targets) {
        let rb = target.components?.find((c: any) => c.type === "rigidbody");
        if (!rb) {
          // Auto-create rigidbody if missing.
          rb = {
            id: `rb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
            type: "rigidbody",
            gravity: 1,
            bodyType: "dynamic",
            sensorType: "solid",
          };
          target.components = [...(target.components || []), rb];
        }
        if (kwargs.mass             !== undefined) rb.mass             = Number(kwargs.mass);
        if (kwargs.restitution      !== undefined) rb.restitution      = Number(kwargs.restitution);
        if (kwargs.freezeRotation   !== undefined) rb.freezeRotation   = Boolean(kwargs.freezeRotation);
      }
      return;
    }

    // apply_torque — apply rotational force to a rigidbody.
    //   apply_torque("player", 100)  → spin clockwise (positive torque)
    //   apply_torque("player", -100) → spin counter-clockwise
n    //   apply_torque(100)            → apply to SELF (NEW)
    // Computed as: Δvrot = torque / inertia × dt
    // Inertia is auto-computed from mass + collision shape.
    case "apply_torque": {
      // Detect self-mode: when only ONE numeric arg is given, OR when first arg is missing.
      let nameOrPath: string;
      let torque: number;
      if (args.length >= 1 && typeof args[0] === "number") {
        // apply_torque(100) → self
        nameOrPath = "";
        torque = Number(args[0] || 0);
      } else {
        nameOrPath = String(args[0] || "");
        torque = Number(args[1] || 0);
      }
      const hasNamedTarget = nameOrPath !== "" && findObjectByNameAll(ctx, nameOrPath).length > 0;
      const targets = hasNamedTarget
        ? findObjectByNameAll(ctx, nameOrPath)
        : (obj ? [obj] : []);
      for (const target of targets) {
        const rb = target.components?.find((c: any) => c.type === "rigidbody");
        if (!rb || rb.bodyType !== "dynamic") continue;
        if (rb.freezeRotation) continue;  // skip when rotation is frozen
        // Find collision component to compute inertia.
        const coll = target.components?.find((c: any) => c.type === "collision");
        // Compute inertia: I = mass × (w² + h²) / 12
n        const mass = Math.max(0.01, Number(rb.mass ?? 1));
        const w = Math.max(5, Number(coll?.width ?? 50));
        const h = Math.max(5, Number(coll?.height ?? w));
        const inertia = Math.max(0.01, mass * (w * w + h * h) / 12);
        // Torque is an acceleration: integrate it with the ACTUAL frame delta.
        // A hard-coded 1/60 made torque 1.5× too weak at 40 fps and 2.4× too
        // strong at 144 fps because this builtin runs once per event_tick.
        const rawDt = Number(ctx.globals?.delta);
        const dtApprox = Number.isFinite(rawDt) && rawDt > 0
          ? Math.min(rawDt, 1 / 15)
          : 1 / 60;
        let vel = ctx.velocities.find((v: any) => v.id === target.id);
        if (!vel) {
          vel = { id: target.id, vx: 0, vy: 0, vrot: 0 };
          ctx.velocities.push(vel);
        }
        vel.vrot = (vel.vrot || 0) + (torque / inertia) * dtApprox;
      }
      return;
    }

    // apply_force — apply linear force, optionally off-center untuk generate torque.
    //   apply_force("player", fx=100, fy=0)
    //   apply_force("player", fx=0, fy=-500, offset_x=20, offset_y=0)
    //   apply_force(fx=100, fy=0)      → apply to SELF (NEW)
    // Torque computed as: τ = offset_x × F_y - offset_y × F_x
    //   (cross product dalam 2D)
    case "apply_force": {
      // Detect self-mode: when first arg is missing OR doesn't match any object, default to self.
      const nameOrPath = String(args[0] || "");
      const fx = Number(kwargs.fx ?? kwargs.force_x ?? 0);
      const fy = Number(kwargs.fy ?? kwargs.force_y ?? 0);
      const offsetX = Number(kwargs.offset_x ?? kwargs.offsetX ?? 0);
      const offsetY = Number(kwargs.offset_y ?? kwargs.offsetY ?? 0);
      const hasNamedTarget = nameOrPath !== "" && findObjectByNameAll(ctx, nameOrPath).length > 0;
      const targets = hasNamedTarget
        ? findObjectByNameAll(ctx, nameOrPath)
        : (obj ? [obj] : []);
      for (const target of targets) {
        const rb = target.components?.find((c: any) => c.type === "rigidbody");
        if (!rb || rb.bodyType !== "dynamic") continue;
        const mass = Math.max(0.01, Number(rb.mass ?? 1));
        let vel = ctx.velocities.find((v: any) => v.id === target.id);
        if (!vel) {
          vel = { id: target.id, vx: 0, vy: 0, vrot: 0 };
          ctx.velocities.push(vel);
        }
        // Linear: Δv = F / m × dt. Use the measured simulation delta rather
        // than assuming 60 calls/second; this keeps force frame-rate independent.
        const rawDt = Number(ctx.globals?.delta);
        const dtApprox = Number.isFinite(rawDt) && rawDt > 0
          ? Math.min(rawDt, 1 / 15)
          : 1 / 60;
        vel.vx += (fx / mass) * dtApprox;
        vel.vy += (fy / mass) * dtApprox;
        // Torque: τ = r × F = offset_x × F_y - offset_y × F_x (2D cross product)
        // When offset = (0,0) → τ = 0 (force at center, no rotation).
        if (!rb.freezeRotation && (offsetX !== 0 || offsetY !== 0)) {
          const torque = offsetX * fy - offsetY * fx;
          if (torque !== 0) {
            const coll = target.components?.find((c: any) => c.type === "collision");
            const w = Math.max(5, Number(coll?.width ?? 50));
            const h = Math.max(5, Number(coll?.height ?? w));
            const inertia = Math.max(0.01, mass * (w * w + h * h) / 12);
            vel.vrot = (vel.vrot || 0) + (torque / inertia) * dtApprox;
          }
        }
      }
      return;
    }

    // wheel_joint — SISTEM TAYAR KERETA: sambung tayar ke badan kereta dengan
    // suspensi spring + pilihan motor (Box2D b2WheelJoint, macam WheelCollider
    // enjin-enjin lain). Sambungan dibina pada step fizik seterusnya.
    //   wheel_joint("tire_front", "car", axis_y=1, stiffness=4, damping=0.6)
    //   wheel_joint("car", ...)  → tayar = SELF (skrip pada objek tayar)
    case "wheel_joint": {
      const a0 = String(args[0] ?? "").trim();
      const a1 = String(args[1] ?? "").trim();
      const find0 = a0 ? findObjectByNameAll(ctx, a0) : [];
      const find1 = a1 ? findObjectByNameAll(ctx, a1) : [];
      let wheel: any = null;
      let chassis: any = null;
      if (find0.length > 0 && find1.length > 0) {
        // wheel_joint("tayar", "kereta")
        wheel = find0[0];
        chassis = find1[0];
      } else if (find0.length > 0) {
        // wheel_joint("kereta") → self ialah tayarnya
        wheel = obj;
        chassis = find0[0];
      } else {
        wheel = obj;
        chassis = find1[0] || null;
      }
      if (!wheel || !chassis) {
        reportError(ctx, 'wheel_joint: object not found — use wheel_joint("wheel_name", "car_name")');
        return;
      }
      if (wheel.id === chassis.id) {
        reportWarning(ctx, "wheel_joint: wheel and chassis cannot be the same object");
        return;
      }
      requestWheelJoint(wheel.id, chassis.id, {
        axisX: kwargs.axis_x !== undefined ? Number(kwargs.axis_x) : undefined,
        axisY: kwargs.axis_y !== undefined ? Number(kwargs.axis_y) : undefined,
        stiffness: kwargs.stiffness !== undefined ? Number(kwargs.stiffness) : undefined,
        damping: kwargs.damping !== undefined ? Number(kwargs.damping) : undefined,
        collide: kwargs.collide !== undefined ? Boolean(kwargs.collide) : undefined,
        travel: kwargs.travel !== undefined ? Number(kwargs.travel) : undefined,
        travelMin: kwargs.travel_min !== undefined ? Number(kwargs.travel_min) : undefined,
        travelMax: kwargs.travel_max !== undefined ? Number(kwargs.travel_max) : undefined,
        // v1.5.11 — Move X/Y: wheel_joint("tire", "car", move_x=False, move_y=True,
        //   travel_min=-4, travel_max=12, travel_min_x=-6, travel_max_x=6)
        moveX: kwargs.move_x !== undefined ? Boolean(kwargs.move_x) : undefined,
        moveY: kwargs.move_y !== undefined ? Boolean(kwargs.move_y) : undefined,
        travelMinX: kwargs.travel_min_x !== undefined ? Number(kwargs.travel_min_x) : undefined,
        travelMaxX: kwargs.travel_max_x !== undefined ? Number(kwargs.travel_max_x) : undefined,
      });
      return;
    }

    // set_wheel_motor — pacu tayar yang disambung dengan wheel_joint().
    //   set_wheel_motor(speed=200, max_torque=40)  → SELF (skrip pada tayar)
    //   set_wheel_motor("tire_front", speed=200, max_torque=40)
    //   set_wheel_motor(0, 0)  → bebas (coast)
    // speed = KELAJUAN TANAH SASARAN px/s (positif → kanan); radius roda
    // diambil daripada bentuk fizik tayar sendiri. max_torque = N·m terus.
    case "set_wheel_motor": {
      let wheelTarget: any = obj;
      const a0 = args[0];
      if (typeof a0 === "string" && a0.trim()) {
        const found = findObjectByNameAll(ctx, a0.trim());
        if (found.length > 0) wheelTarget = found[0];
      }
      const speed = kwargs.speed !== undefined
        ? Number(kwargs.speed)
        : (typeof a0 === "number" ? a0 : undefined);
      const maxTorque = kwargs.max_torque !== undefined
        ? Number(kwargs.max_torque)
        : (typeof args[1] === "number" ? args[1] : undefined);
      if (!wheelTarget || !setWheelJointMotor(wheelTarget.id, speed, maxTorque)) {
        reportWarning(ctx, `set_wheel_motor: no wheel_joint on "${wheelTarget?.name || "object"}" — call wheel_joint("wheel_name", "car_name") first`);
      }
      return;
    }

    // set_wheel_limits — kawal RUNTIME had luncur suspensi min/max (px
    // sepanjang paksi). Perlu wheel_joint() dahulu (sama seperti
    // set_wheel_motor).
    //   set_wheel_limits(min=-4, max=12)              → SELF (skrip pada tayar)
    //   set_wheel_limits("tire_front", min=-4, max=12)
    case "set_wheel_limits": {
      let wheelTarget: any = obj;
      const a0 = args[0];
      if (typeof a0 === "string" && a0.trim()) {
        const found = findObjectByNameAll(ctx, a0.trim());
        if (found.length > 0) wheelTarget = found[0];
      }
      const minV = kwargs.min !== undefined ? Number(kwargs.min) : (typeof args[1] === "number" ? args[1] : undefined);
      const maxV = kwargs.max !== undefined ? Number(kwargs.max) : (typeof args[2] === "number" ? args[2] : undefined);
      // v1.5.11: min_x / max_x = had paksi X (bila Move X ON).
      const minXV = kwargs.min_x !== undefined ? Number(kwargs.min_x) : undefined;
      const maxXV = kwargs.max_x !== undefined ? Number(kwargs.max_x) : undefined;
      if (!wheelTarget || !setWheelJointLimits(wheelTarget.id, minV, maxV, minXV, maxXV)) {
        reportWarning(ctx, `set_wheel_limits: no wheel_joint on "${wheelTarget?.name || "object"}" — call wheel_joint("wheel_name", "car_name") first`);
      }
      return;
    }

    // set_stretch("Node.player.sprite", true) — toggle stretch image
    // Path format: "object_name" atau "object.component" atau "object.object.component"
    // set_stretch(true)                 → SET on SELF (NEW)
    case "set_stretch": {
      let nameOrPath: string;
      let stretch: boolean;
      if (args.length >= 1 && typeof args[0] === "boolean") {
        // set_stretch(true) → self
        nameOrPath = "";
        stretch = Boolean(args[0]);
      } else {
        nameOrPath = String(args[0] || "");
        stretch = Boolean(args[1]);
      }
      const hasNamedTarget = nameOrPath !== "" && findObjectByNameAll(ctx, nameOrPath).length > 0;
      const targets = hasNamedTarget
        ? findObjectByNameAll(ctx, nameOrPath)
        : (obj ? [obj] : []);
      for (const target of targets) {
        const sprite = target.components?.find((c: any) => c.type === "sprite");
        if (sprite) sprite.stretch = stretch;
      }
      return;
    }

    // set_collision("Node.player", "box", width=50, height=50)
    // set_collision("box", width=50, height=50)   → SET on SELF (NEW)
    // set_collision(width=50, height=50)          → SET on SELF with default type "box" (NEW)
    case "set_collision": {
      const knownCollTypes = new Set(["box", "circle", "polygon", "rect", "square"]);
      let nameOrPath: string;
      let collType: string;
      // Disambiguate: if first arg is a known collision type AND no object
      // with that name exists, treat as self-set with that type.
      const arg0Str = String(args[0] || "");
      if (arg0Str && knownCollTypes.has(arg0Str.toLowerCase()) &&
          findObjectByNameAll(ctx, arg0Str).length === 0) {
        // set_collision("box", width=50) → self with type "box"
        nameOrPath = "";
        collType = arg0Str;
      } else {
        nameOrPath = arg0Str;
        collType = String(args[1] || "box");
      }
      const width = kwargs.width !== undefined ? Number(kwargs.width) : undefined;
      const height = kwargs.height !== undefined ? Number(kwargs.height) : undefined;
      const offsetX = kwargs.offsetX !== undefined ? Number(kwargs.offsetX) : undefined;
      const offsetY = kwargs.offsetY !== undefined ? Number(kwargs.offsetY) : undefined;
      const hasNamedTarget = nameOrPath !== "" && findObjectByNameAll(ctx, nameOrPath).length > 0;
      const targets = hasNamedTarget
        ? findObjectByNameAll(ctx, nameOrPath)
        : (obj ? [obj] : []);
      for (const target of targets) {
        let coll = target.components?.find((c: any) => c.type === "collision");
        if (!coll) {
          // Auto-create collision component kalau tak wujud
          coll = {
            type: "collision",
            id: `coll_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
            collisionType: collType,
            offsetX: 0,
            offsetY: 0,
            width: width || Math.abs(target.transform?.sX || 50),
            height: height || Math.abs(target.transform?.sY || 50),
            points: [],
          };
          target.components = [...(target.components || []), coll];
        } else {
          if (collType) coll.collisionType = collType;
          if (width !== undefined) coll.width = width;
          if (height !== undefined) coll.height = height;
          if (offsetX !== undefined) coll.offsetX = offsetX;
          if (offsetY !== undefined) coll.offsetY = offsetY;
        }
      }
      return;
    }

    // set_collision_layer("Node.player", layer=1, mask=3) — COLLISION
    // LAYER/MASK runtime (v1.5.9, pola Godot). layer = nombor lapisan 1–32
    // objek BERADA; mask = bitmask lapisan yang DILANGGAR (3 = layer 1+2,
    // 65535 = semua). Berkesan untuk box / circle / polygon. Boleh juga
    // set satu sahaja: set_collision_layer("player", layer=2).
    //   set_collision_layer(layer=2, mask=65535)  → SELF
    case "set_collision_layer": {
      let nameOrPath: string = "";
      const a0 = args[0];
      if (typeof a0 === "string" && a0.trim()) nameOrPath = a0.trim();
      const layerV = kwargs.layer !== undefined ? Number(kwargs.layer) : undefined;
      const maskV = kwargs.mask !== undefined ? Number(kwargs.mask) : undefined;
      if (layerV === undefined && maskV === undefined) {
        reportWarning(ctx, "set_collision_layer: nothing to set — use layer= and/or mask= (e.g. set_collision_layer(\"player\", layer=1, mask=3))");
        return;
      }
      if (layerV !== undefined && (layerV < 1 || layerV > 32 || Math.round(layerV) !== layerV)) {
        reportWarning(ctx, `set_collision_layer: layer must be a whole number 1-32 (got ${layerV})`);
        return;
      }
      if (maskV !== undefined && (maskV < 0 || maskV > 65535)) {
        reportWarning(ctx, `set_collision_layer: mask must be 0-65535 (sum of 2^(layer-1); got ${maskV})`);
        return;
      }
      const hasNamedTarget = nameOrPath !== "" && findObjectByNameAll(ctx, nameOrPath).length > 0;
      const targets = hasNamedTarget
        ? findObjectByNameAll(ctx, nameOrPath)
        : (obj ? [obj] : []);
      if (targets.length === 0) {
        reportError(ctx, `set_collision_layer: object not found — use set_collision_layer("object_name", layer=1, mask=3)`);
        return;
      }
      for (const target of targets) {
        let coll = target.components?.find((c: any) => c.type === "collision");
        if (!coll) {
          // Auto-create collision component (pattern set_collision) supaya
          // objek tanpa collider pun boleh diberi layer sebelum langgar.
          coll = {
            type: "collision",
            id: `coll_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
            collisionType: "box",
            offsetX: 0,
            offsetY: 0,
            width: Math.abs(target.transform?.sX || 50),
            height: Math.abs(target.transform?.sY || 50),
            points: [],
          };
          target.components = [...(target.components || []), coll];
        }
        if (layerV !== undefined) coll.layer = Math.round(layerV);
        if (maskV !== undefined) coll.mask = Math.round(maskV);
      }
      return;
    }

    // set_property("Node.player", "transform.x", 100)
    // — set property mana-mana object menggunakan dot path.
    // Contoh: set_property("player", "transform.x", 100)
    //         set_property("player", "components.0.color", "#ff0000")
    //         set_property("player.sprite", "stretch", true)
    case "set_property": {
      const nameOrPath = String(args[0] || "");
      const propPath = String(args[1] || "");
      const value = args[2];
      // VALIDATION (v2.0.14): typo pada path kumpulan dikenali → amaran + sekat
      // (dahulu: senyap cipta data sampah macam obj.collsion).
      if (!validatePropertyPath(ctx, propPath, name)) return;
      const targets = findObjectByNameAll(ctx, nameOrPath);
      for (const target of targets) {
        // Traverse propPath: "transform.x" → target.transform.x = value
        const parts = propPath.split(".");
        let current: any = target;
        for (let i = 0; i < parts.length - 1; i++) {
          if (current[parts[i]] === undefined) current[parts[i]] = {};
          current = current[parts[i]];
        }
        if (parts.length > 0) {
          current[parts[parts.length - 1]] = value;
        }
      }
      return;
    }

    // get_property("Node.player", "transform.x") — get property mana-mana object.
    // Boleh juga guna expression: Node.player.transform.x (auto-resolved)
    case "get_property": {
      const nameOrPath = String(args[0] || "");
      const propPath = String(args[1] || "");
      // VALIDATION (v2.0.14): path typo pada kumpulan dikenali → amaran.
      if (!validatePropertyPath(ctx, propPath, name)) return null;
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

    case "set_text": {
      if (!obj) return;
      const textComp = obj.components?.find((c: any) => c.type === "text");
      if (textComp) {
        textComp.text = String(args[0]);
        // A direct runtime write intentionally overrides an inspector i18 key.
        delete textComp.translationKey;
      }
      return;
    }
    case "set_text_obj": {
      // Set text on OTHER object(s) by name. SEMUA objek nama sama akan kena.
      const arg0 = args[0];
      const names: string[] = Array.isArray(arg0) ? arg0.map(String) : [String(arg0 || "")];
      const textVal = String(args[1] ?? "");
      for (const targetName of names) {
        const targets = findObjectByNameAll(ctx, targetName);
        for (const target of targets) {
          const textComp = target.components?.find((c: any) => c.type === "text");
          if (textComp) {
            textComp.text = textVal;
            delete textComp.translationKey;
          }
        }
      }
      return;
    }
    case "set_text_obj_by_id": {
      // Set text on OTHER object(s) by ID. ID unik.
      const arg0 = args[0];
      const ids: string[] = Array.isArray(arg0) ? arg0.map(String) : [String(arg0 || "")];
      const textVal = String(args[1] ?? "");
      for (const targetId of ids) {
        const target = findObjectById(ctx, targetId);
        if (!target) continue;
        const textComp = target.components?.find((c: any) => c.type === "text");
        if (textComp) {
          textComp.text = textVal;
          delete textComp.translationKey;
        }
      }
      return;
    }
    case "text_write":
    case "typewriter":
    case "typewriter_obj": {
      // Enhanced Godot/TMPro-style typewriter (v2.0.0):
      //   text_write("Hello [wave]World[/wave]!", cps=35, effect="fade_char", sound="blip")
      //   text_write("Dialog", "Hello!", cps=35, effect="pop", pause_punct=True)
      //   typewriter("Hello", 2.0, type="char"|"fade_char"|"pop"|"word"|"line"|"scramble"|"glitch"|"reverse"|"fade"|"erase")
      //   typewriter_obj("Dialog", "Hello", 2.0, ...)
      let targets: any[] = [];
      let fullText = "";
      let durationArg: number | undefined = undefined;

      let explicitTargetName = "";
      if (name === "typewriter_obj") {
        explicitTargetName = String(args[0] || "").trim();
        targets = explicitTargetName ? findObjectByNameAll(ctx, explicitTargetName) : [];
        fullText = String(args[1] ?? "");
        if (args[2] !== undefined) durationArg = Number(args[2]);
      } else if (name === "text_write") {
        // Two-string form: text_write("Dialog", "Hello...") targets that named object.
        // Single-string form: text_write("Hello...") types on SELF (ideal when
        // the script is attached directly to a child Text object).
        if (args.length >= 2 && typeof args[0] === "string" && typeof args[1] === "string") {
          explicitTargetName = args[0].trim();
          targets = explicitTargetName ? findObjectByNameAll(ctx, explicitTargetName) : [];
          fullText = args[1];
          if (args[2] !== undefined) durationArg = Number(args[2]);
        } else {
          targets = obj ? [obj] : [];
          fullText = String(args[0] ?? "");
          if (args[1] !== undefined) durationArg = Number(args[1]);
        }
      } else {
        targets = obj ? [obj] : [];
        fullText = String(args[0] ?? "");
        if (args[1] !== undefined) durationArg = Number(args[1]);
      }
      // Common beginner workflow: attach this script to a CHILD Text object,
      // then paste the guide's text_write("Dialog", ...) sample without renaming
n      // the object to exactly "Dialog". Do not fail silently — if the explicit
      // name is not found, fall back to SELF when it has Text. The script host
      // then types into its own Text component and gives a clear warning.
      const selfHasText = !!obj?.components?.some((c: any) => c.type === "text");
      const targetsHaveText = targets.some((target: any) => target.components?.some((c: any) => c.type === "text"));
      if ((!targets.length || !targetsHaveText) && selfHasText) {
        // A child Text script is the natural beginner setup. If the example's
        // placeholder target name ("Dialog") does not exactly match the
        // Hierarchy object name, write to SELF instead of silently doing nothing.
        if (explicitTargetName) {
          reportWarning(ctx, `text_write: target "${explicitTargetName}" was not found or has no Text component; writing to this object's Text component instead. Use text_write("message", ...) for self, or pass the exact Text object name.`);
        }
        targets = [obj];
      } else if (!targets.length) {
        reportWarning(ctx, `${name}: no Text target found. Use text_write("message", ...) on a Text object, or pass the exact Text object name.`);
        return;
      }

      const rawType = String(kwargs.effect ?? kwargs.type ?? kwargs.mode ?? "char").toLowerCase().trim();
      const validTypes = new Set(["char", "fade_char", "pop", "word", "line", "scramble", "glitch", "reverse", "fade", "erase"]);
      const twType = validTypes.has(rawType) ? rawType : "char";

      const cps = kwargs.cps !== undefined ? Math.max(1, Number(kwargs.cps)) : (name === "text_write" && durationArg === undefined && kwargs.duration === undefined ? 35 : 0);
      const duration = Math.max(0.05, Number(kwargs.duration ?? durationArg ?? 1));
      const durationMs = duration * 1000;
      const plainLen = Math.max(1, parseRichText(fullText, true).chars.length);
      const interval = cps > 0 ? (1000 / cps) : (durationMs / plainLen);
      const now = performance.now();
      const startDelay = Math.max(0, Number(kwargs.start_delay ?? 0)) * 1000;
      const blink = Math.max(0, Number(kwargs.blink ?? 0.5));
      const defaultCursor = (twType === "fade" || twType === "scramble" || twType === "fade_char" || twType === "pop") ? "" : "|";
      const cursor = kwargs.cursor !== undefined ? String(kwargs.cursor) : defaultCursor;
      const onComplete = kwargs.on_complete !== undefined ? String(kwargs.on_complete) : "";
      const pausePunct = kwargs.pause_punct !== undefined ? Boolean(kwargs.pause_punct) : false;
      const loop = kwargs.loop !== undefined ? Boolean(kwargs.loop) : false;
      const loopDelayMs = Math.max(0, Number(kwargs.loop_delay ?? 1)) * 1000;
      const sound = kwargs.sound !== undefined ? String(kwargs.sound).trim() : "";
      const soundEvery = Math.max(1, Math.round(Number(kwargs.sound_every ?? 1)));

      for (const target of targets) {
        const textComp = target.components?.find((c: any) => c.type === "text");
        if (!textComp) {
          reportWarning(ctx, `${name}: target "${target.name || target.id}" has no Text component. Add Text in Properties or use a Text object.`);
          continue;
        }
        delete textComp.translationKey;
        if (!ctx.typewriters) ctx.typewriters = {};
        const targetOpacity = typeof textComp.opacity === "number" ? textComp.opacity : 1;
        ctx.typewriters[target.id] = {
          fullText,
          type: twType,
          durationMs,
          cps: cps > 0 ? cps : undefined,
          targetOpacity,
          sound: sound || undefined,
          soundEvery,
          _soundCounter: 0,
          charIndex: 0,
          nextRevealAt: now + interval + startDelay,
          interval,
          done: false,
          cursor,
          blink,
          onComplete,
          pausePunct,
          loop,
          loopDelayMs,
          startedAt: now,
          startDelay,
          cursorVisible: true,
          completeSignaled: false,
          nextBlinkToggle: now + blink * 1000,
        };
        // Pre-layout full text immediately — zero center-jumping or mid-word line-wrap jumps!
        textComp.text = fullText;
        textComp._twDisplayOverride = undefined;
        textComp._twVisibleStart = twType === "reverse" ? plainLen : 0;
        textComp._twEffect = twType === "fade_char" || twType === "pop" ? twType : null;
        textComp._twCursor = cursor;
        textComp._twCursorVisible = true;
        if (twType === "fade") {
          textComp.visibleChars = -1;
          textComp.opacity = 0;
        } else if (twType === "erase" || twType === "reverse") {
          textComp.visibleChars = plainLen;
        } else {
          textComp.visibleChars = 0;
        }
      }
      return;
    }
    case "set_text_visible": {
      // Godot-style visible_characters / visible_ratio control:
      //   set_text_visible(chars=10)              → self
      //   set_text_visible(ratio=0.5)             → self
      //   set_text_visible("Dialog", chars=10)    → target object
      //   set_text_visible("Dialog", ratio=0.5)   → target object
      //   set_text_visible(-1)                    → show all on self
      let targets: any[] = [];
      let charsArg: number | undefined = kwargs.chars !== undefined ? Number(kwargs.chars) : undefined;
      let ratioArg: number | undefined = kwargs.ratio !== undefined ? Number(kwargs.ratio) : undefined;
      if (typeof args[0] === "string") {
        targets = findObjectByNameAll(ctx, args[0].trim());
        if (args[1] !== undefined && charsArg === undefined && ratioArg === undefined) charsArg = Number(args[1]);
      } else {
        targets = obj ? [obj] : [];
        if (args[0] !== undefined && charsArg === undefined && ratioArg === undefined) charsArg = Number(args[0]);
      }
      for (const target of targets) {
        const textComp = target.components?.find((c: any) => c.type === "text");
        if (!textComp) continue;
        textComp._twDisplayOverride = undefined;
        textComp._twVisibleStart = 0;
        if (ratioArg !== undefined && Number.isFinite(ratioArg)) {
          const total = parseRichText(String(textComp.text ?? ""), textComp.bbcode !== false).chars.length;
          const clamped = Math.max(0, Math.min(1, ratioArg));
          textComp.visibleChars = clamped >= 1 ? -1 : Math.round(total * clamped);
        } else if (charsArg !== undefined && Number.isFinite(charsArg)) {
          textComp.visibleChars = charsArg < 0 ? -1 : Math.floor(charsArg);
        }
      }
      return;
    }
    case "set_text_align": {
      // Set text alignment on SELF: "left", "center", "right"
      if (!obj) return;
      const textComp = obj.components?.find((c: any) => c.type === "text");
      if (textComp) textComp.align = String(args[0] || "center");
      return;
    }
    case "set_text_align_obj": {
      // Set text alignment on OTHER object(s) by name.
      const targetName = String(args[0] || "");
      const alignVal = String(args[1] || "center");
      const targets = findObjectByNameAll(ctx, targetName);
      for (const target of targets) {
        const textComp = target.components?.find((c: any) => c.type === "text");
        if (textComp) textComp.align = alignVal;
      }
      return;
    }
    case "set_text_color": {
      // Set text color on SELF.
      if (!obj) return;
      const textComp = obj.components?.find((c: any) => c.type === "text");
      if (textComp) textComp.color = String(args[0] || "#ffffff");
      return;
    }
    case "set_text_color_obj": {
      // Set text color on OTHER object(s) by name.
      const targetName = String(args[0] || "");
      const colorVal = String(args[1] || "#ffffff");
      const targets = findObjectByNameAll(ctx, targetName);
      for (const target of targets) {
        const textComp = target.components?.find((c: any) => c.type === "text");
        if (textComp) textComp.color = colorVal;
      }
      return;
    }
    case "set_text_font": {
      // Set font family on SELF.
      if (!obj) return;
      const textComp = obj.components?.find((c: any) => c.type === "text");
      if (textComp) textComp.fontFamily = String(args[0] || "Arial");
      return;
    }
    case "set_text_font_obj": {
      // Set font family on OTHER object(s) by name.
      const targetName = String(args[0] || "");
      const fontVal = String(args[1] || "Arial");
      const targets = findObjectByNameAll(ctx, targetName);
      for (const target of targets) {
        const textComp = target.components?.find((c: any) => c.type === "text");
        if (textComp) textComp.fontFamily = fontVal;
      }
      return;
    }
    case "set_text_size": {
      // Set font size on SELF.
      if (!obj) return;
      const textComp = obj.components?.find((c: any) => c.type === "text");
      if (textComp) textComp.fontSize = Math.max(1, Number(args[0] || 16));
      return;
    }
    case "set_text_size_obj": {
      // Set font size on OTHER object(s) by name.
      const targetName = String(args[0] || "");
      const sizeVal = Math.max(1, Number(args[1] || 16));
      const targets = findObjectByNameAll(ctx, targetName);
      for (const target of targets) {
        const textComp = target.components?.find((c: any) => c.type === "text");
        if (textComp) textComp.fontSize = sizeVal;
      }
      return;
    }
    case "set_text_opacity": {
      // Set text opacity on SELF. Independent from object opacity.
      // Value clamped to [0..1]. If object opacity is 0, text is also 0 (combined).
      if (!obj) return;
      const textComp = obj.components?.find((c: any) => c.type === "text");
      if (textComp) {
        const v = Number(args[0]);
        textComp.opacity = isNaN(v) ? 1 : Math.max(0, Math.min(1, v));
      }
      return;
    }
    case "set_text_opacity_obj": {
      // Set text opacity on OTHER object(s) by name.
      const targetName = String(args[0] || "");
      const opacityVal = Math.max(0, Math.min(1, Number(args[1] ?? 1)));
      const targets = findObjectByNameAll(ctx, targetName);
      for (const target of targets) {
        const textComp = target.components?.find((c: any) => c.type === "text");
        if (textComp) textComp.opacity = opacityVal;
      }
      return;
    }
    case "style_text": {
      // Convenience: set SEMUA text styling dalam satu call.
      // style_text(color="#ff0000", size=24, align="left", font="Arial", shadow=true, opacity=0.8)
      // Kalau param tak diberi, kekal nilai lama (tak reset).
      if (!obj) return;
      const textComp = obj.components?.find((c: any) => c.type === "text");
      if (!textComp) return;
      if (kwargs.color !== undefined) textComp.color = String(kwargs.color);
      if (kwargs.size !== undefined) textComp.fontSize = Math.max(1, Number(kwargs.size));
      if (kwargs.align !== undefined) textComp.align = String(kwargs.align);
      if (kwargs.font !== undefined) textComp.fontFamily = String(kwargs.font);
      if (kwargs.shadow !== undefined) textComp.shadow = Boolean(kwargs.shadow);
      if (kwargs.outline !== undefined) textComp.outlineWidth = Number(kwargs.outline);
      if (kwargs.outline_color !== undefined) textComp.outlineColor = String(kwargs.outline_color);
      if (kwargs.opacity !== undefined) {
        const op = Number(kwargs.opacity);
        textComp.opacity = isNaN(op) ? 1 : Math.max(0, Math.min(1, op));
      }
      return;
    }
    case "style_text_obj": {
      // style_text_obj("hp_bar", color="#ff0000", size=32, align="right", opacity=0.5)
      // SEMUA objek nama sama akan kena style.
      const targetName = String(args[0] || "");
      const targets = findObjectByNameAll(ctx, targetName);
      for (const target of targets) {
        const textComp = target.components?.find((c: any) => c.type === "text");
        if (!textComp) continue;
        if (kwargs.color !== undefined) textComp.color = String(kwargs.color);
        if (kwargs.size !== undefined) textComp.fontSize = Math.max(1, Number(kwargs.size));
        if (kwargs.align !== undefined) textComp.align = String(kwargs.align);
        if (kwargs.font !== undefined) textComp.fontFamily = String(kwargs.font);
        if (kwargs.shadow !== undefined) textComp.shadow = Boolean(kwargs.shadow);
        if (kwargs.outline !== undefined) textComp.outlineWidth = Number(kwargs.outline);
        if (kwargs.outline_color !== undefined) textComp.outlineColor = String(kwargs.outline_color);
        if (kwargs.opacity !== undefined) {
          const op = Number(kwargs.opacity);
          textComp.opacity = isNaN(op) ? 1 : Math.max(0, Math.min(1, op));
        }
      }
      return;
    }
    case "text_pause":
    case "pause_typewriter": {
      const targetName = args[0] !== undefined ? String(args[0]) : "";
      const targetIds = targetName
        ? findObjectByNameAll(ctx, targetName).map((o: any) => o.id)
        : [ctx.objId];
      if (!ctx.typewriters) return;
      for (const tid of targetIds) {
        const tw = ctx.typewriters[tid];
        if (tw && !tw.done) {
          tw._paused = true;
          tw._pauseStart = performance.now();
        }
      }
      return;
    }
    case "text_resume":
    case "resume_typewriter": {
      const targetName = args[0] !== undefined ? String(args[0]) : "";
      const targetIds = targetName
        ? findObjectByNameAll(ctx, targetName).map((o: any) => o.id)
        : [ctx.objId];
      if (!ctx.typewriters) return;
      for (const tid of targetIds) {
        const tw = ctx.typewriters[tid];
        if (tw && tw._paused) {
          const pauseDur = performance.now() - (tw._pauseStart || 0);
          tw.nextRevealAt += pauseDur;
          tw._paused = false;
          tw._pauseStart = 0;
        }
      }
      return;
    }
    case "text_skip":
    case "stop_typewriter": {
      // Finish typewriter immediately and reveal full text.
      const targetName = args[0] !== undefined ? String(args[0]) : "";
      const targetIds = targetName
        ? findObjectByNameAll(ctx, targetName).map((o: any) => o.id)
        : [ctx.objId];
      if (!ctx.typewriters) return;
      for (const tid of targetIds) {
        const tw = ctx.typewriters[tid];
        if (tw) {
          tw.done = true;
          tw.charIndex = tw._stepEnds ? tw._stepEnds.length : tw.fullText.length;
          if (tw.onComplete && !tw.completeSignaled) {
            tw.completeSignaled = true;
            ctx.globals[String(tw.onComplete).replace(/^g\./, "")] = true;
          }
          const targetObj = findObjectById(ctx, tid);
          if (targetObj) {
            const textComp = targetObj.components?.find((c: any) => c.type === "text");
            if (textComp) {
              textComp.text = tw.fullText;
              textComp.visibleChars = tw.type === "erase" ? 0 : -1;
              textComp._twVisibleStart = 0;
              textComp._twDisplayOverride = undefined;
              textComp._twEffect = null;
              textComp._twCursor = "";
              if (tw.type === "fade" && typeof tw.targetOpacity === "number") textComp.opacity = tw.targetOpacity;
            }
          }
        }
      }
      return;
    }
    case "is_text_writing": {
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
    // ============================================================
    // COMPONENT PROPERTY FAMILIES (v2.0.14) — gaya transform().
    //   sprite(color="#f00", image="hero.png", tint="#8cf", tile=True)
    //   sprite_obj("player", color="#f00")
    //   rigidbody(mass=2, gravity=1, bodyType="dynamic")
    //   collision(shape="box", width=50)   / collision_obj("player", "box", width=50)
    //   text(value="Hello", size=24, align="center")  / text_obj("label", ...)
    //   animation(clip="walk", autoplay=True, loop=True, speed=2)
    // Semua kwargs diproses applyGroupKwargs dari registry skema — property
    // baharu pada component masa depan automatik boleh dikawal melalui kod.
    // Component tak wujud? Dicipta automatik (macam set_text/set_rigidbody).
    // Fungsi lama (set_sprite, style_text, set_rigidbody, set_collision,
    // set_text, play_anim) KEKAL dan tidak diubah.
    // ============================================================
    case "sprite":
    case "sprite_obj": {
      const isObjVariant = name === "sprite_obj";
      let targetObjs: any[] = [];
      let imageArg: string | undefined;
      if (isObjVariant) {
        const targetName = String(args[0] ?? "").trim();
        targetObjs = targetName ? findObjectByNameAll(ctx, targetName) : (obj ? [obj] : []);
        if (targetName && targetObjs.length === 0) {
          reportWarning(ctx, `sprite_obj: object "${targetName}" not found.`);
          return;
        }
        if (args[1] !== undefined) imageArg = String(args[1]);
      } else if (args.length >= 2 && typeof args[0] === "string" && typeof args[1] === "string") {
        // sprite("enemy", "hero_hit.png") — target + image
        const found = findObjectByNameAll(ctx, String(args[0]).trim());
        if (found.length > 0) {
          targetObjs = found;
          imageArg = String(args[1]);
        } else {
          targetObjs = obj ? [obj] : [];
          imageArg = String(args[0]);
        }
      } else {
        targetObjs = obj ? [obj] : [];
        if (args[0] !== undefined && typeof args[0] === "string") imageArg = String(args[0]);
      }
      if (kwargs.image !== undefined) imageArg = String(kwargs.image);
      else if (kwargs.asset !== undefined) imageArg = String(kwargs.asset);
      let resolvedUrl: string | null | undefined = undefined;
      if (imageArg !== undefined) resolvedUrl = resolveSpriteAssetUrl(ctx, imageArg, name);
      const restKwargs = { ...kwargs };
      delete restKwargs.image;
      delete restKwargs.asset;
      for (const target of targetObjs) {
        const comp = ensureComponent(target, "sprite");
        if (resolvedUrl !== undefined && resolvedUrl !== null) {
          comp.assetUrl = resolvedUrl;
          comp.frameRect = null; // clear any previous sprite-sheet crop
        }
        applyGroupKwargs(ctx, "sprite", comp, restKwargs, name);
      }
      return;
    }
    case "rigidbody":
    case "rigidbody_obj": {
      let targets: any[];
      if (name === "rigidbody_obj") {
        const targetName = String(args[0] ?? "").trim();
        targets = targetName ? findObjectByNameAll(ctx, targetName) : (obj ? [obj] : []);
        if (targetName && targets.length === 0) {
          reportWarning(ctx, `rigidbody_obj: object "${targetName}" not found.`);
          return;
        }
      } else if (args.length >= 1 && typeof args[0] === "string" && findObjectByNameAll(ctx, String(args[0])).length > 0) {
        // rigidbody("player", mass=2) — target dgn nama
        targets = findObjectByNameAll(ctx, String(args[0]));
      } else {
        targets = obj ? [obj] : [];
      }
      for (const target of targets) {
        const comp = ensureComponent(target, "rigidbody");
        applyGroupKwargs(ctx, "rigidbody", comp, kwargs, name);
      }
      return;
    }
  }
  return CALL_UNHANDLED;
}
