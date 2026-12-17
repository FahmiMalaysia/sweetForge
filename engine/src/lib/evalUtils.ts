import { RenderObject } from "./types";

/**
 * evalExpr — safe expression evaluator untuk expression fields.
 *
 * SECURITY (laporan semakan: "Sistem scripting boleh menjalankan kod berbahaya"):
 * Versi lama guna `new Function("g","l","obj","Math",..., "return " + expr)`.
 * Expression datang daripada DATA PROJEK (boleh dikongsi / di-import), jadi
 * `new Function` = eksekusi JavaScript sewenang-wenangnya dalam app utama —
 * boleh baca localStorage (JWT), fetch mana-mana, dsb.
 *
 * Versi baru: tokenizer + parser (Pratt) + evaluator dengan whitelist ketat.
 *   - Identifier dibenarkan HANYA: positionX, positionY, scaleX, scaleY, angle,
 *     velocityX, velocityY, opacity, g, l, obj, Math  (sama seperti parameter
 *     `new Function` lama — behaviour lama dikekalkan 1:1)
 *   - Panggilan dibenarkan HANYA: obj("Name") dan Math.<method> yang tersenarai
 *   - Akses property disekat: `__proto__`, `constructor`, `prototype`, `eval`,
 *     `Function`, `call`, `apply`, `bind`, `import`, dsb. — ditolak di parser
 *   - Base value untuk akses property mesti plain object / array / Math
 *     (objek DOM, function, class instance — semua ditolak)
 *   - Tiada assignment, tiada `new`, tiada template literal, tiada indexing
 *     melainkan pada array/plain object
 * AST di-cache (Map keyed by expression) supaya hot path per-frame kekal laju.
 */

// ---------------------------------------------------------------------------
// Tokenizer
// ---------------------------------------------------------------------------

type TokType =
  | "num" | "str" | "ident" | "op" | "eof";

interface Tok {
  type: TokType;
  value: string;
}

const TWO_CHAR_OPS = ["**", "<=", ">=", "==", "!=", "&&", "||", "==="];
const ONE_CHAR_OPS = "+-*/%()[]?.:,<>!".split("");

function tokenize(src: string): Tok[] {
  const toks: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === " " || c === "\t" || c === "\n" || c === "\r") { i++; continue; }
    // Number: 123, 1.5, .5, 1e3
    if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(src[i + 1] || ""))) {
      let j = i;
      while (j < src.length && /[0-9.]/.test(src[j])) j++;
      if (src[j] === "e" || src[j] === "E") {
        let k = j + 1;
        if (src[k] === "+" || src[k] === "-") k++;
        if (/[0-9]/.test(src[k] || "")) { j = k; while (j < src.length && /[0-9]/.test(src[j])) j++; }
      }
      toks.push({ type: "num", value: src.slice(i, j) });
      i = j;
      continue;
    }
    // Identifier / keyword
    if (/[A-Za-z_]/.test(c)) {
      let j = i;
      while (j < src.length && /[A-Za-z0-9_]/.test(src[j])) j++;
      toks.push({ type: "ident", value: src.slice(i, j) });
      i = j;
      continue;
    }
    // String '...' atau "..."
    if (c === "'" || c === '"') {
      let j = i + 1;
      let out = "";
      while (j < src.length && src[j] !== c) {
        if (src[j] === "\\" && j + 1 < src.length) {
          const n = src[j + 1];
          out += n === "n" ? "\n" : n === "t" ? "\t" : n;
          j += 2;
        } else {
          out += src[j];
          j++;
        }
      }
      if (j >= src.length) throw new Error("Unterminated string in expression");
      toks.push({ type: "str", value: out });
      i = j + 1;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (TWO_CHAR_OPS.includes(two)) { toks.push({ type: "op", value: two }); i += 2; continue; }
    const one = src[i];
    if (ONE_CHAR_OPS.includes(one)) { toks.push({ type: "op", value: one }); i += 1; continue; }
    throw new Error(`Unexpected character '${c}' in expression`);
  }
  toks.push({ type: "eof", value: "" });
  return toks;
}

// ---------------------------------------------------------------------------
// Parser → AST
// ---------------------------------------------------------------------------

