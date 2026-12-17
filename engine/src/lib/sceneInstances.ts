/**
 * Scene composition — live scene instances (Fasa 1 core).
 *
 * A `type:"scene"` object is a LIVE REFERENCE to another scene. It stores only
 * `sceneInstance.sceneId`; the content is re-read from the scenes registry at
 * every resolve. That is why editing the source scene automatically updates
 * every scene that embeds it — there is no copy and nothing to sync.
 *
 * resolveSceneInstances() is PURE:
 *   - never mutates its inputs;
 *   - returns structural sharing when the tree has no instances (same array
 *     reference → zero-cost fast path for projects that don't use the feature);
 *   - expands each instance anchor's children from the source scene with
 *     virtual ids `${anchorId}__inst_${srcObjId}` so two instances of the same
 *     scene never collide (ids are unique per anchor);
 *   - re-wires parentId of virtual children so tree lookups keep working;
 *   - applies per-instance overrides (safe subset) AFTER cloning;
 *   - tags every expanded object with `_instanceOf` / `_instanceId` /
 *     `_instanceSrcId` (mirrors the `_streamedFrom` provenance pattern);
 *   - guards against cycles (A embeds B embeds A), self-reference and runaway
 *     nesting depth, reporting them as errors instead of crashing.
 *
 * The SAME function serves the editor canvas/hierarchy view, the editor debug
 * run, the shared runtime kernel (createInitialState / applyPendingScene /
 * RuntimeSceneController) and therefore the /play route and the standalone
 * export — all views stay consistent by construction.
 */
import type { EngineScene } from "./sceneRegistry";
import type { RenderObject, SceneInstanceConfig, Transform } from "./types";

/** Hard nesting limit — protects the editor from pathological graphs. */
export const SCENE_INSTANCE_MAX_DEPTH = 8;

export type SceneInstanceErrorKind = "cycle" | "self" | "missing" | "depth";

export interface SceneInstanceError {
  kind: SceneInstanceErrorKind;
  /** Id of the anchor object that could not be expanded. */
  instanceId: string;
  /** Source scene id the anchor pointed at. */
  sceneId: string;
  /** Scene ids traversed when the error was hit (innermost last). */
  chain: string[];
}

export interface SceneInstanceResolution {
  /** Resolved object tree for the scene (pure — safe to render/clone). */
  objects: RenderObject[];
  /** virtualChildId → anchorId, for editor read-only selection redirect. */
  anchors: Map<string, string>;
  /** virtualChildId → source object id (override bookkeeping / future Fasa 2). */
  virtualToSource: Map<string, string>;
  errors: SceneInstanceError[];
}

type SceneLike = Pick<EngineScene, "id" | "name" | "objects">;

/** Separator for virtual ids — alnum/underscore only, safe in DOM/keys/paths. */
const INST_SEP = "__inst_";

export const makeVirtualInstanceId = (anchorId: string, srcObjId: string): string =>
  `${anchorId}${INST_SEP}${srcObjId}`;

export const isVirtualInstanceId = (id: string): boolean => id.includes(INST_SEP);

/** True when the tree contains at least one scene-instance anchor. */
export function hasSceneInstanceNodes(objects: RenderObject[] | undefined | null): boolean {
  if (!objects || objects.length === 0) return false;
  const stack = [...objects];
  while (stack.length > 0) {
    const node = stack.pop() as RenderObject;
    if (node?.type === "scene" && node.sceneInstance?.sceneId) return true;
    if (node?.children && node.children.length > 0) stack.push(...node.children);
  }
  return false;
}

/**
 * Would embedding `targetSceneId` inside `hostSceneId` create a cycle?
 * True when target === host or the target's transitive instance graph can
 * reach the host. Used by the editor add-flow to block bad references with a
 * clear message instead of failing at resolve/run time.
 */
export function wouldCreateCycle(
  scenes: SceneLike[],
  hostSceneId: string,
  targetSceneId: string,
): boolean {
  if (!hostSceneId || !targetSceneId) return false;
  if (hostSceneId === targetSceneId) return true;
  const byId = new Map((scenes || []).map((scene) => [scene.id, scene]));
  const visited = new Set<string>();
  const stack = [targetSceneId];
  while (stack.length > 0) {
    const current = stack.pop() as string;
    if (current === hostSceneId) return true;
    if (visited.has(current)) continue;
    visited.add(current);
    const scene = byId.get(current);
    if (!scene) continue;
    const refs: string[] = [];
    const collect = (items: RenderObject[] | undefined) => {
      for (const node of items || []) {
        if (node?.type === "scene" && node.sceneInstance?.sceneId) refs.push(node.sceneInstance.sceneId);
        collect(node?.children);
      }
    };
    collect(scene.objects);
    for (const ref of refs) if (!visited.has(ref)) stack.push(ref);
  }
  return false;
}

