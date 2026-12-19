import type { GlobalVariable, RenderObject } from "./types";

export interface EngineScene {
  id: string;
  name: string;
  objects: RenderObject[];
  variables: GlobalVariable[];
}

export interface SceneTransition {
  scenes: EngineScene[];
  activeScene: EngineScene;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

/** Name policy for human-readable scene references. IDs remain canonical. */
export function makeUniqueSceneName(existing: Pick<EngineScene, "name">[], preferred = "scene"): string {
  const base = String(preferred || "scene").trim() || "scene";
  const used = new Set((existing || []).map((scene) => String(scene.name || "").trim().toLowerCase()));
  if (!used.has(base.toLowerCase())) return base;
  let suffix = 2;
  while (used.has(`${base} ${suffix}`.toLowerCase())) suffix++;
  return `${base} ${suffix}`;
}

/** Save current editor state into its scene without mutating input arrays. */
export function persistActiveScene(
  scenes: EngineScene[],
  activeSceneId: string,
  objects: RenderObject[],
  variables: GlobalVariable[],
): EngineScene[] {
  return (scenes || []).map((scene) => scene.id === activeSceneId
    ? { ...scene, objects: clone(objects), variables: clone(variables) }
    : scene,
  );
}

/**
 * Switch editor scene as a pure transaction. The caller can atomically apply
 * `scenes`, `objects`, `variables` and `activeSceneId` from the returned value.
 */
export function switchEditorScene(
  scenes: EngineScene[],
  activeSceneId: string,
  currentObjects: RenderObject[],
  currentVariables: GlobalVariable[],
  targetSceneId: string,
): SceneTransition | null {
  const persisted = persistActiveScene(scenes, activeSceneId, currentObjects, currentVariables);
  const target = persisted.find((scene) => scene.id === targetSceneId);
  if (!target) return null;
  return {
    scenes: persisted,
    activeScene: clone(target),
  };
}

/** Create and activate a new scene after persisting current editor state. */
export function createEditorScene(
  scenes: EngineScene[],
  activeSceneId: string,
  currentObjects: RenderObject[],
  currentVariables: GlobalVariable[],
  id: string,
  rootObjects: RenderObject[],
  preferredName = "scene",
): SceneTransition {
  const persisted = persistActiveScene(scenes, activeSceneId, currentObjects, currentVariables);
  const scene: EngineScene = {
    id,
    name: makeUniqueSceneName(persisted, preferredName),
    objects: clone(rootObjects),
    variables: [],
  };
  return { scenes: [...persisted, scene], activeScene: clone(scene) };
}

/** Remove a scene while returning a deterministic next active scene. */
export function removeEditorScene(
  scenes: EngineScene[],
  removedSceneId: string,
  fallbackActiveId: string,
): { scenes: EngineScene[]; nextActiveSceneId: string | null } {
  const remaining = (scenes || []).filter((scene) => scene.id !== removedSceneId);
  if (remaining.length === 0) return { scenes: [], nextActiveSceneId: null };
  const next = remaining.find((scene) => scene.id === fallbackActiveId) || remaining[0];
  return { scenes: remaining, nextActiveSceneId: next.id };
}

/**
 * Delete a scene as one pure transaction. Persist current unsaved editor data
 * first, then remove the requested scene and choose a valid active scene.
 */
export function deleteEditorScene(
  scenes: EngineScene[],
  activeSceneId: string,
  currentObjects: RenderObject[],
  currentVariables: GlobalVariable[],
  removedSceneId: string,
): { scenes: EngineScene[]; nextActiveSceneId: string | null } {
  const persisted = persistActiveScene(scenes, activeSceneId, currentObjects, currentVariables);
  return removeEditorScene(persisted, removedSceneId, activeSceneId);
}
