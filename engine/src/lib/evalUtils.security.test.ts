/**
 * Security + regression tests untuk evalUtils (safe expression evaluator).
 * Laporan keselamatan: evalExpr lama guna new Function() — kena boleh jalankan
 * kod JavaScript daripada data projek. Evaluator baru mesti:
 *   1. Kekalkan behaviour normal (matematik, obj(), Math.*, g/l, ternary)
 *   2. SEKAT semua laluan escape: constructor, __proto__, member access pada
 *      function, panggilan selain whitelist, dsb.
 */
import { describe, it, expect } from "vitest";
import { evalExpr } from "./evalUtils";
import type { RenderObject } from "./types";

const objects: RenderObject[] = [
  {
    id: "o1",
    name: "Player",
    transform: { x: 100, y: 200, sX: 150, sY: 150, rot: 45, opacity: 0.8 },
  } as any,
  {
    id: "o2",
    name: "Enemy",
    transform: { x: 300, y: 400, sX: 100, sY: 100, rot: 0, opacity: 1 },
  } as any,
];
const velocities = [{ id: "o1", vx: 5, vy: -2 }];
const ctx = { g: { score: 7, speed: 2.5, delta: 0.016 }, l: { hp: 3 } };
const cur = "o1";

describe("evalExpr — normal behaviour dikekalkan", () => {
  it("arithmetic asas", () => {
    expect(evalExpr("1 + 2 * 3", ctx)).toBe(7);
    expect(evalExpr("(1 + 2) * 3", ctx)).toBe(9);
    expect(evalExpr("10 / 4", ctx)).toBe(2.5);
    expect(evalExpr("2 ** 10", ctx)).toBe(1024);
    expect(evalExpr("10 % 3", ctx)).toBe(1);
  });

  it("self properties", () => {
    expect(evalExpr("positionX + 10", ctx, objects, velocities, cur)).toBe(110);
    expect(evalExpr("positionY * 2", ctx, objects, velocities, cur)).toBe(400);
    expect(evalExpr("scaleX", ctx, objects, velocities, cur)).toBe(150);
    expect(evalExpr("velocityX * 60", ctx, objects, velocities, cur)).toBe(300);
    expect(evalExpr("opacity", ctx, objects, velocities, cur)).toBe(0.8);
  });

  it("pre-processing lama: 'position x' & TRUE/FALSE", () => {
    expect(evalExpr("position x + 1", ctx, objects, velocities, cur)).toBe(101);
    expect(evalExpr("1 > 0 ? TRUE : FALSE", ctx)).toBe(true);
  });

  it("obj('Name') dan member access", () => {
    expect(evalExpr("obj('Enemy').x - obj('Player').x", ctx, objects, velocities, cur)).toBe(200);
    expect(evalExpr("obj('Player').angle", ctx, objects, velocities, cur)).toBe(45);
  });

  it("Math whitelist", () => {
    expect(evalExpr("Math.abs(-5)", ctx)).toBe(5);
    expect(evalExpr("Math.floor(2.7)", ctx)).toBe(2);
    expect(evalExpr("Math.max(1, 9, 4)", ctx)).toBe(9);
    expect(evalExpr("Math.PI > 3.14 && Math.PI < 3.15", ctx)).toBe(true);
    const r = evalExpr("Math.random()", ctx) as number;
    expect(r).toBeGreaterThanOrEqual(0);
    expect(r).toBeLessThanOrEqual(1);
  });

  it("g / l globals & locals", () => {
    expect(evalExpr("g.score * 10", ctx)).toBe(70);
    expect(evalExpr("l.hp + g.speed", ctx)).toBe(5.5);
    expect(evalExpr("g.delta", ctx)).toBe(0.016);
  });

  it("perbandingan + logik + ternary", () => {
    expect(evalExpr("1 < 2 && 3 > 2", ctx)).toBe(true);
    expect(evalExpr("1 > 2 || 5 == 5", ctx)).toBe(true);
    expect(evalExpr("5 != 4", ctx)).toBe(true);
    expect(evalExpr("g.score > 5 ? 100 : 200", ctx)).toBe(100);
    expect(evalExpr("1 == 1 and 2 == 2", ctx)).toBe(true); // alias Python
  });

  it("indexing array/plain object", () => {
    const c2 = { g: { items: [10, 20, 30], cfg: { hp: 99 } }, l: {} };
    expect(evalExpr("g.items[1]", c2)).toBe(20);
    expect(evalExpr("g.cfg.hp", c2)).toBe(99);
  });

  it("null / none dan error format lama", () => {
    expect(evalExpr("none", ctx)).toBeNull();
    expect(evalExpr("", ctx)).toBeNull();
    expect(() => evalExpr("foo +", ctx)).toThrowError(/Expression 'foo \+' error/);
  });
});

