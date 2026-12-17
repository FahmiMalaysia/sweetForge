import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { collectHiddenObjectIds, isObjectExplicitlyHidden } from "./objectVisibility";

describe("Transform.visible render policy", () => {
  it("hides the object and every descendant when a parent is hidden", () => {
    const objects = [
      {
        id: "parent",
        transform: { visible: false },
        children: [
          { id: "child", transform: { visible: true }, children: [{ id: "grandchild" }] },
        ],
      },
      { id: "other-root", transform: { visible: true }, children: [{ id: "visible-child" }] },
    ];

    expect([...collectHiddenObjectIds(objects)]).toEqual(["parent", "child", "grandchild"]);
  });

  it("supports hidden children, legacy root visibility, and visible defaults", () => {
    expect(isObjectExplicitlyHidden({ transform: { visible: false } })).toBe(true);
    expect(isObjectExplicitlyHidden({ visible: false })).toBe(true);
    expect(isObjectExplicitlyHidden({ transform: { visible: true } })).toBe(false);
    expect(isObjectExplicitlyHidden({ transform: {} })).toBe(false);

    expect([...collectHiddenObjectIds([
      { id: "root", children: [{ id: "hidden-child", transform: { visible: false }, children: [{ id: "grandchild" }] }] },
    ])]).toEqual(["hidden-child", "grandchild"]);
  });

  it("wires the shared subtree policy into editor, RunPreview, and standalone Play", () => {
    const readSource = (relative: string) => fs.readFileSync(path.resolve(__dirname, relative), "utf8");
    const editor = readSource("../app/components/GameEngineApp.tsx");
    const preview = readSource("../app/components/panels/RunPreview.tsx");
    const standalone = readSource("../export-runtime/entry.ts");

    // SCENE COMPOSITION: the editor computes the policy over the RESOLVED
    // tree (displayObjects) so hidden scene-instance anchors hide cleanly.
    expect(editor).toContain("collectHiddenObjectIds(displayObjects)");
    expect(preview).toContain("collectHiddenObjectIds(runObjects)");
    expect(preview).toContain("if (hiddenObjectIds.has(obj.id)) return null");
    expect(preview).toContain("!hiddenObjectIds.has(item.obj.id)");
    expect(standalone).toContain("collectHiddenObjectIds(objects)");
    expect(standalone).toContain("if (hiddenObjectIds.has(object.id)) continue");
  });
});
