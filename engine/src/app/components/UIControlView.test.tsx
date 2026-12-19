import React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { UIControlView } from "./UIControlView";
import { createUIControlObject } from "@/lib/objectFactories";

describe("UIControlView editor/run parity", () => {
  it("keeps .game-ui-control and its children excluded from .sharp-ui radius stripping", () => {
    const css = readFileSync(resolve(__dirname, "../globals.css"), "utf8");
    expect(css).toMatch(/\.sharp-ui\s+\*:not\(\.blockscript-ui\):not\(\.blockscript-ui \*\):not\(\.game-ui-control\):not\(\.game-ui-control \*\)/);
  });

  it("renders toggle switch and knob with authored radius and flex:none", () => {
    const roundToggle = createUIControlObject("toggle", 0, [], []);
    roundToggle.uiControl!.toggleRadius = 99;
    roundToggle.uiControl!.value = true;
    const roundHtml = renderToStaticMarkup(<UIControlView config={roundToggle.uiControl!} interactive={false} />);
    expect(roundHtml).toContain('class="game-ui-control"');
    expect(roundHtml).toContain('aria-checked="true"');
    expect(roundHtml).toContain("border-radius:99px");
    expect(roundHtml).toContain("flex:none");

    const squareToggle = createUIControlObject("toggle", 1, [], []);
    squareToggle.uiControl!.toggleRadius = 0;
    const squareHtml = renderToStaticMarkup(<UIControlView config={squareToggle.uiControl!} interactive={false} />);
    expect(squareHtml).toContain("border-radius:0;");
    expect(squareHtml).toContain('aria-checked="false"');
  });

  it("renders tab indicator borderBottom using authored tabIndicatorSize", () => {
    const tab = createUIControlObject("tab", 0, [], []);
    tab.uiControl!.tabIndicatorSize = 4;
    const html = renderToStaticMarkup(<UIControlView config={tab.uiControl!} interactive={false} />);
    expect(html).toContain("border-bottom:4px solid");
  });

  it("applies authored textAlign on text_input", () => {
    const input = createUIControlObject("text_input", 0, [], []);
    input.uiControl!.textAlign = "right";
    const html = renderToStaticMarkup(<UIControlView config={input.uiControl!} interactive={false} />);
    expect(html).toContain("text-align:right");
  });
});