type Node =
  | { k: "num"; v: number }
  | { k: "str"; v: string }
  | { k: "bool"; v: boolean }
  | { k: "ident"; name: string }
  | { k: "member"; obj: Node; prop: string; computed?: false }
  | { k: "index"; obj: Node; idx: Node }
  | { k: "call"; callee: Node; args: Node[] }
  | { k: "unary"; op: string; arg: Node }
  | { k: "bin"; op: string; l: Node; r: Node }
  | { k: "cond"; test: Node; cons: Node; alt: Node };

class Parser {
  private toks: Tok[];
  private pos = 0;
  constructor(src: string) { this.toks = tokenize(src); }

  private peek(): Tok { return this.toks[this.pos]; }
  private next(): Tok { return this.toks[this.pos++]; }
  private isOp(op: string): boolean {
    const t = this.peek();
    return t.type === "op" && t.value === op;
  }
  private eatOp(op: string): boolean {
    const t = this.peek();
    if (t.type === "op" && t.value === op) { this.pos++; return true; }
    // Keyword aliases untuk user gaya Python
    if (op === "&&" && t.type === "ident" && t.value === "and") { this.pos++; return true; }
    if (op === "||" && t.type === "ident" && t.value === "or") { this.pos++; return true; }
    if (op === "-" && t.type === "ident" && t.value === "not") { this.pos++; return true; }
    return false;
  }
  private eatEq(op: string): boolean {
    const t = this.peek();
    if (t.type === "op" && (t.value === op || (op === "==" && t.value === "===") || (op === "!=" && t.value === "!=="))) { this.pos++; return true; }
    return false;
  }

  parse(): Node {
    const n = this.parseTernary();
    const t = this.peek();
    if (t.type !== "eof") throw new Error(`Unexpected '${t.value}' in expression`);
    return n;
  }

  private parseTernary(): Node {
    const test = this.parseOr();
    if (this.eatOp("?")) {
      const cons = this.parseTernary();
      if (!this.eatOp(":")) throw new Error("Expected ':' in ternary expression");
      const alt = this.parseTernary();
      return { k: "cond", test, cons, alt };
    }
    return test;
  }

  private parseOr(): Node {
    let l = this.parseAnd();
    while (this.eatOp("||")) l = { k: "bin", op: "||", l, r: this.parseAnd() };
    return l;
  }

  private parseAnd(): Node {
    let l = this.parseEquality();
    while (this.eatOp("&&")) l = { k: "bin", op: "&&", l, r: this.parseEquality() };
    return l;
  }

  private parseEquality(): Node {
    let l = this.parseRelational();
    for (;;) {
      if (this.eatEq("==")) l = { k: "bin", op: "==", l, r: this.parseRelational() };
      else if (this.eatEq("!=")) l = { k: "bin", op: "!=", l, r: this.parseRelational() };
      else return l;
    }
  }

  private parseRelational(): Node {
    let l = this.parseAdditive();
    for (;;) {
      if (this.eatOp("<=")) l = { k: "bin", op: "<=", l, r: this.parseAdditive() };
      else if (this.eatOp(">=")) l = { k: "bin", op: ">=", l, r: this.parseAdditive() };
      else if (this.eatOp("<")) l = { k: "bin", op: "<", l, r: this.parseAdditive() };
      else if (this.eatOp(">")) l = { k: "bin", op: ">", l, r: this.parseAdditive() };
      else return l;
    }
  }

  private parseAdditive(): Node {
    let l = this.parseMultiplicative();
    for (;;) {
      if (this.eatOp("+")) l = { k: "bin", op: "+", l, r: this.parseMultiplicative() };
      else if (this.eatOp("-")) l = { k: "bin", op: "-", l, r: this.parseMultiplicative() };
      else return l;
    }
  }

  private parseMultiplicative(): Node {
    let l = this.parseUnary();
    for (;;) {
      if (this.eatOp("*")) l = { k: "bin", op: "*", l, r: this.parseUnary() };
      else if (this.eatOp("/")) l = { k: "bin", op: "/", l, r: this.parseUnary() };
      else if (this.eatOp("%")) l = { k: "bin", op: "%", l, r: this.parseUnary() };
      else return l;
    }
  }

