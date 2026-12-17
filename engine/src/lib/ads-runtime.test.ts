/** Runtime regression tests for the optional ads host bridge. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { compileProgram, runBytecodeEvent } from "./bytecode";
import { execBuiltinCall, parseScript, runEvent, type Ctx } from "./scriptEngine";

function makeContext(): Ctx {
  return {
    globals: {},
    locals: {},
    objects: [],
    velocities: [],
    camera: { x: 0, y: 0, targetId: null, smooth: 0 },
    globalRAM: {},
    assets: [],
    scenes: [],
    loadSceneTarget: null,
    waitUntil: 0,
    functions: {},
    log: vi.fn(),
    playSound: vi.fn(),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Ads API runtime", () => {
  it("fails closed without an ads bridge and never polls an ads server", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("window", {});

    const ctx = makeContext();
    const program = parseScript(`g.available = has_ads()\ng.requested = play_ad()`);
    runEvent(program, "__init__", ctx);

    expect(ctx.globals.available).toBe(false);
    expect(ctx.globals.requested).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("routes tree-walker ad requests to the host bridge with the requested type", () => {
    const showAd = vi.fn(() => Promise.resolve(false));
    vi.stubGlobal("window", {
      __sweetforgeHasAds: () => true,
      __sweetforgeShowAd: showAd,
    });

    const ctx = makeContext();
    const program = parseScript(`g.available = has_ads\ng.requested = play_ad(Banner)`);
    runEvent(program, "__init__", ctx);

    expect(ctx.globals.available).toBe(true);
    expect(showAd).toHaveBeenCalledWith("banner");
    // Async invocation is not proof of an impression, so it cannot grant a reward.
    expect(ctx.globals.requested).toBe(false);
  });

  it("preserves unquoted ad-type literals in the bytecode path", () => {
    const showAd = vi.fn(() => Promise.resolve(true));
    vi.stubGlobal("window", { __sweetforgeShowAd: showAd });

    const ctx = makeContext();
    const program = parseScript(`g.requested = play_ad(interstitial)`);
    const compiled = compileProgram(program);
    runBytecodeEvent(compiled, "__init__", ctx, undefined, undefined, execBuiltinCall);

    expect(showAd).toHaveBeenCalledWith("interstitial");
    expect(ctx.globals.requested).toBe(false);
  });

  it("does not dispatch an unknown ad type", () => {
    const showAd = vi.fn(() => true);
    vi.stubGlobal("window", { __sweetforgeShowAd: showAd });

    const ctx = makeContext();
    const program = parseScript(`g.requested = play_ad(video)`);
    runEvent(program, "__init__", ctx);

    expect(ctx.globals.requested).toBe(false);
    expect(showAd).not.toHaveBeenCalled();
  });
});
