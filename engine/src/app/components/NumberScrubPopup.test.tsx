import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { cleanFloat, stepScrubValue, clampPopupPosition } from "./NumberScrubPopup";
import { DraggableNumber } from "./DraggableNumber";

describe("NumberScrubPopup helpers", () => {
  it("cleans floating point noise and normalizes -0", () => {
    expect(cleanFloat(0.1 + 0.2, 2)).toBe(0.3);
    expect(Object.is(cleanFloat(-0, 1), 0)).toBe(true);
  });

  it("scrubs right as positive and left as negative without snapping back when slowing down", () => {
    const afterFastRight = stepScrubValue(10, 50, 1, 1.5, 1);
    expect(afterFastRight).toBeGreaterThan(60);
    // Slow tiny move right must continue increasing, never jump backward
    const afterSlowRight = stepScrubValue(afterFastRight, 1, 1, 0.05, 1);
    expect(afterSlowRight).toBe(afterFastRight + 1);
    // Moving left decreases
    const afterLeft = stepScrubValue(afterSlowRight, -5, 1, -0.1, 1);
    expect(afterLeft).toBe(afterSlowRight - 5);
  });

  it("clamps scrub values to min and max bounds", () => {
    expect(stepScrubValue(0.9, 10, 0.1, 0, 2, 0, 1)).toBe(1);
    expect(stepScrubValue(0.1, -10, 0.1, 0, 2, 0, 1)).toBe(0);
  });

  it("clamps popup inside viewport and flips above anchor when near bottom or keyboard", () => {
    const viewport = { left: 0, top: 0, width: 360, height: 420 };
    const popup = { width: 224, height: 176 };
    // Near bottom right corner -> flips above and clamps left edge
    const pos = clampPopupPosition({ left: 280, top: 360, width: 60, bottom: 390 }, popup, viewport);
    expect(pos.top).toBe(360 - 176 - 6);
    expect(pos.left).toBe(360 - 224 - 8);
    // Near top -> stays inside top margin
    const topPos = clampPopupPosition({ left: 0, top: 2, width: 40, bottom: 26 }, popup, viewport);
    expect(topPos.top).toBe(32);
    expect(topPos.left).toBe(8);
  });
});

describe("DraggableNumber mobile tap behavior", () => {
  it("renders a button instead of a text input so tapping opens popup, not device keyboard", () => {
    const html = renderToStaticMarkup(
      <DraggableNumber label="X" value={12} onChange={vi.fn()} step={1} />,
    );
    expect(html).toContain("<button");
    expect(html).not.toContain("<input");
    expect(html).toContain("12.0");
  });
});
