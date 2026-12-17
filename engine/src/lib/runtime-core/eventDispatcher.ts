/**
 * `executeEvent` — shell-agnostic event dispatcher.
 *
 * Replaces the editor's `executeScripts` (useScriptRunner.ts) and the
 * runtime's `executeEvent` (entry.ts) with a SINGLE function. Given a
 * fully-built `RuntimeState`, a program cache, and host services, it:
 *
 *   1. Iterates matching objects (filtered by `targetObjectId`).
 *   2. For each script component (useCode !== false), compiles once
 *      and caches in the program cache.
 *   3. Builds a script `ctx` via `buildScriptContext`.
 *   4. Calls `runBytecodeEvent`, with `runEvent` tree-walker fallback.
 *   5. Yields (from `wait()` etc.) push onto a shared `scriptTasks`.
 *   6. After all objects fired, calls `processCreatedObjects()` and
 *      `applyPendingScene()` — the same lifecycle the editor uses.
 *
 * The `dispatchPostHooks` callback groups the lifecycle calls so this
 * module doesn't depend on other runtime-core modules (and so a host
 * can override them — e.g. for tests).
 */
import { execBuiltinCall, runEvent } from "../scriptEngine";
import { runBytecodeEvent, type BytecodeYield } from "../bytecode";
import { flatten } from "./helpers";
import { buildScriptContext, resolveEventArg } from "./context";
export { buildScriptContext, resolveEventArg } from "./context";
import type { CachedProgram } from "./programCache";
import { getOrCompileProgram } from "./programCache";
import type { RuntimeServices, RuntimeState } from "./types";

export interface DispatchPostHooks {
  /** Fire `event_load` on any objects that were created during this
   * dispatch via `create_object` builtin. */
  processCreatedObjects: () => void;
  /** Run pending `load_scene` if requested. */
  applyPendingScene: () => void;
  /** Hook for logging — host-mutable so we can swap in the editor's
   * "log to debug console" service. */
  log?: (msg: string, level?: "log" | "error") => void;
}

export interface DispatchCtxAssets {
  assets: any[];
  animationClips: any[];
  scenes: Array<{ id: string; name: string }>;
}

/**
 * Hosts (RuntimeCore instance) supply a callback for pushing bytecode
 * yields onto the shared queue; the runtime script-task processor will
 * resume them on the next frame.
 */
export type YieldSink = (yields: BytecodeYield[]) => void;

/**
 * Public dispatcher. Pure-ish: no DOM, no React; depends only on
 * `RuntimeState`, `RuntimeServices`, the program cache, and the host's
 * post-event hooks.
 */
export function executeEventDispatch(
  state: RuntimeState,
  programCache: Map<string, CachedProgram>,
  services: RuntimeServices,
  ctxAssets: DispatchCtxAssets,
  scriptTasks: BytecodeYield[],
  postHooks: DispatchPostHooks,
  pushYields: YieldSink,
  eventType: string,
  targetName?: string,
  targetObjectId?: string
): void {
  // === SCRIPT-ONLY CHILDREN INCLUSION (CRITICAL FIX) ===
  // Bila collision fires pada parent (e.g. objek_jatuh), kena juga fire
  // scripts pada SCRIPT-ONLY CHILDREN yang ada di bawah parent tu. Sebab
  // user selalu tambah "Script Object" sebagai child (bukan component pada
  // parent). Tanpa inclusion ni, script pada child takkan fire langsung
  // bila parent kena collision/touch.
  //
  // Contoh bug yang fixed:
  //   Node → objek_jatuh (with collision) → script (script-only child)
  //   Player bumps objek_jatuh → contact fires → executeScripts(objek_jatuh.id)
  //   → LAMA: hanya iterate scripts pada objek_jatuh sendiri → script pada
  //     child tak fire.
  //   → SEKARANG: iterate scripts pada objek_jatuh + semua script-only
  //     descendants → script pada child DAPAT fire.
  let objects: any[];
  if (targetObjectId) {
    const all = flatten(state.objects);
    // Direct match (the object itself)
    const direct = all.filter((object) => object.id === targetObjectId);
    // Script-only children + descendants (any depth) of the target
    const scriptOnlyDescendants: any[] = [];
    const collectScriptOnlyChildren = (parentObj: any) => {
      for (const child of parentObj.children || []) {
        const comps = child.components || [];
        const isScriptOnly = comps.length > 0 && comps.every((c: any) => c.type === "script");
        if (isScriptOnly) {
          scriptOnlyDescendants.push(child);
        }
        // Recurse — even non-script-only children might have script-only
        // descendants deeper in the tree.
        collectScriptOnlyChildren(child);
      }
    };
    for (const parentObj of direct) {
      collectScriptOnlyChildren(parentObj);
    }
    objects = [...direct, ...scriptOnlyDescendants];
  } else {
    objects = flatten(state.objects);
  }

  for (const object of objects) {
    for (const script of object.components || []) {
      if (script.type !== "script" || script.useCode === false) continue;
      const cached = getOrCompileProgram(programCache, script);
      if (!cached) continue;

      const ctx = buildScriptContext(object, cached, services, state, ctxAssets);

      // eventArg drives the script filter — pick the right one per
      // eventType (touch/key/joystick need event-specific globals).
      const eventArg = resolveEventArg(eventType, state, targetName) as string;

      try {
        try {
          // FIX (TRY/EXCEPT + DEFAULT ARGS): compiled null = bytecode tak
          // menyokong statement dalam script ini — jatuh terus ke tree-walker
          // dengan log yang jelas (dahulu: compile error naik tanpa tangkapan
          // atau statement senyap dilangkau).
          if (!cached.compiled) {
            throw new Error(
              `bytecode tidak tersedia (${cached.compileError || "tidak disokong"}) — guna tree-walker`
            );
          }
          const yields = runBytecodeEvent(
            cached.compiled,
            eventType,
            ctx,
            eventArg,
            targetName,
            execBuiltinCall
          );
          pushYields(yields);
        } catch (bytecodeError) {
          // FIX (PARITY): log; fall back to tree-walker. Match the
          // editor's runtime semantics.
          const msg = bytecodeError instanceof Error
            ? bytecodeError.message
            : String(bytecodeError);
          (postHooks.log || services.log)(
            `bytecode fallback (${object.name || object.id} ${eventType}): ${msg}`,
            "error"
          );
          runEvent(cached.program, eventType, ctx, eventArg, targetName);
        }
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        services.log(
          `${object.name || object.id}: ${msg}`,
          "error"
        );
      }

      // Script may have called `load_scene` — store target for the
      // post-hook to handle.
      if (ctx.loadSceneTarget) {
        state.pendingSceneRef = ctx.loadSceneTarget;
      }
    }
  }

  // FIX (PARITY): Mirror editor — run shared lifecycle hooks.
  postHooks.processCreatedObjects();
  postHooks.applyPendingScene();
}
