/**
 * scriptDiagnostics — Python-style error reporter untuk user script.
 *
 * PERBEZAAN DENGAN errorReporter.ts:
 * - errorReporter.ts → RUNTIME errors (object not found, sound missing).
 * - scriptDiagnostics.ts → PARSE/COMPILE/SYNTAX errors (= vs ==, undefined
 *   variable, unknown function, bad indent).
 *
 * APPROACH (DYNAMIC, BUKAN HARDCODE):
 * 1. Tokenize track line numbers.
 * 2. Parser throw ParseError dengan line + context snippet.
 * 3. Runtime catches ReferenceError / TypeError → map ke Python-style message.
 * 4. Pattern detection (regex-light): detect common mistakes dari error message
 *    dan suggest fix dynamically.
 *
 * OUTPUT FORMAT (Python-style):
 *   Line 12: expected ':', got '(' 
 *     12 |   if x == 5 
 *                  ^ 
 *   Tip: Python guna `:` selepas if/while/for/def, bukan `{` macam JavaScript.
 *
 * CONTOH ERROR YANG DETECTED:
 *   - `left == False` (assignment guna ==) → "Use `=` untuk assignment, `==` untuk comparison"
 *   - `velocity_obj("Player", vx 300)` (missing =) → "vx=300, bukan vx 300"
 *   - `if right = True:` (comparison guna =) → "Use `==` untuk comparison"
 *   - `printt("hello")` (unknown function) → "Function 'printt' tak wujud. Did you mean: 'print'?"
 *   - `g.player_x` (undefined var) → "Variable 'player_x' tak pernah di-assign. Pakai set_var() dulu atau assign nilai."
 *   - Indent mismatch → tunjuk line + column
 */

/** Line number type — 1-indexed (matches Python conventions). */
export type LineNum = number;

export interface ScriptError {
  /** "syntax" = parse-time, "runtime" = execution, "type" = wrong arg type. */
  kind: "syntax" | "runtime" | "type";
  /** Python-style message, e.g. "expected ':' after if, got '('". */
  message: string;
  /** 1-indexed line where error occurred. */
  line: LineNum;
  /** 1-indexed column (0 if unknown). */
  column: number;
  /** Source snippet with line numbers + caret pointer. */
  snippet: string;
  /** Optional tip — dynamically generated based on error pattern. */
  tip?: string;
  /** Object/script name where error happened (for multi-script projects). */
  scriptName?: string;
}

/**
 * Compute line + column from a character offset in source code.
 * Returns 1-indexed line, 0-indexed column (Python style).
 */
export function offsetToLineCol(code: string, offset: number): { line: number; column: number } {
  if (offset < 0) return { line: 1, column: 0 };
  let line = 1;
  let lastNewline = -1;
  for (let i = 0; i < Math.min(offset, code.length); i++) {
    if (code[i] === "\n") {
      line++;
      lastNewline = i;
    }
  }
  return { line, column: offset - lastNewline - 1 };
}

/**
 * Build a code snippet with the error line + caret.
 * Format:
 *   10 | on tick:
 *   11 |     velocity_obj("Player", vx 300)
 *                                ^
 */
export function buildSnippet(code: string, line: number, column: number = 0): string {
  const lines = code.split("\n");
  if (line < 1 || line > lines.length) return "";
  const idx = line - 1;
  const padWidth = String(line).length + 1;
  const pad = (n: number) => String(n).padStart(padWidth, " ");
  const parts: string[] = [];
  // 1 line before
  if (idx > 0) parts.push(`${pad(line - 1)} | ${lines[idx - 1]}`);
  // error line
  parts.push(`${pad(line)} | ${lines[idx]}`);
  // caret pointer
  const caretPad = " ".repeat(padWidth + 3 + Math.max(0, column));
  parts.push(`${caretPad}^`);
  // 1 line after
  if (idx + 1 < lines.length) parts.push(`${pad(line + 1)} | ${lines[idx + 1]}`);
  return parts.join("\n");
}

