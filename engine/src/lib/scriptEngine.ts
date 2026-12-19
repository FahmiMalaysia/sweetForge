/**
 * Python-like script engine (custom built, no external library).
 *
 * UPGRADED — supports much more Python syntax now:
 *
 *   # Direct variable assignment (no need set_var()!)
 *   g.score = 0
 *   g.f = 1
 *   g.result = 1 + g.f
 *   l.counter = 0
 *   print(g.result)             # → 2
 *
 *   # Augmented assignment
 *   g.score += 10
 *   g.hp -= damage
 *   g.pos_x *= 2
 *
 *   # Lists
 *   g.items = [1, 2, 3]
 *   g.items[0] = 99
 *   print(g.items[1])           # → 2
 *   print(len(g.items))         # → 3
 *
 *   # Dicts
 *   g.config = {"speed": 5, "hp": 100}
 *   print(g.config["speed"])    # → 5
 *
 *   # f-strings (basic)
 *   print(f"Score: {g.score}, HP: {g.hp}")
 *
 *   # Ternary
 *   g.status = "alive" if g.hp > 0 else "dead"
 *
 *   # Function definitions
 *   def double(x):
 *       return x * 2
 *   print(double(5))            # → 10
 *
 *   # for-each over list
 *   for item in g.items:
 *       print(item)
 *
 *   # Multi-arg print
 *   print("a", "b", g.score)
 *
 *   # Math functions
 *   g.angle = 45
 *   g.sin_v = sin(g.angle * 3.14159 / 180)
 *   g.sq = sqrt(16)             # → 4
 *   g.pow = pow(2, 10)          # → 1024
 *
 * Standard events & functions documented below.
 */

import { evalExpr } from "./evalUtils";
import { requestWheelJoint, setWheelJointMotor, setWheelJointLimits } from "./physicsWorld";
import { parseRichText } from "./richText";
import { hasGameTranslation, resolveGameLocale, translateGameText, type GameLocalizationSettings } from "./gameI18n";
import { testCollision, aabbBounds } from "./collisionMath";
import {
  reportError,
  reportWarning,
  requireObjectFound,
  requireSoundFound,
  requireNumber,
  type ErrorReporterCtx,
  drainEngineDiagnostics } from "./errorReporter";
import { isScriptOnlyObject, createComponent, createUIControlConfig } from "./objectFactories";
import { PROPERTY_GROUPS, PROPERTY_ALIASES } from "./scriptApiRegistry";
import { composeChildWorld, childLocalFromWorld } from "./childUtils";


// ============================================================
// v2.0.14 SPLIT — internals moved to sibling modules (byte-identical
// code move, verified by the full test suite). Public API unchanged.
// ============================================================
import { execCall } from "./scriptEngineCall";
import { execStmts } from "./scriptEngineEval";
import { findObjectByIdInTree } from "./scriptEngineHelpers";
export {
  evalAst, execStmts, execPostfixPseudoCall, callBuiltinMethod, applyFormatSpec,
  assignCompVar, isEngineProxy, isRenderObjectLike, isTransformLike,
  applyTransformKwargs, getTransformAlias, setTransformAlias, applyGroupKwargs,
  ensureComponent, resolveSpriteAssetUrl, validatePropertyPath, normalizeComponentTypeArg,
  resolveGroupKwarg, closestRegistryName, runtimeGetAttr, runtimeSetAttr,
  runtimeResolveAuto, runtimeFindObjectById, checkAdsAvailableSync, normalizeAdType, triggerPlayAd,
} from "./scriptEngineEval";
export {
  findObjectByIdInTree, findObjectById, makeRuntimeId, cloneObjectTreeWithNewIds,
  initRuntimeForObjectTree, resolveRelativeRefs, findObjectByNameAll, findObjectByName,
  flattenObjects, normalizeKeyName, keyState, getWorldTransform, measureContentBounds,
  clampScroll, runtimeCreateObject, findAnimationClip, stopAnimationOn, isAnimationPlayingOn,
  scriptCollisionBounds, scriptBoundsOverlap, joystickStateFromTouch, writeJoystickGlobals,
  isGroundedByName, storagePrefix, readPersistentStorage, evalCallArgument, execCallAndReturn,
} from "./scriptEngineHelpers";
export { execCallCasesA } from "./scriptEngineCallCasesA";
export { execCallCasesB } from "./scriptEngineCallCasesB";
export { execCallCasesC } from "./scriptEngineCallCasesC";

export type Token = {
  type: "keyword" | "ident" | "number" | "string" | "op" | "newline" | "indent" | "eof";
  value: string;
  indent?: number;
  /** FIX (PYTHON ERRORS): 1-indexed line number where token starts.
   *  Used by Parser to throw accurate ParseError with line context. */
  line?: number;
  /** FIX (PYTHON ERRORS): 0-indexed column where token starts. */
  column?: number;
};

const KEYWORDS = new Set([
  "on", "if", "elif", "else", "for", "while", "in",
  "and", "or", "not", "true", "false", "True", "False", "self", "end", "break", "continue",
  "def", "return", "pass", "is", "None", "none",
  // FIX (TRY/EXCEPT SEBENAR): dahulu "try:" di-parse sebagai ungkapan
  // var(try) dan "except:" sebagai var(except) — kedua-dua blok berjalan
  // BERURUTAN secara kebetulan (garbage parse), bukan semantik try/except.
  // Kini struktur betul dengan block parsing.
  "try", "except",
]);

// VARIABLE SCOPE (legacy syntax — the ONLY syntax):
//   g.NAME = VALUE  → write ke ctx.globals (shared across semua objects/scripts)
//   l.NAME = VALUE  → write ke ctx.locals (per-object, shared by all scripts on that object)
//   NAME = VALUE    → auto-scope (locals kalau dah wujud, kalau tak globals)
//   NAME (read)     → locals dulu, kalau tak ada baru globals, lepas tu magic names/object.

// ====== Tokenizer ======
function tokenize(code: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const n = code.length;
  // FIX (PYTHON ERRORS): Track current line + column during tokenization.
  let curLine = 1;
  let curCol = 0;
  // FIX (PYTHON MULTILINE BRACKETS): Python membenarkan baris baharu DI
  // DALAM kurungan ( ) [ ] { } (implicit line joining). Dahulu newline
  // dikeluarkan sebagai token dan parser senyap menelan ia sebagai garbage
  // (fallback num(0)). Kedalaman kurungan dijejak supaya newline dalam
  // kurungan diabaikan seperti ruang putih.
  let bracketDepth = 0;

  const push = (t: Token) => { tokens.push(t); };

  /** Helper: snapshot current line+col before consuming a token. */
  const lineCol = () => ({ line: curLine, column: curCol });

  /** Helper: advance over a single character, updating line/col. */
  const advanceChar = (ch: string) => {
    if (ch === "\n") {
      curLine++;
      curCol = 0;
    } else {
      curCol++;
    }
  };

  const countIndent = (start: number): number => {
    let j = start;
    let count = 0;
    while (j < n) {
      const c = code[j];
      if (c === " ") { count++; j++; }
      else if (c === "\t") { count += 4; j++; }
      else break;
    }
    return count;
  };

  while (i < n) {
    const ch = code[i];
    const startPos = lineCol();

    // FIX (PYTHON LINE CONTINUATION): backslash di hujung baris menyambung
    // baris seterusnya (explicit line joining). Dahulu "\" dikeluarkan
    // sebagai token op dan newline selepasnya memecahkan ungkapan — parser
    // senyap makan semuanya (fallback num(0)).
    if (ch === "\\" && (code[i + 1] === "\n" || (code[i + 1] === "\r" && code[i + 2] === "\n"))) {
      i += code[i + 1] === "\n" ? 2 : 3;
      curCol += 2; // kedudukan lajur selepas sambungan tidak kritikal
      continue;
    }

    // Newline
    if (ch === "\n") {
      // FIX (PYTHON MULTILINE BRACKETS): dalam kurungan — tiada token
      // newline; baris seterusnya seperti ruang putih.
      if (bracketDepth > 0) {
        i++;
        curLine++;
        const afterNl = i;
        while (i < n && (code[i] === " " || code[i] === "\t")) i++;
        curCol = i - afterNl;
        continue;
      }
      let next = i + 1;
      if (code[next] === "\r") next++;
      const indent = countIndent(next);
      let j = next;
      while (j < n && (code[j] === " " || code[j] === "\t")) j++;
      let lineEnd = j;
      while (lineEnd < n && code[lineEnd] !== "\n") lineEnd++;
      const lineContent = code.slice(j, lineEnd).trim();
      if (lineContent === "" || lineContent.startsWith("#")) {
        push({ type: "newline", value: "\n", indent: -1, line: startPos.line, column: startPos.column });
      } else {
        push({ type: "newline", value: "\n", indent, line: startPos.line, column: startPos.column });
      }
      // Move to the first token on the next line. Keep its visual indentation
      // in curCol as well as on the newline token: parseIf may consume newline
      // tokens before an outer block regains control, and the token column is
      // then the only remaining way to recover that dedent boundary.
      curLine++;
      curCol = indent;
      i = j;
      continue;
    }
    if (ch === " " || ch === "\t" || ch === "\r") { i++; if (ch !== "\r") advanceChar(ch); continue; }
    // Comment
    if (ch === "#") {
      while (i < n && code[i] !== "\n") { i++; curCol++; }
      continue;
    }
    // f-string: f"..." or f'...'
    if ((ch === "f" || ch === "F") && (code[i + 1] === '"' || code[i + 1] === "'")) {
      const quote = code[i + 1];
      i += 2;
      curCol += 2;
      let s = "";
      while (i < n && code[i] !== quote) {
        if (code[i] === "\\" && i + 1 < n) {
          const nx = code[i + 1];
          if (nx === "n") s += "\n";
          else if (nx === "t") s += "\t";
          else s += nx;
          i += 2;
          curCol += 2;
        } else {
          s += code[i];
          i++;
          curCol++;
        }
      }
      i++; // skip closing quote
      curCol++;
      push({ type: "string", value: s, fstring: true, line: startPos.line, column: startPos.column } as any);
      continue;
    }
    // String
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i++;
      curCol++;
      let s = "";
      while (i < n && code[i] !== quote) {
        if (code[i] === "\\" && i + 1 < n) {
          const nx = code[i + 1];
          if (nx === "n") s += "\n";
          else if (nx === "t") s += "\t";
          else s += nx;
          i += 2;
          curCol += 2;
        } else {
          s += code[i];
          i++;
          curCol++;
        }
      }
      i++; // skip closing quote
      curCol++;
      push({ type: "string", value: s, line: startPos.line, column: startPos.column });
      continue;
    }
    // Number (handle decimals)
    if (/[0-9]/.test(ch) || (ch === "-" && /[0-9]/.test(code[i + 1] || ""))) {
      const prev = tokens[tokens.length - 1];
      const isSubtraction =
        ch === "-" &&
        prev &&
        (prev.type === "number" ||
          prev.type === "ident" ||
          (prev.type === "op" && (prev.value === ")" || prev.value === "]")));
      if (!isSubtraction) {
        let num = "";
        if (ch === "-") { num += "-"; i++; curCol++; }
        while (i < n && /[0-9.]/.test(code[i])) {
          num += code[i];
          i++;
          curCol++;
        }
        push({ type: "number", value: String(parseFloat(num)), line: startPos.line, column: startPos.column });
        continue;
      }
    }
    // Identifier / keyword / g.xxx / l.xxx
    if (/[a-zA-Z_]/.test(ch)) {
      let s = "";
      while (i < n && /[a-zA-Z0-9_]/.test(code[i])) {
        s += code[i];
        i++;
        curCol++;
      }
      // Handle g.xxx and l.xxx variable access
      if ((s === "g" || s === "l") && code[i] === ".") {
        let full = s + ".";
        i++; // skip dot
        curCol++;
        while (i < n && /[a-zA-Z0-9_]/.test(code[i])) {
          full += code[i];
          i++;
          curCol++;
        }
        push({ type: "ident", value: full, line: startPos.line, column: startPos.column });
        continue;
      }
      if (KEYWORDS.has(s)) {
        push({ type: "keyword", value: s, line: startPos.line, column: startPos.column });
      } else {
        push({ type: "ident", value: s, line: startPos.line, column: startPos.column });
      }
      continue;
    }
    // Multi-char operators
    const three = code.substr(i, 3);
    if (["**=", "//=", ">>=", "<<="].includes(three)) {
      push({ type: "op", value: three, line: startPos.line, column: startPos.column });
      i += 3;
      curCol += 3;
      continue;
    }
    const two = code.substr(i, 2);
    if (["==", "!=", ">=", "<=", "&&", "||", "+=", "-=", "*=", "/=", "%=",
         "//", "**", ">>", "<<", "&=", "|=", "^="].includes(two)) {
      push({ type: "op", value: two, line: startPos.line, column: startPos.column });
      i += 2;
      curCol += 2;
      continue;
    }
    // Single-char operators
    if ("+-*/%<>=()[]{},:.!&|^~".includes(ch)) {
      // FIX (PYTHON MULTILINE BRACKETS): jejak kedalaman kurungan
      if (ch === "(" || ch === "[" || ch === "{") bracketDepth++;
      else if (ch === ")" || ch === "]" || ch === "}") bracketDepth = Math.max(0, bracketDepth - 1);
      push({ type: "op", value: ch, line: startPos.line, column: startPos.column });
      i++;
      curCol++;
      continue;
    }
    i++;
    curCol++;
  }
  push({ type: "eof", value: "", line: curLine, column: curCol });
  return tokens;
}

