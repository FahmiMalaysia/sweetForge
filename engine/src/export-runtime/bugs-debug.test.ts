// @vitest-environment happy-dom
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { buildGamePackage, stringifyGamePackage, parseGamePackage } from "@/lib/gamePackage";
import { StandaloneGame } from "@/export-runtime/entry";

function makeProject() {
  return {
    id: "debug-test",
    name: "Debug Test",
    resolutionMode: "landscape",
    assets: [],
    joysticks: [],
    animationClips: [],
    gameSettings: {
      appName: "Debug Test",
      packageName: "com.debug.test",
      version: "1.0.0",
      orientation: "landscape",
      displayMode: "cover",
      themeColor: "#1e1e1e",
      startupSceneId: "menu",
    },
    scenes: [
      {
        id: "menu",
        name: "Menu",
        variables: [],
        objects: [
          {
            id: "bg",
            name: "Bg",
            type: "node",
            color: "#333",
            transform: { x: 0, y: 0, sX: 1280, sY: 720, rot: 0, z: -10, anchor: "free", opacity: 1, ui: false, visible: true },
            components: [{ id: "bg-sp", type: "sprite", color: "#333366" }],
            children: [],
            visible: true,
          },
          {
            id: "btn",
            name: "GoBtn",
            type: "node",
            color: "#4488ff",
            transform: { x: 0, y: 0, sX: 250, sY: 80, rot: 0, z: 5, anchor: "free", opacity: 1, ui: false, visible: true },
            components: [
              { id: "btn-sp", type: "sprite", color: "#4488ff" },
              { id: "btn-txt", type: "text", text: "GO", fontSize: 28, color: "#ffffff" },
              { id: "btn-script", type: "script", useCode: true, code: 'on touch:\n    load_scene("game")', localVars: [] },
            ],
            children: [],
            visible: true,
          },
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

describe("export bugs debug", () => {
  const originalRaf = globalThis.requestAnimationFrame;
  const originalCancel = globalThis.cancelAnimationFrame;
  let scheduled: FrameRequestCallback[] = [];

  beforeEach(() => {
    document.body.innerHTML = '<div id="app"></div>';
    scheduled = [];
    globalThis.requestAnimationFrame = vi.fn((cb: FrameRequestCallback) => {
      scheduled.push(cb);
      return scheduled.length;
    }) as any;
    globalThis.cancelAnimationFrame = vi.fn() as any;
  });

  afterEach(() => {
    globalThis.requestAnimationFrame = originalRaf;
    globalThis.cancelAnimationFrame = originalCancel;
    document.body.innerHTML = "";
  });

  it("say() builtin displays messages in the runtime", () => {
    const project = makeProject();
    const result = buildGamePackage(project);
    const json = stringifyGamePackage(result.package);
    const parsed = parseGamePackage(JSON.parse(json));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const root = document.getElementById("app")!;
    const game = new StandaloneGame(parsed.package, root);
    game.start();

    // The init script runs: on run: say("Game started!")
    // The message should be visible in .applet-message
    const message = root.querySelector(".applet-message");
    console.log("Message text:", message?.textContent);
    console.log("Message innerHTML:", message?.innerHTML);
    expect(message?.textContent).toContain("Game started");

    game.stop();
  });

  it("load_scene() transitions via event_obj_touch", () => {
    const project = makeProject();
    const result = buildGamePackage(project);
    const json = stringifyGamePackage(result.package);
    const parsed = parseGamePackage(JSON.parse(json));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const root = document.getElementById("app")!;
    const game = new StandaloneGame(parsed.package, root);
    game.start();

    // Initially in menu scene
    const texts0 = Array.from(root.querySelectorAll(".applet-text")).map((t) => t.textContent);
    console.log("Initial texts:", texts0);
    expect(texts0.some((t) => t?.includes("GO"))).toBe(true);

    // Simulate touch on the button object
    // Set touch type globals (mimicking what bindInput does)
    game.state.globals._lastTouchType = "down";
    
    // Call executeEvent directly like the input handler does
    game.executeEvent("event_obj_touch", "", "btn");

    // Check if scene changed
    console.log("After touch - activeSceneId:", game.state.activeSceneId);
    console.log("pendingSceneRef:", game.state.pendingSceneRef);
    
    // Render should now show the game scene
    const texts1 = Array.from(root.querySelectorAll(".applet-text")).map((t) => t.textContent);
    console.log("After touch texts:", texts1);
    
    expect(game.state.activeSceneId).toBe("game");
    expect(texts1.some((t) => t?.includes("Game Scene"))).toBe(true);

    game.stop();
  });

  it("set_var() and g.X access work in exported runtime", () => {
    const project = makeProject();
    // Change the init script to use set_var
    const init = project.scenes[0].objects.find((o: any) => o.name === "InitCtrl");
    const script = init.components.find((c: any) => c.type === "script");
    script.code = 'on run:\n    set_var("my_var", 42)\n    say("var=" + str(g.my_var))';

    const result = buildGamePackage(project);
    const json = stringifyGamePackage(result.package);
    const parsed = parseGamePackage(JSON.parse(json));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const root = document.getElementById("app")!;
    const game = new StandaloneGame(parsed.package, root);
    game.start();

    console.log("Globals after init:", JSON.stringify(game.state.globals));
    const message = root.querySelector(".applet-message");
    console.log("Message:", message?.textContent);
    expect(game.state.globals.my_var).toBe(42);

    game.stop();
  });
});