/**
 * Detect common Python-vs-JS-vs-Engine mistakes dari raw error message.
 * Returns a tip string jika pattern matched, else undefined.
 *
 * Ini BUKAN hardcode — ia detect dinamik dari pattern error message.
 * Bila ada error baru, just tambah pattern di sini (1 line je).
 */
export function suggestFix(errorMsg: string, line?: string): string | undefined {
  const msg = errorMsg.toLowerCase();
  const ln = (line || "").trim();

  // = vs == confusion (assignment using ==)
  if (msg.includes("invalid assignment target") || msg.includes("cannot assign to")) {
    if (ln.includes("==")) {
      return "Use `=` for assignment and `==` for comparison.\nExample: `left = False`, not `left == False`.";
    }
  }

  // == vs = confusion (comparison using =)
  if (msg.includes("expected") && msg.includes("expression") && ln.includes("=") && !ln.includes("==")) {
    if (/\b(if|while|elif)\s+.*[^=!<>]=[^=]/.test(ln)) {
      return "Use `==` for comparison inside `if`/`while`.\nExample: `if right == True:`, not `if right = True:`.";
    }
  }

  // Missing colon after if/while/for/def/on
  if (msg.includes("expected ':'") || msg.includes("expected colon")) {
    return "Python-like scripts use `:` after `if`/`while`/`for`/`def`/`on`, not `{`.\nExample: `if x > 5:`.";
  }

  // Missing = in kwargs (vx 300 instead of vx=300)
  if (msg.includes("unexpected") && msg.includes("identifier") && line) {
    const kwargMatch = ln.match(/(\w+)\s+(\d+|True|False|None|"[^"]*")/);
    if (kwargMatch) {
      const argName = kwargMatch[1];
      const argVal = kwargMatch[2];
      return `Use "=" for keyword arguments.\nExample: "${argName}=${argVal}", not "${argName} ${argVal}".`;
    }
  }

  // Unknown FUNCTION (priority over unknown variable — check this first).
  const unknownFnMatch = errorMsg.match(/function\s+['"]?(\w+)['"]?\s+is\s+not\s+defined|(\w+)\s+is\s+not\s+a\s+function/i);
  if (unknownFnMatch) {
    const fnName = unknownFnMatch[1] || unknownFnMatch[2];
    const suggestion = findSimilarFunction(fnName);
    if (suggestion) {
      return `Function '${fnName}' does not exist. Did you mean: '${suggestion}'?`;
    }
    return `Function '${fnName}' does not exist. Check spelling or use print() to debug.`;
  }

  // Variable not defined — check if it's a typo of a known function first.
  const undefVarMatch = errorMsg.match(/(\w+)\s+is\s+not\s+defined/i);
  if (undefVarMatch && !unknownFnMatch) {
    const varName = undefVarMatch[1];
    if (!["console", "window", "document", "Math", "Object", "Array"].includes(varName)) {
      const fnSuggestion = findSimilarFunction(varName);
      if (fnSuggestion) {
        return `'${varName}' is not defined. Did you mean: '${fnSuggestion}'? (function)`;
      }
      return `Variable '${varName}' was never assigned. Initialize it with \`set_var("${varName}", value)\` or assign a value first.`;
    }
  }

  // Indentation error
  if (msg.includes("indent") || msg.includes("unexpected indent") || msg.includes("expected an indented block")) {
    return "Invalid indentation. Use 4 spaces consistently for every block (`if`/`for`/`on`), not mixed tabs and spaces.";
  }

  // Type errors
  if (msg.includes("not a function") || msg.includes("cannot read prop")) {
    return "Tried to access a property on `None` or undefined. Check that the object exists first.\nExample: `if obj != None: velocity_obj(obj, vx=100)`.";
  }

  return undefined;
}

/** Common built-in functions untuk "did you mean" suggestion. */
const KNOWN_FUNCTIONS = [
  // Movement
  "velocity", "velocity_obj", "transform", "transform_obj",
  // Object
  "create", "destroy", "destroy_obj", "find_obj", "obj_exists",
  // Camera
  "camera_follow", "camera_set", "camera_move", "camera_shake",
  // Input
  "key_down", "key_pressed", "touch_joystick",
  // Text
  "set_text", "set_text_obj", "style_text", "typewriter",
  // Audio
  "play_sound", "stop_sound", "set_volume",
  // Storage
  "save_storage", "load_storage",
  // Debug
  "print", "print_debug", "wait",
  // Variables
  "set_var", "get_var", "set", "get",
  // Math
  "abs", "min", "max", "int", "float", "str", "len", "random", "random_int",
  "sin", "cos", "sqrt", "pow", "floor", "ceil", "round", "clamp", "lerp",
  // Physics
  "set_gravity", "is_grounded", "collide_with",
  // Scene
  "load_scene", "get_active_scene",
  // Animation
  "play_anim", "stop_anim",
  // Getters
  "get_position_x", "get_position_y", "get_velocity_x", "get_velocity_y",
  // Component & UI Control families (v2.0.14)
  "sprite", "sprite_obj", "rigidbody", "rigidbody_obj", "collision", "collision_obj",
  "text", "text_obj", "animation", "animation_obj",
  "ui_control", "ui_control_obj", "ui_control_by_id", "ui_value", "set_ui_value", "close_keyboard",
  "add_component", "remove_component", "has_component", "component_obj", "component_count",
];

/**
 * Find closest matching function name (Levenshtein ≤ 2).
 */
export function findSimilarFunction(input: string): string | undefined {
  const lower = input.toLowerCase();
  let best = "";
  let bestDist = Infinity;
  for (const fn of KNOWN_FUNCTIONS) {
    const fl = fn.toLowerCase();
    if (fl === lower) return fn;
    // Prefix match — strong signal.
    if (fl.startsWith(lower) || lower.startsWith(fl)) {
      if (fn.length < (best.length || Infinity)) best = fn;
      bestDist = 1;
      continue;
    }
    const d = levenshtein(lower, fl);
    if (d < bestDist) {
      bestDist = d;
      best = fn;
    }
  }
  return bestDist <= 2 ? best : undefined;
}

function levenshtein(a: string, b: string): number {
  if (a.length > 32 || b.length > 32) return Infinity;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  const m = a.length;
  const n = b.length;
  const d: number[] = new Array((m + 1) * (n + 1));
  for (let i = 0; i <= m; i++) d[i * (n + 1)] = i;
  for (let j = 0; j <= n; j++) d[j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i * (n + 1) + j] = Math.min(
        d[(i - 1) * (n + 1) + j] + 1,
        d[i * (n + 1) + (j - 1)] + 1,
        d[(i - 1) * (n + 1) + (j - 1)] + cost,
      );
    }
  }
  return d[m * (n + 1) + n];
}

/**
 * Build a complete ScriptError object from raw error info.
 * Used by parser + runtime + bytecode VM.
 */
export function buildScriptError(opts: {
  kind?: "syntax" | "runtime" | "type";
  message: string;
  code: string;
  line: number;
  column?: number;
  scriptName?: string;
}): ScriptError {
  const column = opts.column ?? 0;
  const snippet = buildSnippet(opts.code, opts.line, column);
  const lineText = opts.code.split("\n")[opts.line - 1] || "";
  const tip = suggestFix(opts.message, lineText);
  return {
    kind: opts.kind || "syntax",
    message: opts.message,
    line: opts.line,
    column,
    snippet,
    tip,
    scriptName: opts.scriptName,
  };
}

/**
 * Format a ScriptError ke string untuk display di console / red panel.
 */
export function formatScriptError(err: ScriptError): string {
  const lines: string[] = [];
  const prefix = err.scriptName ? `[${err.scriptName}] ` : "";
  lines.push(`${prefix}Line ${err.line}: ${err.message}`);
  if (err.snippet) lines.push(err.snippet);
  if (err.tip) lines.push(`Tip: ${err.tip}`);
  return lines.join("\n");
}