// ====== AST nodes ======
export type Expr =
  | { kind: "num"; value: number }
  | { kind: "str"; value: string; isFString?: boolean }
  | { kind: "bool"; value: boolean }
  | { kind: "none" }
  | { kind: "var"; scope: "g" | "l" | "auto"; name: string }
  | { kind: "self" }
  | { kind: "list"; items: Expr[] }
  | { kind: "dict"; pairs: { key: Expr; value: Expr }[] }
  | { kind: "index"; target: Expr; index: Expr }
  | { kind: "attr"; target: Expr; name: string }
  | { kind: "binop"; op: string; left: Expr; right: Expr }
  | { kind: "unop"; op: string; operand: Expr }
  | { kind: "call"; name: string; args: Expr[]; kwargs: Record<string, Expr> }
  | { kind: "ternary"; cond: Expr; ifTrue: Expr; ifFalse: Expr }
  | { kind: "fstring"; parts: { literal: string }[] | { expr: Expr }[] | any }
  | { kind: "listcomp"; expr: Expr; varName: string; secondaryVar: string | null; iterable: Expr; filter: Expr | null }
  | { kind: "dictcomp"; keyExpr: Expr; valueExpr: Expr; varName: string; secondaryVar: string | null; iterable: Expr; filter: Expr | null };

export type Stmt =
  | { kind: "expr"; expr: Expr }
  | { kind: "assign"; target: Expr; op: string; value: Expr }
  | { kind: "if"; branches: { cond: Expr | null; body: Stmt[] }[] }
  | { kind: "for"; varName: string; secondaryVar?: string | null; iterable: Expr; body: Stmt[] }
  | { kind: "while"; cond: Expr; body: Stmt[] }
  | { kind: "break" }
  | { kind: "continue" }
  | { kind: "return"; value: Expr | null }
  | { kind: "pass" }
  | { kind: "funcdef"; name: string; params: string[]; defaults?: Array<Expr | null>; body: Stmt[] }
  | { kind: "try"; body: Stmt[]; exceptBodies: Stmt[][] };

export type EventDef = {
  event: string;
  touchType?: string;
  targetName?: string;  // for obj_touch: trigger by object name
  /** List of key names for `on key("W","V","B"):` multi-key matching. */
  keyNames?: string[];
  body: Stmt[];
};

export type Program = EventDef[];

// ====== Parser ======
class Parser {
  tokens: Token[];
  pos = 0;
  // FIX (PYTHON SYNTAX SILENT CORRUPTION): rekod token tak sah yang dahulu
  // ditelan senyap oleh fallback parsePrimary (yang pulangkan num(0)).
  // Skrip rosak seperti "x = = 1" sebelum ini di-parse JADI x = 0 tanpa
  // sebarang ralat — game berjalan dengan logik salah dan tiada siapa tahu,
  // terutamanya dalam APK di mana console tidak kelihatan. Kini ralat
  // dikutip di sini dan parseScript akan throw selepas parse selesai.
  parseErrors: Array<{
    message: string;
    line: number;
    column: number;
    tokenValue: string;
  }> = [];

  constructor(tokens: Token[]) { this.tokens = tokens; }

  /** Record a token that cannot start an expression. */
  recordBadToken(t: Token, context: string): void {
    this.parseErrors.push({
      message: `${context}: token "${t.value}" cannot start an expression`,
      line: t.line ?? 1,
      column: (t.column ?? 0) + 1,
      tokenValue: t.value,
    });
  }

