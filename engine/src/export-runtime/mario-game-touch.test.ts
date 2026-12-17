// @vitest-environment happy-dom
/**
 * Test: REPRODUCE user's actual "Mario 2d" game bug
 *
 * User's game uses:
 *   - Script on PARENT "Node 1" with `on obj_touch("down", "Node 1.left")`
 *     targeting CHILD "Node 1.left"
 *   - When child is touched, parent's script should fire (because parent
 *     declares the targetName)
 *
 * Previously my per-wrap pointerdown only fired event_obj_touch on the
 * touched object itself — scripts on OTHER objects (with targetName match)
 * never fired.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { StandaloneGame } from "@/export-runtime/entry";
import { buildGamePackage, stringifyGamePackage, parseGamePackage } from "@/lib/gamePackage";

function makeProject(objects: any[]): any {
  return {
    id: "mario-test",
    name: "Mario Test",
    resolutionMode: "landscape",
    assets: [],
    joysticks: [],
    animationClips: [],
    fonts: [],
    drawAssets: [],
    gameSettings: {
      appName: "Mario",
      packageName: "com.test.mario",
      version: "1.0.0",
      orientation: "landscape",
      displayMode: "cover",
      themeColor: "#000",
      startupSceneId: "s1",
    },
    scenes: [{
      id: "s1",
      name: "scene 1",
      variables: [],
      objects,
    }],
  };
}

describe("Mario 2d — touch script on parent targets child by name", () => {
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

  function bootThroughPipeline(project: any): StandaloneGame {
    const result = buildGamePackage(project);
    if (!result.ready) throw new Error(`buildGamePackage failed: ${result.issues.map((i) => i.message).join("; ")}`);
    const json = stringifyGamePackage(result.package);
    const parsed = parseGamePackage(JSON.parse(json));
    if (!parsed.ok) throw new Error(`parseGamePackage failed: ${parsed.error}`);
    const game = new StandaloneGame(parsed.package, root);
    game.start();
    return game;
  }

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

  it("script on parent fires when child (targetName match) is touched", () => {
    // EXACT replica of user's "Mario 2d" game structure:
    // - Parent "Node 1" has the script with targetName="Node 1.left"
    // - Child "Node 1.left" is the touchable button (no script on child itself)
    // - When child is clicked, parent's script should fire
    const project = makeProject([
      {
        id: "node1",
        name: "Node 1",
        type: "node",
        color: "#222",
        transform: { x: 0, y: 0, sX: 1280, sY: 720, rot: 0, z: 0, anchor: "stretch", opacity: 1, ui: true, visible: true },
        components: [{ id: "bg-sp", type: "sprite", color: "#222" }],
        children: [
          {
            id: "left-btn",
            name: "Node 1.left",
            type: "node",
            color: "#ff0000",
            parentId: "node1",
            transform: { x: -400, y: 300, sX: 100, sY: 100, rot: 0, z: 10, anchor: "bl", opacity: 1, ui: true, visible: true },
            components: [{ id: "left-sp", type: "sprite", color: "#ff0000" }],
            children: [],
            visible: true,
          },
        ],
        visible: true,
      },
    ]);
    // Add the SCRIPT to parent "Node 1" — same as user's game
    project.scenes[0].objects[0].components.push({
      id: "controller-script",
      type: "script",
      useCode: true,
      code: [
        'on run:',
        '    left = False',
        'on obj_touch("down", "Node 1.left"):',
        '    left = True',
        '    say("LEFT pressed!")',
      ].join('\n'),
      localVars: [],
    });

    const game = bootThroughPipeline(project);

    // Find the "Node 1.left" wrap (red)
    const groups = root.querySelectorAll(".applet-group");
    let childWrap: HTMLElement | null = null;
    for (const g of groups) {
      const bg = (g as HTMLElement).style.backgroundColor;
      if (bg === "#ff0000" || bg === "rgb(255, 0, 0)") {
        childWrap = g as HTMLElement;
        break;
      }
    }
    expect(childWrap).not.toBeNull();

    // Click the child button — script is on parent, should fire via targetName
    clickWrap(childWrap!, 100, 600);

    const g = (game as any).state.globals;
    // Verify script fired — say() should have displayed "LEFT pressed!"
    const msg = root.querySelector(".applet-message") as HTMLElement;
    console.log(`[mario test] msg.textContent = ${msg?.textContent}`);
    console.log(`[mario test] g (no left var — local) — checking msg`);
    expect(msg?.textContent).toContain("LEFT pressed");

    game.stop();
  });

  it("user's exact Mario script: obj_touch with targetName fires on child touch", () => {
    // Exact replica of user's actual script
    const project = makeProject([
      {
        id: "node1",
        name: "Node 1",
        type: "node",
        color: "#222",
        transform: { x: 0, y: 0, sX: 1280, sY: 720, rot: 0, z: 0, anchor: "stretch", opacity: 1, ui: true, visible: true },
        components: [
          { id: "bg-sp", type: "sprite", color: "#222" },
          {
            id: "controller-script",
            type: "script",
            useCode: true,
            code: [
              '# Python-like script',
              'on run:',
              '    set_var("started", true)',
              '    left = False',
              '    right = False',
              '    jump = False',
              'on obj_touch("down", "Node 1.left"):',
              '  left = True',
              'on obj_touch("up", "Node 1.left"):',
              '  left = False',
              'on obj_touch("down", "Node 1.right"):',
              '  right = True',
              'on obj_touch("up", "Node 1.right"):',
              '  right = False',
              'on obj_touch("down", "Node 1.Jump"):',
              '  jump = True',
              'on obj_touch("up", "Node 1.Jump"):',
              '  jump = False',
              'on tick:',
              '  camera_follow("Node 1.Player",smooth=6)',
              '  if right == True:',
              '    velocity_obj("Node 1.Player", vx=300)',
              '  if left == True:',
              '    velocity_obj("Node 1.Player", vx=-300)',
              '  if (left || right) == False:',
              '    velocity_obj("Node 1.Player", vx=0)',
              '  if jump == True:',
              '    velocity_obj("Node 1.Player", vy=-500)',
              '    jump = False',
            ].join('\n'),
            localVars: [],
          },
        ],
        children: [
          {
            id: "left-btn",
            name: "Node 1.left",
            type: "node",
            color: "#ff0000",
            parentId: "node1",
            transform: { x: -500, y: -300, sX: 100, sY: 100, rot: 0, z: 10, anchor: "bl", opacity: 1, ui: true, visible: true },
            components: [{ id: "left-sp", type: "sprite", color: "#ff0000" }],
            children: [],
            visible: true,
          },
          {
            id: "right-btn",
            name: "Node 1.right",
            type: "node",
            color: "#00ff00",
            parentId: "node1",
            transform: { x: 500, y: -300, sX: 100, sY: 100, rot: 0, z: 10, anchor: "br", opacity: 1, ui: true, visible: true },
            components: [{ id: "right-sp", type: "sprite", color: "#00ff00" }],
            children: [],
            visible: true,
          },
          {
            id: "jump-btn",
            name: "Node 1.Jump",
            type: "node",
            color: "#0000ff",
            parentId: "node1",
            transform: { x: 400, y: 0, sX: 100, sY: 100, rot: 0, z: 10, anchor: "mr", opacity: 1, ui: true, visible: true },
            components: [{ id: "jump-sp", type: "sprite", color: "#0000ff" }],
            children: [],
            visible: true,
          },
          {
            id: "player",
            name: "Node 1.Player",
            type: "node",
            color: "#ffff00",
            parentId: "node1",
            transform: { x: 0, y: 0, sX: 50, sY: 80, rot: 0, z: 5, anchor: "free", opacity: 1, ui: false, visible: true },
            components: [{ id: "p-sp", type: "sprite", color: "#ffff00" }],
            children: [],
            visible: true,
          },
        ],
        visible: true,
      },
    ]);

    const game = bootThroughPipeline(project);

    // DEBUG: Check what objects + scripts exist
    const allObjs = (game as any).state.objects;
    console.log(`[mario test] objects in state:`, allObjs.map((o: any) => o.name));
    console.log(`[mario test] locals keys:`, Object.keys((game as any).state.locals));

    // Click the "left" button — script on parent should fire
    const groups = root.querySelectorAll(".applet-group");
    console.log(`[mario test] groups found: ${groups.length}`);
    let leftWrap: HTMLElement | null = null;
    for (const g of groups) {
      const bg = (g as HTMLElement).style.backgroundColor;
      console.log(`[mario test] group bg: ${bg}`);
      if (bg === "#ff0000" || bg === "rgb(255, 0, 0)") {
        leftWrap = g as HTMLElement;
        break;
      }
    }
    expect(leftWrap).not.toBeNull();
    clickWrap(leftWrap!, 100, 600);

    // Verify: local variable "left" should now be True
    // NOTE: scriptEngine stores `left = True` in GLOBALS (g.left), not locals,
    // because the variable wasn't pre-declared in locals. This is correct
    // behavior — the script reads `left` from globals on subsequent checks.
    const g = (game as any).state.globals;
    console.log(`[mario test] g.left: ${g.left}`);
    console.log(`[mario test] g.started: ${g.started}`);
    expect(g.left).toBe(true);

    // Verify: jump button works — click it, jump should be True
    let jumpWrap: HTMLElement | null = null;
    for (const grp of groups) {
      if ((grp as HTMLElement).style.backgroundColor === "#0000ff" || (grp as HTMLElement).style.backgroundColor === "rgb(0, 0, 255)") {
        jumpWrap = grp as HTMLElement;
        break;
      }
    }
    expect(jumpWrap).not.toBeNull();
    clickWrap(jumpWrap!, 1000, 360);
    console.log(`[mario test] g.jump: ${g.jump}`);
    expect(g.jump).toBe(true);

    game.stop();
  });
});
