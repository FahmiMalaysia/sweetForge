"use client";

import React, { useEffect, useRef } from "react";
import { isNativeCapacitor } from "@/lib/capacitor";

/**
 * PlayExportOverlay — fullscreen iframe that runs the EXACT export pipeline.
 *
 * Used by:
 *  - The editor's RUN button ("Play like export"): builds the real game
 *    package zip (same as Export Package) and plays it through /play?local=blob
 *    — the same loading path a downloaded/shared game goes through.
 *  - The project home "Play" menu item.
 *
 * Behaviour (per product decision — "Play without an Exit button"):
 *  - NO visible close/exit button inside the game.
 *  - Exit via: ESC key (desktop) or Android back button (mobile → the
 *    @capacitor/app backButton listener in src/lib/backButton.ts hands the
 *    press to this overlay's registered consumer, which closes the session).
 *  - The overlay also listens for "applet-exit" from the iframe.
 *
 * On close, the overlay sends "applet-stop" INTO the iframe first so the
 * game loop + audio stop cleanly, then unmounts it.
 */
export function PlayExportOverlay({ src, onClose }: { src: string; onClose: () => void }) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const closedRef = useRef(false);

  useEffect(() => {
    closedRef.current = false;

    const doClose = () => {
      if (closedRef.current) return;
      closedRef.current = true;
      // Gracefully stop the game loop + audio inside the iframe before unmount.
      try {
        iframeRef.current?.contentWindow?.postMessage({ type: "applet-stop" }, "*");
      } catch {}
      // Small delay lets the iframe's stop handlers run (audio.pause etc).
      window.setTimeout(() => {
        try { onClose(); } catch {}
      }, 0);
    };

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        doClose();
      }
    };
    // The /play runtime pushes its own history state; Android back fires
    // popstate there → it posts "applet-exit" → we close via onMessage.
    // This parent-level popstate is a safety net in case the iframe state
    // was never pushed (e.g. still loading).
    const onPop = () => doClose();
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type === "applet-exit") doClose();
    };

    window.addEventListener("keydown", onKey);
    window.addEventListener("popstate", onPop);
    window.addEventListener("message", onMessage);

    // FIX (ANDROID BACK EXITS APP DURING PLAY): register this overlay as the
    // hardware back button consumer so the Android back press exits PLAY
    // (doClose) instead of finishing the Activity and killing the whole app.
    // The consumer is unregistered on unmount so back returns to its normal
    // "exit app at root screen" behaviour afterwards.
    let unregisterConsumer: (() => void) | null = null;
    if (isNativeCapacitor()) {
      import("@/lib/backButton")
        .then((m) => {
          m.setBackButtonConsumer(() => {
            doClose();
            return true; // consumed — do NOT exit the app
          });
          unregisterConsumer = () => m.setBackButtonConsumer(null);
        })
        .catch((err) => console.warn("[PlayExportOverlay] backButton consumer failed:", err));
    }

    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("message", onMessage);
      try { unregisterConsumer?.(); } catch {}
    };
  }, [src]);

  return (
    <div className="fixed inset-0 z-[100] bg-black" style={{ touchAction: "none" }}>
      <iframe
        ref={iframeRef}
        src={src}
        title="Play Export"
        allow="fullscreen; autoplay; gamepad; accelerometer; gyroscope; ambient-light-sensor; magnetometer; microphone; camera; clipboard-read; clipboard-write; web-share; xr-spatial-tracking"
        allowFullScreen
        sandbox="allow-scripts allow-same-origin allow-popups allow-pointer-lock allow-forms allow-modals allow-downloads"
        className="w-full h-full border-0 block"
        style={{ background: "#000", touchAction: "none" }}
      />
    </div>
  );
}

/**
 * Build + open the "Play like export" session:
 * builds the real game package zip, stores it as a blob URL in sessionStorage
 * and returns the /play URL that runs it 1:1 with the export pipeline.
 * Returns null on failure (error already alerted).
 *
 * 100% LOCAL: the zip is built in-browser (fast STORE mode — no DEFLATE CPU
 * burn), kept as an in-memory blob URL and parsed by the same /play loader
 * an exported game uses. No server, no network, works offline.
 */
export async function openPlayExportSession(project: any): Promise<string | null> {
  const { buildGamePackageZip } = await import("@/lib/gamePackageZip");
  const { getPlayPlayerUrl } = await import("@/lib/capacitor");
  const { blob } = await buildGamePackageZip(project, { fast: true });
  const blobUrl = URL.createObjectURL(blob);
  sessionStorage.setItem("applet:local-play-blob", blobUrl);
  sessionStorage.setItem("applet:local-play-title", project?.name || "Game");
  // FIX (PLAY LIKE EXPORT IN APK): use the platform-aware player URL —
  // in the Capacitor APK "/play" is hijacked by html5mode and serves the
  // editor's index.html; "play.html" addresses the real exported file.
  return getPlayPlayerUrl("local=blob");
}

/**
 * Tear down a "Play like export" session (revoke blob URL + clear keys).
 */
export function closePlayExportSession(): void {
  const blobUrl = sessionStorage.getItem("applet:local-play-blob");
  if (blobUrl) {
    try { URL.revokeObjectURL(blobUrl); } catch {}
  }
  sessionStorage.removeItem("applet:local-play-blob");
  sessionStorage.removeItem("applet:local-play-title");
}
