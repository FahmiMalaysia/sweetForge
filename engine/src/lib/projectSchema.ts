import { repairObjectTreeIds } from "./projectRepair";
import type { GlobalVariable, RenderObject } from "./types";

/**
 * Serialized project schema boundary.
 *
 * Keep migrations pure, deterministic and idempotent. UI components should not
 * silently repair arbitrary project data while rendering; the loader invokes
 * this module once and can persist the result safely.
 */
export const PROJECT_SCHEMA_VERSION = 1;

export interface ProjectSceneData {
  id: string;
  name: string;
  objects: RenderObject[];
  variables: GlobalVariable[];
}

export interface ProjectMigrationResult<T extends Record<string, any> = Record<string, any>> {
  project: T & { schemaVersion: number; scenes: ProjectSceneData[] };
  changed: boolean;
  notes: string[];
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

function uniqueSceneName(candidate: unknown, used: Set<string>, fallbackIndex: number): string {
  const base = String(candidate || "").trim() || `scene ${fallbackIndex}`;
  if (!used.has(base.toLowerCase())) {
    used.add(base.toLowerCase());
    return base;
  }
  let suffix = 2;
  while (used.has(`${base} ${suffix}`.toLowerCase())) suffix++;
  const result = `${base} ${suffix}`;
  used.add(result.toLowerCase());
  return result;
}

/**
 * Normalize a project before it enters editor state.
 * - preserves unknown project fields for forward compatibility;
 * - repairs duplicate object/component IDs and parent IDs;
 * - guarantees valid scene arrays/IDs/names;
 * - records a schema version for future migration steps.
 */
export function migrateProjectData<T extends Record<string, any>>(input: T): ProjectMigrationResult<T> {
  const source = input && typeof input === "object" ? clone(input) : ({} as T);
  const notes: string[] = [];
  let changed = Number(source.schemaVersion || 0) !== PROJECT_SCHEMA_VERSION;
  const rawScenes = Array.isArray(source.scenes) && source.scenes.length > 0
    ? source.scenes
    : [{ id: "1", name: "scene 1", objects: [], variables: [] }];
  if (!Array.isArray(source.scenes) || source.scenes.length === 0) {
    changed = true;
    notes.push("Created a default scene because the project had no scenes.");
  }

  const usedIds = new Set<string>();
  const usedNames = new Set<string>();
  const scenes: ProjectSceneData[] = rawScenes.map((raw: any, index) => {
    const wantedId = typeof raw?.id === "string" ? raw.id.trim() : "";
    let id = wantedId || `scene_${index + 1}`;
    if (usedIds.has(id)) {
      let suffix = 2;
      while (usedIds.has(`${id}_${suffix}`)) suffix++;
      id = `${id}_${suffix}`;
      changed = true;
      notes.push(`Repaired duplicate scene ID at index ${index}.`);
    }
    usedIds.add(id);

    const name = uniqueSceneName(raw?.name, usedNames, index + 1);
    if (name !== raw?.name) {
      changed = true;
      notes.push(`Normalized scene name "${String(raw?.name || "")}".`);
    }

    const beforeObjects = Array.isArray(raw?.objects) ? raw.objects : [];
    const objects = repairObjectTreeIds(beforeObjects);
    // Sanitize scene-instance anchors: a type:"scene" node without a usable
    // sceneInstance reference is a broken leftover — downgrade it to a plain
    // node container instead of letting views hit undefined config.
    for (const obj of objects) {
      const stack: any[] = [obj];
      while (stack.length > 0) {
        const node = stack.pop();
        if (!node || typeof node !== "object") continue;
        if (node.type === "scene") {
          const inst = node.sceneInstance;
          if (!inst || typeof inst !== "object" || typeof inst.sceneId !== "string" || !inst.sceneId.trim()) {
            node.type = "node";
            delete node.sceneInstance;
            changed = true;
            notes.push(`Repaired scene instance without a source scene in scene "${name}".`);
          } else if (inst.visible !== undefined && typeof inst.visible !== "boolean") {
            inst.visible = undefined;
            changed = true;
          } else if (inst.overrides !== undefined && (typeof inst.overrides !== "object" || Array.isArray(inst.overrides))) {
            inst.overrides = undefined;
            changed = true;
          }
        }
        if (Array.isArray(node.children)) stack.push(...node.children);
      }
    }
    if (!Array.isArray(raw?.objects) || JSON.stringify(objects) !== JSON.stringify(beforeObjects)) {
      changed = true;
      notes.push(`Repaired object tree in scene "${name}".`);
    }

    return {
      id,
      name,
      objects,
      variables: Array.isArray(raw?.variables) ? clone(raw.variables) : [],
    };
  });

  return {
    project: {
      ...source,
      schemaVersion: PROJECT_SCHEMA_VERSION,
      scenes,
      assets: Array.isArray(source.assets) ? source.assets : [],
      joysticks: Array.isArray(source.joysticks) ? source.joysticks : [],
    },
    changed,
    notes,
  };
}
