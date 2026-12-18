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
import { isScriptOnlyObject } from "./objectFactories";
import { composeChildWorld, childLocalFromWorld } from "./childUtils";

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

type EventDef = {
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
          expr = {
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
        }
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

class BreakSignal {}
class ContinueSignal {}
class ReturnSignal { value: any; constructor(v: any) { this.value = v; } }

const COMPONENT_TYPES = new Set(["sprite", "rigidbody", "collision", "text", "animation", "script"]);

type EngineProxy = { __engineProxy: "position" | "scale" | "size"; __target: any };

function isEngineProxy(v: any): v is EngineProxy {
  return !!v && typeof v === "object" && typeof v.__engineProxy === "string" && !!v.__target;
}

function isRenderObjectLike(v: any): boolean {
  return !!v && typeof v === "object" && !!v.transform && Array.isArray(v.components);
}

/** Helper used by list/dict comprehension to bind the loop variable(s).
 *  If secondaryVar is set, `value` is treated as a tuple/array of [k, v].
 *  Otherwise, `value` is assigned directly to varName. */
function assignCompVar(ctx: Ctx, varName: string, secondaryVar: string | null, value: any, secondaryValue?: any): void {
  if (secondaryVar) {
    ctx.locals[varName] = value;
    ctx.locals[secondaryVar] = secondaryValue;
  } else {
    ctx.locals[varName] = value;
  }
}

function isTransformLike(v: any): boolean {
  return !!v && typeof v === "object" && "x" in v && "y" in v && ("sX" in v || "sY" in v || "rot" in v);
}

/**
 * Apply a Python-style format spec to a value.
 * Supported specs:
 *   - .Nf    → fixed-point with N decimals (e.g. ".2f" → 3.14)
 *   - .Ne    → scientific notation
 *   - 0Nd    → zero-padded integer with N digits (e.g. "03d" → "042")
 *   - Nd     → space-padded integer with N digits
 *   - >N     → right-align in N chars
 *   - <N     → left-align in N chars
 *   - ^N     → center in N chars
 */
function applyFormatSpec(value: any, spec: string): string {
  if (value == null) return "";
  // float spec: .Nf
  let m = /^\.(\d+)f$/.exec(spec);
  if (m) {
    const decimals = parseInt(m[1], 10);
    return Number(value).toFixed(decimals);
  }
  // scientific: .Ne
  m = /^\.(\d+)e$/.exec(spec);
  if (m) {
    const decimals = parseInt(m[1], 10);
    return Number(value).toExponential(decimals);
  }
  // zero-padded int: 0Nd
  m = /^0(\d+)d$/.exec(spec);
  if (m) {
    const width = parseInt(m[1], 10);
    const num = Math.trunc(Number(value));
    return String(num).padStart(width, "0");
  }
  // space-padded int: Nd
  m = /^(\d+)d$/.exec(spec);
  if (m) {
    const width = parseInt(m[1], 10);
    const num = Math.trunc(Number(value));
    return String(num).padStart(width, " ");
  }
  // right-align: >N
  m = /^>(\d+)$/.exec(spec);
  if (m) {
    const width = parseInt(m[1], 10);
    return String(value).padStart(width, " ");
  }
  // left-align: <N
  m = /^<(\d+)$/.exec(spec);
  if (m) {
    const width = parseInt(m[1], 10);
    return String(value).padEnd(width, " ");
  }
  // center-align: ^N
  m = /^\^(\d+)$/.exec(spec);
  if (m) {
    const width = parseInt(m[1], 10);
    const s = String(value);
    const total = width - s.length;
    if (total <= 0) return s;
    const left = Math.floor(total / 2);
    const right = total - left;
    return " ".repeat(left) + s + " ".repeat(right);
  }
  // Percentage: .N%
  m = /^\.(\d+)%$/.exec(spec);
  if (m) {
    const decimals = parseInt(m[1], 10);
    return (Number(value) * 100).toFixed(decimals) + "%";
  }
  // Fallback: just stringify
  return String(value);
}

/* ------------------------------------------------------------------
 * POSTFIX PSEUDO-CALLS — shared handler (tree-walker + bytecode VM).
 *
 * parsePostfix wraps slices and method calls as pseudo-calls:
 *   arr[0:3]        → __slice__(arr, start, stop, step)
 *   dict.get(k, d)  → __method__(dict, "get", k, d)
 *   (expr)(args)    → __call__(expr, ...args)
 *
 * FIX (BYTECODE PARITY BUG — critical): sebelum ni pseudo-calls ini HANYA
 * di-handle dalam evalAst (tree-walker). Tapi BYTECODE VM delegate SEMUA
 * CALL_BUILTIN ke execBuiltinCall → execCall — yang TAK tahu pun pasal
 * pseudo-calls ni. Akibatnya `arr.append(x)`, `dict.get(k)`, `s.upper()`,
 * dan slice `arr[0:2]` semua senyap return undefined bila game berjalan
 * through bytecode (editor preview + exported game!). Handler ini kongsi
 * oleh kedua-dua path supaya parity kekal.
 * ------------------------------------------------------------------ */
function execPostfixPseudoCall(
  name: string,
  args: any[],
  kwargs: Record<string, any>,
  ctx: Ctx,
): { handled: boolean; value?: any } {
  // __slice__(target, start, stop, step) — Python slice syntax arr[0:3]
  if (name === "__slice__") {
    const target = args[0];
    const start = args[1] === null ? undefined : args[1];
    const stop = args[2] === null ? undefined : args[2];
    const step = args[3] === null ? undefined : args[3];
    if (typeof target === "string") {
      // String slice — Python semantics with negative indices.
      const len = target.length;
      const s = typeof start === "number" ? (start < 0 ? Math.max(0, len + start) : start) : 0;
      const e = typeof stop === "number" ? (stop < 0 ? Math.max(0, len + stop) : stop) : len;
      if (step !== undefined && step !== 1) {
        const out: string[] = [];
        const st = step > 0 ? 1 : -1;
        for (let i = s; st > 0 ? i < e : i > e; i += step) {
          if (i >= 0 && i < len) out.push(target[i]);
        }
        return { handled: true, value: out.join("") };
      }
      return { handled: true, value: target.slice(s, e) };
    }
    if (Array.isArray(target)) {
      const len = target.length;
      const s = typeof start === "number" ? (start < 0 ? Math.max(0, len + start) : start) : 0;
      const e = typeof stop === "number" ? (stop < 0 ? Math.max(0, len + stop) : stop) : len;
      if (step !== undefined && step !== 1) {
        const out: any[] = [];
        const st = step > 0 ? 1 : -1;
        for (let i = s; st > 0 ? i < e : i > e; i += step) {
          if (i >= 0 && i < len) out.push(target[i]);
        }
        return { handled: true, value: out };
      }
      return { handled: true, value: target.slice(s, e) };
    }
    return { handled: true, value: target };
  }

  // __method__(target, methodName, ...args) — Python-style method call.
  if (name === "__method__") {
    const target = args[0];
    const methodName = String(args[1]);
    const methodArgs = args.slice(2);
    return { handled: true, value: callBuiltinMethod(target, methodName, methodArgs, kwargs, ctx) };
  }

  // __call__(target, ...args) — call a function-typed value directly.
  if (name === "__call__") {
    const target = args[0];
    const callArgs = args.slice(1);
    if (typeof target === "function") {
      return { handled: true, value: target(...callArgs) };
    }
    return { handled: true, value: null };
  }

  return { handled: false };
}

/* ------------------------------------------------------------------ */

/**
 * Dispatch a Python-style method call on a built-in type.
 * Called via `__method__` pseudo-call from parsePostfix.
 *
 * Supported targets:
 *   - Array: append, pop, len, count, index, insert, remove, reverse, sort, copy, extend, clear
 *   - String: upper, lower, strip, lstrip, rstrip, split, replace, find, startswith, endswith,
 *             contains, format, count, index, join
 *   - Dict: get, keys, values, items, pop, has, update, clear, copy
 */
function callBuiltinMethod(target: any, methodName: string, args: any[], kwargs: Record<string, any>, ctx?: Ctx): any {
  // === ARRAY methods ===
  if (Array.isArray(target)) {
    switch (methodName) {
      case "append":
        target.push(args[0]);
        return null;
      case "pop": {
        const idx = typeof args[0] === "number" ? args[0] : target.length - 1;
        if (idx < 0 || idx >= target.length) return null;
        return target.splice(idx, 1)[0];
      }
      case "len":
      case "length":
      case "count": {
        // count() with arg = count occurrences; without arg = length
        if (methodName === "count" && args.length > 0) {
          return target.filter((x: any) => x === args[0]).length;
        }
        return target.length;
      }
      case "insert":
        if (typeof args[0] === "number" && args[0] >= 0 && args[0] <= target.length) {
          target.splice(args[0], 0, args[1]);
        }
        return null;
      case "remove": {
        const i = target.indexOf(args[0]);
        if (i >= 0) target.splice(i, 1);
        return null;
      }
      case "reverse":
        target.reverse();
        return null;
      case "sort":
        target.sort((a: any, b: any) => (a > b ? 1 : a < b ? -1 : 0));
        return null;
      case "copy":
        return [...target];
      case "extend":
        if (Array.isArray(args[0])) target.push(...args[0]);
        return null;
      case "clear":
        target.length = 0;
        return null;
      case "index":
        return target.indexOf(args[0]);
      case "first":
        return target[0];
      case "last":
        return target[target.length - 1];
      case "join":
        return target.join(typeof args[0] === "string" ? args[0] : "");
      default:
        return undefined;
    }
  }

  // === STRING methods ===
  if (typeof target === "string") {
    switch (methodName) {
      case "upper":
        return target.toUpperCase();
      case "lower":
        return target.toLowerCase();
      case "strip":
      case "trim":
        return target.trim();
      case "lstrip":
        return target.replace(/^\s+/, "");
      case "rstrip":
        return target.replace(/\s+$/, "");
      case "split": {
        const sep = typeof args[0] === "string" ? args[0] : undefined;
        return sep !== undefined ? target.split(sep) : target.split(/\s+/).filter((s: string) => s.length > 0);
      }
      case "replace":
        return target.split(String(args[0])).join(String(args[1] ?? ""));
      case "find":
        return target.indexOf(String(args[0]));
      case "startswith":
        return target.startsWith(String(args[0]));
      case "endswith":
        return target.endsWith(String(args[0]));
      case "contains":
        return target.includes(String(args[0]));
      case "count": {
        if (!args[0]) return 0;
        const sub = String(args[0]);
        if (sub === "") return 0;
        let count = 0, pos = 0;
        while ((pos = target.indexOf(sub, pos)) !== -1) { count++; pos += sub.length; }
        return count;
      }
      case "index":
        return target.indexOf(String(args[0]));
      case "format":
        // Simple {} substitution: "Hello {}".format("World")
        return target.replace(/\{\}/g, () => String(args.shift() ?? ""));
      case "len":
      case "length":
        return target.length;
      case "char":
      case "char_at":
        return target[args[0]] || "";
      default:
        return undefined;
    }
  }

  // === RENDER-OBJECT methods (must come BEFORE generic dict block) ===
  // Special method calls on render objects (parsed as `__method__(target, name, ...args)`).
  // Render objects have their own attribute access (runtimeGetAttr/runtimeSetAttr),
  // so dict methods like .get/.has/.keys don't apply to them — only to plain dicts.
  // We intercept here to handle `self.parent(n)` and `self.child(n)` for
  // multi-level hierarchy traversal.
  if (isRenderObjectLike(target)) {
    switch (methodName) {
      case "parent": {
        // self.parent(n) — multi-level parent traversal shorthand.
        //   self.parent     → returns immediate parent (handled by runtimeGetAttr)
        //   self.parent()   → returns immediate parent (depth=1, same as no arg)
        //   self.parent(1) → returns immediate parent
        //   self.parent(2) → grandparent (parent of parent)
        //   self.parent(5) → 5 levels up
        //
        // This is the OFFICIAL shorthand for multi-level traversal.
        // Legacy `self.parent.parent.parent...` chains still work via
        // runtimeGetAttr, but `self.parent(n)` is preferred for deep hierarchies.
        if (!ctx) return null;
        let depth = 1;
        if (args.length > 0 && typeof args[0] === "number") {
          depth = Math.max(1, Math.floor(args[0]));
        }
        let current: any = target;
        for (let i = 0; i < depth; i++) {
          if (!current || !current.parentId) return null;
          current = findObjectById(ctx, current.parentId);
          if (!current) return null;
        }
        return current;
      }
      case "child": {
        // self.child(n) — multi-level child traversal shorthand.
        //   self.child       → returns first child (handled by runtimeGetAttr)
        //   self.child()     → returns first child (depth=1)
        //   self.child(1)    → returns first child
        //   self.child(2)    → returns first child's first child (grandchild)
        //   self.child(5)    → 5 levels down (following first child each time)
        //
        // For accessing a SPECIFIC child by name, use attribute access:
        //   self.Knob        → child named "Knob"
        //   self.Clip.Fill   → dot-path traversal
        //
        // self.child(n) follows the FIRST child at each level — useful for
        // deep widget hierarchies where you know the structure but not the
        // names. For named access, use self.child_name instead.
        //
        // self.child.props.variable → access props on the first child
        // (self.child returns the child object, then .props accesses its props)
        if (!ctx) return null;
        let depth = 1;
        if (args.length > 0 && typeof args[0] === "number") {
          depth = Math.max(1, Math.floor(args[0]));
        }
        let current: any = target;
        for (let i = 0; i < depth; i++) {
          if (!current || !current.children || current.children.length === 0) return null;
          current = current.children[0];  // follow first child
        }
        return current;
      }
      case "play_anim": {
        // self.play_anim("walk") / self.parent.play_anim("walk") — main
        // animasi pada object handle ini. kwargs: loop, restart, speed.
        // Script-only child → redirect ke parent (sama macam command
        // play_anim — script node takde sprite, animasi tak nampak).
        if (!ctx) return null;
        const animTarget = isScriptOnlyObject(target) && target.parentId
          ? (findObjectById(ctx, target.parentId) || target)
          : target;
        return playAnimationOn(ctx, animTarget, String(args[0] || ""), kwargs);
      }
      case "stop_anim": {
        // self.parent.stop_anim() — henti animasi pada object ini.
        // Script-only child → redirect ke parent (sama macam play_anim).
        if (!ctx) return null;
        const stopTarget = isScriptOnlyObject(target) && target.parentId
          ? (findObjectById(ctx, target.parentId) || target)
          : target;
        stopAnimationOn(stopTarget);
        return null;
      }
      case "is_anim_playing": {
        // self.parent.is_anim_playing("walk") → True/False.
        if (!ctx) return false;
        return isAnimationPlayingOn(target, args[0] !== undefined ? String(args[0]) : undefined, ctx);
      }
      // Render objects don't have other "method calls" — everything else
      // falls through to undefined (they use attribute access, not methods).
      default:
        return undefined;
    }
  }

  // === DICT methods ===
  if (target && typeof target === "object" && !Array.isArray(target)) {
    switch (methodName) {
      case "get": {
        const key = String(args[0]);
        if (key in target) return target[key];
        return args.length > 1 ? args[1] : null;
      }
      case "keys":
        return Object.keys(target);
      case "values":
        return Object.values(target);
      case "items": {
        // Return list of [key, value] tuples (as lists).
        return Object.entries(target).map(([k, v]) => [k, v]);
      }
      case "pop": {
        const key = String(args[0]);
        if (key in target) {
          const v = target[key];
          delete target[key];
          return v;
        }
        return args.length > 1 ? args[1] : null;
      }
      case "has":
      case "contains":
        return String(args[0]) in target;
      case "update":
        if (args[0] && typeof args[0] === "object") Object.assign(target, args[0]);
        return null;
      case "clear":
        for (const k of Object.keys(target)) delete target[k];
        return null;
      case "copy":
        return { ...target };
      case "len":
      case "length":
      case "count":
        return Object.keys(target).length;
      default:
        return undefined;
    }
  }

  // === Number methods (rare) ===
  if (typeof target === "number") {
    switch (methodName) {
      case "abs": return Math.abs(target);
      case "int": return Math.floor(target);
      case "float": return parseFloat(String(target));
      case "str": return String(target);
      default: return undefined;
    }
  }

  return undefined;
}

function getTransformAlias(t: any, name: string): any {
  switch (name) {
    case "x": case "position_x": case "local_x": return t.x;
    case "y": case "position_y": case "local_y": return t.y;
    case "sX": case "sx": case "scale_x": case "width": case "w": return t.sX;
    case "sY": case "sy": case "scale_y": case "height": case "h": return t.sY;
    case "rot": case "rotation": case "angle": return t.rot;
    case "opacity": case "alpha": return t.opacity ?? 1;
    case "z": case "zIndex": case "z_index": return t.z ?? 0;
    case "ui": case "screen_space": return !!t.ui;
    case "anchor": return t.anchor ?? "free";
    case "visible": case "visibility": return t.visible !== false;
    default: return t[name];
  }
}

function setTransformAlias(t: any, name: string, value: any): boolean {
  switch (name) {
    case "x": case "position_x": case "local_x": t.x = Number(value); return true;
    case "y": case "position_y": case "local_y": t.y = Number(value); return true;
    case "sX": case "sx": case "scale_x": case "width": case "w": t.sX = Number(value); return true;
    case "sY": case "sy": case "scale_y": case "height": case "h": t.sY = Number(value); return true;
    case "rot": case "rotation": case "angle": t.rot = Number(value); return true;
    case "opacity": case "alpha": t.opacity = Math.max(0, Math.min(1, Number(value))); return true;
    case "z": case "zIndex": case "z_index": t.z = Number(value); return true;
    case "ui": case "screen_space": t.ui = Boolean(value); return true;
    case "anchor": t.anchor = String(value || "free"); return true;
    case "visible": case "visibility": t.visible = Boolean(value); return true;
    default: return false;
  }
}

/**
 * Shared kwargs applier for the transform() family of Python builtins.
 * Keeps transform() / transform_obj() / transform_obj_by_id() consistent —
 * they all accept the SAME keywords: x, y, sX, sY, rot, z, opacity, ui, anchor
 * (plus the lowercase snake_case aliases handled by setTransformAlias).
 */
function applyTransformKwargs(target: any, kwargs: Record<string, any>): void {
  if (!target || !target.transform) return;
  const t = target.transform;
  for (const key of Object.keys(kwargs)) {
    if (key === "scale") {
      // scale(x) or scale(x, y) — uniform or per-axis, common shorthand.
      const v = kwargs.scale;
      if (typeof v === "number") {
        t.sX = v;
        t.sY = v;
      } else if (Array.isArray(v) && v.length >= 2) {
        t.sX = Number(v[0]);
        t.sY = Number(v[1]);
      }
      continue;
    }
    if (key === "width" || key === "height") {
      setTransformAlias(t, key, kwargs[key]);
      continue;
    }
    if (key === "opacity" || key === "alpha") {
      t.opacity = Math.max(0, Math.min(1, Number(kwargs[key])));
      continue;
    }
    if (key === "ui" || key === "screen_space") {
      t.ui = Boolean(kwargs[key]);
      continue;
    }
    if (key === "anchor") {
      t.anchor = String(kwargs[key] || "free");
      continue;
    }
    if (key === "visible" || key === "visibility") {
      t.visible = Boolean(kwargs[key]);
      continue;
    }
    setTransformAlias(t, key, kwargs[key]);
  }
}

/**
 * Canonical dynamic property getter for the custom Python runtime.
 * This is the object model. Both tree-walker and bytecode VM should call this.
 */
export function runtimeGetAttr(target: any, name: string, ctx?: Ctx): any {
  if (target == null) return undefined;

  if (isEngineProxy(target)) {
    const t = target.__target.transform || target.__target;
    if (target.__engineProxy === "position") {
      if (name === "x") return t.x;
      if (name === "y") return t.y;
    }
    if (target.__engineProxy === "scale" || target.__engineProxy === "size") {
      if (["x", "width", "w", "sX", "scale_x"].includes(name)) return t.sX;
      if (["y", "height", "h", "sY", "scale_y"].includes(name)) return t.sY;
    }
    return getTransformAlias(t, name);
  }

  if (Array.isArray(target)) {
    if (name === "length" || name === "count") return target.length;
    if (name === "first") return target[0];
    if (name === "last") return target[target.length - 1];
    return (target as any)[name];
  }

  if (isRenderObjectLike(target)) {
    const t = target.transform;
    // SCROLL container — read current content offset.
    if (name === "scroll_x") return (target as any).scroll?.x ?? 0;
    if (name === "scroll_y") return (target as any).scroll?.y ?? 0;
    // WORLD coordinates — child x/y are LOCAL (relative to parent). world_*
    // walks the parent chain with the SAME additive composition the engine
    // uses (matches flattenWithWorldTransform in childUtils.ts), so runtime
    // == editor preview. Requires ctx to resolve parents.
    if (name === "world_x" || name === "world_y" || name === "world_rot" || name === "world_rotation") {
      const w = getWorldTransform(target, ctx as Ctx);
      if (name === "world_x") return w.x;
      if (name === "world_y") return w.y;
      return w.rot;
    }
    // Natural object aliases: player.x, player.width, player.rotation, player.opacity
    if (["x", "y", "position_x", "position_y", "local_x", "local_y", "sX", "sY", "sx", "sy", "scale_x", "scale_y", "width", "height", "w", "h", "rot", "rotation", "angle", "opacity", "alpha", "z", "zIndex", "z_index", "ui", "screen_space", "anchor", "visible", "visibility"].includes(name)) {
      return getTransformAlias(t, name);
    }
    if (name === "position" || name === "pos") return { __engineProxy: "position", __target: target };
    if (name === "scale") return { __engineProxy: "scale", __target: target };
    if (name === "size") return { __engineProxy: "size", __target: target };
    if (name === "transform") return t;
    if (name === "children") return target.children || [];
    // self.child → returns the FIRST child (or null if no children).
    // For multi-level: self.child(2) — see callBuiltinMethod case "child".
    if (name === "child") return (target.children || [])[0] || null;
    if (name === "components") return target.components || [];
    if (name === "props" || name === "data") {
      // === SCRIPT-ONLY CHILD REDIRECT (CRITICAL FIX) ===
      // When the target is a script-only child (object whose only components
      // are scripts) AND it has a parent, redirect `props` access to the
      // PARENT's props. This makes:
      //   - `self.props.hp = 100` write to parent.props.hp (not script-only child)
      //   - `self.props.hp -= 1` decrement parent.props.hp ✓
      //
      // Rationale: users attach scripts to a parent (e.g. Enemy), expecting
      // `self.props.X` to refer to the parent's data. Without redirect,
      // writing to `self.props.X` would silently modify an invisible
      // script-only child's props — leaving the parent's props untouched.
      //
      // This is a TARGETED redirect — only `props` access is redirected.
      // Other `self.X` accesses (e.g. `self.parent`, `self.name`, `self.sX`)
      // still return the script-only child's own attributes, so widget
      // scripts using `self.parent.X` patterns still work.
      if (isScriptOnlyObject(target) && target.parentId) {
        const parent = findObjectByIdInTree(ctx?.objects || [], target.parentId);
        if (parent) {
          if (!parent.props) parent.props = {};
          return parent.props;
        }
      }
      if (!target.props) target.props = {};
      return target.props;
    }
    if (name === "tags") {
      if (!target.tags) target.tags = [];
      return target.tags;
    }
    if (name === "tag") return (target.tags || [])[0] || "";
    if (name === "layer") return target.layer || "default";
    if (name === "group" || name === "groups") {
      if (!target.groups) target.groups = [];
      return target.groups;
    }
    if (name === "parent") return ctx ? findObjectById(ctx, target.parentId || "") : null;
    if (name === "velocity") return ctx ? (ctx.velocities.find((v: any) => v.id === target.id) || null) : null;
    if (name === "grounded" || name === "is_grounded") return !!target._grounded;
    if (name === "ground_id") return target._groundId || "";
    if (name === "ground_name") return target._groundName || "";
    if (COMPONENT_TYPES.has(name)) return (target.components || []).find((c: any) => c.type === name) || null;

    // Child access: node.enemy
    const child = (target.children || []).find((c: any) => c.name === name) ||
      (target.children || []).find((c: any) => String(c.name).toLowerCase() === name.toLowerCase());
    if (child) return child;

    return target[name];
  }

  if (isTransformLike(target)) {
    return getTransformAlias(target, name);
  }

  // Component/object direct property aliases
  if (typeof target === "object") {
    if (target.type === "sprite") {
      if (name === "url" || name === "image" || name === "asset") return target.assetUrl;
      if (name === "stretch") return !!target.stretch;
    }
    if (target.type === "rigidbody") {
      if (name === "body" || name === "body_type" || name === "bodyType") return target.bodyType;
      if (name === "sensor" || name === "sensor_type" || name === "sensorType") return target.sensorType;
    }
    if (target.type === "collision") {
      if (name === "kind" || name === "shape" || name === "collision_type" || name === "collisionType") return target.collisionType;
    }
    if (target.type === "text") {
      if (name === "value" || name === "content") return target.text;
      if (name === "size") return target.fontSize;
      if (name === "font") return target.fontFamily;
    }
  }

  return target[name];
}

/** Canonical dynamic property setter paired with runtimeGetAttr(). */
export function runtimeSetAttr(target: any, name: string, value: any, ctx?: Ctx): boolean {
  if (target == null) return false;

  if (isEngineProxy(target)) {
    const t = target.__target.transform || target.__target;
    if (target.__engineProxy === "position") {
      if (name === "x") { t.x = Number(value); return true; }
      if (name === "y") { t.y = Number(value); return true; }
    }
    if (target.__engineProxy === "scale" || target.__engineProxy === "size") {
      if (["x", "width", "w", "sX", "scale_x"].includes(name)) { t.sX = Number(value); return true; }
      if (["y", "height", "h", "sY", "scale_y"].includes(name)) { t.sY = Number(value); return true; }
    }
    return setTransformAlias(t, name, value);
  }

  if (isRenderObjectLike(target)) {
    // SCROLL container — write content offset (clamped).
    if (name === "scroll_x" || name === "scroll_y") {
      const sc = (target as any).scroll || ((target as any).scroll = { x: 0, y: 0 });
      const axis = name === "scroll_x" ? "x" : "y";
      sc[axis] = clampScroll(target, axis, Number(value) || 0, ctx);
      return true;
    }
    if (setTransformAlias(target.transform, name, value)) return true;
    if (name === "name") { target.name = String(value); return true; }
    if (name === "color") { target.color = String(value); return true; }
    if (name === "layer") { target.layer = String(value || "default"); return true; }
    if (name === "tag") { target.tags = [String(value)]; return true; }
    if (name === "tags") { target.tags = Array.isArray(value) ? value.map(String) : [String(value)]; return true; }
    if (name === "group" || name === "groups") { target.groups = Array.isArray(value) ? value.map(String) : [String(value)]; return true; }
    if (name === "props" || name === "data") { target.props = value && typeof value === "object" ? value : {}; return true; }
    target[name] = value;
    return true;
  }

  if (isTransformLike(target) && setTransformAlias(target, name, value)) return true;

  if (typeof target === "object") {
    if (target.type === "sprite") {
      if (name === "url" || name === "image" || name === "asset") { target.assetUrl = String(value); return true; }
    }
    if (target.type === "rigidbody") {
      if (name === "body" || name === "body_type" || name === "bodyType") { target.bodyType = String(value); return true; }
      if (name === "sensor" || name === "sensor_type" || name === "sensorType") { target.sensorType = String(value); return true; }
    }
    if (target.type === "collision") {
      if (name === "kind" || name === "shape" || name === "collision_type" || name === "collisionType") { target.collisionType = String(value); return true; }
    }
    if (target.type === "text") {
      if (name === "value" || name === "content") { target.text = String(value); return true; }
      if (name === "size") { target.fontSize = Math.max(1, Number(value)); return true; }
      if (name === "font") { target.fontFamily = String(value); return true; }
    }
    target[name] = value;
    return true;
  }
  return false;
}

export function runtimeResolveAuto(ctx: Ctx, name: string): any {
  // Auto-scope (bare `NAME` read) — legacy lookup order:
  // 1. locals (per-object state)
  // 2. globals (shared state)
  // 3. magic names (delta, current_time, etc.)
  // 4. object-by-name lookup
  if (name in ctx.locals) return ctx.locals[name];
  if (name in ctx.globals) return ctx.globals[name];
  if (name === "delta") return ctx.globals.delta ?? 1 / 60;
  if (name === "current_time" || name === "current_time_ms") return performance.now();
  if (name === "current_time_sec") return performance.now() / 1000;
  if (name === "last_touch_x") return ctx.globals._lastTouchX ?? ctx.globals.last_touch_x ?? 0;
  if (name === "last_touch_y") return ctx.globals._lastTouchY ?? ctx.globals.last_touch_y ?? 0;
  if (name === "last_touch_screen_x") return ctx.globals._lastTouchScreenX ?? ctx.globals.last_touch_screen_x ?? 0;
  if (name === "last_touch_screen_y") return ctx.globals._lastTouchScreenY ?? ctx.globals.last_touch_screen_y ?? 0;
  if (name === "touchdown_x") return ctx.globals._touchdownX ?? ctx.globals.touchdown_x ?? 0;
  if (name === "touchdown_y") return ctx.globals._touchdownY ?? ctx.globals.touchdown_y ?? 0;
  // MULTI-TOUCH: per-finger tracking. The engine maintains a dict
  // g._touches keyed by pointerId, where each entry is { x, y, screen_x,
  // screen_y }. Scripts can read the position of a SPECIFIC finger even
  // while another finger is touching elsewhere on the screen.
  //   t = g._touches[g.joy_tid]
  //   if t: tx = t.x
  // touch_id = the pointerId of the CURRENT screen_touch event (down/move/up).
  // touch_count = how many fingers are currently down.
  if (name === "touch_id") return ctx.globals._currentTouchId ?? ctx.globals.touch_id ?? 0;
  if (name === "touch_count") {
    const touches = ctx.globals._touches;
    if (touches && typeof touches === "object") return Object.keys(touches).length;
    return ctx.globals.touch_count ?? 0;
  }
  if (name === "touchdown_screen_x") return ctx.globals._touchdownScreenX ?? ctx.globals.touchdown_screen_x ?? 0;
  if (name === "touchdown_screen_y") return ctx.globals._touchdownScreenY ?? ctx.globals.touchdown_screen_y ?? 0;
  if (name === "touchdelta_x") return ctx.globals._touchDeltaX ?? ctx.globals.touchdelta_x ?? 0;
  if (name === "touchdelta_y") return ctx.globals._touchDeltaY ?? ctx.globals.touchdelta_y ?? 0;
  if (name === "touchdelta_screen_x") return ctx.globals._touchDeltaScreenX ?? ctx.globals.touchdelta_screen_x ?? 0;
  if (name === "touchdelta_screen_y") return ctx.globals._touchDeltaScreenY ?? ctx.globals.touchdelta_screen_y ?? 0;
  if (name === "event_target_name") return ctx.globals._eventTargetName ?? "";
  if (name === "event_target_id") return ctx.globals._eventTargetId ?? "";
  if (name === "key_name") return ctx.globals._lastKeyName ?? "";
  if (name === "key_raw") return ctx.globals._lastKeyRaw ?? "";
  if (name === "key_type") return ctx.globals._lastKeyType ?? "";
  if (name.startsWith("key_")) return !!(ctx.globals._keysDown && ctx.globals._keysDown[name.slice(4)]);
  if (name === "collision_name") return ctx.globals._collisionName ?? "";
  if (name === "collision_id") return ctx.globals._collisionId ?? "";
  if (name === "collision_self_name") return ctx.globals._collisionSelfName ?? "";
  if (name === "collision_self_id") return ctx.globals._collisionSelfId ?? "";
  if (name === "collision_normal_x") return ctx.globals._collisionNormalX ?? 0;
  if (name === "collision_normal_y") return ctx.globals._collisionNormalY ?? 0;
  if (name === "collision_overlap_x") return ctx.globals._collisionOverlapX ?? 0;
  if (name === "collision_overlap_y") return ctx.globals._collisionOverlapY ?? 0;
  if (name === "animation_name" || name === "anim_name") return ctx.globals._animationName ?? "";
  if (name === "animation_id" || name === "anim_id") return ctx.globals._animationId ?? "";

  // Ads API magic names — allow bare usage without parentheses:
  //   if has_ads: → checks an optional native ads bridge; false when absent
  //   play_ad     → requests a default interstitial through the bridge
  if (name === "has_ads") return checkAdsAvailableSync();
  if (name === "play_ad") return triggerPlayAd("interstitial");

  return findObjectByName(ctx, name);
}

export function runtimeFindObjectById(ctx: Ctx, id: string): any {
  return findObjectById(ctx, id);
}

function evalAst(expr: Expr, ctx: Ctx): any {
  switch (expr.kind) {
    case "num": return expr.value;
    case "str": return expr.value;
    case "bool": return expr.value;
    case "none": return null;
    case "self": {
      // FIX (SELF BUG): `self` returned only the object's NAME (a string), so
      // `self.world_x` / `self.Knob` / `self.name` were all unusable. Return
      // the full object — it powers widget scripts (joystick) and matches how
      // every other object reference behaves.
      //
      // NOTE: `self` returns the SCRIPT-ONLY CHILD itself (NOT redirected to
      // parent). This keeps widget scripts (joystick, bar, HP bar) working —
      // they use `self.parent.X` patterns to access the parent's transform
      // and children. If we redirected `self` to the parent, all those
      // widget scripts would break (they'd access the parent's parent
      // instead of the parent).
      //
      // For `self.props.NAME` to modify the PARENT's props (the user's
      // expectation when writing `self.props.hp -= 1` on a script-only
      // child), see runtimeGetAttr — it has a targeted redirect for `props`
      // access on script-only children.
      return findObjectById(ctx, ctx.objId || "");
    }
    case "var": {
      if (expr.scope === "l") return ctx.locals[expr.name];
      if (expr.scope === "auto") {
        return runtimeResolveAuto(ctx, expr.name);
      }
      return ctx.globals[expr.name];
    }
    case "list": return expr.items.map(it => evalAst(it, ctx));
    case "dict": {
      const d: Record<string, any> = {};
      for (const p of expr.pairs) {
        const k = evalAst(p.key, ctx);
        d[String(k)] = evalAst(p.value, ctx);
      }
      return d;
    }
    case "index": {
      const target = evalAst(expr.target, ctx);
      const idx = evalAst(expr.index, ctx);
      if (target == null) return undefined;
      // PYTHON NEGATIVE INDEX (v1.5.9): a[-1] = item terakhir untuk list
      // dan string — sebelum ini JS semantics pulangkan undefined senyap.
      if (typeof idx === "number" && Number.isInteger(idx) && idx < 0 &&
          (Array.isArray(target) || typeof target === "string") &&
          Math.abs(idx) <= target.length) {
        return target[target.length + idx];
      }
      return target[idx];
    }
    case "attr": {
      const target = evalAst(expr.target, ctx);
      return runtimeGetAttr(target, expr.name, ctx);
    }
    case "unop": {
      const v = evalAst(expr.operand, ctx);
      if (expr.op === "-") return -v;
      if (expr.op === "!") return !v;
      if (expr.op === "~") return ~v;
      return v;
    }
    case "binop": {
      const l = evalAst(expr.left, ctx);
      const r = evalAst(expr.right, ctx);
      switch (expr.op) {
        case "+": return (typeof l === "string" || typeof r === "string") ? String(l) + String(r) : l + r;
        case "-": return l - r;
        case "*": return l * r;
        // FIX (ZERO DIVISION — Python semantics): dahulu 1/0 pulang Infinity
        // senyap (JS semantics) — try/except tidak pernah dapat memusat
        // bahagi-dengan-sifar dan game berjalan dengan nilai lapuk.
        // Python menolak dengan ZeroDivisionError; ikut Python.
        case "/":
          if (r === 0) throw new Error("ZeroDivisionError: division by zero");
          return l / r;
        case "%":
          if (r === 0) throw new Error("ZeroDivisionError: modulo by zero");
          return l % r;
        case "//":
          if (r === 0) throw new Error("ZeroDivisionError: integer division or modulo by zero");
          return Math.floor(l / r);
        case "**": return Math.pow(l, r);
        case "==":
          // Python semantic: 1 == True → True (bool is subclass of int).
          // In JS strict ===, 1 === true → false. We bridge the gap by
          // allowing loose equality ONLY when one side is a boolean and the
          // other is a number (Python int/bool coercion). All other types
          // stay strict (so "1" == 1 stays false — strings aren't coerced).
          if (typeof l === "boolean" && typeof r === "number") return Number(l) === r;
          if (typeof r === "boolean" && typeof l === "number") return l === Number(r);
          return l === r;
        case "!=":
          if (typeof l === "boolean" && typeof r === "number") return Number(l) !== r;
          if (typeof r === "boolean" && typeof l === "number") return l !== Number(r);
          return l !== r;
        case ">":
        case "<":
        case ">=":
        case "<=": {
          // ANALYSIS FIX (l.left sentiasa false): perbandingan objek/diksi
          // dengan nombor dalam JS menghasilkan NaN → sentiasa false TANPA
          // sebarang amaran. Pemula tersalah guna get_velocity() (pulangkan
          // {vx, vy, vrot}) dan berfikir enjin rosak. Beri amaran runtime
          // (dedup oleh errorReporter) supaya punca nampak jelas.
          const lObj = l !== null && typeof l === "object";
          const rObj = r !== null && typeof r === "object";
          if (lObj || rObj) {
            reportWarning(
              ctx,
              `Comparison "${lObj ? "table" : typeof l} ${expr.op} ${rObj ? "table" : typeof r}" is always false — get_velocity() returns {vx, vy, vrot}; use get_velocity_x() or get_velocity_y() for a numeric value.`,
            );
            return false;
          }
          return expr.op === ">" ? l > r : expr.op === "<" ? l < r : expr.op === ">=" ? l >= r : l <= r;
        }
        case "&&": return l && r;
        case "||": return l || r;
        case "&": return l & r;
        case "|": return l | r;
        case "^": return l ^ r;
        case "<<": return l << r;
        case ">>": return l >> r;
        case "is": return l === r;
        case "in": {
          // Python 'in' operator — supports arrays, strings, and dict/object.
          if (Array.isArray(r)) return r.includes(l);
          if (typeof r === "string") return r.includes(String(l));
          if (r && typeof r === "object") return String(l) in r;
          return false;
        }
      }
      return undefined;
    }
    case "ternary": {
      return evalAst(expr.cond, ctx) ? evalAst(expr.ifTrue, ctx) : evalAst(expr.ifFalse, ctx);
    }
    case "listcomp": {
      // [expr for var in iter] or [expr for var in iter if cond]
      // Supports tuple destructuring: [v for k, v in dict.items()]
      const iterable = evalAst(expr.iterable, ctx);
      const result: any[] = [];
      const savedLocals = ctx.locals;
      ctx.locals = { ...savedLocals };
      try {
        if (Array.isArray(iterable)) {
          for (const item of iterable) {
            if (expr.secondaryVar && Array.isArray(item) && item.length >= 2) {
              ctx.locals[expr.varName] = item[0];
              ctx.locals[expr.secondaryVar] = item[1];
            } else {
              ctx.locals[expr.varName] = item;
            }
            if (expr.filter && !evalAst(expr.filter, ctx)) continue;
            result.push(evalAst(expr.expr, ctx));
          }
        } else if (iterable && typeof iterable === "object") {
          // Iterable is a dict-like — iterate entries
          for (const [k, v] of Object.entries(iterable)) {
            if (expr.secondaryVar) {
              ctx.locals[expr.varName] = k;
              ctx.locals[expr.secondaryVar] = v;
            } else {
              ctx.locals[expr.varName] = v;
            }
            if (expr.filter && !evalAst(expr.filter, ctx)) continue;
            result.push(evalAst(expr.expr, ctx));
          }
        } else if (typeof iterable === "number") {
          for (let i = 0; i < iterable; i++) {
            ctx.locals[expr.varName] = i;
            if (expr.filter && !evalAst(expr.filter, ctx)) continue;
            result.push(evalAst(expr.expr, ctx));
          }
        }
      } finally {
        ctx.locals = savedLocals;
      }
      return result;
    }
    case "dictcomp": {
      // {k: v for var in iter} or {k: v for k, v in iter}
      const iterable = evalAst(expr.iterable, ctx);
      const result: Record<string, any> = {};
      const savedLocals = ctx.locals;
      ctx.locals = { ...savedLocals };
      try {
        if (Array.isArray(iterable)) {
          for (const item of iterable) {
            if (expr.secondaryVar && Array.isArray(item) && item.length >= 2) {
              ctx.locals[expr.varName] = item[0];
              ctx.locals[expr.secondaryVar] = item[1];
            } else {
              ctx.locals[expr.varName] = item;
            }
            if (expr.filter && !evalAst(expr.filter, ctx)) continue;
            const k = String(evalAst(expr.keyExpr, ctx));
            result[k] = evalAst(expr.valueExpr, ctx);
          }
        } else if (iterable && typeof iterable === "object") {
          for (const [k, v] of Object.entries(iterable)) {
            if (expr.secondaryVar) {
              ctx.locals[expr.varName] = k;
              ctx.locals[expr.secondaryVar] = v;
            } else {
              ctx.locals[expr.varName] = v;
            }
            if (expr.filter && !evalAst(expr.filter, ctx)) continue;
            const kk = String(evalAst(expr.keyExpr, ctx));
            result[kk] = evalAst(expr.valueExpr, ctx);
          }
        }
      } finally {
        ctx.locals = savedLocals;
      }
      return result;
    }
    case "fstring": {
      let s = "";
      for (const part of expr.parts) {
        if ("literal" in part) s += part.literal;
        else {
          const v = evalAst(part.expr, ctx);
          if (part.formatSpec) {
            s += applyFormatSpec(v, part.formatSpec);
          } else {
            s += String(v);
          }
        }
      }
      return s;
    }
    case "call": {
      // Expression-level function calls (math + user-defined functions)
      const fn = expr.name;
      const args = expr.args.map((arg, index) => evalCallArgument(fn, index, arg, ctx));
      const kwargs: Record<string, any> = {};
      for (const k in expr.kwargs || {}) kwargs[k] = evalAst(expr.kwargs[k], ctx);

      // === POSTFIX PSEUDO-CALLS (set by parsePostfix) ===
      // __slice__ / __method__ / __call__ — syntax sugar for slices and
      // method calls. Shared handler (also used by execCall) keeps the
      // tree-walker and the bytecode VM in parity.
      const pseudo = execPostfixPseudoCall(fn, args, kwargs, ctx);
      if (pseudo.handled) return pseudo.value;

      // User-defined function?
      if (ctx.functions[fn]) {
        const fnDef = ctx.functions[fn];
        const savedLocals = ctx.locals;
        const newLocals: Record<string, any> = {};
        for (let i = 0; i < fnDef.params.length; i++) {
          // FIX (DEFAULT ARGS SEBENAR): hujah hilang → nilaikan nilai default
          // pada masa call (konteks pemanggil — globals tetap kelihatan).
          if (args[i] !== undefined) {
            newLocals[fnDef.params[i]] = args[i];
          } else if ((fnDef as any).defaults?.[i]) {
            newLocals[fnDef.params[i]] = evalAst((fnDef as any).defaults[i], ctx);
          } else {
            newLocals[fnDef.params[i]] = undefined;
          }
        }
        const savedInFunction = ctx.inFunction;
        ctx.locals = newLocals;
        ctx.inFunction = true;
        let retVal: any = null;
        try {
          execStmts(fnDef.body, ctx);
        } catch (sig) {
          if (sig instanceof ReturnSignal) retVal = sig.value;
          else throw sig;
        }
        ctx.locals = savedLocals;
        ctx.inFunction = savedInFunction;
        return retVal;
      }

      // Built-in math functions
      if (fn === "abs") return Math.abs(args[0]);
      if (fn === "min") return Math.min(...args);
      if (fn === "max") return Math.max(...args);
      if (fn === "get_var") {
        // get_var("nyawa") → read a global by NAME (string). Lets widgets
        // bind to a variable the developer chooses at runtime.
        const name = String(args[0] || "");
        return name ? ctx.globals[name] : undefined;
      }
      if (fn === "int") return Math.floor(args[0]);
      if (fn === "float") return parseFloat(args[0]) || 0;
      if (fn === "str") return String(args[0]);
      if (fn === "len") return args[0]?.length ?? 0;
      if (fn === "random") return Math.random() * (args[1] - args[0]) + (args[0] || 0);
      if (fn === "random_int") return Math.floor(Math.random() * (args[1] - args[0] + 1)) + args[0];
      if (fn === "random_choice") {
        const arr = args[0];
        if (Array.isArray(arr) && arr.length > 0) return arr[Math.floor(Math.random() * arr.length)];
        return undefined;
      }
      if (fn === "sin") return Math.sin(args[0]);
      if (fn === "cos") return Math.cos(args[0]);
      if (fn === "tan") return Math.tan(args[0]);
      if (fn === "asin") return Math.asin(args[0]);
      if (fn === "acos") return Math.acos(args[0]);
      if (fn === "atan") return Math.atan(args[0]);
      if (fn === "atan2") return Math.atan2(args[0], args[1]);
      if (fn === "sqrt") return Math.sqrt(args[0]);
      if (fn === "pow") return Math.pow(args[0], args[1]);
      if (fn === "floor") return Math.floor(args[0]);
      if (fn === "ceil") return Math.ceil(args[0]);
      if (fn === "round") return Math.round(args[0]);
      if (fn === "log") return Math.log(args[0]);
      if (fn === "log10") return Math.log10(args[0]);
      if (fn === "exp") return Math.exp(args[0]);
      if (fn === "sign") return Math.sign(args[0]);
      if (fn === "clamp") return Math.max(args[1], Math.min(args[2], args[0]));
      if (fn === "lerp") return args[0] + (args[1] - args[0]) * args[2];
      if (fn === "dist") return Math.sqrt((args[0]-args[2])**2 + (args[1]-args[3])**2);
      if (fn === "range") {
        // range(stop) → [0,1,...,stop-1]
        // range(start, stop) → [start,...,stop-1]
        // range(start, stop, step)
        // FIX (H3): Clamp range length to prevent memory exhaustion.
        // `range(1e9)` previously allocated a 1-billion-element array.
        const MAX_RANGE_LEN = 100000;
        if (args.length === 1) {
          const len = Math.min(MAX_RANGE_LEN, Math.max(0, Math.floor(args[0])));
          return Array.from({length: len}, (_, i) => i);
        }
        if (args.length === 2) {
          const len = Math.min(MAX_RANGE_LEN, Math.max(0, Math.floor(args[1] - args[0])));
          return Array.from({length: len}, (_, i) => args[0] + i);
        }
        const [start, stop, step] = args;
        const result: number[] = [];
        if (step > 0) for (let v = start; v < stop && result.length < MAX_RANGE_LEN; v += step) result.push(v);
        else if (step < 0) for (let v = start; v > stop && result.length < MAX_RANGE_LEN; v += step) result.push(v);
        return result;
      }
      if (fn === "sum") return Array.isArray(args[0]) ? args[0].reduce((a: number, b: number) => a + b, 0) : 0;
      if (fn === "avg") return Array.isArray(args[0]) && args[0].length ? args[0].reduce((a: number, b: number) => a + b, 0) / args[0].length : 0;
      if (fn === "sorted") return Array.isArray(args[0]) ? [...args[0]].sort((a: any, b: any) => (a > b ? 1 : a < b ? -1 : 0)) : [];
      if (fn === "reversed") return Array.isArray(args[0]) ? [...args[0]].reverse() : [];
      if (fn === "list") return Array.isArray(args[0]) ? [...args[0]] : [args[0]];
      if (fn === "keys") return args[0] && typeof args[0] === "object" ? Object.keys(args[0]) : [];
      if (fn === "values") return args[0] && typeof args[0] === "object" ? Object.values(args[0]) : [];
      if (fn === "type") {
        const v = args[0];
        if (v === null) return "NoneType";
        if (Array.isArray(v)) return "list";
        return typeof v;
      }
      // ====== STRING PRIMITIVES ======
      // Building blocks untuk custom text effects (typewriter with pauses, scramble, etc).
      // Beginner: guna typewriter() built-in. Advanced: guna primitives untuk full control.
      if (fn === "string_char") {
        // string_char("Hello", 0) → "H". Negative index: dari belakang (-1 = last).
        const s = String(args[0] || "");
        let idx = Math.floor(Number(args[1] || 0));
        if (idx < 0) idx = s.length + idx;
        return idx >= 0 && idx < s.length ? s[idx] : "";
      }
      if (fn === "string_length") {
        return String(args[0] ?? "").length;
      }

      // === GETTER FUNCTIONS for _obj API ===
      // These functions support both GET and SET modes. When called as
      // expression (RHS of assignment), they should return the value.
      // We re-route to execCall which handles both modes.
      // Note: execCall handles set_var, set_local, velocity_obj, etc.
      // For getters, execCall returns the value via its switch cases.
      const GETTER_FNS = new Set([
        "velocity_obj", "velocity_obj_by_id", "velocity",
        "position_obj", "position_obj_by_id", "position",
        "color_obj", "color_obj_by_id", "color",
        "text_obj", "text_obj_by_id", "text",
        "scale_obj", "scale_obj_by_id", "scale",
        "rotation_obj", "rotation_obj_by_id", "rotation",
        "opacity_obj", "opacity_obj_by_id", "opacity",
        "world_obj", "world_obj_by_id",
        "create_obj", "create",
        "get_velocity", "get_position", "get_color", "get_text",
        "get_scale", "get_rotation", "get_opacity", "get_sprite_url",
        "get_position_x", "get_position_y", "get_velocity_x", "get_velocity_y",
        "obj_exists", "obj_count", "find_obj", "find_obj_by_id",
        "has_tag", "has_storage", "load_storage", "load_ram",
        "is_grounded", "collide_with", "is_anim_playing",
        "is_scene_loaded", "get_loading_progress", "get_active_scene",
        "camera_get", "get_locale", "available_locales", "has_translation",
        "get", "get_property", "has_ads", "play_ad",
      ]);
      if (GETTER_FNS.has(fn)) {
        // Use execCall to handle this — execCall returns the value via its
        // switch cases. We pass the already-evaluated args/kwargs.
        return execCall(expr as any, ctx, args, kwargs);
      }
      if (fn === "string_slice") {
        // string_slice("Hello", 0, 3) → "Hel". Negative end: dari belakang.
        const s = String(args[0] || "");
        let start = Math.floor(Number(args[1] || 0));
        let end = args[2] !== undefined ? Math.floor(Number(args[2])) : s.length;
        if (start < 0) start = s.length + start;
        if (end < 0) end = s.length + end;
        return s.slice(start, end);
      }
      if (fn === "string_find") {
        // string_find("Hello World", "World") → 6. Returns -1 kal tak jumpa.
        const s = String(args[0] || "");
        const sub = String(args[1] || "");
        return s.indexOf(sub);
      }
      if (fn === "string_replace") {
        // string_replace("Hello", "l", "L") → "HeLLo". Replace ALL occurrences.
        const s = String(args[0] || "");
        const old_ = String(args[1] || "");
        const new_ = String(args[2] ?? "");
        return old_ ? s.split(old_).join(new_) : s;
      }
      if (fn === "string_upper") {
        return String(args[0] ?? "").toUpperCase();
      }
      if (fn === "string_lower") {
        return String(args[0] ?? "").toLowerCase();
      }
      if (fn === "string_concat") {
        // string_concat("Hello", " ", "World") → "Hello World". Multiple args.
        return args.map(a => String(a ?? "")).join("");
      }
      if (fn === "string_split") {
        // string_split("a,b,c", ",") → ["a", "b", "c"]
        const s = String(args[0] || "");
        const sep = String(args[1] ?? "");
        return sep ? s.split(sep) : [s];
      }
      if (fn === "string_repeat") {
        // string_repeat("ab", 3) → "ababab"
        const s = String(args[0] || "");
        const n = Math.max(0, Math.floor(Number(args[1] || 0)));
        return s.repeat(n);
      }
      if (fn === "string_trim") {
        // string_trim("  hello  ") → "hello". Buang whitespace depan/belakang.
        return String(args[0] ?? "").trim();
      }
      if (fn === "string_starts") {
        // string_starts("Hello", "He") → true
        return String(args[0] || "").startsWith(String(args[1] || ""));
      }
      if (fn === "string_ends") {
        // string_ends("Hello", "lo") → true
        return String(args[0] || "").endsWith(String(args[1] || ""));
      }
      if (fn === "string_contains") {
        // string_contains("Hello World", "World") → true
        return String(args[0] || "").includes(String(args[1] || ""));
      }
      // ====== END STRING PRIMITIVES ======
      // ====== DYNAMIC GETTERS (expression-level) ======
      if (fn === "is_text_writing") {
        const targetName = args[0] !== undefined ? String(args[0]) : "";
        const targetIds = targetName
          ? findObjectByNameAll(ctx, targetName).map((o: any) => o.id)
          : [ctx.objId];
        if (!ctx.typewriters) return false;
        return targetIds.some((tid: string) => {
          const tw = ctx.typewriters?.[tid];
          return !!(tw && !tw.done);
        });
      }
      // Boleh digunakan dalam expression: g.x = get_position_x("player")
      // atau: print_debug(get_position_x("player"))
      if (fn === "get_position_x") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        return t ? t.transform.x : 0;
      }
      if (fn === "get_position_y") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        return t ? t.transform.y : 0;
      }
      // WORLD coordinates — get_position_x/y return LOCAL (parent-relative).
      // get_world_x/y/rotation walk the parent chain (same additive model as
      // the editor), so a child's world position is its real on-screen spot.
      if (fn === "get_world_x") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        return t ? getWorldTransform(t, ctx).x : 0;
      }
      if (fn === "get_world_y") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        return t ? getWorldTransform(t, ctx).y : 0;
      }
      if (fn === "get_world_rotation") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        return t ? getWorldTransform(t, ctx).rot : 0;
      }
      if (fn === "get_scroll_x") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        return t ? ((t as any).scroll?.x ?? 0) : 0;
      }
      if (fn === "get_scroll_y") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        return t ? ((t as any).scroll?.y ?? 0) : 0;
      }
      if (fn === "get_velocity_x") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        if (!t) return 0;
        const v = ctx.velocities.find((vv: any) => vv.id === t.id);
        return v ? v.vx : 0;
      }
      // COLLISION LAYER/MASK getters (v1.5.9 — pola Godot). Layer = nombor
      // 1–32 (default 1); mask = bitmask (default 65535 = semua lapisan).
      if (fn === "get_collision_layer") {
        const t = findObjectByName(ctx, String(args[0] || "")) || obj;
        const c = t?.components?.find((cc: any) => cc.type === "collision");
        return c ? (c.layer ?? 1) : 1;
      }
      if (fn === "get_collision_mask") {
        const t = findObjectByName(ctx, String(args[0] || "")) || obj;
        const c = t?.components?.find((cc: any) => cc.type === "collision");
        return c ? (c.mask ?? 65535) : 65535;
      }
      if (fn === "get_velocity_y") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        if (!t) return 0;
        const v = ctx.velocities.find((vv: any) => vv.id === t.id);
        return v ? v.vy : 0;
      }
      if (fn === "get_text") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        if (!t) return "";
        const tc = t.components?.find((c: any) => c.type === "text");
        return tc?.text ?? "";
      }
      if (fn === "get_sprite_url") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        if (!t) return "";
        const sc = t.components?.find((c: any) => c.type === "sprite");
        return sc?.assetUrl ?? "";
      }
      if (fn === "get_color") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        if (!t) return "";
        const sc = t.components?.find((c: any) => c.type === "sprite");
        return sc?.color ?? "";
      }
      if (fn === "get_opacity") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        return t ? (t.transform.opacity ?? 1) : 1;
      }
      if (fn === "get_rotation") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        return t ? t.transform.rot : 0;
      }
      if (fn === "get_scale_x") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        return t ? t.transform.sX : 0;
      }
      if (fn === "get_scale_y") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        return t ? t.transform.sY : 0;
      }
      if (fn === "get_z") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        return t ? (t.transform.z ?? 0) : 0;
      }
      if (fn === "get_name") {
        const tid = String(args[0] || "");
        const t = findObjectById(ctx, tid) || findObjectByName(ctx, tid);
        return t ? t.name : "";
      }
      if (fn === "get_id") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        return t ? t.id : "";
      }
      if (fn === "get_text_color") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        if (!t) return "";
        const tc = t.components?.find((c: any) => c.type === "text");
        return tc?.color ?? "";
      }
      if (fn === "get_text_size") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        if (!t) return 0;
        const tc = t.components?.find((c: any) => c.type === "text");
        return tc?.fontSize ?? 0;
      }
      if (fn === "get_text_font") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        if (!t) return "";
        const tc = t.components?.find((c: any) => c.type === "text");
        return tc?.fontFamily ?? "";
      }
      if (fn === "get_text_align") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        if (!t) return "";
        const tc = t.components?.find((c: any) => c.type === "text");
        return tc?.align ?? "center";
      }
      if (fn === "has_component") {
        const t = findObjectByName(ctx, String(args[0] || ""));
        if (!t) return false;
        const compType = String(args[1] || "");
        return (t.components || []).some((c: any) => c.type === compType);
      }
      // Generic path getter (same as the statement-level get_property) — lets
      // scripts write `g.fx = get_property("Parallax", "parallax.factorX")`.
      // Dot-notation (Parallax.parallax.factorX) is the preferred shorthand.
      if (fn === "get_property") {
        const nameOrPath = String(args[0] || "");
        const propPath = String(args[1] || "");
        const target = findObjectByName(ctx, nameOrPath);
        if (!target) return null;
        const parts = propPath.split(".");
        let current: any = target;
        for (const p of parts) {
          if (current === null || current === undefined) return null;
          current = current[p];
        }
        return current;
      }
      // ====== END DYNAMIC GETTERS ======
      if (fn === "get_prop") {
        const propName = String(args[0] || "");
        const targetName = String(args[1] || "");
        const target = targetName
          ? findObjectByName(ctx, targetName)
          : findObjectById(ctx, ctx.objId || "");
        if (!target) return undefined;
        if (propName === "x") return target.transform.x;
        if (propName === "y") return target.transform.y;
        if (propName === "sX" || propName === "width") return target.transform.sX;
        if (propName === "sY" || propName === "height") return target.transform.sY;
        if (propName === "rot") return target.transform.rot;
        if (propName === "z") return target.transform.z || 0;
        if (propName === "opacity") return target.transform.opacity ?? 1;
        if (propName === "name") return target.name;
        if (propName === "id") return target.id;
        return undefined;
      }
      if (fn === "find_obj") {
        const targetName = String(args[0] || "");
        return findObjectByName(ctx, targetName)?.id || null;
      }
      if (fn === "find_obj_by_id") {
        // Return object name by ID (or null if not found).
        // Useful for verifying an object exists: if find_obj_by_id("o3"): ...
        const target = findObjectById(ctx, String(args[0] || ""));
        return target ? target.name : null;
      }
      if (fn === "obj_exists") {
        const key = String(args[0] || "");
        const byId = findObjectById(ctx, key);
        const byName = findObjectByName(ctx, key);
        return !!(byId || byName);
      }
      if (fn === "obj_count") {
        const targetName = String(args[0] || "");
        if (!targetName) return ctx.objects.length;
        return findObjectByNameAll(ctx, targetName).length;
      }
      if (fn === "collide_with") {
        const targetName = String(args[0] || "");
        const self = findObjectById(ctx, ctx.objId || "");
        if (!self) return false;
        const collA = self.components?.find((c: any) => c.type === "collision");
        if (!collA) return false;
        for (const other of ctx.objects) {
          if (other.id === self.id) continue;
          if (targetName && other.name !== targetName) continue;
          const collB = other.components?.find((c: any) => c.type === "collision");
          if (!collB) continue;
          // AABB broad-phase first (cheap) — only run precise shape test if
          // AABBs overlap. This is consistent with physicsTick.ts.
          const bA = scriptCollisionBounds(self, collA);
          const bB = scriptCollisionBounds(other, collB);
          if (!scriptBoundsOverlap(bA, bB)) continue;
          // Precise shape-vs-shape test (SAT for polygon, distance for circle,
          // closest-point for circle/polygon).
          if (testCollision(self, collA, other, collB)) return true;
        }
        return false;
      }
      if (fn === "is_anim_playing") {
        const targetName = args.length >= 2 ? String(args[0] || "") : "";
        const clipName = args.length >= 2 ? String(args[1] || "") : (args[0] !== undefined ? String(args[0]) : "");
        // Redirect yang sama macam play_anim — lihat resolveAnimSelfTarget.
        const target = targetName ? findObjectByName(ctx, targetName) : resolveAnimSelfTarget(ctx);
        return isAnimationPlayingOn(target, clipName, ctx);
      }
      if (fn === "key_down") return keyState(ctx, String(args[0] || ""), "down");
      if (fn === "key_pressed") return keyState(ctx, String(args[0] || ""), "pressed");
      if (fn === "key_released") return keyState(ctx, String(args[0] || ""), "released");
      if (fn === "create") return runtimeCreateObject(ctx, args, kwargs);
      if (fn === "has_tag") {
        const target = findObjectByName(ctx, String(args[0] || ""));
        return !!target && (target.tags || []).includes(String(args[1] || ""));
      }
      if (fn === "is_grounded") {
        return isGroundedByName(ctx, args[0] !== undefined ? String(args[0]) : undefined);
      }
      if (fn === "touch_joystick") {
        return joystickStateFromTouch(
          ctx,
          String(args[0] || ""),
          String(args[1] || ""),
          Number(args[2] ?? kwargs.radius ?? 50),
          Number(kwargs.deadzone ?? 0.1),
          Number(kwargs.outer_radius ?? 0),
          String(kwargs.var ?? args[3] ?? "joy"),
          false,
        );
      }
      // g.xxx / l.xxx variable lookup (in case it slips through as call)
      if (fn.startsWith("g.") || fn.startsWith("l.")) {
        return fn.startsWith("g.") ? ctx.globals[fn.slice(2)] : ctx.locals[fn.slice(2)];
      }
      return undefined;
    }
  }
}

