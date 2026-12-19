/*
 * scriptEngineCall — execCall hub: arg eval, script-only child redirect,
 * pseudo-calls, user functions, delegation to registry case groups, default evalAst.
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

import { execCallCasesA } from "./scriptEngineCallCasesA";
import { execCallCasesB } from "./scriptEngineCallCasesB";
import { execCallCasesC } from "./scriptEngineCallCasesC";

export function execCall(call: Extract<Expr, { kind: "call" }>, ctx: Ctx, preEvalArgs?: any[], preEvalKwargs?: Record<string, any>): any {
  const name = call.name;
  // Support pre-evaluated args (from bytecode VM) — skip AST evaluation.
  const args = preEvalArgs !== undefined ? preEvalArgs : call.args.map((arg, index) =>
    evalCallArgument(name, index, arg, ctx),
  );
  const kwargs: Record<string, any> = preEvalKwargs !== undefined ? preEvalKwargs : (() => {
    const kw: Record<string, any> = {};
    for (const k in call.kwargs) kw[k] = evalAst(call.kwargs[k], ctx);
    return kw;
  })();

  // === SCRIPT-ONLY CHILD REDIRECT (CRITICAL FIX) ===
  // Bila user tambah "Script Object" dari editor (createScriptObject),
  // ia cipta ROOT/CHILD OBJECT baru dengan hanya component script (tiada
  // sprite/rigidbody/collision). User expect script ni "attached" kepada
  // parent, jadi `velocity(vx=200)` patut gerakkan parent, bukan script-only
  // child yang tak ada visual. Tanpa redirect ni:
  //   - velocity(vx=200) gerakkan invisible script-only child → user nampak
  //     "tak bergerak" padahal bergerak tapi tak nampak
  //   - on collision_enter(...) fires on script-only child (yang tak ada
  //     collision component) → tak pernah detect
  //   - get_position_x() returns script-only child's (0,0) → salah
  //
  // Fix: kalau obj adalah script-only child (ada parentId DAN semua components
  // adalah script), locally redirect `obj` kepada PARENT untuk self-context
  // API calls (velocity, position, scale, rotation, opacity, color, text,
  // transform, get_position_x, get_velocity_x, dll.).
  //
  // CRITICAL: kita TIDAK mutate ctx.objId — supaya `self` keyword (PUSH_SELF
  // in bytecode) masih rujuk kepada script-only child sendiri. Ini penting
  // untuk widget scripts yang baca `self.props.hp` — props disimpan pada
  // script-only child, bukan parent.
  //
  // CRITICAL: GUNAKAN findObjectById (RECURSIVE tree walk) supaya nested
  // children (e.g. objek_jatuh di bawah Node 1) boleh dijumpai. Sebelum ni
  // ctx.objects.find() cuma check ROOT objects — bila ctx.objId adalah nested
  // child, find return undefined → semua self-context APIs silent fail.
  let obj = findObjectById(ctx, ctx.objId || "");
  if (obj && isScriptOnlyObject(obj) && obj.parentId) {
    const parent = findObjectByIdInTree(ctx.objects || [], obj.parentId);
    if (parent) {
      obj = parent;
    }
  }

  // === POSTFIX PSEUDO-CALLS — shared with the tree-walker (evalAst). ===
  // FIX (BYTECODE PARITY BUG — critical): the bytecode VM delegates EVERY
  // CALL_BUILTIN here. Without this block, `arr.append(x)`, `dict.get(k)`,
  // `s.upper()`, and slices `arr[0:2]` silently returned undefined in
  // bytecode mode (editor preview + exported games).
  const pseudo = execPostfixPseudoCall(name, args, kwargs, ctx);
  if (pseudo.handled) return pseudo.value;

  // User-defined function call as statement
  if (ctx.functions[name]) {
    return evalAst(call, ctx);
  }

  // v2.0.14 SPLIT: giant switch delegated to registry case groups.
  const __ra = execCallCasesA(name, args, kwargs, ctx, obj, call);
  if (__ra !== CALL_UNHANDLED) return __ra;
  const __rb = execCallCasesB(name, args, kwargs, ctx, obj, call);
  if (__rb !== CALL_UNHANDLED) return __rb;
  const __rc = execCallCasesC(name, args, kwargs, ctx, obj, call);
  if (__rc !== CALL_UNHANDLED) return __rc;
  // default (moved verbatim from the original switch):
      // Try expression-level call (math functions, user functions, etc.)
      evalAst(call, ctx);
      return;
}
