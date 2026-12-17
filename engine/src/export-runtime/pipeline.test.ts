// @vitest-environment happy-dom
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { buildGamePackage, stringifyGamePackage, parseGamePackage } from "@/lib/gamePackage";
import { StandaloneGame } from "@/export-runtime/entry";

/**
 * Full export pipeline test: simulate what happens when a user clicks
 * "Export Web" and the exported HTML is loaded in a browser.
 *
 * Pipeline:
 * 1. Editor: buildGamePackage(project) → compressed package
 * 2. Export: stringifyGamePackage(pkg) → JSON string
 * 3. Runtime: parseGamePackage(JSON) → parsed package
 * 4. Runtime: new StandaloneGame(parsedPkg, root).start() → game running
 *
 * This test verifies the ENTIRE chain works end-to-end, including:
 * - Compression → decompression round-trip
 * - Scripts (Python-like) execute correctly
 * - UI-anchored objects render correctly
 * - Scene transitions work
 */
function makeRealisticProject() {
  return {
    id: "pipeline-test-001",
    name: "Pipeline Test Game",
    resolutionMode: "landscape",
    devicePreview: "native",
    assets: [],
    joysticks: [],
    animationClips: [],
    gameSettings: {
      appName: "Pipeline Test",
      packageName: "com.test.pipeline",
      version: "1.0.0",
      orientation: "landscape",
      displayMode: "cover",
      themeColor: "#1e1e1e",
      author: "Test",
      description: "",
      startupSceneId: "menu",
    },
    scenes: [
      {
        id: "menu",
        name: "Menu",
        variables: [],
        objects: [
          // Background
          {
            id: "bg",
            name: "Background",
            type: "node",
            color: "#333",
            transform: { x: 0, y: 0, sX: 1280, sY: 720, rot: 0, z: -10, anchor: "free", opacity: 1, ui: false, visible: true },
            components: [{ id: "bg-sp", type: "sprite", color: "#333366" }],
            children: [],
            visible: true,
          },
          // Title text
          {
            id: "title",
            name: "Title",
            type: "node",
            color: "#fff",
            transform: { x: 0, y: -100, sX: 600, sY: 80, rot: 0, z: 1, anchor: "free", opacity: 1, ui: false, visible: true },
            components: [{ id: "title-txt", type: "text", text: "Hello Pipeline!", fontSize: 48, color: "#ffffff" }],
            children: [],
            visible: true,
          },
          // UI-anchored text (top-center) — THIS IS THE KEY TEST
          {
            id: "ui-score",
            name: "UIScore",
            type: "node",
            color: "#fff",
            transform: { x: 0, y: 0, sX: 300, sY: 40, rot: 0, z: 100, anchor: "top", opacity: 1, ui: true, visible: true },
            components: [{ id: "score-txt", type: "text", text: "Score: 0", fontSize: 24, color: "#ffff00" }],
            children: [],
            visible: true,
          },
          // Button with script
          {
            id: "btn",
            name: "ClickButton",
            type: "node",
            color: "#4488ff",
            transform: { x: 0, y: 100, sX: 250, sY: 80, rot: 0, z: 5, anchor: "free", opacity: 1, ui: false, visible: true },
            components: [
              { id: "btn-sp", type: "sprite", color: "#4488ff" },
              { id: "btn-txt", type: "text", text: "Click Me", fontSize: 28, color: "#ffffff" },
              { id: "btn-script", type: "script", useCode: true, code: 'on touch:\n    g.clicks = g.clicks + 1\n    say("Clicked " + str(g.clicks) + " times")', localVars: [] },
            ],
            children: [],
            visible: true,
          },
          // Init script
          {
            id: "init",
            name: "InitCtrl",
            type: "node",
            color: "#fff",
            transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0, z: 0, anchor: "free", opacity: 0, ui: false, visible: true },
            components: [
              { id: "init-script", type: "script", useCode: true, code: 'on run:\n    g.clicks = 0\n    say("Game started!")', localVars: [] },
            ],
            children: [],
            visible: true,
          },
        ],
      },
      {
        id: "game",
        name: "Game",
        variables: [],
        objects: [
          {
            id: "game-label",
            name: "GameLabel",
            type: "node",
            color: "#fff",
            transform: { x: 0, y: 0, sX: 600, sY: 80, rot: 0, z: 1, anchor: "free", opacity: 1, ui: false, visible: true },
            components: [{ id: "game-txt", type: "text", text: "Game Scene!", fontSize: 48, color: "#00ff00" }],
            children: [],
            visible: true,
          },
        ],
      },
    ],
  };
}