function execStmts(stmts: Stmt[], ctx: Ctx) {
  for (const s of stmts) {
    execStmt(s, ctx);
  }
}

function execStmt(stmt: Stmt, ctx: Ctx) {
  switch (stmt.kind) {
    case "expr": {
      const e = stmt.expr;
      if (e.kind === "call") {
        execCall(e, ctx);
      } else {
        evalAst(e, ctx);
      }
      return;
    }
    case "pass": return;
    case "break": throw new BreakSignal();
    case "continue": throw new ContinueSignal();
    case "return": throw new ReturnSignal(stmt.value ? evalAst(stmt.value, ctx) : null);
    case "assign": {
      const newValue = evalAst(stmt.value, ctx);
      assignTo(stmt.target, stmt.op, newValue, ctx);
      return;
    }
    case "if": {
      for (const branch of stmt.branches) {
        if (branch.cond === null || evalAst(branch.cond, ctx)) {
          execStmts(branch.body, ctx);
          return;
        }
      }
      return;
    }
    case "for": {
      const iterable = evalAst(stmt.iterable, ctx);
      // Build a list of items to iterate, normalising arrays, dicts, strings,
      // and numbers (Python range-like). When the iterable is a dict and
      // the loop has a secondaryVar (for k, v in dict.items()), we emit
      // [k, v] pairs.
      let items: any[] = [];
      const hasSecondary = !!(stmt as any).secondaryVar;
      if (Array.isArray(iterable)) {
        items = iterable;
      } else if (iterable && typeof iterable === "object" && !Array.isArray(iterable)) {
        // Dict iteration — produce [key, value] pairs.
        items = Object.entries(iterable).map(([k, v]) => hasSecondary ? [k, v] : v);
      } else if (typeof iterable === "number") {
        items = Array.from({length: Math.min(Math.floor(iterable), 10000)}, (_, i) => i);
      } else if (typeof iterable === "string") {
        items = iterable.split("");
      }
      const limit = Math.min(items.length, 10000);
      for (let i = 0; i < limit; i++) {
        const item = items[i];
        if (hasSecondary && Array.isArray(item) && item.length === 2) {
          ctx.locals[stmt.varName] = item[0];
          ctx.locals[(stmt as any).secondaryVar] = item[1];
        } else {
          ctx.locals[stmt.varName] = item;
        }
        try {
          execStmts(stmt.body, ctx);
        } catch (sig) {
          if (sig instanceof BreakSignal) break;
          if (sig instanceof ContinueSignal) continue;
          throw sig;
        }
      }
      return;
    }
    case "while": {
      let iter = 0;
      while (evalAst(stmt.cond, ctx)) {
        iter++;
        if (iter > 10000) break;
        try {
          execStmts(stmt.body, ctx);
        } catch (sig) {
          if (sig instanceof BreakSignal) break;
          if (sig instanceof ContinueSignal) continue;
          throw sig;
        }
      }
      return;
    }
    case "funcdef": {
      ctx.functions[stmt.name] = { params: stmt.params, defaults: stmt.defaults, body: stmt.body };
      return;
    }
    case "try": {
      // FIX (TRY/EXCEPT SEBENAR): badan try dijalankan; ralat runtime
      // (bukan signal kawalan) → badan except PERTAMA. ReturnSignal dsb.
      // mesti dibiarkan naik supaya return/break/continue dalam try
      // kekal berfungsi.
      try {
        execStmts(stmt.body, ctx);
      } catch (error) {
        if (error instanceof ReturnSignal || error instanceof BreakSignal || error instanceof ContinueSignal) throw error;
        const exceptBody = stmt.exceptBodies[0];
        if (!exceptBody) throw error;
        execStmts(exceptBody, ctx);
      }
      return;
    }
  }
}

