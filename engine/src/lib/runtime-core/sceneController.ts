/**
 * Scene transition logic.
 *
 * Replaces `entry.ts::applyPendingScene`. Same semantics as the editor's
 * `applyPendingRuntimeSceneLoad` in useScriptRunner.ts:1073-1110 — fire
 * `event_scene_exit` (scripts may redirect via another load_scene),
 * instantiate the resolved scene, then fire `event_load` followed by
 * `event_scene_enter`.
 *
 * Timing difference between editor and runtime that previously caused
 * subtle parity bugs:
 *   - Editor fires `event_load` + `event_scene_enter` inside `setTimeout(0)`
 *     so React has time to receive the new objects tree first.
 *   - Runtime fires both synchronously inline.
 * We standardize on synchronous here (the editor's async wrap was a
 * workaround for React + IndexedDB timing, not a semantic requirement).
 * The same React state has the same effect — it just enables one less
 * patch in the editor — and we chose the simplest path here.
 */
import {
  instantiateRuntimeScene,
  resolveRuntimeSceneReference,
} from "../runtimeSceneController";
import type { RuntimeState, RuntimeServices } from "./types";

/**
 * Callbacks the scene controller needs from the host kernel. The host
 * (`RuntimeCore` instance) supplies plain methods so this module
 * doesn't depend on the class.
 */
export interface SceneControllerOps {
  /** Fire a runtime event. Mirror of `core.executeEvent`. */
  executeEvent: (eventType: string, targetName?: string, targetObjectId?: string) => void;
  /** Render-after-scene-change so the new scene is visible without
   * waiting for the next tick. */
  render: () => void;
  /** Drives the "re-parenting" fudge of `applyPendingRuntimeSceneLoad`
   * — the editor stores a single in-flight ref so a redirect can
   * replace the first request. Runtime historically used
   * `pendingSceneRef` directly; the harness flips between the two
   * styles on demand. */
  inFlightRef?: () => string | null;
}

/**
 * Resolves `state.pendingSceneRef` to a new scene, instantiates, and
 * fires scene-enter events. Idempotent: returns early if no pending
 * target or if a transition is in progress. Self-loop safe: the inner
 * `executeEvent("event_scene_exit")` might transition further; we
 * capture the destination carefully.
 */
export function applyPendingScene(
  state: RuntimeState,
  services: RuntimeServices,
  ops: SceneControllerOps
): { transitioned: boolean } {
  const requested = state.pendingSceneRef;
  if (!requested) {
    return { transitioned: false };
  }
  // Mirror runtime's `this.transitioning` guard — prevents re-entrancy
  // when scripts call `load_scene` again from within `event_scene_exit`.
  // We use a private field on state via a Symbol-less property since
  // we don't want to touch the editor's RunState shape.
  const guard = sceneControllerGuards.get(state) ?? false;
  if (guard) {
    return { transitioned: false };
  }
  sceneControllerGuards.set(state, true);
  try {
    // 1. Fire scene_exit — scripts may chain another scene load.
    ops.executeEvent("event_scene_exit");
    // If they did, use the redirected target; otherwise the original one.
    const target = state.pendingSceneRef || requested;
    state.pendingSceneRef = null;

    // Defer the resolveRuntimeSceneReference import to top level
    // using a dynamic require so we don't change the API surface.
    const result = resolveRuntimeSceneReference(state.scenes, target);
    if (!result.ok) {
      services.log(`load_scene("${target}") failed: ${result.reason}.`, "error");
      return { transitioned: false };
    }

    const instance = instantiateRuntimeScene(result.scene, state.activeLocale, state.scenes);
    state.activeSceneId = result.scene.id;
    state.objects = instance.objects;
    state.inactiveObjects = instance.inactiveObjects;
    state.allObjectNames = [];
    const collectNames = (items: any[]) => {
      for (const item of items || []) {
        if (item?.name) state.allObjectNames.push(item.name);
        collectNames(item?.children || []);
      }
    };
    collectNames(state.objects);
    collectNames(state.inactiveObjects);
    // Editor preview historically uses this underscored alias.
    (state as any)._allObjectNames = state.allObjectNames;
    state.globals = instance.globals;
    state.locals = instance.locals;
    state.velocities = instance.velocities as any;
  } finally {
    sceneControllerGuards.set(state, false);
  }

  // 2. Fire load + enter (matches editor's order).
  ops.executeEvent("event_load");
  ops.executeEvent("event_scene_enter");

  // 3. Re-render immediately so the new scene is visible without a one-frame lag.
  ops.render();

  return { transitioned: true };
}

/**
 * WeakMap-based guard for re-entrant `applyPendingScene` calls. Avoids
 * the runtime's class-field approach so this function is pure (which is
 * what tests need).
 */
const sceneControllerGuards = new WeakMap<RuntimeState, boolean>();

/**
 * Cleanup helper for tests that want to reset shared state.
 */
export function resetSceneController(): void {
  // Empty: nothing else to release; WeakMap handles GC of dropped states.
}

/**
 * Editor-mirroring variant: useful when an editor integration wants
 * to keep an outer `pendingSceneLoad` ref distinct from
 * `state.pendingSceneRef`. Mirrors `applyPendingRuntimeSceneLoad` in
 * useScriptRunner.ts.
 */
export interface EditorSceneBridge {
  /** Editor-side pendingSceneLoad slot (string or null). */
  getPending(): string | null;
  setPending(value: string | null): void;
  activeLocaleRef(): { current: string };
  isChangingSceneRef(): { current: boolean };
}

export function applyPendingEditorScene(
  bridge: EditorSceneBridge,
  state: RuntimeState,
  services: RuntimeServices,
  ops: SceneControllerOps & { instantiate: (sceneId: string) => any | null; resolve: (target: string) => any | null }
): { transitioned: boolean } {
  if (bridge.isChangingSceneRef().current) {
    return { transitioned: false };
  }
  const requested = bridge.getPending();
  if (!requested) {
    return { transitioned: false };
  }
  bridge.setPending(null);
  bridge.isChangingSceneRef().current = true;
  try {
    ops.executeEvent("event_scene_exit");
    const redirect = bridge.getPending();
    if (redirect) bridge.setPending(null);
    const targetScene = ops.resolve(redirect || requested);
    if (!targetScene) {
      return { transitioned: false };
    }
    const instance = ops.instantiate(targetScene.id);
    state.activeSceneId = targetScene.id;
    state.objects = instance.objects;
    state.globals = instance.globals;
    state.locals = instance.locals;
    state.velocities = instance.velocities;
    state.activeLocale = bridge.activeLocaleRef().current;
  } finally {
    bridge.isChangingSceneRef().current = false;
  }
  ops.executeEvent("event_load");
  ops.executeEvent("event_scene_enter");
  ops.render();
  return { transitioned: true };
}
