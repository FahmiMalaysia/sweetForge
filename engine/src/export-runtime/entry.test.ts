// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildGamePackageZip, parseGamePackageZip } from "@/lib/gamePackageZip";
import { StandaloneGame } from "./entry";
import { advanceAnimationsInState } from "@/lib/runtime-core";

const pkg: any = {
  format: "applet-engine-game-package",
  version: 1,
  engineSchemaVersion: 1,
  exportedAt: "2026-01-01T00:00:00.000Z",
  assetManifest: [],
  project: {
    id: "runtime-test",
    resolutionMode: "landscape",
    assets: [],
    joysticks: [],
    gameSettings: { appName: "Runtime Test", packageName: "com.example.runtime", startupSceneId: "menu" },
    scenes: [{
      id: "menu",
      name: "Menu",
      variables: [],
      objects: [{
        id: "label",
        name: "Label",
        transform: { x: 0, y: 0, sX: 300, sY: 60, rot: 0 },
        color: "#fff",
        components: [{ id: "text", type: "text", text: "Standalone works", fontSize: 20, color: "#fff" }],
        children: [],
      }],
    }],
  },
};

describe("standalone web runtime", () => {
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

  it("renders a package without the editor or Next.js runtime", () => {
    const root = document.getElementById("app")!;
    const game = new StandaloneGame(pkg, root);
    game.start();

    expect(root.querySelector(".applet-stage")).not.toBeNull();
    expect(root.querySelector(".applet-text")?.textContent).toBe("Standalone works");
    game.stop();
  });

  it("uses Engine Settings resolution ahead of the app orientation setting", () => {
    const project = structuredClone(pkg);
    project.project.resolutionMode = "portrait";
    project.project.gameSettings.orientation = "landscape";
    const root = document.getElementById("app")!;
    const game = new StandaloneGame(project, root);

    expect((game as any).logicalSize).toEqual({ w: 720, h: 1280 });
    expect(root.querySelector<HTMLElement>(".applet-stage")?.style.width).toBe("720px");
    expect(root.querySelector<HTMLElement>(".applet-stage")?.style.height).toBe("1280px");
    game.stop();
  });

  it("lets startup scripts switch the logical canvas for the active Run", () => {
    const project = structuredClone(pkg);
    project.project.scenes[0].objects = [{
      id: "mode-switcher",
      name: "Mode Switcher",
      transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0 },
      components: [{
        id: "mode-script",
        type: "script",
        useCode: true,
        code: 'on run:\n    set_resolution_mode("portrait")',
        localVars: [],
      }],
      children: [],
    }];
    const root = document.getElementById("app")!;
    const game = new StandaloneGame(project, root);
    game.start();

    expect((game as any).logicalSize).toEqual({ w: 720, h: 1280 });
    expect(root.querySelector<HTMLElement>(".applet-stage")?.style.width).toBe("720px");
    expect((game as any).state.globals.resolution_mode).toBe("portrait");
    game.stop();
  });

  it("resumes a bytecode wait task before loading the next scene", () => {
    const project = structuredClone(pkg);
    project.project.scenes = [
      {
        id: "menu",
        name: "Menu",
        variables: [],
        objects: [{
          id: "loader",
          name: "Loader",
          transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0 },
          color: "#fff",
          components: [{ id: "script", type: "script", useCode: true, code: 'on run:\n    wait(0.01)\n    load_scene("next")', localVars: [] }],
          children: [],
        }],
      },
      {
        id: "next",
        name: "Next",
        variables: [],
        objects: [{
          id: "next-label",
          name: "Next Label",
          transform: { x: 0, y: 0, sX: 300, sY: 60, rot: 0 },
          color: "#fff",
          components: [{ id: "next-text", type: "text", text: "Wait complete", fontSize: 20, color: "#fff" }],
          children: [],
        }],
      },
    ];
    const scheduled: FrameRequestCallback[] = [];
    globalThis.requestAnimationFrame = vi.fn((callback: FrameRequestCallback) => {
      scheduled.push(callback);
      return scheduled.length;
    }) as any;
    const root = document.getElementById("app")!;
    const game = new StandaloneGame(project, root);
    game.start();
    expect(root.querySelector(".applet-text")).toBeNull();

    scheduled.shift()?.(performance.now() + 100);
    expect(root.querySelector(".applet-text")?.textContent).toBe("Wait complete");
    game.stop();
  });

  it("runs a startup script and applies deferred load_scene transitions", () => {
    const project = structuredClone(pkg);
    project.project.scenes = [
      {
        id: "menu",
        name: "Menu",
        variables: [],
        objects: [{
          id: "loader",
          name: "Loader",
          transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0 },
          color: "#fff",
          components: [{ id: "script", type: "script", useCode: true, code: 'on run:\n    load_scene("next")', localVars: [] }],
          children: [],
        }],
      },
      {
        id: "next",
        name: "Next",
        variables: [],
        objects: [{
          id: "next-label",
          name: "Next Label",
          transform: { x: 0, y: 0, sX: 300, sY: 60, rot: 0 },
          color: "#fff",
          components: [{ id: "next-text", type: "text", text: "Next scene", fontSize: 20, color: "#fff" }],
          children: [],
        }],
      },
    ];
    const root = document.getElementById("app")!;
    const game = new StandaloneGame(project, root);
    game.start();

    expect(root.querySelector(".applet-text")?.textContent).toBe("Next scene");
    game.stop();
  });

  it("keeps transparent root and child sprites alpha-safe in stretch mode, including changed frames", () => {
    const project = structuredClone(pkg);
    project.project.scenes[0].objects = [{
      id: "root-sprite",
      name: "Root Sprite",
      transform: { x: 0, y: 0, sX: 240, sY: 120, rot: 0 },
      components: [{ id: "root-image", type: "sprite", assetUrl: "frame-1.png", color: "#ff00ff", stretch: true }],
      children: [{
        id: "child-sprite",
        name: "Child Sprite",
        transform: { x: 40, y: 0, sX: 120, sY: 80, rot: 0 },
        components: [{ id: "child-image", type: "sprite", assetUrl: "child.png", color: "#00ff00", stretch: true }],
        children: [],
      }],
    }];

    const root = document.getElementById("app")!;
    const game = new StandaloneGame(project, root);
    game.start();

    const wrappers = Array.from(root.querySelectorAll<HTMLElement>(".applet-group"));
    const images = Array.from(root.querySelectorAll<HTMLImageElement>("img"));
    expect(wrappers).toHaveLength(2);
    expect(wrappers.map((wrapper) => wrapper.style.backgroundColor)).toEqual(["transparent", "transparent"]);
    expect(images.map((image) => image.style.objectFit)).toEqual(["fill", "fill"]);

    // Animation playback swaps the assetUrl but retains sprite settings. Render
    // a later frame through the same runtime path to guard that exact behavior.
    const runtimeRoot = (game as any).state.objects.find((object: any) => object.id === "root-sprite");
    runtimeRoot.components.find((component: any) => component.type === "sprite").assetUrl = "frame-2.png";
    (game as any).render();
    const updatedRoot = Array.from(root.querySelectorAll<HTMLElement>(".applet-group"))[0];
    const updatedImage = Array.from(root.querySelectorAll<HTMLImageElement>("img"))[0];
    expect(updatedImage.getAttribute("src")).toBe("frame-2.png");
    expect(updatedImage.style.objectFit).toBe("fill");
    expect(updatedRoot.style.backgroundColor).toBe("transparent");

    game.stop();
  });

  it("round-trips transparent animation frames and keeps alpha-masked tint on the published runtime path", async () => {
    const transparentPng = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DAAAAEAQEARwbK3gAAAABJRU5ErkJggg==";
    const semiTransparentPng = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNg+M/QAAADggGA8sg/+gAAAABJRU5ErkJggg==";
    const frame1 = `data:image/png;base64,${transparentPng}`;
    const frame2 = `data:image/png;base64,${semiTransparentPng}`;
    const project = structuredClone(pkg.project);
    project.assets = [
      { id: "walk-1", name: "walk-1.png", url: frame1 },
      { id: "walk-2", name: "walk-2.png", url: frame2 },
    ];
    project.animationClips = [{
      id: "walk",
      name: "Walk",
      frameAssetIds: ["walk-1", "walk-2"],
      fps: 10,
      loop: true,
    }];
    project.scenes[0].objects = [{
      id: "animated-sprite",
      name: "Animated Sprite",
      transform: { x: 0, y: 0, sX: 120, sY: 80, rot: 0 },
      components: [
        { id: "sprite", type: "sprite", assetUrl: frame1, color: "#ff00ff", tint: true, stretch: false },
        { id: "animation", type: "animation", clipId: "walk", autoplay: true, playing: false, loop: true, speed: 1, _idx: 0, _lastTime: 0 },
      ],
      children: [],
    }];

    const zip = await buildGamePackageZip(project, { fast: true });
    const parsed = await parseGamePackageZip(await zip.blob.arrayBuffer());
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.package.project.animationClips?.[0]?.frameAssetIds).toEqual(["walk-1", "walk-2"]);
    expect(parsed.package.project.assets.every((asset: any) => asset.url.startsWith("data:image/png;base64,"))).toBe(true);

    const root = document.getElementById("app")!;
    const game = new StandaloneGame(parsed.package, root);
    game.start();
    // PHASE-2: the shell's private advanceAnimations was replaced by the
    // SHARED runtime-core implementation — drive it directly (same function
    // the kernel stepOps wires).
    const gameAny: any = game;
    const advance = (t: number) =>
      advanceAnimationsInState(
        gameAny.state,
        gameAny.pkg.project.animationClips || [],
        gameAny.pkg.project.assets || [],
        t,
        (info: any) => gameAny.executeEvent("event_animation_finish", undefined, info.objId)
      );
    advance(1000);
    advance(1100);
    (game as any).render();

    const image = root.querySelector<HTMLImageElement>("img")!;
    const wrapper = root.querySelector<HTMLElement>(".applet-group")!;
    const spriteLayer = image.parentElement;
    const filter = Array.from(root.querySelectorAll("filter")).find((node) => node.id === "applet-tint-animated-sprite");
    const matrix = filter?.querySelector("feColorMatrix")?.getAttribute("values");
    expect(image.getAttribute("src")).toBe(frame2);
    expect(wrapper.style.backgroundColor).toBe("transparent");
    expect(spriteLayer?.style.filter).toContain("url(#applet-tint-animated-sprite)");
    expect(matrix?.split(/\s+/).slice(15)).toEqual(["0", "0", "0", "1", "0"]);
    game.stop();
  });

  it("renders UV Repeat as a real repeating texture in the exported runtime", () => {
    const project = structuredClone(pkg);
    const image = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DAAAAEAQEARwbK3gAAAABJRU5ErkJggg==";
    project.project.scenes[0].objects = [
      {
        id: "plain-sprite",
        name: "Plain Sprite",
        transform: { x: -40, y: 0, sX: 100, sY: 100, rot: 0 },
        components: [{ id: "plain-image", type: "sprite", assetUrl: image, color: "#00ff00", tint: true, stretch: false }],
        children: [],
      },
      {
        id: "tile-sprite",
        name: "Tile Sprite",
        transform: { x: 40, y: 0, sX: 100, sY: 100, rot: 0 },
        components: [{ id: "tile-image", type: "sprite", assetUrl: image, color: "#ff00ff", tint: true, tile: true, tileScale: 1.5, tileOffsetX: 4, tileOffsetY: -3 }],
        children: [],
      },
    ];

    const root = document.getElementById("app")!;
    const game = new StandaloneGame(project, root);
    (game as any).measureTileSize = () => 64;
    game.start();

    const groups = Array.from(root.querySelectorAll<HTMLElement>(".applet-group"));
    const plainSprite = groups.find((group) => !!group.querySelector("img"));
    const tiledSprite = groups.find((group) => !group.querySelector("img"));
    const tileLayer = Array.from(tiledSprite?.children || [])
      .find((element) => element instanceof HTMLElement && element.style.backgroundRepeat === "repeat") as HTMLElement | undefined;

    expect(plainSprite).toBeTruthy();
    expect(tiledSprite).toBeTruthy();
    expect(tileLayer?.style.backgroundRepeat).toBe("repeat");
    expect(tileLayer?.style.backgroundSize).toBe("96px 96px");
    expect(tileLayer?.style.backgroundPosition).toBe("4px -3px");
    expect(tileLayer?.style.filter).toContain("url(#applet-tint-tile-sprite)");
    expect(Array.from(root.querySelectorAll("feColorMatrix"))).toHaveLength(2);
    expect(groups.every((group) => group.style.backgroundColor === "transparent")).toBe(true);
    game.stop();
  });

  it("contains an unstretched image within transform bounds while preserving its aspect ratio", () => {
    const project = structuredClone(pkg);
    project.project.scenes[0].objects = [{
      id: "contained-sprite",
      name: "Contained Sprite",
      transform: { x: 0, y: 0, sX: 300, sY: 100, rot: 0 },
      components: [{ id: "portrait", type: "sprite", assetUrl: "portrait.png", color: "#ffffff", stretch: false }],
      children: [],
    }];

    const root = document.getElementById("app")!;
    const game = new StandaloneGame(project, root);
    game.start();

    const wrapper = root.querySelector<HTMLElement>(".applet-group")!;
    const image = root.querySelector<HTMLImageElement>("img")!;
    expect(wrapper.style.width).toBe("300px");
    expect(wrapper.style.height).toBe("100px");
    expect(image.style.width).toBe("100%");
    expect(image.style.height).toBe("100%");
    expect(image.style.objectFit).toBe("contain");
    expect(wrapper.style.backgroundColor).toBe("transparent");

    game.stop();
  });

  it("sprite-sheet clip: plays sub-rect frames of ONE image without duplication", async () => {
    const sheet = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DAAAAEAQEARwbK3gAAAABJRU5ErkJggg==";
    const project = structuredClone(pkg);
    project.project.assets = [{ id: "sheet-1", name: "sheet.png", url: sheet }];
    project.project.animationClips = [{
      id: "sheet-walk",
      name: "SheetWalk",
      frameAssetIds: [],
      sheetAssetId: "sheet-1",
      sheetFrames: [
        { x: 0, y: 0, w: 32, h: 32 },
        { x: 32, y: 0, w: 32, h: 32 },
      ],
      fps: 10,
      loop: true,
    }];
    project.project.scenes[0].objects = [{
      id: "sheet-sprite",
      name: "Sheet Sprite",
      transform: { x: 0, y: 0, sX: 64, sY: 64, rot: 0 },
      components: [
        { id: "sprite", type: "sprite", assetUrl: sheet, color: "#ffffff", stretch: false },
        { id: "animation", type: "animation", clipId: "sheet-walk", autoplay: true, playing: false, loop: true, speed: 1, _idx: 0, _lastTime: 0 },
      ],
      children: [],
    }];

    const root = document.getElementById("app")!;
    const game = new StandaloneGame(project, root);
    game.start();
    const gameAny: any = game;
    const advance = (t: number) =>
      advanceAnimationsInState(
        gameAny.state,
        gameAny.pkg.project.animationClips || [],
        gameAny.pkg.project.assets || [],
        t,
        (info: any) => gameAny.executeEvent("event_animation_finish", undefined, info.objId),
      );
    advance(1000);
    advance(1100);
    (game as any).render();

    // Runtime state: url kekal SATU sheet, frameRect bertukar ikut frame ke-2.
    const spriteState = gameAny.state.objects[0].components.find((c: any) => c.type === "sprite");
    expect(spriteState.assetUrl).toBe(sheet);
    expect(spriteState.frameRect).toEqual({ x: 32, y: 0, w: 32, h: 32 });

    // DOM: frame dilukis sebagai sub-rect background atas div (bukan <img>
    // baharu) — image asal tak pernah diduplikasi.
    const inner = Array.from(root.querySelectorAll<HTMLElement>("div")).find(
      (d) => d.style.backgroundImage && d.style.backgroundImage.includes(sheet.slice(0, 40)),
    );
    expect(inner).toBeTruthy();
    expect(inner!.style.backgroundPosition).toBe("-32px 0px");
    expect(inner!.style.backgroundRepeat).toBe("no-repeat");
    // Box 64×64, rect 32×32, contain → scale seragam 2.
    expect(inner!.style.transform).toBe("scale(2, 2)");

    game.stop();
  });
});
