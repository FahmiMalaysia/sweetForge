import { describe, expect, it } from "vitest";
import {
  BLOCK_CATEGORY_META,
  BLOCK_CATEGORY_ORDER,
  buildBlockPalette,
  buildBlockPaletteByCategory,
  classifyBlockShape,
} from "./scriptBlocks";
import { buildVisualBlockTree, codeToVisualLines } from "@/app/components/VisualScriptEditor";

describe("scriptBlocks — Scratch-style palette", () => {
  const palette = buildBlockPalette();
  const byCategory = buildBlockPaletteByCategory();

  it("covers every category with at least one block", () => {
    for (const category of BLOCK_CATEGORY_ORDER) {
      expect(byCategory[category].length, category).toBeGreaterThan(0);
      expect(BLOCK_CATEGORY_META[category].color).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it("starts with event hat blocks for the main runtime events", () => {
    const events = byCategory.events;
    expect(events.length).toBeGreaterThanOrEqual(10);
    for (const entry of events) {
      expect(entry.shape).toBe("hat");
      expect(entry.code).toMatch(/^on\s+.+:\s*\n\s+pass$/);
    }
    expect(events.some((entry) => entry.code.startsWith("on run:"))).toBe(true);
    expect(events.some((entry) => entry.code.startsWith("on tick:"))).toBe(true);
    expect(events.some((entry) => entry.code.startsWith('on key("W"):'))).toBe(true);
    expect(events.some((entry) => entry.code.startsWith('on obj_touch("down"):'))).toBe(true);
  });

  it("maps core engine functions to beginner-friendly categories", () => {
    const find = (prefix: string) =>
      palette.find((entry) => entry.code.startsWith(prefix) && !entry.code.startsWith(`${prefix}_`));
    expect(find("velocity")?.category).toBe("motion");
    expect(find("play_sound")?.category).toBe("sound");
    expect(find("set_text")?.category).toBe("looks");
    expect(find("key_down")?.category).toBe("sensing");
    expect(find("load_scene")?.category).toBe("control");
    expect(find("save_storage")?.category).toBe("variables");
    expect(find("camera_follow")?.category).toBe("motion");
    // Unmapped functions land in Advanced — never dropped from the palette.
    expect(find("create")?.category).toBe("advanced");
  });

  it("keeps C-shaped control blocks with valid ':' headers", () => {
    for (const entry of byCategory.control) {
      if (entry.shape === "c") {
        expect(entry.code.split("\n")[0]?.endsWith(":"), entry.code).toBe(true);
        expect(entry.code.endsWith("\n    pass")).toBe(true);
      }
    }
  });

  it("classifies existing source lines into block shapes", () => {
    expect(classifyBlockShape("event", "on run:")).toBe("hat");
    expect(classifyBlockShape("control", "if g.score == 0:")).toBe("c");
    expect(classifyBlockShape("control", "for i in range(10):")).toBe("c");
    expect(classifyBlockShape("control", "def spawn():")).toBe("c");
    expect(classifyBlockShape("control", "break")).toBe("cap");
    expect(classifyBlockShape("function", 'velocity(vx=300)')).toBe("stack");
    expect(classifyBlockShape("variable", "g.score = 0")).toBe("stack");
    expect(classifyBlockShape("comment", "# note")).toBe("raw");
  });

  it("generates parseable code for a beginner game loop built from palette entries", () => {
    const code = [
      "on run:",
      "    g.score = 0",
      "",
      "on tick:",
      "    if key_down(\"right\"):",
      "        velocity(vx=300)",
      "    else:",
      "        velocity(vx=0)",
      "    if g.score >= 10:",
      "        play_sound(\"win\", 1.0)",
      "",
      "on collision_enter(\"enemy\"):",
      "    play_anim(\"hurt\")",
      "    g.score += 1",
    ].join("\n");
    const lines = codeToVisualLines(code);
    expect(lines.map((line) => line.raw).join("\n")).toBe(code);
    expect(lines.every((line) => line.kind !== "error")).toBe(true);
    const tree = buildVisualBlockTree(code);
    // Baris kosong jadi node blank berasingan — cari event hat secara langsung.
    const events = tree.filter((node) => node.kind === "event");
    expect(events.length).toBe(3);
    expect(events[0]?.children[0]?.kind).toBe("variable");
    // if / else ialah adik-beradik (indent sama) di dalam tick.
    const tick = events[1]!;
    // if / else ialah adik-beradik (indent sama) di dalam tick.
    const keyIf = tick.children[0]!;
    expect(keyIf.text).toBe("if key_down(\"right\"):");
    expect(keyIf.children[0]?.text).toBe("velocity(vx=300)");
    const elseBlock = tick.children[1]!;
    expect(elseBlock.text).toBe("else:");
    expect(elseBlock.children[0]?.text).toBe("velocity(vx=0)");
    const scoreIf = tick.children[2]!;
    expect(scoreIf.text).toBe("if g.score >= 10:");
    expect(scoreIf.children[0]?.text).toBe("play_sound(\"win\", 1.0)");
  });
});
