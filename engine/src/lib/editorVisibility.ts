/**
 * EDITOR-ONLY object visibility (show/hide di Hierarchy).
 *
 * BERASINGAN sepenuhnya daripada Transform.visible (objectVisibility.ts):
 * - Transform.visible = RUNTIME property — menjejaskan Run, Play & export.
 * - Editor hidden state ni = keselesaan editor SAHAJA — hidup dalam session
 *   state, TIDAK disimpan dalam project data, dan TIDAK diserap ke Run /
 *   Debug Run / export. Hasil game tak pernah terjejas.
 *
 * Peraturan cascade: bila parent di-hide, SELURUH subtree dia (child,
 * grandchild, ...) turut tersembunyi di editor view — sama seperti polisi
 * render-only Transform.visible, tapi untuk editor sahaja.
 */
export function collectEditorHiddenObjectIds(
  objects: any[] | null | undefined,
  explicitlyHidden: Set<string>,
): Set<string> {
  const hidden = new Set<string>();

  const walk = (items: any[] | null | undefined, ancestorHidden: boolean) => {
    for (const object of items || []) {
      const isHidden =
        ancestorHidden ||
        (typeof object?.id === "string" && explicitlyHidden.has(object.id));
      if (isHidden && typeof object?.id === "string") hidden.add(object.id);
      walk(object?.children, isHidden);
    }
  };

  walk(objects, false);
  return hidden;
}
