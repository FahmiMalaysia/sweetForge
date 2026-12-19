/**
 * Bytecode Compiler + VM untuk Python Custom script engine.
 *
 * ARSITEKTUR:
 * - Dev tulis Python (tak berubah)
 * - scriptEngine.ts parse → AST (tree-walker fallback, masih supported)
 * - bytecode.ts compile AST → BytecodeFunction (flat instruction array)
 * - VM execute BytecodeFunction dengan stack-based interpreter
 *
 * KENAPA BYTECODE LEBIH CEPAT dari tree-walker:
 * 1. Tiada recursive function calls per AST node (VM guna flat loop)
 * 2. Tiada switch statement per node kind (direct opcode dispatch)
 * 3. Constant pool — literals di-store sekali, tak re-allocate
 * 4. V8 optimize flat array access better than object property lookup
 *
 * BACKWARD COMPATIBLE:
 * - scriptEngine.ts still exports runEvent() (tree-walker)
 * - bytecode.ts exports compileProgram() + runBytecodeEvent()
 * - useScriptRunner.ts pilih path: kalau bytecode compiled, guna VM; else fallback
 *
 * LIMITATIONS (saat ini):
 * - Built-in function calls still delegate ke execCall (shared dengan tree-walker)
 *   Sebab: 30+ built-in functions, tak worth duplicate. Expressions/control flow
 *   saja yang di-bytecode (itulah hot path).
 * - User functions (def) compiled ke bytecode body.
 */

import { runtimeGetAttr, runtimeSetAttr, runtimeResolveAuto, runtimeFindObjectById, matchCollisionFilter } from "./scriptEngine";
import type { Program, Stmt, Expr, Ctx } from "./scriptEngine";

// ====== Opcodes ======
// Each instruction: [opcode, ...operands]
// Operands are numbers (indices into pools or addresses)

export const OP = {
  // Stack
  PUSH_CONST: 1,      // [PUSH_CONST, constIdx] — push constants[constIdx]
  POP: 2,             // [POP] — discard top
  DUP: 3,             // [DUP] — duplicate top

  // Variable access
  LOAD_G: 10,         // [LOAD_G, nameIdx] — push globals[varNames[nameIdx]]
  LOAD_L: 11,         // [LOAD_L, nameIdx] — push locals[varNames[nameIdx]]
  LOAD_AUTO: 12,      // [LOAD_AUTO, nameIdx] — locals ?? globals ?? builtin
  STORE_G: 13,        // [STORE_G, nameIdx] — globals[name] = pop()
  STORE_L: 14,        // [STORE_L, nameIdx] — locals[name] = pop()
  STORE_AUTO: 15,     // [STORE_AUTO, nameIdx] — auto-scope store
  STORE_INDEX: 16,    // [STORE_INDEX] — target[idx] = value (3 pops: value, idx, target)
  STORE_ATTR: 17,     // [STORE_ATTR, nameIdx] — target.name = value

  // Literals
  PUSH_SELF: 20,      // [PUSH_SELF] — push current object name
  PUSH_NONE: 21,      // [PUSH_NONE]
  PUSH_DELTA: 22,     // [PUSH_DELTA] — push delta time

  // Binary ops (pop 2, push 1)
  ADD: 30, SUB: 31, MUL: 32, DIV: 33, MOD: 34, FLOORDIV: 35, POW: 36,
  EQ: 37, NEQ: 38, LT: 39, GT: 40, LTE: 41, GTE: 42,
  AND: 43, OR: 44,
  BITAND: 45, BITOR: 46, BITXOR: 47, SHL: 48, SHR: 49,
  IS: 50,

  // Unary ops (pop 1, push 1)
  NEG: 60, NOT: 61, BITNOT: 62,

  // Control flow
  JUMP: 70,           // [JUMP, addr]
  JUMP_IF_FALSE: 71,  // [JUMP_IF_FALSE, addr] — pop, if falsy jump
  JUMP_IF_TRUE: 72,   // [JUMP_IF_TRUE, addr] — pop, if truthy jump

  // Collections
  NEW_LIST: 80,        // [NEW_LIST, count] — pop count items, push list
  NEW_DICT: 81,        // [NEW_DICT, count] — pop count pairs, push dict
  INDEX_GET: 82,       // [INDEX_GET] — pop idx, pop target, push target[idx]
  ATTR_GET: 83,        // [ATTR_GET, nameIdx] — pop target, push target.name]

  // Calls
  CALL_BUILTIN: 90,    // [CALL_BUILTIN, nameIdx, argCount, kwargCount] — delegate ke execCall
  CALL_USER: 91,       // [CALL_USER, funcNameIdx, argCount]
  CALL_EXPR: 92,       // [CALL_EXPR, nameIdx, argCount, kwargCount] — expression-level call (math)

  // f-string
  FSTRING: 100,        // [FSTRING, partCount] — assemble from parts

  // Ternary
  TERNARY: 110,        // not used — compiled as JUMP_IF_FALSE

  // Statement-level
  EXPR_STMT: 120,      // [EXPR_STMT] — pop and discard
  RETURN: 121,         // [RETURN] — return top of stack
  RETURN_VOID: 122,    // [RETURN_VOID]
  BREAK: 123,          // [BREAK]
  CONTINUE: 124,       // [CONTINUE]
  PASS: 125,           // [PASS] — no-op

  // Loop helpers
  FOR_RANGE: 130,      // [FOR_RANGE, loopBodyAddr, endAddr] — setup for-range loop
  FOR_ITER: 131,       // [FOR_ITER, loopBodyAddr, endAddr] — iterate list, push item
  WHILE_CHECK: 132,    // [WHILE_CHECK, bodyAddr, endAddr] — check cond, jump to body or end
  // FIX (C2): Loop boundary markers used by OP.BREAK / OP.CONTINUE to know
  // where to jump to. Without these, BREAK/CONTINUE threw BreakSignal /
  // ContinueSignal which propagated all the way out of runBytecodeEvent and
  // killed the rest of the event handler after the loop.
  LOOP_PUSH: 133,      // [LOOP_PUSH, continuePc, endPc, stackPopOnBreak] — push loop frame
  LOOP_POP: 134,       // [LOOP_POP] — pop loop frame (emitted at end of loop)
  // FIX (H4): ENSURE_ITERABLE converts a number at top-of-stack into a range
  // array. Emitted once before FOR_ITER so the conversion only happens on
  // the first iteration (the iterable is on the stack). On subsequent
  // iterations, top-of-stack is the iteration index (also a number) but
  // ENSURE_ITERABLE doesn't run again because we JUMP back to FOR_ITER, not
  // to ENSURE_ITERABLE.
  ENSURE_ITERABLE: 135, // [ENSURE_ITERABLE] — convert number → range array, leave arrays alone
} as const;

export type Opcode = typeof OP[keyof typeof OP];
export type Instruction = number[];

// ====== Compiled types ======

export interface BytecodeFunction {
  instructions: Instruction[];
  constants: any[];      // literal values (numbers, strings, bools)
  varNames: string[];    // variable name pool
}

