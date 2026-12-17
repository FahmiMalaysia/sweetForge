import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { collectEditorHiddenObjectIds } from "./editorVisibility";

describe("Editor-only visibility (Hierarchy show/hide)", () => {
  it("hides the object and every descendant in the editor when a parent is hidden", () => {
    const objects = [
      {
        id: "parent",
        children: [
          { id: "child", children: [{ id: "grandchild" }] },
        ],
      },
      { id: "other-root", children: [{ id: "visible-child" }] },
    ];

    expect([...collectEditorHiddenObjectIds(objects, new Set(["parent"]))]).toEqual([
      "parent",
      "child",
      "grandchild",
    ]);
  });

  it("supports hiding deep children and keeps unrelated roots visible", () => {
    const objects = [
      { id: "root", children: [{ id: "a", children: [{ id: "b", children: [{ id: "c" }] }] }] },
    ];

    expect([...collectEditorHiddenObjectIds(objects, new Set(["b"]))]).toEqual(["b", "c"]);
    expect([...collectEditorHiddenObjectIds(objects, new Set())]).toEqual([]);
    expect([...collectEditorHiddenObjectIds(objects, new Set(["missing-id"]))]).toEqual([]);
  });

  it("stays wired into the editor only — Run / export policy untouched", () => {
    const readSource = (relative: string) => fs.readFileSync(path.resolve(__dirname, relative), "utf8");
    const editor = readSource("../app/components/GameEngineApp.tsx");
    const panel = readSource("../app/components/panels/HierarchyPanel.tsx");
    const standalone = readSource("../export-runtime/entry.ts");
    const preview = readSource("../app/components/panels/RunPreview.tsx");

    // Editor renders with the editor-only cascade set…
    expect(editor).toContain("collectEditorHiddenObjectIds(displayObjects");
    // …and the old Properties "Visible" runtime toggle is gone.
    expect(editor).not.toContain('<span>Visible</span>');
    // Hierarchy hold popup owns the toggle now.
    expect(panel).toContain("onToggleEditorHidden");
    // Game result MUST NOT be affected: standalone Play & Run preview never
    // reference the editor-only hidden state.
    expect(standalone).not.toContain("editorHidden");
    expect(preview).not.toContain("editorHidden");
  });
});
