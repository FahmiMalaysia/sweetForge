/**
 * Tests for the smart widget-prefix detection (scans actual script code
 * for variable usage, not just widget-name counting) and the cross-script
 * global-variable collection used by CodeEditor's autocomplete popup.
 */
import { describe, expect, it } from "vitest";
import {
  nextWidgetPrefixFromScripts,
  JOYSTICK_VAR_SUFFIXES,
  BAR_VAR_SUFFIXES,
  buildJoystickScript,
  buildBarScript,
} from "./widgets";
import { collectAllScriptCodes, collectAllGlobalVars } from "./widgetProjectScripts";

describe("nextWidgetPrefixFromScripts", () => {
  it("returns the base prefix when no script uses any of the suffixes", () => {
    expect(nextWidgetPrefixFromScripts([], "joy", JOYSTICK_VAR_SUFFIXES)).toBe("joy");
    expect(nextWidgetPrefixFromScripts(["g.score = 0", "g.health = 100"], "joy", JOYSTICK_VAR_SUFFIXES)).toBe("joy");
  });

  it("skips 'joy' and returns 'joy2' if any script assigns g.joy_x", () => {
    // A user MANUALLY typed `g.joy_x = ...` in some other script — the
    // widget must detect this and avoid colliding with the bare "joy" prefix.
    const scripts = ["on tick: g.joy_x = 0.5"];
    expect(nextWidgetPrefixFromScripts(scripts, "joy", JOYSTICK_VAR_SUFFIXES)).toBe("joy2");
  });

  it("detects numbered prefixes too (g.joy2_x → skip joy and joy2)", () => {
    const scripts = ["on run: g.joy_x = 0", "on tick: g.joy2_x = 0.5"];
    expect(nextWidgetPrefixFromScripts(scripts, "joy", JOYSTICK_VAR_SUFFIXES)).toBe("joy3");
  });

  it("picks the LOWEST free slot when there's a gap (joy + joy3 used → joy2)", () => {
    const scripts = ["g.joy_x = 0", "g.joy3_x = 0"];
    expect(nextWidgetPrefixFromScripts(scripts, "joy", JOYSTICK_VAR_SUFFIXES)).toBe("joy2");
  });

  it("treats any of the widget's variable suffixes as a collision signal", () => {
    // _mag is a joystick suffix — if it's used, that prefix slot is taken.
    const scripts = ["on tick: g.joy_mag = 0.7"];
    expect(nextWidgetPrefixFromScripts(scripts, "joy", JOYSTICK_VAR_SUFFIXES)).toBe("joy2");
  });

  it("works for bar prefixes with bar-specific suffixes", () => {
    const scripts = ["on run: g.bar_val = 100"];
    expect(nextWidgetPrefixFromScripts(scripts, "bar", BAR_VAR_SUFFIXES)).toBe("bar2");
  });

  it("is case-sensitive — Joy (capital) is not joy (lowercase)", () => {
    // The widget uses prefix "joy" lowercase. A user-defined `g.Joy_x` (capital J)
    // does NOT collide.
    const scripts = ["g.Joy_x = 0"];
    expect(nextWidgetPrefixFromScripts(scripts, "joy", JOYSTICK_VAR_SUFFIXES)).toBe("joy");
  });

  it("doesn't false-match on substrings (g.joyful_x is not g.joy_x)", () => {
    const scripts = ["g.joyful_x = 0"];
    expect(nextWidgetPrefixFromScripts(scripts, "joy", JOYSTICK_VAR_SUFFIXES)).toBe("joy");
  });

  it("handles a realistic Joystick widget script (buildJoystickScript) correctly", () => {
    // A widget that ALREADY uses prefix "joy" should bump the next widget to "joy2".
    const joy1Code = buildJoystickScript("joy");
    expect(nextWidgetPrefixFromScripts([joy1Code], "joy", JOYSTICK_VAR_SUFFIXES)).toBe("joy2");

    // Adding a 2nd widget with prefix "joy2" should bump the next to "joy3".
    const joy2Code = buildJoystickScript("joy2");
    expect(nextWidgetPrefixFromScripts([joy1Code, joy2Code], "joy", JOYSTICK_VAR_SUFFIXES)).toBe("joy3");
  });

  it("handles a realistic Bar widget script correctly", () => {
    const bar1Code = buildBarScript("bar");
    expect(nextWidgetPrefixFromScripts([bar1Code], "bar", BAR_VAR_SUFFIXES)).toBe("bar2");
  });

  it("ignores empty / null / non-string script codes gracefully", () => {
    expect(nextWidgetPrefixFromScripts([null, "", undefined] as any, "joy", JOYSTICK_VAR_SUFFIXES)).toBe("joy");
  });
});

