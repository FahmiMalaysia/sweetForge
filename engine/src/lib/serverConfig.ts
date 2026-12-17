/**
 * serverConfig.ts — where the SweetForge API server is.
 *
 * APK (Capacitor) — URL is picked in this order:
 *   1. window.__PUBLISH_SERVER_URL__           (runtime override)
 *   2. localStorage "sweetforge:server-url"    (saved in Settings → Server URL)
 *   3. NEXT_PUBLIC_SERVER_URL                  (set at BUILD time, see README-APK.md)
 *
 * Web (browser) — same-origin relative URLs (only if the web is served with the API).
 */

// Inlined by Next.js at build time. Example: https://sweetforge.vercel.app
export const BUILT_IN_SERVER_URL: string = (process.env.NEXT_PUBLIC_SERVER_URL || "")
  .trim()
  .replace(/\/$/, "");

export function isNativeApp(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } };
  if (w.Capacitor?.isNativePlatform?.()) return true;
  return window.location.protocol === "file:";
}

export function resolveNativeServerUrl(): string {
  if (typeof window === "undefined") return BUILT_IN_SERVER_URL;
  const runtime = (window as any).__PUBLISH_SERVER_URL__;
  if (runtime) return String(runtime).replace(/\/$/, "");
  try {
    const saved = localStorage.getItem("sweetforge:server-url");
    if (saved) return saved.replace(/\/$/, "");
  } catch {
    /* storage blocked — fall through */
  }
  return BUILT_IN_SERVER_URL || "http://localhost:3000";
}
