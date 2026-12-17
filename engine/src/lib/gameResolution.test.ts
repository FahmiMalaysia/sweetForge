import { describe, expect, it } from "vitest";
import {
  getLogicalSizeForMode,
  resolveDeviceOrientationLock,
  resolveExportOrientationLock,
  resolveProjectResolutionMode,
} from "./gameResolution";

describe("logical game resolution", () => {
  it("uses the saved Engine Settings mode ahead of the app orientation lock", () => {
    expect(resolveProjectResolutionMode({
      resolutionMode: "portrait",
      gameSettings: { orientation: "landscape" },
    })).toBe("portrait");
    expect(resolveProjectResolutionMode({
      resolutionMode: "landscape",
      gameSettings: { orientation: "portrait" },
    })).toBe("landscape");
  });

  it("uses fixed app orientation only as a legacy fallback; auto defaults to landscape", () => {
    expect(resolveProjectResolutionMode({ gameSettings: { orientation: "portrait" } })).toBe("portrait");
    expect(resolveProjectResolutionMode({ gameSettings: { orientation: "auto" } })).toBe("landscape");
    expect(resolveProjectResolutionMode({})).toBe("landscape");
  });

  it("returns the shared logical dimensions for each mode", () => {
    expect(getLogicalSizeForMode("landscape")).toEqual({ w: 1280, h: 720 });
    expect(getLogicalSizeForMode("portrait")).toEqual({ w: 720, h: 1280 });
  });
});

describe("device orientation lock (landscape/portrait parity)", () => {
  it("reads the explicit per-game device lock, defaulting to auto", () => {
    expect(resolveDeviceOrientationLock({ gameSettings: { orientation: "portrait" } })).toBe("portrait");
    expect(resolveDeviceOrientationLock({ gameSettings: { orientation: "landscape" } })).toBe("landscape");
    expect(resolveDeviceOrientationLock({ gameSettings: { orientation: "auto" } })).toBe("auto");
    expect(resolveDeviceOrientationLock({ gameSettings: {} })).toBe("auto");
    expect(resolveDeviceOrientationLock({})).toBe("auto");
  });

  it("honors an explicit device lock that agrees with the canvas", () => {
    expect(resolveExportOrientationLock({
      resolutionMode: "portrait",
      gameSettings: { orientation: "portrait" },
    })).toBe("portrait");
    expect(resolveExportOrientationLock({
      resolutionMode: "landscape",
      gameSettings: { orientation: "landscape" },
    })).toBe("landscape");
  });

  it("dev lock WINS when it conflicts with the canvas (kunci default dev)", () => {
    // FIX (permintaan user): kunci Game Settings (landscape/portrait) yang
    // eksplisit mesti sentiasa menang — dev yang tentukan orientasi APK,
    // bukan canvas. "auto" kekal ikut canvas.
    expect(resolveExportOrientationLock({
      resolutionMode: "portrait",
      gameSettings: { orientation: "landscape" },
    })).toBe("landscape");
    expect(resolveExportOrientationLock({
      resolutionMode: "landscape",
      gameSettings: { orientation: "portrait" },
    })).toBe("portrait");
  });

  it("auto follows the logical canvas mode", () => {
    expect(resolveExportOrientationLock({
      resolutionMode: "portrait",
      gameSettings: { orientation: "auto" },
    })).toBe("portrait");
    expect(resolveExportOrientationLock({ gameSettings: { orientation: "auto" } })).toBe("landscape");
  });
});
