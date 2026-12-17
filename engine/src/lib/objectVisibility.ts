/**
 * Shared render-only visibility policy for the editor, online player, and
 * standalone runtime. A hidden object suppresses its entire subtree, while
 * scripts and physics continue to run as documented by Transform.visible.
 */
export function isObjectExplicitlyHidden(object: any): boolean {
  return object?.transform?.visible === false || object?.visible === false;
}

export function collectHiddenObjectIds(objects: any[] | null | undefined): Set<string> {
  const hidden = new Set<string>();

  const walk = (items: any[] | null | undefined, ancestorHidden: boolean) => {
    for (const object of items || []) {
      const isHidden = ancestorHidden || isObjectExplicitlyHidden(object);
      if (isHidden && typeof object?.id === "string") hidden.add(object.id);
      walk(object?.children, isHidden);
    }
  };

  walk(objects, false);
  return hidden;
}