  peek(offset = 0): Token {
    return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)];
  }
  next(): Token {
    const t = this.tokens[this.pos];
    if (t.type !== "eof") this.pos++;
    return t;
  }
  skipNewlines() {
    while (this.peek().type === "newline") this.next();
  }

  parseProgram(): Program {
    const events: EventDef[] = [];
    // Top-level statements (assignments, expressions) yang bukan dalam `on xxx:` block
    // dikumpulkan ke pseudo-event `__init__`. Ia di-execute sekali bila script load
    // (sebelum on run). Ini support pattern:
    //   g.Obj = "player"           # top-level assignment
    //   g.Config = {"speed": 5}    # top-level dict
    //   def helper(): return 42    # top-level function
    //   
    //   on run:
    //       print(g.Obj)           # → "player"
    let initStmts: Stmt[] = [];

    this.skipNewlines();
    while (this.peek().type !== "eof") {
      // Top-level def — collect into a special "_functions" pseudo-event
      if (this.peek().type === "keyword" && this.peek().value === "def") {
        const fn = this.parseFuncDef();
        if (fn) {
          events.push({ event: "__func__", body: [fn] });
        }
        // FIX (PYTHON SYNTAX SILENT CORRUPTION): branch `def` dahulu TIDAK
        // skipNewlines (branch `on` panggil) — selepas badan fungsi berakhir
        // di dedent, loop masuk semula dengan token newline dan parseStmt()
        // mem-parse newline itu sebagai ungkapan (fallback num(0) senyap).
        // Skrip sah seperti "def f(): return 1" diikuti kod top-level
        // menghasilkan garbage statement tanpa ralat.
        this.skipNewlines();
        continue;
      }
      // Top-level `on xxx:` event
      if (this.peek().type === "keyword" && this.peek().value === "on") {
        const ev = this.parseEvent();
        if (ev) events.push(ev);
        this.skipNewlines();
        continue;
      }
      // Top-level statement (assignment, expression) — collect ke __init__
      const stmt = this.parseStmt();
      if (stmt) initStmts.push(stmt);
      this.skipNewlines();
    }
    // Jika ada top-level statements, buat __init__ event di awal
    if (initStmts.length > 0) {
      events.unshift({ event: "__init__", body: initStmts });
    }
    return events;
  }

  /**
   * FIX (TRY/EXCEPT SEBENAR): struktur try/except yang betul. Dahulu
   * "try:" menjadi ungkapan var(try) dan "except:" var(except) — kedua-dua
   * blok dijalankan BERURUTAN oleh interpreter (semantik kemalangan yang
   * hanya "lulus" ujian kerana baris terakhir menulis ganti hasil).
   * Kini: badan try dijalankan; ralat runtime → badan except PERTAMA.
   * Sokongan: `except:` dan `except JenisRalat:` (jenis diabaikan).
   */
  parseTry(): Stmt {
    this.next(); // consume 'try'
    if (this.peek().type === "op" && this.peek().value === ":") this.next();
    const body = this.parseBlock();
    // FIX: parseBlock berhenti di dedent TANPA memakan newline sebelum
    // "except" — lompat newline supaya semakan "except" berfungsi.
    this.skipNewlines();
    const exceptBodies: Stmt[][] = [];
    while (this.peek().type === "keyword" && this.peek().value === "except") {
      this.next(); // consume 'except'
      // `except:` atau `except JenisRalat:` — langkau jenis ralat sehingga ':'
      if (!(this.peek().type === "op" && this.peek().value === ":")) {
        while (
          !(this.peek().type === "op" && this.peek().value === ":") &&
          this.peek().type !== "newline" && this.peek().type !== "eof"
        ) this.next();
      }
      if (this.peek().type === "op" && this.peek().value === ":") this.next();
      exceptBodies.push(this.parseBlock());
      this.skipNewlines();
    }
    return { kind: "try", body, exceptBodies };
  }

  parseFuncDef(): Stmt | null {
    this.next(); // consume 'def'
    const nameTok = this.next();
    if (nameTok.type !== "ident") return null;
    const name = nameTok.value;
    let params: string[] = [];
    // FIX (DEFAULT ARGS SEBENAR): dahulu "def f(a, b=2)" tak pernah disokong —
    // parser tak makan nilai default, parseBlock dijalankan atas token "=" dan
    // fallback num(0) senyap merosakkan badan fungsi. Kini nilai default
    // di-parse dan diikat masa call (evalAst case "call").
    let defaults: Array<Expr | null> = [];
    if (this.peek().type === "op" && this.peek().value === "(") {
      this.next();
      while (!(this.peek().type === "op" && this.peek().value === ")")) {
        if (this.peek().type === "ident") {
          params.push(this.next().value);
          if (this.peek().type === "op" && this.peek().value === "=") {
            this.next();
            defaults.push(this.parseExpr());
          } else {
            defaults.push(null);
          }
        }
        if (this.peek().type === "op" && this.peek().value === ",") this.next();
        else break;
      }
      if (this.peek().type === "op" && this.peek().value === ")") this.next();
    }
    if (this.peek().type === "op" && this.peek().value === ":") this.next();
    const body = this.parseBlock();
    return { kind: "funcdef", name, params, defaults, body };
  }

  parseEvent(): EventDef | null {
    const t = this.peek();
    if (t.type !== "keyword" || t.value !== "on") {
      while (this.peek().type !== "newline" && this.peek().type !== "eof") this.next();
      return null;
    }
    this.next();
    const nameTok = this.next();
    if (nameTok.type !== "ident") return null;
    const name = nameTok.value;
    let touchType: string | undefined;
    let targetName: string | undefined;
    if (this.peek().type === "op" && this.peek().value === "(") {
      this.next();
      // SPECIAL CASE for key events: `on key("W")`, `on key("W","V","B")`,
      // `on key("down","w")`. The first arg can be either a touch type
      // ("down"/"up") OR a key name ("W"). We detect by checking if the
      // arg matches "down"/"up" — if not, it's a key name (targetName).
      // For backward compat, `on key("down", "w")` still works as type+key.
      const collectedArgs: string[] = [];
      // First arg
      if (this.peek().type === "string") {
        collectedArgs.push(this.peek().value);
        this.next();
      } else if (this.peek().type === "ident") {
        collectedArgs.push(this.peek().value);
        this.next();
      }
      // Remaining args (comma-separated)
      while (this.peek().type === "op" && this.peek().value === ",") {
        this.next();
        if (this.peek().type === "string") {
          collectedArgs.push(this.peek().value);
          this.next();
        } else if (this.peek().type === "ident") {
          collectedArgs.push(this.peek().value);
          this.next();
        }
      }
      if (this.peek().type === "op" && this.peek().value === ")") this.next();
      // For 'key' events specifically: if first arg is "down" or "up",
      // it's touchType and remaining are targetName(s). Otherwise, ALL
      // args are targetName(s) — the user wrote `on key("W")` or `on key("W","V")`.
      if (name === "key") {
        if (collectedArgs.length > 0 && (collectedArgs[0] === "down" || collectedArgs[0] === "up")) {
          touchType = collectedArgs[0];
          const keys = collectedArgs.slice(1);
          if (keys.length > 0) targetName = keys.join("|");
        } else {
          // All args are key names
          targetName = collectedArgs.join("|");
        }
      } else {
        // Standard handling for other events (touch, collision, etc.)
        if (collectedArgs.length > 0) touchType = collectedArgs[0];
        if (collectedArgs.length > 1) targetName = collectedArgs.slice(1).join("|");
      }
    }
    if (this.peek().type === "op" && this.peek().value === ":") this.next();
    const body = this.parseBlock();
    const eventName = mapEventName(name);
    return { event: eventName, touchType, targetName, body };
  }

  parseBlock(): Stmt[] {
    const stmts: Stmt[] = [];
    let minIndent = -1;

    while (true) {
      let lookPos = this.pos;
      let nextIndent = -1;
      while (lookPos < this.tokens.length && this.tokens[lookPos].type === "newline") {
        const t = this.tokens[lookPos];
        if (t.indent !== undefined && t.indent >= 0) nextIndent = t.indent;
        lookPos++;
      }

      if (lookPos >= this.tokens.length || this.tokens[lookPos].type === "eof") {
        this.pos = lookPos;
        break;
      }

      const nextTok = this.tokens[lookPos];
      // Most callers enter parseBlock immediately after a newline, but
      // parseIf may consume intervening newlines while looking for a matching
      // elif/else. In that case, recover this line's indentation from its
      // first token column so dedent boundaries are still respected.
      if (nextIndent < 0) nextIndent = nextTok.column ?? 0;
      if (nextTok.type === "keyword") {
        if (nextTok.value === "on" || nextTok.value === "elif" || nextTok.value === "else") break;
        if (nextTok.value === "end") {
          this.pos = lookPos + 1;
          break;
        }
      }

      if (minIndent < 0) {
        minIndent = nextIndent >= 0 ? nextIndent : 0;
      } else if (nextIndent >= 0 && nextIndent < minIndent) {
        // Leave the parser at the dedented statement. A parent block may need
        // to consume it, and its indentation is otherwise lost after callers
        // skip the preceding newline tokens.
        this.pos = lookPos;
        break;
      }

      this.pos = lookPos;
      const stmt = this.parseStmt();
      if (stmt) stmts.push(stmt);
    }
    return stmts;
  }

  parseStmt(): Stmt | null {
    const t = this.peek();
    if (t.type === "keyword") {
      if (t.value === "if") return this.parseIf();
      if (t.value === "for") return this.parseFor();
      if (t.value === "while") return this.parseWhile();
      if (t.value === "def") return this.parseFuncDef();
      // FIX (TRY/EXCEPT SEBENAR): handler struktur try/except — lihat parseTry.
      if (t.value === "try") return this.parseTry();
      if (t.value === "break") { this.next(); return { kind: "break" }; }
      if (t.value === "continue") { this.next(); return { kind: "continue" }; }
      if (t.value === "return") {
        this.next();
        // Optional return value
        if (this.peek().type === "newline" || this.peek().type === "eof" ||
            (this.peek().type === "op" && this.peek().value === "end")) {
          return { kind: "return", value: null };
        }
        return { kind: "return", value: this.parseExpr() };
      }
      if (t.value === "pass") { this.next(); return { kind: "pass" }; }
    }
    // REMOVED SYNTAX GUARD: `global NAME` / `local NAME` keyword syntax telah
    // dibuang. Beri error yang jelas (bukan silent fallback) supaya user tahu
    // kena guna prefix syntax: g.NAME (global) / l.NAME (local).
    if (t.type === "ident" && (t.value === "global" || t.value === "local")) {
      const nextTok = this.peek(1);
      if (nextTok.type === "ident") {
        const prefix = t.value === "global" ? "g" : "l";
        throw new ParseError(
          `"${t.value} ${nextTok.value}" — the "${t.value}" keyword syntax no longer exists. Write "${prefix}.${nextTok.value}" instead (e.g. ${prefix}.${nextTok.value} = 0).`,
          t.line ?? 1,
          t.column ?? 0,
          t.value,
        );
      }
    }
    // Expression or assignment
    const expr = this.parseExpr();

    // TUPLE UNPACKING on LHS: `a, b = 1, 2` OR `a, b, c = some_list`.
    // After parsing the first expression `a`, if we see a comma, collect
    // all comma-separated targets into a `list` AST node and treat the
    // following `=` as a multi-assign.
    if (this.peek().type === "op" && this.peek().value === ",") {
      const targets: Expr[] = [expr];
      while (this.peek().type === "op" && this.peek().value === ",") {
        this.next(); // consume comma
        // Allow trailing comma: a, b, = 1, 2,
        if (this.peek().type === "newline" || this.peek().type === "eof") break;
        targets.push(this.parseExpr());
      }
      // Now we expect an assignment operator
      if (this.peek().type === "op" &&
          ["=", "+=", "-=", "*=", "/=", "%=", "//=", "**=", "&=", "|=", "^="].includes(this.peek().value)) {
        const op = this.next().value;
        const firstVal = this.parseExpr();
        // RHS tuple: a, b = 1, 2 → b = [1, 2]
        if (this.peek().type === "op" && this.peek().value === ",") {
          const items = [firstVal];
          while (this.peek().type === "op" && this.peek().value === ",") {
            this.next();
            if (this.peek().type === "newline" || this.peek().type === "eof") break;
            items.push(this.parseExpr());
          }
          const tupleValue: Expr = { kind: "list", items };
          const targetList: Expr = { kind: "list", items: targets };
          return { kind: "assign", target: targetList, op, value: tupleValue };
        }
        const targetList: Expr = { kind: "list", items: targets };
        return { kind: "assign", target: targetList, op, value: firstVal };
      }
      // No `=` after tuple — treat as expr stmt (rare; graceful degradation).
      return { kind: "expr", expr };
    }

    // Check for assignment operators
    if (this.peek().type === "op" &&
        ["=", "+=", "-=", "*=", "/=", "%=", "//=", "**=", "&=", "|=", "^="].includes(this.peek().value)) {
      const op = this.next().value;
      const firstVal = this.parseExpr();
      // SUPPORT TUPLE: g.Obj = "player", "player1" → list ["player", "player1"]
      // Python implicit tuple: a = 1, 2, 3 → a = (1, 2, 3)
      if (this.peek().type === "op" && this.peek().value === ",") {
        const items = [firstVal];
        while (this.peek().type === "op" && this.peek().value === ",") {
          this.next(); // consume comma
          // Allow trailing comma: a = 1, 2,
          if (this.peek().type === "newline" || this.peek().type === "eof") break;
          items.push(this.parseExpr());
        }
        const tupleValue: Expr = { kind: "list", items };  // treat as list
        return { kind: "assign", target: expr, op, value: tupleValue };
      }
      return { kind: "assign", target: expr, op, value: firstVal };
    }

    return { kind: "expr", expr };
  }

  parseIf(): Stmt {
    const ifTok = this.next();
    // `else`/`elif` belongs to this `if` only when it is aligned with the
    // `if` header. Without this check, an `else` aligned with an outer `if`
    // is incorrectly consumed by a nested `if` (nearest-if parsing alone is
    // not sufficient when indentation defines block structure).
    const ifIndent = ifTok.column ?? 0;
    const cond = this.parseExpr();
    if (this.peek().type === "op" && this.peek().value === ":") this.next();
    const body = this.parseBlock();
    const branches: { cond: Expr | null; body: Stmt[] }[] = [{ cond, body }];
    this.skipNewlines();
    while (
      this.peek().type === "keyword" &&
      (this.peek().value === "elif" || this.peek().value === "else") &&
      (this.peek().column ?? 0) === ifIndent
    ) {
      const kw = this.next().value;
      if (kw === "elif") {
        const cond2 = this.parseExpr();
        if (this.peek().type === "op" && this.peek().value === ":") this.next();
        const body2 = this.parseBlock();
        branches.push({ cond: cond2, body: body2 });
        this.skipNewlines();
      } else {
        if (this.peek().type === "op" && this.peek().value === ":") this.next();
        const body2 = this.parseBlock();
        branches.push({ cond: null, body: body2 });
        this.skipNewlines();
        break;
      }
    }
    return { kind: "if", branches };
  }

  parseFor(): Stmt {
    this.next();
    const varName = this.next().value;
    // Tuple destructuring: `for k, v in dict.items()` — capture second var name.
    let secondaryVar: string | null = null;
    if (this.peek().type === "op" && this.peek().value === ",") {
      this.next();
      secondaryVar = this.next().value;
    }
    if (this.peek().type === "keyword" && this.peek().value === "in") this.next();
    // iterable: range(...) OR a list/var expression
    let iterable: Expr;
    if (this.peek().type === "ident" && this.peek().value === "range") {
      this.next();
      if (this.peek().type === "op" && this.peek().value === "(") {
        this.next();
        // range can have 1, 2, or 3 args: range(stop), range(start, stop), range(start, stop, step)
        const args: Expr[] = [];
        while (!(this.peek().type === "op" && this.peek().value === ")")) {
          args.push(this.parseExpr());
          if (this.peek().type === "op" && this.peek().value === ",") this.next();
          else break;
        }
        if (this.peek().type === "op" && this.peek().value === ")") this.next();
        // Wrap as a special "range" call — evalAst handles it
        iterable = { kind: "call", name: "range", args, kwargs: {} };
      } else {
        // FIX (PYTHON SYNTAX SILENT CORRUPTION): "for i in range" tanpa "("
        // dahulu senyap iterate num(0). Rekod ralat, kekal num(0) untuk pulih.
        this.recordBadToken(this.peek(), "Syntax error — range requires parentheses, e.g. range(5)");
        iterable = { kind: "num", value: 0 };
      }
    } else {
      iterable = this.parseExpr();
    }
    if (this.peek().type === "op" && this.peek().value === ":") this.next();
    const body = this.parseBlock();
    return { kind: "for", varName, secondaryVar, iterable, body } as any;
  }

  parseWhile(): Stmt {
    this.next();
    const cond = this.parseExpr();
    if (this.peek().type === "op" && this.peek().value === ":") this.next();
    const body = this.parseBlock();
    return { kind: "while", cond, body };
  }

  // Expression parsing with precedence
  parseExpr(): Expr {
    return this.parseTernary();
  }

  // Flag to disable ternary `if` parsing inside comprehension iterables.
  // When parsing `arr if cond`, we need `if` to belong to the comprehension,
  // not to be consumed as a ternary expression.
  private _inCompIterable = false;

  parseTernary(): Expr {
    const cond = this.parseOr();
    // Only consume `if` as ternary if we're not inside a comprehension iterable.
    if (!this._inCompIterable && this.peek().type === "keyword" && this.peek().value === "if") {
      this.next();
      const test = this.parseOr();
      if (this.peek().type === "keyword" && this.peek().value === "else") {
        this.next();
        const ifFalse = this.parseTernary();
        return { kind: "ternary", cond: test, ifTrue: cond, ifFalse };
      }
    }
    return cond;
  }

  parseOr(): Expr {
    let left = this.parseAnd();
    while (
      (this.peek().type === "op" && this.peek().value === "||") ||
      (this.peek().type === "keyword" && this.peek().value === "or")
    ) {
      this.next();
      const right = this.parseAnd();
      left = { kind: "binop", op: "||", left, right };
    }
    return left;
  }
  parseAnd(): Expr {
    let left = this.parseNot();
    while (
      (this.peek().type === "op" && this.peek().value === "&&") ||
      (this.peek().type === "keyword" && this.peek().value === "and")
    ) {
      this.next();
      const right = this.parseNot();
      left = { kind: "binop", op: "&&", left, right };
    }
    return left;
  }
  parseNot(): Expr {
    if (this.peek().type === "keyword" && this.peek().value === "not") {
      this.next();
      return { kind: "unop", op: "!", operand: this.parseNot() };
    }
    if (this.peek().type === "op" && this.peek().value === "!") {
      this.next();
      return { kind: "unop", op: "!", operand: this.parseNot() };
    }
    return this.parseComparison();
  }
  parseComparison(): Expr {
    let left = this.parseAddSub();
    // Python comparison chaining: a < b < c means (a < b) AND (b < c).
    // We collect each comparison as a separate ANDed clause so that
    // 0 < 100 < 10 evaluates as (0 < 100) && (100 < 10) = false.
    const chain: { op: string; right: Expr }[] = [];
    while (this.peek().type === "op" && ["==", "!=", ">", "<", ">=", "<="].includes(this.peek().value)) {
      const op = this.next().value;
      const right = this.parseAddSub();
      chain.push({ op, right });
    }
    if (chain.length === 1) {
      left = { kind: "binop", op: chain[0].op, left, right: chain[0].right };
    } else if (chain.length > 1) {
      // Build: ((left OP1 r1) AND (r1 OP2 r2)) AND (r2 OP3 r3) ...
      let result: Expr = { kind: "binop", op: chain[0].op, left, right: chain[0].right };
      for (let i = 1; i < chain.length; i++) {
        const nextCmp: Expr = { kind: "binop", op: chain[i].op, left: chain[i - 1].right, right: chain[i].right };
        result = { kind: "binop", op: "&&", left: result, right: nextCmp };
      }
      left = result;
    }
    // 'in' operator: x in arr → contains check.
    // We use op "in" which evalAst handles specially.
    if (this.peek().type === "keyword" && this.peek().value === "in") {
      this.next();
      const right = this.parseAddSub();
      left = { kind: "binop", op: "in", left, right };
    }
    // 'not in' operator: x not in arr
    if (this.peek().type === "keyword" && this.peek().value === "not" &&
        this.tokens[this.pos + 1]?.type === "keyword" && this.tokens[this.pos + 1]?.value === "in") {
      this.next(); // consume 'not'
      this.next(); // consume 'in'
      const right = this.parseAddSub();
      left = { kind: "unop", op: "!", operand: { kind: "binop", op: "in", left, right } };
    }
    // 'is' keyword (for None check)
    if (this.peek().type === "keyword" && this.peek().value === "is") {
      this.next();
      const right = this.parseAddSub();
      left = { kind: "binop", op: "is", left, right };
    }
    return left;
  }
  parseAddSub(): Expr {
    let left = this.parseMulDiv();
    while (this.peek().type === "op" && (this.peek().value === "+" || this.peek().value === "-")) {
      const op = this.next().value;
      const right = this.parseMulDiv();
      left = { kind: "binop", op, left, right };
    }
    return left;
  }
  parseMulDiv(): Expr {
    let left = this.parseBitOr();
    while (this.peek().type === "op" && ["*", "/", "%", "//"].includes(this.peek().value)) {
      const op = this.next().value;
      const right = this.parseBitOr();
      left = { kind: "binop", op, left, right };
    }
    return left;
  }
  parseBitOr(): Expr {
    let left = this.parseBitXor();
    while (this.peek().type === "op" && this.peek().value === "|") {
      this.next();
      const right = this.parseBitXor();
      left = { kind: "binop", op: "|", left, right };
    }
    return left;
  }
  parseBitXor(): Expr {
    let left = this.parseBitAnd();
    while (this.peek().type === "op" && this.peek().value === "^") {
      this.next();
      const right = this.parseBitAnd();
      left = { kind: "binop", op: "^", left, right };
    }
    return left;
  }
  parseBitAnd(): Expr {
    let left = this.parseShift();
    while (this.peek().type === "op" && this.peek().value === "&") {
      this.next();
      const right = this.parseShift();
      left = { kind: "binop", op: "&", left, right };
    }
    return left;
  }
  parseShift(): Expr {
    let left = this.parsePower();
    while (this.peek().type === "op" && (this.peek().value === "<<" || this.peek().value === ">>")) {
      const op = this.next().value;
      const right = this.parsePower();
      left = { kind: "binop", op, left, right };
    }
    return left;
  }
  parsePower(): Expr {
    const left = this.parseUnary();
    if (this.peek().type === "op" && this.peek().value === "**") {
      this.next();
      const right = this.parsePower(); // right-assoc
      return { kind: "binop", op: "**", left, right };
    }
    return left;
  }
  parseUnary(): Expr {
    if (this.peek().type === "op" && this.peek().value === "-") {
      this.next();
      return { kind: "unop", op: "-", operand: this.parseUnary() };
    }
    if (this.peek().type === "op" && this.peek().value === "+") {
      this.next();
      return this.parseUnary();
    }
    if (this.peek().type === "op" && this.peek().value === "~") {
      this.next();
      return { kind: "unop", op: "~", operand: this.parseUnary() };
    }
    return this.parsePostfix();
  }
  parsePostfix(): Expr {
    let expr = this.parsePrimary();
    // Handle indexing [ ], attribute ., and call () — chained postfixes.
    // Supports: arr[0].foo[1], obj.method(x), arr.append(x), dict.get(k, d).
    while (true) {
      if (this.peek().type === "op" && this.peek().value === "[") {
        this.next();
        // Slice syntax support: arr[0:3], arr[::2], arr[-3:], arr[:-1]
        // Detect ':' as separator (Python slice).
        const isColon = (t: any) => t.type === "op" && t.value === ":";
        if (isColon(this.peek())) {
          // [start:stop] or [:stop]
          this.next(); // consume ':'
          const stop = isColon(this.peek()) ? null : this.parseExpr();
          let step: Expr | null = null;
          if (isColon(this.peek())) {
            this.next();
            step = isColon(this.peek()) || this.peek().type === "op" && this.peek().value === "]" ? null : this.parseExpr();
          }
          if (this.peek().type === "op" && this.peek().value === "]") this.next();
          // Represent as call to __slice__ with start=null, stop, step
n          expr = {
            kind: "call",
            name: "__slice__",
            args: [expr, { kind: "none" }, stop || { kind: "none" }, step || { kind: "none" }],
            kwargs: {},
          };
        } else {
          const idx = this.parseExpr();
          // Detect ':' AFTER first expression → slice with start
          if (isColon(this.peek())) {
            this.next(); // consume ':'
            const stop = isColon(this.peek()) || (this.peek().type === "op" && this.peek().value === "]") ? null : this.parseExpr();
            let step: Expr | null = null;
            if (isColon(this.peek())) {
              this.next();
              step = (this.peek().type === "op" && this.peek().value === "]") ? null : this.parseExpr();
            }
            if (this.peek().type === "op" && this.peek().value === "]") this.next();
            expr = {
              kind: "call",
              name: "__slice__",
              args: [expr, idx, stop || { kind: "none" }, step || { kind: "none" }],
              kwargs: {},
            };
          } else {
            if (this.peek().type === "op" && this.peek().value === "]") this.next();
            expr = { kind: "index", target: expr, index: idx };
          }
        }
      } else if (this.peek().type === "op" && this.peek().value === ".") {
        this.next();
        const nameTok = this.next();
        if (nameTok.type === "ident") {
          expr = { kind: "attr", target: expr, name: nameTok.value };
        }
      } else if (this.peek().type === "op" && this.peek().value === "(") {
        // Method call on attr/index/expression: expr.method(args) or (expr)(args)
        this.next(); // consume '('
        const args: Expr[] = [];
        const kwargs: Record<string, Expr> = {};
        while (!(this.peek().type === "op" && this.peek().value === ")")) {
          if (this.peek().type === "ident" && this.tokens[this.pos + 1]?.type === "op" && this.tokens[this.pos + 1]?.value === "=") {
            const kwName = this.next().value;
            this.next(); // '='
            const val = this.parseExpr();
            kwargs[kwName] = val;
          } else {
            args.push(this.parseExpr());
          }
          if (this.peek().type === "op" && this.peek().value === ",") this.next();
          else break;
        }
        if (this.peek().type === "op" && this.peek().value === ")") this.next();
        // Wrap as a method call AST: kind "method_call" with target + method name + args
        // We re-use "call" with a special marker via target attribute.
        if (expr.kind === "attr") {
          // arr.append(x) → method call on arr.append
          expr = { kind: "call", name: "__method__", args: [expr.target, { kind: "str", value: expr.name }, ...args], kwargs } as any;
        } else {
          // (expr)(args) — direct call on expression result
          expr = { kind: "call", name: "__call__", args: [expr, ...args], kwargs } as any;
        }
      } else {
        break;
      }
    }
    return expr;
  }
  parsePrimary(): Expr {
    const t = this.peek();
    if (t.type === "number") {
      this.next();
      return { kind: "num", value: parseFloat(t.value) };
    }
    if (t.type === "string") {
      this.next();
      // Check for f-string flag
      if ((t as any).fstring) {
        return this.buildFString(t.value);
      }
      return { kind: "str", value: t.value };
    }
    if (t.type === "keyword" && (t.value === "true" || t.value === "True")) {
      this.next();
      return { kind: "bool", value: true };
    }
    if (t.type === "keyword" && (t.value === "false" || t.value === "False")) {
      this.next();
      return { kind: "bool", value: false };
    }
    if (t.type === "keyword" && (t.value === "None" || t.value === "none")) {
      this.next();
      return { kind: "none" };
    }
    if (t.type === "keyword" && t.value === "self") {
      this.next();
      return { kind: "self" };
    }
    // List literal OR list comprehension [expr for x in iter if cond]
    if (t.type === "op" && t.value === "[") {
      this.next();
      // Check for empty list
      if (this.peek().type === "op" && this.peek().value === "]") {
        this.next();
        return { kind: "list", items: [] };
      }
      const firstExpr = this.parseExpr();
      // List comprehension: [expr for var in iter] or [expr for var in iter if cond]
      if (this.peek().type === "keyword" && this.peek().value === "for") {
        this.next(); // consume 'for'
        const varName = this.next().value;
        // Tuple destructuring: for k, v in ...
        let secondaryVar: string | null = null;
        if (this.peek().type === "op" && this.peek().value === ",") {
          this.next();
          secondaryVar = this.next().value;
        }
        if (this.peek().type === "keyword" && this.peek().value === "in") this.next();
        // Disable ternary `if` parsing while parsing the iterable so that
        // `[x for x in arr if cond]` treats `if` as the comprehension filter.
        this._inCompIterable = true;
        const iterable = this.parseExpr();
        this._inCompIterable = false;
        // Optional filter: if condition
        let filter: Expr | null = null;
        if (this.peek().type === "keyword" && this.peek().value === "if") {
          this.next();
          filter = this.parseExpr();
        }
        if (this.peek().type === "op" && this.peek().value === "]") this.next();
        return {
          kind: "listcomp",
          expr: firstExpr,
          varName,
          secondaryVar,
          iterable,
          filter,
        } as any;
      }
      // Regular list
      const items: Expr[] = [firstExpr];
      while (this.peek().type === "op" && this.peek().value === ",") {
        this.next();
        if (this.peek().type === "op" && this.peek().value === "]") break; // trailing comma
        items.push(this.parseExpr());
      }
      if (this.peek().type === "op" && this.peek().value === "]") this.next();
      return { kind: "list", items };
    }
    // Dict literal OR dict comprehension {k: v for k, v in iter}
    if (t.type === "op" && t.value === "{") {
      this.next();
      if (this.peek().type === "op" && this.peek().value === "}") {
        this.next();
        return { kind: "dict", pairs: [] };
      }
      const keyExpr = this.parseExpr();
      if (this.peek().type === "op" && this.peek().value === ":") this.next();
      const valueExpr = this.parseExpr();
      // Dict comprehension: {k: v for x in iter}
      if (this.peek().type === "keyword" && this.peek().value === "for") {
        this.next();
        const varName = this.next().value;
        // Tuple destructuring: for k, v in ...
        let secondaryVar: string | null = null;
        if (this.peek().type === "op" && this.peek().value === ",") {
          this.next();
          secondaryVar = this.next().value;
        }
        if (this.peek().type === "keyword" && this.peek().value === "in") this.next();
        this._inCompIterable = true;
        const iterable = this.parseExpr();
        this._inCompIterable = false;
        let filter: Expr | null = null;
        if (this.peek().type === "keyword" && this.peek().value === "if") {
          this.next();
          filter = this.parseExpr();
        }
        if (this.peek().type === "op" && this.peek().value === "}") this.next();
        return { kind: "dictcomp", keyExpr, valueExpr, varName, secondaryVar, iterable, filter } as any;
      }
      // Regular dict
      const pairs: { key: Expr; value: Expr }[] = [{ key: keyExpr, value: valueExpr }];
      while (this.peek().type === "op" && this.peek().value === ",") {
        this.next();
        if (this.peek().type === "op" && this.peek().value === "}") break; // trailing comma
        const k = this.parseExpr();
        if (this.peek().type === "op" && this.peek().value === ":") this.next();
        const v = this.parseExpr();
        pairs.push({ key: k, value: v });
      }
      if (this.peek().type === "op" && this.peek().value === "}") this.next();
      return { kind: "dict", pairs };
    }
    if (t.type === "ident") {
      const name = t.value;
      this.next();
      // Variable access (g.xxx or l.xxx)
      if (name.startsWith("g.") || name.startsWith("l.")) {
        const scope = name[0] as "g" | "l";
        const varName = name.slice(2);
        return { kind: "var", scope, name: varName };
      }
      // Builtins without args / auto-scope var
      if (this.peek().type !== "op" || this.peek().value !== "(") {
        return { kind: "var", scope: "auto", name };
      }
      // Function call
      this.next(); // consume '('
      const args: Expr[] = [];
      const kwargs: Record<string, Expr> = {};
      while (!(this.peek().type === "op" && this.peek().value === ")")) {
        if (this.peek().type === "ident" && this.tokens[this.pos + 1]?.type === "op" && this.tokens[this.pos + 1]?.value === "=") {
          const kwName = this.next().value;
          this.next(); // '='
          const val = this.parseExpr();
          kwargs[kwName] = val;
        } else {
          args.push(this.parseExpr());
        }
        if (this.peek().type === "op" && this.peek().value === ",") this.next();
        else break;
      }
      if (this.peek().type === "op" && this.peek().value === ")") this.next();
      return { kind: "call", name, args, kwargs };
    }
    if (t.type === "op" && t.value === "(") {
      this.next();
      // FIX (PYTHON SYNTAX SILENT CORRUPTION): tuple berkurung (1, 2, 3)
      // dahulu hanya parsing grouping — elemen selepas koma pertama jatuh ke
      // luar ungkapan dan ditelan fallback num(0) senyap, jadi
      // "t = (1, 2, 3)" sebenarnya t = 1 + garbage. Kini parse penuh sebagai
      // tuple, memakai perwakilan list yang sama dengan tuple implicit
      // (a, b = 1, 2) supaya unpacking berfungsi seragam.
      if (this.peek().type === "op" && this.peek().value === ")") {
        this.next();
        return { kind: "list", items: [] };
      }
      const firstExpr = this.parseExpr();
      if (this.peek().type === "op" && this.peek().value === ",") {
        const items: Expr[] = [firstExpr];
        while (this.peek().type === "op" && this.peek().value === ",") {
          this.next();
          if (this.peek().type === "op" && this.peek().value === ")") break; // trailing comma
          items.push(this.parseExpr());
        }
        if (this.peek().type === "op" && this.peek().value === ")") this.next();
        return { kind: "list", items };
      }
      if (this.peek().type === "op" && this.peek().value === ")") this.next();
      return firstExpr;
    }
    // FIX (PYTHON SYNTAX SILENT CORRUPTION): fallback dahulu SILENTLY
    // pulangkan num(0) — contoh "x = = 1" di-parse jadi x = 0 tanpa ralat.
    // Kini ralat direkod; AST num(0) kekal buat sementara supaya parser boleh
    // pulih dan kutip lebih banyak ralat dalam satu larian, kemudian
    // parseScript throw di hujung dengan ralat pertama.
    this.recordBadToken(t, "Syntax error");
    this.next();
    return { kind: "num", value: 0 };
  }

  /**
   * Build an f-string AST from a string with {expr} placeholders.
   * Example: f"Score: {g.score}" → list of parts that get concatenated at eval.
   */
  buildFString(raw: string): Expr {
    // We'll parse {expr} segments using a sub-tokenizer
    // Supports Python format spec: {expr:format_spec} e.g. {x:.2f}, {x:03d}
    const parts: any[] = [];
    let i = 0;
    let literal = "";
    while (i < raw.length) {
      if (raw[i] === "{" && raw[i + 1] === "{") {
        literal += "{";
        i += 2;
      } else if (raw[i] === "}" && raw[i + 1] === "}") {
        literal += "}";
        i += 2;
      } else if (raw[i] === "{") {
        if (literal) { parts.push({ literal }); literal = ""; }
        i++; // skip {
        let exprSrc = "";
        let formatSpec = "";
        let depth = 1;
        let sawColon = false;
        while (i < raw.length && depth > 0) {
          if (raw[i] === "{") depth++;
          else if (raw[i] === "}") { depth--; if (depth === 0) break; }
          else if (raw[i] === ":" && depth === 1 && !sawColon) {
            // Switch to collecting format spec — but only at top level
            // (not inside nested expressions).
            sawColon = true;
            i++;
            continue;
          }
          if (sawColon) formatSpec += raw[i];
          else exprSrc += raw[i];
          i++;
        }
        i++; // skip }
        // Parse the expr source
        try {
          const subTokens = tokenize(exprSrc);
          const subParser = new Parser(subTokens);
          const expr = subParser.parseExpr();
          parts.push({ expr, formatSpec: formatSpec || undefined });
        } catch {
          // ignore parse errors
n        }
      } else {
        literal += raw[i];
        i++;
      }
    }
    if (literal) parts.push({ literal });
    return { kind: "fstring", parts };
  }
}

