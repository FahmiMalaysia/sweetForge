import { describe, it, expect } from "vitest";
import { sanitizeCreative, buildFallbackCreative } from "./adCreative";

describe("buildFallbackCreative", () => {
  it("is deterministic for the same game id", () => {
    expect(buildFallbackCreative("Dragon", "g1")).toEqual(buildFallbackCreative("Dragon", "g1"));
  });
  it("uses a valid hex accent and a known style", () => {
    const c = buildFallbackCreative("Dragon", "g1");
    expect(c.accent).toMatch(/^#[0-9a-f]{6}$/i);
    expect(["sweep", "zoom", "pulse"]).toContain(c.style);
  });
  it("caps very long titles", () => {
    expect(buildFallbackCreative("x".repeat(200), "g").title.length).toBe(40);
  });
});

describe("sanitizeCreative", () => {
  it("accepts a valid creative from the server", () => {
    expect(sanitizeCreative({ title: "Hero", tagline: "Try it", accent: "#f5a623", style: "zoom" }, "fallback"))
      .toEqual({ title: "Hero", tagline: "Try it", accent: "#f5a623", style: "zoom", features: [], imageUrl: null });
  });
  it("rejects a bad colour instead of injecting it into CSS", () => {
    const c = sanitizeCreative({ accent: "red; background:url(x)" }, "Game", "g1");
    expect(c.accent).toMatch(/^#[0-9a-f]{6}$/i);
  });
  it("rejects an unknown style", () => {
    const c = sanitizeCreative({ style: "video" }, "Game", "g1");
    expect(["sweep", "zoom", "pulse"]).toContain(c.style);
  });
  it("falls back when the server sends nothing", () => {
    expect(sanitizeCreative(null, "Game", "g1")).toEqual(buildFallbackCreative("Game", "g1"));
  });
  it("accepts a cached game image path and rejects embedded data", () => {
    expect(sanitizeCreative({ imageUrl: "/api/games/u1/g1/header?v=123" }, "G").imageUrl)
      .toBe("/api/games/u1/g1/header?v=123");
    expect(sanitizeCreative({ imageUrl: "data:image/png;base64,AAAA" }, "G").imageUrl).toBeNull();
    expect(sanitizeCreative({ imageUrl: "javascript:alert(1)" }, "G").imageUrl).toBeNull();
  });
  it("trims oversize text", () => {
    const c = sanitizeCreative({ title: "t".repeat(100), tagline: "u".repeat(100) }, "G");
    expect(c.title.length).toBe(40);
    expect(c.tagline.length).toBe(60);
  });
});

describe("features", () => {
  it("keeps at most 3 short feature chips", () => {
    const c = sanitizeCreative({ features: ["a", "b", "c", "d", "e"] }, "G", "g");
    expect(c.features).toEqual(["a", "b", "c"]);
  });
  it("drops empty and non-string items and trims long ones", () => {
    const c = sanitizeCreative({ features: ["  ", 5, "x".repeat(60)] }, "G", "g");
    expect(c.features).toEqual(["x".repeat(24)]);
  });
  it("defaults to no chips when none are given (never invents claims)", () => {
    expect(sanitizeCreative({}, "G", "g").features).toEqual([]);
  });
});
