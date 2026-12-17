import { genUniqueId } from "@/lib/utils";
import type { RenderObject } from "@/lib/types";

/**
 * Repair object/component identifiers without rewriting valid IDs.
 *
 * This is deliberately pure and idempotent so it can be used by the editor,
 * project migrations and import validation. Parent IDs are always rebuilt from
 * the actual tree rather than trusted from serialized data.
 */
export function repairObjectTreeIds(objects: RenderObject[] | unknown): RenderObject[] {
  if (!Array.isArray(objects) || objects.length === 0) return [];

  const usedObjectIds = new Set<string>();
  const usedComponentIds = new Set<string>();
  let nextRootNumber = 1;

  const nextRootId = () => {
    while (usedObjectIds.has(`o${nextRootNumber}`)) nextRootNumber++;
    const id = `o${nextRootNumber}`;
    nextRootNumber++;
    return id;
  };
  const nextChildId = () => {
    let id = genUniqueId("c");
    while (usedObjectIds.has(id)) id = genUniqueId("c");
    return id;
  };
  const nextComponentId = () => {
    let id = genUniqueId("comp");
    while (usedComponentIds.has(id)) id = genUniqueId("comp");
    return id;
  };

  const visit = (nodes: unknown[], parentId: string | null, isRoot: boolean): RenderObject[] =>
    nodes.map((raw: any) => {
      const candidateId = typeof raw?.id === "string" ? raw.id.trim() : "";
      const id = candidateId && !usedObjectIds.has(candidateId)
        ? candidateId
        : isRoot ? nextRootId() : nextChildId();
      usedObjectIds.add(id);

      const components = (Array.isArray(raw?.components) ? raw.components : []).map((component: any) => {
        const candidateComponentId = typeof component?.id === "string" ? component.id.trim() : "";
        const componentId = candidateComponentId && !usedComponentIds.has(candidateComponentId)
          ? candidateComponentId
          : nextComponentId();
        usedComponentIds.add(componentId);
        return { ...component, id: componentId };
      });

      return {
        ...raw,
        id,
        parentId,
        components,
        children: visit(Array.isArray(raw?.children) ? raw.children : [], id, false),
      } as RenderObject;
    });

  return visit(objects, null, true);
}

/** Default scene container used by current projects when a scene is empty. */
export function createGameNode(name = "GameNode"): RenderObject {
  return {
    id: genUniqueId("node"),
    name,
    type: "node",
    color: "#9a4ae2",
    components: [],
    children: [],
    transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0, anchor: "free" },
    visible: true,
  } as RenderObject;
}