function mapEventName(name: string): string {
  const m: Record<string, string> = {
    run: "event_run",
    load: "event_load",
    tick: "event_tick",
    touch: "event_obj_touch",       // FIX: "on touch:" → event_obj_touch (most common alias)
    screen_touch: "event_screen_touch",
    obj_touch: "event_obj_touch",
    // FIX (TOUCH ALIASES): Users may write `on touch_down:`, `on touch_up:`,
    // `on click:`, or `on tap:` instead of `on touch:`. Previously these
    // mapped to `event_touch_down`, `event_click`, etc. — events the runtime
    // NEVER fires. Now they all map to event_obj_touch (and touch_up to
    // event_obj_touch_up which is fired on pointerup).
    touch_down: "event_obj_touch",
    touchdown: "event_obj_touch",
    touch_up: "event_obj_touch_up",
    touchup: "event_obj_touch_up",
    click: "event_obj_touch",
    tap: "event_obj_touch",
    press: "event_obj_touch",
    joystick: "event_joystick",
    key: "event_key",
    keyboard: "event_key",
    collision_enter: "event_collision_enter",
    collision_stay: "event_collision_stay",
    collision_exit: "event_collision_exit",
    animation_finish: "event_animation_finish",
    anim_finish: "event_animation_finish",
    scene_enter: "event_scene_enter",
    scene_exit: "event_scene_exit",
    stop: "event_stop",
    pause: "event_pause",
    resume: "event_resume",
  };
  return m[name] || `event_${name}`;
}

