/**
 * Shared stream_scene() / merge_streamed_scene() pipeline.
 *
 * SINGLE SOURCE for both shells. Previously:
 *   - Editor: `useScriptRunner.processStreamQueue` did queue + REAL asset
 *     preloading + signals + merges in one function.
 *   - Export: `entry.ts` had an instant-load queue + a separate
 *     `processStreamMerges` (and the merge body was a hand-copy of the
 *     editor's).
 * Canonical split here: queue+signals in `processStreamQueueInState`
 * (host supplies a `preloadProgress` callback — the editor's real
 * preloader, the export returns 1 instantly because everything is
 * embedded), merges in `processStreamMergesInState` (identical body for
 * both, including parent attachment + offset wrapper + event_load).
 */
import { genUniqueId } from "./helpers";
import type { RuntimeState } from "./types";

export type SceneRefResolution =
  | { ok: true; scene: any }
  | { ok: false; reason?: string };

export function processStreamQueueInState(
  state: RuntimeState,
  resolveScene: (name: string) => SceneRefResolution,
  preloadProgress: (name: string, scene: any) => number,
  fireEvent: (eventName: string) => void,
  log: (msg: string) => void
): void {
  if (!state.loadingProgress) state.loadingProgress = {};
  if (!state.streamCompleted) state.streamCompleted = [];
  if (!state.streamSceneQueue) state.streamSceneQueue = [];
  if (state.streamSceneQueue.length === 0) return;

  const stillLoading: { name: string; signal: string }[] = [];
  const completedSignals: { name: string; signal: string }[] = [];
  for (const item of state.streamSceneQueue) {
    const resolved = resolveScene(item.name);
    if (!resolved.ok) {
      log(`stream_scene("${item.name}") failed: scene not found.`);
      state.loadingProgress[item.name] = 0;
      continue;
    }
    const progress = preloadProgress(item.name, resolved.scene);
    state.loadingProgress[item.name] = progress;
    if (progress >= 1) {
      state.loadingProgress[item.name] = 1;
      completedSignals.push(item);
    } else {
      stillLoading.push(item);
    }
  }
  // Update queue BEFORE firing signals so nested stream_scene() calls
  // can't re-emit the same completion.
  state.streamSceneQueue = stillLoading;
  for (const item of completedSignals) {
    const eventName = `event_${item.signal}`;
    try {
      fireEvent(eventName);
    } catch (error) {
      log(`stream signal ${eventName} failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

export function processStreamMergesInState(
  state: RuntimeState,
  resolveScene: (name: string) => SceneRefResolution,
  fireEvent: (eventType: string, targetObjectId: string | undefined) => void,
  log: (msg: string) => void
): void {
  const merges = state.streamCompleted;
  if (!merges || merges.length === 0) return;
  state.streamCompleted = [];
  for (const mergeReq of merges) {
    const resolved = resolveScene(mergeReq.name);
    if (!resolved.ok) continue;
    const sourceObjects = JSON.parse(JSON.stringify(resolved.scene.objects || []));
    const tagStreamed = (o: any, parentId: string | null) => {
      o._streamedFrom = mergeReq.name;
      o.id = genUniqueId("stream");
      if (parentId) o.parentId = parentId;
      if (o.components) o.components.forEach((c: any) => { c.id = genUniqueId("comp"); });
      if (o.children) o.children.forEach((c: any) => tagStreamed(c, o.id));
    };
    // Find parent node if specified.
    let parentFound: any = null;
    if (mergeReq.parent) {
      const findNode = (objs: any[]): any => {
        for (const o of objs || []) {
          if (o.name === mergeReq.parent || o.id === mergeReq.parent) return o;
          if (o.children) { const found = findNode(o.children); if (found) return found; }
        }
        return null;
      };
      parentFound = findNode(state.objects);
    }
    // OFFSET SUPPORT: create a wrapper Node carrying the offset transform;
    // streamed objects attach under it. Wrapper attaches to the parent (if
    // any) or to the root. Moving the wrapper moves everything inside.
    let wrapperNode: any = null;
    if (mergeReq.offset) {
      const off = mergeReq.offset;
      wrapperNode = {
        id: genUniqueId("stream_wrapper"),
        name: `${mergeReq.name}_chunk`,
        type: "node",
        color: "#444",
        components: [],
        children: [],
        transform: {
          x: off.x || 0, y: off.y || 0, sX: off.sX || 1, sY: off.sY || 1,
          rot: off.rot || 0, anchor: "free", opacity: 1, z: 0, ui: false,
        },
        visible: true,
        _streamedFrom: mergeReq.name,
      };
      sourceObjects.forEach((o: any) => tagStreamed(o, wrapperNode.id));
      if (parentFound) wrapperNode.parentId = parentFound.id;
    } else {
      sourceObjects.forEach((o: any) => tagStreamed(o, parentFound ? parentFound.id : null));
    }
    // Init velocities + locals for new objects (recursive).
    const initNew = (o: any) => {
      state.velocities.push({ id: o.id, vx: 0, vy: 0, vrot: 0 });
      state.locals[o.id] = state.locals[o.id] || {};
      for (const comp of o.components || []) {
        if (comp.type === "script") {
          for (const lv of comp.localVars || []) {
            let val: any = lv.value;
            if (val === "true" || val === "True") val = true;
            else if (val === "false" || val === "False") val = false;
            else if (val !== "" && !isNaN(Number(val))) val = Number(val);
            state.locals[o.id][lv.name] = val;
          }
        }
      }
      if (o.children) o.children.forEach(initNew);
    };
    sourceObjects.forEach(initNew);
    if (wrapperNode) initNew(wrapperNode);

    const attachToParent = (objs: any[], children: any[]): boolean => {
      for (const o of objs) {
        if (o.id === parentFound.id) {
          o.children = [...(o.children || []), ...children];
          return true;
        }
        if (o.children && attachToParent(o.children, children)) return true;
      }
      return false;
    };
    if (wrapperNode) {
      if (parentFound) attachToParent(state.objects, [wrapperNode]);
      else state.objects = [...state.objects, wrapperNode];
    } else if (parentFound) {
      attachToParent(state.objects, sourceObjects);
    } else {
      state.objects = [...state.objects, ...sourceObjects];
    }
    // Fire event_load on new objects so their scripts init.
    const allNew = wrapperNode ? [wrapperNode, ...sourceObjects] : sourceObjects;
    for (const obj of allNew) {
      try {
        fireEvent("event_load", obj.id);
      } catch (err) {
        log(`stream merge event_load failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }
}
