import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { VisualScriptEditor } from "./VisualScriptEditor";

const CODE = [
  "on run:",
  "    g.score = 0",
  "    if g.score == 0:",
  "        print(\"ready\")",
  "",
  "on tick:",
  "    velocity(vx=300)",
].join("\n");

function renderEditor(code: string, snapshot?: string) {
  return renderToStaticMarkup(
    <VisualScriptEditor value={code} snapshot={snapshot} onChange={() => {}} />,
  );
}

describe("VisualScriptEditor Scratch 3 / Blockly light SVG UI (static render)", () => {
  const html = renderEditor(CODE);

  it("renders the light Scratch/Blockly theme exempted from .sharp-ui radius stripping", () => {
    expect(html).toContain("blockscript-ui");
    expect(html).toContain("data-visual-script-editor");
    expect(html).toContain("#FAFAFA");
    expect(html).not.toContain("conic-gradient");
    expect(html).not.toContain("backdrop-blur");
  });

  it("renders authentic SVG puzzle blocks (hat arch, stack notches, C-block + End cap)", () => {
    expect(html).toContain('data-scratch-block="hat"');
    expect(html).toContain('data-scratch-block="stack"');
    expect(html).toContain('data-scratch-block="c-top"');
    expect(html).toContain(">End<");
    expect(html).toContain("<path ");
    expect(html).toContain("When Game Starts");
    expect(html).toContain("Every Frame");
  });

  it("renders the white category rail with color circles, block drawer, and grip drag handles", () => {
    expect(html).toContain("Search blocks");
    expect(html).toContain("data-palette");
    expect(html).toContain("data-palette-categories");
    expect(html).toContain(">Events<");
    expect(html).toContain(">Motion<");
    expect(html).toContain(">Variables<");
    expect(html).toContain("data-drag-source");
    expect(html).toContain("lucide-grip-vertical");
  });

  it("lets the user change a block's type in place", () => {
    expect(html).toContain("<select");
    expect(html).toContain('<option value="run"');
    expect(html).toContain("Block type");
  });

  it("marks code edited outside visual mode with a pencil badge", () => {
    const edited = renderEditor(CODE, "on run:\n    g.score = 999");
    expect(edited).toContain("Edited in Code");
  });

  it("keeps inputs mounted & editable even when a line has a syntax error (never traps the user)", () => {
    const broken = renderEditor("on run\n    g.score = \n    if :\n    velocity(\n    # edit me");
    expect((broken.match(/<input /g) || []).length).toBeGreaterThanOrEqual(6);
    expect(broken).toContain("data-block-error");
    expect(broken).toContain("data-block-fix-colon");
    expect(broken).toContain("data-block-raw-toggle");
  });

  it("supports dotted calls, 0-arg calls, return values, and operator dropdowns (Code syntax parity)", () => {
    const rich = renderEditor("on run:\n    self.x += 5\n    custom_fn()\n    items.append(1)\n    return g.score");
    expect(rich).toContain('value="self.x"');
    expect(rich).toContain('value="custom_fn"');
    expect(rich).toContain('value="items.append"');
    expect(rich).toContain('value="g.score"');
    expect(rich).toContain('title="Operator"');
  });

  it("renders get/sensing reporter blocks nested inside value slots (e.g. Set variable = get_velocity_x())", () => {
    const nested = renderEditor("on tick:\n    g.speed = get_velocity_x()\n    if is_grounded():\n        print(get_position_x())");
    expect(nested).toContain("data-value-slot");
    expect(nested).toContain("data-nested-reporter");
    expect(nested).toContain("Get Velocity X");
    expect(nested).toContain("data-clear-reporter");
  });
});
