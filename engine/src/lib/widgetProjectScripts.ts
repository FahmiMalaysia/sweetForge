/**
 * widgetProjectScripts.ts — helpers that walk the full object tree of a
 * SweetForge project and collect either:
 *
 *   1. ALL script codes in the project (used by widgets.ts to detect
 *      variable-prefix collisions when adding a new widget).
 *   2. ALL global variables declared in ANY script in the project (used by
 *      CodeEditor's autocomplete popup so `g.*` suggestions include globals
 *      from sibling scripts, not just the currently-open one).
 *
 * Both helpers walk the recursive object tree the same way `findByIdInTree`
 * does, and filter on `component.type === "script"` (the same pattern used
 * by useScriptRunner at runtime).
 *
 * Why centralize: GameEngineApp, CodeEditor, and the widget factories all
 * need the same logic. Centralizing prevents drift (one place to update if
 * the ScriptComponent shape ever changes).
 */

import { extractGlobalVars } from "@/app/components/AutocompletePopup";

/** Walk the entire object tree (root objects + their nested children at any
 * depth) and return every ScriptComponent's `code` string. Empty / null
 * codes are skipped. The codes are returned in tree-walk order (root first,
 * then children depth-first) which matches the runtime execution order. */
export function collectAllScriptCodes(objects: any[]): string[] {
  const out: string[] = [];
  function walk(obj: any) {
    if (!obj) return;
    const comps = obj.components;
    if (Array.isArray(comps)) {
      for (const c of comps) {
        if (c && c.type === "script" && typeof c.code === "string" && c.code.length > 0) {
          out.push(c.code);
        }
      }
    }
    if (Array.isArray(obj.children)) {
      for (const ch of obj.children) walk(ch);
    }
  }
  for (const o of objects) walk(o);
  return out;
}

/** Walk the entire object tree and collect the set of UNIQUE global variable
 * names assigned in any script. Uses the same `extractGlobalVars` regex as
 * the live autocomplete extraction so the two stay in sync:
 *
 *   g.<name> = ...
 *   set_var("<name>", ...)
 *
 * Returns a deduplicated array. Order is insertion order (Set semantics).
 *
 * `excludeObjId` (optional): the id of the object whose script is currently
 * being edited — its globals are EXCLUDED because the live editor already
 * extracts them from the in-progress textarea value (which may differ from
 * the saved version). This avoids duplicate suggestions AND lets unsaved
 * edits win over the saved version. */
export function collectAllGlobalVars(
  objects: any[],
  excludeObjId?: string | null,
): string[] {
  const seen = new Set<string>();
  function walk(obj: any) {
    if (!obj) return;
    const skipThisObj = excludeObjId && obj.id === excludeObjId;
    if (!skipThisObj) {
      const comps = obj.components;
      if (Array.isArray(comps)) {
        for (const c of comps) {
          if (c && c.type === "script" && typeof c.code === "string" && c.code.length > 0) {
            for (const v of extractGlobalVars(c.code)) seen.add(v);
          }
        }
      }
    }
    // Always walk children — the excluded object's CHILDREN are separate
    // objects (e.g. widget Script child lives on the Joystick parent), and
    // we want their globals included.
    if (Array.isArray(obj.children)) {
      for (const ch of obj.children) walk(ch);
    }
  }
  for (const o of objects) walk(o);
  return Array.from(seen);
}

/**
 * SCENE COMPOSITION (Fasa 2): composition-aware global-variable discovery
 * for the script editor autocomplete.
 *
 * At runtime, `g.*` variables live in ONE global namespace shared by every
 * script that runs — including scripts inside scenes embedded via scene
 * instances (the runtime expands instances before running scripts). So while
 * editing ANY script, `g.` suggestions should include globals declared by:
 *
 *   1. Scripts of the active scene (collectAllGlobalVars — as before);
 *   2. Scripts of scenes embedded INTO the active scene (joystick UI scene
 *      embedded in Main sets g.joy_x → Main's player script sees it);
 *   3. Scripts of scenes that EMBED the active scene (reverse direction —
 *      editing the joystick script inside "UI" while "Main" embeds "UI"
 *      should still suggest g.player_x declared in Main).
 *
 * The walk is transitive in both directions with a visited set, so nested
 * instances (A embeds B embeds C) and cycles are handled without loops.
 */
export function collectCompositionGlobalVars(
  scenes: { id: string; objects?: any[] }[] | undefined | null,
  activeSceneId: string | null | undefined,
  activeObjects: any[],
  excludeObjId?: string | null,
): string[] {
  const seen = new Set<string>();
  const addTree = (objects: any[], excludeId?: string | null) => {
    for (const v of collectAllGlobalVars(objects || [], excludeId)) seen.add(v);
  };

  // 1) Active scene's own scripts (unsaved edits win via excludeObjId).
  addTree(activeObjects, excludeObjId);

  // 2+3) Walk the composition closure (forward: scenes this scene embeds,
  // reverse: scenes that embed this scene) until it stops growing.
  const registry = scenes || [];
  const visited = new Set<string>();
  if (activeSceneId) visited.add(activeSceneId);

  /** Collect scene ids referenced by scene-instance anchors inside a tree. */
  const collectAnchorRefs = (objects: any[], out: string[]) => {
    const walk = (obj: any) => {
      if (!obj) return;
      if (obj.type === "scene" && obj.sceneInstance?.sceneId) out.push(obj.sceneInstance.sceneId);
      if (Array.isArray(obj.children)) obj.children.forEach(walk);
    };
    (objects || []).forEach(walk);
  };

  const queue: string[] = activeSceneId ? [activeSceneId] : [];
  let guard = 0;
  while (queue.length > 0 && guard++ < 128) {
    const sceneId = queue.shift() as string;
    const scene = registry.find((s) => s && s.id === sceneId);
    if (!scene) continue;
    addTree(scene.objects || []);
    // Forward: scenes embedded by this scene.
    const refs: string[] = [];
    collectAnchorRefs(scene.objects || [], refs);
    for (const ref of refs) if (!visited.has(ref)) { visited.add(ref); queue.push(ref); }
    // Reverse: scenes that embed this scene.
    for (const other of registry) {
      if (visited.has(other.id)) continue;
      const otherRefs: string[] = [];
      collectAnchorRefs(other.objects || [], otherRefs);
      if (otherRefs.includes(sceneId)) { visited.add(other.id); queue.push(other.id); }
    }
  }

  return Array.from(seen);
}

