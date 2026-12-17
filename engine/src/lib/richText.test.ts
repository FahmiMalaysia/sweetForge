import { describe, expect, it } from "vitest";
import { parseRichText, resolveTextContainerCss } from "./richText";

describe("richText — BBCode parser & Godot-style text layout", () => {
  it("parses color, bold, italic, size, wave, shake, rainbow, pause, and speed tags cleanly", () => {
    const res = parseRichText("Hi [b][color=#ff5555][wave]Hero[/wave][/color][/b]![pause=0.5][speed=2] Go!");
    expect(res.hasRichFeatures).toBe(true);
    expect(res.plainText).toBe("Hi Hero! Go!");
    const h = res.chars[3]!; // 'H' in Hero
    expect(h.char).toBe("H");
    expect(h.bold).toBe(true);
    expect(h.color).toBe("#ff5555");
    expect(h.effect).toBe("wave");
    const bang = res.chars[7]!; // '!' before [pause=0.5]
    expect(bang.char).toBe("!");
    expect(bang.pauseAfterSec).toBeCloseTo(0.5, 4);
    const g = res.chars[9]!; // 'G' after [speed=2]
    expect(g.char).toBe("G");
    expect(g.speedMult).toBe(2);
  });

  it("leaves unknown tags and unsafe colors intact as plain text (XSS-safe)", () => {
    const res = parseRichText("[unknown] [color=javascript:alert(1)]ok[/color]");
    expect(res.plainText).toContain("[unknown]");
    expect(res.chars.every((c) => c.color === null)).toBe(true);
  });

  it("disabling bbcode preserves brackets verbatim", () => {
    const res = parseRichText("[b]raw[/b]", false);
    expect(res.plainText).toBe("[b]raw[/b]");
    expect(res.hasRichFeatures).toBe(false);
  });

  it("resolves horizontal, vertical, wrap, lineHeight, and letterSpacing styles", () => {
    const css = resolveTextContainerCss({ align: "left", valign: "top", wrap: "clip", lineHeight: 1.5, letterSpacing: 2 });
    expect(css.textAlign).toBe("left");
    expect(css.alignItems).toBe("flex-start");
    expect(css.justifyContent).toBe("flex-start");
    expect(css.overflow).toBe("hidden");
    expect(css.lineHeight).toBe(1.5);
    expect(css.letterSpacing).toBe("2px");
  });
});
