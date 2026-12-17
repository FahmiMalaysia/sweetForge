import {
  buildRuntimeObjectState,
  buildRuntimeGlobals,
  cloneRuntimeValue,
  type RuntimeSceneSnapshot,
} from "./runtimeBootstrap";
import { resolveSceneInstances } from "./sceneInstances";

export type SceneReferenceResolution =
  | { ok: true; scene: RuntimeSceneSnapshot; by: "id" | "name" }
  | { ok: false; reason: "empty" | "missing" | "ambiguous"; matches?: RuntimeSceneSnapshot[] };

/** Resolve IDs first; name matching is only a convenience for scripts. */
export function resolveRuntimeSceneReference(
  scenes: RuntimeSceneSnapshot[],
  reference: unknown,
): SceneReferenceResolution {
  const needle = String(reference || "").trim();
  if (!needle) return { ok: false, reason: "empty" };

  const byId = scenes.find((scene) => scene.id === needle);
  if (byId) return { ok: true, scene: byId, by: "id" };

  const exactByName = scenes.filter((scene) => scene.name === needle);
  if (exactByName.length === 1) return { ok: true, scene: exactByName[0], by: "name" };
  if (exactByName.length > 1) return { ok: false, reason: "ambiguous", matches: exactByName };

  const folded = scenes.filter((scene) => scene.name.trim().toLowerCase() === needle.toLowerCase());
  if (folded.length === 1) return { ok: true, scene: folded[0], by: "name" };
  if (folded.length > 1) return { ok: false, reason: "ambiguous", matches: folded };
  return { ok: false, reason: "missing" };
}

export interface RuntimeSceneInstance {
  scene: RuntimeSceneSnapshot;
  objects: ReturnType<typeof buildRuntimeObjectState>["objects"];
  inactiveObjects: ReturnType<typeof buildRuntimeObjectState>["inactiveObjects"];
  locals: ReturnType<typeof buildRuntimeObjectState>["locals"];
  velocities: ReturnType<typeof buildRuntimeObjectState>["velocities"];
  globals: Record<string, any>;
}

/** Instantiate a clean scene-local runtime state.
 *
 * `scenes` is the FULL registry for this play session. When provided, scene
 * instances (type:"scene" anchors) are expanded BEFORE the runtime clone, so
 * embedded scenes come alive with their scripts — in the editor debug run,
 * /play and the standalone export alike.
 */
export function instantiateRuntimeScene(
  scene: RuntimeSceneSnapshot,
  locale: string,
  scenes?: RuntimeSceneSnapshot[],
): RuntimeSceneInstance {
  const resolved = scenes && scenes.length > 0
    ? resolveSceneInstances(scenes, scene.id, scene.objects).objects
    : scene.objects;
  const objectState = buildRuntimeObjectState(resolved as any);
  return {
    scene: cloneRuntimeValue(scene),
    objects: objectState.objects,
    inactiveObjects: objectState.inactiveObjects,
    locals: objectState.locals,
    velocities: objectState.velocities,
    globals: buildRuntimeGlobals(scene.variables, locale, scene),
  };
}

/**
 * Pure deferred scene controller. Event hooks/live rendering remain in the
 * host, while reference resolution and transition state are testable here.
 */
export class RuntimeSceneController {
  private readonly registry: RuntimeSceneSnapshot[];
  private pendingSceneId: string | null = null;
  private activeId: string;

  constructor(scenes: RuntimeSceneSnapshot[], initialSceneId: string) {
    this.registry = cloneRuntimeValue(scenes || []);
    this.activeId = this.registry.some((scene) => scene.id === initialSceneId)
      ? initialSceneId
      : this.registry[0]?.id || "";
  }

  get activeSceneId() {
    return this.activeId;
  }

  get scenes(): RuntimeSceneSnapshot[] {
    return cloneRuntimeValue(this.registry);
  }

  request(reference: unknown): SceneReferenceResolution {
    const result = resolveRuntimeSceneReference(this.registry, reference);
    if (result.ok) this.pendingSceneId = result.scene.id;
    return result;
  }

  /** Last queued request wins; call once after a script/event batch completes. */
  consumePending(locale: string): RuntimeSceneInstance | null {
    if (!this.pendingSceneId) return null;
    const scene = this.registry.find((entry) => entry.id === this.pendingSceneId);
    this.pendingSceneId = null;
    if (!scene) return null;
    this.activeId = scene.id;
    return instantiateRuntimeScene(scene, locale, this.registry);
  }
}