  private parseUnary(): Node {
    if (this.eatOp("-")) return { k: "unary", op: "-", arg: this.parseUnary() };
    if (this.eatOp("!")) return { k: "unary", op: "!", arg: this.parseUnary() };
    return this.parsePower();
  }

  private parsePower(): Node {
    const base = this.parsePostfix();
    if (this.eatOp("**")) return { k: "bin", op: "**", l: base, r: this.parseUnary() };
    return base;
  }

  private parsePostfix(): Node {
    let n = this.parsePrimary();
    for (;;) {
      if (this.eatOp(".")) {
        const t = this.next();
        if (t.type !== "ident") throw new Error("Expected property name after '.'");
        n = { k: "member", obj: n, prop: t.value };
      } else if (this.eatOp("[")) {
        const idx = this.parseTernary();
        if (!this.eatOp("]")) throw new Error("Expected ']' in expression");
        n = { k: "index", obj: n, idx };
      } else if (this.isOp("(")) {
        // Call — callee mesti melalui whitelist di evalNode (obj / Math.x).
        this.pos++;
        const args: Node[] = [];
        if (!this.isOp(")")) {
          args.push(this.parseTernary());
          while (this.eatOp(",")) args.push(this.parseTernary());
        }
        if (!this.eatOp(")")) throw new Error("Expected ')' after arguments");
        n = { k: "call", callee: n, args };
      } else return n;
    }
  }

  private parsePrimary(): Node {
    const t = this.next();
    if (t.type === "num") return { k: "num", v: parseFloat(t.value) };
    if (t.type === "str") return { k: "str", v: t.value };
    if (t.type === "ident") {
      if (t.value === "true") return { k: "bool", v: true };
      if (t.value === "false") return { k: "bool", v: false };
      return { k: "ident", name: t.value };
    }
    if (t.type === "op" && t.value === "(") {
      const inner = this.parseTernary();
      if (!this.eatOp(")")) throw new Error("Expected ')' in expression");
      return inner;
    }
    throw new Error(`Unexpected '${t.value || "end of expression"}'`);
  }
}

// ---------------------------------------------------------------------------
// Evaluator — whitelist ketat
// ---------------------------------------------------------------------------

/** Identifier yang dibenarkan — EXACT sama seperti parameter `new Function` lama. */
const ALLOWED_IDENTS = new Set([
  "positionX", "positionY", "scaleX", "scaleY", "angle",
  "velocityX", "velocityY", "opacity",
  "g", "l", "obj", "Math",
]);

/** Method Math yang dibenarkan dipanggil daripada expression. */
const ALLOWED_MATH_FNS = new Set([
  "sin", "cos", "tan", "asin", "acos", "atan", "atan2",
  "abs", "floor", "ceil", "round", "trunc", "sign",
  "sqrt", "cbrt", "pow", "exp", "log", "log2", "log10",
  "min", "max", "hypot", "random",
]);

/** Constant Math yang dibenarkan dibaca (bukan panggilan). */
const ALLOWED_MATH_CONSTS = new Set(["PI", "E"]);

/** Property yang SENTIASA ditolak (prototype pollution / escape vectors). */
const BLOCKED_PROPS = new Set([
  "__proto__", "constructor", "prototype", "eval", "Function",
  "call", "apply", "bind", "import", "globalThis", "window",
  "document", "localStorage", "sessionStorage", "indexedDB",
  "fetch", "XMLHttpRequest", "WebSocket", "require", "process",
  "__defineGetter__", "__defineSetter__", "toString", "valueOf",
  "hasOwnProperty", "propertyIsEnumerable", "toLocaleString",
]);

