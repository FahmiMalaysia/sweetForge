import { describe, expect, it } from "vitest";
import { buildVisualBlockTree, codeToVisualLines, filterPaletteGroups, visualStackEnd } from "./VisualScriptEditor";
import type { BlockCategory, BlockPaletteEntry } from "@/lib/scriptBlocks";

const dummy = (category: BlockCategory): BlockPaletteEntry =>
  ({ label: "X", code: "x", category, shape: "stack" } as BlockPaletteEntry);
const GROUPS = [
  { category: "events" as BlockCategory, entries: [dummy("events")] },
  { category: "sound" as BlockCategory, entries: [dummy("sound")] },
  { category: "control" as BlockCategory, entries: [dummy("control")] },
];

describe("VisualScriptEditor 1:1 code projection", () => {
  it("starts empty without inventing starter blocks", () => {
    expect(codeToVisualLines("")).toEqual([]);
  });

  it("projects manual code into numbered, typed blocks without changing text", () => {
    const code = "on run:\n    g.score = 0\n    if g.score == 0:\n        print(\"ready\")";
    const lines = codeToVisualLines(code);
    expect(lines.map((line) => line.raw).join("\n")).toBe(code);
    expect(lines.map((line) => line.number)).toEqual([1, 2, 3, 4]);
    expect(lines.map((line) => line.kind)).toEqual(["event", "variable", "control", "function"]);
    expect(lines.map((line) => line.indent)).toEqual([0, 1, 1, 2]);
  });

  it("preserves invalid manual syntax as a red error block", () => {
    const code = "on run\n    g.score =";
    const lines = codeToVisualLines(code);
    expect(lines.map((line) => line.raw).join("\n")).toBe(code);
    expect(lines.some((line) => line.kind === "error")).toBe(true);
    expect(lines.find((line) => line.kind === "error")?.error).toBeTruthy();
  });

  it("keeps unknown but valid expressions as generic raw blocks", () => {
    const lines = codeToVisualLines("on run:\n    value");
    expect(lines[1]?.kind).toBe("raw");
    expect(lines[1]?.raw).toBe("    value");
  });

  it("preserves arbitrary nesting inside non-container blocks for visual drag placement", () => {
    const tree = buildVisualBlockTree("on run:\n    g.score = 0\n        say(\"temporarily invalid but placeable\")\n    pass");
    const assignment = tree[0]?.children[0];
    expect(assignment?.kind).toBe("variable");
    expect(assignment?.children[0]?.text).toContain("temporarily invalid but placeable");
    expect(tree[0]?.children[1]?.text).toBe("pass");
  });

  it.each([
    "kanan or kiri == True",
    "(kanan || kiri) == True",
    "g.po and g.jp == True",
  ])("keeps compound beginner conditions as valid nested visual blocks: %s", (condition) => {
    const code = `on run:\n    if ${condition}:\n        say(\"yes\")`;
    const tree = buildVisualBlockTree(code);
    expect(codeToVisualLines(code).every((line) => line.kind !== "error")).toBe(true);
    expect(tree[0]?.kind).toBe("event");
    expect(tree[0]?.children[0]?.kind).toBe("control");
    expect(tree[0]?.children[0]?.text).toContain(condition);
    expect(tree[0]?.children[0]?.children[0]?.kind).toBe("function");
  });
});

describe("visualStackEnd — blok bawah yang bersambung terikat pada blok atasnya", () => {
  it("carries the whole attached stack below a block (same indent)", () => {
    const lines = codeToVisualLines("g.score = 0\nvelocity(vx=300)\nmove_forward()");
    expect(visualStackEnd(lines, 0)).toBe(3); // ketiga-tiga terikat satu tindanan
    expect(visualStackEnd(lines, 1)).toBe(3);
    expect(visualStackEnd(lines, 2)).toBe(3);
  });

  it("stops at another event hat — hat blocks are never attached below", () => {
    const lines = codeToVisualLines("on run:\n    g.score = 0\non tick:\n    move_forward()");
    expect(visualStackEnd(lines, 0)).toBe(2); // run membawa anaknya sahaja
    expect(visualStackEnd(lines, 2)).toBe(4); // tick membawa stack bawahnya
  });

  it("carries nested children together with the stack", () => {
    const lines = codeToVisualLines("on run:\n    if True:\n        say(\"x\")\n    velocity(vx=1)\nmove_forward()");
    // run(topi) → 4 (anak: if + say + velocity); move_forward terpisah.
    expect(visualStackEnd(lines, 0)).toBe(4);
    // if → blok itu + say + velocity yang terikat di bawahnya.
    expect(visualStackEnd(lines, 1)).toBe(4);
  });

  it("breaks the stack at blank lines and after cap blocks", () => {
    expect(visualStackEnd(codeToVisualLines("g.score = 0\n\nmove_forward()"), 0)).toBe(1);
    expect(visualStackEnd(codeToVisualLines("g.score = 0\nreturn\nmove_forward()"), 0)).toBe(2);
    expect(visualStackEnd(codeToVisualLines("on run:\n    pass\n    say(\"hi\")"), 1)).toBe(2);
  });
});

describe("filterPaletteGroups — tab kategori menukar senarai blok yang dipaparkan", () => {
  it("shows only the chosen category's blocks (bug fix: senarai ikut tab)", () => {
    const shown = filterPaletteGroups(GROUPS, "sound", "");
    expect(shown.map((g) => g.category)).toEqual(["sound"]);
  });

  it("shows all chapters on the All tab", () => {
    expect(filterPaletteGroups(GROUPS, "all", "").map((g) => g.category)).toEqual(["events", "sound", "control"]);
  });

  it("search overrides the tab and spans all chapters (macam Scratch)", () => {
    expect(filterPaletteGroups(GROUPS, "sound", "score").map((g) => g.category)).toEqual(["events", "sound", "control"]);
    const withEmpty = [...GROUPS, { category: "advanced" as BlockCategory, entries: [] }];
    expect(filterPaletteGroups(withEmpty, "all", "score").map((g) => g.category)).toEqual(["events", "sound", "control"]);
  });
});
