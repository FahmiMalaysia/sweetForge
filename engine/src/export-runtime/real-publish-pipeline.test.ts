// @vitest-environment happy-dom
/**
 * Test: replicate REAL published game flow
 *
 * Previous tests built GamePackage manually + used simple scripts.
 * This test uses the SAME flow as Steam Play:
 *   1. buildGamePackage(project) — same as Publish button
 *   2. stringifyGamePackage → JSON string (compressed if _c:1)
 *   3. parseGamePackage(string) — same as runtime boot()
 *   4. Boot StandaloneGame
 *   5. Click button → verify script fires
 *
 * This catches bugs that only appear in the real publish→play pipeline
 * (e.g., compression stripping scripts, parser missing edge cases, etc.)
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { StandaloneGame } from "@/export-runtime/entry";
import { buildGamePackage, stringifyGamePackage, parseGamePackage } from "@/lib/gamePackage";

function makeProject(objects: any[], gameSettings: any = {}): any {
  return {
    id: "real-publish-test",
    name: "Real Publish Test",
    resolutionMode: "landscape",
    assets: [],
    joysticks: [],
    animationClips: [],
    fonts: [],
    drawAssets: [],
    gameSettings: {
      appName: "Test",
      packageName: "com.test.real",
      version: "1.0.0",
      orientation: "landscape",
      displayMode: "cover",
      themeColor: "#000",
      startupSceneId: "s1",
      ...gameSettings,
    },
    scenes: [{
      id: "s1",
      name: "Scene 1",
      variables: [],
      objects,
    }],
  };
}

describe("real publish → play pipeline", () => {
  let originalApp: HTMLElement | null;
  let root: HTMLElement;
  const originalRaf = globalThis.requestAnimationFrame;
  const originalCancel = globalThis.cancelAnimationFrame;

  beforeEach(() => {
    originalApp = document.getElementById("app");
    if (originalApp) originalApp.remove();
    root = document.createElement("div");
    root.id = "app";
    Object.defineProperty(root, "getBoundingClientRect", {
      value: () => ({ left: 0, top: 0, width: 1280, height: 720, right: 1280, bottom: 720, x: 0, y: 0, toJSON: () => ({}) }),
      configurable: true,
    });
    document.body.appendChild(root);
    globalThis.requestAnimationFrame = vi.fn(() => 1) as any;
    globalThis.cancelAnimationFrame = vi.fn() as any;
  });

  afterEach(() => {
    globalThis.requestAnimationFrame = originalRaf;
    globalThis.cancelAnimationFrame = originalCancel;
    const app = document.getElementById("app");
    if (app) app.remove();
    if (originalApp) document.body.appendChild(originalApp);
  });

  // Helper: boot a game through the FULL publish→play pipeline
  function bootThroughPipeline(project: any): { game: StandaloneGame; root: HTMLElement } {
    // Step 1: buildGamePackage (same as Publish button)
    const result = buildGamePackage(project);
    if (!result.ready) {
      throw new Error(`buildGamePackage failed: ${result.issues.map((i) => i.message).join("; ")}`);
    }
    // Step 2: stringifyGamePackage → JSON (this is what gets stored in package.json)
    const json = stringifyGamePackage(result.package);
    // Step 3: parseGamePackage (same as runtime boot())
    const parsed = parseGamePackage(JSON.parse(json));
    if (!parsed.ok) {
      throw new Error(`parseGamePackage failed: ${parsed.error}`);
    }
    // Step 4: boot the game
    const game = new StandaloneGame(parsed.package, root);
    game.start();
    return { game, root };
  }

  // Helper: simulate real pointerdown on a wrap
  function clickWrap(wrap: HTMLElement, clientX: number, clientY: number) {
    const evt = new Event("pointerdown", { bubbles: true }) as any;
    evt.pointerId = 1;
    evt.pointerType = "touch";
    evt.clientX = clientX;
    evt.clientY = clientY;
    evt.preventDefault = () => {};
    evt.stopPropagation = () => {};
    wrap.dispatchEvent(evt);
  }

  it("button with `on touch:` script fires after full publish→play pipeline", () => {
    const project = makeProject([
      {
        id: "btn",
        name: "PlayButton",
        type: "node",
        color: "#1a9fff",
        transform: {
          x: 0, y: 0, sX: 200, sY: 80,
          rot: 0, z: 10, anchor: "free",
          opacity: 1, ui: true, visible: true,
        },
        components: [
          { id: "sp", type: "sprite", color: "#1a9fff" },
          {
            id: "sc",
            type: "script",
            useCode: true,
            code: 'on touch:\n    g.clicked = 1\n    say("Clicked!")',
            localVars: [],
          },
        ],
        children: [],
        visible: true,
      },
    ]);

    const { game } = bootThroughPipeline(project);

    const wrap = root.querySelector(".applet-group") as HTMLElement;
    expect(wrap).not.toBeNull();
    clickWrap(wrap, 640, 360);

    const g = (game as any).state.globals;
    expect(g.clicked).toBe(1);
    const msg = root.querySelector(".applet-message") as HTMLElement;
    expect(msg?.textContent).toContain("Clicked");

    game.stop();
  });

  it("button with `on obj_touch(\"down\")` script fires (canonical)", () => {
    // CLEANUP 2026: `on touch_down:` / `on click:` / `on tap:` aliases removed.
    // Canonical form: `on obj_touch("down")` (or `on touch`).
    const project = makeProject([
      {
        id: "btn",
        name: "Button",
        type: "node",
        color: "#ff0000",
        transform: {
          x: 0, y: 0, sX: 200, sY: 80,
          rot: 0, z: 10, anchor: "free",
          opacity: 1, ui: true, visible: true,
        },
        components: [
          { id: "sp", type: "sprite", color: "#ff0000" },
          {
            id: "sc",
            type: "script",
            useCode: true,
            code: 'on obj_touch("down"):\n    g.touch_fired = 1',
            localVars: [],
          },
        ],
        children: [],
        visible: true,
      },
    ]);

    const { game } = bootThroughPipeline(project);

    const wrap = root.querySelector(".applet-group") as HTMLElement;
    expect(wrap).not.toBeNull();
    clickWrap(wrap, 640, 360);

    const g = (game as any).state.globals;
    // FIX: After adding touch_down alias to mapEventName, this should work.
    expect(g.touch_fired).toBe(1);

    game.stop();
  });

  it("button with `on touch:` script fires (canonical — was `on click:`)", () => {
    const project = makeProject([
      {
        id: "btn",
        name: "Button",
        type: "node",
        color: "#00ff00",
        transform: {
          x: 0, y: 0, sX: 200, sY: 80,
          rot: 0, z: 10, anchor: "free",
          opacity: 1, ui: true, visible: true,
        },
        components: [
          { id: "sp", type: "sprite", color: "#00ff00" },
          {
            id: "sc",
            type: "script",
            useCode: true,
            code: 'on touch:\n    g.touch_fired = 1',
            localVars: [],
          },
        ],
        children: [],
        visible: true,
      },
    ]);

    const { game } = bootThroughPipeline(project);

    const wrap = root.querySelector(".applet-group") as HTMLElement;
    expect(wrap).not.toBeNull();
    clickWrap(wrap, 640, 360);

    const g = (game as any).state.globals;
    expect(g.touch_fired).toBe(1);

    game.stop();
  });

  it("button with `on touch:` script fires (canonical — was `on tap:`)", () => {
    const project = makeProject([
      {
        id: "btn",
        name: "Button",
        type: "node",
        color: "#0000ff",
        transform: {
          x: 0, y: 0, sX: 200, sY: 80,
          rot: 0, z: 10, anchor: "free",
          opacity: 1, ui: true, visible: true,
        },
        components: [
          { id: "sp", type: "sprite", color: "#0000ff" },
          {
            id: "sc",
            type: "script",
            useCode: true,
            code: 'on touch:\n    g.touch_fired = 1',
            localVars: [],
          },
        ],
        children: [],
        visible: true,
      },
    ]);

    const { game } = bootThroughPipeline(project);

    const wrap = root.querySelector(".applet-group") as HTMLElement;
    expect(wrap).not.toBeNull();
    clickWrap(wrap, 640, 360);

    const g = (game as any).state.globals;
    expect(g.touch_fired).toBe(1);

    game.stop();
  });

  it("button with `on touch_up:` script fires on pointerup", () => {
    const project = makeProject([
      {
        id: "btn",
        name: "Button",
        type: "node",
        color: "#9900ff",
        transform: {
          x: 0, y: 0, sX: 200, sY: 80,
          rot: 0, z: 10, anchor: "free",
          opacity: 1, ui: true, visible: true,
        },
        components: [
          { id: "sp", type: "sprite", color: "#9900ff" },
          {
            id: "sc",
            type: "script",
            useCode: true,
            code: 'on touch_up:\n    g.released = 1',
            localVars: [],
          },
        ],
        children: [],
        visible: true,
      },
    ]);

    const { game } = bootThroughPipeline(project);

    const wrap = root.querySelector(".applet-group") as HTMLElement;
    expect(wrap).not.toBeNull();

    // First: pointerdown (should NOT fire touch_up)
    clickWrap(wrap, 640, 360);
    const g = (game as any).state.globals;
    expect(g.released).toBeUndefined();

    // Now: pointerup — fire a pointerup event on the wrap
    const upEvt = new Event("pointerup", { bubbles: true }) as any;
    upEvt.pointerId = 1;
    upEvt.pointerType = "touch";
    upEvt.clientX = 640;
    upEvt.clientY = 360;
    upEvt.preventDefault = () => {};
    upEvt.stopPropagation = () => {};
    wrap.dispatchEvent(upEvt);

    expect(g.released).toBe(1);

    game.stop();
  });

  it("non-UI button (gameplay object) with `on touch:` script fires", () => {
    // Many games use non-UI buttons (gameplay objects that respond to touch).
    // These objects DO get camera offset in render — so the wrap is positioned
    // correctly. The pointerdown handler should still fire.
    const project = makeProject([
      {
        id: "btn",
        name: "GameplayButton",
        type: "node",
        color: "#ff00ff",
        transform: {
          x: 100, y: 50, sX: 80, sY: 80,
          rot: 0, z: 5, anchor: "free",
          opacity: 1, ui: false, visible: true,
        },
        components: [
          { id: "sp", type: "sprite", color: "#ff00ff" },
          {
            id: "sc",
            type: "script",
            useCode: true,
            code: 'on touch:\n    g.gameplay_clicked = 1',
            localVars: [],
          },
        ],
        children: [],
        visible: true,
      },
    ]);

    const { game } = bootThroughPipeline(project);

    const wrap = root.querySelector(".applet-group") as HTMLElement;
    expect(wrap).not.toBeNull();
    // The wrap is at world (100, 50). With camera at (0,0), screen = world.
    // clientX = (screenX + logicalW/2) / logicalW * rectWidth
    // For wrap at clientX, we need to know the wrap's actual position.
    // The wrap.style.left should be `${screenX}px` where screenX = logicalW/2 + worldX
    // = 640 + 100 = 740 (when camera at 0).
    // But wrap uses marginLeft = -width/2, so wrap's CENTER is at 740.
    // So clientX = 740 should hit the wrap.
    clickWrap(wrap, 740, 410);

    const g = (game as any).state.globals;
    expect(g.gameplay_clicked).toBe(1);

    game.stop();
  });

  it("child object with `on touch` script fires when clicked (nested)", () => {
    // Many games use parent containers with child buttons.
    // The pointerdown on the child wrap should fire the child's script.
    const project = makeProject([
      {
        id: "container",
        name: "Container",
        type: "node",
        color: "#222",
        transform: {
          x: 0, y: 0, sX: 400, sY: 200,
          rot: 0, z: 0, anchor: "free",
          opacity: 1, ui: true, visible: true,
        },
        components: [{ id: "bg-sp", type: "sprite", color: "#222" }],
        children: [
          {
            id: "child-btn",
            name: "ChildButton",
            type: "node",
            color: "#ffff00",
            parentId: "container",
            transform: {
              x: 50, y: 0, sX: 80, sY: 80,
              rot: 0, z: 5, anchor: "free",
              opacity: 1, ui: true, visible: true,
            },
            components: [
              { id: "c-sp", type: "sprite", color: "#ffff00" },
              {
                id: "c-sc",
                type: "script",
                useCode: true,
                code: 'on touch:\n    g.child_clicked = 1',
                localVars: [],
              },
            ],
            children: [],
            visible: true,
          },
        ],
        visible: true,
      },
    ]);

    const { game } = bootThroughPipeline(project);

    // Find the child wrap (yellow)
    const groups = root.querySelectorAll(".applet-group");
    console.log(`[child test] groups found: ${groups.length}`);
    // Find by background color
    let childWrap: HTMLElement | null = null;
    for (const g of groups) {
      const bg = (g as HTMLElement).style.backgroundColor;
      if (bg === "#ffff00" || bg === "rgb(255, 255, 0)") {
        childWrap = g as HTMLElement;
        break;
      }
    }
    expect(childWrap).not.toBeNull();

    // Click the child wrap
    // Child is at world (50, 0) — but parent is at (0,0) and child is at local (50,0)
    // flattenWithWorldTransform: worldX = 0 + 50 = 50, worldY = 0
    // For UI: screen = world. So screenX = 50 (center-origin).
    // clientX = (50 + 640) / 1280 * 1280 = 690
    clickWrap(childWrap!, 690, 360);

    const g = (game as any).state.globals;
    console.log(`[child test] g.child_clicked = ${g.child_clicked}`);
    expect(g.child_clicked).toBe(1);

    game.stop();
  });

  it("complex script with multi-line code + variables fires correctly", () => {
    // Real games have scripts with multiple statements, variables, etc.
    const project = makeProject([
      {
        id: "btn",
        name: "Counter",
        type: "node",
        color: "#1a9fff",
        transform: {
          x: 0, y: 0, sX: 200, sY: 80,
          rot: 0, z: 10, anchor: "free",
          opacity: 1, ui: true, visible: true,
        },
        components: [
          { id: "sp", type: "sprite", color: "#1a9fff" },
          {
            id: "sc",
            type: "script",
            useCode: true,
            code: [
              "on touch:",
              "    g.clicks = (g.clicks or 0) + 1",
              "    if g.clicks == 1:",
              "        say('First click!')",
              "    else:",
              "        say('Clicked ' + str(g.clicks) + ' times')",
            ].join("\n"),
            localVars: [],
          },
        ],
        children: [],
        visible: true,
      },
    ]);

    const { game } = bootThroughPipeline(project);

    const wrap = root.querySelector(".applet-group") as HTMLElement;
    clickWrap(wrap, 640, 360);

    const g = (game as any).state.globals;
    expect(g.clicks).toBe(1);
    const msg = root.querySelector(".applet-message") as HTMLElement;
    expect(msg?.textContent).toContain("First click");

    // Click again
    clickWrap(wrap, 640, 360);
    expect(g.clicks).toBe(2);
    expect(msg?.textContent).toContain("Clicked 2 times");

    game.stop();
  });
});