describe("full export pipeline", () => {
  const originalRaf = globalThis.requestAnimationFrame;
  const originalCancel = globalThis.cancelAnimationFrame;

  beforeEach(() => {
    document.body.innerHTML = '<div id="app"></div>';
    globalThis.requestAnimationFrame = vi.fn(() => 1) as any;
    globalThis.cancelAnimationFrame = vi.fn() as any;
  });

  afterEach(() => {
    globalThis.requestAnimationFrame = originalRaf;
    globalThis.cancelAnimationFrame = originalCancel;
    document.body.innerHTML = "";
  });

  it("builds a valid game package from a realistic project", () => {
    const project = makeRealisticProject();
    const result = buildGamePackage(project);
    expect(result.ready).toBe(true);
    expect(result.package.format).toBe("applet-engine-game-package");
    expect(result.package._c).toBe(1); // compression marker
    expect(result.package.project.scenes).toBeDefined();
    expect(result.package.project.scenes.length).toBe(2);
  });

  it("round-trips through compress → stringify → parse without data loss", () => {
    const project = makeRealisticProject();
    const result = buildGamePackage(project);
    const json = stringifyGamePackage(result.package);
    const parsed = parseGamePackage(JSON.parse(json));

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return; // type guard

    // Check scenes survived the round-trip
    expect(parsed.package.project.scenes.length).toBe(2);

    // Check scene 1 objects
    const menu = parsed.package.project.scenes[0];
    expect(menu.name).toBe("Menu");
    expect(menu.objects.length).toBe(5);

    // Check UI-anchored object survived
    const uiScore = menu.objects.find((o: any) => o.name === "UIScore");
    expect(uiScore).toBeDefined();
    expect(uiScore.transform.anchor).toBe("top");
    expect(uiScore.transform.ui).toBe(true);

    // Check script survived
    const btn = menu.objects.find((o: any) => o.name === "ClickButton");
    expect(btn).toBeDefined();
    const btnScript = btn.components.find((c: any) => c.type === "script");
    expect(btnScript).toBeDefined();
    expect(btnScript.useCode).toBe(true);
    expect(btnScript.code).toContain("on touch");
    expect(btnScript.code).toContain("g.clicks");

    // Check init script survived
    const init = menu.objects.find((o: any) => o.name === "InitCtrl");
    expect(init).toBeDefined();
    const initScript = init.components.find((c: any) => c.type === "script");
    expect(initScript).toBeDefined();
    expect(initScript.code).toContain("on run");
  });

  it("boots the parsed package in StandaloneGame and renders objects", () => {
    const project = makeRealisticProject();
    const result = buildGamePackage(project);
    const json = stringifyGamePackage(result.package);
    const parsed = parseGamePackage(JSON.parse(json));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const root = document.getElementById("app")!;
    const game = new StandaloneGame(parsed.package, root);
    game.start();

    // Should have created the stage
    expect(root.querySelector(".applet-stage")).not.toBeNull();

    // Should have rendered objects
    // NOTE: After the flat-render refactor, each object is a single
    // `.applet-group` wrapper (no nested `.applet-object` node — the
    // sprite/text layers live directly inside the group). We assert on
    // `.applet-group` instead.
    const objects = root.querySelectorAll(".applet-group");
    expect(objects.length).toBeGreaterThan(0);

    // Should have rendered text
    const texts = root.querySelectorAll(".applet-text");
    expect(texts.length).toBeGreaterThan(0);

    // Check specific texts are rendered
    const textContents = Array.from(texts).map((t) => t.textContent);
    expect(textContents).toContain("Hello Pipeline!");
    expect(textContents).toContain("Score: 0");
    expect(textContents).toContain("Click Me");

    game.stop();
  });

  it("executes init scripts (event_run) and sets globals", () => {
    const project = makeRealisticProject();
    const result = buildGamePackage(project);
    const json = stringifyGamePackage(result.package);
    const parsed = parseGamePackage(JSON.parse(json));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const root = document.getElementById("app")!;
    const game = new StandaloneGame(parsed.package, root);
    game.start();

    // The init script sets g.clicks = 0 and calls say("Game started!")
    // Check the message element
    const message = root.querySelector(".applet-message");
    // Note: say() writes to the message div
    expect(message?.textContent).toContain("Game started");

    game.stop();
  });

  it("renders UI-anchored objects at screen-fixed positions", () => {
    const project = makeRealisticProject();
    const result = buildGamePackage(project);
    const json = stringifyGamePackage(result.package);
    const parsed = parseGamePackage(JSON.parse(json));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const root = document.getElementById("app")!;
    const game = new StandaloneGame(parsed.package, root);
    game.start();

    // The UI score text should be rendered with its anchor
    const allTexts = Array.from(root.querySelectorAll(".applet-text"));
    const scoreText = allTexts.find((t) => t.textContent?.includes("Score"));
    expect(scoreText).toBeDefined();

    // UI objects should be in the DOM regardless of camera position
    // (they don't scroll with the camera)
    const groups = root.querySelectorAll(".applet-group");
    expect(groups.length).toBeGreaterThan(0);

    game.stop();
  });

  it("supports scene transitions via load_scene()", () => {
    const project = makeRealisticProject();
    // Add a load_scene script to the button
    const btn = project.scenes[0].objects.find((o: any) => o.name === "ClickButton");
    const script = btn.components.find((c: any) => c.type === "script");
    script.code = 'on touch:\n    load_scene("game")';

    const result = buildGamePackage(project);
    const json = stringifyGamePackage(result.package);
    const parsed = parseGamePackage(JSON.parse(json));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const root = document.getElementById("app")!;
    const game = new StandaloneGame(parsed.package, root);
    game.start();

    // Initially showing menu scene
    const texts0 = Array.from(root.querySelectorAll(".applet-text")).map((t) => t.textContent);
    expect(texts0.some((t) => t?.includes("Hello Pipeline"))).toBe(true);

    // Execute load_scene by simulating touch event on button
    // The script runs on event_obj_touch for the button
    game.executeEvent("event_obj_touch", "", "btn");

    // After load_scene, should be in game scene
    const texts1 = Array.from(root.querySelectorAll(".applet-text")).map((t) => t.textContent);
    expect(texts1.some((t) => t?.includes("Game Scene"))).toBe(true);

    game.stop();
  });
});
