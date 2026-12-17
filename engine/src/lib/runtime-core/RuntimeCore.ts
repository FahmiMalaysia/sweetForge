/**
 * `RuntimeCore` — the engine kernel meant to be consumed equally by
 * the editor's `GameEngineApp`/Run preview and by the standalone web
 * export (`entry.ts`).
 *
 * After this refactor, **both surfaces** instantiate one of these,
 * pass host-specific `RuntimeServices`, and let the kernel run the
 * game. There is no more "two engines drifting".
 */
import type { BytecodeYield } from "../bytecode";
import { execBuiltinCall } from "../scriptEngine";
import type { GamePackage } from "../gamePackage";
import { resolveRuntimeSceneReference } from "../runtimeSceneController";
import { advanceAnimationsInState } from "./animations";
import { processTypewritersInState } from "./typewriters";
import { processCreatedObjectsInState } from "./createdObjects";
import { processStreamQueueInState, processStreamMergesInState } from "./streamQueue";
import { applyPhysicsStep } from "./physicsStep";
import type { VisibleRegion } from "../anchorUtils";
import { syncAnchorsToRuntime } from "../anchorUtils";
import { runTick, resumeScriptTasks } from "./loop";
import {
  executeEventDispatch,
  type DispatchCtxAssets,
  type DispatchPostHooks,
} from "./eventDispatcher";
import { applyPendingScene, type SceneControllerOps } from "./sceneController";
import type { CachedProgram } from "./programCache";
import { byId, removeDestroyed } from "./helpers";
import { createInitialState } from "./state";
import type { LoopState } from "./loop";
import type { RuntimeState, RuntimeServices, RuntimeObservers } from "./types";

export interface RuntimeCoreOptions {
  pkg: GamePackage;
  services: RuntimeServices;
  /** Initial DOM anchor for viewport-cached anchor baking. Hosts will
   * typically pass a `{ w, h }` that captures the current device size
   * (window size, canvas size, …). */
  logicalSize: { w: number; h: number };
  /** Initial observable for the visible-region computation. Hosts can
   * compute this any way they like — `entry.ts` measures based on
   * device-size + display-mode, the editor uses RunPreview's size. */
  initialVisibleRegion: () => VisibleRegion;
  /** Optional event observers (debug log to console, etc.). */
  observers?: RuntimeObservers;
}

export class RuntimeCore {
  /** Public mutable state the host can read/observe. */
  state: RuntimeState;
  /** Cached parsed + compiled scripts. */
  programCache = new Map<string, CachedProgram>();
  /** Pending bytecode yields awaiting resume. */
  scriptTasks: BytecodeYield[] = [];

  private readonly services: RuntimeServices;
  private readonly options: RuntimeCoreOptions;
  private readonly observers: RuntimeObservers;
  private readonly loopState: LoopState;
  private rafId: number | null = null;
  private paused: boolean = false;
  /** Single-step guard. */
  private transitioning = false;

  constructor(options: RuntimeCoreOptions) {
    this.services = options.services;
    this.options = options;
    this.observers = options.observers || {};
    this.state = createInitialState(options.pkg, this.services, "");
    this.loopState = {
      state: this.state,
      scriptTasks: this.scriptTasks,
      lastTime: { current: options.services.now() },
      lastFrameTime: { current: options.services.now() },
      logicalSize: options.logicalSize,
      anchorMap: new Map<string, any>(),
    };
    if (this.options.initialVisibleRegion) {
      // Run an immediate anchor bake so the first frame has correct
      // anchored coords.
      try {
        syncAnchorsToRuntime(
          this.state.objects,
          this.options.initialVisibleRegion(),
          this.loopState.logicalSize,
          this.loopState.anchorMap
        );
      } catch {
        // best-effort
      }
    }
  }

  /**
   * Start the frame loop. Idempotent — calling twice is safe.
   */
  start(): void {
    if (this.rafId !== null) return;
    this.state.running = true;
    this.rafId = this.services.requestFrame((time: number) => this.tick(time));
  }

  /**
   * Stop the frame loop. Idempotent. State is preserved.
   */
  stop(): void {
    this.state.running = false;
    if (this.rafId !== null) {
      this.services.cancelFrame(this.rafId);
      this.rafId = null;
    }
    this.services.pauseSound(this.state.activeSceneId);
    void this.services.stopSound;
  }

  pause(): void {
    this.state.paused = true;
  }

  resume(): void {
    this.state.paused = false;
    // Reset the frame-time tracker so pause duration doesn't burn through FPS cap.
    this.loopState.lastTime.current = this.services.now();
    this.loopState.lastFrameTime.current = this.services.now();
  }

  /**
   * Drive one frame forward. Hosts typically don't call this directly;
   * `start()` schedules via `services.requestFrame`.
   */
  tick(time: number): void {
    this.rafId = null;
    if (!this.state.running) return;
    try {
      runTick(this.loopState, this.services, this.stepOps(), time);
    } finally {
      if (this.state.running) {
        this.rafId = this.services.requestFrame((nextTime: number) => this.tick(nextTime));
      }
    }
  }

  /**
   * Public event-firing API for the host. Mirrors the editor's
   * `executeScripts(...)` and the runtime's `executeEvent(...)`.
   */
  executeEvent(
    eventType: string,
    targetName?: string,
    targetObjectId?: string
  ): void {
    executeEventDispatch(
      this.state,
      this.programCache,
      this.services,
      this.ctxAssets(),
      this.scriptTasks,
      this.postHooks(),
      (yields) => this.scriptTasks.push(...yields),
      eventType,
      targetName,
      targetObjectId
    );
  }