describe("collectAllScriptCodes", () => {
  it("walks the tree and collects all script codes", () => {
    const objects = [
      {
        id: "obj1",
        name: "Player",
        components: [
          { type: "sprite", id: "c1" },
          { type: "script", id: "s1", code: "on tick: velocity(vx=10)" },
        ],
        children: [],
      },
      {
        id: "obj2",
        name: "Joystick",
        components: [{ type: "sprite", id: "c2" }],
        children: [
          {
            id: "obj2_script",
            name: "Script",
            components: [{ type: "script", id: "s2", code: "g.joy_x = 0" }],
            children: [],
          },
        ],
      },
    ];
    const codes = collectAllScriptCodes(objects);
    expect(codes).toHaveLength(2);
    expect(codes[0]).toContain("velocity(vx=10)");
    expect(codes[1]).toContain("g.joy_x = 0");
  });

  it("skips non-script components and empty codes", () => {
    const objects = [
      {
        id: "obj1",
        name: "X",
        components: [
          { type: "sprite", id: "c1" },
          { type: "script", id: "s1", code: "" },         // empty
          { type: "script", id: "s2", code: null as any }, // null
          { type: "script", id: "s3", code: "valid code" },
        ],
        children: [],
      },
    ];
    const codes = collectAllScriptCodes(objects);
    expect(codes).toHaveLength(1);
    expect(codes[0]).toBe("valid code");
  });
});

describe("collectAllGlobalVars", () => {
  it("extracts g.<name> = ... and set_var(...) from every script", () => {
    const objects = [
      {
        id: "player",
        name: "Player",
        components: [{ type: "script", id: "s1", code: "on run: g.score = 0\non tick: set_var('health', 100)" }],
        children: [],
      },
      {
        id: "joy",
        name: "Joystick",
        components: [{ type: "sprite", id: "c1" }],
        children: [
          {
            id: "joy_script",
            name: "Script",
            components: [{ type: "script", id: "s2", code: "g.joy_x = 0\ng.joy_y = 0" }],
            children: [],
          },
        ],
      },
    ];
    const vars = collectAllGlobalVars(objects);
    expect(vars).toContain("score");
    expect(vars).toContain("health");
    expect(vars).toContain("joy_x");
    expect(vars).toContain("joy_y");
  });

  it("dedupes when the same var is declared in multiple scripts", () => {
    const objects = [
      {
        id: "a",
        name: "A",
        components: [{ type: "script", id: "s1", code: "g.score = 0" }],
        children: [],
      },
      {
        id: "b",
        name: "B",
        components: [{ type: "script", id: "s2", code: "g.score = 5" }],
        children: [],
      },
    ];
    const vars = collectAllGlobalVars(objects);
    expect(vars.filter(v => v === "score")).toHaveLength(1);
  });

  it("excludes the named object's OWN globals (lets the live editor win)", () => {
    const objects = [
      {
        id: "current",
        name: "Current",
        components: [{ type: "script", id: "s1", code: "g.local_x = 1" }],
        children: [],
      },
      {
        id: "other",
        name: "Other",
        components: [{ type: "script", id: "s2", code: "g.other_y = 2" }],
        children: [],
      },
    ];
    const vars = collectAllGlobalVars(objects, "current");
    expect(vars).not.toContain("local_x"); // excluded
    expect(vars).toContain("other_y");     // still included
  });

  it("still walks CHILDREN of the excluded object", () => {
    // The widget Script child is a separate object nested INSIDE the parent
    // Joystick. Excluding the parent should NOT exclude the child's globals.
    const objects = [
      {
        id: "joy_parent",
        name: "Joystick",
        components: [{ type: "sprite", id: "c1" }],
        children: [
          {
            id: "joy_script_child",
            name: "Script",
            components: [{ type: "script", id: "s_child", code: "g.joy_x = 0" }],
            children: [],
          },
        ],
      },
    ];
    // If we're editing the SCRIPT CHILD itself, the parent Joystick is not
    // the excluded id — so the child's globals are excluded (correct).
    const varsExcludingChild = collectAllGlobalVars(objects, "joy_script_child");
    expect(varsExcludingChild).not.toContain("joy_x");
    // But if we're editing a DIFFERENT object, the child's globals ARE
    // included (the bug we're fixing: joystick globals should appear
    // in the player's autocomplete popup).
    const varsExcludingOther = collectAllGlobalVars(objects, "some_other_id");
    expect(varsExcludingOther).toContain("joy_x");
  });

  it("returns an empty array for an empty project", () => {
    expect(collectAllGlobalVars([])).toEqual([]);
  });
});
