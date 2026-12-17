// @vitest-environment happy-dom
/**
 * Integration test: touch → script fire
 *
 * This test verifies the FULL flow:
 *   1. Game has a UI button with an `on touch:` script
 *   2. User clicks the button (pointerdown on the wrap DOM element)
 *   3. The script fires (global variable changes + say() displays message)
 *
 * Previously, tests called executeEvent("event_obj_touch", ...) directly,
 * bypassing the hitTest/input layer. That's why bugs were never caught.
 *
 * This test dispatches a REAL PointerEvent on the DOM element, exactly
 * like a real user click would.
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
      id: "touch-integration-test",
      name: "Touch Integration Test",
      resolutionMode: "landscape",
      assets: [],
      joysticks: [],
      animationClips: [],
      gameSettings: {
        appName: "TouchTest",
        packageName: "com.test.touch",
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

describe("touch integration: pointerdown → script fire", () => {
  let originalApp: HTMLElement | null;
  let root: HTMLElement;
  const originalRaf = globalThis.requestAnimationFrame;
  const originalCancel = globalThis.cancelAnimationFrame;

  beforeEach(() => {
    originalApp = document.getElementById("app");
    if (originalApp) originalApp.remove();
    root = document.createElement("div");
    root.id = "app";
    // Give #app a real size so getBoundingClientRect works in happy-dom
    Object.defineProperty(root, "getBoundingClientRect", {
      value: () => ({ left: 0, top: 0, width: 1280, height: 720, right: 1280, bottom: 720, x: 0, y: 0, toJSON: () => ({}) }),
      configurable: true,
    });
    document.body.appendChild(root);

    // Mock RAF so tick doesn't loop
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

  it("UI button click fires on_touch script + say() displays message", () => {
    // Game: 1 UI button at center with `on touch:` script that calls say()
    const pkg = makePackage([
      {
        id: "btn",
        name: "ClickButton",
        type: "node",
        color: "#1a9fff",
        transform: {
          x: 0, y: 0, sX: 300, sY: 120,
          rot: 0, z: 10, anchor: "free",
          opacity: 1, ui: true, visible: true,
        },
        components: [
          { id: "btn-sp", type: "sprite", color: "#1a9fff" },
          { id: "btn-txt", type: "text", text: "Click me!", fontSize: 32, color: "#fff" },
          {
            id: "btn-script",
            type: "script",
            useCode: true,
            code: 'on touch:\n    g.clicked = 1\n    say("Button clicked!")',
            localVars: [],
          },
        ],
        children: [],
        visible: true,
      },
    ]);
    const game = new StandaloneGame(pkg, root);
    game.start();

    // Verify the button was rendered
    const groups = root.querySelectorAll(".applet-group");
    expect(groups.length).toBeGreaterThanOrEqual(1);

    // Find the button's wrap element
    const btnWrap = groups[0] as HTMLElement;
    expect(btnWrap).not.toBeNull();

    // Simulate a pointerdown on the button
    // In a real browser, clicking the wrap would fire pointerdown.
    // We dispatch a synthetic PointerEvent.
    const pointerEvent = new Event("pointerdown", { bubbles: true }) as any;
    pointerEvent.pointerId = 1;
    pointerEvent.pointerType = "touch";
    pointerEvent.clientX = 640; // center of 1280 logical width
    pointerEvent.clientY = 360; // center of 720 logical height
    pointerEvent.preventDefault = () => {};
    pointerEvent.stopPropagation = () => {};

    btnWrap.dispatchEvent(pointerEvent);

    // Verify the script fired: g.clicked should be 1
    const g = (game as any).state.globals;
    expect(g.clicked).toBe(1);

    // Verify say() displayed the message
    const messageEl = root.querySelector(".applet-message") as HTMLElement;
    expect(messageEl).not.toBeNull();
    expect(messageEl.textContent).toContain("Button clicked");

    game.stop();
  });

  it("clicking OUTSIDE any object fires event_screen_touch but NOT event_obj_touch", () => {
    // Game: 1 UI button at (0,0) with sX=100, sY=100
    // Click at (9999, 9999) — far outside the button
    const pkg = makePackage([
      {
        id: "btn",
        name: "Button",
        type: "node",
        color: "#ff0000",
        transform: {
          x: 0, y: 0, sX: 100, sY: 100,
          rot: 0, z: 10, anchor: "free",
          opacity: 1, ui: true, visible: true,
        },
        components: [
          { id: "btn-sp", type: "sprite", color: "#ff0000" },
          {
            id: "btn-script",
            type: "script",
            useCode: true,
            code: 'on touch:\n    g.touched = 1',
            localVars: [],
          },
          {
            id: "screen-script",
            type: "script",
            useCode: true,
            code: 'on screen_touch:\n    g.screen_touched = 1',
            localVars: [],
          },
        ],
        children: [],
        visible: true,
      },
    ]);
    const game = new StandaloneGame(pkg, root);
    game.start();

    const g = (game as any).state.globals;

    // Click far outside the button — on the stage itself
    const stage = root.querySelector(".applet-stage") as HTMLElement;
    expect(stage).not.toBeNull();

    const pointerEvent = new Event("pointerdown", { bubbles: true }) as any;
    pointerEvent.pointerId = 1;
    pointerEvent.pointerType = "touch";
    pointerEvent.clientX = 9999;
    pointerEvent.clientY = 9999;
    pointerEvent.preventDefault = () => {};
    pointerEvent.stopPropagation = () => {};

    stage.dispatchEvent(pointerEvent);

    // event_screen_touch should fire (g.screen_touched = 1)
    expect(g.screen_touched).toBe(1);
    // event_obj_touch should NOT fire (g.touched should be undefined)
    expect(g.touched).toBeUndefined();

    game.stop();
  });

  it("multi-touch: two buttons, clicking each fires the correct script", () => {
    const pkg = makePackage([
      {
        id: "btn1",
        name: "Button1",
        type: "node",
        color: "#ff0000",
        transform: {
          x: -200, y: 0, sX: 100, sY: 100,
          rot: 0, z: 10, anchor: "free",
          opacity: 1, ui: true, visible: true,
        },
        components: [
          { id: "sp1", type: "sprite", color: "#ff0000" },
          {
            id: "sc1",
            type: "script",
            useCode: true,
            code: 'on touch:\n    g.btn1_clicked = 1',
            localVars: [],
          },
        ],
        children: [],
        visible: true,
      },
      {
        id: "btn2",
        name: "Button2",
        type: "node",
        color: "#0000ff",
        transform: {
          x: 200, y: 0, sX: 100, sY: 100,
          rot: 0, z: 10, anchor: "free",
          opacity: 1, ui: true, visible: true,
        },
        components: [
          { id: "sp2", type: "sprite", color: "#0000ff" },
          {
            id: "sc2",
            type: "script",
            useCode: true,
            code: 'on touch:\n    g.btn2_clicked = 1',
            localVars: [],
          },
        ],
        children: [],
        visible: true,
      },
    ]);
    const game = new StandaloneGame(pkg, root);
    game.start();

    const groups = root.querySelectorAll(".applet-group");
    expect(groups.length).toBeGreaterThanOrEqual(2);

    const g = (game as any).state.globals;

    // Click button 1
    const evt1 = new Event("pointerdown", { bubbles: true }) as any;
    evt1.pointerId = 1;
    evt1.pointerType = "touch";
    evt1.clientX = 440; // -200 worldX → 640 + (-200) = 440 screen (before camera)
    evt1.clientY = 360;
    evt1.preventDefault = () => {};
    evt1.stopPropagation = () => {};
    (groups[0] as HTMLElement).dispatchEvent(evt1);

    expect(g.btn1_clicked).toBe(1);
    expect(g.btn2_clicked).toBeUndefined();

    // Click button 2
    const evt2 = new Event("pointerdown", { bubbles: true }) as any;
    evt2.pointerId = 2;
    evt2.pointerType = "touch";
    evt2.clientX = 840; // 200 worldX → 640 + 200 = 840 screen
    evt2.clientY = 360;
    evt2.preventDefault = () => {};
    evt2.stopPropagation = () => {};
    (groups[1] as HTMLElement).dispatchEvent(evt2);

    expect(g.btn2_clicked).toBe(1);

    game.stop();
  });

  it("non-UI object with on_touch script fires when clicked (camera at 0,0)", () => {
    // Non-UI button at world (100, 50). Camera at (0,0).
    // Touch at screen (740, 410) → world (100, 50) since screen = world when cam=0.
    const pkg = makePackage([
      {
        id: "obj",
        name: "WorldButton",
        type: "node",
        color: "#00ff00",
        transform: {
          x: 100, y: 50, sX: 80, sY: 80,
          rot: 0, z: 5, anchor: "free",
          opacity: 1, ui: false, visible: true,
        },
        components: [
          { id: "sp", type: "sprite", color: "#00ff00" },
          {
            id: "sc",
            type: "script",
            useCode: true,
            code: 'on touch:\n    g.world_btn = 1',
            localVars: [],
          },
        ],
        children: [],
        visible: true,
      },
    ]);
    const game = new StandaloneGame(pkg, root);
    game.start();

    const groups = root.querySelectorAll(".applet-group");
    expect(groups.length).toBeGreaterThanOrEqual(1);

    const g = (game as any).state.globals;

    // Click on the object
    const evt = new Event("pointerdown", { bubbles: true }) as any;
    evt.pointerId = 1;
    evt.pointerType = "touch";
    // The object is at world (100, 50). With camera at (0,0), screen = world.
    // screenX (center-origin) = 100, screenY = 50.
    // clientX = (screenX + logicalW/2) / logicalW * rectWidth = (100 + 640) / 1280 * 1280 = 740
    // clientY = (50 + 360) / 720 * 720 = 410
    evt.clientX = 740;
    evt.clientY = 410;
    evt.preventDefault = () => {};
    evt.stopPropagation = () => {};
    (groups[0] as HTMLElement).dispatchEvent(evt);

    expect(g.world_btn).toBe(1);

    game.stop();
  });

  // ===== FIX (JUMP FLY BUG) =====
  // Bug sebenar di APK: handlePointerDown memanggil setPointerCapture ke
  // STAGE, jadi browser sebenar (WebView Android) menghantar pointerup ke
  // STAGE — listener pointerup per-wrap TAKKAN fire dan `on touch_up:`
  // tidak dihantar. G.jump kekal True → velocity(vy=-400) setiap tick →
  // pemain terbang tanpa henti. Di engine (React RunPreview) relepas
  // berfungsi, sebab itu "engine OK tapi APK teruk".
  function makeJumpButtonPackage(): GamePackage {
    return makePackage([
      {
        id: "jumpbtn",
        name: "JumpButton",
        type: "node",
        color: "#00ff00",
        transform: {
          x: 0, y: 0, sX: 200, sY: 120,
          rot: 0, z: 10, anchor: "free",
          opacity: 1, ui: true, visible: true,
        },
        components: [
          { id: "sp", type: "sprite", color: "#00ff00" },
          {
            id: "sc",
            type: "script",
            useCode: true,
            code: "on touch_down:\n    g.jump = True\non touch_up:\n    g.jump = False",
            localVars: [],
          },
        ],
        children: [],
        visible: true,
      },
    ]);
  }

  it("FIX (JUMP FLY BUG): pointerup retargeted to stage (pointer capture) still fires touch_up", () => {
    const game = new StandaloneGame(makeJumpButtonPackage(), root);
    game.start();

    const wrap = root.querySelectorAll(".applet-group")[0] as HTMLElement;
    const stage = root.querySelector(".applet-stage") as HTMLElement;
    const g = (game as any).state.globals;

    // Press on the wrap — works today (jump press fires).
    // NOTA: stopPropagation dibiarkan SEBENAR (macam browser sebenar) —
    // handlePointerDown memanggilnya untuk menghentikan bubble ke stage.
    // Jika di-stub no-op, processStagePointerDown turut fire dan menulis-
    // ganti entri activePointers tanpa targetObjectId (bukan kelakuan
    // browser sebenar).
    const down = new Event("pointerdown", { bubbles: true }) as any;
    down.pointerId = 7;
    down.pointerType = "touch";
    down.clientX = 640;
    down.clientY = 360;
    down.preventDefault = () => {};
    wrap.dispatchEvent(down);
    expect(g.jump).toBe(true);

    // Release RETARGETED to the stage — exactly what a real browser
    // delivers after setPointerCapture(stage). Previously this release
    // was LOST (g.jump stuck True → player flew forever in APK).
    const up = new Event("pointerup", { bubbles: true }) as any;
    up.pointerId = 7;
    up.pointerType = "touch";
    up.clientX = 640;
    up.clientY = 360;
    up.preventDefault = () => {};
    up.stopPropagation = () => {};
    stage.dispatchEvent(up);
    expect(g.jump).toBe(false);

    game.stop();
  });

  it("FIX (JUMP FLY BUG): pointercancel at window level also releases the object", () => {
    const game = new StandaloneGame(makeJumpButtonPackage(), root);
    game.start();

    const wrap = root.querySelectorAll(".applet-group")[0] as HTMLElement;
    const stage = root.querySelector(".applet-stage") as HTMLElement;
    const g = (game as any).state.globals;

    // Press on the wrap — works today (jump press fires).
    // stopPropagation dibiarkan sebenar (lihat nota ujian sebelum ini).
    const down = new Event("pointerdown", { bubbles: true }) as any;
    down.pointerId = 9;
    down.pointerType = "touch";
    down.clientX = 640;
    down.clientY = 360;
    down.preventDefault = () => {};
    wrap.dispatchEvent(down);
    expect(g.jump).toBe(true);

    // WebView gesture cancel — must be treated as a release.
    const cancel = new Event("pointercancel", { bubbles: true }) as any;
    cancel.pointerId = 9;
    cancel.pointerType = "touch";
    cancel.clientX = 640;
    cancel.clientY = 360;
    cancel.preventDefault = () => {};
    cancel.stopPropagation = () => {};
    stage.dispatchEvent(cancel);
    expect(g.jump).toBe(false);

    game.stop();
  });
});
