"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";

/**
 * ExplorerView — Full-screen web viewer for the "Explore" section.
 *
 * Embeds the GameHub UI either from the local Next.js public folder
 * (web) or from the Capacitor APK www/ directory.
 *
 * The GameHub UI lives in `cloud/game-hub-ui/` (separate Next.js app).
 * Build output goes to `cloud/public/game-hub/` — which is copied into
 * the engine's `public/game-hub/` folder so Next.js serves it.
 *
 * The GameHub UI handles its own:
 *   - Game browsing (cards, categories, search)
 *   - Play (in-iframe game overlay)
 *   - Install to local (saves to IndexedDB / localStorage)
 *   - Comments
 *   - Wishlist + voting
 *   - Published / Installed / Wishlist drawers
 *
 * No chrome: the GameHub UI has its own Exit icon (top-left) that postMessages
 * the parent to close the iframe.
 * In APK (Capacitor): opens via Chrome Custom Tab in full-screen landscape.
 *
 * Storage backend note: the GameHub UI talks to a cloud-storage server at
 * same-origin /storage/* (or http://localhost:8440 when on http:). The dev
 * server proxies /storage/* and /health to NEXT_PUBLIC_STORAGE_URL (or the
 * main backend as fallback) — see next.config.ts rewrites.
 */

const EXPLORE_URL = "/game-hub/index.html";

/** Detect if running inside Capacitor native shell (APK). */
function isNativeCapacitor(): boolean {
  if (typeof window === "undefined") return false;
  return !!(window as any).Capacitor?.isNativePlatform?.();
}

export interface ExplorerViewProps {
  onBack: () => void;
  /** Override URL for testing. Defaults to EXPLORE_URL. */
  url?: string;
}

export function ExplorerView({ onBack, url = EXPLORE_URL }: ExplorerViewProps) {
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  // In APK, open via Chrome Custom Tab immediately on mount.
  useEffect(() => {
    if (isNativeCapacitor()) {
      // Resolve relative URL to absolute for the native browser.
      const absolute =
        url.startsWith("http") || url.startsWith("https")
          ? url
          : `${window.location.origin}${url.startsWith("/") ? "" : "/"}${url}`;
      openChromeCustomTab(absolute);
      return;
    }
  }, [url]);

  const handleIframeLoad = useCallback(() => {
    setIsLoading(false);
    setLoadError(false);
  }, []);

  const handleIframeError = useCallback(() => {
    setIsLoading(false);
    setLoadError(true);
  }, []);

  const refresh = useCallback(() => {
    setIsLoading(true);
    setLoadError(false);
    if (iframeRef.current) {
      iframeRef.current.src = url;
    }
  }, [url]);

  // Listen for "exit-gamehub" postMessage from the GameHub iframe — clicking the
  // Exit icon in the GameHub navbar sends this message, and we treat it the same
  // as clicking the floating back button (return to the SweetForge homepage).
  // BUG FIX (EXIT): the GameHub bundle's Exit button posts type "exit-steam"
  // (source "steam-ui"), but this listener only accepted "exit-gamehub", so the
  // Exit icon did nothing — and inside the iframe it navigated to about:blank,
  // i.e. a blank screen. Accept both names, and only from our own iframe.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const EXIT_TYPES = new Set(["exit-gamehub", "exit-steam"]);
    const handler = (event: MessageEvent) => {
      const data = event.data;
      if (!data || typeof data !== "object" || !EXIT_TYPES.has(data.type)) return;
      const frameWin = iframeRef.current?.contentWindow;
      if (frameWin && event.source !== frameWin) return;
      try { onBack(); } catch {}
    };
    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, [onBack]);

  // APK path: show minimal UI since Chrome Custom Tab handles the browsing.
  if (isNativeCapacitor()) {
    return (
      <div className="fixed inset-0 z-50 bg-[#111] flex flex-col">
        <div className="flex-1 flex flex-col items-center justify-center text-[#999]">
          <p className="text-sm font-semibold text-[#ccc] mb-1">Opened in Browser</p>
          <p className="text-[10px] text-[#666] max-w-xs text-center">
            Rotate your device to landscape for the best experience.
          </p>
        </div>
      </div>
    );
  }

  // Web path: full-screen iframe (no floating back button — GameHub has its own Exit icon).
  return (
    <div className="fixed inset-0 z-50 bg-[#0b0b0b] flex flex-col">
      {/* Content area — fills entire viewport */}
      <div className="flex-1 relative">
        {loadError ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-[#999] p-6">
            <p className="text-sm font-semibold text-[#ccc] mb-1">Unable to load page</p>
            <p className="text-[10px] text-[#666] mb-4 max-w-sm text-center">
              Check your internet connection and try again.
            </p>
            <button
              type="button"
              onClick={refresh}
              className="px-3 py-1.5 bg-[#333] hover:bg-[#444] text-[#ccc] text-[10px] font-semibold transition-colors"
            >
              Retry
            </button>
          </div>
        ) : (
          <iframe
            ref={iframeRef}
            src={url}
            className="absolute inset-0 w-full h-full border-0 bg-white"
            sandbox="allow-scripts allow-same-origin allow-popups allow-forms allow-downloads"
            onLoad={handleIframeLoad}
            onError={handleIframeError}
            title="Sweet Explorer"
          />
        )}

        {/* Loading overlay */}
        {isLoading && !loadError && (
          <div className="absolute inset-0 bg-[#0b0b0b] flex items-center justify-center">
            <div className="flex flex-col items-center text-[#999]">
              <div className="w-8 h-8 border-2 border-[#4a90e2] border-t-transparent animate-spin mb-3" />
              <p className="text-[10px]">Loading Explorer...</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Open a URL in a Chrome Custom Tab (Android APK only).
 *
 * Chrome Custom Tabs provide a fast, in-app browsing experience with:
 * - No address bar / toolbar (full-screen mode)
 * - Landscape orientation lock
 * - Pre-warmed Chrome process for instant load
 * - Share/back navigation built-in
 *
 * Falls back to window.open if the plugin is not available.
 */
async function openChromeCustomTab(url: string): Promise<void> {
  try {
    const { Browser } = await import("@capacitor/browser");
    await Browser.open({
      url,
      toolbarColor: "#111111",
    });
  } catch {
    try {
      window.open(url, "_blank");
    } catch {
      (window as any).location = url;
    }
  }
}
