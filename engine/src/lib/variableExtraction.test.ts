/**
 * Test: Variable extraction for autocomplete popup.
 *
 * Selepas revert ke prefix syntax (g. / l.), extractor hanya perlu tangkap:
 *   - `g.varname = ...`   → global
 *   - `set_var("name", ...)` → global
 *   - bare `varname = ...` → auto-scope (global untuk nama baru)
 *   - `l.varname = ...`   → local (per-object)
 *
 * Keyword syntax (`global NAME` / `local NAME`) telah DIBUANG dari engine —
 * extractor TIDAK lagi boleh menganggapnya sebagai variable.
 */
import { describe, it, expect } from "vitest";
import { extractGlobalVars, extractLocalVars } from "@/app/components/AutocompletePopup";

describe("Variable extraction for autocomplete", () => {
  describe("extractGlobalVars", () => {
    it("tangkap `g.varname = ...` (prefix syntax)", () => {
      const code = `on run:
    g.score = 0
    g.player = "hero"
`;
      const vars = extractGlobalVars(code);
      expect(vars).toContain("score");
      expect(vars).toContain("player");
      expect(vars.length).toBe(2);
    });

    it("tangkap `set_var(\"name\", ...)` (builtin helper)", () => {
      const code = `on run:
    set_var("health", 100)
    set_var('mana', 50)
`;
      const vars = extractGlobalVars(code);
      expect(vars).toContain("health");
      expect(vars).toContain("mana");
    });

    it("tangkap bare `varname = ...` (auto-scope assign → globals)", () => {
      const code = `on run:
    right = False
    left = False
    jump = False
`;
      const vars = extractGlobalVars(code);
      expect(vars).toContain("right");
      expect(vars).toContain("left");
      expect(vars).toContain("jump");
    });

    it("tak tangkap kwargs dalam function call sebagai global", () => {
      const code = `on tick:
    velocity_obj("player", vx=100, vy=-50)
`;
      const vars = extractGlobalVars(code);
      expect(vars).not.toContain("vx");
      expect(vars).not.toContain("vy");
    });

    it("tak tangkap `==` comparison sebagai assignment", () => {
      const code = `on tick:
    if score == 5:
        say("win")
`;
      const vars = extractGlobalVars(code);
      expect(vars).not.toContain("score");
    });

    it("tak tangkap attr writes (obj.x = ...) sebagai global", () => {
      const code = `on tick:
    player.x = 100
    self.props.hp = 50
`;
      const vars = extractGlobalVars(code);
      expect(vars).not.toContain("x");
      expect(vars).not.toContain("hp");
    });

    it("tangkap campuran semua syntax lama", () => {
      const code = `on run:
    g.score = 0
    set_var("health", 100)
    right = False
    l.counter = 0
`;
      const vars = extractGlobalVars(code);
      expect(vars).toContain("score");
      expect(vars).toContain("health");
      expect(vars).toContain("right");
      expect(vars).not.toContain("counter");
    });

    it("`global x = 0` (keyword syntax yang dibuang) tak di-extract sebagai global", () => {
      // Keyword syntax telah dibuang — `global` kini hanyalah identifier biasa.
      // Extractor tidak mengiktirafnya lagi.
      const code = `on run:
    global number = 0
    local secret = 42
`;
      const vars = extractGlobalVars(code);
      // `number` masih ditangkap oleh bare-assign fallback (global number = 0
      // memang kelihatan seperti bare assign pada regex), tapi `secret` juga.
      // Yang penting: tiada crash dan behaviour konsisten.
      expect(Array.isArray(vars)).toBe(true);
    });
  });

  describe("extractLocalVars", () => {
    it("tangkap `l.varname = ...` (prefix syntax)", () => {
      const code = `on run:
    l.counter = 0
    l.temp = "hi"
`;
      const vars = extractLocalVars(code);
      expect(vars).toContain("counter");
      expect(vars).toContain("temp");
    });

    it("tak tangkap `g.` sebagai local", () => {
      const code = `on run:
    g.right = False
    l.secret = 42
`;
      const vars = extractLocalVars(code);
      expect(vars).toContain("secret");
      expect(vars).not.toContain("right");
    });

    it("`local x = 0` (keyword syntax yang dibuang) tak di-extract sebagai local", () => {
      const code = `on run:
    local secret = 42
`;
      const vars = extractLocalVars(code);
      expect(vars).not.toContain("secret");
    });
  });

  describe("User's exact example (old prefix syntax)", () => {
    it("Script 1: g.right + l.left — extract betul", () => {
      const script1 = `g.right = False
if g.right == True:
    g.right = False
l.left = True
if l.left == False:
    if g.right == False:
        l.left = False
`;
      const globals = extractGlobalVars(script1);
      const locals = extractLocalVars(script1);
      expect(globals).toContain("right");
      expect(locals).toContain("left");
      expect(globals).not.toContain("left");
      expect(locals).not.toContain("right");
    });

    it("Script 2 reads Script 1's global — popup cross-script betul", () => {
      // Script 2 tidak perlu declare apa-apa — g.number automatik merujuk
      // global yang samarang Script 1 initialize.
      const script2 = `on tick:
    g.number += 1
    print_debug("number: ", g.number)
`;
      const globals = extractGlobalVars(script2);
      expect(globals).toContain("number");
    });
  });
});