/** Apply assignment to a target expr (var, index, attr). */
function assignTo(target: Expr, op: string, newValue: any, ctx: Ctx) {
  const applyOp = (oldVal: any, val: any) => {
    switch (op) {
      case "=": return val;
      case "+=": return (typeof oldVal === "string" || typeof val === "string") ? String(oldVal) + String(val) : oldVal + val;
      case "-=": return oldVal - val;
      case "*=": return oldVal * val;
      case "/=": return oldVal / val;
      case "%=": return oldVal % val;
      case "//=": return Math.floor(oldVal / val);
      case "**=": return Math.pow(oldVal, val);
      case "&=": return oldVal & val;
      case "|=": return oldVal | val;
      case "^=": return oldVal ^ val;
      default: return val;
    }
  };

  if (target.kind === "var") {
    let container: any;
    let key = target.name;
    if (target.scope === "g") {
      // Explicit `g.NAME = ...` → always write to globals (shared).
      container = ctx.globals;
    } else if (target.scope === "l") {
      // Explicit `l.NAME = ...` → write to per-object locals.
      // (Shared by every script on the SAME object — matches the bytecode
      // VM's STORE_L, which also writes ctx.locals. Parity fixed.)
      container = ctx.locals;
    } else {
      // Auto-scope (bare `NAME = ...`):
      // - inside a def/function: locals
      // - outside: write to whichever container already has it (defaults to globals if new)
      container = ctx.inFunction ? ctx.locals : (key in ctx.locals ? ctx.locals : ctx.globals);
    }
    container[key] = applyOp(container[key], newValue);
    return;
  }

  // TUPLE/LIST UNPACKING: a, b = 1, 2  OR  a, b, c = some_list
  // The target is a `list` AST node (kind:"list") with N items, and we
  // distribute the values from `newValue` (which may be an array or any
  // iterable) across the targets.
  if (target.kind === "list") {
    let values: any[];
    if (Array.isArray(newValue)) {
      values = newValue;
    } else if (newValue && typeof newValue === "object" && typeof newValue[Symbol.iterator] === "function") {
      values = Array.from(newValue as Iterable<any>);
    } else {
      // Can't unpack a non-iterable — assign the whole value to the first
      // target only (lenient fallback).
      values = [newValue];
    }
    for (let i = 0; i < target.items.length; i++) {
      const subTarget = target.items[i];
      const v = values[i];
      assignTo(subTarget, "=", v, ctx);
    }
    return;
  }

  if (target.kind === "index") {
    const container = evalAst(target.target, ctx);
    const key = evalAst(target.index, ctx);
    if (container == null) return;
    // PYTHON NEGATIVE INDEX (v1.5.9): a[-1] = 99 — tulis item terakhir.
    let effKey = key;
    if (typeof key === "number" && key < 0 &&
        (Array.isArray(container) || typeof container === "string") &&
        Math.abs(key) <= container.length) {
      effKey = container.length + key;
    }
    container[effKey] = applyOp(container[effKey], newValue);
    return;
  }

  if (target.kind === "attr") {
    const obj = evalAst(target.target, ctx);
    if (obj == null) return;
    const oldVal = runtimeGetAttr(obj, target.name, ctx);
    runtimeSetAttr(obj, target.name, applyOp(oldVal, newValue), ctx);
    return;
  }
}

/**
 * Helper: find object by name ATAU dot notation path (parent.child.grandchild).
 * Case-insensitive. Returns null kalau tak jumpa.
 *
 * Contoh:
 *   findObjectByName(ctx, "player")           → root object "player"
 *   findObjectByName(ctx, "player.arm")       → child "arm" dalam "player"
 *   findObjectByName(ctx, "player.arm.hand")  → grandchild "hand" dalam "arm" dalam "player"
 */

/**
 * Helper: find ALL objects by name (including children).
 * Returns array. For dot notation "parent.child", returns [child].
 * For plain name "player", returns all root objects with that name.
 */
function findObjectByIdInTree(objects: any[], id: string): any {
  if (!id) return null;
  for (const o of objects || []) {
    if (o.id === id) return o;
    const found = findObjectByIdInTree(o.children || [], id);
    if (found) return found;
  }
  return null;
}

function findObjectById(ctx: Ctx, id: string): any {
  // Active objects always win; inactive LocalStorage trees are lookup-only fallback.
  return findObjectByIdInTree(ctx.objects || [], id)
    || findObjectByIdInTree(ctx.inactiveObjects || [], id);
}

function makeRuntimeId(prefix = "obj"): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function cloneObjectTreeWithNewIds(src: any, parentId: string | null): any {
  const clone = JSON.parse(JSON.stringify(src));
  function rewrite(node: any, pid: string | null) {
    node.id = makeRuntimeId("obj");
    node.parentId = pid;
    if (node.children && node.children.length > 0) {
      node.children.forEach((child: any) => rewrite(child, node.id));
    }
  }
  rewrite(clone, parentId);
  return clone;
}

function initRuntimeForObjectTree(obj: any, ctx: Ctx, rootVx = 0, rootVy = 0) {
  const ensureVel = (id: string, vx = 0, vy = 0) => {
    let vel = ctx.velocities.find((v: any) => v.id === id);
    if (!vel) {
      vel = { id, vx, vy, vrot: 0 };
      ctx.velocities.push(vel);
    } else {
      vel.vx = vx;
      vel.vy = vy;
      if (vel.vrot === undefined) vel.vrot = 0;
    }
  };
  const initOne = (node: any, isRoot: boolean) => {
    ensureVel(node.id, isRoot ? rootVx : 0, isRoot ? rootVy : 0);
    if (ctx.allLocals) {
      ctx.allLocals[node.id] = ctx.allLocals[node.id] || {};
      for (const comp of node.components || []) {
        if (comp.type === "script") {
          for (const lv of comp.localVars || []) {
            let val: any = lv.value;
            if (typeof val === "string") {
              if (val === "true" || val === "True") val = true;
              else if (val === "false" || val === "False") val = false;
              else if (!isNaN(Number(val)) && val.trim() !== "") val = Number(val);
            }
            ctx.allLocals[node.id][lv.name] = val;
          }
        }
      }
    }
    for (const child of node.children || []) initOne(child, false);
  };
  initOne(obj, true);
}

/**
 * RELATIVE REFS — "self" / "parent" / "grandparent" / "parent.parent" (NEW).
 * Resolve nama relativ dari object skrip semasa (ctx.objId).
 * Konsisten dengan gaya command lain (velocity_obj("player", vx=...)):
 * SEMUA command *_obj (dan rujukan nama dalam expression) terima nama relativ:
 *   "self"        → object skrip ini
 *   "parent"      → parent terus
 *   "grandparent" → 2 tingkat ke atas
 *   "parent.parent" / "self.parent.parent" → chain ke atas (any depth)
 * Bekerja dengan clone jugak — setiap clone resolve parent Masing-masing
 * (sebab resolve dari ctx.objId, bukan nama global). Kekal juga bentuk
 * attribute style self.parent untuk baca property (props, transform).
 * Returns array of matches, atau null kalau bukan relative name.
 */
function resolveRelativeRefs(ctx: Ctx, nameOrPath: string): any[] | null {
  if (!ctx?.objId) return null;
  const selfObj = findObjectById(ctx, ctx.objId);
  if (!selfObj) return null;
  const low = String(nameOrPath).trim().toLowerCase();
  const isRelChain = low === "self" || low === "parent" || low === "grandparent" ||
    (low.includes(".") && low.split(".").every((p) => p === "self" || p === "parent"));
  if (!isRelChain) return null;
  let cur: any = selfObj;
  if (low === "grandparent") {
    for (let i = 0; i < 2 && cur; i++) {
      cur = cur.parentId ? findObjectById(ctx, cur.parentId) : null;
    }
  } else if (low !== "self") {
    for (const p of low.split(".")) {
      if (p === "self") { cur = selfObj; continue; }
      cur = cur?.parentId ? findObjectById(ctx, cur.parentId) : null;
      if (!cur) return [];
    }
  }
  return [cur].filter(Boolean);
}

function findObjectByNameAll(ctx: Ctx, nameOrPath: string): any[] {
  if (!nameOrPath) return [];
  // CRASH SAFETY: guard against null/undefined ctx atau ctx.objects.
  // Sebelum ni, kalau ctx null → "Cannot read properties of null" crash.
  if (!ctx?.objects) return [];
  // Relative refs ("parent" dll) — sama macam findObjectByName, supaya
  // SET-mode commands (velocity_obj SET, destroy_obj) pun support relativ.
  const relRefs = resolveRelativeRefs(ctx, nameOrPath);
  if (relRefs) return relRefs;
  // Keep active results first. Inactive LocalStorage templates remain searchable,
  // but are never part of runtime event/physics/render iteration.
  const searchableObjects = [...(ctx.objects || []), ...(ctx.inactiveObjects || [])];
  const result: any[] = [];
  const traverseAll = (objs: any[], pred: (o: any) => boolean) => {
    for (const o of objs || []) {
      if (pred(o)) result.push(o);
      traverseAll(o.children || [], pred);
    }
  };
  if (nameOrPath.startsWith("#")) {
    const tag = nameOrPath.slice(1);
    traverseAll(searchableObjects, (o) => (o.tags || []).includes(tag));
    return result;
  }
  if (nameOrPath.startsWith(".")) {
    const layer = nameOrPath.slice(1);
    traverseAll(searchableObjects, (o) => (o.layer || "default") === layer || (o.groups || []).includes(layer));
    return result;
  }
  if (nameOrPath.includes(".")) {
    // Dot notation — path (parent.child.attr).
    // REVERTED: Sebelum ni saya "fix" supaya exact name match dulu, tapi itu
    // salah — dot notation memang patut jadi path lookup. Kalau user ada
    // object literally bernama "Node 1.left", itu salah naming — mereka
    // patut guna parent "Node 1" dengan child "left".
    const t = findObjectByName(ctx, nameOrPath);
    return t ? [t] : [];
  }
  // Plain name — search SEMUA objects recursive (root + nested child, any depth).
  // Sebelum ni hanya root → child dengan nama sama tak jumpa.
  const lower = nameOrPath.toLowerCase();
  function traverse(objs: any[]) {
    for (const o of objs) {
      if (o.name === nameOrPath || o.name.toLowerCase() === lower) {
        result.push(o);
      }
      if (o.children && o.children.length > 0) traverse(o.children);
    }
  }
  traverse(searchableObjects);
  return result;
}

function findObjectByName(ctx: Ctx, nameOrPath: string): any {
  if (!nameOrPath) return null;
  // CRASH SAFETY: guard against null/undefined ctx atau ctx.objects.
  if (!ctx?.objects) return null;
  if (nameOrPath.startsWith("#") || nameOrPath.startsWith(".")) {
    return findObjectByNameAll(ctx, nameOrPath)[0] || null;
  }

  // === RELATIVE REFS — "self" / "parent" / "grandparent" (NEW) ===
  // Lihat resolveRelativeRefs di atas untuk docs.
  const relRefs = resolveRelativeRefs(ctx, nameOrPath);
  if (relRefs) return relRefs[0] || null;

  const findFirstByNameRecursive = (objs: any[], name: string): any => {
    const lower = name.toLowerCase();
    for (const o of objs || []) {
      if (o.name === name || String(o.name || "").toLowerCase() === lower) return o;
      const found = findFirstByNameRecursive(o.children || [], name);
      if (found) return found;
    }
    return null;
  };

  // Dot notation = path notation (parent.child.attr).
  // REVERTED my wrong "fix" — dot IS supposed to be path lookup.
  // "Node 1.left" means: find object "Node 1", then access child "left".
  const parts = nameOrPath.split(".").filter(Boolean);
  if (parts.length === 0) return null;

  let current = findFirstByNameRecursive(ctx.objects, parts[0]);
  if (!current) current = findFirstByNameRecursive(ctx.inactiveObjects || [], parts[0]);
  if (!current) return null;

  for (let i = 1; i < parts.length; i++) {
    current = runtimeGetAttr(current, parts[i], ctx);
    if (!current) return null;
  }
  return current;
}

/**
 * Helper: flatten objects tree untuk iteration (include children recursively).
 * Returns flat array with world-space transform info.
 */
function flattenObjects(objects: any[]): any[] {
  const result: any[] = [];
  function traverse(obj: any, parentOffset: { x: number; y: number; rot: number } | null) {
    const worldX = parentOffset ? parentOffset.x + obj.transform.x : obj.transform.x;
    const worldY = parentOffset ? parentOffset.y + obj.transform.y : obj.transform.y;
    const worldRot = parentOffset ? parentOffset.rot + obj.transform.rot : obj.transform.rot;
    result.push({ ...obj, _worldX: worldX, _worldY: worldY, _worldRot: worldRot });
    if (obj.children) {
      for (const child of obj.children) {
        traverse(child, { x: worldX, y: worldY, rot: worldRot });
      }
    }
  }
  for (const obj of objects) traverse(obj, null);
  return result;
}

function normalizeKeyName(key: string): string {
  const k = String(key || "").toLowerCase();
  const aliases: Record<string, string> = {
    " ": "space",
    "spacebar": "space",
    "arrowleft": "left",
    "arrowright": "right",
    "arrowup": "up",
    "arrowdown": "down",
    "escape": "esc",
    "control": "ctrl",
  };
  return (aliases[k] || k).replace(/[^a-z0-9_]/g, "_");
}

function keyState(ctx: Ctx, key: string, kind: "down" | "pressed" | "released") {
  const k = normalizeKeyName(key);
  const mapName = kind === "down" ? "_keysDown" : kind === "pressed" ? "_keysPressed" : "_keysReleased";
  return !!(ctx.globals as any)[mapName]?.[k];
}

/**
 * Compute WORLD transform of an object by walking up its parent chain.
 * FIX (SPAWN POINT BUG): Used by runtimeCreateObject to get the correct
 * base position/rotation when spawning relative to a child object.
 *
 * Composition model: ADDITIVE (parent.x + child.x, parent.rot + child.rot).
 * This matches the engine's existing flattenWithWorldTransform in childUtils.ts
 * and the editor's preview rendering. (Note: this is a simplification — true
 * rigid-body transform composition would rotate the child's offset by the
 * parent's rotation. Since v2.0.2 the engine composes children ORBIT-style
 * (world = parent + R(parentRot)·local) everywhere — renderer, physics and
 * scripts share one semantics, so runtime == editor preview.)
 *
 * Cycle safety: track visited parentIds to prevent infinite loops if the
 * tree is malformed (circular parentId references).
 */
function getWorldTransform(obj: any, ctx?: Ctx): { x: number; y: number; rot: number } {
  if (!obj || !obj.transform) return { x: 0, y: 0, rot: 0 };
  const local = { x: obj.transform.x || 0, y: obj.transform.y || 0, rot: obj.transform.rot || 0 };
  if (!ctx) return { ...local }; // no context → return local (root-relative)
  // v2.0.2 ORBIT: world = parentWorld + R(parentWorldRot)·local — konsisten
  // dengan flattenWithWorldTransform (renderer) & flattenForCollision (physics).
  let currentId = obj.parentId;
  const visited = new Set<string>();
  while (currentId && !visited.has(currentId)) {
    visited.add(currentId);
    const parent = findObjectById(ctx, currentId);
    if (!parent || !parent.transform) break;
    const pw = getWorldTransform(parent, ctx);
    const w = composeChildWorld(pw.x, pw.y, pw.rot, local.x, local.y);
    local.x = w.x;
    local.y = w.y;
    local.rot = pw.rot + (obj.transform.rot || 0);
    currentId = parent.parentId;
  }
  return { x: local.x, y: local.y, rot: local.rot };
}

/**
 * Auto-measure a scroll object's content bounds from its children (raw
 * additive transforms). Grid children are laid out by cell, so measure their
 * cell extents instead when the container is a grid.
 */
function measureContentBounds(obj: any): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = 0, minY = 0, maxX = 0, maxY = 0;
  const walk = (o: any, ox: number, oy: number) => {
    const t = o.transform || {};
    const x = ox + Number(t.x || 0);
    const y = oy + Number(t.y || 0);
    const w = Math.abs(t.sX ?? 50) / 2;
    const h = Math.abs(t.sY ?? 50) / 2;
    minX = Math.min(minX, x - w); maxX = Math.max(maxX, x + w);
    minY = Math.min(minY, y - h); maxY = Math.max(maxY, y + h);

    // FIX (GRID IN SCROLL): grid children are laid out in cells, matching
    // flattenWithWorldTransform, not stacked at the grid's own position.
    const ownGrid = o.grid;
    if (ownGrid) {
      const columns = Math.max(1, Number(ownGrid.columns || 1));
      const cellW = Math.max(1, Number(ownGrid.cellW || 64));
      const cellH = Math.max(1, Number(ownGrid.cellH || 64));
      const gapX = Math.max(0, Number(ownGrid.gapX || 0));
      const gapY = Math.max(0, Number(ownGrid.gapY || 0));
      const gridW = columns * cellW + (columns - 1) * gapX;
      const alignX = ownGrid.align === "center" ? -gridW / 2 : -Math.abs(Number(t.sX || 0)) / 2;
      (o.children || []).forEach((c: any, ci: number) => {
        const col = ci % columns;
        const row = Math.floor(ci / columns);
        walk(c, x + alignX + col * (cellW + gapX) + cellW / 2,
                y - Math.abs(Number(t.sY || 0)) / 2 + row * (cellH + gapY) + cellH / 2);
      });
    } else {
      (o.children || []).forEach((c: any) => walk(c, x, y));
    }
  };
  (obj.children || []).forEach((c: any) => walk(c, 0, 0));
  return { minX, minY, maxX, maxY };
}