export interface CompiledProgram {
  events: {
    event: string;
    touchType?: string;
    targetName?: string;
    /** CLEANUP 2026 — on key("W","V","B"): any listed key matches. */
    keyNames?: string[];
    code: BytecodeFunction;
  }[];
  functions: Record<string, { params: string[]; code: BytecodeFunction }>;
}

// ====== Compiler ======

class Compiler {
  constants: any[] = [];
  varNames: string[] = [];
  constCache = new Map<string, number>();
  varCache = new Map<string, number>();

  addConst(val: any): number {
    // Cache by type+value to dedupe
    const key = typeof val + ":" + String(val);
    let idx = this.constCache.get(key);
    if (idx !== undefined) return idx;
    idx = this.constants.length;
    this.constants.push(val);
    this.constCache.set(key, idx);
    return idx;
  }

  addVarName(name: string): number {
    let idx = this.varCache.get(name);
    if (idx !== undefined) return idx;
    idx = this.varNames.length;
    this.varNames.push(name);
    this.varCache.set(name, idx);
    return idx;
  }

  compileExpr(expr: Expr, out: Instruction[]): void {
    switch (expr.kind) {
      case "num":
        out.push([OP.PUSH_CONST, this.addConst(expr.value)]);
        break;
      case "str":
        out.push([OP.PUSH_CONST, this.addConst(expr.value)]);
        break;
      case "bool":
        out.push([OP.PUSH_CONST, this.addConst(expr.value)]);
        break;
      case "none":
        out.push([OP.PUSH_NONE]);
        break;
      case "self":
        out.push([OP.PUSH_SELF]);
        break;
      case "var": {
        const nameIdx = this.addVarName(expr.name);
        if (expr.scope === "g") out.push([OP.LOAD_G, nameIdx]);
        else if (expr.scope === "l") out.push([OP.LOAD_L, nameIdx]);
        else out.push([OP.LOAD_AUTO, nameIdx]);
        break;
      }
      case "list": {
        // Push items in source order. VM NEW_LIST preserves stack order.
        for (const item of expr.items) {
          this.compileExpr(item, out);
        }
        out.push([OP.NEW_LIST, expr.items.length]);
        break;
      }
      case "dict": {
        // Push key,value pairs in source order. VM NEW_DICT reads [key,value].
        for (const pair of expr.pairs) {
          this.compileExpr(pair.key, out);
          this.compileExpr(pair.value, out);
        }
        out.push([OP.NEW_DICT, expr.pairs.length]);
        break;
      }
      case "index": {
        this.compileExpr(expr.target, out);
        this.compileExpr(expr.index, out);
        out.push([OP.INDEX_GET]);
        break;
      }
      case "attr": {
        this.compileExpr(expr.target, out);
        out.push([OP.ATTR_GET, this.addVarName(expr.name)]);
        break;
      }
      case "unop": {
        this.compileExpr(expr.operand, out);
        switch (expr.op) {
          case "-": out.push([OP.NEG]); break;
          case "!": out.push([OP.NOT]); break;
          case "~": out.push([OP.BITNOT]); break;
        }
        break;
      }
      case "binop": {
        this.compileExpr(expr.left, out);
        this.compileExpr(expr.right, out);
        const opMap: Record<string, number> = {
          "+": OP.ADD, "-": OP.SUB, "*": OP.MUL, "/": OP.DIV, "%": OP.MOD,
          "//": OP.FLOORDIV, "**": OP.POW,
          "==": OP.EQ, "!=": OP.NEQ, "<": OP.LT, ">": OP.GT, "<=": OP.LTE, ">=": OP.GTE,
          "&&": OP.AND, "||": OP.OR,
          "&": OP.BITAND, "|": OP.BITOR, "^": OP.BITXOR, "<<": OP.SHL, ">>": OP.SHR,
          "is": OP.IS,
        };
        const opcode = opMap[expr.op];
        if (opcode !== undefined) out.push([opcode]);
        break;
      }
      case "ternary": {
        // cond ? ifTrue : ifFalse
        // Compile: <cond> JUMP_IF_FALSE falseAddr <ifTrue> JUMP end <false> <end>
        this.compileExpr(expr.cond, out);
        const jifIdx = out.length;
        out.push([OP.JUMP_IF_FALSE, -1]); // placeholder
        this.compileExpr(expr.ifTrue, out);
        const jEndIdx = out.length;
        out.push([OP.JUMP, -1]); // placeholder
        const falseAddr = out.length;
        this.compileExpr(expr.ifFalse, out);
        const endAddr = out.length;
        out[jifIdx][1] = falseAddr;
        out[jEndIdx][1] = endAddr;
        break;
      }
      case "fstring": {
        // Push all parts in FORWARD order, then FSTRING with count.
        // FIX (C1): Previously pushed in reverse order, but the VM's OP.FSTRING
        // handler uses `stack.splice(stack.length - count, count)` which
        // preserves original array order. Pushing reverse produced strings
        // with parts in reversed order (e.g. f"{a}{b}" → "ba" instead of "ab").
        for (let i = 0; i < expr.parts.length; i++) {
          const part: any = expr.parts[i];
          if ("literal" in part) {
            out.push([OP.PUSH_CONST, this.addConst(part.literal)]);
          } else {
            this.compileExpr(part.expr, out);
          }
        }
        out.push([OP.FSTRING, expr.parts.length]);
        break;
      }
      case "call": {
        // Push args (in order), then CALL
        // For kwargs, push as pairs [name, value]
        const nameIdx = this.addVarName(expr.name);
        for (let index = 0; index < expr.args.length; index++) {
          const arg = expr.args[index];
          // Ad types are enum-like literals, not game variables. Preserve the
          // unquoted shorthand in bytecode just as the tree-walker does.
          if (
            expr.name === "play_ad" && index === 0 && arg.kind === "var" && arg.scope === "auto" &&
            (arg.name.toLowerCase() === "banner" || arg.name.toLowerCase() === "interstitial")
          ) {
            out.push([OP.PUSH_CONST, this.addConst(arg.name.toLowerCase())]);
          } else {
            this.compileExpr(arg, out);
          }
        }
        // Kwargs: push as key-value pairs
        const kwargNames: string[] = [];
        for (const k in expr.kwargs) {
          kwargNames.push(k);
          this.compileExpr(expr.kwargs[k], out);
        }
        // Determine: is this a user function or built-in?
        // At compile time we don't know — use CALL_BUILTIN which delegates.
        // VM will check ctx.functions first, then execCall.
        out.push([OP.CALL_BUILTIN, nameIdx, expr.args.length, kwargNames.length, ...kwargNames.map(n => this.addVarName(n))]);
        break;
      }
    }
  }

  compileStmts(stmts: Stmt[], out: Instruction[]): void {
    for (const stmt of stmts) {
      this.compileStmt(stmt, out);
    }
  }

