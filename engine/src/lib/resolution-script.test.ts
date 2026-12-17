import { describe, expect, it, vi } from "vitest";
import { execBuiltinCall } from "./scriptEngine";

function makeContext(setResolutionMode?: (mode: "landscape" | "portrait") => boolean) {
  return {
    globals: { resolution_mode: "landscape" },
    locals: {},
    functions: {},
    objId: "script",
    objects: [],
    velocities: [],
    camera: { x: 0, y: 0, targetId: null, smooth: 0 },
    globalRAM: {},
    assets: [],
    animationClips: [],
    scenes: [],
    loadSceneTarget: null,
    waitUntil: 0,
    log: vi.fn(),
    playSound: vi.fn(),
    setResolutionMode,
  } as any;
}

describe("resolution mode script API", () => {
  it("switches the active Run mode and exposes the new value", () => {
    const applyMode = vi.fn(() => true);
    const ctx = makeContext(applyMode);

    expect(execBuiltinCall("get_resolution_mode", [], {}, ctx)).toBe("landscape");
    expect(execBuiltinCall("set_resolution_mode", ["portrait"], {}, ctx)).toBe(true);
    expect(applyMode).toHaveBeenCalledWith("portrait");
    expect(ctx.globals.resolution_mode).toBe("portrait");
    expect(execBuiltinCall("get_resolution_mode", [], {}, ctx)).toBe("portrait");
  });

  it("rejects invalid modes and reports when the host cannot switch", () => {
    const applyMode = vi.fn(() => true);
    const ctx = makeContext(applyMode);
    expect(execBuiltinCall("set_resolution_mode", ["square"], {}, ctx)).toBe(false);
    expect(applyMode).not.toHaveBeenCalled();

    const unsupported = makeContext();
    expect(execBuiltinCall("set_resolution_mode", ["portrait"], {}, unsupported)).toBe(false);
  });
});
