/**
 * Shell-agnostic frame ticker.
 *
 * `runTick(core)` is the heart of the runtime core — the orchestrator
 * driving each frame's work. Hosting shells (editor preview / web
 * export) provide only two things: a `requestFrame` (so this function
 * can schedule the next) and the per-step contracts in `LoopStepOps`.
 *
 * The shape mirrors the editor's tick loop at GameEngineApp.tsx:2534-2630
 * exactly so behavior is byte-equivalent: FPS cap, dt clamp, anchor
 * bake, key-edge reset, script pending tasks, event_tick, stream,
 * animations, physics, typewriters, created-objects, remove-destroyed.
 *
 * Disagreement between editor / runtime on these (FPS, dt clamp, anchor
 * bake order, key-edge reset) was a primary source of "export tak sama
 * dengan engine". Centralising kills that class of bug permanently.
 */
import {
  type RuntimeSceneSnapshot,
} from "../runtimeBootstrap";
import type { VisibleRegion } from "../anchorUtils";
import { syncAnchorsToRuntime } from "../anchorUtils";
import { runBytecode, type BytecodeYield } from "../bytecode";
import { execBuiltinCall } from "../scriptEngine";
import { byId, removeDestroyed } from "./helpers";
import type { RuntimeServices, RuntimeState } from "./types";

/**
 * Field the runtime already owns in its `state.globals`. Replace with
 * the editor's `globals` shape when adopted.
 */
interface GlobalsLike {
  graphicsQuality?: number;
  delta?: number;
  fixed_delta?: number;
  current_time_sec?: number;
  _keysPressed?: Record<string, any>;
  _keysReleased?: Record<string, any>;
  [k: string]: any;
}

/**
 * Operations the kernel needs from the host step by step. Most of these
 * map to functions already extracted into runtime-core/ modules, but
 * if a host wants to override one (e.g. for tests, or to add custom
 * scripting), they can swap the cb here.
 */
export interface LoopStepOps {
  /** Resume any bytecode yields from previous frames. Push back yields
   * that didn't yet reach their resume-at. */
  processPendingScriptTasks: (time: number) => void;
  /** Run `event_tick` across all scripts. Implemented as
   * `executeEventDispatch` in `eventDispatcher.ts`. */
  executeEventTick: () => void;
  /** Process the stream queue. */
  processStreamQueue: () => void;
  /** Process stream merges. */
  processStreamMerges: () => void;
  /** Advance animations on every script's animation clips. */
  advanceAnimations: (timeMs: number) => void;
  /** Resolve collisions + apply velocities. The shared `physicsTick.ts`
   * helpers are exported, so most hosts pass through to those.
   *
   * FIX (TIME BUG): Pass `time` juga supaya editor boleh guna untuk
   * updateCamera + typewriter blink timing. Sebelum ni signature hanya
   * `(dtSec) => void` → editor cuba guna `time` dalam closure →
   * ReferenceError: time is not defined. */
  applyPhysics: (dtSec: number, timeMs?: number) => void;
  /** Run typewriter animations. */
  processTypewriters: (timeMs: number) => void;
  /** Apply `event_load` on objects created via `create` builtin. */
  processCreatedObjects: () => void;
  /** Render the latest commit frame. (DOM-update side.) */
  render: () => void;
  /** Compute visible region for anchor baking. Host supplies this
   * since it depends on device size + display mode. */
  getVisibleRegion: () => VisibleRegion;
}

/**
 * Hosts pass the same `scriptTasks` queue as a ref so bytecode yields
 * from `executeEventDispatch` survive into the next `tick`.
 */
export interface LoopState {
  state: RuntimeState;
  scriptTasks: BytecodeYield[];
  lastTime: { current: number };
  lastFrameTime: { current: number };
  logicalSize: { w: number; h: number };
  anchorMap: Map<string, any>;
}

/**
 * Run one frame of the kernel. Returns whether the frame actually
 * advanced (false when FPS cap kicked in or paused).
 *
 * Caller MUST schedule the next frame after this returns, regardless
 * of result — that's how the runtime crash-loop bug was fixed.
 */