  compileStmt(stmt: Stmt, out: Instruction[]): void {
    switch (stmt.kind) {
      case "expr": {
        this.compileExpr(stmt.expr, out);
        // All expression statements discard their result. CALL_BUILTIN now always
        // pushes one value (actual return or undefined), so POP is stack-safe even
        // inside loops where iterator state lives underneath.
        out.push([OP.EXPR_STMT]);
        break;
      }
      case "pass": {
        out.push([OP.PASS]);
        break;
      }
      case "break": {
        out.push([OP.BREAK]);
        break;
      }
      case "continue": {
        out.push([OP.CONTINUE]);
        break;
      }
      case "return": {
        if (stmt.value) {
          this.compileExpr(stmt.value, out);
          out.push([OP.RETURN]);
        } else {
          out.push([OP.RETURN_VOID]);
        }
        break;
      }
      case "assign": {
        const opMap: Record<string, number> = {
          "+=": OP.ADD, "-=": OP.SUB, "*=": OP.MUL, "/=": OP.DIV, "%=": OP.MOD,
          "//=": OP.FLOORDIV, "**=": OP.POW,
          "&=": OP.BITAND, "|=": OP.BITOR, "^=": OP.BITXOR,
        };

        if (stmt.op === "=") {
          if (stmt.target.kind === "attr") {
            this.compileExpr(stmt.target.target, out);
            this.compileExpr(stmt.value, out);
            out.push([OP.STORE_ATTR, this.addVarName(stmt.target.name)]);
            break;
          }
          if (stmt.target.kind === "index") {
            this.compileExpr(stmt.target.target, out);
            this.compileExpr(stmt.target.index, out);
            this.compileExpr(stmt.value, out);
            out.push([OP.STORE_INDEX]);
            break;
          }
          this.compileExpr(stmt.value, out);
          this.compileTargetStore(stmt.target, out);
          break;
        }

        // Augmented assignments. Var and attr are supported. Index augmented
        // assignment is intentionally skipped until DUP2/temp-register exists.
        if (stmt.target.kind === "attr") {
          // Stack flow: target -> dup target -> get old attr -> value -> op -> store attr
          this.compileExpr(stmt.target.target, out);
          out.push([OP.DUP]);
          out.push([OP.ATTR_GET, this.addVarName(stmt.target.name)]);
          this.compileExpr(stmt.value, out);
          const opcode = opMap[stmt.op];
          if (opcode !== undefined) out.push([opcode]);
          out.push([OP.STORE_ATTR, this.addVarName(stmt.target.name)]);
          break;
        }
        if (stmt.target.kind === "index") {
          // Force runtime fallback by emitting an unknown marker instead of silently corrupting stack.
          out.push([OP.PUSH_CONST, this.addConst("__UNSUPPORTED_AUG_INDEX_ASSIGN__")]);
          out.push([OP.POP]);
          break;
        }
        this.compileTargetLoad(stmt.target, out);
        this.compileExpr(stmt.value, out);
        const opcode = opMap[stmt.op];
        if (opcode !== undefined) out.push([opcode]);
        this.compileTargetStore(stmt.target, out);
        break;
      }
      case "if": {
        // FIX (C3): Previously stored end-jump indices on `(out as any).__endJumps`,
        // which is a shared property on the `out` array. When an inner if/else was
        // compiled inside an outer if's branch body, the inner if would push its
        // own end-jump onto the same shared array and then patch ALL of them to
        // the inner's end address — corrupting the outer if's jumps.
        // Now we use a local `endJumps` array which is properly scoped per-if.
        const endJumps: number[] = [];
        for (const branch of stmt.branches) {
          if (branch.cond === null) {
            // else branch
            this.compileStmts(branch.body, out);
          } else {
            this.compileExpr(branch.cond, out);
            const jifIdx = out.length;
            out.push([OP.JUMP_IF_FALSE, -1]);
            this.compileStmts(branch.body, out);
            const jEndIdx = out.length;
            out.push([OP.JUMP, -1]);
            const nextAddr = out.length;
            out[jifIdx][1] = nextAddr;
            endJumps.push(jEndIdx);
          }
        }
        // Patch all end jumps to here
        const endAddr = out.length;
        for (const jIdx of endJumps) {
          out[jIdx][1] = endAddr;
        }
        break;
      }
      case "for": {
        // for var in iterable: body
        // Compile: compile iterable, ENSURE_ITERABLE (convert number → range), FOR_ITER setup
        this.compileExpr(stmt.iterable, out);
        // FIX (H4): ENSURE_ITERABLE converts a number iterable (e.g. `for i in 5:`)
        // to a range array. Emitted once before the loop entry so it only runs
        // once — on subsequent iterations we JUMP back to FOR_ITER (after this
        // opcode), so it doesn't accidentally convert the iteration index.
        out.push([OP.ENSURE_ITERABLE]);
        // FIX (C2): LOOP_PUSH is emitted ONCE before the loop entry so the
        // loop frame is pushed exactly once per loop execution. Previously
        // LOOP_PUSH was emitted inside the body, which caused it to run on
        // every iteration → loopStack grew unboundedly and BREAK would only
        // see the most recent frame, not the actual enclosing loop.
        const loopPushIdx = out.length;
        out.push([OP.LOOP_PUSH, -1, -1, 2]); // continuePc, endPc (patched later), stackPopOnBreak
        const forIterIdx = out.length;
        out.push([OP.FOR_ITER, -1, -1]); // [bodyAddr, endAddr] placeholders
        const bodyAddr = out.length;
        // Body: store current item to var, execute body, check break
        // FOR_ITER pushes item onto stack, we store it
        const varNameIdx = this.addVarName(stmt.varName);
        // Loop variables are local temporaries, matching tree-walker behavior.
        out.push([OP.STORE_L, varNameIdx]);
        this.compileStmts(stmt.body, out);
        out.push([OP.JUMP, forIterIdx]); // loop back to FOR_ITER
        const endAddr = out.length;
        out[forIterIdx][1] = bodyAddr;
        out[forIterIdx][2] = endAddr;
        out[loopPushIdx][1] = forIterIdx; // continuePc
        out[loopPushIdx][2] = endAddr;    // endPc
        out.push([OP.LOOP_POP]); // pop loop frame on natural exit (or break)
        break;
      }
      case "while": {
        // while cond: body
        // FIX (C2): LOOP_PUSH before condAddr so it executes only once.
        const loopPushIdx = out.length;
        out.push([OP.LOOP_PUSH, -1, -1, 0]); // continuePc, endPc (patched later), stackPopOnBreak
        const condAddr = out.length;
        this.compileExpr(stmt.cond, out);
        const whileCheckIdx = out.length;
        out.push([OP.JUMP_IF_FALSE, -1]);
        this.compileStmts(stmt.body, out);
        out.push([OP.JUMP, condAddr]);
        const endAddr = out.length;
        out[whileCheckIdx][1] = endAddr;
        out[loopPushIdx][1] = condAddr; // continuePc
        out[loopPushIdx][2] = endAddr;  // endPc
        out.push([OP.LOOP_POP]); // pop loop frame on natural exit (or break)
        break;
      }
      case "funcdef": {
        // Function definitions are extracted separately, not inline
        // Skip here — extractFunctions handles them
        // FIX (DEFAULT ARGS): fungsi dengan nilai default tidak disokong VM —
        // throw supaya getOrCompileProgram kekalkan tree-walker fallback
        // (eventDispatcher/menu editor jatuh ke runEvent bila compiled null).
        if ((stmt as any).defaults?.some((d: any) => d)) {
          throw new Error("funcdef default args: tree-walker fallback");
        }
        break;
      }
      case "try": {
        // FIX (TRY/EXCEPT): VM tiada exception-handler stack — throw supaya
        // keseluruhan script jatuh ke tree-walker (runEvent) yang menyokong
        // semantik try/except penuh.
        throw new Error("try/except: tree-walker fallback");
      }
    }
  }