describe("evalExpr — SECURITY: semua escape paths disekat", () => {
  it("constructor escape (classic new Function sandbox escape) ditolak", () => {
    expect(() =>
      evalExpr("g.constructor.constructor('return 1+1')()", ctx)
    ).toThrowError(/tidak dibenarkan|tidak disokong|error/);
  });

  it("__proto__ access ditolak", () => {
    expect(() => evalExpr("g.__proto__", ctx)).toThrowError(/tidak dibenarkan/);
    expect(() => evalExpr("g['__proto__']", ctx)).toThrowError(/tidak dibenarkan/);
    expect(() => evalExpr("obj('Player').__proto__", ctx, objects, velocities, cur)).toThrowError(/tidak dibenarkan/);
  });

  it("member access pada function ditolak (contoh: f.call / f.constructor)", () => {
    // Math.min ialah function — akses .constructor mesti gagal
    expect(() => evalExpr("Math.min.constructor", ctx)).toThrowError(/tidak dibenarkan/);
    expect(() => evalExpr("Math.min.call(null, 1)", ctx)).toThrowError(/tidak dibenarkan|Panggilan/);
  });

  it("panggilan selain obj/Math disekat", () => {
    expect(() => evalExpr("eval('1+1')", ctx)).toThrowError(/Unknown variable|Panggilan|error/);
    expect(() => evalExpr("Function('return 1')()", ctx)).toThrowError(/error/);
    expect(() => evalExpr("fetch('http://evil.example')", ctx)).toThrowError(/error/);
    expect(() => evalExpr("g.win()", ctx)).toThrowError(/Panggilan/);
  });

  it("Math non-whitelist ditolak", () => {
    // Tiada Math.eval — Math tak ada eval, tapi whitelist mesti tolak method lain
    expect(() => evalExpr("Math.toString()", ctx)).toThrowError(/tidak dibenarkan/);
  });

  it("variable tak dikenali ditolak (behaviour lama: ReferenceError)", () => {
    expect(() => evalExpr("globalThis", ctx)).toThrowError(/Unknown variable/);
    expect(() => evalExpr("window", ctx)).toThrowError(/Unknown variable/);
    expect(() => evalExpr("process", ctx)).toThrowError(/Unknown variable/);
    expect(() => evalExpr("localStorage", ctx)).toThrowError(/Unknown variable/);
  });

  it("string injection melalui obj() name ditolak", () => {
    expect(() => evalExpr("obj('x'); eval('1')", ctx)).toThrowError(/error/);
  });

  it("assignment / new / template literal ditolak oleh parser", () => {
    expect(() => evalExpr("g.score = 999", ctx)).toThrowError(/error/);
    expect(() => evalExpr("new Date()", ctx)).toThrowError(/error/);
    expect(() => evalExpr("`abc`.length", ctx)).toThrowError(/error/);
  });

  it("tiada akses kefungisan window melalui rantaian panjang", () => {
    const deep = "g.a.b.c.d.e.f.g.h";
    expect(() => evalExpr(deep, ctx)).toThrowError(/error/);
  });
});