// ====== Evaluator ======
export type Ctx = {
  globals: Record<string, any>;
  locals: Record<string, any>;
  objects: any[];
  /** LocalStorage template trees: searchable, but never dispatched/rendered/ticked. */
  inactiveObjects?: any[];
  velocities: any[];
  objId?: string;
  camera: {
    x: number;
    y: number;
    targetId: string | null;
    smooth: number;
    /** Camera follow offset — camera centers on (target.x + offsetX, target.y + offsetY).
     *  Default (0, 0) = player at screen center. offset_y=200 = player 200px below center. */
    offsetX?: number;
    offsetY?: number;
    /** Deadzone radius — camera won't move if player within this radius from camera target.
     *  Default 0 = always follow. 100 = camera stays until player moves >100px away. */
    deadzone?: number;
    /** Camera bounds — clamp camera position so it can't show outside the level.
     *  Set via camera_follow(..., limit_x_min=0, limit_x_max=2000) or limit_x=[0, 2000]. */
    limitXMin?: number | null;
    limitXMax?: number | null;
    limitYMin?: number | null;
    limitYMax?: number | null;
    /** Camera zoom/scale — 1.0 = normal, 2.0 = zoom 2x in, 0.5 = zoom out 2x. */
    zoom?: number;
    /** Internal: shake offset (set by camera_shake, applied by physics tick) */
    _shakeOffsetX?: number;
    _shakeOffsetY?: number;
    [key: string]: any;
  };
  globalRAM: Record<string, any>;
  /** Per-game persistent storage prefix, supplied by Game Settings/package name. */
  storagePrefix?: string;
  assets: { id: string; name: string; url: string }[];
  animationClips?: { id: string; name: string; frameAssetIds: string[]; fps: number; loop: boolean }[];
  scenes: { id: string; name: string }[];
  loadSceneTarget: string | null;
  /** Game-facing i18n packs configured in Game Settings. */
  localization?: GameLocalizationSettings;
  activeLocale?: string;
  /** Runtime callback validates/changes locale and triggers a render refresh. */
  setLocale?: (locale: string) => string;
  /** Switch the logical game canvas mode for the active Run session. */
  setResolutionMode?: (mode: "landscape" | "portrait") => boolean | void;
  /** Optional runtime translator; allows the host to preserve a single locale state. */
  translate?: (key: string, fallback?: string, variables?: Record<string, unknown>) => string;
  /** Scene streaming queue — list of scene names yang sedang/pre-pending untuk stream-load.
   *  Mirip Godot SceneStreaming: load scene lain serentak tanpa unload scene semasa.
   *  Berguna untuk map besar (open world) — preload chunk sebelum player sampai. */
  streamSceneQueue?: { name: string; signal: string }[];
  /** Loading progress — di-update oleh stream_scene, dibaca oleh get_loading_progress().
   *  Key = scene name, value = 0..1 (0=baru mula, 1=siap). */
  loadingProgress?: Record<string, number>;
  /** Completed stream loads — scenes yang dah siap stream, menunggu untuk di-merge.
   * Signal callback di-fire bila progress capai 1.0. Parent/offset describe
   * the additive merge target and are consumed by the runtime scene loader. */
  streamCompleted?: {
    name: string;
    signal: string;
    parent?: string;
    offset?: { x: number; y: number; rot: number; sX: number; sY: number } | null;
  }[];
  waitUntil: number;
  functions: Record<string, { params: string[]; defaults?: Array<Expr | null>; body: Stmt[] }>;
  /** True while executing inside a user def/function. Auto assignments become local. */
  inFunction?: boolean;
  /** All object locals, keyed by object id. Needed when scripts create nested clones. */
  allLocals?: Record<string, Record<string, any>>;
  /** Active typewriter animations — keyed by object ID. Updated by physics tick. */
  typewriters?: Record<string, {
    fullText: string;
    type?: string;
    durationMs?: number;
    cps?: number;
    targetOpacity?: number;
    sound?: string;
    soundEvery?: number;
    _soundCounter?: number;
    charIndex: number;
    nextRevealAt: number;
    interval: number;
    done: boolean;
    cursor: string;
    blink: number;
    onComplete: string;
    pausePunct?: boolean;
    loop?: boolean;
    loopDelayMs?: number;
    loopResetAt?: number;
    startedAt: number;
    startDelay: number;
    cursorVisible: boolean;
    nextBlinkToggle: number;
    completeSignaled: boolean;
    _parsed?: any;
    _stepEnds?: number[];
    _units?: string[];
    _paused?: boolean;
    _pauseStart?: number;
  }>;
  /** Camera shake state — bila until > now, apply random offset ke camera. */
  cameraShake?: { intensity: number; until: number };
  /** Callback untuk set camera shake — ensures state written to runStateRef, bukan ctx temp. */
  setCameraShake?: (intensity: number, durationMs: number) => void;
  /** Debug variables — di-update oleh print_debug(), di-render di TOP console. */
  debugVars?: Record<string, { value: string; type: string }>;
  log: (msg: string, type?: "log" | "error") => void;
  /** IDs created during this script execution, processed by runtime after event. */
  createdIds?: string[];
  /**
   * Runtime errors/warnings — collected here for display in the debug run panel.
   * Wired from runStateRef.runtimeErrors (persistent across script executions).
   * See src/lib/errorReporter.ts.
   */
  runtimeErrors?: import("./errorReporter").RuntimeErrorEntry[];
  /** All known object names — populated at Run start, used for "did you mean" suggestions. */
  _allObjectNames?: string[];
  /** All known sound asset names — populated at Run start, used for suggestions. */
  _allSoundNames?: string[];
  playSound: (id: string, vol: number) => void;
  /** Stop and rewind all instances of `id` (asset id or name). */
  stopSound?: (id: string) => void;
  /** Pause all instances of `id`. */
  pauseSound?: (id: string) => void;
  /** Resume paused instances of `id`. */
  resumeSound?: (id: string) => void;
  /** Set volume (0..1) on all instances of `id`. */
  setVolume?: (id: string, vol: number) => void;
  /** Toggle loop flag on all instances of `id`. */
  loopSound?: (id: string, loop: boolean) => void;
};