  /** Convenience for `event_scene_*` integration: requests a scene change. */
  requestScene(target: string): void {
    this.state.pendingSceneRef = target;
  }

  // ---------- Internals ----------

  /**
   * Resolve the assets bundled with the package. Cached since the
   * package is immutable at runtime.
   */
  private ctxAssetsCache: DispatchCtxAssets | null = null;
  private ctxAssets(): DispatchCtxAssets {
    if (this.ctxAssetsCache) return this.ctxAssetsCache;
    const project = (this.options.pkg as any).project || {};
    this.ctxAssetsCache = {
      assets: project.assets || [],
      animationClips: project.animationClips || [],
      scenes: (this.state.scenes as any[]).map((s) => ({ id: s.id, name: s.name })),
    };
    return this.ctxAssetsCache;
  }

  /**
   * Lifecycle hooks fired after an `executeEvent`. The host provides
   * these so the kernel doesn't have to know who owns the scripts.
   */
  private postHooks(): DispatchPostHooks {
    return {
      processCreatedObjects: () =>
        processCreatedObjectsInState(
          this.state,
          (eventType: string, targetObjectId?: string) => this.executeEvent(eventType, undefined, targetObjectId)
        ),
      applyPendingScene: () => this.applyScene(),
    };
  }

  /**
   * Bridge — wraps the full `eventScene`-transition pipeline. Delegates
   * to the shared `applyPendingScene` so behavior matches the previous
   * `entry.ts::applyPendingScene` (and the editor's
   * `applyPendingRuntimeSceneLoad`).
   */
  private applyScene() {
    if (this.transitioning) return;
    this.transitioning = true;
    try {
      const sceneOps: SceneControllerOps = {
        executeEvent: (events, names, ids) => this.executeEvent(events, names, ids),
        render: () => this.options.observers?.onFrameRender?.(this.state),
      };
      applyPendingScene(this.state, this.services, sceneOps);
    } finally {
      this.transitioning = false;
    }
  }

  // ---------- Frame steps (wrapped per the orchestrator contract) ----

  private stepOps() {
    const project = (this.options.pkg as any).project || {};
    return {
      processPendingScriptTasks: (time: number) => this.processPendingScriptTasks(time),
      executeEventTick: () => this.executeEvent("event_tick"),
      processStreamQueue: () =>
        processStreamQueueInState(
          this.state,
          (name: string) => {
            const resolved = resolveRuntimeSceneReference(this.state.scenes as any, name);
            return resolved.ok ? { ok: true, scene: resolved.scene } : { ok: false, reason: resolved.reason };
          },
          // Standalone-style host: everything is embedded → instant progress.
          () => 1,
          (eventName: string) => this.executeEvent(eventName),
          (msg: string) => this.services.log(msg, "error")
        ),
      processStreamMerges: () =>
        processStreamMergesInState(
          this.state,
          (name: string) => {
            const resolved = resolveRuntimeSceneReference(this.state.scenes as any, name);
            return resolved.ok ? { ok: true, scene: resolved.scene } : { ok: false, reason: resolved.reason };
          },
          (eventType: string, targetObjectId?: string) => this.executeEvent(eventType, undefined, targetObjectId),
          (msg: string) => this.services.log(msg, "error")
        ),
      advanceAnimations: (time: number) =>
        advanceAnimationsInState(
          this.state,
          project.animationClips || [],
          project.assets || [],
          time,
          (info) => this.executeEvent("event_animation_finish", undefined, info.objId)
        ),
      applyPhysics: (dtSec: number, timeMs?: number) =>
        applyPhysicsStep(
          this.state,
          dtSec,
          timeMs ?? this.services.now(),
          (eventType: string, targetObjectId?: string, targetName?: string) =>
            this.executeEvent(eventType, targetName, targetObjectId)
        ),
      processTypewriters: (time: number) => {
        (this.state as any)._playSound = (id: string) => this.services.playSound(id, 1);
        processTypewritersInState(this.state, time);
      },
      processCreatedObjects: () =>
        processCreatedObjectsInState(
          this.state,
          (eventType: string, targetObjectId?: string) => this.executeEvent(eventType, undefined, targetObjectId)
        ),
      render: () => this.options.observers?.onFrameRender?.(this.state),
      getVisibleRegion: () => this.options.initialVisibleRegion(),
    };
  }

  /**
   * Resume any bytecode yields (e.g. from `wait()` builtin) whose
   * resume-at time has passed.
   */
  private processPendingScriptTasks(time: number) {
    resumeScriptTasks(
      this.scriptTasks,
      time,
      execBuiltinCall,
      (target: string) => {
        this.state.pendingSceneRef = target;
      },
      (msg: string) => this.services.log(msg, "error")
    );
  }

  // ---------- Per-frame sub-systems ----------
  //
  // MIGRATION COMPLETE: animations, typewriters, collision events, the
  // physics step, stream queue/merges and created-object handling now
  // live as shared modules in runtime-core/ (`animations.ts`,
  // `typewriters.ts`, `collisionEvents.ts`, `physicsStep.ts`,
  // `streamQueue.ts`, `createdObjects.ts`). Both shells (editor
  // GameEngineApp + standalone entry.ts) call THE SAME implementations,
  // so an update lands once and both surfaces get it.
}

// Re-exports so callers don't need path imports.
export { createInitialState } from "./state";
export { buildScriptContext, resolveEventArg } from "./context";
export { executeEventDispatch } from "./eventDispatcher";
export { applyPendingScene } from "./sceneController";
export { runTick } from "./loop";
export { getOrCompileProgram } from "./programCache";
export type { RuntimeState, RuntimeServices, RuntimeObservers } from "./types";