  compileTargetLoad(target: Expr, out: Instruction[]): void {
    if (target.kind === "var") {
      const nameIdx = this.addVarName(target.name);
      if (target.scope === "g") out.push([OP.LOAD_G, nameIdx]);
      else if (target.scope === "l") out.push([OP.LOAD_L, nameIdx]);
      else out.push([OP.LOAD_AUTO, nameIdx]);
    } else if (target.kind === "index") {
      this.compileExpr(target.target, out);
      this.compileExpr(target.index, out);
      out.push([OP.INDEX_GET]);
    } else if (target.kind === "attr") {
      this.compileExpr(target.target, out);
      out.push([OP.ATTR_GET, this.addVarName(target.name)]);
    }
  }

  compileTargetStore(target: Expr, out: Instruction[]): void {
    if (target.kind === "var") {
      const nameIdx = this.addVarName(target.name);
      if (target.scope === "g") out.push([OP.STORE_G, nameIdx]);
      else if (target.scope === "l") out.push([OP.STORE_L, nameIdx]);
      else out.push([OP.STORE_AUTO, nameIdx]);
    } else if (target.kind === "index") {
      out.push([OP.STORE_INDEX]);
    } else if (target.kind === "attr") {
      out.push([OP.STORE_ATTR, this.addVarName(target.name)]);
    }
  }

  compile(body: Stmt[]): BytecodeFunction {
    const instructions: Instruction[] = [];
    this.compileStmts(body, instructions);
    return {
      instructions,
      constants: this.constants,
      varNames: this.varNames,
    };
  }
}

/**
 * Compile a full Program (list of events) to CompiledProgram.
 * User functions (def) are extracted and compiled separately.
 */
export function compileProgram(program: Program): CompiledProgram {
  const compiledEvents: CompiledProgram["events"] = [];
  const functions: CompiledProgram["functions"] = {};

  for (const ev of program) {
    if (ev.event === "__func__") {
      // Extract function definitions
      for (const stmt of ev.body) {
        if (stmt.kind === "funcdef") {
          // FIX (DEFAULT ARGS): fungsi dengan nilai default tidak disokong VM
          // — throw supaya keseluruhan pakej jatuh ke tree-walker fallback.
          if (stmt.defaults?.some((d) => d)) {
            throw new Error("funcdef default args: tree-walker fallback");
          }
          const fnCompiler = new Compiler();
          const fnCode = fnCompiler.compile(stmt.body);
          functions[stmt.name] = { params: stmt.params, code: fnCode };
        }
      }
    } else {
      const compiler = new Compiler();
      const code = compiler.compile(ev.body);
      compiledEvents.push({
        event: ev.event,
        touchType: ev.touchType,
        targetName: ev.targetName,
        keyNames: ev.keyNames,
        code,
      });
    }
  }

  return { events: compiledEvents, functions };
}

// ====== VM (Virtual Machine) ======

class BreakSignal {}
class ContinueSignal {}
class ReturnSignal { value: any; constructor(v: any) { this.value = v; } }

export type BytecodeCallFrame = {
  fn: BytecodeFunction;
  pc: number;
  stack: any[];
  locals: Record<string, any>;
  inFunction?: boolean;
};
export type BytecodeResumeState = {
  pc: number;
  stack: any[];
  callStack?: BytecodeCallFrame[];
};
export type BytecodeYield = {
  status: "yield";
  reason: "wait";
  resumeAt: number;
  fn: BytecodeFunction;
  ctx: Ctx;
  state: BytecodeResumeState;
};
export type BytecodeRunResult = { status: "done" } | BytecodeYield;

/**
 * Execute a compiled bytecode function.
 * Uses a stack-based interpreter.
 *
 * @param fn — compiled bytecode function
 * @param ctx — runtime context (globals, locals, objects, etc.)
 * @param execBuiltin — delegate for built-in calls (shared with tree-walker)
 * @returns void (or throws ReturnSignal for early return)
 */
