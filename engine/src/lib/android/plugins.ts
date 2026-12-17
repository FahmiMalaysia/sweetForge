/**
 * Capacitor plugin definitions for the Applet Engine Android wrapper.
 *
 * These are the TypeScript-side type definitions for the custom Capacitor
 * plugins implemented in android/app/src/main/java/com/applet/engine/.
 *
 * USAGE:
 *   import { FullscreenPlugin } from "@/lib/android/plugins";
 *   await FullscreenPlugin.setFullscreenMode({ mode: "edge-to-edge" });
 *
 * FALLBACK (web/iOS): On web, the plugins auto-detect that Capacitor is not
 * available and return no-op / default values. This means the same code
 * runs in both web preview AND Android APK without conditional imports.
 */

import { registerPlugin } from "@capacitor/core";

/** Display mode for fullscreen rendering. */
export type FullscreenMode = "edge-to-edge" | "respect-cutout";

/** Result from setFullscreenMode(). */
export interface SetFullscreenModeResult {
  mode: FullscreenMode;
  applied: boolean;
}

/** Result from getFullscreenMode(). */
export interface GetFullscreenModeResult {
  mode: FullscreenMode;
  immersive: boolean;
  apiLevel: number;
  deviceSupportsEdgeToEdge: boolean;
}

/** Fullscreen plugin — controls Android fullscreen display behavior. */
export interface FullscreenPluginInterface {
  setFullscreenMode(options: { mode: FullscreenMode }): Promise<SetFullscreenModeResult>;
  getFullscreenMode(): Promise<GetFullscreenModeResult>;
  enterImmersive(): Promise<{ immersive: boolean }>;
  exitImmersive(): Promise<{ immersive: boolean }>;
}

// registerPlugin throws on web if Capacitor isn't available — wrap in try.
let FullscreenNative: FullscreenPluginInterface | null = null;
try {
  FullscreenNative = registerPlugin<FullscreenPluginInterface>("Fullscreen");
} catch {
  FullscreenNative = null;
}

/**
 * Web-safe wrapper around the Fullscreen plugin.
 *
 * Detects whether we're running inside Capacitor (Android). If not,
 * returns no-op implementations that resolve with sensible defaults.
 * This lets the same code run in both web preview and Android APK.
 */
class FullscreenPluginWebSafe implements FullscreenPluginInterface {
  private isNative =
    typeof window !== "undefined" &&
    !!(window as any).Capacitor &&
    (window as any).Capacitor.isNative === true &&
    !!FullscreenNative;

  async setFullscreenMode(options: { mode: FullscreenMode }): Promise<SetFullscreenModeResult> {
    if (this.isNative && FullscreenNative) {
      return FullscreenNative.setFullscreenMode(options);
    }
    // Web fallback: persist preference in localStorage so the editor UI
    // stays in sync, even though no native fullscreen change happens.
    try {
      localStorage.setItem("applet.fullscreenMode", options.mode);
    } catch {}
    return { mode: options.mode, applied: false };
  }

  async getFullscreenMode(): Promise<GetFullscreenModeResult> {
    if (this.isNative && FullscreenNative) {
      return FullscreenNative.getFullscreenMode();
    }
    // Web fallback: read from localStorage (default: respect-cutout).
    let mode: FullscreenMode = "respect-cutout";
    try {
      const saved = localStorage.getItem("applet.fullscreenMode");
      if (saved === "edge-to-edge" || saved === "respect-cutout") mode = saved;
    } catch {}
    return {
      mode,
      immersive: false,
      apiLevel: 0,
      deviceSupportsEdgeToEdge: false,
    };
  }

  async enterImmersive(): Promise<{ immersive: boolean }> {
    if (this.isNative && FullscreenNative) {
      return FullscreenNative.enterImmersive();
    }
    // Web fallback: try the Fullscreen API on the document element.
    try {
      if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
        return { immersive: true };
      }
    } catch {}
    return { immersive: false };
  }

  async exitImmersive(): Promise<{ immersive: boolean }> {
    if (this.isNative && FullscreenNative) {
      return FullscreenNative.exitImmersive();
    }
    try {
      if (document.exitFullscreen && document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {}
    return { immersive: false };
  }
}

/**
 * Singleton instance — use this everywhere in the app.
 *
 *   import { FullscreenPlugin } from "@/lib/android/plugins";
 *   await FullscreenPlugin.setFullscreenMode({ mode: "edge-to-edge" });
 */
export const FullscreenPlugin = new FullscreenPluginWebSafe();