/** List scenes that may be embedded into `hostSceneId` (self + cycles removed). */
export function listEmbeddableScenes(
  scenes: SceneLike[],
  hostSceneId: string,
): { id: string; name: string; disabled: boolean; reason: string }[] {
  return (scenes || []).map((scene) => {
    if (scene.id === hostSceneId) {
      return { id: scene.id, name: scene.name, disabled: true, reason: "current scene" };
    }
    if (wouldCreateCycle(scenes, hostSceneId, scene.id)) {
      return { id: scene.id, name: scene.name, disabled: true, reason: "circular reference" };
    }
    return { id: scene.id, name: scene.name, disabled: false, reason: "" };
  });
}

/** Clone an anchor without provenance tags; children handled by the caller. */
function cleanAnchorClone(node: RenderObject): RenderObject {
  const clone: RenderObject = JSON.parse(JSON.stringify(node));
  delete (clone as any)._instanceOf;
  delete (clone as any)._instanceId;
  delete (clone as any)._instanceSrcId;
  return clone;
}

/** Apply the safe subset of one override patch onto a cloned object. */
function applyOverride(target: RenderObject, patch: any): void {
  if (!patch || typeof patch !== "object") return;
  if (typeof patch.name === "string" && patch.name.trim()) target.name = patch.name;
  if (typeof patch.color === "string" && patch.color) target.color = patch.color;
  if (typeof patch.visible === "boolean") target.transform = { ...target.transform, visible: patch.visible };
  if (patch.props && typeof patch.props === "object") target.props = { ...(target.props || {}), ...patch.props };
  if (patch.transform && typeof patch.transform === "object") {
    const t = patch.transform as Partial<Transform>;
    const merged: Transform = { ...target.transform };
    for (const key of Object.keys(t) as (keyof Transform)[]) {
      const value = t[key];
      if (value !== undefined && typeof value !== "object") {
        (merged as any)[key] = value;
      }
    }
    target.transform = merged;
  }
}

/**
 * Resolve every scene instance in one scene tree.
 *
 * @param scenes          full scene registry (other scenes are read live)
 * @param sceneId         id of the scene being resolved (cycle chain root)
 * @param sceneObjects    objects of that scene (wins over the registry copy —
 *                        lets the editor pass its live working copy)
 */