export function runBytecode(
  fn: BytecodeFunction,
  ctx: Ctx,
  execBuiltin: (name: string, args: any[], kwargs: Record<string, any>, ctx: Ctx) => any,
  resumeState?: BytecodeResumeState,
): BytecodeRunResult {
  let currentFn = fn;
  let instructions = currentFn.instructions;
  let constants = currentFn.constants;
  let varNames = currentFn.varNames;
  const stack: any[] = resumeState?.stack || [];
  let pc = resumeState?.pc || 0;
  const callStack: BytecodeCallFrame[] = resumeState?.callStack ? [...resumeState.callStack] : [];
  let len = instructions.length;

  const switchToFrame = (frame: BytecodeCallFrame, returnValue: any) => {
    currentFn = frame.fn;
    instructions = currentFn.instructions;
    constants = currentFn.constants;
    varNames = currentFn.varNames;
    pc = frame.pc;
    stack.length = 0;
    stack.push(...frame.stack, returnValue);
    ctx.locals = frame.locals;
    (ctx as any).inFunction = frame.inFunction;
    len = instructions.length;
  };
  // Safety: max 1M instructions per execution (prevent infinite loops)
  let instructionCount = 0;
  const MAX_INSTRUCTIONS = 1_000_000;

  // FIX (C2): Loop frame stack used by OP.BREAK / OP.CONTINUE to know where to
  // jump to without throwing signals that escape the loop.
  // Each frame: { continuePc, endPc, stackPopOnBreak }
  type LoopFrame = { continuePc: number; endPc: number; stackPopOnBreak: number };
  const loopStack: LoopFrame[] = [];

  while (pc < len) {
    if (++instructionCount > MAX_INSTRUCTIONS) {
      ctx.log("Script error: instruction limit exceeded (possible infinite loop)", "error");
      return { status: "done" };
    }
    const instr = instructions[pc];
    const op = instr[0];

    switch (op) {
      // ===== Stack =====
      case OP.PUSH_CONST:
        stack.push(constants[instr[1]]);
        pc++;
        break;
      case OP.POP:
        stack.pop();
        pc++;
        break;
      case OP.DUP:
        stack.push(stack[stack.length - 1]);
        pc++;
        break;

      // ===== Variable access =====
      case OP.LOAD_G:
        stack.push(ctx.globals[varNames[instr[1]]]);
        pc++;
        break;
      case OP.LOAD_L:
        stack.push(ctx.locals[varNames[instr[1]]]);
        pc++;
        break;
      case OP.LOAD_AUTO: {
        const name = varNames[instr[1]];
        stack.push(runtimeResolveAuto(ctx, name));
        pc++;
        break;
      }
      case OP.STORE_G:
        ctx.globals[varNames[instr[1]]] = stack.pop();
        pc++;
        break;
      case OP.STORE_L:
        ctx.locals[varNames[instr[1]]] = stack.pop();
        pc++;
        break;
      case OP.STORE_AUTO: {
        const name = varNames[instr[1]];
        const val = stack.pop();
        // Prefer locals if exists, else globals
        if ((ctx as any).inFunction) ctx.locals[name] = val;
        else if (name in ctx.locals) ctx.locals[name] = val;
        else ctx.globals[name] = val;
        pc++;
        break;
      }
      case OP.STORE_INDEX: {
        const val = stack.pop();
        const idx = stack.pop();
        const target = stack.pop();
        if (target != null) target[idx] = val;
        pc++;
        break;
      }
      case OP.STORE_ATTR: {
        const name = varNames[instr[1]];
        const val = stack.pop();
        const target = stack.pop();
        runtimeSetAttr(target, name, val, ctx);
        pc++;
        break;
      }

      // ===== Literals =====
      case OP.PUSH_SELF: {
        // FIX (SELF BUG — same as scriptEngine.ts evalAst case "self"):
        // Previously pushed `obj?.name || ""` (a STRING), which made
        // `self.parent`, `self.Knob`, `self.world_x` etc. all silently
        // undefined — the entire joystick widget script broke because
        // `self.parent.Knob.x = dx` was setting `.x` on a string.
        // Now push the full render object so attribute access works.
        //
        // NOTE: `self` returns the SCRIPT-ONLY CHILD itself (NOT redirected
        // to parent). Widget scripts use `self.parent.X` patterns — if we
        // redirected `self` to the parent, all those patterns would break.
        // For `self.props.NAME` to modify the parent's props, see the
        // targeted redirect in runtimeGetAttr (scriptEngine.ts).
        const obj = runtimeFindObjectById(ctx, ctx.objId || "");
        stack.push(obj);
        pc++;
        break;
      }
      case OP.PUSH_NONE:
        stack.push(null);
        pc++;
        break;
      case OP.PUSH_DELTA:
        stack.push(ctx.globals.delta ?? 1/60);
        pc++;
        break;

      // ===== Binary ops =====
      case OP.ADD: {
        const r = stack.pop(), l = stack.pop();
        stack.push((typeof l === "string" || typeof r === "string") ? String(l) + String(r) : l + r);
        pc++;
        break;
      }
      case OP.SUB: { const r = stack.pop(), l = stack.pop(); stack.push(l - r); pc++; break; }
      case OP.MUL: { const r = stack.pop(), l = stack.pop(); stack.push(l * r); pc++; break; }
      // FIX (ZERO DIVISION — Python semantics): sama dengan evalAst binop —
      // bahagi-dengan-sifar mesti baling ralat, bukan Infinity senyap, supaya
      // tree-walker dan VM kekal dalam parity.
      case OP.DIV: { const r = stack.pop(), l = stack.pop(); if (r === 0) throw new Error("ZeroDivisionError: division by zero"); stack.push(l / r); pc++; break; }
      case OP.MOD: { const r = stack.pop(), l = stack.pop(); if (r === 0) throw new Error("ZeroDivisionError: modulo by zero"); stack.push(l % r); pc++; break; }
      case OP.FLOORDIV: { const r = stack.pop(), l = stack.pop(); if (r === 0) throw new Error("ZeroDivisionError: integer division or modulo by zero"); stack.push(Math.floor(l / r)); pc++; break; }
      case OP.POW: { const r = stack.pop(), l = stack.pop(); stack.push(Math.pow(l, r)); pc++; break; }
      case OP.EQ: { const r = stack.pop(), l = stack.pop(); stack.push(l === r); pc++; break; }
      case OP.NEQ: { const r = stack.pop(), l = stack.pop(); stack.push(l !== r); pc++; break; }
      case OP.LT: { const r = stack.pop(), l = stack.pop(); stack.push(l < r); pc++; break; }
      case OP.GT: { const r = stack.pop(), l = stack.pop(); stack.push(l > r); pc++; break; }
      case OP.LTE: { const r = stack.pop(), l = stack.pop(); stack.push(l <= r); pc++; break; }
      case OP.GTE: { const r = stack.pop(), l = stack.pop(); stack.push(l >= r); pc++; break; }
      case OP.AND: { const r = stack.pop(), l = stack.pop(); stack.push(l && r); pc++; break; }
      case OP.OR: { const r = stack.pop(), l = stack.pop(); stack.push(l || r); pc++; break; }
      case OP.BITAND: { const r = stack.pop(), l = stack.pop(); stack.push(l & r); pc++; break; }
      case OP.BITOR: { const r = stack.pop(), l = stack.pop(); stack.push(l | r); pc++; break; }
      case OP.BITXOR: { const r = stack.pop(), l = stack.pop(); stack.push(l ^ r); pc++; break; }
      case OP.SHL: { const r = stack.pop(), l = stack.pop(); stack.push(l << r); pc++; break; }
      case OP.SHR: { const r = stack.pop(), l = stack.pop(); stack.push(l >> r); pc++; break; }
      case OP.IS: { const r = stack.pop(), l = stack.pop(); stack.push(l === r); pc++; break; }

      // ===== Unary ops =====
      case OP.NEG: { const v = stack.pop(); stack.push(-v); pc++; break; }
      case OP.NOT: { const v = stack.pop(); stack.push(!v); pc++; break; }
      case OP.BITNOT: { const v = stack.pop(); stack.push(~v); pc++; break; }

      // ===== Control flow =====
      case OP.JUMP:
        pc = instr[1];
        break;
      case OP.JUMP_IF_FALSE: {
        const v = stack.pop();
        if (!v) pc = instr[1];
        else pc++;
        break;
      }
      case OP.JUMP_IF_TRUE: {
        const v = stack.pop();
        if (v) pc = instr[1];
        else pc++;
        break;
      }

      // ===== Collections =====
      case OP.NEW_LIST: {
        const count = instr[1];
        const items = stack.splice(stack.length - count, count);
        stack.push(items);
        pc++;
        break;
      }
      case OP.NEW_DICT: {
        const count = instr[1];
        const pairs = stack.splice(stack.length - count * 2, count * 2);
        const d: Record<string, any> = {};
        for (let i = 0; i < pairs.length; i += 2) {
          d[String(pairs[i])] = pairs[i + 1];
        }
        stack.push(d);
        pc++;
        break;
      }
      case OP.INDEX_GET: {
        const idx = stack.pop();
        const target = stack.pop();
        stack.push(target != null ? target[idx] : undefined);
        pc++;
        break;
      }
      case OP.ATTR_GET: {
        const name = varNames[instr[1]];
        const target = stack.pop();
        stack.push(runtimeGetAttr(target, name, ctx));
        pc++;
        break;
      }

      // ===== Calls =====
      case OP.CALL_BUILTIN: {
        const name = varNames[instr[1]];
        const argCount = instr[2];
        const kwargCount = instr[3];
        // FIX BUG: Sebelum ni ada DUA splice blocks — yang pertama (lines 713-718)
        // buat splice yang rosak stack, yang kedua ambil item salah.
        // Ini caused SEMUA kwargs rosak dalam bytecode mode!
        // camera_follow("player", smooth=5, offset_y=200) → offset_y hilang!
        // velocity_obj(name, vx=600) → vx hilang!
        //
        // Sekarang: satu splice sahaja. Compiler push args first, kwargs second.
        // Stack: [arg0, arg1, ..., argN, kw0_val, kw1_val, ..., kwM_val]
        // Pop semua sekali, split ke args + kwargs.
        const totalItems = argCount + kwargCount;
        const allItems = stack.splice(stack.length - totalItems, totalItems);
        const properArgs = allItems.slice(0, argCount);
        const kwargValues = allItems.slice(argCount);
        const properKwargs: Record<string, any> = {};
        for (let i = 0; i < kwargCount; i++) {
          const kwNameIdx = instr[4 + i];
          properKwargs[varNames[kwNameIdx]] = kwargValues[i];
        }
        if (name === "wait") {
          const sec = Math.max(0, Number(properArgs[0] || 0));
          // Push one value because CALL is an expression; statement wait() will POP it.
          stack.push(undefined);
          pc++;
          if (sec > 0) {
            return {
              status: "yield",
              reason: "wait",
              resumeAt: performance.now() + sec * 1000,
              fn: currentFn,
              ctx,
              state: { pc, stack: [...stack], callStack: [...callStack] },
            };
          }
          break;
        }

        // Check if user function. Functions can now yield via wait(), because
        // caller state is stored in callStack and restored when the function returns.
        if (ctx.functions && ctx.functions[name]) {
          const fnDef = ctx.functions[name];
          const savedLocals = ctx.locals;
          const newLocals: Record<string, any> = {};
          for (let i = 0; i < fnDef.params.length; i++) {
            newLocals[fnDef.params[i]] = properArgs[i];
          }
          const fnCode = (fnDef as any).code;
          if (fnCode) {
            callStack.push({
              fn: currentFn,
              pc: pc + 1,
              stack: [...stack],
              locals: savedLocals,
              inFunction: (ctx as any).inFunction,
            });
            currentFn = fnCode;
            instructions = currentFn.instructions;
            constants = currentFn.constants;
            varNames = currentFn.varNames;
            len = instructions.length;
            stack.length = 0;
            pc = 0;
            ctx.locals = newLocals;
            (ctx as any).inFunction = true;
            continue;
          } else {
            stack.push(null);
            pc++;
          }
        } else {
          // Built-in — delegate ke execCall dengan pre-evaluated args + kwargs
          let builtinResult = execBuiltin(name, properArgs, properKwargs, ctx);
          // Some pure expression helpers are evaluated inline by the VM when the
          // shared execBuiltin path returns undefined.
          if (builtinResult === undefined && (name === "abs" || name === "min" || name === "max" || name === "int" ||
              name === "float" || name === "str" || name === "len" || name === "random" ||
              name === "random_int" || name === "random_choice" || name === "sin" ||
              name === "cos" || name === "tan" || name === "asin" || name === "acos" ||
              name === "atan" || name === "atan2" || name === "sqrt" || name === "pow" ||
              name === "exp" || name === "log" || name === "log10" || name === "floor" ||
              name === "ceil" || name === "round" || name === "sign" || name === "clamp" ||
              name === "lerp" || name === "dist" || name === "range" || name === "sum" ||
              name === "avg" || name === "sorted" || name === "reversed" || name === "list" ||
              name === "keys" || name === "values" || name === "type" ||
              name === "string_char" || name === "string_length" || name === "string_slice" ||
              name === "string_find" || name === "string_replace" || name === "string_upper" ||
              name === "string_lower" || name === "string_concat" || name === "string_split" ||
              name === "string_repeat" || name === "string_trim" || name === "string_starts" ||
              name === "string_ends" || name === "string_contains" || name === "get_prop" ||
              name === "find_obj" || name === "find_obj_by_id" || name === "obj_exists" ||
              name === "obj_count" || name === "collide_with" || name === "get_velocity")) {
            // These return values — execBuiltin should have pushed via side effect
            // But our execBuiltin doesn't push... it returns void
            // We need a different approach: evaluate math inline
            // For now, fall back: compute math here
            builtinResult = evalMathCall(name, properArgs);
          }
          // Always push exactly one result for every call. Statement calls POP it;
          // expression calls consume it.
          stack.push(builtinResult);
        }
        pc++;
        break;
      }

      // ===== f-string =====
      case OP.FSTRING: {
        const count = instr[1];
        const parts = stack.splice(stack.length - count, count);
        let s = "";
        for (const part of parts) {
          s += typeof part === "string" ? part : String(part ?? "");
        }
        stack.push(s);
        pc++;
        break;
      }

      // ===== Statement-level =====
      case OP.EXPR_STMT:
        stack.pop();
        pc++;
        break;
      case OP.RETURN: {
        const ret = stack.pop();
        if (callStack.length > 0) {
          switchToFrame(callStack.pop()!, ret);
        } else {
          return { status: "done" };
        }
        break;
      }
      case OP.RETURN_VOID: {
        if (callStack.length > 0) {
          switchToFrame(callStack.pop()!, null);
        } else {
          return { status: "done" };
        }
        break;
      }
      // FIX (C2): BREAK/CONTINUE no longer throw signals that escape the loop.
      // Instead they use the loopStack to find the current loop's continue/end
      // pc and jump there directly. The BreakSignal/ContinueSignal classes are
      // kept for backwards compatibility with the catch in runBytecodeEvent
      // (which now only triggers for top-level break/continue with no enclosing
      // loop — i.e. malformed scripts).
      case OP.BREAK: {
        const frame = loopStack[loopStack.length - 1];
        if (frame) {
          // Pop any loop-local stack state (e.g. [iterable, index] for for-loops).
          for (let i = 0; i < frame.stackPopOnBreak; i++) stack.pop();
          // Jump to endPc — which points to the LOOP_POP instruction at the end
          // of the loop. That opcode will pop the loop frame on next dispatch.
          // (We deliberately don't pop here to avoid double-popping when an
          //  outer loop's frame is also on the stack.)
          pc = frame.endPc;
        } else {
          // No enclosing loop — fall back to throwing so runBytecodeEvent can
          // catch and ignore (preserves prior behaviour for malformed scripts).
          throw new BreakSignal();
        }
        break;
      }
      case OP.CONTINUE: {
        const frame = loopStack[loopStack.length - 1];
        if (frame) {
          // Don't pop the loop frame — we are still iterating.
          // For for-loops, the [iterable, index] stays on the stack because
          // CONTINUE jumps back to FOR_ITER which expects that state.
          pc = frame.continuePc;
        } else {
          throw new ContinueSignal();
        }
        break;
      }
      case OP.LOOP_PUSH: {
        // [LOOP_PUSH, continuePc, endPc, stackPopOnBreak]
        loopStack.push({
          continuePc: instr[1],
          endPc: instr[2],
          stackPopOnBreak: instr[3] || 0,
        });
        pc++;
        break;
      }
      case OP.LOOP_POP: {
        // Pop the loop frame on natural exit (cond false / iterator exhausted).
        // Safe to call even if loopStack is empty (defensive).
        if (loopStack.length > 0) loopStack.pop();
        pc++;
        break;
      }
      case OP.PASS:
        pc++;
        break;

      // ===== Loops =====
      case OP.ENSURE_ITERABLE: {
        // FIX (H4): Convert a number iterable (e.g. `for i in 5:`) into a range
        // array on first entry to the loop. Arrays, strings, and other iterables
        // are left untouched. This is emitted ONCE before FOR_ITER so subsequent
        // iterations (where top-of-stack is the iteration index, also a number)
        // don't trigger this conversion.
        const top = stack[stack.length - 1];
        if (typeof top === "number") {
          const MAX_RANGE_LEN = 100000;
          const len = Math.min(MAX_RANGE_LEN, Math.max(0, Math.floor(top)));
          stack[stack.length - 1] = Array.from({length: len}, (_, i) => i);
        }
        pc++;
        break;
      }
      case OP.FOR_ITER: {
        // [FOR_ITER, bodyAddr, endAddr]
        // Top of stack is the iterable (list or range result)
        // We need to track iteration state. Use a separate iterator stack.
        // HACK: for simplicity, we store iterator state on the value stack itself
        // Format: [iterable, index] on stack
        // First call: stack has [iterable]. We add index 0.
        // Each FOR_ITER: check index < length, push item, increment index, jump to body
        // When done: pop iterable+index, jump to endAddr
        // Check if we have index already (second+ iteration)
        const top = stack[stack.length - 1];
        const bodyAddr = instr[1];
        const endAddr = instr[2];
        // Check if top is an array (iterable) — first iteration
        // vs a number (index) — subsequent iterations
        // Actually, we need a different approach. Let me use a dedicated iteration stack.
        // For simplicity: assume first iteration has iterable on stack
        // We replace it with [iterable, index] pair using a wrapper
        // This is getting complex — let me simplify: pre-expand range() to a list
        // and iterate with index
        if (Array.isArray(top)) {
          // First iteration — set up index
          stack.push(0);
        }
        // Now stack: [iterable, index]
        const iter = stack[stack.length - 2];
        const idx = stack[stack.length - 1];
        if (idx < iter.length) {
          stack.push(iter[idx]);
          stack[stack.length - 2] = idx + 1; // increment index (below the pushed item)
          // Wait, stack is now [iterable, index+1, item]
          // We need: [iterable, index+1] on stack, and item on top for STORE
          // Actually after STORE_AUTO, item is popped, leaving [iterable, index+1]
          // Then JUMP back to FOR_ITER
          pc = bodyAddr;
        } else {
          // Done — pop iterable and index
          stack.pop();
          stack.pop();
          pc = endAddr;
        }
        break;
      }

      default:
        ctx.log(`Script error: unknown opcode ${op}`, "error");
        return { status: "done" };
    }
  }
  if (callStack.length > 0) {
    switchToFrame(callStack.pop()!, null);
    return runBytecode(currentFn, ctx, execBuiltin, { pc, stack: [...stack], callStack: [...callStack] });
  }
  return { status: "done" };
}

