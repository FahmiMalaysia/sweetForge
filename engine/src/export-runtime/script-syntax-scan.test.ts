// @vitest-environment happy-dom
// FIX (PYTHON SYNTAX ERRORS SENYAP) — ujian regresi.
//
// Latar belakang: parser DSL Python-like sentiasa dikemas kini, tetapi APK
// membawa snapshot export-runtime.js lama. Parser lama gagal parse syntax
// baharu dan executeEventDispatch hanya LOG ke console — skrip dilangkau
// senyap, jadi "bug muncul di APK tapi tak wujud di enjin". Kini boot mengimbas
// semua skrip dan menunjukkan ralat pada overlay yang kelihatan.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { boot } from "./entry";

const pkg: any = {
  format: "applet-engine-game-package",
  version: 1,
  engineSchemaVersion: 1,
  exportedAt: "2026-01-01T00:00:00.000Z",
  assetManifest: [],
  project: {
    id: "syntax-scan-test",
    resolutionMode: "landscape",
    assets: [],
    joysticks: [],
    gameSettings: { appName: "Syntax Scan", packageName: "com.example.syntax", startupSceneId: "menu" },
    scenes: [{
      id: "menu",
      name: "Menu",
      variables: [],
      objects: [{
        id: "label",
        name: "Label",
        transform: { x: 0, y: 0, sX: 300, sY: 60, rot: 0 },
        color: "#fff",
        components: [{ id: "text", type: "text", text: "ok", fontSize: 20, color: "#fff" }],
        children: [],
      }],
    }],
  },
};

describe("boot-time script syntax scan (export runtime)", () => {
  const originalRaf = globalThis.requestAnimationFrame;
  const originalCancel = globalThis.cancelAnimationFrame;

  beforeEach(() => {
    document.body.innerHTML = '<div id="app"></div>';
    globalThis.requestAnimationFrame = vi.fn(() => 1) as any;
    globalThis.cancelAnimationFrame = vi.fn() as any;
    delete (globalThis as any).__APPLET_GAME_PACKAGE__;
    delete (globalThis as any).__APPLET_SCRIPT_ERRORS__;
  });

  afterEach(() => {
    globalThis.requestAnimationFrame = originalRaf;
    globalThis.cancelAnimationFrame = originalCancel;
    delete (globalThis as any).__APPLET_GAME_PACKAGE__;
    delete (globalThis as any).__APPLET_SCRIPT_ERRORS__;
    document.body.innerHTML = "";
  });

  it("menunjukkan overlay + __APPLET_SCRIPT_ERRORS bila ada syntax error, game tetap dimulakan", () => {
    const broken = structuredClone(pkg);
    broken.project.scenes[0].objects[0].components.push({
      id: "script-broken",
      type: "script",
      useCode: true,
      code: "x = = 1\nprint(x)",
      localVars: [],
    });
    (globalThis as any).__APPLET_GAME_PACKAGE__ = broken;

    boot();

    // Overlay kelihatan (bukan log console senyap)
    const overlay = document.getElementById("applet-script-error-overlay");
    expect(overlay).not.toBeNull();
    expect(overlay!.textContent).toContain("SCRIPT SYNTAX ERROR");
    expect(overlay!.textContent).toContain("Menu / Label");
    // Ralat boleh diperiksa secara programatik (remote debugging APK)
    const errors = (globalThis as any).__APPLET_SCRIPT_ERRORS__;
    expect(Array.isArray(errors)).toBe(true);
    expect(errors.length).toBeGreaterThanOrEqual(1);
    expect(errors[0].line).toBeGreaterThanOrEqual(1);
    expect(errors[0].message.length).toBeGreaterThan(0);
    // Game tetap dimulakan — ralat syntax TIDAK mematikan seluruh runtime
    expect(document.querySelector(".applet-stage")).not.toBeNull();
  });

  it("menjumpai skrip dalam children bersarang", () => {
    const nested = structuredClone(pkg);
    nested.project.scenes[0].objects[0].children.push({
      id: "child-obj",
      name: "Child",
      transform: { x: 0, y: 0, sX: 50, sY: 50, rot: 0 },
      color: "#fff",
      components: [{ id: "script-child", type: "script", useCode: true, code: "x = = 2", localVars: [] }],
      children: [],
    });
    (globalThis as any).__APPLET_GAME_PACKAGE__ = nested;

    boot();

    const errors = (globalThis as any).__APPLET_SCRIPT_ERRORS__;
    expect(Array.isArray(errors)).toBe(true);
    expect(errors.some((e: any) => e.where === "Menu / Child")).toBe(true);
  });

  it("tiada overlay bila semua skrip sah", () => {
    (globalThis as any).__APPLET_GAME_PACKAGE__ = structuredClone(pkg);
    boot();
    expect(document.getElementById("applet-script-error-overlay")).toBeNull();
    expect((globalThis as any).__APPLET_SCRIPT_ERRORS__).toBeUndefined();
    expect(document.querySelector(".applet-stage")).not.toBeNull();
  });

  it("overlay ditutup bila diketik", () => {
    const broken = structuredClone(pkg);
    broken.project.scenes[0].objects[0].components.push({
      id: "script-broken",
      type: "script",
      useCode: true,
      code: "x = = 1",
      localVars: [],
    });
    (globalThis as any).__APPLET_GAME_PACKAGE__ = broken;

    boot();
    const overlay = document.getElementById("applet-script-error-overlay")!;
    expect(overlay).not.toBeNull();
    overlay.dispatchEvent(new (globalThis as any).Event("click"));
    expect(document.getElementById("applet-script-error-overlay")).toBeNull();
  });

  it("boot membawa cap versi runtime pada console", () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    (globalThis as any).__APPLET_GAME_PACKAGE__ = structuredClone(pkg);
    boot();
    const stampLine = logSpy.mock.calls
      .map((args) => String(args[0]))
      .find((line) => line.includes("[Applet] runtime build:"));
    expect(stampLine).toBeDefined();
    expect(stampLine!.length).toBeGreaterThan("[Applet] runtime build:".length);
    logSpy.mockRestore();
  });
});
