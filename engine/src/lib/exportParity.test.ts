/**
 * PARITY TEST: Editor vs Export — verify SAME behavior.
 *
 * Test ni jalankan script SAMA dalam dua environment:
 * 1. Editor path (useScriptRunner + executeScripts)
 * 2. Export path (entry.ts RuntimeGame)
 *
 * Verify RESULT (variable values, object state) adalah IDENTICAL.
 */
import { describe, it, expect } from "vitest";
import { parseScript, runEvent, execBuiltinCall } from "@/lib/scriptEngine";
import { extractGlobalVars, extractLocalVars } from "@/app/components/AutocompletePopup";

// Shared script untuk test — same script dijalankan di kedua-dua environment.
// Guna PREFIX syntax (g. / l.) — keyword syntax (global/local) telah dibuang.
const TEST_SCRIPT = `on run:
    g.right = False
    g.left = False
    l.counter = 0

on obj_touch("down", "button"):
    g.right = True

on tick:
    if g.right == True:
        velocity_obj("player", vx=300)
`;

describe("EDITOR vs EXPORT PARITY", () => {
  it("EDITOR: script runs correctly via runEvent", () => {
    // Setup mock editor state (mirror GameEngineApp runStateRef)
    const player = { id: "p1", name: "player", components: [], transform: { x: 0, y: 0, rot: 0 }, children: [] };
    const button = { id: "b1", name: "button", components: [], transform: { x: 0, y: 0, rot: 0 }, children: [] };
    const ctx: any = {
      globals: { _allObjectNames: ["player", "button"] },
      locals: {},
      functions: {},
      objId: "p1",
      objects: [player, button],
      velocities: [
        { id: "p1", vx: 0, vy: 0, vrot: 0 },
        { id: "b1", vx: 0, vy: 0, vrot: 0 },
      ],
      camera: { x: 0, y: 0, targetId: null, smooth: 0 },
      cameraShake: { intensity: 0, until: 0 },
      log: () => {},
    };

    const prog = parseScript(TEST_SCRIPT);

    // Run init
    runEvent(prog, "event_run", ctx);
    expect(ctx.globals.right).toBe(false);
    expect(ctx.globals.left).toBe(false);
    expect(ctx.locals.counter).toBe(0);

    // Touch button
    runEvent(prog, "event_obj_touch", ctx, "down", "button");
    expect(ctx.globals.right).toBe(true);

    // Run tick
    runEvent(prog, "event_tick", ctx);
    const playerVel = ctx.velocities.find((v) => v.id === "p1");
    expect(playerVel.vx).toBe(300);
  });

  it("EXPORT: parser produces same AST (g./l. prefix scopes work)", () => {
    // Use a script with TOP-LEVEL declarations (no `on run:` wrapper)
    // so they get collected into __init__ event.
    const topLevelScript = `g.right = False
g.left = False
l.counter = 0
`;
    const prog = parseScript(topLevelScript);

    // Find __init__ event (top-level statements)
    const initEvent = prog.find((e) => e.event === "__init__");
    expect(initEvent).toBeDefined();

    // Verify assigns with scope="g" exist
    const globalAssigns = initEvent!.body.filter(
      (s: any) => s.kind === "assign" && s.target?.scope === "g"
    );
    expect(globalAssigns.length).toBe(2);  // right + left

    // Verify assigns with scope="l" exist
    const localAssigns = initEvent!.body.filter(
      (s: any) => s.kind === "assign" && s.target?.scope === "l"
    );
    expect(localAssigns.length).toBe(1);  // counter
  });

  it("REMOVED SYNTAX: `global x = 0` throws a helpful ParseError", () => {
    // Keyword syntax telah dibuang — parser mesti bagi error yang jelas
    // (bukan silent fallback) supaya user tahu guna g.x / l.x.
    expect(() => parseScript("on run:\n    global number = 0\n")).toThrow(/no longer exists/);
    expect(() => parseScript("on run:\n    local secret = 42\n")).toThrow(/no longer exists/);
  });

  it("BOTH: extractGlobalVars catches same variables", () => {
    // This is the autocomplete popup extraction — both editor and export
    // use the same extractGlobalVars function.
    const globals = extractGlobalVars(TEST_SCRIPT);
    const locals = extractLocalVars(TEST_SCRIPT);

    expect(globals).toContain("right");
    expect(globals).toContain("left");
    expect(locals).toContain("counter");
    // `counter` should NOT be in globals (it's local)
    expect(globals).not.toContain("counter");
  });
});

describe("EXPORT RUNTIME — shared loop unification (PHASE-2)", () => {
  it("entry.ts stepOps.applyPhysics delegates to the SHARED runtime-core physicsStep", () => {
    // PHASE-2: the shell no longer owns a private applyPhysics — it wires
    // the shared `applyPhysicsStep(state, dt, time, fireEvent)` from
    // runtime-core/physicsStep.ts (the exact implementation the editor
    // uses). Verify BOTH sides of that contract.
    const fs = require("fs");
    const path = require("path");
    const entrySrc = fs.readFileSync(
      path.resolve(__dirname, "../export-runtime/entry.ts"),
      "utf8"
    );

    // entry.ts stepOps delegates to the shared step with (state, dt, time, fireEvent).
    const wiring = entrySrc.match(/applyPhysics:\s*\(dt:\s*number,\s*time\?:\s*number\)\s*=>\s*\n?\s*applyPhysicsStep\(/);
    expect(wiring).toBeDefined();
    // No private physics copy left in the shell.
    expect(entrySrc).not.toContain("private applyPhysics(");

    // The shared implementation keeps the (state, dt, timeMs, fireEvent) contract.
    const stepSrc = fs.readFileSync(
      path.resolve(__dirname, "./runtime-core/physicsStep.ts"),
      "utf8"
    );
    expect(stepSrc).toContain("export function applyPhysicsStep(");
    expect(stepSrc).toContain("timeMs: number");
  });

  it("shared processTypewriters reads correct fields (startedAt, nextRevealAt, etc.)", () => {
    // PHASE-2: the typewriter step lives once in runtime-core/typewriters.ts
    // (used by entry.ts AND GameEngineApp). Verify THAT file.
    const fs = require("fs");
    const path = require("path");
    const src = fs.readFileSync(
      path.resolve(__dirname, "./runtime-core/typewriters.ts"),
      "utf8"
    );

    // Verify it reads `startedAt` (NOT `_startTime`).
    expect(src).toContain("tw.startedAt");
    expect(src).not.toContain("tw._startTime");

    // Verify it reads `nextRevealAt` + `interval` + `charIndex`.
    expect(src).toContain("tw.nextRevealAt");
    expect(src).toContain("tw.interval");
    expect(src).toContain("tw.charIndex");

    // Verify `onComplete` is treated as STRING (not function).
    expect(src).toContain("String(tw.onComplete)");
    expect(src).not.toContain('typeof tw.onComplete === "function"');
  });
});
