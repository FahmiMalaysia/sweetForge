// @vitest-environment happy-dom
/**
 * Camera API tests — verify camera_follow with new limit/zoom kwargs.
 */
import { describe, it, expect } from "vitest";
import { parseScript, runEvent } from "./scriptEngine";

function makeCtx(objects: any[] = []) {
  return {
    globals: {}, locals: {}, objects, velocities: [], camera: {} as any,
    globalRAM: {}, storagePrefix: "test:", assets: [], animationClips: [],
    scenes: [], _activeSceneId: "", loadSceneTarget: null, localization: null,
    activeLocale: "en", setLocale: (l: string) => l, translate: (k: string, f?: string) => f ?? k,
    waitUntil: 0, functions: {}, typewriters: {}, streamSceneQueue: [],
    loadingProgress: {}, streamCompleted: [], createdIds: [], runtimeErrors: [],
    audioElements: {}, setCameraShake: () => {}, log: () => {},
    playSound: () => {}, stopSound: () => {}, pauseSound: () => {}, resumeSound: () => {},
    setVolume: () => {}, loopSound: () => {}, _allObjectNames: [], _allSoundNames: [],
    cameraShake: { intensity: 0, until: 0 }, objId: "self",
  } as any;
}

describe("Camera API — limit_x/limit_y/zoom kwargs", () => {
  it("camera_follow with limit_x_min/max kwargs", () => {
    const player = { id: "p1", name: "Player", tags: [], transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0 }, children: [], components: [] };
    const node1 = { id: "n1", name: "Node 1", tags: [], transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0 }, children: [player], components: [] };
    const ctx = makeCtx([node1]);
    const script = `on run:
    camera_follow("Node 1.Player", smooth=5, limit_x_min=0, limit_x_max=2000, limit_y_min=0, limit_y_max=1000)`;
    runEvent(parseScript(script), "event_run", ctx);
    expect(ctx.camera.limitXMin).toBe(0);
    expect(ctx.camera.limitXMax).toBe(2000);
    expect(ctx.camera.limitYMin).toBe(0);
    expect(ctx.camera.limitYMax).toBe(1000);
  });

  it("camera_follow with limit_x=[min,max] list format", () => {
    const player = { id: "p1", name: "Player", tags: [], transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0 }, children: [], components: [] };
    const node1 = { id: "n1", name: "Node 1", tags: [], transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0 }, children: [player], components: [] };
    const ctx = makeCtx([node1]);
    const script = `on run:
    camera_follow("Node 1.Player", limit_x=[0, 2000], limit_y=[0, 1000])`;
    runEvent(parseScript(script), "event_run", ctx);
    expect(ctx.camera.limitXMin).toBe(0);
    expect(ctx.camera.limitXMax).toBe(2000);
    expect(ctx.camera.limitYMin).toBe(0);
    expect(ctx.camera.limitYMax).toBe(1000);
  });

  it("camera_follow with top/bottom/left/right aliases", () => {
    const player = { id: "p1", name: "Player", tags: [], transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0 }, children: [], components: [] };
    const node1 = { id: "n1", name: "Node 1", tags: [], transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0 }, children: [player], components: [] };
    const ctx = makeCtx([node1]);
    const script = `on run:
    camera_follow("Node 1.Player", left=0, right=2000, top=1000, bottom=0)`;
    runEvent(parseScript(script), "event_run", ctx);
    expect(ctx.camera.limitXMin).toBe(0);
    expect(ctx.camera.limitXMax).toBe(2000);
    expect(ctx.camera.limitYMin).toBe(0);
    expect(ctx.camera.limitYMax).toBe(1000);
  });

  it("camera_follow with zoom kwarg", () => {
    const player = { id: "p1", name: "Player", tags: [], transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0 }, children: [], components: [] };
    const node1 = { id: "n1", name: "Node 1", tags: [], transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0 }, children: [player], components: [] };
    const ctx = makeCtx([node1]);
    const script = `on run:
    camera_follow("Node 1.Player", zoom=1.5)`;
    runEvent(parseScript(script), "event_run", ctx);
    expect(ctx.camera.zoom).toBe(1.5);
  });

  it("camera_set_offset updates limits at runtime", () => {
    const player = { id: "p1", name: "Player", tags: [], transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0 }, children: [], components: [] };
    const node1 = { id: "n1", name: "Node 1", tags: [], transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0 }, children: [player], components: [] };
    const ctx = makeCtx([node1]);
    const script = `on run:
    camera_follow("Node 1.Player")
    camera_set_offset(limit_x_min=100, limit_x_max=1500)`;
    runEvent(parseScript(script), "event_run", ctx);
    expect(ctx.camera.limitXMin).toBe(100);
    expect(ctx.camera.limitXMax).toBe(1500);
  });

  it("camera_get returns all camera properties", () => {
    const player = { id: "p1", name: "Player", tags: [], transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0 }, children: [], components: [] };
    const node1 = { id: "n1", name: "Node 1", tags: [], transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0 }, children: [player], components: [] };
    const ctx = makeCtx([node1]);
    const script = `on run:
    camera_follow("Node 1.Player", smooth=5, zoom=2.0, limit_x_min=0, limit_x_max=1000)
    g.cam = camera_get()`;
    runEvent(parseScript(script), "event_run", ctx);
    const cam = ctx.globals.cam;
    expect(cam.zoom).toBe(2.0);
    expect(cam.smooth).toBe(5);
    expect(cam.limit_x_min).toBe(0);
    expect(cam.limit_x_max).toBe(1000);
    expect(cam.limit_y_min).toBe(null);
    expect(cam.limit_y_max).toBe(null);
  });
});
