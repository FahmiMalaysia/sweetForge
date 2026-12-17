// @vitest-environment happy-dom
/**
 * Verify the anchor double-apply fix.
 *
 * Before the fix:
 *   - syncAnchorsToRuntime bakes the anchor offset into transform.x in-place
 *     (so transform.x becomes the DISPLAY position, e.g. -590 for a UI+free
 *     object at authorX=0, sX=100, visibleRegion.left=-640).
 *   - render() ALSO calls applyAnchor on transform.x — adding the offset a
 *     second time. The UI+free object would jump from screen x=50 (correct)
 *     to screen x=-540 (off-screen left).
 *
 * After the fix:
 *   - render() uses the raw transform directly (transform.x is already the
 *     display position from syncAnchorsToRuntime). The UI+free object
 *     renders at screen x=50 (matching the editor's RunPreview).
 *
 * Also verifies z-index default for UI:
 *   - Before: `z || 0` for all → UI without explicit z renders at z=0
 *   - After: `z ?? 500` for UI → UI without explicit z renders at z=500
 *     (matches editor RunPreview).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { boot, StandaloneGame } from "@/export-runtime/entry";
import type { GamePackage } from "@/lib/gamePackage";

// Helper: build a minimal game package with a single UI object.
function buildPackage(opts: { ui?: boolean; z?: number; anchor?: string; x?: number; sX?: number; sY?: number }): GamePackage {
  return {
    format: "applet-engine-game-package",
    version: 1,
    engineSchemaVersion: 1,
    project: {
      id: "test-anchor-fix",
      name: "Anchor Fix Test",
      scenes: [{
        id: "s1",
        name: "Scene 1",
        objects: [{
          id: "obj1",
          name: "Object 1",
          type: "sprite",
          transform: {
            x: opts.x ?? 0,
            y: 0,
            sX: opts.sX ?? 100,
            sY: opts.sY ?? 100,
            rot: 0,
            opacity: 1,
            anchor: opts.anchor ?? "free",
            ...(opts.ui !== undefined ? { ui: opts.ui } : {}),
            ...(opts.z !== undefined ? { z: opts.z } : {}),
          },
          components: [{ id: "c1", type: "sprite", color: "#ff0000" }],
        }],
        variables: [],
      }],
      gameSettings: { orientation: "landscape", displayMode: "cover" },
    },
  } as unknown as GamePackage;
}

describe("anchor double-apply fix", () => {
  let originalApp: HTMLElement | null;
  let root: HTMLElement;

  beforeEach(() => {
    // Create a fresh #app element for each test.
    originalApp = document.getElementById("app");
    if (originalApp) originalApp.remove();
    root = document.createElement("div");
    root.id = "app";
    document.body.appendChild(root);
  });

  afterEach(() => {
    // Clean up — remove the test #app.
    const app = document.getElementById("app");
    if (app) app.remove();
    if (originalApp) document.body.appendChild(originalApp);
  });

  it("UI+free object at (0,0) renders at correct screen position (not double-applied)", () => {
    // happy-dom viewport defaults to 1024x768. With logical 1280x720 cover mode:
    //   scaleX = 1024/1280 = 0.8, scaleY = 768/720 = 1.0667
    //   cover scale = max = 1.0667
    //   visible width = 1024 / 1.0667 = 960, visible height = 768 / 1.0667 = 720
    //   visibleRegion.left = -480, top = -360, w = 960, h = 720
    // For UI+free at authorX=0, sX=100:
    //   syncAnchorsToRuntime bakes: transform.x = visibleRegion.left + authorX + sX/2
    //     = -480 + 0 + 50 = -430
    //   render uses raw transform.x = -430
    //   screenX = logicalW/2 + transform.x = 640 + (-430) = 210
    //   group.style.left = "210px" (CORRECT, no double-apply)
    //
    // If the BUG was present (applyAnchor called again in render):
    //   anchored.x = visibleRegion.left + transform.x + sX/2 = -480 + (-430) + 50 = -860
    //   screenX = 640 + (-860) = -220
    //   group.style.left = "-220px"  ← BUG (off-screen left)
    const pkg = buildPackage({ ui: true, anchor: "free", x: 0, sX: 100, sY: 100 });
    (globalThis as any).__APPLET_GAME_PACKAGE__ = pkg;
    boot();
    const group = root.querySelector(".applet-group") as HTMLElement | null;
    expect(group).not.toBeNull();
    const left = group!.style.left;
    // The value should be "210px" (the editor-matching position).
    // If it's "-220px", the double-apply bug is back.
    expect(left).toBe("210px");
  });

  it("UI object without explicit z defaults to z-index 500 (matches editor)", () => {
    // Editor RunPreview.tsx: zIndex = isScreenSpace ? (obj.transform.z ?? 500) : (obj.transform.z || 0)
    // For UI without z, ?? = 500. Runtime should match.
    const pkg = buildPackage({ ui: true, anchor: "free" });
    (globalThis as any).__APPLET_GAME_PACKAGE__ = pkg;
    boot();
    const group = root.querySelector(".applet-group") as HTMLElement | null;
    expect(group).not.toBeNull();
    expect(group!.style.zIndex).toBe("500");
  });

  it("UI object with explicit z=5 renders at z-index 5 (matches editor)", () => {
    const pkg = buildPackage({ ui: true, anchor: "free", z: 5 });
    (globalThis as any).__APPLET_GAME_PACKAGE__ = pkg;
    boot();
    const group = root.querySelector(".applet-group") as HTMLElement | null;
    expect(group).not.toBeNull();
    expect(group!.style.zIndex).toBe("5");
  });

  it("Non-UI object without z defaults to z-index 0 (matches editor)", () => {
    // Editor: zIndex = isScreenSpace ? (z ?? 500) : (z || 0)
    // For non-UI without z, || = 0. Runtime should match.
    const pkg = buildPackage({ ui: false, anchor: "free" });
    (globalThis as any).__APPLET_GAME_PACKAGE__ = pkg;
    boot();
    const group = root.querySelector(".applet-group") as HTMLElement | null;
    expect(group).not.toBeNull();
    expect(group!.style.zIndex).toBe("0");
  });

  it("Non-UI object with explicit z=10 renders at z-index 10 (matches editor)", () => {
    const pkg = buildPackage({ ui: false, anchor: "free", z: 10 });
    (globalThis as any).__APPLET_GAME_PACKAGE__ = pkg;
    boot();
    const group = root.querySelector(".applet-group") as HTMLElement | null;
    expect(group).not.toBeNull();
    expect(group!.style.zIndex).toBe("10");
  });

  it("UI object with z=0 stays at z-index 0 (?? semantics, not ||)", () => {
    // Editor: z ?? 500 — explicit z=0 stays at 0 (only null/undefined → 500).
    // Runtime must match. Before fix, runtime used `z || 0` which made z=0 → 0
    // for ALL objects — but for UI the EDITOR uses `?? 500` so z=0 stays at 0
    // and undefined becomes 500. The runtime now matches that.
    const pkg = buildPackage({ ui: true, anchor: "free", z: 0 });
    (globalThis as any).__APPLET_GAME_PACKAGE__ = pkg;
    boot();
    const group = root.querySelector(".applet-group") as HTMLElement | null;
    expect(group).not.toBeNull();
    expect(group!.style.zIndex).toBe("0");
  });
});