/**
 * Evaluate math built-in calls inline (for expression-level use).
 * These return values; action calls (transform, etc.) are void and handled by execBuiltin.
 */
function evalMathCall(name: string, args: any[]): any {
  switch (name) {
    case "abs": return Math.abs(args[0]);
    case "min": return Math.min(...args);
    case "max": return Math.max(...args);
    case "int": return Math.floor(args[0]);
    case "float": return parseFloat(args[0]) || 0;
    case "str": return String(args[0]);
    case "len": return args[0]?.length ?? 0;
    case "random": return Math.random() * (args[1] - args[0]) + (args[0] || 0);
    case "random_int": return Math.floor(Math.random() * (args[1] - args[0] + 1)) + args[0];
    case "random_choice": {
      const arr = args[0];
      if (Array.isArray(arr) && arr.length > 0) return arr[Math.floor(Math.random() * arr.length)];
      return undefined;
    }
    case "sin": return Math.sin(args[0]);
    case "cos": return Math.cos(args[0]);
    case "tan": return Math.tan(args[0]);
    case "asin": return Math.asin(args[0]);
    case "acos": return Math.acos(args[0]);
    case "atan": return Math.atan(args[0]);
    case "atan2": return Math.atan2(args[0], args[1]);
    case "sqrt": return Math.sqrt(args[0]);
    case "pow": return Math.pow(args[0], args[1]);
    case "exp": return Math.exp(args[0]);
    case "log": return Math.log(args[0]);
    case "log10": return Math.log10(args[0]);
    case "floor": return Math.floor(args[0]);
    case "ceil": return Math.ceil(args[0]);
    case "round": return Math.round(args[0]);
    case "sign": return Math.sign(args[0]);
    case "clamp": return Math.max(args[1], Math.min(args[2], args[0]));
    case "lerp": return args[0] + (args[1] - args[0]) * args[2];
    case "dist": return Math.sqrt((args[0]-args[2])**2 + (args[1]-args[3])**2);
    case "range": {
      // FIX (H3): Clamp range length to prevent memory exhaustion.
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
    case "sum": return Array.isArray(args[0]) ? args[0].reduce((a: number, b: number) => a + b, 0) : 0;
    case "avg": return Array.isArray(args[0]) && args[0].length ? args[0].reduce((a: number, b: number) => a + b, 0) / args[0].length : 0;
    case "sorted": return Array.isArray(args[0]) ? [...args[0]].sort((a: any, b: any) => (a > b ? 1 : a < b ? -1 : 0)) : [];
    case "reversed": return Array.isArray(args[0]) ? [...args[0]].reverse() : [];
    case "list": return Array.isArray(args[0]) ? [...args[0]] : [args[0]];
    case "keys": return args[0] && typeof args[0] === "object" ? Object.keys(args[0]) : [];
    case "values": return args[0] && typeof args[0] === "object" ? Object.values(args[0]) : [];
    case "type": {
      const v = args[0];
      if (v === null) return "NoneType";
      if (Array.isArray(v)) return "list";
      return typeof v;
    }
    case "string_char": {
      const str = String(args[0] || "");
      let idx = Math.floor(Number(args[1] || 0));
      if (idx < 0) idx = str.length + idx;
      return idx >= 0 && idx < str.length ? str[idx] : "";
    }
    case "string_length": return String(args[0] ?? "").length;
    case "string_slice": {
      const str = String(args[0] || "");
      let start = Math.floor(Number(args[1] || 0));
      let end = args[2] !== undefined ? Math.floor(Number(args[2])) : str.length;
      if (start < 0) start = str.length + start;
      if (end < 0) end = str.length + end;
      return str.slice(start, end);
    }
    case "string_find": return String(args[0] || "").indexOf(String(args[1] || ""));
    case "string_replace": {
      const str = String(args[0] || "");
      const oldVal = String(args[1] || "");
      const newVal = String(args[2] ?? "");
      return oldVal ? str.split(oldVal).join(newVal) : str;
    }
    case "string_upper": return String(args[0] ?? "").toUpperCase();
    case "string_lower": return String(args[0] ?? "").toLowerCase();
    case "string_concat": return args.map(a => String(a ?? "")).join("");
    case "string_split": {
      const str = String(args[0] || "");
      const sep = String(args[1] ?? "");
      return sep ? str.split(sep) : [str];
    }
    case "string_repeat": return String(args[0] || "").repeat(Math.max(0, Math.floor(Number(args[1] || 0))));
    case "string_trim": return String(args[0] ?? "").trim();
    case "string_starts": return String(args[0] || "").startsWith(String(args[1] || ""));
    case "string_ends": return String(args[0] || "").endsWith(String(args[1] || ""));
    case "string_contains": return String(args[0] || "").includes(String(args[1] || ""));
    default: return undefined;
  }
}

function matchEventArg(filter: string, actual: string | undefined, ctx: Ctx): boolean {
  if (!filter || filter === "*") return true;
  const actualName = actual || "";
  if (filter === actualName) return true;
  const filterLast = filter.split(".").pop() || filter;
  const actualLast = actualName.split(".").pop() || actualName;
  if (filterLast === actualLast) return true;
  if (filter.startsWith("#")) {
    const tags = (ctx.globals as any)._collisionTags || (ctx.globals as any)._eventTargetTags || [];
    return Array.isArray(tags) && tags.includes(filter.slice(1));
  }
  if (filter.startsWith(".")) {
    const layer = filter.slice(1);
    const targetLayer = (ctx.globals as any)._collisionLayer || (ctx.globals as any)._eventTargetLayer || "";
    const groups = (ctx.globals as any)._collisionGroups || (ctx.globals as any)._eventTargetGroups || [];
    return targetLayer === layer || (Array.isArray(groups) && groups.includes(layer));
  }
  return false;
}

/**
 * Run a compiled event using the VM.
 * Mirrors runEvent() from scriptEngine.ts but uses bytecode.
 */
export function runBytecodeEvent(
  compiled: CompiledProgram,
  eventName: string,
  ctx: Ctx,
  touchType: string | undefined,
  targetName: string | undefined,
  execBuiltin: (name: string, args: any[], kwargs: Record<string, any>, ctx: Ctx) => void,
): BytecodeYield[] {
  const yields: BytecodeYield[] = [];
  // Register user functions in ctx
  if (!ctx.functions) ctx.functions = {} as any;
  for (const fnName in compiled.functions) {
    (ctx.functions as any)[fnName] = compiled.functions[fnName];
  }

  const matches = compiled.events.filter(ev => {
    if (ev.event !== eventName) return false;
    // CLEANUP 2026 — on key("W","V","B"): any listed key matches.
    // targetName holds the actually-pressed key at fire time.
    if (ev.keyNames && ev.keyNames.length > 0) {
      if (!targetName) return false;
      const pressed = String(targetName).toLowerCase();
      if (!ev.keyNames.some((k) => String(k).toLowerCase() === pressed)) return false;
      if (ev.touchType && !matchEventArg(ev.touchType, touchType, ctx)) return false;
      return true;
    }
    // FIX (COLLISION/EVENT BROADCAST REGRESSION): For collision events +
    // animation_finish, the filter lives in `ev.touchType` and matches
    // EITHER the OTHER object's name OR the SCRIPT OWNER's name/path.
    // Use matchCollisionFilter (symmetric match) for these.
    const isUIEvent =
      eventName === "event_ui_change" ||
      eventName === "event_ui_submit" ||
      eventName === "event_ui_focus" ||
      eventName === "event_ui_blur";
    if (isUIEvent) {
      if (targetName) {
        if (!ev.touchType) return false;
        if (!matchEventArg(ev.touchType, targetName, ctx)) return false;
      } else {
        if (ev.touchType) return false;
      }
      return true;
    }
    const isBroadcastEventWithTouchTypeFilter =
      eventName === "event_collision_enter" ||
      eventName === "event_collision_stay" ||
      eventName === "event_collision_exit" ||
      eventName === "event_animation_finish";
    if (isBroadcastEventWithTouchTypeFilter) {
      if (ev.touchType && !matchCollisionFilter(ev.touchType, touchType, ctx)) return false;
    } else {
      if (ev.touchType && !matchEventArg(ev.touchType, touchType, ctx)) return false;
    }
    if (ev.targetName && !matchEventArg(ev.targetName, targetName, ctx)) return false;
    // FIX (TARGETNAME MATCHING): When the caller passes a `targetName` (meaning
    // the event is being fired on an object OTHER than the touched one, for
    // targetName matching), ONLY fire scripts that HAVE a targetName. Scripts
    // WITHOUT targetName should only fire on the directly-touched object
    // (where targetName is undefined/empty).
    //
    // This prevents: clicking button A fires button B's `on touch:` script
    // (without targetName) — which is wrong. Button B's `on touch:` should
    // only fire when button B itself is touched.
    //
    // FIX (COLLISION/EVENT BROADCAST REGRESSION): This rule was incorrectly
    // applied to COLLISION events and ANIMATION_FINISH events, where the
    // filter lives in `touchType` (the OTHER object's name), NOT in
    // `targetName`. For these events, the dispatch always passes a non-empty
    // targetName (the other object's name), and the script filter is set on
    // `ev.touchType` — so the rule "if (targetName && !ev.targetName) return false"
    // would filter out every collision_enter handler. The user's script:
    //   on collision_enter("Node 1.lantai"):
    //     print("hello")
    // was rejected silently because ev.targetName was undefined (the filter
    // "Node 1.lantai" lives in ev.touchType). Skip the rule for collision
    // and animation_finish events.
    if (targetName && !ev.targetName && !isBroadcastEventWithTouchTypeFilter) return false;
    return true;
  });

  for (const ev of matches) {
    try {
      const result = runBytecode(ev.code, ctx, execBuiltin);
      if (result.status === "yield") yields.push(result);
    } catch (e) {
      if (e instanceof BreakSignal || e instanceof ContinueSignal) {
        // Top-level break/continue — ignore
        continue;
      }
      if (e instanceof ReturnSignal) {
        // Top-level return — ignore
        continue;
      }
      if (e instanceof Error) {
        ctx.log(`Script error: ${e.message}`, "error");
      }
    }
  }
  return yields;
}