export function resolveSceneInstances(
  scenes: SceneLike[] | undefined | null,
  sceneId: string,
  sceneObjects?: RenderObject[],
): SceneInstanceResolution {
  const registry = scenes || [];
  const sourceObjects = sceneObjects !== undefined
    ? sceneObjects
    : registry.find((scene) => scene.id === sceneId)?.objects || [];

  // FAST PATH — no anchors anywhere in this tree → identity return (no clone).
  if (!hasSceneInstanceNodes(sourceObjects)) {
    return {
      objects: sourceObjects,
      anchors: new Map(),
      virtualToSource: new Map(),
      errors: [],
    };
  }

  const errors: SceneInstanceError[] = [];
  const anchors = new Map<string, string>();
  const virtualToSource = new Map<string, string>();

  /**
   * Map one level of source-scene objects into virtual ids under `prefix`
   * (the anchor id, real or virtual). If a source object is ITSELF a scene
   * instance anchor, its content is expanded recursively with full guards —
   * this is what makes nested instances work at any depth.
   */
  const mapSourceTree = (
    items: RenderObject[],
    prefix: string,
    chain: string[],
    depth: number,
    srcSceneId: string,
    overrides: Record<string, any>,
  ): RenderObject[] =>
    (items || []).map((src) => {
      if (!src || typeof src !== "object") return src;
      const virtualId = makeVirtualInstanceId(prefix, src.id);
      const nestedConfig = src.type === "scene" ? src.sceneInstance : undefined;
      const clone: RenderObject = JSON.parse(JSON.stringify({ ...src, children: undefined }));
      delete (clone as any).children;
      clone.id = virtualId;
      clone.parentId = src.parentId ? makeVirtualInstanceId(prefix, src.parentId) : prefix;
      clone._instanceOf = srcSceneId;
      clone._instanceId = prefix;
      clone._instanceSrcId = src.id;
      const patch = overrides[src.id];
      if (patch) applyOverride(clone, patch);
      anchors.set(virtualId, prefix);
      virtualToSource.set(virtualId, src.id);

      if (nestedConfig && nestedConfig.sceneId) {
        // Nested live instance — keep its own children (virtual under this
        // prefix) in front, then re-run the full anchor logic under this
        // virtual anchor (cycle chain grows, depth increments).
        const ownKids = mapSourceTree(src.children || [], prefix, chain, depth, srcSceneId, overrides);
        const nested = expandAnchor(clone, nestedConfig, chain, depth + 1);
        if (ownKids.length > 0) {
          nested.children = [...ownKids, ...(nested.children || [])];
        }
        return nested;
      }
      const kids = mapSourceTree(src.children || [], prefix, chain, depth, srcSceneId, overrides);
      if (kids.length > 0) clone.children = kids;
      else delete clone.children;
      return clone;
    });

  /** Full anchor semantics: guards, own children, expanded content. */
  const expandAnchor = (
    node: RenderObject,
    config: any,
    chain: string[],
    depth: number,
  ): RenderObject => {
    const anchorId = node.id;
    // Hidden instance → keep the anchor, no content (hide = no expansion).
    if (config.visible === false || node.transform?.visible === false) {
      return cleanAnchorClone(node);
    }
    // Self-reference / cycle — embedding a scene that is already open above.
    if (config.sceneId === sceneId || chain.includes(config.sceneId)) {
      errors.push({
        kind: chain.length === 0 ? "self" : "cycle",
        instanceId: anchorId,
        sceneId: config.sceneId,
        chain: [...chain],
      });
      return cleanAnchorClone(node);
    }
    const sourceScene = registry.find((scene) => scene.id === config.sceneId);
    if (!sourceScene) {
      errors.push({ kind: "missing", instanceId: anchorId, sceneId: config.sceneId, chain: [...chain] });
      return cleanAnchorClone(node);
    }
    if (depth >= SCENE_INSTANCE_MAX_DEPTH) {
      errors.push({ kind: "depth", instanceId: anchorId, sceneId: config.sceneId, chain: [...chain] });
      return cleanAnchorClone(node);
    }

    const anchor: RenderObject = cleanAnchorClone(node);
    // Restore provenance tags the caller (mapSourceTree) already applied —
    // cleanAnchorClone strips them, but a nested virtual anchor must keep
    // its own provenance while its content is expanded below it.
    if ((node as any)._instanceOf) (anchor as any)._instanceOf = (node as any)._instanceOf;
    if ((node as any)._instanceId) (anchor as any)._instanceId = (node as any)._instanceId;
    if ((node as any)._instanceSrcId) (anchor as any)._instanceSrcId = (node as any)._instanceSrcId;
    const ownChildren = node.children && node.children.length > 0
      ? resolveItems(node.children, chain, depth)
      : [];
    const expanded = mapSourceTree(
      sourceScene.objects || [],
      anchorId,
      [...chain, config.sceneId],
      depth,
      config.sceneId,
      config.overrides || {},
    );
    // Own children placed directly under the anchor stay (they are real
    // objects of the host scene), followed by the expanded source content.
    const mergedChildren = [...(ownChildren as RenderObject[]), ...expanded];
    if (mergedChildren.length > 0) anchor.children = mergedChildren;
    else delete anchor.children;
    return anchor;
  };

  /** Walk a host-scene tree, expanding instance anchors along the way. */
  const resolveItems = (
    items: RenderObject[],
    chain: string[],
    depth: number,
  ): RenderObject[] =>
    items.map((node) => {
      if (!node || typeof node !== "object") return node;
      const config = node.type === "scene" ? node.sceneInstance : undefined;
      if (!config || !config.sceneId) {
        // Plain object — only rebuild along the path to instance anchors
        // (structural sharing: untouched subtrees keep their references).
        if (node.children && node.children.length > 0 && hasSceneInstanceNodes(node.children)) {
          return { ...node, children: resolveItems(node.children, chain, depth) };
        }
        return node;
      }
      return expandAnchor(node, config, chain, depth);
    });

  return {
    objects: resolveItems(sourceObjects, [], 0) as RenderObject[],
    anchors,
    virtualToSource,
    errors,
  };
}

/**
 * Editor add-flow guard + label helper: describe whether `targetSceneId` can
 * be embedded into `hostSceneId`. Returns a user-facing reason when blocked.
 */
export function sceneEmbedBlockReason(
  scenes: SceneLike[],
  hostSceneId: string,
  targetSceneId: string,
): string | null {
  const target = (scenes || []).find((scene) => scene.id === targetSceneId);
  if (!target) return "Scene not found.";
  if (targetSceneId === hostSceneId) {
    return "Cannot embed a scene into itself — that would be a circular reference.";
  }
  if (wouldCreateCycle(scenes, hostSceneId, targetSceneId)) {
    return `Cannot embed "${target.name}" — it already contains this scene, so the reference would loop forever.`;
  }
  return null;
}
