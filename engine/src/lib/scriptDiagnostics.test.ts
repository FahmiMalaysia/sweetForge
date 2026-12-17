/**
 * Test: Python-style error messages dari script engine.
 *
 * Verify yang user dapat message yang:
 * - Mempunyai tip dinamik (bukan hardcode)
 * - Detect = vs == confusion
 * - Detect unknown function dengan "did you mean" suggestion
 * - Detect undefined variable
 * - Tunjuk line number
 */
import { describe, it, expect } from "vitest";
import {
  suggestFix,
  findSimilarFunction,
  offsetToLineCol,
  buildSnippet,
  buildScriptError,
  formatScriptError,
} from "@/lib/scriptDiagnostics";
import { parseScript, parseScriptWithDiagnostics } from "@/lib/scriptEngine";

describe("Python-style error diagnostics", () => {
  describe("suggestFix — = vs == confusion", () => {
    it("detects `left == False` as bad assignment (should use =)", () => {
      const tip = suggestFix(
        "invalid assignment target",
        "left == False",
      );
      expect(tip).toBeDefined();
      expect(tip).toContain("=");
      expect(tip).toContain("==");
    });

    it("detects `if right = True:` as bad comparison (should use ==)", () => {
      const tip = suggestFix(
        "expected expression",
        "if right = True:",
      );
      expect(tip).toBeDefined();
      expect(tip).toContain("==");
    });
  });

  describe("suggestFix — unknown function", () => {
    it("suggests 'print' for 'printt'", () => {
      const tip = suggestFix("printt is not defined");
      expect(tip).toBeDefined();
      expect(tip).toContain("print");
      expect(tip).toContain("Did you mean");
    });

    it("suggests 'velocity_obj' for 'velocity_obj2'", () => {
      const tip = suggestFix("velocity_obj2 is not defined");
      expect(tip).toBeDefined();
      expect(tip).toContain("velocity_obj");
    });

    it("suggests 'camera_follow' for 'camera_folow'", () => {
      const tip = suggestFix("camera_folow is not defined");
      expect(tip).toBeDefined();
      expect(tip).toContain("camera_follow");
    });
  });

  describe("suggestFix — undefined variable", () => {
    it("gives helpful message for undefined var", () => {
      const tip = suggestFix("player_x is not defined");
      expect(tip).toBeDefined();
      expect(tip).toContain("player_x");
      expect(tip).toContain("set_var");
    });

    it("does NOT suggest for JS builtins like console", () => {
      const tip = suggestFix("console is not defined");
      expect(tip).toBeUndefined();
    });
  });

  describe("suggestFix — missing colon after if/while", () => {
    it("suggests adding `:` after if", () => {
      const tip = suggestFix("expected ':'", "if x > 5");
      expect(tip).toBeDefined();
      expect(tip).toContain(":");
    });
  });

  describe("suggestFix — missing = in kwargs", () => {
    it("detects `vx 300` should be `vx=300`", () => {
      const tip = suggestFix(
        "unexpected identifier",
        'velocity_obj("Player", vx 300)',
      );
      expect(tip).toBeDefined();
      expect(tip).toContain("vx=300");
    });
  });

  describe("findSimilarFunction", () => {
    it("finds exact match (case insensitive)", () => {
      expect(findSimilarFunction("PRINT")).toBe("print");
    });

    it("finds 1-char typo", () => {
      expect(findSimilarFunction("prin")).toBe("print");
    });

    it("finds 2-char typo", () => {
      expect(findSimilarFunction("veocity")).toBe("velocity");
    });

    it("returns undefined for very different name", () => {
      expect(findSimilarFunction("xyzabc12345")).toBeUndefined();
    });
  });

  describe("offsetToLineCol", () => {
    it("returns line 1 col 0 for offset 0", () => {
      expect(offsetToLineCol("hello", 0)).toEqual({ line: 1, column: 0 });
    });

    it("returns line 2 after newline", () => {
      expect(offsetToLineCol("hello\nworld", 6)).toEqual({ line: 2, column: 0 });
    });

    it("returns line 3 col 2 after two newlines", () => {
      expect(offsetToLineCol("a\nb\ncd", 4)).toEqual({ line: 3, column: 0 });
    });
  });

  describe("buildSnippet", () => {
    it("builds snippet with line before + caret + line after", () => {
      const code = "on run:\n    velocity_obj(vx 300)\n    print('done')";
      const snippet = buildSnippet(code, 2, 18);
      expect(snippet).toContain("1 | on run:");
      expect(snippet).toContain("2 |     velocity_obj(vx 300)");
      expect(snippet).toContain("^");
      expect(snippet).toContain("3 |     print('done')");
    });

    it("handles first line (no line before)", () => {
      const code = "on run:\n    print('hi')";
      const snippet = buildSnippet(code, 1, 0);
      expect(snippet).toContain("1 | on run:");
      expect(snippet).toContain("^");
      // Should not include line 0
      expect(snippet).not.toContain("0 |");
    });
  });

  describe("buildScriptError + formatScriptError", () => {
    it("builds complete error with snippet + tip", () => {
      const err = buildScriptError({
        message: "unexpected identifier 'vx'",
        code: "velocity_obj(vx 300)",
        line: 1,
        column: 14,
      });
      expect(err.line).toBe(1);
      expect(err.column).toBe(14);
      expect(err.snippet).toContain("velocity_obj");
      expect(err.snippet).toContain("^");
      expect(err.tip).toBeDefined();
      expect(formatScriptError(err)).toContain("Line 1:");
    });
  });

  describe("parseScriptWithDiagnostics — real user scripts", () => {
    it("parses valid script without errors", () => {
      const code = `on run:
    set_var("started", true)
    left = False`;
      const result = parseScriptWithDiagnostics(code);
      expect(result.errors).toHaveLength(0);
      expect(result.program.length).toBeGreaterThan(0);
    });

    it("handles unknown function name without throwing", () => {
      const code = `on run:
    printt("hello")`;
      // parseScript should NOT throw on unknown function — that's a runtime error.
      const result = parseScriptWithDiagnostics(code);
      expect(result.errors).toHaveLength(0);
    });
  });
});
