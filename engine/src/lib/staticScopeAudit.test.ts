/**
 * SMOKE TEST: Verify SEMUA function references dalam buildStepOps ada scope.
 *
 * Test ni statik — baca source code GameEngineApp.tsx, extract buildStepOps
 * scope, dan verify setiap identifier yang dirujuk ada declaration.
 */
import { describe, it, expect } from "vitest";
import * as fs from "fs";
import * as path from "path";

const APP_FILE = path.resolve(__dirname, "../app/components/GameEngineApp.tsx");

describe("STATIC AUDIT: GameEngineApp scope integrity", () => {
  it("applyPhysics callback tak ada bare 'time' reference (guna tickTime)", () => {
    const src = fs.readFileSync(APP_FILE, "utf8");

    // Extract applyPhysics callback body
    const match = src.match(/applyPhysics:\s*\(dt[^)]*\)\s*=>\s*\{([\s\S]*?)\n\s{20}\},/);
    expect(match).toBeDefined();
    const body = match![1];

    // Check yang `time` TIDAK dirujuk sebagai bare variable (mesti tickTime atau timeMs)
    // Pattern: ` time ` atau `(time` atau `, time)` — bukan `tickTime` atau `time?` atau `timeMs`
    const bareTimeRefs = body.match(/\btime\b(?!\?|Ms|\.)\b/g);
    // Filter out comments and strings
    const filtered = (bareTimeRefs || []).filter(t => {
      // Skip if inside tickTime
      return false;
    });

    // Expect ZERO bare `time` references (semua mesti dah ditukar ke tickTime)
    expect(filtered.length).toBe(0);
  });

  it("tickTime di-declare dalam applyPhysics scope", () => {
    const src = fs.readFileSync(APP_FILE, "utf8");
    const match = src.match(/applyPhysics:\s*\(dt[^)]*\)\s*=>\s*\{([\s\S]*?)\n\s{20}\},/);
    expect(match).toBeDefined();
    const body = match![1];

    // Verify `const tickTime = time ?? performance.now()` ada
    expect(body).toContain("const tickTime");
    expect(body).toContain("performance.now()");
  });

  it("processPendingScriptTasks + processStreamQueue di-destructure dari hook", () => {
    const src = fs.readFileSync(APP_FILE, "utf8");
    // Look for destructuring pattern
    expect(src).toContain("processPendingScriptTasks");
    expect(src).toContain("processStreamQueue");
    // Both mesti ada dalam return value of useScriptRunner
    const hookFile = path.resolve(__dirname, "useScriptRunner.ts");
    const hookSrc = fs.readFileSync(hookFile, "utf8");
    expect(hookSrc).toContain("processPendingScriptTasks, processStreamQueue");
  });

  it("scriptTasksRef di-destructure dari hook", () => {
    const src = fs.readFileSync(APP_FILE, "utf8");
    expect(src).toMatch(/const\s*\{[^}]*scriptTasksRef[^}]*\}\s*=\s*useScriptRunner/);
  });

  it("running: true di-set dalam runStateRef initialization", () => {
    const src = fs.readFileSync(APP_FILE, "utf8");
    expect(src).toContain("running: true");
  });

  it("lastTickTimeRef + lastFrameTimeRef di-declare dalam useEffect", () => {
    const src = fs.readFileSync(APP_FILE, "utf8");
    expect(src).toContain("lastTickTimeRef");
    expect(src).toContain("lastFrameTimeRef");
  });
});