/** Clamp a scroll offset to [0, maxScroll] along one axis. */
function clampScroll(obj: any, axis: "x" | "y", value: number, ctx?: Ctx): number {
  void ctx;
  const sc = (obj as any).scroll || {};
  const viewport = Math.abs(Number(obj.transform?.[axis === "x" ? "sX" : "sY"] ?? 0));
  let content = Number(axis === "x" ? sc.contentW : sc.contentH);
  if (!content || content <= 0) {
    const b = measureContentBounds(obj);
    content = axis === "x" ? b.maxX - b.minX : b.maxY - b.minY;
  }
  const maxScroll = Math.max(0, content - viewport);
  return Math.max(0, Math.min(maxScroll, value));
}

function runtimeCreateObject(ctx: Ctx, args: any[], kwargs: Record<string, any>): any {
  const tplName = String(args[0] || "");
  const tpl = findObjectByName(ctx, tplName);
  if (!tpl) return null;

  const parentName = kwargs.parent !== undefined ? String(kwargs.parent || "") : "";
  const parent = parentName ? findObjectByName(ctx, parentName) : null;
  const clone = cloneObjectTreeWithNewIds(tpl, parent ? parent.id : null);

  const relName = kwargs.relative_to !== undefined ? String(kwargs.relative_to || "") : "";
  const rel = relName ? findObjectByName(ctx, relName) : null;
  // FIX (SPAWN POINT BUG): Previously this read `rel.transform.x/y/rot` directly,
  // which are LOCAL coordinates relative to rel's parent. When `rel` is a child
  // object (e.g. "muzzle" attached to a rotated "player"), the spawn position
  // and direction were wrong because the parent's offset & rotation were not
  // accounted for.
  //
  // Now: compute rel's WORLD transform by walking up its parent chain
  // (additive composition — matches the engine's flattenWithWorldTransform
  // behavior in childUtils.ts). Then use world coordinates as the base.
  // If `parent` is also specified, convert the world position back to
  // parent's local frame so the spawned clone is correctly positioned
  // relative to its new parent.
  const relWorld = rel ? getWorldTransform(rel, ctx) : null;
  const parentWorld = parent ? getWorldTransform(parent, ctx) : null;
  const baseX = relWorld ? relWorld.x : clone.transform.x;
  const baseY = relWorld ? relWorld.y : clone.transform.y;
  const rotDeg = relWorld ? (relWorld.rot || 0) : (clone.transform.rot || 0);
  const rot = rotDeg * Math.PI / 180;
  const offX = Number(kwargs.offset_x ?? 0);
  const offY = Number(kwargs.offset_y ?? 0);
  const forward = Number(kwargs.forward ?? 0);
  const side = Number(kwargs.side ?? 0);
  const local = kwargs.local !== false;
  let dx = offX + forward;
  let dy = offY + side;
  if (local && rel) {
    const localX = offX + Math.cos(rot) * forward + Math.cos(rot + Math.PI / 2) * side;
    const localY = offY + Math.sin(rot) * forward + Math.sin(rot + Math.PI / 2) * side;
    dx = localX;
    dy = localY;
  }

  // Compute desired WORLD position of the clone.
  // - If `kwargs.x/y` given: treated as local-to-parent (if parent) or world (if no parent).
  //   So if parent is specified, kwargs.x is local → world = parentWorld.x + kwargs.x.
  //   If no parent, kwargs.x is world directly.
  // - Else if `rel` given: world = relWorld + offset (dx, dy).
  // - Else: use clone's own transform (already local or world appropriately).
  let worldX: number;
  let worldY: number;
  let worldRot: number;
  if (kwargs.x !== undefined || kwargs.y !== undefined) {
    // v2.0.2 ORBIT: kwargs.x/y adalah LOCAL kepada parent → world =
    // parentWorld + R(parentRot)·(lx, ly), bukan tambahan linear lagi.
    // Axis yang tiada kwargs guna local transform clone sendiri.
    const lx = kwargs.x !== undefined ? Number(kwargs.x) : clone.transform.x;
    const ly = kwargs.y !== undefined ? Number(kwargs.y) : clone.transform.y;
    const cw = parentWorld
      ? composeChildWorld(parentWorld.x, parentWorld.y, parentWorld.rot, lx, ly)
      : { x: lx, y: ly };
    worldX = cw.x;
    worldY = cw.y;
  } else if (rel) {
    worldX = baseX + dx;
    worldY = baseY + dy;
  } else {
    worldX = clone.transform.x;
    worldY = clone.transform.y;
  }
  if (kwargs.rot !== undefined) {
    worldRot = parentWorld ? parentWorld.rot + Number(kwargs.rot) : Number(kwargs.rot);
  } else if (kwargs.inherit_rot && rel) {
    worldRot = rotDeg;
  } else {
    worldRot = parentWorld ? parentWorld.rot + (clone.transform.rot || 0) : (clone.transform.rot || 0);
  }

  // Now convert world → clone's local frame.
  // - If parent specified: clone is a child of parent → local = world - parentWorld.
  // - If no parent: clone is a root object → local = world.
  if (parent && parentWorld) {
    // v2.0.2 ORBIT inverse: local = R(−parentRot)·(world − parent).
    const lw = childLocalFromWorld(worldX, worldY, parentWorld.x, parentWorld.y, parentWorld.rot);
    clone.transform.x = lw.x;
    clone.transform.y = lw.y;
    clone.transform.rot = worldRot - parentWorld.rot;
  } else {
    clone.transform.x = worldX;
    clone.transform.y = worldY;
    clone.transform.rot = worldRot;
  }
  if (kwargs.sX !== undefined) clone.transform.sX = Number(kwargs.sX);
  if (kwargs.sY !== undefined) clone.transform.sY = Number(kwargs.sY);
  if (kwargs.rot !== undefined) clone.transform.rot = Number(kwargs.rot);
  if (kwargs.opacity !== undefined) clone.transform.opacity = Number(kwargs.opacity);
  if (kwargs.name !== undefined) clone.name = String(kwargs.name);
  if (kwargs.layer !== undefined) clone.layer = String(kwargs.layer || "default");
  if (kwargs.tags !== undefined) clone.tags = Array.isArray(kwargs.tags) ? kwargs.tags.map(String) : [String(kwargs.tags)];
  if (kwargs.props !== undefined && kwargs.props && typeof kwargs.props === "object") clone.props = JSON.parse(JSON.stringify(kwargs.props));

  if (parent) {
    parent.children = parent.children || [];
    parent.children.push(clone);
  } else {
    ctx.objects.push(clone);
  }

  initRuntimeForObjectTree(clone, ctx, Number(kwargs.vx) || 0, Number(kwargs.vy) || 0);
  const setVrot = (node: any, isRoot: boolean) => {
    if (isRoot && kwargs.vrot !== undefined) {
      const vel = ctx.velocities.find((v: any) => v.id === node.id);
      if (vel) vel.vrot = Number(kwargs.vrot) || 0;
    }
    for (const c of node.children || []) setVrot(c, false);
  };
  setVrot(clone, true);

  const ids: string[] = [];
  const collectIds = (node: any) => {
    ids.push(node.id);
    for (const c of node.children || []) collectIds(c);
  };
  collectIds(clone);
  ctx.createdIds = ctx.createdIds || [];
  ctx.createdIds.push(...ids);
  ctx.globals._lastCreatedId = clone.id;
  return clone.id;
}

function findAnimationClip(ctx: Ctx, nameOrId: string): any {
  const key = String(nameOrId || "");
  return (ctx.animationClips || []).find((c: any) => c.id === key || c.name === key) || null;
}

function ensureAnimationComponent(target: any): any {
  if (!target) return null;
  target.components = target.components || [];
  let anim = target.components.find((c: any) => c.type === "animation");
  if (!anim) {
    anim = { type: "animation", id: makeRuntimeId("anim"), clipId: "", fps: 12, playing: false, loop: true, speed: 1 };
    target.components.push(anim);
  }
  if (!target.components.some((c: any) => c.type === "sprite")) {
    target.components.push({ type: "sprite", id: makeRuntimeId("sprite"), color: "#ffffff" });
  }
  return anim;
}

/**
 * Resolve "self" untuk perintah animasi (play_anim / stop_anim / is_anim_playing).
 *
 * FIX (USER): bila script dipasang sebagai script-only child (node Script
 * di bawah sprite), dulu play_anim() memasang animasi pada node script itu
 * sendiri — node tu tiada sprite, jadi tiada apa yang nampak (laporan:
 * "animation show pada script diri sendiri bukan pada parent").
 *
 * RULE v2 (USER: "ubah juga play animation bukan ke script diri sendiri,
 * sebab ia agak tak konsisten dengan velocity"):
 * BILA-BILA script melekat pada CHILD node (ada parentId), arahan animasi
 * self-context main pada PARENT — BUKAN pada node script itu sendiri.
 *
 * Kenapa diluaskan daripada script-only sahaja? Sebab redirect lama hanya
 * menangkap node yang komponennya 100% script. Node script yang turut
 * membawa komponen lain (contoh paling biasa: user ikut guide lama dan
 * attach komponen Animation pada node script, atau sprite+script child)
 * terlepas dari redirect → play_anim() main "pada script diri sendiri"
 * semula. "Script diri sendiri" memang bukan target animasi yang berguna —
 * node tu bukan benda yang user nampak di scene. Dengan rule ni, behavior
 * animasi selari dengan velocity pada script-only child (redirect execCall)
 * dan dengan falsafah engine: script bawah sesuatu bertindak atas owner.
 *
 * Root object (script pada object TIADA parent) tetap target DIRI SENDIRI —
 * itu kes biasa: script pada Player animate Player sendiri.
 *
 * Nak target diri sendiri secara eksplisit dari child script? Guna
 * play_anim_obj("self", "clip") — nama relativ "self" resolve ke object
 * script itu. Widget scripts (joystick/bar) yang guna `self.parent.X`
 * tak terjejas — mereka akses attribute secara eksplisit.
 */
function resolveAnimSelfTarget(ctx: Ctx): any {
  const self = findObjectById(ctx, ctx.objId || "");
  if (self && self.parentId) {
    const parent = findObjectById(ctx, self.parentId);
    if (parent) return parent;
  }
  return self;
}

function playAnimationOn(ctx: Ctx, target: any, clipName: string, kwargs: Record<string, any> = {}): boolean {
  if (!target) return false;
  const clip = findAnimationClip(ctx, clipName);
  if (!clip) {
    ctx.log(`Animation '${clipName}' not found`, "error");
    return false;
  }
  const anim = ensureAnimationComponent(target);
  if (!anim) return false;
  const restart = kwargs.restart === true || kwargs.restart === 1 || String(kwargs.restart) === "true";
  const same = anim.clipId === clip.id && anim.playing;
  if (same && !restart) return true;
  anim.clipId = clip.id;
  anim.fps = Number(kwargs.fps ?? clip.fps ?? anim.fps ?? 12);
  anim.loop = kwargs.loop !== undefined ? Boolean(kwargs.loop) : (clip.loop ?? true);
  anim.speed = Number(kwargs.speed ?? anim.speed ?? 1);
  anim.playing = true;
  anim._idx = 0;
  anim._lastTime = 0;
  anim._finished = false;
  anim._finishEventSent = false;
  const sprite = target.components.find((c: any) => c.type === "sprite");
  // Sprite-sheet clip: mula dengan url sheet + frame rect pertama
  // (sub-rect rujukan, bukan crop — 1 image untuk seluruh animasi).
  const sheetAsset = clip.sheetAssetId
    ? ctx.assets.find((a: any) => a.id === clip.sheetAssetId)
    : null;
  const sheetRects = Array.isArray(clip.sheetFrames) ? clip.sheetFrames.filter(Boolean) : [];
  if (sprite && sheetAsset?.url && sheetRects.length) {
    sprite.assetUrl = sheetAsset.url;
    sprite.frameRect = sheetRects[0];
  } else {
    if (sprite) sprite.frameRect = null;
    const firstAsset = ctx.assets.find((a: any) => a.id === clip.frameAssetIds?.[0]);
    if (sprite && firstAsset) sprite.assetUrl = firstAsset.url;
  }
  return true;
}

function stopAnimationOn(target: any): boolean {
  const anim = target?.components?.find((c: any) => c.type === "animation");
  if (!anim) return false;
  anim.playing = false;
  return true;
}

function isAnimationPlayingOn(target: any, clipName?: string, ctx?: Ctx): boolean {
  const anim = target?.components?.find((c: any) => c.type === "animation");
  if (!anim || !anim.playing) return false;
  if (!clipName) return true;
  const clip = ctx ? findAnimationClip(ctx, clipName) : null;
  return anim.clipId === clip?.id || anim.clipId === clipName;
}

function scriptCollisionBounds(obj: any, coll: any) {
  // Delegate to shared collision math (rotated AABB for box/polygon, square for circle).
  // Kept as wrapper so existing call sites keep working.
  return aabbBounds(obj, coll);
}

function scriptBoundsOverlap(a: any, b: any) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

function joystickStateFromTouch(
  ctx: Ctx,
  baseName: string,
  knobName: string,
  radius: number,
  deadzone = 0.1,
  outerRadius = 0,
  varName = "joy",
  reset = false,
) {
  const base = findObjectByName(ctx, baseName);
  const knob = findObjectByName(ctx, knobName);
  const safeRadius = Math.max(1, Number(radius || 1));
  const dz = Math.max(0, Math.min(0.95, Number(deadzone || 0)));
  const stopRadius = Math.max(0, Number(outerRadius || 0));

  if (!base) {
    return { x: 0, y: 0, val: 0, ang: 0, active: false };
  }

  if (reset) {
    if (knob) {
      if (knob.parentId || findObjectByName(ctx, `${baseName}.${knob.name}`)) {
        knob.transform.x = 0;
        knob.transform.y = 0;
      } else {
        knob.transform.x = base.transform.x;
        knob.transform.y = base.transform.y;
      }
    }
    const state = { x: 0, y: 0, val: 0, ang: 0, active: false };
    writeJoystickGlobals(ctx, varName, state);
    return state;
  }

  const useScreen = !!base.transform?.ui;
  const tx = useScreen
    ? (ctx.globals._lastTouchScreenX ?? ctx.globals.last_touch_screen_x ?? 0)
    : (ctx.globals._lastTouchX ?? ctx.globals.last_touch_x ?? 0);
  const ty = useScreen
    ? (ctx.globals._lastTouchScreenY ?? ctx.globals.last_touch_screen_y ?? 0)
    : (ctx.globals._lastTouchY ?? ctx.globals.last_touch_y ?? 0);

  const dx = tx - (base.transform?.x || 0);
  const dy = ty - (base.transform?.y || 0);
  const dist = Math.hypot(dx, dy);
  const angRad = Math.atan2(dy, dx);
  const ang = angRad * 180 / Math.PI;
  const ux = dist > 0 ? dx / dist : 0;
  const uy = dist > 0 ? dy / dist : 0;
  const visualDist = Math.min(dist, safeRadius);
  const knobX = ux * visualDist;
  const knobY = uy * visualDist;

  let val = Math.min(dist / safeRadius, 1);
  if (val < dz) val = 0;
  else val = (val - dz) / (1 - dz);
  if (stopRadius > 0 && dist > stopRadius) val = 0;

  const state = {
    x: ux * val,
    y: uy * val,
    raw_x: dx,
    raw_y: dy,
    knob_x: knobX,
    knob_y: knobY,
    val,
    ang,
    active: val > 0,
  };

  if (knob) {
    // If knob is child of base, local x/y is the offset. If root, world/screen position = base + offset.
    const isChild = knob.parentId === base.id || (base.children || []).some((c: any) => c.id === knob.id);
    knob.transform.x = isChild ? knobX : (base.transform.x + knobX);
    knob.transform.y = isChild ? knobY : (base.transform.y + knobY);
  }
  writeJoystickGlobals(ctx, varName, state);
  return state;
}

function writeJoystickGlobals(ctx: Ctx, varName: string, state: any) {
  const key = String(varName || "joy").replace(/[^a-zA-Z0-9_]/g, "_");
  ctx.globals[`${key}_x`] = state.x || 0;
  ctx.globals[`${key}_y`] = state.y || 0;
  ctx.globals[`${key}_val`] = state.val || 0;
  ctx.globals[`${key}_ang`] = state.ang || 0;
  ctx.globals[`${key}_active`] = !!state.active;
  ctx.globals[`${key}_knob_x`] = state.knob_x || 0;
  ctx.globals[`${key}_knob_y`] = state.knob_y || 0;
}

function isGroundedByName(ctx: Ctx, name?: string): boolean {
  const target = name ? findObjectByName(ctx, name) : findObjectById(ctx, ctx.objId || "");
  return !!target?._grounded;
}

function storagePrefix(ctx: Ctx): string {
  return ctx.storagePrefix || "applet-game:default:";
}

/** Read a namespaced save and migrate legacy `game_` / `ais_game_` keys once. */
function readPersistentStorage(ctx: Ctx, key: string): string | null {
  const scopedKey = `${storagePrefix(ctx)}${key}`;
  const scoped = localStorage.getItem(scopedKey);
  if (scoped !== null) return scoped;
  const legacy = localStorage.getItem(`game_${key}`) ?? localStorage.getItem(`ais_game_${key}`);
  if (legacy !== null) {
    try { localStorage.setItem(scopedKey, legacy); } catch {}
  }
  return legacy;
}

/**
 * Wrapper that runs execCall and captures the return value.
 * Used by evalAst when getter functions (velocity_obj, position_obj, etc.)
 * are called as expressions (RHS of assignment).
 */
function execCallAndReturn(call: Extract<Expr, { kind: "call" }>, ctx: Ctx, args: any[], kwargs: Record<string, any>): any {
  return execCall(call, ctx, args, kwargs);
}

function evalCallArgument(callName: string, index: number, arg: Expr, ctx: Ctx): any {
  // Ad types are enum-like literals, not game variables. Preserve the
  // unquoted shorthand in both expression and statement execution paths.
  if (
    callName === "play_ad" && index === 0 && arg.kind === "var" && arg.scope === "auto" &&
    (arg.name.toLowerCase() === "banner" || arg.name.toLowerCase() === "interstitial")
  ) {
    return arg.name.toLowerCase();
  }
  return evalAst(arg, ctx);
}