export function parseScript(code: string): Program {
  const tokens = tokenize(code);
  const parser = new Parser(tokens);
  const program = parser.parseProgram();
  // FIX (PYTHON SYNTAX SILENT CORRUPTION): jika fallback terkena token tak
  // sah, throw ParseError pertama. parseScriptWithDiagnostics (editor) dan
  // imbasan boot export runtime akan memaparkannya — dahulu 0 ralat
  // walaupun AST penuh nilai lapuk num(0).
  if (parser.parseErrors.length > 0) {
    const first = parser.parseErrors[0];
    throw new ParseError(first.message, first.line, first.column, first.tokenValue);
  }
  return program;
}

/**
 * FIX (PYTHON ERRORS): Parse dengan proper error collection.
 * Bila parser hits syntax error, ia throw ParseError yang include line+column.
 * Caller boleh catch dan tunjuk Python-style error ke user.
 */
export class ParseError extends Error {
  line: number;
  column: number;
  tokenValue: string;
  constructor(message: string, line: number, column: number, tokenValue: string = "") {
    super(message);
    this.name = "ParseError";
    this.line = line;
    this.column = column;
    this.tokenValue = tokenValue;
  }
}

/** Result type untuk parseScriptWithDiagnostics. */
export interface ParseResult {
  /** Parsed program (mungkin kosong / partial kalau ada error). */
  program: Program;
  /** Errors dijumpai semasa parse. Kosong jika semua OK. */
  errors: Array<{ message: string; line: number; column: number; tokenValue: string }>;
}

