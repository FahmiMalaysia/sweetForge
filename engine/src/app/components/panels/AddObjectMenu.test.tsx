import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AddObjectMenu } from "./AddObjectMenu";

const kinds = ["toggle", "text_input", "dropdown", "tab", "tooltip"] as const;

describe("AddObjectMenu raw UI controls", () => {
  it("shows all five enabled UI items when the creation callback is connected", () => {
    const html = renderToStaticMarkup(
      <AddObjectMenu
        open
        onClose={vi.fn()}
        onAddCube={vi.fn()}
        onAddSprite={vi.fn()}
        onAddScript={vi.fn()}
        onAddUIControl={vi.fn()}
      />,
    );

    for (const kind of kinds) {
      const button = html.match(new RegExp(`<button[^>]*data-tutorial="add-item-ui-${kind}"[^>]*>`))?.[0];
      expect(button, `missing Add item for ${kind}`).toBeTruthy();
      expect(button).not.toContain("disabled");
    }
    expect(html).toContain("UI");
  });
});
