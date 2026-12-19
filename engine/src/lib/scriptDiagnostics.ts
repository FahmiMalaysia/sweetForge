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

import {
  OBJECT_PROPERTIES,
  PROPERTY_GROUPS,
  SCRIPT_ALL_FUNCTIONS,
  SCRIPT_EVENTS,
  SCRIPT_GLOBALS,
  SCRIPT_KEYWORDS,
} from "./scriptApiRegistry";
import {
  PROPERTY_SCHEMA_GROUPS,
  PROPERTY_SCHEMA_MAP,
  findSimilarField,
  findSimilarGroup,
  getPropertyField,
  getPropertyGroup,
  isInternalOrBlockedFieldName,
  type PropertyGroupDef,
} from "./propertySchemaRegistry";

export { findSimilarField, findSimilarGroup };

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

  // Property error messages from propertySchemaRegistry / runtime helpers
  const unknownPropMatch = errorMsg.match(/unknown\s+property\s+['"](\w+)['"]\s+on\s+['"](\w+)['"]/i);
  if (unknownPropMatch) {
    const [, propName, groupName] = unknownPropMatch;
    const suggestion = findSimilarProperty(groupName, propName, true);
    if (suggestion) {
      return `Property '${propName}' does not exist on '${groupName}'. Did you mean: '${suggestion}'?`;
    }
    return `Property '${propName}' does not exist on '${groupName}'. Check the schema for '${groupName}'.`;
  }
  const unknownGroupMatch = errorMsg.match(/unknown\s+property\s+group\s+['"](\w+)['"]/i);
  if (unknownGroupMatch) {
    const groupName = unknownGroupMatch[1];
    const suggestion = findSimilarGroup(groupName, true);
    if (suggestion) {
      return `Property group '${groupName}' does not exist. Did you mean: '${suggestion}'?`;
    }
    return `Property group '${groupName}' does not exist.`;
  }

  // Unknown / removed legacy FUNCTION (priority over unknown variable — check this first).
  const unknownFnMatch = errorMsg.match(/function\s+['"]?(\w+)['"]?\s+is\s+not\s+defined|(\w+)\s+is\s+not\s+a\s+function/i);
  if (unknownFnMatch) {
    const fnName = unknownFnMatch[1] || unknownFnMatch[2];
    const replacement = REMOVED_LEGACY_FUNCTIONS[fnName];
    if (replacement) {
      return `Function '${fnName}' was removed from the public API. Use ${replacement} instead.`;
    }
    const suggestion = findSimilarFunction(fnName);
    if (suggestion) {
      return `Function '${fnName}' does not exist. Did you mean: '${suggestion}'?`;
    }
    return `Function '${fnName}' does not exist. Check spelling or use print() to debug.`;
  }

  // Variable not defined — check removed legacy API or typo of a known function first.
  const undefVarMatch = errorMsg.match(/(\w+)\s+is\s+not\s+defined/i);
  if (undefVarMatch && !unknownFnMatch) {
    const varName = undefVarMatch[1];
    if (!["console", "window", "document", "Math", "Object", "Array"].includes(varName)) {
      const replacement = REMOVED_LEGACY_FUNCTIONS[varName];
      if (replacement) {
        return `Function '${varName}' was removed from the public API. Use ${replacement} instead.`;
      }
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

/** Public functions generated directly from SCRIPT_ALL_FUNCTIONS (no hard-coded list). */
export const KNOWN_FUNCTIONS: readonly string[] = Array.from(
  new Set(SCRIPT_ALL_FUNCTIONS.map((fn) => fn.name)),
);
const KNOWN_FUNCTION_SET = new Set<string>(KNOWN_FUNCTIONS);

/** Valid language keywords, event names, and internal/compatibility runtime helpers (no false positives). */
const LANGUAGE_KEYWORDS = new Set<string>([
  ...SCRIPT_KEYWORDS,
  "on", "true", "false", "self", "end",
]);
const EVENT_NAME_SET = new Set<string>(SCRIPT_EVENTS.map((ev) => ev.name));
const GLOBAL_NAME_SET = new Set<string>(SCRIPT_GLOBALS.map((g) => g.name));
const VALID_INTERNAL_FUNCTIONS = new Set<string>([
  "set_var", "set_local", "get_var", "say", "list",
]);

/** Removed legacy public APIs mapped to their unified replacements. */
export const REMOVED_LEGACY_FUNCTIONS: Readonly<Record<string, string>> = {
  set_text: "text() / text_obj() / text_obj_by_id()",
  set_text_obj: "text_obj()",
  set_text_obj_by_id: "text_obj_by_id()",
  set_text_visible: "text() / text_obj()",
  set_text_color: "text(color=...)",
  set_text_color_obj: "text_obj(target, color=...)",
  set_text_font: "text(fontFamily=...)",
  set_text_font_obj: "text_obj(target, fontFamily=...)",
  set_text_size: "text(fontSize=...)",
  set_text_size_obj: "text_obj(target, fontSize=...)",
  set_text_align: "text(align=...)",
  set_text_align_obj: "text_obj(target, align=...)",
  set_text_opacity: "text(opacity=...)",
  set_text_opacity_obj: "text_obj(target, opacity=...)",
  style_text: "text(...)",
  style_text_obj: "text_obj(...)",
  set_sprite: "sprite() / sprite_obj()",
  set_sprite_obj: "sprite_obj()",
  set_stretch: "sprite(stretch=...)",
  set_rigidbody: "rigidbody() / rigidbody_obj()",
  set_gravity: "rigidbody(gravity=...)",
  set_collision: "collision() / collision_obj()",
  set_collision_layer: "collision(layer=..., mask=...)",
  get_collision_layer: 'collision()["layer"]',
  get_collision_mask: 'collision()["mask"]',
  set_wheel_limits: "wheel(travelMin=..., travelMax=...)",
  set_opacity: "transform(opacity=...)",
  set_layer: "object(layer=...)",
  position: "transform(x=..., y=...)",
  position_obj: "transform_obj(target, x=..., y=...)",
  scale: "transform(sX=..., sY=...)",
  scale_obj: "transform_obj(target, sX=..., sY=...)",
  rotation: "transform(rot=...)",
  rotation_obj: "transform_obj(target, rot=...)",
  opacity: "transform(opacity=...)",
  opacity_obj: "transform_obj(target, opacity=...)",
  color: "object(color=...)",
  color_obj: "object_obj(target, color=...)",
  scroll_to: "scroll(x=..., y=...)",
  create_obj: "create()",
  typewriter: "text_write()",
  typewriter_obj: "text_write()",
  pause_typewriter: "text_pause()",
  resume_typewriter: "text_resume()",
  stop_typewriter: "text_skip()",
  get_position_x: 'transform()["x"]',
  get_position_y: 'transform()["y"]',
  get_scroll_x: 'scroll()["x"]',
  get_scroll_y: 'scroll()["y"]',
  get_sprite_url: 'sprite()["assetUrl"]',
  get_color: 'object()["color"]',
  get_opacity: 'transform()["opacity"]',
  get_rotation: 'transform()["rot"]',
  get_scale_x: 'transform()["sX"]',
  get_scale_y: 'transform()["sY"]',
  get_z: 'transform()["z"]',
  get_name: 'object()["name"]',
  get_id: 'object()["id"]',
  get_text: 'text()["text"]',
  get_text_color: 'text()["color"]',
  get_text_size: 'text()["fontSize"]',
  get_text_font: 'text()["fontFamily"]',
  get_text_align: 'text()["align"]',
  get_prop: "get_property()",
  set: "set_property()",
  get: "get_property()",
};

/** Unified schema function name → schema group id (generated from PROPERTY_SCHEMA_GROUPS). */
const UNIFIED_FN_TO_GROUP: Readonly<Record<string, string>> = (() => {
  const map: Record<string, string> = {};
  for (const group of PROPERTY_SCHEMA_GROUPS) {
    if (!group.scriptVisible) continue;
    for (const candidate of [group.fnPrefix, `${group.fnPrefix}_obj`, `${group.fnPrefix}_obj_by_id`]) {
      if (KNOWN_FUNCTION_SET.has(candidate)) map[candidate] = group.id;
    }
  }
  return map;
})();

const VIRTUAL_PROP_GROUPS = new Set<string>(["position", "pos", "scale", "size", "velocity", "props"]);
const VALID_SELF_ATTRS = new Set<string>([
  ...OBJECT_PROPERTIES.map((p) => p.name),
  ...(PROPERTY_GROUPS.transform || []).map((p) => p.name),
  "child", "world_x", "world_y",
  ...PROPERTY_SCHEMA_GROUPS.filter((g) => g.scriptVisible).flatMap((g) => [g.id, g.fnPrefix, ...(g.aliases || [])]),
]);
const VALID_COMPONENT_TYPES = new Set<string>(
  PROPERTY_SCHEMA_GROUPS.filter((g) => g.kind === "component").map((g) => g.id),
);
const ATTACHABLE_COMPONENT_TYPES = new Set<string>(
  PROPERTY_SCHEMA_GROUPS.filter((g) => g.kind === "component" && g.scriptVisible).map((g) => g.id),
);

/**
 * Find closest matching public function name (Levenshtein ≤ 2).
 */
export function findSimilarFunction(input: string): string | undefined {
  const lower = input.toLowerCase();
  let best: string | undefined;
  let bestDist = Infinity;
  for (const fn of KNOWN_FUNCTIONS) {
    const fl = fn.toLowerCase();
    if (fl === lower) return fn;
    const d = levenshtein(lower, fl);
    if (
      d < bestDist ||
      (d === bestDist && best !== undefined && Math.abs(fn.length - input.length) < Math.abs(best.length - input.length))
    ) {
      bestDist = d;
      best = fn;
    }
  }
  return bestDist <= 2 ? best : undefined;
}

/**
 * Find closest matching property name within a schema group (Levenshtein ≤ 2).
 * Respects `scriptVisible` by default so internal fields are never suggested.
 */
export function findSimilarProperty(
  groupIdOrAlias: string,
  input: string,
  onlyScriptVisible = true,
): string | undefined {
  const raw = String(groupIdOrAlias || "").trim();
  if (!raw || !input) return undefined;
  if (raw === "self") {
    return (
      findSimilarField(PROPERTY_SCHEMA_MAP.object, input, onlyScriptVisible) ||
      findSimilarField(PROPERTY_SCHEMA_MAP.transform, input, onlyScriptVisible)
    );
  }
  const group: PropertyGroupDef | undefined = getPropertyGroup(raw);
  if (!group) return undefined;
  if (onlyScriptVisible && !group.scriptVisible) return undefined;
  const direct = findSimilarField(group, input, onlyScriptVisible);
  if (direct) return direct;
  if (group.id === "object") {
    return findSimilarField(PROPERTY_SCHEMA_MAP.transform, input, onlyScriptVisible);
  }
  return undefined;
}

export interface ScriptDiagnostic {
  code:
    | "removed_api"
    | "unknown_function"
    | "unknown_property"
    | "unknown_group"
    | "internal_property"
    | "readonly_property"
    | "invalid_component";
  severity: "warning" | "error";
  message: string;
  line: LineNum;
  column: number;
  suggestion?: string;
}

/**
 * Validate a property access/write against `propertySchemaRegistry.ts`.
 * Respects canonical names, aliases, `scriptVisible`, and `readOnly`.
 */
export function checkPropertyDiagnostic(
  groupIdOrAlias: string,
  propName: string,
  opts?: { isWrite?: boolean; line?: number; column?: number },
): ScriptDiagnostic | null {
  const line = opts?.line ?? 1;
  const column = opts?.column ?? 0;
  const rawGroup = String(groupIdOrAlias || "").trim();
  const rawProp = String(propName || "").trim();
  if (!rawProp) return null;

  // Virtual proxy / custom dict groups
  if (VIRTUAL_PROP_GROUPS.has(rawGroup)) {
    if (rawGroup === "props") return null;
    const members = PROPERTY_GROUPS[rawGroup];
    if (!members || members.some((m) => m.name === rawProp)) return null;
    let best: string | undefined;
    let bestDist = Infinity;
    for (const m of members) {
      const d = levenshtein(rawProp.toLowerCase(), m.name.toLowerCase());
      if (d < bestDist) { bestDist = d; best = m.name; }
    }
    const suggestion = bestDist <= 2 ? best : undefined;
    return {
      code: "unknown_property",
      severity: "warning",
      message: suggestion
        ? `Unknown property '${rawProp}' on '${rawGroup}'. Did you mean: '${suggestion}'?`
        : `Unknown property '${rawProp}' on '${rawGroup}'.`,
      line,
      column,
      suggestion,
    };
  }

  // Internal/blocked naming convention (_* or allowAddComponent)
  if (isInternalOrBlockedFieldName(rawProp)) {
    return {
      code: "internal_property",
      severity: "warning",
      message: `Property '${rawGroup}.${rawProp}' is internal and not exposed to scripts.`,
      line,
      column,
    };
  }

  // `self.<attr>` allows object fields, transform fields, proxy aliases, and visible group keys
  if (rawGroup === "self") {
    if (VALID_SELF_ATTRS.has(rawProp)) {
      const objField = getPropertyField("object", rawProp);
      if (objField && !objField.scriptVisible) {
        return {
          code: "internal_property",
          severity: "warning",
          message: `Property '${rawProp}' is internal and not exposed to scripts.`,
          line,
          column,
        };
      }
      if (opts?.isWrite && objField?.readOnly) {
        return {
          code: "readonly_property",
          severity: "warning",
          message: `Property '${objField.key}' is read-only and cannot be modified by script.`,
          line,
          column,
        };
      }
      return null;
    }
    const maybeGroup = getPropertyGroup(rawProp);
    if (maybeGroup && !maybeGroup.scriptVisible) {
      return {
        code: "internal_property",
        severity: "warning",
        message: `Property group '${maybeGroup.id}' is internal and not exposed to scripts.`,
        line,
        column,
      };
    }
    const objField = getPropertyField("object", rawProp);
    if (objField) {
      if (!objField.scriptVisible) {
        return {
          code: "internal_property",
          severity: "warning",
          message: `Property '${objField.key}' is internal and not exposed to scripts.`,
          line,
          column,
        };
      }
      if (opts?.isWrite && objField.readOnly) {
        return {
          code: "readonly_property",
          severity: "warning",
          message: `Property '${objField.key}' is read-only and cannot be modified by script.`,
          line,
          column,
        };
      }
      return null;
    }
    const txField = getPropertyField("transform", rawProp);
    if (txField && txField.scriptVisible) return null;
    const suggestion = findSimilarProperty("self", rawProp, true);
    return {
      code: "unknown_property",
      severity: "warning",
      message: suggestion
        ? `Unknown property '${rawProp}' on 'self'. Did you mean: '${suggestion}'?`
        : `Unknown property '${rawProp}' on 'self'.`,
      line,
      column,
      suggestion,
    };
  }

  const group = getPropertyGroup(rawGroup);
  if (!group) {
    const suggestion = findSimilarGroup(rawGroup, true);
    return {
      code: "unknown_group",
      severity: "warning",
      message: suggestion
        ? `Unknown property group '${rawGroup}'. Did you mean: '${suggestion}'?`
        : `Unknown property group '${rawGroup}'.`,
      line,
      column,
      suggestion,
    };
  }

  if (!group.scriptVisible) {
    return {
      code: "internal_property",
      severity: "warning",
      message: `Property group '${group.id}' is internal and not exposed to scripts.`,
      line,
      column,
    };
  }

  const field = getPropertyField(group.id, rawProp);
  if (!field) {
    const suggestion = findSimilarProperty(group.id, rawProp, true);
    return {
      code: "unknown_property",
      severity: "warning",
      message: suggestion
        ? `Unknown property '${rawProp}' on '${group.id}'. Did you mean: '${suggestion}'?`
        : `Unknown property '${rawProp}' on '${group.id}'.`,
      line,
      column,
      suggestion,
    };
  }

  if (!field.scriptVisible) {
    return {
      code: "internal_property",
      severity: "warning",
      message: `Property '${group.id}.${field.key}' is internal and not exposed to scripts.`,
      line,
      column,
    };
  }

  if (opts?.isWrite && field.readOnly) {
    return {
      code: "readonly_property",
      severity: "warning",
      message: `Property '${group.id}.${field.key}' is read-only and cannot be modified by script.`,
      line,
      column,
    };
  }

  return null;
}

/** Replace string contents and `#` comments with spaces while keeping column offsets intact. */
function maskStringsAndComments(line: string): string {
  let out = "";
  let i = 0;
  while (i < line.length) {
    const ch = line[i];
    if (ch === "#") {
      out += " ".repeat(line.length - i);
      break;
    }
    if (ch === '"' || ch === "'") {
      const q = ch;
      out += " ";
      i++;
      while (i < line.length && line[i] !== q) {
        if (line[i] === "\\" && i + 1 < line.length) {
          out += "  ";
          i += 2;
        } else {
          out += " ";
          i++;
        }
      }
      if (i < line.length) {
        out += " ";
        i++;
      }
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

/** Find index of matching `)` for an opening `(` at `openIdx` within raw line text. */
function findMatchingParen(line: string, openIdx: number): number {
  let depth = 0;
  let quote: string | null = null;
  for (let i = openIdx; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      if (ch === "\\" && i + 1 < line.length) { i++; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === "(") depth++;
    else if (ch === ")") {
      depth--;
      if (depth === 0) return i;
    }
  }
  return line.length;
}

/** Extract top-level keyword argument names from raw text inside `(...)`. */
function extractTopLevelKwargs(argsText: string, baseCol: number): Array<{ name: string; col: number }> {
  const out: Array<{ name: string; col: number }> = [];
  let depth = 0;
  let quote: string | null = null;
  let segStart = 0;
  const flush = (end: number) => {
    const seg = argsText.slice(segStart, end);
    const m = seg.match(/^\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*=(?!=)/);
    if (m) {
      const lead = seg.indexOf(m[1]);
      out.push({ name: m[1], col: baseCol + segStart + Math.max(0, lead) });
    }
  };
  for (let i = 0; i < argsText.length; i++) {
    const ch = argsText[i];
    if (quote) {
      if (ch === "\\" && i + 1 < argsText.length) { i++; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === "(" || ch === "[" || ch === "{") depth++;
    else if (ch === ")" || ch === "]" || ch === "}") depth = Math.max(0, depth - 1);
    else if (ch === "," && depth === 0) {
      flush(i);
      segStart = i + 1;
    }
  }
  flush(argsText.length);
  return out;
}

/**
 * Static diagnostics pass over user script source code.
 * Checks removed legacy APIs, unknown functions, property typos/visibility/readOnly,
 * kwargs on unified schema functions, and component lifecycle misuse.
 * Does NOT flag language keywords, registered events, user `def` functions,
 * or valid internal/compatibility runtime helpers.
 */
export function diagnoseScript(code: string): ScriptDiagnostic[] {
  const diagnostics: ScriptDiagnostic[] = [];
  const lines = code.split("\n");

  // Collect user-defined functions first so calls to them never produce false positives.
  const userFns = new Set<string>();
  const defRe = /^\s*def\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/gm;
  let dm: RegExpExecArray | null;
  while ((dm = defRe.exec(code)) !== null) userFns.add(dm[1]);

  for (let idx = 0; idx < lines.length; idx++) {
    const lineNum = idx + 1;
    const rawLine = lines[idx];
    const masked = maskStringsAndComments(rawLine);
    const trimmed = masked.trim();
    if (!trimmed) continue;

    const isEventHeader = /^on\s+/.test(trimmed);
    const isDefHeader = /^def\s+/.test(trimmed);

    // 1. Function calls (skip method calls after `.`, skip `on <event>`, skip `def <name>`).
    const callRe = /(^|[^.\w])([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/g;
    let cm: RegExpExecArray | null;
    while ((cm = callRe.exec(masked)) !== null) {
      const fnName = cm[2];
      const col = cm.index + cm[1].length;
      const openParen = masked.indexOf("(", col + fnName.length);
      if (isDefHeader && col <= masked.indexOf(fnName)) continue;
      if (isEventHeader && EVENT_NAME_SET.has(fnName)) continue;
      if (LANGUAGE_KEYWORDS.has(fnName) || userFns.has(fnName)) continue;

      if (REMOVED_LEGACY_FUNCTIONS[fnName]) {
        diagnostics.push({
          code: "removed_api",
          severity: "warning",
          message: `Function '${fnName}' was removed from the public API. Use ${REMOVED_LEGACY_FUNCTIONS[fnName]} instead.`,
          line: lineNum,
          column: col,
          suggestion: REMOVED_LEGACY_FUNCTIONS[fnName],
        });
        continue;
      }

      if (!KNOWN_FUNCTION_SET.has(fnName) && !VALID_INTERNAL_FUNCTIONS.has(fnName) && !GLOBAL_NAME_SET.has(fnName)) {
        const suggestion = findSimilarFunction(fnName);
        diagnostics.push({
          code: "unknown_function",
          severity: "warning",
          message: suggestion
            ? `Function '${fnName}' is not recognized. Did you mean: '${suggestion}'?`
            : `Function '${fnName}' is not recognized.`,
          line: lineNum,
          column: col,
          suggestion,
        });
        continue;
      }

      if (openParen < 0) continue;
      const closeParen = findMatchingParen(rawLine, openParen);
      const rawArgs = rawLine.slice(openParen + 1, closeParen);

      // 1a. Validate kwargs on unified schema functions
      const groupId = UNIFIED_FN_TO_GROUP[fnName];
      if (groupId) {
        const kwargs = extractTopLevelKwargs(rawArgs, openParen + 1);
        for (const kw of kwargs) {
          // `scale` is a supported shorthand on unified `transform*()`
          if (groupId === "transform" && kw.name === "scale") continue;
          const diag = checkPropertyDiagnostic(groupId, kw.name, {
            isWrite: true,
            line: lineNum,
            column: kw.col,
          });
          if (diag) diagnostics.push(diag);
        }
      }

      // 1b. Validate literal path on set_property / get_property
      if (fnName === "set_property" || fnName === "get_property") {
        const pathMatch = rawArgs.match(/^\s*(?:[^,]+,\s*)?["']([^"']+)["']/);
        if (pathMatch) {
          const pathStr = pathMatch[1];
          const segs = pathStr.split(".").filter(Boolean);
          const isWrite = fnName === "set_property";
          const pathCol = openParen + 1 + Math.max(0, rawArgs.indexOf(pathStr));
          if (segs.length === 1) {
            const diag = checkPropertyDiagnostic("self", segs[0], { isWrite, line: lineNum, column: pathCol });
            if (diag) diagnostics.push(diag);
          } else if (segs.length >= 2 && segs[0] !== "props" && segs[0] !== "data") {
            const diag = checkPropertyDiagnostic(segs[0], segs[1], { isWrite, line: lineNum, column: pathCol });
            if (diag) diagnostics.push(diag);
          }
        }
      }

      // 1c. Validate component lifecycle calls
      if (fnName === "add_component" || fnName === "remove_component" || fnName === "has_component") {
        const compMatch = rawArgs.match(/^[^,]+,\s*["']([^"']*)["']/);
        if (compMatch) {
          const compType = compMatch[1];
          const compCol = openParen + 1 + Math.max(0, rawArgs.indexOf(compType));
          if (!VALID_COMPONENT_TYPES.has(compType)) {
            diagnostics.push({
              code: "invalid_component",
              severity: "warning",
              message: `Unknown component type '${compType}'. Allowed: ${Array.from(VALID_COMPONENT_TYPES).join(", ")}.`,
              line: lineNum,
              column: compCol,
            });
          } else if (fnName === "add_component" && compType === "script") {
            diagnostics.push({
              code: "invalid_component",
              severity: "warning",
              message: "Cannot add 'script' component at runtime. Author scripts in the editor instead.",
              line: lineNum,
              column: compCol,
            });
          } else if (fnName === "remove_component" && !ATTACHABLE_COMPONENT_TYPES.has(compType)) {
            diagnostics.push({
              code: "invalid_component",
              severity: "warning",
              message: `Cannot remove '${compType}' component at runtime.`,
              line: lineNum,
              column: compCol,
            });
          }
        }
      }
    }

    // 2. Dot-path property access/write checks (`self.x`, `self.sprite.colr`, `obj.script.code`, etc.)
    const dotRe = /\b([a-zA-Z_][a-zA-Z0-9_]*(?:\.[a-zA-Z_][a-zA-Z0-9_]*)+)/g;
    let pm: RegExpExecArray | null;
    while ((pm = dotRe.exec(masked)) !== null) {
      const chain = pm[1];
      const parts = chain.split(".");
      const afterIdx = pm.index + chain.length;
      const tail = masked.slice(afterIdx);
      // Skip method calls like `arr.append(...)` or `self.parent(1)`
      if (/^\s*\(/.test(tail)) continue;
      // Skip global/local/custom user var scopes
      if (parts[0] === "g" || parts[0] === "l") continue;
      if (parts[0] === "self" && (parts[1] === "props" || parts[1] === "parent" || parts[1] === "child")) continue;
      const isWrite = /^\s*(?:\+|-|\*|\/|%|\||&|\^)?=(?!=)/.test(tail);

      if (parts[0] === "self" && parts.length === 2) {
        const diag = checkPropertyDiagnostic("self", parts[1], {
          isWrite,
          line: lineNum,
          column: pm.index + 5,
        });
        if (diag) diagnostics.push(diag);
      } else if (parts[0] === "self" && parts.length >= 3) {
        const grp = parts[1];
        const field = parts[2];
        const diag = checkPropertyDiagnostic(grp, field, {
          isWrite,
          line: lineNum,
          column: pm.index + parts[0].length + parts[1].length + 2,
        });
        if (diag) diagnostics.push(diag);
      } else if (parts.length >= 3) {
        const grp = parts[parts.length - 2];
        const field = parts[parts.length - 1];
        if (getPropertyGroup(grp) || VIRTUAL_PROP_GROUPS.has(grp)) {
          if (grp === "props") continue;
          const diag = checkPropertyDiagnostic(grp, field, {
            isWrite,
            line: lineNum,
            column: pm.index + chain.lastIndexOf(".") + 1,
          });
          if (diag) diagnostics.push(diag);
        }
      }
    }
  }

  return diagnostics;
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