/**
 * Parse script + kumpulkan semua syntax errors (bukan stop di error pertama).
 * Untok editor: tunjuk semua errors sekali gus supaya user boleh fix semua
 * sekaligus, bukan satu-satu.
 */
export function parseScriptWithDiagnostics(code: string): ParseResult {
  const errors: ParseResult["errors"] = [];
  let program: Program = [];
  try {
    program = parseScript(code);
  } catch (e) {
    if (e instanceof ParseError) {
      errors.push({
        message: e.message,
        line: e.line,
        column: e.column,
        tokenValue: e.tokenValue,
      });
    } else if (e instanceof Error) {
      // Unknown error — letak di line 1.
      errors.push({
        message: e.message,
        line: 1,
        column: 0,
        tokenValue: "",
      });
    }
  }
  return { program, errors };
}

/**
 * Execute a built-in function call by name with pre-evaluated args.
 * Exported supaya bytecode VM boleh delegate ke execCall tanpa duplicate logic.
 */
export function execBuiltinCall(
  name: string,
  args: any[],
  kwargs: Record<string, any>,
  ctx: Ctx,
): any {
  // Construct a minimal fake call AST node — args are pre-evaluated, passed via preEvalArgs
  const fakeCall = {
    kind: "call" as const,
    name,
    args: [],
    kwargs: {},
  };
  return execCall(fakeCall as any, ctx, args, kwargs);
}

/** Pre-extract user-defined functions from program so runtime can register them. */
export function extractFunctions(program: Program): Record<string, { params: string[]; defaults?: Array<Expr | null>; body: Stmt[] }> {
  const fns: Record<string, { params: string[]; defaults?: Array<Expr | null>; body: Stmt[] }> = {};
  for (const ev of program) {
    if (ev.event === "__func__") {
      for (const stmt of ev.body) {
        if (stmt.kind === "funcdef") {
          fns[stmt.name] = { params: stmt.params, defaults: stmt.defaults, body: stmt.body };
        }
      }
    }
  }
  return fns;
}

function matchEventArg(filter: string, actual: string | undefined, ctx: Ctx): boolean {
  if (!filter || filter === "*") return true;
  // MULTI-KEY support: "W|V|B" means match ANY of W, V, or B.
  // Used by `on key("W", "V", "B"):` parsed as targetName = "W|V|B".
  if (filter.includes("|")) {
    const parts = filter.split("|");
    for (const p of parts) {
      if (matchEventArg(p, actual, ctx)) return true;
    }
    return false;
  }
  const actualName = actual || "";
  // Case-insensitive match (key "W" matches "w" — common for keyboard events)
  if (filter.toLowerCase() === actualName.toLowerCase()) return true;
  if (filter === actualName) return true;
  const filterLast = filter.split(".").pop() || filter;
  const actualLast = actualName.split(".").pop() || actualName;
  if (filterLast === actualLast) return true;
  if (filter.startsWith("#")) {
    const tag = filter.slice(1);
    const tags = ctx.globals._collisionTags || ctx.globals._eventTargetTags || [];
    return Array.isArray(tags) && tags.includes(tag);
  }
  if (filter.startsWith(".")) {
    const layer = filter.slice(1);
    const targetLayer = ctx.globals._collisionLayer || ctx.globals._eventTargetLayer || "";
    const groups = ctx.globals._collisionGroups || ctx.globals._eventTargetGroups || [];
    return targetLayer === layer || (Array.isArray(groups) && groups.includes(layer));
  }
  return false;
}

/**
 * Build the dotted path of an object (e.g. "Node 1.lantai") by walking up
 * its parentId chain. Returns just the name if there's no parent.
 *
 * Used by `matchCollisionFilter` to also check whether a collision_enter
 * filter matches the SCRIPT OWNER'S own name or path — so that
 * `on collision_enter("Node 1.lantai"):` on a child object named "lantai"
 * fires when something collides with that lantai itself, not only when
 * lantai gets touched by an object named "Node 1.lantai".
 */
function buildObjectPath(obj: any, ctx: Ctx): string {
  if (!obj) return "";
  const parts: string[] = [obj.name || ""];
  let current = obj;
  let depth = 0;
  while (current.parentId && depth < 50) {
    const parent = findObjectByIdInTree(ctx.objects || [], current.parentId);
    if (!parent) break;
    parts.unshift(parent.name || "");
    current = parent;
    depth++;
  }
  return parts.filter((p) => p !== "").join(".");
}

/**
 * Match a collision filter against EITHER side of the collision:
 *   1. The OTHER object's name (standard semantics — `touchType` / `targetName`)
 *   2. The SCRIPT OWNER's own name (so `on collision_enter("lantai"):`
 *      on lantai fires when something bumps lantai itself)
 *   3. The SCRIPT OWNER's dotted path (so `on collision_enter("Node 1.lantai"):`
 *      on a child lantai whose parent is "Node 1" fires too)
 *
 * This makes the filter symmetric — it matches EITHER the other object's
 * name OR the script owner's name/path. Users naturally expect "this is
 * the object I care about" not "this is the OTHER object I care about".
 */
export function matchCollisionFilter(
  filter: string,
  otherName: string | undefined,
  ctx: Ctx
): boolean {
  // 1. Standard semantics — match against the OTHER object.
  if (matchEventArg(filter, otherName, ctx)) return true;
  // 2. Self-name fallback — match against the SCRIPT OWNER's name + path.
  //    Only applies when a script owner is set (collision events always
  //    have a script owner since they fire on the selfId object).
  if (ctx.objId) {
    const selfObj = findObjectByIdInTree(ctx.objects || [], ctx.objId);
    if (selfObj) {
      const selfName = selfObj.name || "";
      if (matchEventArg(filter, selfName, ctx)) return true;
      const selfPath = buildObjectPath(selfObj, ctx);
      if (selfPath && selfPath !== selfName && matchEventArg(filter, selfPath, ctx)) return true;
    }
  }
  return false;
}

