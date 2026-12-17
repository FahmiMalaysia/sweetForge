// @vitest-environment happy-dom
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { buildGamePackage, stringifyGamePackage, parseGamePackage } from "@/lib/gamePackage";
import { StandaloneGame } from "@/export-runtime/entry";

describe("load_scene deep debug", () => {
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

  it("traces load_scene execution step by step", () => {
    // Simplest possible project: 2 scenes, button with load_scene
    const pkg = {
      format: "applet-engine-game-package",
      version: 1,
      engineSchemaVersion: 1,
      exportedAt: new Date().toISOString(),
      assetManifest: [],
      project: {
        id: "ls-test",
        resolutionMode: "landscape",
        assets: [],
        joysticks: [],
        gameSettings: { appName: "LS Test", packageName: "com.ls.test", startupSceneId: "s1" },
        scenes: [
          {
            id: "s1",
            name: "Scene1",
            variables: [],
            objects: [
              {
                id: "obj1",
                name: "Btn",
                transform: { x: 0, y: 0, sX: 100, sY: 50, rot: 0 },
                color: "#4488ff",
                components: [
                  { id: "sp1", type: "sprite", color: "#4488ff" },
                  { id: "txt1", type: "text", text: "Go", fontSize: 20, color: "#fff" },
                  { id: "sc1", type: "script", useCode: true, code: 'on touch:\n    load_scene("s2")', localVars: [] },
                ],
                children: [],
              },
            ],
          },
          {
            id: "s2",
            name: "Scene2",
            variables: [],
            objects: [
              {
                id: "obj2",
                name: "Label2",
                transform: { x: 0, y: 0, sX: 300, sY: 60, rot: 0 },
                color: "#fff",
                components: [{ id: "txt2", type: "text", text: "Scene 2!", fontSize: 30, color: "#00ff00" }],
                children: [],
              },
            ],
          },
        ],
      },
    };

    const root = document.getElementById("app")!;
    const game = new StandaloneGame(pkg as any, root);
    game.start();

    // Check initial state
    console.log("=== Initial state ===");
    console.log("activeSceneId:", game.state.activeSceneId);
    console.log("objects:", game.state.objects.map((o: any) => o.name));
    console.log("scenes:", game.state.scenes.map((s: any) => s.name));

    // Try direct executeEvent
    console.log("\n=== Calling executeEvent('event_obj_touch', 'Btn', 'obj1') ===");
    game.state.globals._lastTouchType = "down";
    game.executeEvent("event_obj_touch", "", "obj1");
    game.render(); // Update DOM after scene transition
    
    console.log("After executeEvent:");
    console.log("activeSceneId:", game.state.activeSceneId);
    console.log("pendingSceneRef:", game.state.pendingSceneRef);
    console.log("objects:", game.state.objects.map((o: any) => o.name));

    // Check the DOM
    const texts = Array.from(root.querySelectorAll(".applet-text")).map((t) => t.textContent);
    console.log("DOM texts:", texts);

    expect(game.state.activeSceneId).toBe("s2");
  });

  it("tests load_scene through the buildGamePackage pipeline (compression)", () => {
    const project = {
      id: "ls-pipe-test",
      name: "LS Pipeline Test",
      resolutionMode: "landscape",
      assets: [],
      joysticks: [],
      animationClips: [],
      gameSettings: {
        appName: "LS Pipeline",
        packageName: "com.ls.pipe",
        version: "1.0.0",
        orientation: "landscape",
        displayMode: "cover",
        themeColor: "#1e1e1e",
        startupSceneId: "s1",
      },
      scenes: [
        {
          id: "s1",
          name: "Scene1",
          variables: [],
          objects: [
            {
              id: "obj1",
              name: "Btn",
              type: "node",
              color: "#4488ff",
              transform: { x: 0, y: 0, sX: 100, sY: 50, rot: 0, z: 0, anchor: "free", opacity: 1, ui: false, visible: true },
              components: [
                { id: "sp1", type: "sprite", color: "#4488ff" },
                { id: "txt1", type: "text", text: "Go", fontSize: 20, color: "#fff" },
                { id: "sc1", type: "script", useCode: true, code: 'on touch:\n    load_scene("s2")', localVars: [] },
              ],
              children: [],
              visible: true,
            },
          ],
        },
        {
          id: "s2",
          name: "Scene2",
          variables: [],
          objects: [
            {
              id: "obj2",
              name: "Label2",
              type: "node",
              color: "#fff",
              transform: { x: 0, y: 0, sX: 300, sY: 60, rot: 0, z: 0, anchor: "free", opacity: 1, ui: false, visible: true },
              components: [{ id: "txt2", type: "text", text: "Scene 2!", fontSize: 30, color: "#00ff00" }],
              children: [],
              visible: true,
            },
          ],
        },
      ],
    };

    // Full pipeline: build → stringify → parse → boot
    const result = buildGamePackage(project as any);
    console.log("Build ready:", result.ready);
    console.log("Build issues:", result.issues);
    
    const json = stringifyGamePackage(result.package);
    const parsed = parseGamePackage(JSON.parse(json));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    console.log("Parsed scenes:", parsed.package.project.scenes.map((s: any) => `${s.name} (${s.id})`));
    
    // Check the button's script survived compression
    const s1 = parsed.package.project.scenes[0];
    const btn = s1.objects.find((o: any) => o.name === "Btn");
    console.log("Btn object:", btn);
    const script = btn.components.find((c: any) => c.type === "script");
    console.log("Btn script:", script);

    const root = document.getElementById("app")!;
    const game = new StandaloneGame(parsed.package, root);
    game.start();

    console.log("\n=== Initial state ===");
    console.log("activeSceneId:", game.state.activeSceneId);
    console.log("objects:", game.state.objects.map((o: any) => o.name));

    // Execute touch event
    game.state.globals._lastTouchType = "down";
    game.executeEvent("event_obj_touch", "", "obj1");

    // After load_scene, the state changes but render() only happens on next tick.
    // In a real browser, tick() runs via requestAnimationFrame.
    // In tests, we need to explicitly render to see the DOM update.
    game.render();

    console.log("\n=== After touch ===");
    console.log("activeSceneId:", game.state.activeSceneId);
    console.log("pendingSceneRef:", game.state.pendingSceneRef);
    console.log("objects:", game.state.objects.map((o: any) => o.name));

    const texts = Array.from(root.querySelectorAll(".applet-text")).map((t) => t.textContent);
    console.log("DOM texts:", texts);

    expect(game.state.activeSceneId).toBe("s2");
    expect(texts.some((t) => t?.includes("Scene 2"))).toBe(true);

    game.stop();
  });
});
