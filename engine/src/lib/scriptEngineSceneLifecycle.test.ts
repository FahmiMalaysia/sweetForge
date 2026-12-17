import { describe, expect, it, vi } from "vitest";
import { parseScript, runEvent, type Ctx } from "./scriptEngine";

function makeContext(): Ctx {
  return {
    globals: {},
    locals: {},
    objects: [{
      id: "root",
      name: "Root",
      transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0 },
      color: "#fff",
      components: [],
      children: [],
    }] as any,
    velocities: [],
    objId: "root",
    camera: { x: 0, y: 0, targetId: null, smooth: 0 },
    globalRAM: {},
    storagePrefix: "test:",
    assets: [],
    scenes: [{ id: "menu", name: "Menu" }, { id: "next", name: "Next" }],
    loadSceneTarget: null,
    streamSceneQueue: [],
    loadingProgress: {},
    streamCompleted: [],
    waitUntil: 0,
    functions: {},
    log: vi.fn(),
    playSound: vi.fn(),
  };
}

describe("script scene lifecycle builtins", () => {
  it("defers load_scene through context for the runtime boundary", () => {
    const ctx = makeContext();
    const program = parseScript('on run:\n    load_scene("next")');
    runEvent(program, "event_run", ctx);
    expect(ctx.loadSceneTarget).toBe("next");
  });

  it("queues, completes and unloads streamed scenes without leaving stale work", () => {
    const ctx = makeContext();
    runEvent(parseScript('on run:\n    stream_scene("next", signal="ready")'), "event_run", ctx);
    expect(ctx.streamSceneQueue).toEqual([{ name: "next", signal: "ready" }]);
    expect(ctx.loadingProgress?.next).toBe(0);

    ctx.loadingProgress!.next = 1;
    runEvent(parseScript('on run:\n    merge_streamed_scene("next", x=100)'), "event_run", ctx);
    expect(ctx.streamCompleted?.[0]).toMatchObject({ name: "next", offset: { x: 100, y: 0 } });

    ctx.objects[0]._streamedFrom = "next";
    runEvent(parseScript('on run:\n    unload_streamed_scene("next")'), "event_run", ctx);
    expect(ctx.streamSceneQueue).toEqual([]);
    expect(ctx.streamCompleted).toEqual([]);
    expect(ctx.loadingProgress?.next).toBeUndefined();
    expect(ctx.objects[0]._destroyed).toBe(true);
  });
});
