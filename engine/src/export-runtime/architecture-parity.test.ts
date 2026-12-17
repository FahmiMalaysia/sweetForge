// @vitest-environment happy-dom
/**
 * Architecture regression test: published-game Play must match editor's
 * RunPreview behavior for CONTAINER + CHILD scenarios.
 *
 * Previously the runtime used a RECURSIVE nested-DOM approach where children
 * were rendered INSIDE the parent's wrapper. This caused structural divergences:
 *   - When parent had visible:false, the whole subtree disappeared in Play
 *     (but stayed visible in editor because children are flattened separately).
 *   - When parent was type="clip", children were nested inside the clipped
 *     wrapper, hiding them. Editor's flat siblings each had their own clip-path.
 *
 * After the flat-render refactor, the runtime uses flattenWithWorldTransform
 * — same as editor — so children render as SIBLINGS of their parent in the
 * world layer. Visibility + clipping are per-object.
 *
 * These tests verify the refactor fixes the structural bugs.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { StandaloneGame } from "@/export-runtime/entry";
import type { GamePackage } from "@/lib/gamePackage";

function makePackage(objects: any[]): GamePackage {
  return {
    format: "applet-engine-game-package",
    version: 1,
    engineSchemaVersion: 1,
    project: {
      id: "arch-test",
      name: "Architecture Test",
      resolutionMode: "landscape",
      assets: [],
      joysticks: [],
      animationClips: [],
      gameSettings: {
        appName: "ArchTest",
        packageName: "com.test.arch",
        version: "1.0.0",
        orientation: "landscape",
        displayMode: "cover",
        themeColor: "#000",
        startupSceneId: "s1",
      },
      scenes: [{
        id: "s1",
        name: "Scene 1",
        variables: [],
        objects,
      }],
    },
  } as unknown as GamePackage;
}

describe("architecture: container + child render parity", () => {
  let originalApp: HTMLElement | null;
  let root: HTMLElement;

  beforeEach(() => {
    originalApp = document.getElementById("app");
    if (originalApp) originalApp.remove();
    root = document.createElement("div");
    root.id = "app";
    document.body.appendChild(root);
  });

  afterEach(() => {
    const app = document.getElementById("app");
    if (app) app.remove();
    if (originalApp) document.body.appendChild(originalApp);
  });

  it("hidden parent suppresses its children according to Transform.visible docs", () => {
    const pkg = makePackage([
      {
        id: "parent",
        name: "HiddenParent",
        type: "node",
        color: "#ff0000",
        transform: { x: 0, y: 0, sX: 200, sY: 200, rot: 0, z: 5, anchor: "free", opacity: 1, ui: false, visible: false },
        components: [{ id: "p-sp", type: "sprite", color: "#ff0000" }],
        children: [
          {
            id: "child",
            name: "ChildOfHiddenParent",
            type: "node",
            color: "#00ff00",
            parentId: "parent",
            transform: { x: 50, y: 50, sX: 50, sY: 50, rot: 0, z: 10, anchor: "free", opacity: 1, ui: false, visible: true },
            components: [{ id: "c-sp", type: "sprite", color: "#00ff00" }],
            children: [],
            visible: true,
          },
        ],
        visible: false,
      },
    ]);
    const game = new StandaloneGame(pkg, root);
    game.start();
    expect(root.querySelectorAll(".applet-group")).toHaveLength(0);
    game.stop();
  });

  it("children of type=clip container render as siblings with own clip-path", () => {
    // BUG: Previously a type=clip parent wrapped children INSIDE its stacking
    // context, so children got clipped by the parent's clip-path. Editor's
    // flat approach gives each child its OWN clip-path based on the ancestor
    // clip — clipping is per-object, not cascaded via DOM nesting.
    //
    // After refactor: each child renders as a sibling with clip-path computed
    // from the nearest clip ancestor. Children OUTSIDE the clip rect get
    // clipped to zero (effectively hidden), children INSIDE render fully.
    const pkg = makePackage([
      {
        id: "clip-container",
        name: "ClipContainer",
        type: "clip",
        clipShape: "rect",
        clipInset: 0,
        color: "#444444",
        transform: { x: 0, y: 0, sX: 200, sY: 200, rot: 0, z: 5, anchor: "free", opacity: 1, ui: false, visible: true },
        components: [{ id: "cc-sp", type: "sprite", color: "#444444" }],
        children: [
          {
            id: "inside-child",
            name: "Inside",
            type: "node",
            color: "#00ff00",
            parentId: "clip-container",
            transform: { x: 0, y: 0, sX: 50, sY: 50, rot: 0, z: 10, anchor: "free", opacity: 1, ui: false, visible: true },
            components: [{ id: "ic-sp", type: "sprite", color: "#00ff00" }],
            children: [],
            visible: true,
          },
        ],
        visible: true,
      },
    ]);
    const game = new StandaloneGame(pkg, root);
    game.start();
    // The clip container AND the inside-child should BOTH render.
    const groups = root.querySelectorAll(".applet-group");
    // Should have at least 2 — the container + the child.
    expect(groups.length).toBeGreaterThanOrEqual(2);
    // Find the green child group — its clip-path should be "inset(...)" computed
    // from the clip container's bounds.
    const greenGroups = Array.from(groups).filter((g) => {
      const el = g as HTMLElement;
      return el.style.backgroundColor === "#00ff00" || el.style.backgroundColor === "rgb(0, 255, 0)";
    });
    expect(greenGroups.length).toBe(1);
    // The inside child (at the clip container's center) should have NO clip-path
    // applied (it's fully inside the clip rect → 0 clip on all sides).
    // inset(0px 0px 0px 0px) means fully visible.
    const childClip = (greenGroups[0] as HTMLElement).style.clipPath;
    // Either no clip-path (undefined / empty) or inset(0px 0px 0px 0px).
    expect(childClip === "" || childClip === undefined || childClip === "inset(0px 0px 0px 0px)").toBe(true);
    game.stop();
  });

  it("published runtime applies a rotated clip in the child's local coordinates", () => {
    const pkg = makePackage([
      {
        id: "rotated-clip",
        name: "RotatedClip",
        type: "clip",
        clipShape: "rect",
        clipInset: 0,
        transform: { x: 0, y: 0, sX: 100, sY: 50, rot: 90, z: 0, anchor: "free", opacity: 1, ui: false, visible: true },
        components: [],
        children: [
          {
            id: "offset-child",
            name: "OffsetChild",
            type: "node",
            parentId: "rotated-clip",
            transform: { x: 40, y: 0, sX: 50, sY: 50, rot: 0, z: 0, anchor: "free", opacity: 1, ui: false, visible: true },
            components: [{ id: "offset-sp", type: "sprite", color: "#00ff00" }],
            children: [],
          },
        ],
      },
    ]);
    const game = new StandaloneGame(pkg, root);
    game.start();
    const child = Array.from(root.querySelectorAll(".applet-group")).find((group) =>
      (group as HTMLElement).style.backgroundColor === "#00ff00" ||
      (group as HTMLElement).style.backgroundColor === "rgb(0, 255, 0)",
    ) as HTMLElement | undefined;
    expect(child).toBeDefined();
    // v2.0.2 ORBIT: anak di local (40,0) dalam parent rot-90 kini mengorbit ke
    // world (0,40) — clip rect dinyatakan dalam frame lokal anak yang baru.
    expect(child!.style.clipPath).toBe("polygon(-65px 0px, 35px 0px, 35px 50px, -65px 50px)");
    game.stop();
  });

  it("child renders even when parent has no sprite/color (just a container)", () => {
    // BUG: Previously a "naked" parent (no sprite, no color) would still create
    // a wrapper and its children would be nested inside. After refactor, the
    // parent's wrapper still renders (empty), but children are siblings.
    // Both should be in the DOM.
    const pkg = makePackage([
      {
        id: "container",
        name: "Container",
        type: "node",
        transform: { x: 0, y: 0, sX: 100, sY: 100, rot: 0, z: 0, anchor: "free", opacity: 1, ui: false, visible: true },
        components: [], // NO sprite/text — naked container
        children: [
          {
            id: "child",
            name: "Child",
            type: "node",
            color: "#ff00ff",
            parentId: "container",
            transform: { x: 30, y: 30, sX: 40, sY: 40, rot: 0, z: 5, anchor: "free", opacity: 1, ui: false, visible: true },
            components: [{ id: "c-sp", type: "sprite", color: "#ff00ff" }],
            children: [],
            visible: true,
          },
        ],
        visible: true,
      },
    ]);
    const game = new StandaloneGame(pkg, root);
    game.start();
    // Both container (empty wrapper) AND child should render.
    const groups = root.querySelectorAll(".applet-group");
    expect(groups.length).toBeGreaterThanOrEqual(2);
    // Find the magenta child.
    const magentaGroups = Array.from(groups).filter((g) => {
      const el = g as HTMLElement;
      return el.style.backgroundColor === "#ff00ff" || el.style.backgroundColor === "rgb(255, 0, 255)";
    });
    expect(magentaGroups.length).toBe(1);
    game.stop();
  });

  it("nested children (3 levels deep) all render", () => {
    // BUG: Previously 3-level nesting required 3 recursive renderObject calls,
    // each nested inside the previous wrapper. If ANY ancestor was missing
    // (e.g. parent of parent), all descendants disappeared.
    // After refactor: flattenWithWorldTransform walks the WHOLE tree → every
    // descendant is in the flat list and renders as a sibling.
    const pkg = makePackage([
      {
        id: "lvl1",
        name: "Lvl1",
        type: "node",
        color: "#ff0000",
        transform: { x: 0, y: 0, sX: 100, sY: 100, rot: 0, z: 0, anchor: "free", opacity: 1, ui: false, visible: true },
        components: [{ id: "l1", type: "sprite", color: "#ff0000" }],
        children: [
          {
            id: "lvl2",
            name: "Lvl2",
            type: "node",
            color: "#00ff00",
            parentId: "lvl1",
            transform: { x: 20, y: 20, sX: 50, sY: 50, rot: 0, z: 0, anchor: "free", opacity: 1, ui: false, visible: true },
            components: [{ id: "l2", type: "sprite", color: "#00ff00" }],
            children: [
              {
                id: "lvl3",
                name: "Lvl3",
                type: "node",
                color: "#0000ff",
                parentId: "lvl2",
                transform: { x: 10, y: 10, sX: 25, sY: 25, rot: 0, z: 0, anchor: "free", opacity: 1, ui: false, visible: true },
                components: [{ id: "l3", type: "sprite", color: "#0000ff" }],
                children: [],
                visible: true,
              },
            ],
            visible: true,
          },
        ],
        visible: true,
      },
    ]);
    const game = new StandaloneGame(pkg, root);
    game.start();
    // All 3 levels should render — each as a sibling.
    const groups = root.querySelectorAll(".applet-group");
    expect(groups.length).toBeGreaterThanOrEqual(3);
    // Find each level by color.
    const colors = ["#ff0000", "#00ff00", "#0000ff"];
    for (const expectedColor of colors) {
      const matching = Array.from(groups).filter((g) => {
        const el = g as HTMLElement;
        return el.style.backgroundColor === expectedColor || el.style.backgroundColor === (
          expectedColor === "#ff0000" ? "rgb(255, 0, 0)" :
          expectedColor === "#00ff00" ? "rgb(0, 255, 0)" :
          "rgb(0, 0, 255)"
        );
      });
      expect(matching.length).toBe(1);
    }
    game.stop();
  });

  it("UI child of UI parent renders at correct screen position (no camera offset)", () => {
    // Setup: UI parent at world (0,0). UI child at local (50, 50) → world (50, 50).
    // UI ignores camera — screen position = logicalW/2 + worldX.
    // With logicalSize 1280×720 → screenX = 640 + 50 = 690, screenY = 360 + 50 = 410.
    //
    // Also: UI parent's anchor offset is baked by syncAnchorsToRuntime. For
    // a UI+free parent at (0,0) in cover mode (happy-dom 1024×768 → visible
    // region 960×720 → visibleRegion.left=-480, top=-360):
    //   baked parent.x = visibleRegion.left + authorX + sX/2 = -480 + 0 + 50 = -430
    //   baked parent screenX = 640 + (-430) = 210
    // Child's worldX = parent.x (baked) + child.x = -430 + 50 = -380
    // Child screenX = 640 + (-380) = 260
    //
    // We just verify: child is NOT at parent's position (it's offset by 50).
    const pkg = makePackage([
      {
        id: "ui-parent",
        name: "UIParent",
        type: "node",
        color: "#ff0000",
        transform: { x: 0, y: 0, sX: 100, sY: 100, rot: 0, z: 0, anchor: "free", opacity: 1, ui: true, visible: true },
        components: [{ id: "p-sp", type: "sprite", color: "#ff0000" }],
        children: [
          {
            id: "ui-child",
            name: "UIChild",
            type: "node",
            color: "#0000ff",
            parentId: "ui-parent",
            transform: { x: 50, y: 50, sX: 40, sY: 40, rot: 0, z: 5, anchor: "free", opacity: 1, ui: true, visible: true },
            components: [{ id: "c-sp", type: "sprite", color: "#0000ff" }],
            children: [],
            visible: true,
          },
        ],
        visible: true,
      },
    ]);
    const game = new StandaloneGame(pkg, root);
    game.start();
    const groups = root.querySelectorAll(".applet-group");
    // Find parent (red) and child (blue).
    const parentGroup = Array.from(groups).find((g) => {
      const el = g as HTMLElement;
      return el.style.backgroundColor === "#ff0000" || el.style.backgroundColor === "rgb(255, 0, 0)";
    }) as HTMLElement | undefined;
    const childGroup = Array.from(groups).find((g) => {
      const el = g as HTMLElement;
      return el.style.backgroundColor === "#0000ff" || el.style.backgroundColor === "rgb(0, 0, 255)";
    }) as HTMLElement | undefined;
    expect(parentGroup).toBeDefined();
    expect(childGroup).toBeDefined();
    const parentLeft = parseFloat(parentGroup!.style.left);
    const childLeft = parseFloat(childGroup!.style.left);
    // Child should be offset to the right of parent (by worldX delta).
    expect(childLeft).toBeGreaterThan(parentLeft);
    game.stop();
  });
});