export function runTick(
  loopCtx: LoopState,
  services: RuntimeServices,
  ops: LoopStepOps,
  time: number
): { advanced: boolean; dt: number } {
  const state = loopCtx.state;

  if (!state.running) {
    return { advanced: false, dt: 0 };
  }

  if (state.paused) {
    ops.render();
    return { advanced: false, dt: 0 };
  }

  // FIX (FPS CAP): 60fps (or 30fps when graphicsQuality === 0).
  // PR4c — match the editor's 1ms tolerance (GameEngineApp.tsx:2604-2619):
  // the editor uses `SKIP_THRESHOLD_MS = TARGET_FRAME_MS - 1` so slightly
  // early frames still render, preventing the cascading-skip bug that
  // dropped FPS to ~40. The kernel previously used a strict `< TARGET`
  // comparison which could cascade-skip the same way.
  // FIX (FPS=0 BUG PART 3): `Number(undefined)` returns NaN, bukan undefined.
  // `NaN ?? 1` returns NaN (sebab ?? hanya catch null/undefined, bukan NaN).
  // Jadi `graphicsQuality` jadi NaN → `isLowQuality = false` → ok, TAPI
  // lebih robust guna `|| 1` yang catch NaN juga.
  const graphicsQualityRaw = Number(state.globals.graphicsQuality);
  const graphicsQuality = isNaN(graphicsQualityRaw) ? 1 : graphicsQualityRaw;
  const isLowQuality = graphicsQuality === 0;
  // Normal mode is capped only at 120 Hz, not 60 Hz. A threshold-based 60 Hz
  // cap divides a 90 Hz screen down to 45 Hz and gives 144 Hz panels an uneven
  // 2/2/3-frame cadence. A 120 Hz ceiling lets 60/90/120 Hz displays run at
  // their native cadence while preventing 144–240 Hz devices from multiplying
  // script/React cost without bound. Low quality intentionally stays at 30 Hz.
  const TARGET_FRAME_MS = isLowQuality ? 1000 / 30 : 1000 / 120;
  const elapsedSinceFrame = time - loopCtx.lastFrameTime.current;
  if (loopCtx.lastFrameTime.current > 0 && elapsedSinceFrame < TARGET_FRAME_MS - 1) {
    return { advanced: false, dt: 0 };
  }

  // First frame must not inherit the page/process uptime. Previously lastTime=0
  // produced a clamped 66.7 ms first step, which looked like an initial velocity
  // kick. Thereafter use real elapsed time, clamped against long GC/background
  // pauses to avoid tunnelling/teleports.
  const rawFrameDt = loopCtx.lastTime.current > 0
    ? (time - loopCtx.lastTime.current) / 1000
    : TARGET_FRAME_MS / 1000;
  const dt = Math.max(1 / 240, Math.min(rawFrameDt, 1 / 15));
  loopCtx.lastTime.current = time;
  loopCtx.lastFrameTime.current = time;
  const fixedDt = isLowQuality ? 1 / 30 : 1 / 60;

  (state.globals as GlobalsLike).delta = dt;
  (state.globals as GlobalsLike).fixed_delta = fixedDt;
  (state.globals as GlobalsLike).current_time_sec = time / 1000;

  // FIX (CRASH CONTAINMENT — WALL-CLOCK GUARD):
  // Sebelum ni, kalau satu user script (e.g. tick handler) stuck atau lambat
  // teruk (>200ms dalam satu frame), requestAnimationFrame akan pile-up
  // sebab browser keep scheduling frames. Ini menyebabkan engine freeze +
  // eventual React unmount. Wall-clock guard ni cap satu tick pada 200ms —
  // bila exceed, kita log + abort tick (return early) supaya frame next
  // boleh jalan dengan fresh state. JANGAN re-throw — itu yang menyebabkan
  // freeze sebab rAF callback tak return.
  const TICK_BUDGET_MS = 200;
  const tickStart = (typeof performance !== "undefined" ? performance.now() : Date.now());

  try {
    // FIX (PARITY): Bake anchors BEFORE scripts/physics. Without this
    // anchor-baked coordinates are used only at render time — collisions
    // and event_collision_enter use author-space coordinates, which is
    // a recognised source of "no gravity / scripts not working" bugs.
    const visibleRegion = ops.getVisibleRegion();
    try {
      syncAnchorsToRuntime(
        state.objects,
        visibleRegion,
        loopCtx.logicalSize,
        loopCtx.anchorMap
      );
    } catch (err) {
      services.log(`anchor bake error: ${err}`, "error");
    }

    // FIX (PARITY): Clear edge-key flags at frame start, mirroring
    // GameEngineApp.tsx:2946-2947 so `key_pressed()` / `key_released()`
    // builtins trend correctly under the shared scriptEngine.
    if (!state.globals._keysPressed) state.globals._keysPressed = {};
    if (!state.globals._keysReleased) state.globals._keysReleased = {};
    state.globals._keysPressed = {};
    state.globals._keysReleased = {};

    ops.processPendingScriptTasks(time);
    ops.executeEventTick();

    // Wall-clock check selepas script tick — ini paling berat (user script).
    const afterTickMs = (typeof performance !== "undefined" ? performance.now() : Date.now());
    if (afterTickMs - tickStart > TICK_BUDGET_MS) {
      services.log(
        `tick budget exceeded (${(afterTickMs - tickStart).toFixed(0)}ms in script) — aborting frame to avoid freeze`,
        "error"
      );
      // Skip baki physics/render untuk frame ni, tapi still schedule next.
      return { advanced: false, dt };
    }

    ops.processStreamQueue();
    ops.processStreamMerges();
    ops.advanceAnimations(time);
    // Use the measured frame delta for integration. Passing a hard-coded 1/60
    // made velocity and gravity run in slow motion whenever a frame was missed,
    // and made 90 Hz/144 Hz displays disagree with 60 Hz. `fixed_delta` remains
    // available to scripts as the engine's nominal simulation step; physics
    // itself is now elapsed-time correct.
    ops.applyPhysics(dt, time);
    ops.processTypewriters(time);
    ops.processCreatedObjects();

    state.objects = removeDestroyed(state.objects);
    state.velocities = state.velocities.filter((velocity) =>
      !!byId(state.objects, velocity.id)
    );

    ops.render();
    return { advanced: true, dt };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    services.log(`tick error: ${msg}`, "error");
    // CRITICAL: jangan re-throw. Kalau re-throw, caller tick() dalam
    // GameEngineApp/entry.ts punya catch akan tangkap, tapi kalau ada
    // async work yang tak sempat di-cleanup (scriptTasks, yields), ia
    // akan pile up dalam next frame → cascade crash. Return false supaya
    // caller tau tick ni fail + next frame jalan fresh.
    return { advanced: false, dt };
  }
}

/**
 * Resume any bytecode yields that haven't yet reached their resumeAt.
 * Used by both sides of the host bridge so the yields queue stays
 * shared — the editor previously had `_scriptTasksRef`, the runtime
 * previously had `scriptTasks: BytecodeYield[]`. Now: the host owns
 * one and exposes it here.
 */
export function resumeScriptTasks(
  scriptTasks: BytecodeYield[],
  time: number,
  execBuiltinCall_: typeof execBuiltinCall,
  onLoadScene: (target: string) => void,
  onError: (msg: string) => void
): void {
  if (!scriptTasks.length) return;
  const pending: BytecodeYield[] = [];
  for (const task of scriptTasks.splice(0)) {
    if (task.resumeAt > time) {
      pending.push(task);
      continue;
    }
    try {
      const result = runBytecode(task.fn, task.ctx, execBuiltinCall_, task.state);
      if (result.status === "yield") pending.push(result);
      if ((task.ctx as any).loadSceneTarget) {
        onLoadScene((task.ctx as any).loadSceneTarget);
      }
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error));
    }
  }
  scriptTasks.push(...pending);
}
