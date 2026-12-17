import { afterEach, describe, expect, it, vi } from "vitest";
import { getTutorialProgress, markTutorialCompleted } from "./progress";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("tutorial progress storage", () => {
  it("recovers safely when the stored JSON is null or not a map", () => {
    const storage = { getItem: vi.fn(() => "null"), setItem: vi.fn() };
    vi.stubGlobal("localStorage", storage);

    expect(getTutorialProgress("first-joystick-player")).toEqual({ completedCount: 0 });
    expect(markTutorialCompleted("first-joystick-player").completedCount).toBe(1);
  });

  it("ignores malformed entries while preserving valid counts", () => {
    const storage = {
      getItem: vi.fn(() => JSON.stringify({
        broken: null,
        badCount: { completedCount: "not-a-number" },
        valid: { completedCount: 2, lastCompletedAt: 123 },
      })),
      setItem: vi.fn(),
    };
    vi.stubGlobal("localStorage", storage);

    expect(getTutorialProgress("broken")).toEqual({ completedCount: 0 });
    expect(getTutorialProgress("badCount")).toEqual({ completedCount: 0 });
    expect(getTutorialProgress("valid")).toEqual({ completedCount: 2, lastCompletedAt: 123 });
  });
});