function isPlainContainer(v: unknown): boolean {
  if (v === null || v === undefined) return false;
  if (Array.isArray(v)) return true;
  if (typeof v !== "object") return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

interface EvalEnv {
  g: any;
  l: any;
  obj: (name: string) => any;
  vars: Record<string, number>;
}

function evalNode(n: Node, env: EvalEnv): unknown {
  switch (n.k) {
    case "num": return n.v;
    case "str": return n.v;
    case "bool": return n.v;
    case "ident": {
      if (!ALLOWED_IDENTS.has(n.name)) {
        throw new Error(`Unknown variable '${n.name}'`);
      }
      if (n.name === "Math") return Math; // sentinel — member access di-filter di bawah
      if (n.name === "obj") return { __isObjFn: true };
      if (n.name === "g") return env.g;
      if (n.name === "l") return env.l;
      return env.vars[n.name];
    }
    case "member": {
      // Sentinel obj → hanya dibenarkan bila DIPANGGIL; akses .prop padanya ditolak.
      const base = evalNode(n.obj, env);
      if (base && (base as any).__isObjFn) {
        throw new Error("'obj' ialah function — guna obj('Nama') untuk akses object lain");
      }
      if (n.obj.k === "ident" && n.obj.name === "Math") {
        if (!ALLOWED_MATH_FNS.has(n.prop) && !ALLOWED_MATH_CONSTS.has(n.prop)) {
          throw new Error(`Math.${n.prop} tidak dibenarkan`);
        }
        return (Math as any)[n.prop];
      }
      if (typeof n.prop === "string" && BLOCKED_PROPS.has(n.prop)) {
        throw new Error(`Property '${n.prop}' tidak dibenarkan dalam expression`);
      }
      if (!isPlainContainer(base)) {
        throw new Error(`Cannot read property '${n.prop}' of this value`);
      }
      return (base as any)[n.prop];
    }
    case "index": {
      const base = evalNode(n.obj, env);
      const idx = evalNode(n.idx, env);
      // Math pun mesti melalui whitelist walaupun guna bentuk ["sin"].
      if (base === Math) {
        if (typeof idx !== "string" || (!ALLOWED_MATH_FNS.has(idx) && !ALLOWED_MATH_CONSTS.has(idx))) {
          throw new Error(`Math.${String(idx)} tidak dibenarkan`);
        }
        return (Math as any)[idx];
      }
      if (typeof idx === "string" && BLOCKED_PROPS.has(idx)) {
        throw new Error(`Property '${idx}' tidak dibenarkan dalam expression`);
      }
      if (!isPlainContainer(base)) {
        throw new Error("Cannot index this value");
      }
      return (base as any)[idx as any];
    }
    case "call": {
      // Whitespace call: HANYA obj("Name") dan Math.<method>(...).
      const c = n.callee;
      if (c.k === "ident" && c.name === "obj") {
        const args = n.args.map((a) => evalNode(a, env));
        if (args.length !== 1 || typeof args[0] !== "string") {
          throw new Error("obj('Nama') perlukan SATU nama object (string)");
        }
        return env.obj(args[0]);
      }
      if (c.k === "member" && c.obj.k === "ident" && c.obj.name === "Math") {
        if (!ALLOWED_MATH_FNS.has(c.prop)) {
          throw new Error(`Math.${c.prop}() tidak dibenarkan`);
        }
        const args = n.args.map((a) => evalNode(a, env)) as number[];
        const fn = (Math as any)[c.prop];
        return fn.apply(Math, args);
      }
      throw new Error("Panggilan function ini tidak dibenarkan dalam expression (hanya obj('...') dan Math.xxx)");
    }
    case "unary": {
      const v = evalNode(n.arg, env);
      if (n.op === "-") return -(v as number);
      return !(v as boolean);
    }
    case "bin": {
      const l = evalNode(n.l, env);
      // Short-circuit untuk && / ||
      if (n.op === "&&") return truthy(l) ? evalNode(n.r, env) : l;
      if (n.op === "||") return truthy(l) ? l : evalNode(n.r, env);
      const r = evalNode(n.r, env);
      switch (n.op) {
        case "+": return (l as any) + (r as any);
        case "-": return (l as number) - (r as number);
        case "*": return (l as number) * (r as number);
        case "/": return (l as number) / (r as number);
        case "%": return (l as number) % (r as number);
        case "**": return Math.pow(l as number, r as number);
        case "==": return l === r || (l == r);
        case "!=": return !(l === r || (l == r));
        case "<": return (l as number) < (r as number);
        case ">": return (l as number) > (r as number);
        case "<=": return (l as number) <= (r as number);
        case ">=": return (l as number) >= (r as number);
        default: throw new Error(`Operator '${n.op}' tidak disokong`);
      }
    }
    case "cond": {
      return truthy(evalNode(n.test, env)) ? evalNode(n.cons, env) : evalNode(n.alt, env);
    }
  }
}

function truthy(v: unknown): boolean {
  return !!v;
}

// AST cache — expression fields dieval per-frame; jangan re-parse setiap tick.
const astCache = new Map<string, Node>();
const AST_CACHE_MAX = 500;

function parseCached(processed: string): Node {
  const hit = astCache.get(processed);
  if (hit) return hit;
  const ast = new Parser(processed).parse();
  if (astCache.size >= AST_CACHE_MAX) {
    // Evict oldest (FIFO) — cukup untuk pattern penggunaan UI.
    const first = astCache.keys().next().value;
    if (first !== undefined) astCache.delete(first);
  }
  astCache.set(processed, ast);
  return ast;
}

// ---------------------------------------------------------------------------
// Public API — signature & semantics dikekalkan dari versi lama
// ---------------------------------------------------------------------------

export const evalExpr = (
  expr: string,
  ctx: any,
  objects: RenderObject[] = [],
  velocities: any[] = [],
  currentObjId?: string,
) => {
  if (!expr || expr === "none") return null;
  try {
    const objFn = (name: string) => {
      const o = objects.find((ob) => ob.name === name);
      if (!o)
        return { x: 0, y: 0, scale_x: 0, scale_y: 0, angle: 0, vx: 0, vy: 0, positionX: 0, positionY: 0, scaleX: 0, scaleY: 0, velocityX: 0, velocityY: 0 };
      const vel = velocities.find((v) => v.id === o.id) || { vx: 0, vy: 0 };
      return {
        x: o.transform.x,
        y: o.transform.y,
        scale_x: o.transform.sX,
        scale_y: o.transform.sY,
        angle: o.transform.rot,
        vx: vel.vx,
        vy: vel.vy,
        positionX: o.transform.x,
        positionY: o.transform.y,
        scaleX: o.transform.sX,
        scaleY: o.transform.sY,
        velocityX: vel.vx,
        velocityY: vel.vy,
      };
    };

    let positionX = 0, positionY = 0, scaleX = 100, scaleY = 100, angle = 0, velocityX = 0, velocityY = 0, opacity = 1;
    if (currentObjId) {
      const o = objects.find(ob => ob.id === currentObjId);
      if (o) {
        const vel = velocities.find((v) => v.id === o.id) || { vx: 0, vy: 0 };
        positionX = o.transform.x;
        positionY = o.transform.y;
        scaleX = o.transform.sX;
        scaleY = o.transform.sY;
        angle = o.transform.rot;
        opacity = o.transform.opacity ?? 1;
        velocityX = vel.vx;
        velocityY = vel.vy;
      }
    }

    let processedExpr = expr
      .replace(/position\s*x/ig, "positionX")
      .replace(/position\s*y/ig, "positionY")
      .replace(/scale\s*x/ig, "scaleX")
      .replace(/scale\s*y/ig, "scaleY")
      .replace(/velocity\s*x/ig, "velocityX")
      .replace(/velocity\s*y/ig, "velocityY")
      // FIX (M4): Use word-boundary regex so we don't corrupt variable names
      // that happen to contain the substring "TRUE" / "FALSE" (e.g. HAS_TRUE_FLAG
      // would have been rewritten to HAS_true_FLAG → ReferenceError).
      .replace(/\bTRUE\b/g, "true")
      .replace(/\bFALSE\b/g, "false");

    const ast = parseCached(processedExpr);
    const env: EvalEnv = {
      g: ctx.g,
      l: ctx.l,
      obj: objFn,
      vars: { positionX, positionY, scaleX, scaleY, angle, velocityX, velocityY, opacity },
    };
    const res = evalNode(ast, env);
    if (res === undefined) {
      throw new Error(`Expression evaluated to undefined. Check if a variable you are using exists.`);
    }
    if (typeof res === "number" && isNaN(res)) {
      throw new Error(`Expression evaluated to NaN.`);
    }
    return res;
  } catch (e: any) {
    throw new Error(`Expression '${expr}' error: ${e.message}`);
  }
};