function execCall(call: Extract<Expr, { kind: "call" }>, ctx: Ctx, preEvalArgs?: any[], preEvalKwargs?: Record<string, any>): any {
  const name = call.name;
  // Support pre-evaluated args (from bytecode VM) — skip AST evaluation.
  const args = preEvalArgs !== undefined ? preEvalArgs : call.args.map((arg, index) =>
    evalCallArgument(name, index, arg, ctx),
  );
  const kwargs: Record<string, any> = preEvalKwargs !== undefined ? preEvalKwargs : (() => {
    const kw: Record<string, any> = {};
    for (const k in call.kwargs) kw[k] = evalAst(call.kwargs[k], ctx);
    return kw;
  })();

  // === SCRIPT-ONLY CHILD REDIRECT (CRITICAL FIX) ===
  // Bila user tambah "Script Object" dari editor (createScriptObject),
  // ia cipta ROOT/CHILD OBJECT baru dengan hanya component script (tiada
  // sprite/rigidbody/collision). User expect script ni "attached" kepada
  // parent, jadi `velocity(vx=200)` patut gerakkan parent, bukan script-only
  // child yang tak ada visual. Tanpa redirect ni:
  //   - velocity(vx=200) gerakkan invisible script-only child → user nampak
  //     "tak bergerak" padahal bergerak tapi tak nampak
  //   - on collision_enter(...) fires on script-only child (yang tak ada
  //     collision component) → tak pernah detect
  //   - get_position_x() returns script-only child's (0,0) → salah
  //
  // Fix: kalau obj adalah script-only child (ada parentId DAN semua components
  // adalah script), locally redirect `obj` kepada PARENT untuk self-context
  // API calls (velocity, position, scale, rotation, opacity, color, text,
  // transform, get_position_x, get_velocity_x, dll.).
  //
  // CRITICAL: kita TIDAK mutate ctx.objId — supaya `self` keyword (PUSH_SELF
  // in bytecode) masih rujuk kepada script-only child sendiri. Ini penting
  // untuk widget scripts yang baca `self.props.hp` — props disimpan pada
  // script-only child, bukan parent.
  //
  // CRITICAL: GUNAKAN findObjectById (RECURSIVE tree walk) supaya nested
  // children (e.g. objek_jatuh di bawah Node 1) boleh dijumpai. Sebelum ni
  // ctx.objects.find() cuma check ROOT objects — bila ctx.objId adalah nested
  // child, find return undefined → semua self-context APIs silent fail.
  let obj = findObjectById(ctx, ctx.objId || "");
  if (obj && isScriptOnlyObject(obj) && obj.parentId) {
    const parent = findObjectByIdInTree(ctx.objects || [], obj.parentId);
    if (parent) {
      obj = parent;
    }
  }

  // === POSTFIX PSEUDO-CALLS — shared with the tree-walker (evalAst). ===
  // FIX (BYTECODE PARITY BUG — critical): the bytecode VM delegates EVERY
  // CALL_BUILTIN here. Without this block, `arr.append(x)`, `dict.get(k)`,
  // `s.upper()`, and slices `arr[0:2]` silently returned undefined in
  // bytecode mode (editor preview + exported games).
  const pseudo = execPostfixPseudoCall(name, args, kwargs, ctx);
  if (pseudo.handled) return pseudo.value;

  // User-defined function call as statement
  if (ctx.functions[name]) {
    return evalAst(call, ctx);
  }

  switch (name) {
    case "get_resolution_mode": {
      return ctx.globals.resolution_mode === "portrait" ? "portrait" : "landscape";
    }
    case "set_resolution_mode": {
      const requestedMode = String(args[0] ?? kwargs.mode ?? "").trim().toLowerCase();
      if (requestedMode !== "landscape" && requestedMode !== "portrait") {
        ctx.log?.('set_resolution_mode expects "landscape" or "portrait"', "error");
        return false;
      }
      if (!ctx.setResolutionMode) {
        ctx.log?.("set_resolution_mode is not supported by this runtime", "error");
        return false;
      }
      const applied = ctx.setResolutionMode(requestedMode);
      if (applied === false) return false;
      ctx.globals.resolution_mode = requestedMode;
      return true;
    }
    case "set_var": {
      const varName = String(args[0]);
      const val = args[1];
      ctx.globals[varName] = val;
      return;
    }
    case "set_local": {
      const varName = String(args[0]);
      const val = args[1];
      ctx.locals[varName] = val;
      return;
    }
    // ============================================================
    // set() — Dynamic property setter (Roblox/Lua style).
    //
    // Cara guna:
    //   p = node.enemy.collision       # p = reference ke collision component
    //   set(p, "box", width=50, height=80)   # set type + multiple props
    //   set(p, width=100)                    # set satu prop saja
    //   set(node.enemy.transform, x=100, y=200, rot=45)
    //
    // Argumen pertama = reference ke object/component/transform.
    // Argumen kedua (optional) = type/string (untuk component, set type).
    // Kwargs selepas itu = properties lain yang nak di-set.
    // ============================================================
    case "set": {
      if (args.length === 0) return;
      const target = args[0];
      if (target == null || typeof target !== "object") return;

      // Kalau ada argumen kedua (string), treat sebagai "type" atau "collisionType"
      if (args.length >= 2 && typeof args[1] === "string") {
        const typeVal = args[1];
        if ("type" in target && "collisionType" in target) {
          // Collision component
          target.collisionType = typeVal;
        } else if ("bodyType" in target) {
          // Rigidbody
          target.bodyType = typeVal;
        }
      }

      // Apply semua kwargs
      for (const key in kwargs) {
        if (key === "type" || key === "collisionType") {
          if ("collisionType" in target) target.collisionType = kwargs[key];
        } else {
          target[key] = kwargs[key];
        }
      }
      return;
    }
    // ============================================================
    // get() — Dynamic property getter (Roblox/Lua style).
    //
    // Cara guna:
    //   p = node.enemy.collision
    //   w = get(p, "width")            # dapatkan width
    //   x = get(node.enemy.transform, "x")
    // ============================================================
    case "get": {
      if (args.length === 0) return undefined;
      const target = args[0];
      if (target == null) return undefined;
      if (args.length < 2) return target;
      const key = String(args[1]);
      return target[key];
    }
    // ============================================================
    // DYNAMIC PROPERTY SETTERS — support dot notation, deep nesting.
    // User boleh set properties mana-mana object/component guna kod.
    // TIDAK akan rosak velocity/rigidbody — hanya modify object properties.
    // ============================================================

    // set_gravity("Node.player", 2) — set gravity pada rigidbody mana-mana object
    case "set_gravity": {
      const nameOrPath = String(args[0] || "");
      const gravity = Number(args[1]);
      const targets = findObjectByNameAll(ctx, nameOrPath);
      for (const target of targets) {
        let rb = target.components?.find((c: any) => c.type === "rigidbody");
        if (rb) {
          rb.gravity = gravity;
        }
      }
      return;
    }

    // === RIGIDBODY PHYSICS API ===
    // set_rigidbody — configure mass, freeze rotation, restitution.
    //   set_rigidbody("player", mass=2, freezeRotation=False, restitution=0.5)
    case "set_rigidbody": {
      // set_rigidbody("player", mass=1, restitution=0.5, freezeRotation=True)
      // set_rigidbody(mass=1)         → SET on SELF (NEW)
      const nameOrPath = String(args[0] || "");
      // If first positional arg is missing OR doesn't match any object, default to self.
      const hasNamedTarget = nameOrPath !== "" && findObjectByNameAll(ctx, nameOrPath).length > 0;
      const targets = hasNamedTarget
        ? findObjectByNameAll(ctx, nameOrPath)
        : (obj ? [obj] : []);
      for (const target of targets) {
        let rb = target.components?.find((c: any) => c.type === "rigidbody");
        if (!rb) {
          // Auto-create rigidbody if missing.
          rb = {
            id: `rb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
            type: "rigidbody",
            gravity: 1,
            bodyType: "dynamic",
            sensorType: "solid",
          };
          target.components = [...(target.components || []), rb];
        }
        if (kwargs.mass             !== undefined) rb.mass             = Number(kwargs.mass);
        if (kwargs.restitution      !== undefined) rb.restitution      = Number(kwargs.restitution);
        if (kwargs.freezeRotation   !== undefined) rb.freezeRotation   = Boolean(kwargs.freezeRotation);
      }
      return;
    }

    // apply_torque — apply rotational force to a rigidbody.
    //   apply_torque("player", 100)  → spin clockwise (positive torque)
    //   apply_torque("player", -100) → spin counter-clockwise
    //   apply_torque(100)            → apply to SELF (NEW)
    // Computed as: Δvrot = torque / inertia × dt
    // Inertia is auto-computed from mass + collision shape.
    case "apply_torque": {
      // Detect self-mode: when only ONE numeric arg is given, OR when first arg is missing.
      let nameOrPath: string;
      let torque: number;
      if (args.length >= 1 && typeof args[0] === "number") {
        // apply_torque(100) → self
        nameOrPath = "";
        torque = Number(args[0] || 0);
      } else {
        nameOrPath = String(args[0] || "");
        torque = Number(args[1] || 0);
      }
      const hasNamedTarget = nameOrPath !== "" && findObjectByNameAll(ctx, nameOrPath).length > 0;
      const targets = hasNamedTarget
        ? findObjectByNameAll(ctx, nameOrPath)
        : (obj ? [obj] : []);
      for (const target of targets) {
        const rb = target.components?.find((c: any) => c.type === "rigidbody");
        if (!rb || rb.bodyType !== "dynamic") continue;
        if (rb.freezeRotation) continue;  // skip when rotation is frozen
        // Find collision component to compute inertia.
        const coll = target.components?.find((c: any) => c.type === "collision");
        // Compute inertia: I = mass × (w² + h²) / 12
        const mass = Math.max(0.01, Number(rb.mass ?? 1));
        const w = Math.max(5, Number(coll?.width ?? 50));
        const h = Math.max(5, Number(coll?.height ?? w));
        const inertia = Math.max(0.01, mass * (w * w + h * h) / 12);
        // Torque is an acceleration: integrate it with the ACTUAL frame delta.
        // A hard-coded 1/60 made torque 1.5× too weak at 40 fps and 2.4× too
        // strong at 144 fps because this builtin runs once per event_tick.
        const rawDt = Number(ctx.globals?.delta);
        const dtApprox = Number.isFinite(rawDt) && rawDt > 0
          ? Math.min(rawDt, 1 / 15)
          : 1 / 60;
        let vel = ctx.velocities.find((v: any) => v.id === target.id);
        if (!vel) {
          vel = { id: target.id, vx: 0, vy: 0, vrot: 0 };
          ctx.velocities.push(vel);
        }
        vel.vrot = (vel.vrot || 0) + (torque / inertia) * dtApprox;
      }
      return;
    }

    // apply_force — apply linear force, optionally off-center untuk generate torque.
    //   apply_force("player", fx=100, fy=0)
    //   apply_force("player", fx=0, fy=-500, offset_x=20, offset_y=0)
    //   apply_force(fx=100, fy=0)      → apply to SELF (NEW)
    // Torque computed as: τ = offset_x × F_y - offset_y × F_x
    //   (cross product dalam 2D)
    case "apply_force": {
      // Detect self-mode: when first arg is missing OR doesn't match any object, default to self.
      const nameOrPath = String(args[0] || "");
      const fx = Number(kwargs.fx ?? kwargs.force_x ?? 0);
      const fy = Number(kwargs.fy ?? kwargs.force_y ?? 0);
      const offsetX = Number(kwargs.offset_x ?? kwargs.offsetX ?? 0);
      const offsetY = Number(kwargs.offset_y ?? kwargs.offsetY ?? 0);
      const hasNamedTarget = nameOrPath !== "" && findObjectByNameAll(ctx, nameOrPath).length > 0;
      const targets = hasNamedTarget
        ? findObjectByNameAll(ctx, nameOrPath)
        : (obj ? [obj] : []);
      for (const target of targets) {
        const rb = target.components?.find((c: any) => c.type === "rigidbody");
        if (!rb || rb.bodyType !== "dynamic") continue;
        const mass = Math.max(0.01, Number(rb.mass ?? 1));
        let vel = ctx.velocities.find((v: any) => v.id === target.id);
        if (!vel) {
          vel = { id: target.id, vx: 0, vy: 0, vrot: 0 };
          ctx.velocities.push(vel);
        }
        // Linear: Δv = F / m × dt. Use the measured simulation delta rather
        // than assuming 60 calls/second; this keeps force frame-rate independent.
        const rawDt = Number(ctx.globals?.delta);
        const dtApprox = Number.isFinite(rawDt) && rawDt > 0
          ? Math.min(rawDt, 1 / 15)
          : 1 / 60;
        vel.vx += (fx / mass) * dtApprox;
        vel.vy += (fy / mass) * dtApprox;
        // Torque: τ = r × F = offset_x × F_y - offset_y × F_x (2D cross product)
        // When offset = (0,0) → τ = 0 (force at center, no rotation).
        if (!rb.freezeRotation && (offsetX !== 0 || offsetY !== 0)) {
          const torque = offsetX * fy - offsetY * fx;
          if (torque !== 0) {
            const coll = target.components?.find((c: any) => c.type === "collision");
            const w = Math.max(5, Number(coll?.width ?? 50));
            const h = Math.max(5, Number(coll?.height ?? w));
            const inertia = Math.max(0.01, mass * (w * w + h * h) / 12);
            vel.vrot = (vel.vrot || 0) + (torque / inertia) * dtApprox;
          }
        }
      }
      return;
    }

    // wheel_joint — SISTEM TAYAR KERETA: sambung tayar ke badan kereta dengan
    // suspensi spring + pilihan motor (Box2D b2WheelJoint, macam WheelCollider
    // enjin-enjin lain). Sambungan dibina pada step fizik seterusnya.
    //   wheel_joint("tire_front", "car", axis_y=1, stiffness=4, damping=0.6)
    //   wheel_joint("car", ...)  → tayar = SELF (skrip pada objek tayar)
    case "wheel_joint": {
      const a0 = String(args[0] ?? "").trim();
      const a1 = String(args[1] ?? "").trim();
      const find0 = a0 ? findObjectByNameAll(ctx, a0) : [];
      const find1 = a1 ? findObjectByNameAll(ctx, a1) : [];
      let wheel: any = null;
      let chassis: any = null;
      if (find0.length > 0 && find1.length > 0) {
        // wheel_joint("tayar", "kereta")
        wheel = find0[0];
        chassis = find1[0];
      } else if (find0.length > 0) {
        // wheel_joint("kereta") → self ialah tayarnya
        wheel = obj;
        chassis = find0[0];
      } else {
        wheel = obj;
        chassis = find1[0] || null;
      }
      if (!wheel || !chassis) {
        reportError(ctx, 'wheel_joint: object not found — use wheel_joint("wheel_name", "car_name")');
        return;
      }
      if (wheel.id === chassis.id) {
        reportWarning(ctx, "wheel_joint: wheel and chassis cannot be the same object");
        return;
      }
      requestWheelJoint(wheel.id, chassis.id, {
        axisX: kwargs.axis_x !== undefined ? Number(kwargs.axis_x) : undefined,
        axisY: kwargs.axis_y !== undefined ? Number(kwargs.axis_y) : undefined,
        stiffness: kwargs.stiffness !== undefined ? Number(kwargs.stiffness) : undefined,
        damping: kwargs.damping !== undefined ? Number(kwargs.damping) : undefined,
        collide: kwargs.collide !== undefined ? Boolean(kwargs.collide) : undefined,
        travel: kwargs.travel !== undefined ? Number(kwargs.travel) : undefined,
        travelMin: kwargs.travel_min !== undefined ? Number(kwargs.travel_min) : undefined,
        travelMax: kwargs.travel_max !== undefined ? Number(kwargs.travel_max) : undefined,
        // v1.5.11 — Move X/Y: wheel_joint("tire", "car", move_x=False, move_y=True,
        //   travel_min=-4, travel_max=12, travel_min_x=-6, travel_max_x=6)
        moveX: kwargs.move_x !== undefined ? Boolean(kwargs.move_x) : undefined,
        moveY: kwargs.move_y !== undefined ? Boolean(kwargs.move_y) : undefined,
        travelMinX: kwargs.travel_min_x !== undefined ? Number(kwargs.travel_min_x) : undefined,
        travelMaxX: kwargs.travel_max_x !== undefined ? Number(kwargs.travel_max_x) : undefined,
      });
      return;
    }

    // set_wheel_motor — pacu tayar yang disambung dengan wheel_joint().
    //   set_wheel_motor(speed=200, max_torque=40)  → SELF (skrip pada tayar)
    //   set_wheel_motor("tire_front", speed=200, max_torque=40)
    //   set_wheel_motor(0, 0)  → bebas (coast)
    // speed = KELAJUAN TANAH SASARAN px/s (positif → kanan); radius roda
    // diambil daripada bentuk fizik tayar sendiri. max_torque = N·m terus.
    case "set_wheel_motor": {
      let wheelTarget: any = obj;
      const a0 = args[0];
      if (typeof a0 === "string" && a0.trim()) {
        const found = findObjectByNameAll(ctx, a0.trim());
        if (found.length > 0) wheelTarget = found[0];
      }
      const speed = kwargs.speed !== undefined
        ? Number(kwargs.speed)
        : (typeof a0 === "number" ? a0 : undefined);
      const maxTorque = kwargs.max_torque !== undefined
        ? Number(kwargs.max_torque)
        : (typeof args[1] === "number" ? args[1] : undefined);
      if (!wheelTarget || !setWheelJointMotor(wheelTarget.id, speed, maxTorque)) {
        reportWarning(ctx, `set_wheel_motor: no wheel_joint on "${wheelTarget?.name || "object"}" — call wheel_joint("wheel_name", "car_name") first`);
      }
      return;
    }

    // set_wheel_limits — kawal RUNTIME had luncur suspensi min/max (px
    // sepanjang paksi). Perlu wheel_joint() dahulu (sama seperti
    // set_wheel_motor).
    //   set_wheel_limits(min=-4, max=12)              → SELF (skrip pada tayar)
    //   set_wheel_limits("tire_front", min=-4, max=12)
    case "set_wheel_limits": {
      let wheelTarget: any = obj;
      const a0 = args[0];
      if (typeof a0 === "string" && a0.trim()) {
        const found = findObjectByNameAll(ctx, a0.trim());
        if (found.length > 0) wheelTarget = found[0];
      }
      const minV = kwargs.min !== undefined ? Number(kwargs.min) : (typeof args[1] === "number" ? args[1] : undefined);
      const maxV = kwargs.max !== undefined ? Number(kwargs.max) : (typeof args[2] === "number" ? args[2] : undefined);
      // v1.5.11: min_x / max_x = had paksi X (bila Move X ON).
      const minXV = kwargs.min_x !== undefined ? Number(kwargs.min_x) : undefined;
      const maxXV = kwargs.max_x !== undefined ? Number(kwargs.max_x) : undefined;
      if (!wheelTarget || !setWheelJointLimits(wheelTarget.id, minV, maxV, minXV, maxXV)) {
        reportWarning(ctx, `set_wheel_limits: no wheel_joint on "${wheelTarget?.name || "object"}" — call wheel_joint("wheel_name", "car_name") first`);
      }
      return;
    }

    // set_stretch("Node.player.sprite", true) — toggle stretch image
    // Path format: "object_name" atau "object.component" atau "object.object.component"
    // set_stretch(true)                 → SET on SELF (NEW)
    case "set_stretch": {
      let nameOrPath: string;
      let stretch: boolean;
      if (args.length >= 1 && typeof args[0] === "boolean") {
        // set_stretch(true) → self
        nameOrPath = "";
        stretch = Boolean(args[0]);
      } else {
        nameOrPath = String(args[0] || "");
        stretch = Boolean(args[1]);
      }
      const hasNamedTarget = nameOrPath !== "" && findObjectByNameAll(ctx, nameOrPath).length > 0;
      const targets = hasNamedTarget
        ? findObjectByNameAll(ctx, nameOrPath)
        : (obj ? [obj] : []);
      for (const target of targets) {
        const sprite = target.components?.find((c: any) => c.type === "sprite");
        if (sprite) sprite.stretch = stretch;
      }
      return;
    }

    // set_collision("Node.player", "box", width=50, height=50)
    // set_collision("box", width=50, height=50)   → SET on SELF (NEW)
    // set_collision(width=50, height=50)          → SET on SELF with default type "box" (NEW)
    case "set_collision": {
      const knownCollTypes = new Set(["box", "circle", "polygon", "rect", "square"]);
      let nameOrPath: string;
      let collType: string;
      // Disambiguate: if first arg is a known collision type AND no object
      // with that name exists, treat as self-set with that type.
      const arg0Str = String(args[0] || "");
      if (arg0Str && knownCollTypes.has(arg0Str.toLowerCase()) &&
          findObjectByNameAll(ctx, arg0Str).length === 0) {
        // set_collision("box", width=50) → self with type "box"
        nameOrPath = "";
        collType = arg0Str;
      } else {
        nameOrPath = arg0Str;
        collType = String(args[1] || "box");
      }
      const width = kwargs.width !== undefined ? Number(kwargs.width) : undefined;
      const height = kwargs.height !== undefined ? Number(kwargs.height) : undefined;
      const offsetX = kwargs.offsetX !== undefined ? Number(kwargs.offsetX) : undefined;
      const offsetY = kwargs.offsetY !== undefined ? Number(kwargs.offsetY) : undefined;
      const hasNamedTarget = nameOrPath !== "" && findObjectByNameAll(ctx, nameOrPath).length > 0;
      const targets = hasNamedTarget
        ? findObjectByNameAll(ctx, nameOrPath)
        : (obj ? [obj] : []);
      for (const target of targets) {
        let coll = target.components?.find((c: any) => c.type === "collision");
        if (!coll) {
          // Auto-create collision component kalau tak wujud
          coll = {
            type: "collision",
            id: `coll_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
            collisionType: collType,
            offsetX: 0,
            offsetY: 0,
            width: width || Math.abs(target.transform?.sX || 50),
            height: height || Math.abs(target.transform?.sY || 50),
            points: [],
          };
          target.components = [...(target.components || []), coll];
        } else {
          if (collType) coll.collisionType = collType;
          if (width !== undefined) coll.width = width;
          if (height !== undefined) coll.height = height;
          if (offsetX !== undefined) coll.offsetX = offsetX;
          if (offsetY !== undefined) coll.offsetY = offsetY;
        }
      }
      return;
    }

    // set_collision_layer("Node.player", layer=1, mask=3) — COLLISION
    // LAYER/MASK runtime (v1.5.9, pola Godot). layer = nombor lapisan 1–32
    // objek BERADA; mask = bitmask lapisan yang DILANGGAR (3 = layer 1+2,
    // 65535 = semua). Berkesan untuk box / circle / polygon. Boleh juga
    // set satu sahaja: set_collision_layer("player", layer=2).
    //   set_collision_layer(layer=2, mask=65535)  → SELF
    case "set_collision_layer": {
      let nameOrPath: string = "";
      const a0 = args[0];
      if (typeof a0 === "string" && a0.trim()) nameOrPath = a0.trim();
      const layerV = kwargs.layer !== undefined ? Number(kwargs.layer) : undefined;
      const maskV = kwargs.mask !== undefined ? Number(kwargs.mask) : undefined;
      if (layerV === undefined && maskV === undefined) {
        reportWarning(ctx, "set_collision_layer: nothing to set — use layer= and/or mask= (e.g. set_collision_layer(\"player\", layer=1, mask=3))");
        return;
      }
      if (layerV !== undefined && (layerV < 1 || layerV > 32 || Math.round(layerV) !== layerV)) {
        reportWarning(ctx, `set_collision_layer: layer must be a whole number 1-32 (got ${layerV})`);
        return;
      }
      if (maskV !== undefined && (maskV < 0 || maskV > 65535)) {
        reportWarning(ctx, `set_collision_layer: mask must be 0-65535 (sum of 2^(layer-1); got ${maskV})`);
        return;
      }
      const hasNamedTarget = nameOrPath !== "" && findObjectByNameAll(ctx, nameOrPath).length > 0;
      const targets = hasNamedTarget
        ? findObjectByNameAll(ctx, nameOrPath)
        : (obj ? [obj] : []);
      if (targets.length === 0) {
        reportError(ctx, `set_collision_layer: object not found — use set_collision_layer("object_name", layer=1, mask=3)`);
        return;
      }
      for (const target of targets) {
        let coll = target.components?.find((c: any) => c.type === "collision");
        if (!coll) {
          // Auto-create collision component (pattern set_collision) supaya
          // objek tanpa collider pun boleh diberi layer sebelum langgar.
          coll = {
            type: "collision",
            id: `coll_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
            collisionType: "box",
            offsetX: 0,
            offsetY: 0,
            width: Math.abs(target.transform?.sX || 50),
            height: Math.abs(target.transform?.sY || 50),
            points: [],
          };
          target.components = [...(target.components || []), coll];
        }
        if (layerV !== undefined) coll.layer = Math.round(layerV);
        if (maskV !== undefined) coll.mask = Math.round(maskV);
      }
      return;
    }

    // set_property("Node.player", "transform.x", 100)
    // — set property mana-mana object menggunakan dot path.
    // Contoh: set_property("player", "transform.x", 100)
    //         set_property("player", "components.0.color", "#ff0000")
    //         set_property("player.sprite", "stretch", true)
    case "set_property": {
      const nameOrPath = String(args[0] || "");
      const propPath = String(args[1] || "");
      const value = args[2];
      const targets = findObjectByNameAll(ctx, nameOrPath);
      for (const target of targets) {
        // Traverse propPath: "transform.x" → target.transform.x = value
        const parts = propPath.split(".");
        let current: any = target;
        for (let i = 0; i < parts.length - 1; i++) {
          if (current[parts[i]] === undefined) current[parts[i]] = {};
          current = current[parts[i]];
        }
        if (parts.length > 0) {
          current[parts[parts.length - 1]] = value;
        }
      }
      return;
    }

    // get_property("Node.player", "transform.x") — get property mana-mana object.
    // Boleh juga guna expression: Node.player.transform.x (auto-resolved)
    case "get_property": {
      const nameOrPath = String(args[0] || "");
      const propPath = String(args[1] || "");
      const target = findObjectByName(ctx, nameOrPath);
      if (!target) return null;
      const parts = propPath.split(".");
      let current: any = target;
      for (const p of parts) {
        if (current === null || current === undefined) return null;
        current = current[p];
      }
      return current;
    }

    case "set_text": {
      if (!obj) return;
      const textComp = obj.components?.find((c: any) => c.type === "text");
      if (textComp) {
        textComp.text = String(args[0]);
        // A direct runtime write intentionally overrides an inspector i18 key.
        delete textComp.translationKey;
      }
      return;
    }
    case "set_text_obj": {
      // Set text on OTHER object(s) by name. SEMUA objek nama sama akan kena.
      const arg0 = args[0];
      const names: string[] = Array.isArray(arg0) ? arg0.map(String) : [String(arg0 || "")];
      const textVal = String(args[1] ?? "");
      for (const targetName of names) {
        const targets = findObjectByNameAll(ctx, targetName);
        for (const target of targets) {
          const textComp = target.components?.find((c: any) => c.type === "text");
          if (textComp) {
            textComp.text = textVal;
            delete textComp.translationKey;
          }
        }
      }
      return;
    }
    case "set_text_obj_by_id": {
      // Set text on OTHER object(s) by ID. ID unik.
      const arg0 = args[0];
      const ids: string[] = Array.isArray(arg0) ? arg0.map(String) : [String(arg0 || "")];
      const textVal = String(args[1] ?? "");
      for (const targetId of ids) {
        const target = findObjectById(ctx, targetId);
        if (!target) continue;
        const textComp = target.components?.find((c: any) => c.type === "text");
        if (textComp) {
          textComp.text = textVal;
          delete textComp.translationKey;
        }
      }
      return;
    }
    case "text_write":
    case "typewriter":
    case "typewriter_obj": {
      // Enhanced Godot/TMPro-style typewriter (v2.0.0):
      //   text_write("Hello [wave]World[/wave]!", cps=35, effect="fade_char", sound="blip")
      //   text_write("Dialog", "Hello!", cps=35, effect="pop", pause_punct=True)
      //   typewriter("Hello", 2.0, type="char"|"fade_char"|"pop"|"word"|"line"|"scramble"|"glitch"|"reverse"|"fade"|"erase")
      //   typewriter_obj("Dialog", "Hello", 2.0, ...)
      let targets: any[] = [];
      let fullText = "";
      let durationArg: number | undefined = undefined;

      let explicitTargetName = "";
      if (name === "typewriter_obj") {
        explicitTargetName = String(args[0] || "").trim();
        targets = explicitTargetName ? findObjectByNameAll(ctx, explicitTargetName) : [];
        fullText = String(args[1] ?? "");
        if (args[2] !== undefined) durationArg = Number(args[2]);
      } else if (name === "text_write") {
        // Two-string form: text_write("Dialog", "Hello...") targets that named object.
        // Single-string form: text_write("Hello...") types on SELF (ideal when
        // the script is attached directly to a child Text object).
        if (args.length >= 2 && typeof args[0] === "string" && typeof args[1] === "string") {
          explicitTargetName = args[0].trim();
          targets = explicitTargetName ? findObjectByNameAll(ctx, explicitTargetName) : [];
          fullText = args[1];
          if (args[2] !== undefined) durationArg = Number(args[2]);
        } else {
          targets = obj ? [obj] : [];
          fullText = String(args[0] ?? "");
          if (args[1] !== undefined) durationArg = Number(args[1]);
        }
      } else {
        targets = obj ? [obj] : [];
        fullText = String(args[0] ?? "");
        if (args[1] !== undefined) durationArg = Number(args[1]);
      }
      // Common beginner workflow: attach this script to a CHILD Text object,
      // then paste the guide's text_write("Dialog", ...) sample without renaming
      // the object to exactly "Dialog". Do not fail silently — if the explicit
      // name is not found, fall back to SELF when it has Text. The script host
      // then types into its own Text component and gives a clear warning.
      const selfHasText = !!obj?.components?.some((c: any) => c.type === "text");
      const targetsHaveText = targets.some((target: any) => target.components?.some((c: any) => c.type === "text"));
      if ((!targets.length || !targetsHaveText) && selfHasText) {
        // A child Text script is the natural beginner setup. If the example's
        // placeholder target name ("Dialog") does not exactly match the
        // Hierarchy object name, write to SELF instead of silently doing nothing.
        if (explicitTargetName) {
          reportWarning(ctx, `text_write: target "${explicitTargetName}" was not found or has no Text component; writing to this object's Text component instead. Use text_write("message", ...) for self, or pass the exact Text object name.`);
        }
        targets = [obj];
      } else if (!targets.length) {
        reportWarning(ctx, `${name}: no Text target found. Use text_write("message", ...) on a Text object, or pass the exact Text object name.`);
        return;
      }

      const rawType = String(kwargs.effect ?? kwargs.type ?? kwargs.mode ?? "char").toLowerCase().trim();
      const validTypes = new Set(["char", "fade_char", "pop", "word", "line", "scramble", "glitch", "reverse", "fade", "erase"]);
      const twType = validTypes.has(rawType) ? rawType : "char";

      const cps = kwargs.cps !== undefined ? Math.max(1, Number(kwargs.cps)) : (name === "text_write" && durationArg === undefined && kwargs.duration === undefined ? 35 : 0);
      const duration = Math.max(0.05, Number(kwargs.duration ?? durationArg ?? 1));
      const durationMs = duration * 1000;
      const plainLen = Math.max(1, parseRichText(fullText, true).chars.length);
      const interval = cps > 0 ? (1000 / cps) : (durationMs / plainLen);
      const now = performance.now();
      const startDelay = Math.max(0, Number(kwargs.start_delay ?? 0)) * 1000;
      const blink = Math.max(0, Number(kwargs.blink ?? 0.5));
      const defaultCursor = (twType === "fade" || twType === "scramble" || twType === "fade_char" || twType === "pop") ? "" : "|";
      const cursor = kwargs.cursor !== undefined ? String(kwargs.cursor) : defaultCursor;
      const onComplete = kwargs.on_complete !== undefined ? String(kwargs.on_complete) : "";
      const pausePunct = kwargs.pause_punct !== undefined ? Boolean(kwargs.pause_punct) : false;
      const loop = kwargs.loop !== undefined ? Boolean(kwargs.loop) : false;
      const loopDelayMs = Math.max(0, Number(kwargs.loop_delay ?? 1)) * 1000;
      const sound = kwargs.sound !== undefined ? String(kwargs.sound).trim() : "";
      const soundEvery = Math.max(1, Math.round(Number(kwargs.sound_every ?? 1)));

      for (const target of targets) {
        const textComp = target.components?.find((c: any) => c.type === "text");
        if (!textComp) {
          reportWarning(ctx, `${name}: target "${target.name || target.id}" has no Text component. Add Text in Properties or use a Text object.`);
          continue;
        }
        delete textComp.translationKey;
        if (!ctx.typewriters) ctx.typewriters = {};
        const targetOpacity = typeof textComp.opacity === "number" ? textComp.opacity : 1;
        ctx.typewriters[target.id] = {
          fullText,
          type: twType,
          durationMs,
          cps: cps > 0 ? cps : undefined,
          targetOpacity,
          sound: sound || undefined,
          soundEvery,
          _soundCounter: 0,
          charIndex: 0,
          nextRevealAt: now + interval + startDelay,
          interval,
          done: false,
          cursor,
          blink,
          onComplete,
          pausePunct,
          loop,
          loopDelayMs,
          startedAt: now,
          startDelay,
          cursorVisible: true,
          completeSignaled: false,
          nextBlinkToggle: now + blink * 1000,
        };
        // Pre-layout full text immediately — zero center-jumping or mid-word line-wrap jumps!
        textComp.text = fullText;
        textComp._twDisplayOverride = undefined;
        textComp._twVisibleStart = twType === "reverse" ? plainLen : 0;
        textComp._twEffect = twType === "fade_char" || twType === "pop" ? twType : null;
        textComp._twCursor = cursor;
        textComp._twCursorVisible = true;
        if (twType === "fade") {
          textComp.visibleChars = -1;
          textComp.opacity = 0;
        } else if (twType === "erase" || twType === "reverse") {
          textComp.visibleChars = plainLen;
        } else {
          textComp.visibleChars = 0;
        }
      }
      return;
    }
    case "set_text_visible": {
      // Godot-style visible_characters / visible_ratio control:
      //   set_text_visible(chars=10)              → self
      //   set_text_visible(ratio=0.5)             → self
      //   set_text_visible("Dialog", chars=10)    → target object
      //   set_text_visible("Dialog", ratio=0.5)   → target object
      //   set_text_visible(-1)                    → show all on self
      let targets: any[] = [];
      let charsArg: number | undefined = kwargs.chars !== undefined ? Number(kwargs.chars) : undefined;
      let ratioArg: number | undefined = kwargs.ratio !== undefined ? Number(kwargs.ratio) : undefined;
      if (typeof args[0] === "string") {
        targets = findObjectByNameAll(ctx, args[0].trim());
        if (args[1] !== undefined && charsArg === undefined && ratioArg === undefined) charsArg = Number(args[1]);
      } else {
        targets = obj ? [obj] : [];
        if (args[0] !== undefined && charsArg === undefined && ratioArg === undefined) charsArg = Number(args[0]);
      }
      for (const target of targets) {
        const textComp = target.components?.find((c: any) => c.type === "text");
        if (!textComp) continue;
        textComp._twDisplayOverride = undefined;
        textComp._twVisibleStart = 0;
        if (ratioArg !== undefined && Number.isFinite(ratioArg)) {
          const total = parseRichText(String(textComp.text ?? ""), textComp.bbcode !== false).chars.length;
          const clamped = Math.max(0, Math.min(1, ratioArg));
          textComp.visibleChars = clamped >= 1 ? -1 : Math.round(total * clamped);
        } else if (charsArg !== undefined && Number.isFinite(charsArg)) {
          textComp.visibleChars = charsArg < 0 ? -1 : Math.floor(charsArg);
        }
      }
      return;
    }
    case "set_text_align": {
      // Set text alignment on SELF: "left", "center", "right"
      if (!obj) return;
      const textComp = obj.components?.find((c: any) => c.type === "text");
      if (textComp) textComp.align = String(args[0] || "center");
      return;
    }
    case "set_text_align_obj": {
      // Set text alignment on OTHER object(s) by name.
      const targetName = String(args[0] || "");
      const alignVal = String(args[1] || "center");
      const targets = findObjectByNameAll(ctx, targetName);
      for (const target of targets) {
        const textComp = target.components?.find((c: any) => c.type === "text");
        if (textComp) textComp.align = alignVal;
      }
      return;
    }
    case "set_text_color": {
      // Set text color on SELF.
      if (!obj) return;
      const textComp = obj.components?.find((c: any) => c.type === "text");
      if (textComp) textComp.color = String(args[0] || "#ffffff");
      return;
    }
    case "set_text_color_obj": {
      // Set text color on OTHER object(s) by name.
      const targetName = String(args[0] || "");
      const colorVal = String(args[1] || "#ffffff");
      const targets = findObjectByNameAll(ctx, targetName);
      for (const target of targets) {
        const textComp = target.components?.find((c: any) => c.type === "text");
        if (textComp) textComp.color = colorVal;
      }
      return;
    }
    case "set_text_font": {
      // Set font family on SELF.
      if (!obj) return;
      const textComp = obj.components?.find((c: any) => c.type === "text");
      if (textComp) textComp.fontFamily = String(args[0] || "Arial");
      return;
    }
    case "set_text_font_obj": {
      // Set font family on OTHER object(s) by name.
      const targetName = String(args[0] || "");
      const fontVal = String(args[1] || "Arial");
      const targets = findObjectByNameAll(ctx, targetName);
      for (const target of targets) {
        const textComp = target.components?.find((c: any) => c.type === "text");
        if (textComp) textComp.fontFamily = fontVal;
      }
      return;
    }
    case "set_text_size": {
      // Set font size on SELF.
      if (!obj) return;
      const textComp = obj.components?.find((c: any) => c.type === "text");
      if (textComp) textComp.fontSize = Math.max(1, Number(args[0] || 16));
      return;
    }
    case "set_text_size_obj": {
      // Set font size on OTHER object(s) by name.
      const targetName = String(args[0] || "");
      const sizeVal = Math.max(1, Number(args[1] || 16));
      const targets = findObjectByNameAll(ctx, targetName);
      for (const target of targets) {
        const textComp = target.components?.find((c: any) => c.type === "text");
        if (textComp) textComp.fontSize = sizeVal;
      }
      return;
    }
    case "set_text_opacity": {
      // Set text opacity on SELF. Independent from object opacity.
      // Value clamped to [0..1]. If object opacity is 0, text is also 0 (combined).
      if (!obj) return;
      const textComp = obj.components?.find((c: any) => c.type === "text");
      if (textComp) {
        const v = Number(args[0]);
        textComp.opacity = isNaN(v) ? 1 : Math.max(0, Math.min(1, v));
      }
      return;
    }
    case "set_text_opacity_obj": {
      // Set text opacity on OTHER object(s) by name.
      const targetName = String(args[0] || "");
      const opacityVal = Math.max(0, Math.min(1, Number(args[1] ?? 1)));
      const targets = findObjectByNameAll(ctx, targetName);
      for (const target of targets) {
        const textComp = target.components?.find((c: any) => c.type === "text");
        if (textComp) textComp.opacity = opacityVal;
      }
      return;
    }
    case "style_text": {
      // Convenience: set SEMUA text styling dalam satu call.
      // style_text(color="#ff0000", size=24, align="left", font="Arial", shadow=true, opacity=0.8)
      // Kalau param tak diberi, kekal nilai lama (tak reset).
      if (!obj) return;
      const textComp = obj.components?.find((c: any) => c.type === "text");
      if (!textComp) return;
      if (kwargs.color !== undefined) textComp.color = String(kwargs.color);
      if (kwargs.size !== undefined) textComp.fontSize = Math.max(1, Number(kwargs.size));
      if (kwargs.align !== undefined) textComp.align = String(kwargs.align);
      if (kwargs.font !== undefined) textComp.fontFamily = String(kwargs.font);
      if (kwargs.shadow !== undefined) textComp.shadow = Boolean(kwargs.shadow);
      if (kwargs.outline !== undefined) textComp.outlineWidth = Number(kwargs.outline);
      if (kwargs.outline_color !== undefined) textComp.outlineColor = String(kwargs.outline_color);
      if (kwargs.opacity !== undefined) {
        const op = Number(kwargs.opacity);
        textComp.opacity = isNaN(op) ? 1 : Math.max(0, Math.min(1, op));
      }
      return;
    }
    case "style_text_obj": {
      // style_text_obj("hp_bar", color="#ff0000", size=32, align="right", opacity=0.5)
      // SEMUA objek nama sama akan kena style.
      const targetName = String(args[0] || "");
      const targets = findObjectByNameAll(ctx, targetName);
      for (const target of targets) {
        const textComp = target.components?.find((c: any) => c.type === "text");
        if (!textComp) continue;
        if (kwargs.color !== undefined) textComp.color = String(kwargs.color);
        if (kwargs.size !== undefined) textComp.fontSize = Math.max(1, Number(kwargs.size));
        if (kwargs.align !== undefined) textComp.align = String(kwargs.align);
        if (kwargs.font !== undefined) textComp.fontFamily = String(kwargs.font);
        if (kwargs.shadow !== undefined) textComp.shadow = Boolean(kwargs.shadow);
        if (kwargs.outline !== undefined) textComp.outlineWidth = Number(kwargs.outline);
        if (kwargs.outline_color !== undefined) textComp.outlineColor = String(kwargs.outline_color);
        if (kwargs.opacity !== undefined) {
          const op = Number(kwargs.opacity);
          textComp.opacity = isNaN(op) ? 1 : Math.max(0, Math.min(1, op));
        }
      }
      return;
    }
    case "text_pause":
    case "pause_typewriter": {
      const targetName = args[0] !== undefined ? String(args[0]) : "";
      const targetIds = targetName
        ? findObjectByNameAll(ctx, targetName).map((o: any) => o.id)
        : [ctx.objId];
      if (!ctx.typewriters) return;
      for (const tid of targetIds) {
        const tw = ctx.typewriters[tid];
        if (tw && !tw.done) {
          tw._paused = true;
          tw._pauseStart = performance.now();
        }
      }
      return;
    }
    case "text_resume":
    case "resume_typewriter": {
      const targetName = args[0] !== undefined ? String(args[0]) : "";
      const targetIds = targetName
        ? findObjectByNameAll(ctx, targetName).map((o: any) => o.id)
        : [ctx.objId];
      if (!ctx.typewriters) return;
      for (const tid of targetIds) {
        const tw = ctx.typewriters[tid];
        if (tw && tw._paused) {
          const pauseDur = performance.now() - (tw._pauseStart || 0);
          tw.nextRevealAt += pauseDur;
          tw._paused = false;
          tw._pauseStart = 0;
        }
      }
      return;
    }
    case "text_skip":
    case "stop_typewriter": {
      // Finish typewriter immediately and reveal full text.
      const targetName = args[0] !== undefined ? String(args[0]) : "";
      const targetIds = targetName
        ? findObjectByNameAll(ctx, targetName).map((o: any) => o.id)
        : [ctx.objId];
      if (!ctx.typewriters) return;
      for (const tid of targetIds) {
        const tw = ctx.typewriters[tid];
        if (tw) {
          tw.done = true;
          tw.charIndex = tw._stepEnds ? tw._stepEnds.length : tw.fullText.length;
          if (tw.onComplete && !tw.completeSignaled) {
            tw.completeSignaled = true;
            ctx.globals[String(tw.onComplete).replace(/^g\./, "")] = true;
          }
          const targetObj = findObjectById(ctx, tid);
          if (targetObj) {
            const textComp = targetObj.components?.find((c: any) => c.type === "text");
            if (textComp) {
              textComp.text = tw.fullText;
              textComp.visibleChars = tw.type === "erase" ? 0 : -1;
              textComp._twVisibleStart = 0;
              textComp._twDisplayOverride = undefined;
              textComp._twEffect = null;
              textComp._twCursor = "";
              if (tw.type === "fade" && typeof tw.targetOpacity === "number") textComp.opacity = tw.targetOpacity;
            }
          }
        }
      }
      return;
    }
    case "is_text_writing": {
      const targetName = args[0] !== undefined ? String(args[0]) : "";
      const targetIds = targetName
        ? findObjectByNameAll(ctx, targetName).map((o: any) => o.id)
        : [ctx.objId];
      if (!ctx.typewriters) return false;
      return targetIds.some((tid: string) => {
        const tw = ctx.typewriters?.[tid];
        return !!(tw && !tw.done);
      });
    }
    // set_sprite / set_sprite_obj — change Sprite component image, color, tint,
    // stretch, or tile at runtime (resolves Resources asset names automatically).
    //   set_sprite("hero_jump.png")                → self (by asset name or URL)
    //   set_sprite("hero_jump")                    → self (matches without extension)
    //   set_sprite(color="#ff0000", tint=True)     → self properties only
    //   set_sprite("enemy", "enemy_hit.png")       → target object + image
    //   set_sprite_obj("enemy", "enemy_hit.png", color="#ff0000", tint=True)
    case "set_sprite":
    case "set_sprite_obj": {
      const resolveAsset = (raw: string): string | null => {
        const s = raw.trim();
        if (!s) return "";
        if (/^(data:|https?:\/\/|blob:|\/)/i.test(s)) return s;
        const lower = s.toLowerCase();
        const stripExt = (n: string) => n.replace(/\.[^/.]+$/, "").toLowerCase();
        const assets = ctx.assets || [];
        const exact = assets.find((a: any) =>
          String(a.name || "").toLowerCase() === lower || String(a.id || "").toLowerCase() === lower
        );
        if (exact?.url) return String(exact.url);
        const noExt = assets.find((a: any) => stripExt(String(a.name || "")) === stripExt(lower));
        if (noExt?.url) return String(noExt.url);
        reportWarning(ctx, `${name}: image asset "${s}" not found in Resources.`);
        return null;
      };

      const isObjVariant = name === "set_sprite_obj";
      let targetObjs: any[] = [];
      let imageArg: string | undefined;

      if (isObjVariant) {
        const targetName = String(args[0] ?? "").trim();
        targetObjs = targetName ? findObjectByNameAll(ctx, targetName) : (obj ? [obj] : []);
        if (targetName && targetObjs.length === 0) {
          reportError(ctx, `set_sprite_obj: object "${targetName}" not found.`);
          return;
        }
        if (args[1] !== undefined) imageArg = String(args[1]);
      } else if (args.length >= 2 && typeof args[0] === "string" && typeof args[1] === "string") {
        // Two-string shorthand: set_sprite("enemy", "enemy_hit.png")
        const found = findObjectByNameAll(ctx, args[0].trim());
        if (found.length > 0) {
          targetObjs = found;
          imageArg = args[1];
        } else {
          reportError(ctx, `set_sprite: object "${args[0]}" not found.`);
          return;
        }
      } else {
        targetObjs = obj ? [obj] : [];
        if (args[0] !== undefined) imageArg = String(args[0]);
      }

      if (kwargs.image !== undefined) imageArg = String(kwargs.image);
      else if (kwargs.asset !== undefined) imageArg = String(kwargs.asset);

      let resolvedUrl: string | null | undefined = undefined;
      if (imageArg !== undefined) {
        resolvedUrl = resolveAsset(imageArg);
      }

      for (const target of targetObjs) {
        const spriteComp = target.components?.find((c: any) => c.type === "sprite");
        if (!spriteComp) {
          reportWarning(ctx, `${name}: object "${target.name || target.id}" has no Sprite component.`);
          continue;
        }
        if (kwargs.anim !== undefined) {
          const animComp = target.components?.find((c: any) => c.type === "animation" && c.id === kwargs.anim);
          if (animComp && animComp.frames?.length > 0) {
            spriteComp.assetUrl = animComp.frames[0];
            spriteComp.frameRect = null;
          }
        } else if (resolvedUrl !== undefined && resolvedUrl !== null) {
          spriteComp.assetUrl = resolvedUrl;
          spriteComp.frameRect = null; // clear any previous sprite-sheet crop
        }
        if (kwargs.color !== undefined) spriteComp.color = String(kwargs.color);
        if (kwargs.tint !== undefined) spriteComp.tint = Boolean(kwargs.tint);
        if (kwargs.stretch !== undefined) spriteComp.stretch = Boolean(kwargs.stretch);
        if (kwargs.tile !== undefined) spriteComp.tile = Boolean(kwargs.tile);
        if (kwargs.tile_scale !== undefined) spriteComp.tileScale = Number(kwargs.tile_scale);
        if (kwargs.tile_offset_x !== undefined) spriteComp.tileOffsetX = Number(kwargs.tile_offset_x);
        if (kwargs.tile_offset_y !== undefined) spriteComp.tileOffsetY = Number(kwargs.tile_offset_y);
      }
      return;
    }
    case "set_opacity": {
      if (!obj) return;
      let n = Number(args[0]);
      if (isNaN(n)) n = 1;
      obj.transform.opacity = Math.max(0, Math.min(1, n));
      return;
    }
    case "transform": {
      // SELF-CONTEXT API:
      //   transform(x=100, y=200, rot=45, sX=2, sY=2, opacity=0.5, ...)
      //   transform(100, 200)            → SET self x=100, y=200 (positional shorthand)
      //   transform(100, 200, 45)       → SET self x=100, y=200, rot=45
      //   transform(100, 200, 45, 2)    → SET self x, y, rot, sX=sY=2 (uniform scale)
      //   transform(100, 200, 45, 2, 3) → SET self x, y, rot, sX=2, sY=3
      if (!obj) return;
      // Positional-arg shorthand: when first arg is a number (and no kwargs
      // override it), interpret up to 5 positional args as x, y, rot, sX, sY.
      // This mirrors the natural "transform(x, y, rot, scaleX, scaleY)" form
      // users reach for when they don't know about kwargs.
      if (args.length >= 1 && typeof args[0] === "number") {
        if (kwargs.x === undefined && args.length >= 1) obj.transform.x = Number(args[0]);
        if (kwargs.y === undefined && args.length >= 2 && typeof args[1] === "number") obj.transform.y = Number(args[1]);
        if (kwargs.rot === undefined && args.length >= 3 && typeof args[2] === "number") obj.transform.rot = Number(args[2]);
        if (args.length >= 4 && typeof args[3] === "number") {
          if (typeof args[4] === "number") {
            // (..., sX, sY) — per-axis scale
            if (kwargs.sX === undefined) obj.transform.sX = Number(args[3]);
            if (kwargs.sY === undefined) obj.transform.sY = Number(args[4]);
          } else {
            // (..., sX) — uniform scale
            if (kwargs.sX === undefined) obj.transform.sX = Number(args[3]);
            if (kwargs.sY === undefined) obj.transform.sY = Number(args[3]);
          }
        }
      }
      // Kwargs take precedence (applied after positional defaults).
      applyTransformKwargs(obj, kwargs);
      return;
    }
    case "transform_obj": {
      // transform other object(s) by name. Support SINGLE name atau LIST.
      // MULTIPLE objek dengan nama sama (hasil create()) SEMUA akan kena transform.
      //   transform_obj("Player", x=100, y=200)         → SET via kwargs (existing)
      //   transform_obj("Player", 100, 200)             → SET via positional shorthand (NEW)
      //   transform_obj("Player", 100, 200, 45)         → SET x, y, rot
      //   transform_obj(["Player", "Enemy"], x=100)      → SET multiple (existing)
      const arg0 = args[0];
      const names: string[] = Array.isArray(arg0) ? arg0.map(String) : [String(arg0 || "")];
      for (const targetName of names) {
        const targets = findObjectByNameAll(ctx, targetName);
        for (const target of targets) {
          // Positional shorthand — applies when args[1] is a number.
          if (args.length >= 2 && typeof args[1] === "number") {
            const t = target.transform;
            if (kwargs.x === undefined) t.x = Number(args[1]);
            if (kwargs.y === undefined && args.length >= 3 && typeof args[2] === "number") t.y = Number(args[2]);
            if (kwargs.rot === undefined && args.length >= 4 && typeof args[3] === "number") t.rot = Number(args[3]);
            if (args.length >= 5 && typeof args[4] === "number") {
              if (typeof args[5] === "number") {
                if (kwargs.sX === undefined) t.sX = Number(args[4]);
                if (kwargs.sY === undefined) t.sY = Number(args[5]);
              } else {
                if (kwargs.sX === undefined) t.sX = Number(args[4]);
                if (kwargs.sY === undefined) t.sY = Number(args[4]);
              }
            }
          }
          applyTransformKwargs(target, kwargs);
        }
      }
      return;
    }
    case "transform_obj_by_id": {
      // transform other object(s) by ID. ID unik, jadi find() cukup.
      const arg0 = args[0];
      const ids: string[] = Array.isArray(arg0) ? arg0.map(String) : [String(arg0 || "")];
      for (const targetId of ids) {
        const target = findObjectById(ctx, targetId);
        if (!target) continue;
        applyTransformKwargs(target, kwargs);
      }
      return;
    }
    case "scroll_to": {
      // scroll_to(x=0, y=0) → set scroll offset on SELF (must be a scroll object).
      if (!obj || !(obj as any).scroll) return;
      const sx = kwargs.x !== undefined ? Number(kwargs.x) : Number(args[0] ?? 0);
      const sy = kwargs.y !== undefined ? Number(kwargs.y) : Number(args[1] ?? 0);
      (obj as any).scroll.x = clampScroll(obj, "x", isNaN(sx) ? 0 : sx, ctx);
      (obj as any).scroll.y = clampScroll(obj, "y", isNaN(sy) ? 0 : sy, ctx);
      return;
    }
    case "scroll_obj": {
      // scroll_obj("name", x=0, y=0) → set scroll offset on another scroll object.
      const targetName = String(args[0] || "");
      const targets = findObjectByNameAll(ctx, targetName);
      for (const target of targets) {
        if (!(target as any).scroll) continue;
        const sx = kwargs.x !== undefined ? Number(kwargs.x) : Number(args[1] ?? 0);
        const sy = kwargs.y !== undefined ? Number(kwargs.y) : Number(args[2] ?? 0);
        (target as any).scroll.x = clampScroll(target, "x", isNaN(sx) ? 0 : sx, ctx);
        (target as any).scroll.y = clampScroll(target, "y", isNaN(sy) ? 0 : sy, ctx);
      }
      return;
    }
    case "destroy_obj": {
      // destroy other object(s) by name. SEMUA objek nama sama akan destroy.
      const arg0 = args[0];
      const names: string[] = Array.isArray(arg0) ? arg0.map(String) : [String(arg0 || "")];
      for (const targetName of names) {
        const targets = findObjectByNameAll(ctx, targetName);
        for (const target of targets) {
          (target as any)._destroyed = true;
        }
      }
      return;
    }
    case "destroy_obj_by_id": {
      // destroy other object(s) by ID. ID unik.
      const arg0 = args[0];
      const ids: string[] = Array.isArray(arg0) ? arg0.map(String) : [String(arg0 || "")];
      for (const targetId of ids) {
        const target = findObjectById(ctx, targetId);
        if (target) (target as any)._destroyed = true;
      }
      return;
    }
    case "velocity": {
      // velocity() set velocity pada DIRI SENDIRI.
      // TAK perlu rigidbody — auto-create velocity entry kalau tak wujud.
      // Physics tick akan apply velocity ke transform.x/y.
      //
      // DUAL-MODE:
      //   GET  velocity()             → {vx, vy, vrot} of self
      //   GET  velocity("vx")        → vx value of self
      //   SET  velocity(vx=100)      → set vx on self (kwargs form)
      //   SET  velocity(100)         → set vx=100 on self (positional shorthand)
      //   SET  velocity(100, 200)    → set vx=100, vy=200 on self
      //   SET  velocity(100, 200, 5) → set vx=100, vy=200, vrot=5 on self
      if (!obj) return;
      const hasKwargs = Object.keys(kwargs).length > 0;
      const isGetter = !hasKwargs &&
        (args.length === 0 || (args.length === 1 && typeof args[0] === "string"));
      if (isGetter) {
        let vel = ctx.velocities.find((v: any) => v.id === obj.id);
        if (!vel) {
          vel = { id: obj.id, vx: 0, vy: 0, vrot: 0 };
          ctx.velocities.push(vel);
        }
        if (args.length === 1) {
          const key = String(args[0]);
          if (key === "vx" || key === "vy" || key === "vrot") return vel[key] || 0;
          return 0;
        }
        return { vx: vel.vx, vy: vel.vy, vrot: vel.vrot || 0 };
      }
      let vel = ctx.velocities.find((v: any) => v.id === obj.id);
      if (!vel) {
        vel = { id: obj.id, vx: 0, vy: 0, vrot: 0 };
        ctx.velocities.push(vel);
      }
      // Positional-arg shorthand: velocity(100), velocity(100, 200),
      // velocity(100, 200, 5). The first numeric arg is vx, second is vy,
      // third is vrot. This mirrors the natural "velocity(x, y, rot)" form
      // users reach for when they don't know about kwargs.
      if (!hasKwargs && args.length >= 1 && typeof args[0] === "number") {
        if (args.length >= 1) vel.vx = Number(args[0]) || 0;
        if (args.length >= 2) vel.vy = Number(args[1]) || 0;
        if (args.length >= 3) vel.vrot = Number(args[2]) || 0;
        return;
      }
      if (kwargs.vx !== undefined) vel.vx = Number(kwargs.vx);
      if (kwargs.vy !== undefined) vel.vy = Number(kwargs.vy);
      if (kwargs.vrot !== undefined) vel.vrot = Number(kwargs.vrot);
      return;
    }
    case "velocity_obj": {
      // DUAL-MODE API:
      //   GET  velocity_obj("Player")         → returns {vx, vy, vrot}
      //   GET  velocity_obj("Player", "vx")    → returns vx value
      //   SET  velocity_obj("Player", vx=300) → sets velocity, returns null
      // Support SINGLE name ("player") atau LIST of names (["player", "player1"]).
      const arg0 = args[0];
      const arg1 = args[1];
      const isGetter = (args.length >= 1 && Object.keys(kwargs).length === 0) &&
        (args.length === 1 || (args.length === 2 && typeof arg1 === "string"));
      if (isGetter) {
        const targetName = String(arg0 || "");
        const target = findObjectByName(ctx, targetName);
        if (!target) return null;
        const vel = ctx.velocities.find((v: any) => v.id === target.id);
        if (!vel) return arg1 ? 0 : { vx: 0, vy: 0, vrot: 0 };
        if (arg1) {
          // Return specific component
          const key = String(arg1);
          if (key === "vx" || key === "vy" || key === "vrot") return vel[key] || 0;
          return 0;
        }
        return { vx: vel.vx, vy: vel.vy, vrot: vel.vrot || 0 };
      }
      // SET mode: velocity_obj("Player", vx=300, vy=-500)
      const names: string[] = Array.isArray(arg0)
        ? arg0.map(n => String(n))
        : [String(arg0 || "")];
      for (const targetName of names) {
        const targets = findObjectByNameAll(ctx, targetName);
        for (const target of targets) {
          let vel = ctx.velocities.find((v: any) => v.id === target.id);
          if (!vel) {
            vel = { id: target.id, vx: 0, vy: 0, vrot: 0 };
            ctx.velocities.push(vel);
          }
          if (kwargs.vx !== undefined) vel.vx = Number(kwargs.vx);
          if (kwargs.vy !== undefined) vel.vy = Number(kwargs.vy);
          if (kwargs.vrot !== undefined) vel.vrot = Number(kwargs.vrot);
        }
      }
      return;
    }
    case "velocity_obj_by_id": {
      // Set velocity pada objek LAIN by ID.
      // ID unik per object, jadi find() cukup. Tapi support LIST of ids.
      const arg0 = args[0];
      const ids: string[] = Array.isArray(arg0)
        ? arg0.map(i => String(i))
        : [String(arg0 || "")];
      for (const targetId of ids) {
        const target = findObjectById(ctx, targetId);
        if (!target) continue;
        let vel = ctx.velocities.find((v: any) => v.id === targetId);
        if (!vel) {
          vel = { id: targetId, vx: 0, vy: 0, vrot: 0 };
          ctx.velocities.push(vel);
        }
        if (kwargs.vx !== undefined) vel.vx = Number(kwargs.vx);
        if (kwargs.vy !== undefined) vel.vy = Number(kwargs.vy);
        if (kwargs.vrot !== undefined) vel.vrot = Number(kwargs.vrot);
      }
      return;
    }
    case "get_velocity": {
      // Baca velocity objek lain by name (atau self kalau tak specify).
      // Returns dict {vx, vy, vrot} atau null.
      const targetName = args[0] !== undefined ? String(args[0]) : "";
      const target = targetName
        ? findObjectByName(ctx, targetName)
        : obj;
      if (!target) return null;
      const vel = ctx.velocities.find((v: any) => v.id === target.id);
      if (!vel) return { vx: 0, vy: 0, vrot: 0 };
      return { vx: vel.vx, vy: vel.vy, vrot: vel.vrot || 0 };
    }
    // ============================================================
    // _obj DUAL-MODE APIs (GET + SET in one function)
    //   position_obj("Player")             → {x, y}
    //   position_obj("Player", "x")        → 100
    //   position_obj("Player", x=300)      → sets x=300
    // Same pattern for: scale_obj, rotation_obj, opacity_obj,
    //   color_obj, text_obj
    // ============================================================
    case "position_obj":
    case "position": {
      // SELF-CONTEXT + _obj DUAL-MODE (consistent Python-like API):
      //
      //   position()                       → GET self {x, y}
      //   position(100)                   → SET self x=100 (y unchanged)
      //   position(100, 200)              → SET self x=100, y=200
      //   position("Player")              → GET Player {x, y}
      //   position("Player", "x")         → GET Player.x
      //   position("Player", 100)         → SET Player.x=100  (y unchanged)
      //   position("Player", 100, 200)    → SET Player x=100, y=200
      //   position("Player", x=100, y=200) → SET Player via kwargs
      //   position(x=100, y=200)          → SET self via kwargs
      const isObjVariant = name === "position_obj";
      const arg0 = args[0];
      const arg1 = args[1];
      const hasKwargs = Object.keys(kwargs).length > 0;
      // Resolve target.
      let target: any;
      let positionalStart = 0;  // index in args where positional SET values start
      if (isObjVariant) {
        // _obj variant: arg0 is the target name (or empty → self)
        const targetName = String(arg0 || "");
        target = targetName ? findObjectByName(ctx, targetName) : obj;
        positionalStart = 1;  // args[1], args[2] are x, y
      } else {
        // self variant: arg0 is either a NUMBER (positional self-set)
        // or a STRING (target name for dual-mode).
        if (arg0 === undefined) {
          target = obj;
        } else if (typeof arg0 === "number") {
          target = obj;
          positionalStart = 0;  // args[0], args[1] are x, y
        } else {
          // arg0 is a string — try as target name first.
          const targetName = String(arg0);
          const named = targetName ? findObjectByName(ctx, targetName) : null;
          if (named) {
            target = named;
            positionalStart = 1;
          } else {
            // No object with that name → treat as self-positional-set where
            // the string is interpreted as a coordinate value (rare).
            target = obj;
            positionalStart = 0;
          }
        }
      }
      if (!target) return null;
      // Determine GET vs SET.
      // GET: no kwargs AND args looks like (empty | name | name+field)
      const isPureGetter = !hasKwargs && (
        args.length === 0 ||
        (args.length === 1 && typeof arg0 === "string") ||
        (args.length === 2 && typeof arg0 === "string" && typeof arg1 === "string")
      );
      if (isPureGetter) {
        if (args.length === 2) {
          const key = String(arg1);
          return getTransformAlias(target.transform, key);
        }
        if (args.length === 1 && isObjVariant) {
          // position_obj("Player") → {x, y}
          return { x: target.transform.x, y: target.transform.y };
        }
        if (args.length === 1 && !isObjVariant) {
          // position("Player") — name given as string → GET that obj's pos
          return { x: target.transform.x, y: target.transform.y };
        }
        // position() — no args, no kwargs → GET self {x, y}
        return { x: target.transform.x, y: target.transform.y };
      }
      // SET mode.
      if (kwargs.x !== undefined) target.transform.x = Number(kwargs.x);
      if (kwargs.y !== undefined) target.transform.y = Number(kwargs.y);
      if (!hasKwargs) {
        // Positional number args after the name (or at start for self-set).
        const xs = args[positionalStart];
        const ys = args[positionalStart + 1];
        if (typeof xs === "number") target.transform.x = Number(xs);
        if (typeof ys === "number") target.transform.y = Number(ys);
      }
      return;
    }
    case "scale_obj":
    case "scale": {
      // SELF-CONTEXT + _obj DUAL-MODE:
      //   scale(2)                        → SET self sX=sY=2 (uniform)
      //   scale(2, 3)                    → SET self sX=2, sY=3
      //   scale()                        → GET self {x: sX, y: sY}
      //   scale("Player")                → GET Player {x: sX, y: sY}
      //   scale("Player", "sX")         → GET Player.sX
      //   scale("Player", 2)            → SET Player sX=sY=2 (uniform)
      //   scale("Player", 2, 3)         → SET Player sX=2, sY=3
      const isObjVariant = name === "scale_obj";
      const arg0 = args[0];
      const arg1 = args[1];
      const hasKwargs = Object.keys(kwargs).length > 0;
      let target: any;
      let positionalStart = 0;
      if (isObjVariant) {
        const targetName = String(arg0 || "");
        target = targetName ? findObjectByName(ctx, targetName) : obj;
        positionalStart = 1;
      } else {
        if (arg0 === undefined) {
          target = obj;
        } else if (typeof arg0 === "number") {
          target = obj;
          positionalStart = 0;
        } else {
          const targetName = String(arg0);
          const named = targetName ? findObjectByName(ctx, targetName) : null;
          target = named || obj;
          positionalStart = named ? 1 : 0;
        }
      }
      if (!target) return null;
      const isPureGetter = !hasKwargs && (
        args.length === 0 ||
        (args.length === 1 && typeof arg0 === "string") ||
        (args.length === 2 && typeof arg0 === "string" && typeof arg1 === "string")
      );
      if (isPureGetter) {
        if (args.length === 2) {
          const key = String(arg1);
          if (key === "x" || key === "sX" || key === "width") return target.transform.sX;
          if (key === "y" || key === "sY" || key === "height") return target.transform.sY;
          return 0;
        }
        return { x: target.transform.sX, y: target.transform.sY };
      }
      if (kwargs.x !== undefined) target.transform.sX = Number(kwargs.x);
      if (kwargs.y !== undefined) target.transform.sY = Number(kwargs.y);
      if (kwargs.sX !== undefined) target.transform.sX = Number(kwargs.sX);
      if (kwargs.sY !== undefined) target.transform.sY = Number(kwargs.sY);
      if (!hasKwargs) {
        const xs = args[positionalStart];
        const ys = args[positionalStart + 1];
        if (typeof xs === "number") {
          if (typeof ys === "number") {
            // scale(2, 3) → sX=2, sY=3
            target.transform.sX = Number(xs);
            target.transform.sY = Number(ys);
          } else {
            // scale(2) → uniform
            target.transform.sX = Number(xs);
            target.transform.sY = Number(xs);
          }
        }
      }
      return;
    }
    case "rotation_obj":
    case "rotation": {
      // SELF-CONTEXT + _obj DUAL-MODE:
      //   rotation(45)                  → SET self rot=45
      //   rotation()                    → GET self {rot}
      //   rotation("Player")           → GET Player {rot}
      //   rotation("Player", "rot")    → GET Player.rot
      //   rotation("Player", 90)       → SET Player.rot=90
      const isObjVariant = name === "rotation_obj";
      const arg0 = args[0];
      const arg1 = args[1];
      const hasKwargs = Object.keys(kwargs).length > 0;
      let target: any;
      let positionalStart = 0;
      if (isObjVariant) {
        const targetName = String(arg0 || "");
        target = targetName ? findObjectByName(ctx, targetName) : obj;
        positionalStart = 1;
      } else {
        if (arg0 === undefined) {
          target = obj;
        } else if (typeof arg0 === "number") {
          target = obj;
          positionalStart = 0;
        } else {
          const targetName = String(arg0);
          const named = targetName ? findObjectByName(ctx, targetName) : null;
          target = named || obj;
          positionalStart = named ? 1 : 0;
        }
      }
      if (!target) return null;
      const isPureGetter = !hasKwargs && (
        args.length === 0 ||
        (args.length === 1 && typeof arg0 === "string") ||
        (args.length === 2 && typeof arg0 === "string" && typeof arg1 === "string")
      );
      if (isPureGetter) {
        if (args.length === 2) {
          return target.transform.rot;
        }
        return { rot: target.transform.rot };
      }
      if (kwargs.rot !== undefined) target.transform.rot = Number(kwargs.rot);
      if (!hasKwargs) {
        const rotVal = args[positionalStart];
        if (typeof rotVal === "number") target.transform.rot = Number(rotVal);
      }
      return;
    }
    case "opacity_obj":
    case "opacity": {
      // SELF-CONTEXT + _obj DUAL-MODE:
      //   opacity(0.5)                  → SET self opacity=0.5
      //   opacity()                    → GET self opacity
      //   opacity("Player")           → GET Player.opacity
      //   opacity("Player", 0.5)       → SET Player.opacity=0.5
      const isObjVariant = name === "opacity_obj";
      const arg0 = args[0];
      const arg1 = args[1];
      const hasKwargs = Object.keys(kwargs).length > 0;
      let target: any;
      let positionalStart = 0;
      if (isObjVariant) {
        const targetName = String(arg0 || "");
        target = targetName ? findObjectByName(ctx, targetName) : obj;
        positionalStart = 1;
      } else {
        if (arg0 === undefined) {
          target = obj;
        } else if (typeof arg0 === "number") {
          target = obj;
          positionalStart = 0;
        } else {
          const targetName = String(arg0);
          const named = targetName ? findObjectByName(ctx, targetName) : null;
          target = named || obj;
          positionalStart = named ? 1 : 0;
        }
      }
      if (!target) return null;
      const isPureGetter = !hasKwargs && (
        args.length === 0 ||
        (args.length === 1 && typeof arg0 === "string") ||
        (args.length === 2 && typeof arg0 === "string" && typeof arg1 === "string")
      );
      if (isPureGetter) {
        return target.transform.opacity ?? 1;
      }
      if (kwargs.opacity !== undefined) {
        target.transform.opacity = Math.max(0, Math.min(1, Number(kwargs.opacity)));
      }
      if (!hasKwargs) {
        const opacityVal = args[positionalStart];
        if (typeof opacityVal === "number") {
          target.transform.opacity = Math.max(0, Math.min(1, Number(opacityVal)));
        }
      }
      return;
    }
    case "color_obj":
    case "color": {
      // SELF-CONTEXT + _obj DUAL-MODE:
      //   color("red")                  → SET self color (when no obj named "red")
      //   color("#ff0000")             → SET self color="#ff0000"
      //   color()                      → GET self color
      //   color("Player")             → GET Player.color
      //   color("Player", "red")      → SET Player.color="red"
      //   color("Player", color="red") → SET Player.color via kwargs
      const isObjVariant = name === "color_obj";
      const arg0 = args[0];
      const arg1 = args[1];
      const hasKwargs = Object.keys(kwargs).length > 0;
      let target: any;
      let positionalValueStart = -1;  // index where the color VALUE starts (if any)
      if (isObjVariant) {
        // color_obj("Player", ...) — first arg must be name
        const targetName = String(arg0 || "");
        target = targetName ? findObjectByName(ctx, targetName) : obj;
        positionalValueStart = 1;  // color value at args[1] if present
      } else {
        // color("red") — is "red" a target name OR a color value?
        if (arg0 === undefined) {
          target = obj;
        } else if (typeof arg0 === "string") {
          const named = findObjectByName(ctx, String(arg0));
          if (named) {
            target = named;  // color("Player") → GET Player.color
            positionalValueStart = 1;
          } else {
            // color("red") — no obj named "red" → SET self color="red"
            target = obj;
            positionalValueStart = 0;
          }
        } else {
          // color(123) — number is not a valid name; treat as self-set.
          // (Unlikely in practice but handle gracefully.)
          target = obj;
          positionalValueStart = 0;
        }
      }
      if (!target) return null;
      const isPureGetter = !hasKwargs && (
        args.length === 0 ||
        (isObjVariant && args.length === 1) ||
        (!isObjVariant && args.length === 1 && positionalValueStart === 1) ||
        (args.length === 2 && ["color", "hex", "value"].includes(String(arg1)))
      );
      if (isPureGetter) {
        const sprite = (target.components || []).find((c: any) => c.type === "sprite");
        return sprite ? (sprite.color || target.color || "#fff") : (target.color || "#fff");
      }
      // SET mode.
      let newColor: any;
      if (hasKwargs) {
        newColor = kwargs.color ?? kwargs.value;
      } else if (positionalValueStart >= 0 && args[positionalValueStart] !== undefined) {
        newColor = args[positionalValueStart];
      }
      if (newColor !== undefined) {
        const sprite = (target.components || []).find((c: any) => c.type === "sprite");
        if (sprite) sprite.color = String(newColor);
        else target.color = String(newColor);
      }
      return;
    }
    case "text_obj":
    case "text": {
      // SELF-CONTEXT + _obj DUAL-MODE:
      //   text("Hello")                → SET self text="Hello" (when no obj named "Hello")
      //   text()                       → GET self text
      //   text("Player")              → GET Player.text
      //   text("Player", "Bye")      → SET Player.text="Bye"
      //   text("Player", "Bye", color="#fff", size=30)
      const isObjVariant = name === "text_obj";
      const arg0 = args[0];
      const arg1 = args[1];
      const hasKwargs = Object.keys(kwargs).length > 0;
      let target: any;
      let positionalValueStart = -1;
      if (isObjVariant) {
        const targetName = String(arg0 || "");
        target = targetName ? findObjectByName(ctx, targetName) : obj;
        positionalValueStart = 1;
      } else {
        if (arg0 === undefined) {
          target = obj;
        } else if (typeof arg0 === "string") {
          const named = findObjectByName(ctx, String(arg0));
          if (named) {
            target = named;
            positionalValueStart = 1;
          } else {
            target = obj;
            positionalValueStart = 0;
          }
        } else {
          target = obj;
          positionalValueStart = 0;
        }
      }
      if (!target) return null;
      const isPureGetter = !hasKwargs && (
        args.length === 0 ||
        (isObjVariant && args.length === 1) ||
        (!isObjVariant && args.length === 1 && positionalValueStart === 1)
      );
      if (isPureGetter) {
        const textComp = (target.components || []).find((c: any) => c.type === "text");
        return textComp ? (textComp.text || "") : "";
      }
      // SET mode.
      const textValue = positionalValueStart >= 0 ? args[positionalValueStart] : undefined;
      const textComp = (target.components || []).find((c: any) => c.type === "text");
      if (textComp) {
        if (textValue !== undefined) textComp.text = String(textValue);
        if (kwargs.color !== undefined) textComp.color = String(kwargs.color);
        if (kwargs.size !== undefined) textComp.fontSize = Number(kwargs.size);
        if (kwargs.font !== undefined) textComp.fontFamily = String(kwargs.font);
        if (kwargs.align !== undefined) textComp.align = String(kwargs.align);
      } else if (textValue !== undefined) {
        target.components = target.components || [];
        target.components.push({
          type: "text",
          text: String(textValue),
          color: kwargs.color || "#fff",
          fontSize: kwargs.size || 16,
        });
      }
      return;
    }
    case "world_obj":
    case "world": {
      // Get world position of an object (recursive through parents)
      // world_obj("Player")             → {x, y, rot}
      // world_obj("Player", "wx")        → 100 (world x value)
      const targetName = String(args[0] || "");
      const arg1 = args[1];
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      if (!target) return null;
      let wx = target.transform.x;
      let wy = target.transform.y;
      let wrot = target.transform.rot;
      let current = target;
      while (current.parentId) {
        const parent = findObjectById(ctx, current.parentId);
        if (!parent) break;
        wx += parent.transform.x;
        wy += parent.transform.y;
        wrot += parent.transform.rot;
        current = parent;
      }
      if (arg1 !== undefined && typeof arg1 === "string") {
        // GET specific component
        if (arg1 === "wx" || arg1 === "x") return wx;
        if (arg1 === "wy" || arg1 === "y") return wy;
        if (arg1 === "wrot" || arg1 === "rot") return wrot;
        return 0;
      }
      return { x: wx, y: wy, rot: wrot };
    }
    case "create_obj":
    case "create": {
      // FIX (SHADOWED CASE — critical): this switch punya DUA `case "create"`
      // sebelum ni — yang LEGACY (4413, clone tanpa re-id children) berada
      // ATAS yang modern (runtimeCreateObject). JS switch guna case PERTAMA
      // yang match → `create()` selalu jalankan versi LEGACY → children clone
      // KEPT the template's ids → React key collisions + cloned scripts
      // resolve `self`/`self.parent` ke TEMPLATE punya objects (findObjectById
      // first-match). Kini kedua-dua nama redirect ke runtimeCreateObject
      // (cloneObjectTreeWithNewIds — SEMUA node dapat id baru + initRuntime
      // + relative_to/parent/vx/vy/vrot/tags/props/layer support).
      return runtimeCreateObject(ctx, args, kwargs);
    }
    case "camera_follow": {
      // Camera auto-follow sesuatu object by name.
      // SEMUA objek dengan nama sama akan di-follow — guna yang pertama.
      // Set targetId = null untuk disable follow (manual mode).
      //
      // PARAMETERS (kwargs):
      //   smooth: 0 (instant) hingga 10 (very smooth). Default 0.
      //   offset_x, offset_y: camera target = player pos + offset.
      //     Contoh: offset_y=200 → player render 200px DI BAWAH center screen.
      //     offset_x=-300 → player render 300px DI KIRI center screen.
      //     Default (0, 0) = player di center screen (lama, hardcode).
      //   deadzone: radius dalam mana player boleh gerak TANPA camera follow.
      //     Contoh: deadzone=100 → camera tak gerak selagi player dalam 100px dari
      //     camera target. Bagus untuk platformer — camera tak jitter bila player
      //     gerak sikit. Default 0 (always follow).
      //   limit_x, limit_y: BOUNDARY clamp — camera tidak boleh melepasi nilai ini.
      //     Berguna untuk platformer dengan saiz dunia tetap (camera tak tunjuk
      //     luar level). Gunakan min/max:
      //       camera_follow("Player", limit_x_min=0, limit_x_max=2000, limit_y_min=0, limit_y_max=1000)
      //     Atau guna list format (older style):
      //       camera_follow("Player", limit_x=[0, 2000], limit_y=[0, 1000])
      //     Default: tiada limit (camera boleh pergi mana-mana).
      const targetName = String(args[0] || "");
      if (!targetName) {
        ctx.camera.targetId = null;
        return;
      }
      const target = findObjectByName(ctx, targetName);
      if (target) {
        ctx.camera.targetId = target.id;
        ctx.camera.smooth = kwargs.smooth !== undefined ? Number(kwargs.smooth) : 0;
        // Offset: camera akan center pada (player.x + offset_x, player.y + offset_y)
        ctx.camera.offsetX = kwargs.offset_x !== undefined ? Number(kwargs.offset_x) : 0;
        ctx.camera.offsetY = kwargs.offset_y !== undefined ? Number(kwargs.offset_y) : 0;
        // Deadzone: camera tak gerak selagi player dalam radius ini dari camera target
        ctx.camera.deadzone = kwargs.deadzone !== undefined ? Number(kwargs.deadzone) : 0;
        // === CAMERA LIMITS (clamping) ===
        // Support 4 formats:
        //   1. limit_x=[min, max]  / limit_y=[min, max]  (array)
        //   2. limit_x_min=0, limit_x_max=2000          (separate)
        //   3. limit_x=2000  (only max — min assumed 0)
        //   4. limit_top/bottom/left/right (alias for y_max/y_min/x_min/x_max)
        const parseLimit = (val: any, separateMin: any, separateMax: any): [number | null, number | null] => {
          if (Array.isArray(val) && val.length === 2) {
            return [Number(val[0]), Number(val[1])];
          }
          if (typeof val === "number") {
            return [0, Number(val)];
          }
          const min = separateMin !== undefined ? Number(separateMin) : null;
          const max = separateMax !== undefined ? Number(separateMax) : null;
          return [min, max];
        };
        const [xMin, xMax] = parseLimit(kwargs.limit_x, kwargs.limit_x_min, kwargs.limit_x_max);
        const [yMin, yMax] = parseLimit(kwargs.limit_y, kwargs.limit_y_min, kwargs.limit_y_max);
        // Aliases: top = y_max, bottom = y_min, left = x_min, right = x_max
        ctx.camera.limitXMin = xMin !== null ? xMin : (kwargs.left !== undefined ? Number(kwargs.left) : null);
        ctx.camera.limitXMax = xMax !== null ? xMax : (kwargs.right !== undefined ? Number(kwargs.right) : null);
        ctx.camera.limitYMin = yMin !== null ? yMin : (kwargs.bottom !== undefined ? Number(kwargs.bottom) : null);
        ctx.camera.limitYMax = yMax !== null ? yMax : (kwargs.top !== undefined ? Number(kwargs.top) : null);
        // Zoom (scale) — 1.0 = normal, 2.0 = zoom 2x in, 0.5 = zoom out 2x
        if (kwargs.zoom !== undefined) ctx.camera.zoom = Number(kwargs.zoom);
        if (kwargs.scale !== undefined) ctx.camera.zoom = Number(kwargs.scale);
      } else {
        ctx.camera.targetId = null;
      }
      return;
    }
    case "camera_set_offset": {
      // Update camera follow offset tanpa re-set target.
      // Bagus bila nak dynamically change offset (contoh: boss fight → camera zoom out).
      if (kwargs.offset_x !== undefined) ctx.camera.offsetX = Number(kwargs.offset_x);
      if (kwargs.offset_y !== undefined) ctx.camera.offsetY = Number(kwargs.offset_y);
      if (kwargs.deadzone !== undefined) ctx.camera.deadzone = Number(kwargs.deadzone);
      // Camera limits juga boleh di-update tanpa re-set target
      if (kwargs.limit_x !== undefined) {
        if (Array.isArray(kwargs.limit_x) && kwargs.limit_x.length === 2) {
          ctx.camera.limitXMin = Number(kwargs.limit_x[0]);
          ctx.camera.limitXMax = Number(kwargs.limit_x[1]);
        }
      }
      if (kwargs.limit_y !== undefined) {
        if (Array.isArray(kwargs.limit_y) && kwargs.limit_y.length === 2) {
          ctx.camera.limitYMin = Number(kwargs.limit_y[0]);
          ctx.camera.limitYMax = Number(kwargs.limit_y[1]);
        }
      }
      if (kwargs.limit_x_min !== undefined) ctx.camera.limitXMin = Number(kwargs.limit_x_min);
      if (kwargs.limit_x_max !== undefined) ctx.camera.limitXMax = Number(kwargs.limit_x_max);
      if (kwargs.limit_y_min !== undefined) ctx.camera.limitYMin = Number(kwargs.limit_y_min);
      if (kwargs.limit_y_max !== undefined) ctx.camera.limitYMax = Number(kwargs.limit_y_max);
      if (kwargs.left !== undefined) ctx.camera.limitXMin = Number(kwargs.left);
      if (kwargs.right !== undefined) ctx.camera.limitXMax = Number(kwargs.right);
      if (kwargs.top !== undefined) ctx.camera.limitYMax = Number(kwargs.top);
      if (kwargs.bottom !== undefined) ctx.camera.limitYMin = Number(kwargs.bottom);
      if (kwargs.zoom !== undefined) ctx.camera.zoom = Number(kwargs.zoom);
      if (kwargs.scale !== undefined) ctx.camera.zoom = Number(kwargs.scale);
      return;
    }
    case "camera_set": {
      // Set camera position manually (x, y). Disable auto-follow.
      // Contoh: camera_set(x=500, y=300)
      //         camera_set(x=0, y=0)  — reset ke origin
      ctx.camera.targetId = null;  // disable follow
      if (kwargs.x !== undefined) ctx.camera.x = Number(kwargs.x);
      if (kwargs.y !== undefined) ctx.camera.y = Number(kwargs.y);
      return;
    }
    case "camera_move": {
      // Move camera by delta (dx, dy). Tidak disable follow.
      // Bagus untuk camera shake atau small adjustments.
      // Contoh: camera_move(dx=10, dy=0)
      if (kwargs.dx !== undefined) ctx.camera.x += Number(kwargs.dx);
      if (kwargs.dy !== undefined) ctx.camera.y += Number(kwargs.dy);
      return;
    }
    case "camera_get": {
      // Baca camera position. Returns dict {x, y, targetId, smooth, limits...}.
      // Contoh: cam = camera_get()  → cam.x, cam.y, cam.zoom, cam.limit_x_min
      return {
        x: ctx.camera.x,
        y: ctx.camera.y,
        targetId: ctx.camera.targetId,
        smooth: ctx.camera.smooth,
        offsetX: ctx.camera.offsetX || 0,
        offsetY: ctx.camera.offsetY || 0,
        deadzone: ctx.camera.deadzone || 0,
        zoom: ctx.camera.zoom || 1,
        limit_x_min: ctx.camera.limitXMin ?? null,
        limit_x_max: ctx.camera.limitXMax ?? null,
        limit_y_min: ctx.camera.limitYMin ?? null,
        limit_y_max: ctx.camera.limitYMax ?? null,
      };
    }
    case "camera_shake": {
      // Camera shake effect — random offset selama 'duration' saat.
      // Contoh: camera_shake(20, 0.3) → shake 20px selama 0.3s
      //         camera_shake(10, 4.2) → shake 10px selama 4.2s
      // FIX: guna setCameraShake callback supaya state ditulis ke runStateRef
      // (persistent), bukan ctx.cameraShake (temporary, hilang antara calls).
      const intensity = Math.max(0, Number(args[0] ?? kwargs.intensity ?? 10));
      const duration = Math.max(0.01, Number(args[1] ?? kwargs.duration ?? 0.3));
      if (ctx.setCameraShake) {
        ctx.setCameraShake(intensity, duration * 1000);
      } else {
        // Fallback: write to ctx.cameraShake (might not persist)
        if (!ctx.cameraShake) ctx.cameraShake = { intensity: 0, until: 0 };
        ctx.cameraShake.intensity = intensity;
        ctx.cameraShake.until = performance.now() + duration * 1000;
      }
      return;
    }
    // FIX: These builtins were ONLY in runtimeGetAttr (used by AST evaluator)
    // but MISSING from execBuiltinCall (used by bytecode VM). This caused them
    // to return undefined in bytecode mode — affecting BOTH editor and standalone.
    // Adding them here ensures they work in both execution paths.
    case "find_obj": {
      // Returns the OBJECT INSTANCE (not just the ID) so callers can do
      // `target = find_obj(name); target.props.nyawa -= 1` directly.
      // Accepts either a NAME or an ID (auto-detect: try by-id first,
      // fall back to by-name).
      const arg = String(args[0] || "");
      if (!arg) return null;
      // Try as ID first (covers `find_obj(collision_id)` pattern)
      const byId = findObjectById(ctx, arg);
      if (byId) return byId;
      // Fall back to by-name (covers `find_obj("Pokok")` pattern)
      const byName = findObjectByName(ctx, arg);
      return byName || null;
    }
    case "find_obj_by_id": {
      // Returns the OBJECT INSTANCE by ID (so callers can do
      // `target.props.NAME` directly without an extra dereference).
      const target = findObjectById(ctx, String(args[0] || ""));
      return target || null;
    }
    case "obj_exists": {
      const key = String(args[0] || "");
      const byId = findObjectById(ctx, key);
      const byName = findObjectByName(ctx, key);
      return !!(byId || byName);
    }
    case "obj_count": {
      const targetName = String(args[0] || "");
      if (!targetName) return ctx.objects?.length || 0;
      return findObjectByNameAll(ctx, targetName).length;
    }
    case "find_obj_all": {
      // Returns ALL object instances with the given name (or tag/layer).
      // Used for the "central manager" pattern: ONE script manages ALL
      // instances of an object type, instead of each instance having its
      // own script. This drastically reduces per-frame script execution:
      //   - Without: 10 Pokok × 1 script = 10 tick scripts per frame
      //   - With: 1 manager script with `for p in find_obj_all("Pokok")`
      //
      // Accepts:
      //   find_obj_all("Pokok")          → all objects named "Pokok"
      //   find_obj_all("#enemy")         → all objects tagged "enemy"
      //   find_obj_all(".platform")      → all objects on layer "platform"
      const nameOrPath = String(args[0] || "");
      if (!nameOrPath) return [];
      return findObjectByNameAll(ctx, nameOrPath);
    }
    case "get_prop": {
      const targetName = String(args[0] || "");
      const propName = String(args[1] || "");
      const target = findObjectByName(ctx, targetName) || findObjectById(ctx, targetName);
      if (!target) return undefined;
      if (propName === "x") return target.transform?.x;
      if (propName === "y") return target.transform?.y;
      if (propName === "name") return target.name;
      if (propName === "id") return target.id;
      return (target as any)[propName];
    }
    case "collide_with": {
      const targetName = String(args[0] || "");
      const self = findObjectById(ctx, ctx.objId || "");
      if (!self) return false;
      const collA = self.components?.find((c: any) => c.type === "collision");
      if (!collA) return false;
      const other = findObjectByName(ctx, targetName);
      if (!other) return false;
      const collB = other.components?.find((c: any) => c.type === "collision");
      if (!collB) return false;
      const ax = Number(self.transform?.x || 0), ay = Number(self.transform?.y || 0);
      const bx = Number(other.transform?.x || 0), by = Number(other.transform?.y || 0);
      const aw = Math.abs(Number(self.transform?.sX || 50)) / 2;
      const ah = Math.abs(Number(self.transform?.sY || 50)) / 2;
      const bw = Math.abs(Number(other.transform?.sX || 50)) / 2;
      const bh = Math.abs(Number(other.transform?.sY || 50)) / 2;
      return Math.abs(ax - bx) < (aw + bw) && Math.abs(ay - by) < (ah + bh);
    }
    case "destroy": {
      if (!obj) return;
      (obj as any)._destroyed = true;
      return;
    }
    // NOTE: `create` / `create_obj` are handled EARLY in this switch (they
    // redirect to runtimeCreateObject). This second case used to be the
    // modern implementation but was SHADOWED by the legacy one above —
    // removed now that the early case delegates correctly.
    case "play_sound": {
      const id = String(args[0] || "");
      const vol = args[1] !== undefined ? Number(args[1]) : 1;
      // Pre-check: does this asset exist? Report if not (dynamic suggestion).
      const stripExt = (n: string) => (n || "").replace(/\.[^/.]+$/, "");
      const found = ctx.assets?.some(
        (a) => a.id === id || a.name === id || stripExt(a.name) === id || a.name === stripExt(id)
      ) ?? false;
      if (!found && id) {
        requireSoundFound(ctx, id, false, "play_sound");
      }
      ctx.playSound(id, vol);
      return;
    }
    case "stop_sound": {
      const id = String(args[0] || "");
      ctx.stopSound?.(id);
      return;
    }
    case "pause_sound": {
      const id = String(args[0] || "");
      ctx.pauseSound?.(id);
      return;
    }
    case "resume_sound": {
      const id = String(args[0] || "");
      ctx.resumeSound?.(id);
      return;
    }
    case "set_volume": {
      const id = String(args[0] || "");
      const vol = args[1] !== undefined ? Number(args[1]) : 1;
      if (!requireNumber(ctx, vol, "vol", "set_volume")) return;
      if (vol < 0 || vol > 1) {
        reportWarning(ctx, `set_volume("${id}", ${vol}) out of range: volume must be between 0 and 1.`);
      }
      ctx.setVolume?.(id, Math.max(0, Math.min(1, vol)));
      return;
    }
    case "loop_sound": {
      const id = String(args[0] || "");
      const loop = args[1] !== undefined ? !!args[1] : true;
      ctx.loopSound?.(id, loop);
      return;
    }
    case "save_ram": {
      // save_ram("key", value) — simpan ke in-memory RAM (volatile, hilang bila app close).
      // RAM boleh transfer data antara scene tanpa persist ke disk.
      const key = String(args[0] || "");
      if (!key) {
        reportWarning(ctx, "save_ram() failed: key cannot be empty.");
        return;
      }
      const value = args[1] === undefined ? null : args[1];
      ctx.globalRAM[key] = value;
      return;
    }
    case "load_ram": {
      // load_ram("key", "varname", default=0) — baca dari RAM ke variable global.
      // Kalau key tak wujud, guna default value (default null kalau tak specified).
      const key = String(args[0] || "");
      const targetVar = String(args[1] || "");
      if (!key || !targetVar) {
        reportWarning(ctx, `load_ram() failed: key and target variable required.`);
        return;
      }
      const defaultVal = kwargs.default !== undefined ? kwargs.default : (args[2] !== undefined ? args[2] : null);
      ctx.globals[targetVar] = (key in ctx.globalRAM) ? ctx.globalRAM[key] : defaultVal;
      return;
    }
    case "save_storage": {
      // save_storage("key", value) — persist ke localStorage (survive app restart).
      // ANDROID APK NOTE: WebView mesti enable setDomStorageEnabled(true) dalam Java,
      // kalau tak localStorage tak akan berfungsi (data hilang/tak tersimpan).
      // Quota ~5MB typically — cukup untuk game state (highscore, settings, save data).
      const key = String(args[0] || "");
      if (!key) {
        reportWarning(ctx, "save_storage() failed: key cannot be empty.");
        return;
      }
      const value = args[1] === undefined ? null : args[1];
      try {
        if (typeof localStorage === "undefined") {
          reportError(ctx, "save_storage() failed: localStorage not available. In Android APK, enable WebSettings.setDomStorageEnabled(true).");
          return;
        }
        localStorage.setItem(`${storagePrefix(ctx)}${key}`, JSON.stringify(value));
      } catch (storageErr: any) {
        // Quota exceeded, private browsing mode, atau WebView storage disabled.
        reportError(ctx, `save_storage("${key}") failed: ${storageErr?.message || "storage error"}. Check WebView DOM storage settings.`);
      }
      return;
    }
    case "load_storage": {
      // load_storage("key", "varname", default=0) — baca dari localStorage.
      // Kalau key tak wujud atau storage error, guna default value.
      const key = String(args[0] || "");
      const targetVar = String(args[1] || "");
      if (!key || !targetVar) {
        reportWarning(ctx, `load_storage() failed: key and target variable required.`);
        return;
      }
      const defaultVal = kwargs.default !== undefined ? kwargs.default : (args[2] !== undefined ? args[2] : null);
      try {
        if (typeof localStorage === "undefined") {
          reportWarning(ctx, "load_storage() failed: localStorage not available. Returning default value.");
          ctx.globals[targetVar] = defaultVal;
          return;
        }
        const raw = readPersistentStorage(ctx, key);
        if (raw === null) {
          ctx.globals[targetVar] = defaultVal;
        } else {
          ctx.globals[targetVar] = JSON.parse(raw);
        }
      } catch (loadErr: any) {
        // JSON parse error (corrupt data) atau storage disabled.
        reportWarning(ctx, `load_storage("${key}") failed: ${loadErr?.message || "parse error"}. Returning default.`);
        ctx.globals[targetVar] = defaultVal;
      }
      return;
    }
    case "has_storage": {
      // has_storage("key") → return True kalau key wujud dalam storage, False kalau takde.
      // Berguna untuk check "first run" (kalau takde save → show tutorial).
      const key = String(args[0] || "");
      if (!key) return false;
      try {
        if (typeof localStorage === "undefined") return false;
        return readPersistentStorage(ctx, key) !== null;
      } catch {
        return false;
      }
    }
    case "clear_storage": {
      // clear_storage("key") — delete satu key dari storage.
      // clear_storage() tanpa args → delete SEMUA game keys (reset save data).
      // Berguna untuk "Reset Progress" button dalam settings.
      try {
        if (typeof localStorage === "undefined") {
          reportWarning(ctx, "clear_storage() failed: localStorage not available.");
          return;
        }
        const key = args[0] !== undefined ? String(args[0]) : null;
        if (key) {
          localStorage.removeItem(`${storagePrefix(ctx)}${key}`);
        } else {
          // Only clear this game's namespaced saves — never another project.
          const prefix = storagePrefix(ctx);
          const toRemove: string[] = [];
          for (let i = 0; i < localStorage.length; i++) {
            const storedKey = localStorage.key(i);
            if (storedKey && storedKey.startsWith(prefix)) toRemove.push(storedKey);
          }
          toRemove.forEach((storedKey) => localStorage.removeItem(storedKey));
        }
      } catch (clearErr: any) {
        reportWarning(ctx, `clear_storage() failed: ${clearErr?.message || "storage error"}`);
      }
      return;
    }
    // ===== Game localization =====
    // tr("menu.play", "Play", player=g.name) → translated string with {player} substitution.
    case "tr":
    case "translate": {
      const key = String(args[0] ?? "");
      const fallback = args.length > 1 && args[1] !== undefined ? String(args[1]) : key;
      const variables: Record<string, unknown> = { ...kwargs };
      if (ctx.translate) return ctx.translate(key, fallback, variables);
      return translateGameText(ctx.localization, key, ctx.activeLocale, fallback, variables);
    }
    case "set_locale": {
      const requested = String(args[0] ?? "");
      if (!requested) return ctx.activeLocale || "";
      const resolved = ctx.setLocale
        ? ctx.setLocale(requested)
        : resolveGameLocale(ctx.localization, requested);
      ctx.activeLocale = resolved;
      return resolved;
    }
    case "get_locale":
      return ctx.activeLocale || resolveGameLocale(ctx.localization);
    case "available_locales":
      return (ctx.localization?.languages || []).map((file) => file.locale);
    case "has_translation":
      return hasGameTranslation(ctx.localization, String(args[0] ?? ""), ctx.activeLocale);

    case "load_scene": {
      const sceneName = String(args[0] || "");
      ctx.loadSceneTarget = sceneName;
      return;
    }
    case "stream_scene": {
      // stream_scene("Level2", signal="level2_loaded")
      // Mirip Godot SceneStreaming — preload scene lain tanpa unload scene semasa.
      // Berguna untuk map besar: preload chunk sebelum player sampai.
      // Scene dimuat secara async (simulasi delay), progress di-track di
      // ctx.loadingProgress. Bila siap, signal callback di-fire via event_load_scene.
      const sceneName = String(args[0] || "");
      const signalName = String(kwargs.signal || kwargs.on_loaded || `${sceneName}_loaded`);
      if (!sceneName) return;
      if (!ctx.streamSceneQueue) ctx.streamSceneQueue = [];
      if (!ctx.loadingProgress) ctx.loadingProgress = {};
      // Skip kalau dah dalam queue atau dah loaded
      if (ctx.streamSceneQueue.some(q => q.name === sceneName)) return;
      if (ctx.loadingProgress[sceneName] >= 1) return;
      ctx.streamSceneQueue.push({ name: sceneName, signal: signalName });
      ctx.loadingProgress[sceneName] = 0;
      return;
    }
    case "merge_streamed_scene": {
      // merge_streamed_scene("Level2")                           → root, no offset
      // merge_streamed_scene("Level2", parent="Node1")           → child of Node1
      // merge_streamed_scene("Level2", x=500, y=0, rot=90)       → root + transform offset
      // merge_streamed_scene("Level2", parent="World", x=500)    → child + offset
      //
      // UPGRADE: Transform offset support. Bila x/y/rot/sX/sY specified, sebuah
      // wrapper Node auto-created dengan transform tersebut, dan streamed objects
      // attach sebagai children of wrapper. Ini penting untuk map chunking —
      // setiap chunk perlu berada di posisi dunia berbeza.
      //
      // Contoh: Chunk1 di (0,0), Chunk2 di (1000,0), Chunk3 di (2000,0)
      // Gerakkan wrapper → semua objects dalam chunk ikut.
      const sceneName = String(args[0] || "");
      if (!sceneName || !ctx.loadingProgress) return;
      const progress = ctx.loadingProgress[sceneName] ?? 0;
      if (progress < 1) {
        reportWarning(ctx, `merge_streamed_scene("${sceneName}") failed: scene not fully loaded yet (${Math.round(progress * 100)}%). Wait for signal first.`);
        return;
      }
      const parentName = kwargs.parent ? String(kwargs.parent) : (args[1] ? String(args[1]) : "");
      // Transform offset — kalau ada salah satu, auto-create wrapper node.
      const hasOffset = kwargs.x !== undefined || kwargs.y !== undefined ||
                        kwargs.rot !== undefined || kwargs.sX !== undefined || kwargs.sY !== undefined;
      // Validate parent exists (kalau specified).
      if (parentName) {
        const findNode = (objs: any[]): any => {
          for (const o of objs || []) {
            if (o.name === parentName || o.id === parentName) return o;
            if (o.children) {
              const found = findNode(o.children);
              if (found) return found;
            }
          }
          return null;
        };
        const parent = findNode(ctx.objects);
        if (!parent) {
          reportWarning(ctx, `merge_streamed_scene("${sceneName}", parent="${parentName}") failed: parent node "${parentName}" not found in current scene. Attaching to root instead.`);
        }
      }
      // Mark untuk merge — akan di-process oleh useScriptRunner tick
      if (!ctx.streamCompleted) ctx.streamCompleted = [];
      ctx.streamCompleted.push({
        name: sceneName, signal: "", parent: parentName,
        offset: hasOffset ? {
          x: kwargs.x !== undefined ? Number(kwargs.x) : 0,
          y: kwargs.y !== undefined ? Number(kwargs.y) : 0,
          rot: kwargs.rot !== undefined ? Number(kwargs.rot) : 0,
          sX: kwargs.sX !== undefined ? Number(kwargs.sX) : 1,
          sY: kwargs.sY !== undefined ? Number(kwargs.sY) : 1,
        } : null,
      });
      return;
    }
    case "unload_streamed_scene": {
      // unload_streamed_scene("Level2")
      // Buang semua objects yang berasal dari scene streamed tersebut.
      // Berguna untuk open world — unload chunk yang player dah jauh tinggalkan.
      const sceneName = String(args[0] || "");
      if (!sceneName) return;
      if (ctx.loadingProgress) delete ctx.loadingProgress[sceneName];
      // Cancel queued/completed work too; otherwise the old simulated loader
      // could recreate a scene after `unload_streamed_scene()`.
      if (ctx.streamSceneQueue) {
        const pending = ctx.streamSceneQueue.filter((entry) => entry.name !== sceneName);
        ctx.streamSceneQueue.splice(0, ctx.streamSceneQueue.length, ...pending);
      }
      if (ctx.streamCompleted) {
        const pendingMerge = ctx.streamCompleted.filter((entry) => entry.name !== sceneName);
        ctx.streamCompleted.splice(0, ctx.streamCompleted.length, ...pendingMerge);
      }
      // Mark semua objects dengan _streamedFrom === sceneName untuk destroy
      const markStreamedForDestroy = (objs: any[]) => {
        for (const o of objs || []) {
          if (o._streamedFrom === sceneName) o._destroyed = true;
          if (o.children) markStreamedForDestroy(o.children);
        }
      };
      markStreamedForDestroy(ctx.objects);
      return;
    }
    case "get_loading_progress": {
      // get_loading_progress("Level2") → return 0..1 (0=baru mula, 1=siap)
      // Baca progress loading untuk scene yang sedang di-stream.
      // Gunakan untuk display loading bar di UI.
      const sceneName = String(args[0] || "");
      if (!sceneName || !ctx.loadingProgress) return 0;
      return ctx.loadingProgress[sceneName] ?? 0;
    }
    case "is_scene_loaded": {
      // is_scene_loaded("Level2") → return True kalau dah fully loaded, False kalau belum
      const sceneName = String(args[0] || "");
      if (!sceneName || !ctx.loadingProgress) return false;
      return (ctx.loadingProgress[sceneName] ?? 0) >= 1;
    }
    case "get_active_scene": {
      // get_active_scene() → return nama scene semasa
      // Berguna untuk logic yang bergantung pada scene (e.g., music berbeza per scene)
      const activeId = (ctx as any)._activeSceneId || "";
      const scene = ctx.scenes?.find((s: any) => s.id === activeId);
      return scene?.name || "";
    }
    case "play_anim": {
      const clipName = String(args[0] || "");
      // Script-only child (node Script bawah sprite) → animasi main pada
      // PARENT sprite, bukan pada node script (yang tak nampak).
      return playAnimationOn(ctx, resolveAnimSelfTarget(ctx), clipName, kwargs);
    }
    case "play_anim_obj": {
      const target = findObjectByName(ctx, String(args[0] || ""));
      const clipName = String(args[1] || "");
      return playAnimationOn(ctx, target, clipName, kwargs);
    }
    case "stop_anim": {
      // Redirect yang sama macam play_anim — lihat resolveAnimSelfTarget.
      return stopAnimationOn(resolveAnimSelfTarget(ctx));
    }
    case "stop_anim_obj": {
      const target = findObjectByName(ctx, String(args[0] || ""));
      return stopAnimationOn(target);
    }
    case "is_anim_playing": {
      const targetName = args.length >= 2 ? String(args[0] || "") : "";
      const clipName = args.length >= 2 ? String(args[1] || "") : (args[0] !== undefined ? String(args[0]) : "");
      const target = targetName ? findObjectByName(ctx, targetName) : resolveAnimSelfTarget(ctx);
      return isAnimationPlayingOn(target, clipName, ctx);
    }
    case "key_down": return keyState(ctx, String(args[0] || ""), "down");
    case "key_pressed": return keyState(ctx, String(args[0] || ""), "pressed");
    case "key_released": return keyState(ctx, String(args[0] || ""), "released");
    case "add_tag": {
      const target = findObjectByName(ctx, String(args[0] || ""));
      if (!target) return false;
      const tag = String(args[1] || "");
      if (!target.tags) target.tags = [];
      if (tag && !target.tags.includes(tag)) target.tags.push(tag);
      return true;
    }
    case "remove_tag": {
      const target = findObjectByName(ctx, String(args[0] || ""));
      if (!target || !target.tags) return false;
      const tag = String(args[1] || "");
      target.tags = target.tags.filter((t: string) => t !== tag);
      return true;
    }
    case "has_tag": {
      const target = findObjectByName(ctx, String(args[0] || ""));
      if (!target) return false;
      return (target.tags || []).includes(String(args[1] || ""));
    }
    case "set_layer": {
      const target = findObjectByName(ctx, String(args[0] || ""));
      if (!target) return false;
      target.layer = String(args[1] || "default");
      return true;
    }
    case "is_grounded": {
      return isGroundedByName(ctx, args[0] !== undefined ? String(args[0]) : undefined);
    }
    case "touch_joystick": {
      return joystickStateFromTouch(
        ctx,
        String(args[0] || ""),
        String(args[1] || ""),
        Number(args[2] ?? kwargs.radius ?? 50),
        Number(kwargs.deadzone ?? 0.1),
        Number(kwargs.outer_radius ?? 0),
        String(kwargs.var ?? args[3] ?? "joy"),
        false,
      );
    }
    case "reset_joystick": {
      return joystickStateFromTouch(
        ctx,
        String(args[0] || ""),
        String(args[1] || ""),
        Number(args[2] ?? kwargs.radius ?? 50),
        Number(kwargs.deadzone ?? 0.1),
        Number(kwargs.outer_radius ?? 0),
        String(kwargs.var ?? args[3] ?? "joy"),
        true,
      );
    }
    case "wait": {
      // wait(seconds) cannot be implemented safely in the current synchronous
      // tree-walker without a coroutine/scheduler. The old implementation used
      // a busy-loop, which froze the browser/game for the whole wait duration.
      // For now: do NOT block. Warn once and let scripts use timer pattern:
      //   if current_time_sec > g.next_time: ...
      const sec = Math.max(0, Number(args[0] || 0));
      if (sec > 0 && !ctx.globals._waitWarningShown) {
        ctx.globals._waitWarningShown = true;
        ctx.log("wait() is temporarily non-blocking. Use current_time_sec timers until coroutine wait is added.", "error");
      }
      ctx.waitUntil = performance.now() + sec * 1000;
      return;
    }
    // ============================================================
    // ADS API — optional native-host bridge. There is deliberately no
    // platform-server fallback: absent a host bridge, both calls fail closed.
    // ============================================================
    case "has_ads": {
      return checkAdsAvailableSync();
    }
    case "play_ad": {
      const adType = args.length === 0 ? "interstitial" : normalizeAdType(args[0]);
      if (!adType) return false;
      return triggerPlayAd(adType);
    }
    case "say":
    case "print":
    case "log": {
      // Support multiple args: print("a", "b", c) → "a b c"
      // say() is an alias for print() — displays a toast/message in the game.
      if (args.length === 0) {
        ctx.log("");
      } else if (args.length === 1) {
        ctx.log(String(args[0] ?? ""));
      } else {
        ctx.log(args.map(a => typeof a === "string" ? a : String(a ?? "")).join(" "));
      }
      return;
    }
    case "print_debug": {
      // print_debug supports two modes:
      //   print_debug("hp", g.hp)                       -> watch mode: hp = 100
      //   print_debug("kanan/kiri: ", kanan, "/", kiri) -> line mode: kanan/kiri: false/false
      if (args.length === 0) return;

      const plain = (v: any): string => {
        if (v === undefined) return "undefined";
        if (v === null) return "None";
        if (typeof v === "boolean") return v ? "true" : "false";
        if (typeof v === "string") return v;
        if (Array.isArray(v)) return `[${v.map(plain).join(", ")}]`;
        if (typeof v === "object") {
          try { return JSON.stringify(v); } catch { return String(v); }
        }
        return String(v);
      };

      if (!ctx.debugVars) ctx.debugVars = {};

      // Multi-arg line mode: concatenate exactly, so string separators like "/"
      // work naturally without forced spaces.
      if (args.length >= 3) {
        const line = args.map(plain).join("");
        const key = String(args[0] || "debug").trim() || "debug";
        ctx.debugVars[key] = { value: line, type: "line", fullLine: line } as any;
        return;
      }

      let label: string;
      let value: any;
      if (args.length === 2) {
        label = String(args[0]);
        value = args[1];
      } else {
        label = "_value";
        value = args[0];
      }

      let actualValue = value;
      if (actualValue === undefined) actualValue = 0;
      let typeStr: string;
      if (actualValue === null) typeStr = "null";
      else if (actualValue === undefined) typeStr = "undefined";
      else if (Array.isArray(actualValue)) typeStr = `list[${actualValue.length}]`;
      else if (typeof actualValue === "object") typeStr = "dict";
      else if (typeof actualValue === "string") typeStr = "string";
      else if (typeof actualValue === "boolean") typeStr = "boolean";
      else if (typeof actualValue === "number") typeStr = Number.isInteger(actualValue) ? "int" : "float";
      else typeStr = typeof actualValue;

      let valStr: string;
      if (typeof actualValue === "string") valStr = `"${actualValue}"`;
      else if (actualValue === null) valStr = "None";
      else if (actualValue === undefined) valStr = "undefined";
      else if (Array.isArray(actualValue)) valStr = `[${actualValue.map(v => typeof v === "string" ? `"${v}"` : plain(v)).join(", ")}]`;
      else if (typeof actualValue === "object") valStr = JSON.stringify(actualValue);
      else valStr = plain(actualValue);

      ctx.debugVars[label] = { value: valStr, type: typeStr };
      return;
    }
    case "clear_debug": {
      // Clear semua print_debug variables while preserving the same object
      // reference used by runStateRef. Reassigning ctx.debugVars would only
      // replace the temporary ctx field and the UI would still show stale vars.
      if (ctx.debugVars) {
        for (const k of Object.keys(ctx.debugVars)) delete ctx.debugVars[k];
      }
      return;
    }
    // ====== DYNAMIC GETTERS ======
    // Baca VALUE dari object lain — supaya variable boleh pegang dynamic data, bukan static.
    // Contoh: g.enemy_x = get_position_x("enemy")  ← ambik position real-time
    case "get_text": {
      // get_text("hp_bar") → return text content from object
      const targetName = String(args[0] || "");
      const target = findObjectByName(ctx, targetName);
      if (!target) {
        requireObjectFound(ctx, targetName, 0, "get_text");
        return "";
      }
      const textComp = target.components?.find((c: any) => c.type === "text");
      if (!textComp) {
        reportWarning(ctx, `get_text("${targetName}") failed: object has no Text component.`);
      }
      return textComp?.text ?? "";
    }
    case "get_position_x": {
      // get_position_x()         → return x position of SELF (the script owner)
      // get_position_x("player") → return x position of named object. Case-insensitive.
      const targetName = String(args[0] || "");
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      if (!target) {
        requireObjectFound(ctx, targetName, 0, "get_position_x");
        return 0;
      }
      return target.transform.x;
    }
    case "get_position_y": {
      const targetName = String(args[0] || "");
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      if (!target) {
        requireObjectFound(ctx, targetName, 0, "get_position_y");
        return 0;
      }
      return target.transform.y;
    }
    case "get_world_x": {
      // get_world_x()            → WORLD x of SELF (local + parent offset)
      // get_world_x("player")    → WORLD x of named object
      const targetName = String(args[0] || "");
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      if (!target) {
        requireObjectFound(ctx, targetName, 0, "get_world_x");
        return 0;
      }
      return getWorldTransform(target, ctx).x;
    }
    case "get_world_y": {
      const targetName = String(args[0] || "");
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      if (!target) {
        requireObjectFound(ctx, targetName, 0, "get_world_y");
        return 0;
      }
      return getWorldTransform(target, ctx).y;
    }
    case "get_world_rotation": {
      const targetName = String(args[0] || "");
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      if (!target) {
        requireObjectFound(ctx, targetName, 0, "get_world_rotation");
        return 0;
      }
      return getWorldTransform(target, ctx).rot;
    }
    case "get_scroll_x": {
      const targetName = String(args[0] || "");
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      return target ? ((target as any).scroll?.x ?? 0) : 0;
    }
    case "get_scroll_y": {
      const targetName = String(args[0] || "");
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      return target ? ((target as any).scroll?.y ?? 0) : 0;
    }
    case "get_velocity_x": {
      // get_velocity_x()         → return vx of SELF
      // get_velocity_x("player") → return vx of named object
      const targetName = String(args[0] || "");
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      if (!target) {
        requireObjectFound(ctx, targetName, 0, "get_velocity_x");
        return 0;
      }
      const vel = ctx.velocities.find((v: any) => v.id === target.id);
      return vel ? vel.vx : 0;
    }
    case "get_velocity_y": {
      const targetName = String(args[0] || "");
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      if (!target) {
        requireObjectFound(ctx, targetName, 0, "get_velocity_y");
        return 0;
      }
      const vel = ctx.velocities.find((v: any) => v.id === target.id);
      return vel ? vel.vy : 0;
    }
    case "get_sprite_url": {
      // get_sprite_url()         → return asset URL of SELF
      // get_sprite_url("player") → return asset URL of named object
      const targetName = String(args[0] || "");
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      if (!target) {
        requireObjectFound(ctx, targetName, 0, "get_sprite_url");
        return "";
      }
      const spriteComp = target.components?.find((c: any) => c.type === "sprite");
      return spriteComp?.assetUrl ?? "";
    }
    case "get_color": {
      // get_color()         → return sprite color of SELF
      // get_color("player") → return sprite color of named object
      const targetName = String(args[0] || "");
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      if (!target) {
        requireObjectFound(ctx, targetName, 0, "get_color");
        return "";
      }
      const spriteComp = target.components?.find((c: any) => c.type === "sprite");
      // Fall back to target.color if no sprite (mirrors `color()` getter behavior).
      return spriteComp?.color ?? target.color ?? "";
    }
    case "get_opacity": {
      // get_opacity()         → return opacity 0..1 of SELF
      // get_opacity("player") → return opacity of named object
      const targetName = String(args[0] || "");
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      if (!target) {
        requireObjectFound(ctx, targetName, 0, "get_opacity");
        return 1;
      }
      return target.transform.opacity ?? 1;
    }
    case "get_rotation": {
      const targetName = String(args[0] || "");
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      if (!target) {
        requireObjectFound(ctx, targetName, 0, "get_rotation");
        return 0;
      }
      return target.transform.rot;
    }
    case "get_scale_x": {
      const targetName = String(args[0] || "");
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      if (!target) {
        requireObjectFound(ctx, targetName, 0, "get_scale_x");
        return 0;
      }
      return target.transform.sX;
    }
    case "get_scale_y": {
      const targetName = String(args[0] || "");
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      if (!target) {
        requireObjectFound(ctx, targetName, 0, "get_scale_y");
        return 0;
      }
      return target.transform.sY;
    }
    case "get_z": {
      const targetName = String(args[0] || "");
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      return target ? (target.transform.z ?? 0) : 0;
    }
    case "get_name": {
      // get_name()         → return name of SELF
      // get_name("o3")      → return name by ID (atau name by name = same)
      const targetId = String(args[0] || "");
      if (!targetId) return obj?.name || "";
      const target = ctx.objects.find((o: any) =>
        o.id === targetId || o.name === targetId
      );
      return target ? target.name : "";
    }
    case "get_id": {
      // get_id()         → return ID of SELF
      // get_id("player") → return ID by name
      const targetName = String(args[0] || "");
      if (!targetName) return obj?.id || "";
      const target = findObjectByName(ctx, targetName);
      return target ? target.id : "";
    }
    case "get_text_color": {
      // get_text_color()         → return text color of SELF
      // get_text_color("hp_bar") → return text color of named object
      const targetName = String(args[0] || "");
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      if (!target) return "";
      const textComp = target.components?.find((c: any) => c.type === "text");
      return textComp?.color ?? "";
    }
    case "get_text_size": {
      const targetName = String(args[0] || "");
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      if (!target) return 0;
      const textComp = target.components?.find((c: any) => c.type === "text");
      return textComp?.fontSize ?? 0;
    }
    case "get_text_font": {
      const targetName = String(args[0] || "");
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      if (!target) return "";
      const textComp = target.components?.find((c: any) => c.type === "text");
      return textComp?.fontFamily ?? "";
    }
    case "get_text_align": {
      const targetName = String(args[0] || "");
      const target = targetName ? findObjectByName(ctx, targetName) : obj;
      if (!target) return "";
      const textComp = target.components?.find((c: any) => c.type === "text");
      return textComp?.align ?? "center";
    }
    case "has_component": {
      // has_component("player", "rigidbody") → true/false
      // has_component("rigidbody")           → check on SELF (NEW)
      const targetName = String(args[0] || "");
      const compType = String(args[1] || "");
      // When only ONE arg given, treat it as compType on self.
      const target = (args.length >= 2 && targetName) ? findObjectByName(ctx, targetName) : obj;
      const checkType = args.length >= 2 ? compType : targetName;
      if (!target) return false;
      return (target.components || []).some((c: any) => c.type === checkType);
    }
    default: {
      // Try expression-level call (math functions, user functions, etc.)
      evalAst(call, ctx);
      return;
    }
  }
}

// ============================================================
// Ads API — optional host/native bridge only. This source tree has no
// ads server or bundled AdMob plugin, so the API fails closed by default.
// ============================================================
type RuntimeAdType = "banner" | "interstitial";
type RuntimeAdsWindow = Window & {
  __sweetforgeHasAds?: () => boolean;
  __sweetforgeShowAd?: (adType: RuntimeAdType) => boolean | Promise<boolean>;
};

function normalizeAdType(value: unknown): RuntimeAdType | null {
  const normalized = String(value ?? "").trim().toLowerCase();
  return normalized === "banner" || normalized === "interstitial" ? normalized : null;
}

function checkAdsAvailableSync(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const hasAds = (window as RuntimeAdsWindow).__sweetforgeHasAds;
    return typeof hasAds === "function" && hasAds() === true;
  } catch {
    return false;
  }
}

function triggerPlayAd(adType: RuntimeAdType = "interstitial"): boolean {
  if (typeof window === "undefined") return false;
  try {
    const showAd = (window as RuntimeAdsWindow).__sweetforgeShowAd;
    if (typeof showAd !== "function") return false;

    const result = showAd(adType);
    if (result && typeof (result as Promise<boolean>).then === "function") {
      // The script VM is synchronous. A Promise cannot prove an ad loaded,
      // appeared, or was watched, so fail closed rather than returning true
      // and accidentally granting a reward before completion.
      void Promise.resolve(result).catch((error) => {
        console.warn("play_ad failed:", error);
      });
      return false;
    }
    return result === true;
  } catch (error) {
    console.warn("play_ad failed:", error);
    return false;
  }
}

// ====== Public API ======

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
