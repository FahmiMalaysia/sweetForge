/**
 * runtime/displayMode.ts — Display mode resolver for Run mode + APK export.
 *
 * WHY THIS FILE EXISTS
 * ====================
 * The engine has TWO display modes that must cooperate without double-applying:
 *
 * 1. Editor preview displayMode — only affects how the editor canvas looks
 *    during editing. Stored in component state, NOT persisted with the game.
 *
 * 2. Game displayMode — stored in `project.gameSettings.displayMode`. This
 *    is the AUTHORITATIVE mode — what the user sees when they press Run,
 *    and what gets baked into the APK.
 *
 * The "don't double-apply" rule:
 * - When Run is pressed, ALWAYS use the game's displayMode.
 * - The editor's displayMode is irrelevant during Run.
 * - On Android native, the game's displayMode signals the FullscreenPlugin
 *   to switch between "edge-to-edge" (cover) and "respect-cutout" (fit).
 *   This talks to Android's window insets permission system — NOT JS-added
 *   black bg.
 *
 * ANDROID SIGNAL FLOW
 * ===================
 * gameSettings.displayMode === "cover"
 *   → FullscreenPlugin.setFullscreenMode({ mode: "edge-to-edge" })
 *   → Android: setDecorFitsSystemWindows(false)
 *   → Content fills entire screen, including behind camera cutout
 *   → NO JS black bg needed
 *
 * gameSettings.displayMode === "fit"
 *   → FullscreenPlugin.setFullscreenMode({ mode: "respect-cutout" })
 *   → Android: setDecorFitsSystemWindows(true)
 *   → Android's permission-based inset handles safe area (black bars)
 *   → NO JS black bg needed (Android adds the inset natively)
 *
 * WEB PREVIEW FALLBACK
 * ====================
 * On web (no Capacitor), we can't talk to Android's window insets. So we
 * fall back to JS bg-black for the letterbox effect. This is web-only —
 * the APK build does NOT use this fallback.
 */

import { FullscreenPlugin } from "@/lib/android/plugins";
import type { GameDisplayMode } from "@/app/components/game-settings/types";

/**
 * Map game display mode → Android FullscreenPlugin mode.
 *
 * - "cover" → "edge-to-edge" (content fills screen, behind cutout)
 * - "fit"   → "respect-cutout" (content stops at safe area, black bars)
 */
export function gameDisplayModeToAndroidMode(mode: GameDisplayMode): "edge-to-edge" | "respect-cutout" {
  return mode === "cover" ? "edge-to-edge" : "respect-cutout";
}

/**
 * Signal Android to apply the game's display mode.
 *
 * Call this when entering Run mode. On web, this is a no-op (web preview
 * uses CSS for letterbox instead). On Android native, this calls the
 * FullscreenPlugin which talks to Android's window insets API.
 *
 * IMPORTANT: This does NOT add JS black bg. The black bars (in "fit" mode)
 * come from Android's permission-based inset — the system reserves the
 * safe area for the camera/notch and fills it with the theme background
 * color (set in AndroidManifest). This is the correct, native way to
 * handle display modes on Android.
 *
 * @param mode Game display mode ("cover" or "fit")
 */
export async function signalGameDisplayMode(mode: GameDisplayMode): Promise<void> {
  try {
    await FullscreenPlugin.setFullscreenMode({ mode: gameDisplayModeToAndroidMode(mode) });
  } catch (err) {
    // Web preview or plugin not available — silently ignore.
    // The CSS fallback in RunPreview handles the letterbox effect.
    if (typeof window !== "undefined" && (window as any).Capacitor?.isNative) {
      console.warn("[runtime] Failed to signal Android display mode:", err);
    }
  }
}

/**
 * Compute the run scale factor for a given display mode.
 *
 * - "cover": Math.max(w/ls.w, h/ls.h) — fills screen, crops overflow
 * - "fit":   Math.min(w/ls.w, h/ls.h) — fits inside, black bars on sides
 *
 * This is used by both RunPreview (web) and the export runtime (APK).
 */
export function computeRunScale(
  mode: GameDisplayMode,
  viewport: { w: number; h: number },
  logicalSize: { w: number; h: number },
): { x: number; y: number } {
  const sx = viewport.w / logicalSize.w;
  const sy = viewport.h / logicalSize.h;
  const s = mode === "fit" ? Math.min(sx, sy) : Math.max(sx, sy);
  return { x: s || 1, y: s || 1 };
}