export function runEvent(
  program: Program,
  eventName: string,
  ctx: Ctx,
  touchType?: string,
  targetName?: string,
) {
  // ENGINE DIAGNOSTICS: fizik layer (physicsWorld) push amaran (wheel joint
  // tak terbina, chassis tanpa badan) ke queue bersama — longgarkan ke
  // runtimeErrors supaya keluar dalam Debug Run console sama seperti error
  // skrip. reportWarning dedup ikut mesej, jadi spam frame diserap.
  for (const diag of drainEngineDiagnostics()) reportWarning(ctx, diag.msg);

  // Find matching events
  const isBroadcastEventWithTouchTypeFilter =
    eventName === "event_collision_enter" ||
    eventName === "event_collision_stay" ||
    eventName === "event_collision_exit" ||
    eventName === "event_animation_finish";
  const matches = program.filter(ev => {
    if (ev.event !== eventName) return false;
    // For collision + animation_finish events, the filter lives in
    // `ev.touchType` and matches EITHER the OTHER object's name OR the
    // SCRIPT OWNER's name/path (symmetric — users naturally expect
    // "this is the object I care about", not "this is the OTHER object").
    if (isBroadcastEventWithTouchTypeFilter) {
      if (ev.touchType && !matchCollisionFilter(ev.touchType, touchType, ctx)) return false;
    } else {
      if (ev.touchType && !matchEventArg(ev.touchType, touchType, ctx)) return false;
    }
    // For obj_touch: if event has targetName, only fire if touched obj matches.
    // Support DOT NOTATION: "Node.button" means button child of Node.
    // Match if: targetName === ev.targetName (exact)
    //        OR last part of ev.targetName === targetName (e.g. "Node.button" matches touched "button")
    //        OR ev.targetName is "*"
    if (ev.targetName && !matchEventArg(ev.targetName, targetName, ctx)) return false;
    // FIX (TARGETNAME MATCHING): When caller passes targetName (event fired
    // on an object OTHER than the touched one for targetName matching),
    // ONLY fire scripts that HAVE a targetName. Scripts WITHOUT targetName
    // should only fire on the directly-touched object (where targetName is
    // undefined/empty). Prevents: clicking button A fires button B's
    // `on touch:` script (without targetName).
    //
    // FIX (COLLISION/EVENT BROADCAST REGRESSION): Same rule was wrongly
    // applied to collision + animation_finish events. For those, the filter
    // lives in `ev.touchType` (the OTHER object's name), NOT in
    // `ev.targetName`. The dispatcher always passes a non-empty targetName
    // (the other object's name) for these events, so the rule rejected every
    // collision handler. Skip the rule for broadcast events whose filter
    // lives in touchType.
    if (targetName && !ev.targetName && !isBroadcastEventWithTouchTypeFilter) return false;
    return true;
  });
  for (const ev of matches) {
    try {
      execStmts(ev.body, ctx);
    } catch (e) {
      if (e instanceof Error) {
        // FIX (PYTHON ERRORS): Map JS error ke Python-style message.
        // Tambah tip dinamik (e.g. "Use `=` for assignment, `==` for comparison").
        const rawMsg = e.message || String(e);
        const tip = suggestFixFromError(rawMsg, ev.body);
        const fullMsg = tip ? `${rawMsg}\n  Tip: ${tip}` : rawMsg;
        ctx.log(`Script error: ${fullMsg}`, "error");
      }
    }
  }
}

/**
 * FIX (PYTHON ERRORS): Wrapper untuk suggestFix yang boleh access AST.
 * Extract line text dari ev body untuk suggest context-aware fixes.
 */
function suggestFixFromError(rawMsg: string, body: Stmt[]): string | undefined {
  // Try import lazily — kalau scriptDiagnostics available, guna dia.
  // Lazy require supaya tak create circular dep.
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires, @typescript-eslint/no-require-imports
    const diag = require("./scriptDiagnostics");
    return diag.suggestFix(rawMsg);
  } catch {
    return undefined;
  }
}

export function hasEvent(program: Program, eventName: string): boolean {
  return program.some(ev => ev.event === eventName);
}

// Helper for migrating existing visual-script nodes to code
export function migrateNodesToCode(
  nodes: any[],
  wires: any[],
  localVars: any[],
): string {
  if (!nodes || nodes.length === 0) {
    return `# Auto-generated empty script
# Tambah event handlers di sini:
#   on run:
#       g.started = true
#   on tick:
#       transform(x=g.player_x)
`;
  }

  const wireMap: Record<string, string> = {};
  for (const w of wires || []) {
    wireMap[`${w.fromNode}:${w.fromPin}`] = w.toNode;
  }

  const visited = new Set<string>();
  const lines: string[] = [];
  const indent = (n: number) => "    ".repeat(n);

  function emitNode(nodeId: string, depth: number): boolean {
    if (visited.has(nodeId)) return false;
    visited.add(nodeId);
    const node = nodes.find(n => n.id === nodeId);
    if (!node) return false;
    const def = NODE_TO_CODE[node.type];
    if (!def) return false;

    const codeLine = def.emit(node.params, localVars, depth);
    if (codeLine) lines.push(codeLine);

    const nextId = wireMap[`${nodeId}:out`];
    if (nextId) emitNode(nextId, depth);
    const trueNext = wireMap[`${nodeId}:true`];
    const falseNext = wireMap[`${nodeId}:false`];
    if (trueNext || falseNext) {
      if (trueNext) emitNode(trueNext, depth + 1);
      if (falseNext) emitNode(falseNext, depth + 1);
    }
    const loopNext = wireMap[`${nodeId}:loop`];
    if (loopNext) emitNode(loopNext, depth + 1);
    return true;
  }

  const roots = nodes.filter(n => n.type.startsWith("event_"));
  for (const r of roots) {
    const evName = r.type.replace("event_", "");
    const handlerName = evName === "screen_touch" || evName === "obj_touch"
      ? `${evName}("${r.params.touchType || "down"}")`
      : evName;
    lines.push(`on ${handlerName}:`);
    const nextId = wireMap[`${r.id}:out`];
    if (nextId) emitNode(nextId, 1);
    lines.push("");
  }

  return lines.join("\n");
}

const NODE_TO_CODE: Record<string, {
  emit: (params: Record<string, string>, localVars: any[], depth: number) => string;
}> = {
  event_run: { emit: () => "" },
  event_tick: { emit: () => "" },
  event_load: { emit: () => "" },
  event_screen_touch: { emit: () => "" },
  event_obj_touch: { emit: () => "" },
  event_joystick: { emit: () => "" },
  action_set_var: {
    emit: (p) => `    g.${p.varName?.replace(/^g\./, "") || "x"} = ${exprToCode(p.value)}`,
  },
  action_set_text: {
    emit: (p) => `    set_text(${exprToCode(p.text)})`,
  },
  action_set_opacity: {
    emit: (p) => `    set_opacity(${exprToCode(p.opacity)})`,
  },
  action_transform: {
    emit: (p) => {
      const parts: string[] = [];
      if (p.x && p.x !== "none") parts.push(`x=${exprToCode(p.x)}`);
      if (p.y && p.y !== "none") parts.push(`y=${exprToCode(p.y)}`);
      if (p.sX && p.sX !== "none") parts.push(`sX=${exprToCode(p.sX)}`);
      if (p.sY && p.sY !== "none") parts.push(`sY=${exprToCode(p.sY)}`);
      if (p.rot && p.rot !== "none") parts.push(`rot=${exprToCode(p.rot)}`);
      return `    transform(${parts.join(", ")})`;
    },
  },
  action_velocity: {
    emit: (p) => {
      const parts: string[] = [];
      if (p.vx && p.vx !== "none") parts.push(`vx=${exprToCode(p.vx)}`);
      if (p.vy && p.vy !== "none") parts.push(`vy=${exprToCode(p.vy)}`);
      if (p.vrot && p.vrot !== "none") parts.push(`vrot=${exprToCode(p.vrot)}`);
      return `    velocity(${parts.join(", ")})`;
    },
  },
  action_destroy: { emit: () => "    destroy()" },
  action_camera_follow: {
    emit: (p) => `    camera_follow("${p.targetObj || ""}", smooth=${exprToCode(p.smooth || "0")})`,
  },
  action_play_sound: {
    emit: (p) => `    play_sound("${p.soundAssetId || ""}", ${exprToCode(p.volume || "1")})`,
  },
  action_save_ram: {
    emit: (p) => `    save_ram("${p.key || ""}", ${exprToCode(p.value)})`,
  },
  action_load_ram: {
    emit: (p) => `    load_ram("${p.key || ""}", "g.${(p.targetVar || "").replace(/^g\./, "")}")`,
  },
  action_save_storage: {
    emit: (p) => `    save_storage("${p.key || ""}", ${exprToCode(p.value)})`,
  },
  action_load_storage: {
    emit: (p) => `    load_storage("${p.key || ""}", "g.${(p.targetVar || "").replace(/^g\./, "")}")`,
  },
  action_create: {
    emit: (p) => {
      const parts: string[] = [];
      if (p.x && p.x !== "none") parts.push(`x=${exprToCode(p.x)}`);
      if (p.y && p.y !== "none") parts.push(`y=${exprToCode(p.y)}`);
      if (p.vx && p.vx !== "none") parts.push(`vx=${exprToCode(p.vx)}`);
      if (p.vy && p.vy !== "none") parts.push(`vy=${exprToCode(p.vy)}`);
      return `    create("${p.objName || ""}"${parts.length ? ", " + parts.join(", ") : ""})`;
    },
  },
  control_if_var: {
    emit: (p) => `    if ${exprToCode(p.condition)}:`,
  },
  control_if_col: {
    emit: (p) => `    if collide_with("${p.targetName || ""}"):`,
  },
  control_wait: {
    emit: (p) => `    wait(${exprToCode(p.time || "0")})`,
  },
  control_repeat: {
    emit: (p) => `    for _i in range(${exprToCode(p.times || "0")}):`,
  },
  control_load_scene: {
    emit: (p) => `    load_scene("${p.sceneName || ""}")`,
  },
};

function exprToCode(expr: string | undefined): string {
  if (!expr || expr === "none") return "0";
  return expr;
}
