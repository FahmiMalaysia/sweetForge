import { describe, expect, it } from "vitest";
import { createUIControlObject } from "./objectFactories";

const kinds = ["toggle", "text_input", "dropdown", "tab", "tooltip"] as const;

describe("createUIControlObject", () => {
  it.each(kinds)("creates one raw, property-driven %s hierarchy object", (kind) => {
    const object = createUIControlObject(kind, 0, [], []);
    expect(object.type).toBe("ui-control");
    expect(object.uiControl?.kind).toBe(kind);
    expect(object.components).toEqual([]);
    expect(object.children).toEqual([]);
    expect(object.transform.ui).toBe(true);
    expect(object.transform.anchor).toBe("free");
    expect(object.uiControl?.borderColor).toBeTruthy();
    expect(object.uiControl?.fontFamily).toBeTruthy();
  });

  it("keeps toggle state boolean and gives repeated IDs unique names", () => {
    const toggle = createUIControlObject("toggle", 0, [], []);
    const second = createUIControlObject("toggle", 1, [toggle.id], [toggle.name]);
    expect(toggle.uiControl?.value).toBe(false);
    expect(second.id).not.toBe(toggle.id);
    expect(second.name).not.toBe(toggle.name);
  });
});
