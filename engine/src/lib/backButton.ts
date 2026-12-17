/**
 * backButton.ts — Android hardware back button control (Capacitor APK).
 *
 * FIX (ANDROID BACK EXITS APP DURING PLAY):
 * ------------------------------------------
 * Capacitor 8's BridgeActivity does NOT override onBackPressed at all — back
 * handling is delegated to the AndroidX OnBackPressedDispatcher. Without the
 * @capacitor/app plugin the dispatcher has NO enabled callbacks, so its
 * fallback runs: the Activity is finished() and the whole app exits. This is
 * why pressing the Android back button while a "Play like export" session was
 * running closed the entire app instead of returning to the editor/home.
 *
 * (The sentinel history state pushed inside the /play iframe never helped,
 * because Capacitor 8 never calls webView.goBack() on the legacy path.)
 *
 * The fix registers ONE global `backButton` listener via @capacitor/app.
 * When a listener exists, AppPlugin's OnBackPressedCallback consumes the back
 * press and forwards it to JS with `{ canGoBack }` — JS decides everything:
 *
 *   1. If a consumer (e.g. PlayExportOverlay) is registered → let it handle
 *      the press (exit Play mode, NOT the app).
 *   2. Else if the WebView can go back in history → history.back().
 *   3. Else → App.exitApp() (standard Android behaviour: back on the root
 *      screen exits the app).
 *
 * Consumers are stacked-aware via a simple "last one wins" pointer — the
 * PlayExportOverlay registers on mount and unregisters on unmount.
 */

export type BackButtonConsumer = () => boolean;

/** Active consumer, or null when no overlay wants to intercept the back press. */
let activeConsumer: BackButtonConsumer | null = null;

/** Window-global flag so repeated init calls (React StrictMode etc.) are safe. */
const INIT_FLAG = "__sweetforgeBackButtonInit";

export function setBackButtonConsumer(consumer: BackButtonConsumer | null): void {
  activeConsumer = consumer;
}

export function hasBackButtonConsumer(): boolean {
  return activeConsumer !== null;
}

let initPromise: Promise<void> | null = null;

/**
 * Register the global Capacitor backButton listener. No-op on the web
 * (browser back is left to the browser) and when called more than once.
 */
export async function initAndroidBackButton(): Promise<void> {
  if (typeof window === "undefined") return;
  if ((window as unknown as Record<string, boolean>)[INIT_FLAG]) return;

  if (!initPromise) {
    initPromise = (async () => {
      const { isNativeCapacitor } = await import("./capacitor");
      if (!isNativeCapacitor()) return;

      const { App } = await import("@capacitor/app");
      await App.addListener("backButton", ({ canGoBack }) => {
        // 1) Let the topmost overlay (e.g. Play Export session) consume it.
        if (activeConsumer) {
          try {
            if (activeConsumer()) return;
          } catch (err) {
            console.warn("[backButton] consumer threw, falling through:", err);
          }
        }
        // 2) Otherwise default Android navigation semantics.
        if (canGoBack) {
          window.history.back();
          return;
        }
        // 3) Root screen → exit the app (standard Android behaviour).
        void App.exitApp();
      });

      (window as unknown as Record<string, boolean>)[INIT_FLAG] = true;
      console.info("[backButton] Android back button listener registered");
    })().catch((err) => {
      console.warn("[backButton] Failed to register listener:", err);
      initPromise = null; // allow retry on next call
      throw err;
    });
  }

  return initPromise;
}
