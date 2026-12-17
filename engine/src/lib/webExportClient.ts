/**
 * Client-side "Export Web" builder.
 *
 * The server route `/api/export-web` only exists when a Next.js server is
 * running. Inside a Capacitor APK there is no server, so that route is
 * unreachable. This module reproduces the same static web ZIP entirely in the
 * browser (the game runtime is a pre-bundled static asset in `public/`, so it
 * is bundled into the APK and can be fetched as a plain file). Using this makes
 * the homepage "Export Web" button work without any backend.
 *
 * ARCHITECTURE (PHASE-2 — ONE ENGINE):
 * ====================================
 * The ZIP packages the SAME shared engine the editor and /play use: the
 * runtime-core kernel with Box2D C++ (WASM) physics, bundled into
 * `public/export-runtime.js`. Two delivery modes:
 *   1. **LIVE (default):** index.html fetches the latest
 *      `/export-runtime.js` from the hosting origin on every load
 *      (auto-update pattern).
 *   2. **OFFLINE (`runtimeOrigin: null`):** `game-runtime.js` is embedded
 *      in the ZIP together with the Box2D WASM binaries (public/wasm) —
 *      required for APK builds and fully-offline hosting.
 * The previous separate C++/WASM runner option (`standalone-cpp`) was
 * REMOVED — its physics was never migrated and it meant maintaining a
 * second engine.
 *
 * FIXES APPLIED
 * =============
 * - Game settings (orientation, displayMode, themeColor, splash) are now
 *   applied to the exported HTML — previously ignored, causing mismatch
 *   between editor preview and exported build.
 * - App icon (appIcon) is now included in the zip and referenced in the
 *   web manifest for proper PWA icon support.
 * - Splash screen is applied as a brief loading overlay before the runtime
 *   takes over.
 * - Orientation CSS and native orientation lock follow the resolved project
 *   resolution mode (explicit Landscape/Portrait setting first).
 * - Display mode (cover vs fit) is passed to the runtime via data attribute.
 * - Android/Capacitor plugin stubs are included so the runtime doesn't crash
 *   when encountering Capacitor APIs in a browser context.
 * - TOUCHSCREEN system: aggressive preventDefault for all browser touch
 *   gestures (scroll, pinch, double-tap, long-press), wake lock, pointer
 *   lock — identical to GameHub Play's bootstrap.
 */
import JSZip from "jszip";
import { buildGamePackage, stringifyGamePackage } from "./gamePackage";
import { resolveProjectResolutionMode } from "./gameResolution";
import { buildSplashBundle, buildNativeSplashConfig } from "./splashConfig";
import { DEFAULT_SPLASH_LOGO_DATA_URL } from "./defaultSplashLogo";

/** Human-visible export template stamp. Bump it whenever the export template
 *  changes so a user can tell an OLD download from a FRESH one: while the
 *  game boots, the bottom-left status shows this stamp, and it is printed to
 *  the browser console permanently. No stamp in console = old/cached file.
 *
 *  FIX (P10 — stamp lapuk): nilai ini dahulu hardcoded ("build 3 (2026-11-01)")
 *  dan tidak pernah dikemas kini walaupun bundle runtime dibina semula, jadi
 *  stamp tidak boleh dipercayai untuk audit versi. Kini stamp dijangka disuntik
 *  oleh build-export-runtime.mjs melalui esbuild define __EXPORT_BUILD__ (tarikh
 *  + git rev bundle). Fallback di bawah hanya untuk sesi dev/vitest tanpa define
 *  — ia masih mengandungi tarikh supaya regex ujian /build \d{4}-\d{2}-\d{2}/
 *  lulus di kedua-dua persekitaran. */
declare const __EXPORT_BUILD__: string | undefined;
const EXPORT_BUILD_FALLBACK = `build ${new Date().toISOString().slice(0, 10)} (sesi dev)`;
export const EXPORT_BUILD =
  typeof __EXPORT_BUILD__ !== "undefined" && __EXPORT_BUILD__
    ? __EXPORT_BUILD__
    : EXPORT_BUILD_FALLBACK;

function safeFileStem(value: unknown): string {
  return (
    String(value || "game")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "game"
  );
}

function escapeHtml(value: string): string {
  return value.replace(/[<>&"']/g, (character) => {
    switch (character) {
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case "&":
        return "&amp;";
      case '"':
        return "&quot;";
      case "'":
        return "&#39;";
      default:
        return character;
    }
  });
}

/** Generate orientation-specific CSS.
 *  Dahulu: media-query sembunyikan stage + papar "Please rotate your device"
 *  bila orientasi peranti tak sepadan. DIBUANG — di APK sistem OS kunci
 *  orientasi ikut tetapan dev (AndroidManifest), jadi amaran putar fon tak
 *  perlu dan tak sepatutnya muncul; di web pula game kekal render seperti
 *  yang direka (letterbox) tanpa arahan putar. */
function orientationCss(_orientation: string): string {
  return "";
}

/** Data URL splash yang dibenarkan (image base64 sahaja — blok data:text/html
 *  yang boleh membawa script). Dipakai oleh splash overlay dalam index.html. */
export const SPLASH_DATAURL_RE =
  /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/;

export interface IndexHtmlOptions {
  title: string;
  themeColor: string;
  orientation: string;
  displayMode: string;
  hasIcon: boolean;
  /** Splash Studio (v1.3.0) — bundle siap-guna dari lib/splashConfig
   *  (buildSplashBundle). SATU SUMBER markup: React SplashOverlay + pratonton
   *  modal guna bundle yang sama, jadi Run/APK/pratonton tak boleh lari.
   *  Null/undefined = tiada splash (gelagat lama bila dev tiada splash). */
  splashBundle?: {
    css: string;
    innerHtml: string;
    bgCss: string;
    hideScript: string;
  } | null;
  /** Runtime origin; empty string means same-origin live fetch.
   *  Undefined means offline runtime embedded in the ZIP. */
  runtimeOrigin?: string;
  /** Box2D .wasm binaries as base64 (offline mode only). Required so the
   *  game has physics when index.html is opened straight from disk (file://),
   *  where fetch()/XHR of the .wasm is blocked by the browser. */
  embeddedWasm?: Record<string, string>;
  /** Box2D UMD factory sources (offline mode only) — lets physics load with
   *  ZERO external files, so index.html works even when opened ALONE (moved
   *  out of its folder, previewed from inside a ZIP, content:// on Android). */
  embeddedBox2DJs?: Record<string, string>;
  /** Fully inline boot (offline mode only): runtime / stubs / package source
   *  embedded into the HTML so the file is 100% self-contained. */
  inlineRuntime?: string;
  inlineStubs?: string;
  inlinePackage?: string;
}

/** Make JS source safe to embed inside a <script> tag: a literal "</script"
 *  (or "<!--" combined with script-ish text) in the source would close or
 *  confuse the HTML parser. Escaping to "<\\/script" is value-identical in
 *  JS strings and leaves regex literals (already "<\\/") untouched. */
function jsForInlineScript(code: string): string {
  return code.replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--");
}

/** JSON string safe for inline <script>: "</" becomes "<\\/" — valid JSON
 *  escape, parses back to the identical string. */
function jsonForInlineScript(value: unknown): string {
  return JSON.stringify(value).replace(/<\//g, "<\\/");
}

/** Encode an ArrayBuffer as base64 (chunked — String.fromCharCode.apply
 *  blows the stack on ~100k+ args, and .wasm files are ~160KB). Exported so
 *  the APK builder (page.tsx) embeds the same preloaded WASM payload. */
export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)) as unknown as number[]);
  }
  return btoa(binary);
}

/**
 * THE ONE export HTML template (used by BOTH exports — user's "one engine"
 * demand): Export Web ZIP and the APK source package (www/index.html) both
 * call this, so they can never drift apart again: same boot guard, same
 * version stamp, same touch system, same WASM preload. Everything is
 * inlined via the options (runtime / package / stubs / Box2D). */
export function buildStandaloneIndexHtml(opts: IndexHtmlOptions): string {
  const escapedTitle = escapeHtml(opts.title);
  const orientCss = orientationCss(opts.orientation);
  // Display mode: "cover" = fill screen (crop), "fit" = contain (letterbox).
  // The runtime reads data-display-mode to control resize behavior.
  const displayMode = opts.displayMode === "fit" ? "fit" : "cover";
  const orientationLock = opts.orientation === "portrait" ? "portrait" : "landscape";
  // Splash Studio (v1.3.0) — markup + CSS + skrip hide dari lib/splashConfig
  // (SATU SUMBER; komponen React Run + pratonton modal guna bundle yang sama).
  // Null = dev tiada splash → tiada overlay (gelagat sama seperti export lama).
  const splashBundle = opts.splashBundle || null;
  const splashMarkup = splashBundle ? `
  <style>${splashBundle.css}</style>
  <div id="splash" class="sf-splash" style="background:${splashBundle.bgCss}">${splashBundle.innerHtml}</div>` : "";
  const splashHideScript = splashBundle ? splashBundle.hideScript : "";

  // Export uses the shared runtime (runtime-core kernel + Box2D C++ WASM
  // physics) — the SAME engine the editor and /play use. PHASE-2 removed the
  // separate C++/WASM runner option (standalone-cpp) entirely.
  const liveMode = opts.runtimeOrigin !== undefined;
  const runtimeUrl = liveMode
    ? `${opts.runtimeOrigin}/export-runtime.js`
    : "./game-runtime.js";
  const runtimeLoaderScript = liveMode ? `
  <script>
    (function() {
      var runtimeUrl = ${JSON.stringify(runtimeUrl)};
      fetch(runtimeUrl, { cache: "no-store" })
        .then(function(resp) { if (!resp.ok) throw new Error("HTTP " + resp.status); return resp.text(); })
        .then(function(text) {
          var s = document.createElement("script");
          s.textContent = text;
          document.body.appendChild(s);
        })
        .catch(function(err) {
          console.warn("[Applet Game] Live runtime fetch failed:", err);
          var s = document.createElement("script");
          s.src = "./game-runtime.js";
          s.onerror = function() {
            if (window.__bootError) window.__bootError("Runtime failed to load", String(err && err.message || err), "This build fetches the runtime from the hosting origin (" + ${JSON.stringify(runtimeUrl)} + "). Open the game from a web server — file:// blocks fetch() — or re-export in offline mode.");
          };
          document.body.appendChild(s);
        });
    })();
  </script>` : (opts.inlineRuntime
    ? `\n  <script>\n${jsForInlineScript(opts.inlineRuntime)}\n  </script>`
    : `<script src="./game-runtime.js"></script>`);

  // WASM PRELOAD (offline mode) — Box2D .wasm binaries as base64, decoded by
  // physicsWorld.ts and handed to Emscripten as Module.wasmBinary. Without
  // this, a game opened via file:// (double-click) boots with NO physics,
  // because the browser blocks fetch()/XHR of local .wasm files.
  // embeddedBox2DJs goes one step further: the UMD factory source itself is
  // embedded, so physics loads with ZERO external files.
  // Base64 alphabet cannot contain "<", and the JS sources are escaped, so
  // both are safe to inline.
  const wasmPreloadScript = (opts.embeddedWasm && Object.keys(opts.embeddedWasm).length) || (opts.embeddedBox2DJs && Object.keys(opts.embeddedBox2DJs).length)
    ? `\n  <script>window.__BOX2D_WASM_BINARY__ = ${jsonForInlineScript(opts.embeddedWasm || {})};window.__BOX2D_WASM_JS__ = ${jsonForInlineScript(opts.embeddedBox2DJs || {})};</script>`
    : "";

  // BOOT GUARD — never fail silently to a black screen. Any script error or
  // rejected promise before the runtime signals "applet:ready" becomes a
  // visible red panel with the reason. A 12s watchdog upgrades the tiny
  // "Loading engine…" status into a self-explanatory hint.
  const bootGuardScript = `
  <script>
  (function() {
    function showBootError(title, detail, hint) {
      var el = document.getElementById("boot-error");
      if (!el) return;
      el.style.display = "flex";
      el.innerHTML = "";
      var box = document.createElement("div");
      box.style.cssText = "max-width:640px;padding:20px;text-align:left;font-family:system-ui,sans-serif";
      var h = document.createElement("div");
      h.style.cssText = "font-size:18px;font-weight:700;margin-bottom:10px;color:#f87171";
      h.textContent = title;
      var pre = document.createElement("pre");
      pre.style.cssText = "white-space:pre-wrap;word-break:break-word;font-size:12px;line-height:1.5;color:#fca5a5;margin:0 0 12px";
      pre.textContent = detail || "(no details)";
      box.appendChild(h);
      box.appendChild(pre);
      if (hint) {
        var hintEl = document.createElement("div");
        hintEl.style.cssText = "font-size:12px;line-height:1.6;color:#9ca3af";
        hintEl.textContent = hint;
        box.appendChild(hintEl);
      }
      el.appendChild(box);
      var st = document.getElementById("boot-status");
      if (st) st.style.display = "none";
      // FIX (BLUE SCREEN, v1.4.6): buang SPLASH NATIVE serta-merta bila boot
      // gagal — kalau tak, splash (yang warnanya ikut pilihan dev, contohnya
      // BIRU) kekal menutup panel ralat ini dan user nampak skrin biru
      // kosong sampai cap auto-hide (~10 saat) atau SELAMANYA pada APK yang
      // dibina oleh penukar dengan template lama (tanpa cap auto-hide).
      // Bridge SFSplash wujud hanya dalam APK; di web panggilan ini no-op.
      try { if (window.SFSplash && typeof window.SFSplash.hide === "function") window.SFSplash.hide(); } catch (e) {}
    }
    // EXPORT BUILD STAMP — permanent console marker so an old/cached download
    // is instantly tellable from a fresh export.
    try { console.log("%cSweet web export — ${EXPORT_BUILD}", "color:#38bdf8;font-weight:700;background:#0c4a6e;padding:2px 8px;border-radius:4px"); } catch (e) {}
    window.__bootError = showBootError;
    window.addEventListener("error", function(e) {
      if (window.__appletBooted) return;
      showBootError("Game failed to start", (e && e.message ? e.message : String(e)) + (e && e.filename ? "\\n" + e.filename + ":" + (e.lineno || "?") : ""), "Keep the whole exported folder together (index.html needs the files beside it), or re-export the game.");
    });
    window.addEventListener("unhandledrejection", function(e) {
      if (window.__appletBooted) return;
      var r = e && e.reason;
      showBootError("Game failed to start", String((r && r.stack) || r || ""), "Keep the whole exported folder together (index.html needs the files beside it), or re-export the game.");
    });
    window.addEventListener("applet:ready", function() {
      window.__appletBooted = true;
      var st = document.getElementById("boot-status");
      if (st) st.remove();
      var er = document.getElementById("boot-error");
      if (er) er.remove();
    });
    setTimeout(function() {
      if (!window.__appletBooted) {
        var st = document.getElementById("boot-status");
        if (st) st.textContent = "Still loading... if this never finishes: host this folder on a static server (e.g. npx serve) and open it there, or re-export the game. In an APK: re-export from the latest engine, then convert again.";
        // FIX (BLUE SCREEN, v1.4.6): watchdog 12s — kalau runtime tak juga
        // isyarat ready, singkap splash native supaya status/ralat nampak.
        try { if (window.SFSplash && typeof window.SFSplash.hide === "function") window.SFSplash.hide(); } catch (e) {}
      }
    }, 12000);
  })();
  </script>`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,user-scalable=no,maximum-scale=1,minimum-scale=1">
  <meta name="theme-color" content="${escapeHtml(opts.themeColor)}">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
  <meta name="mobile-web-app-capable" content="yes">
  ${opts.hasIcon ? '<link rel="apple-touch-icon" href="./app-icon.png">' : ''}
  <link rel="manifest" href="./manifest.webmanifest">
  <title>${escapedTitle}</title>
  <style>
    * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; -webkit-touch-callout: none; }
    html, body, #app {
      margin: 0; width: 100%; height: 100%; overflow: hidden;
      background: ${escapeHtml(opts.themeColor)};
      touch-action: none;
      -webkit-user-select: none; user-select: none;
      -webkit-user-drag: none; overscroll-behavior: none;
      -webkit-text-size-adjust: 100%; text-size-adjust: 100%;
    }
    body { font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    /* FIX (PARITY): stage bg #383838 — SAMA macam editor canvas (bg-[#383838]).
       Dulu #181818 (hampir hitam) — game tanpa background objek nampak
       gelap dalam export tapi kelabu dalam editor Play. */
    .applet-stage { position: fixed; left: 50%; top: 50%; transform-origin: center; overflow: hidden; background: #383838; touch-action: none; }
    .applet-object { position: absolute; display: flex; align-items: center; justify-content: center; transform-origin: center; overflow: hidden; touch-action: none; }
    .applet-text { position: absolute; inset: 0; display: flex; align-items: center; padding: 0 4px; white-space: pre-wrap; overflow-wrap: anywhere; pointer-events: none; }
    .applet-message { position: fixed; left: 12px; right: 12px; bottom: 12px; color: #fecaca; font-size: 12px; text-shadow: 0 1px 2px #000; pointer-events: none; }
    ${orientCss}
  </style>
</head>
<body>
  <div id="app" data-display-mode="${displayMode}"></div>
  <div id="boot-status" style="position:fixed;left:10px;bottom:10px;z-index:9998;color:#94a3b8;font-size:11px;font-family:system-ui,sans-serif;pointer-events:none">Loading engine… · Sweet ${EXPORT_BUILD}</div>
  <div id="boot-error" style="display:none;position:fixed;inset:0;z-index:10001;background:#111;color:#e5e7eb;font-size:14px;align-items:center;justify-content:center;padding:24px"></div>
  ${bootGuardScript}
  ${splashMarkup}
  ${splashHideScript}
  ${opts.inlineStubs
    ? `<script>\n${jsForInlineScript(opts.inlineStubs)}\n  </script>`
    : `<script src="./capacitor-stubs.js"></script>`}
  ${opts.inlinePackage
    ? `<script>${opts.inlinePackage}</script>`
    : `<script src="./game-package.js"></script>`}
  <script>
  // === TOUCHSCREEN SYSTEM (identical to GameHub Play bootstrap) ===
  // Aggressive preventDefault for all browser touch gestures that would
  // interrupt gameplay: scroll, pinch-zoom, double-tap zoom, long-press
  // menu, swipe navigation, etc.
  (function() {
    function killBrowserGestures(e) {
      // FIX (TOUCH BLOCKING BUG): Only preventDefault, NOT stopPropagation.
      // stopPropagation on touchstart blocks PointerEvents from reaching
      // the runtime — game becomes unresponsive to touch.
      try { e.preventDefault(); } catch (err) {}
    }
    // Touch events — preventDefault only.
    document.addEventListener('touchstart', killBrowserGestures, { passive: false, capture: true });
    document.addEventListener('touchmove', killBrowserGestures, { passive: false, capture: true });
    document.addEventListener('touchend', killBrowserGestures, { passive: false, capture: true });
    document.addEventListener('touchcancel', killBrowserGestures, { passive: false, capture: true });
    // Safari-only gesture events — safe to stopPropagation (no PointerEvents synthesized).
    function killSafariGesture(e) {
      try { e.preventDefault(); } catch (err) {}
      try { e.stopPropagation(); } catch (err) {}
    }
    document.addEventListener('gesturestart', killSafariGesture, { capture: true });
    document.addEventListener('gesturechange', killSafariGesture, { capture: true });
    document.addEventListener('gestureend', killSafariGesture, { capture: true });
    document.addEventListener('contextmenu', killBrowserGestures, { capture: true });
    document.addEventListener('selectstart', killBrowserGestures, { capture: true });
    document.addEventListener('dragstart', killBrowserGestures, { capture: true });
    document.addEventListener('wheel', killBrowserGestures, { passive: false, capture: true });
    document.addEventListener('dblclick', killBrowserGestures, { capture: true });

    // Wake Lock — keep screen awake during gameplay.
    var wakeLock = null;
    function requestWakeLock() {
      try {
        if ('wakeLock' in navigator) {
          navigator.wakeLock.request('screen').then(function(lock) {
            wakeLock = lock;
            wakeLock.addEventListener('release', function() { wakeLock = null; });
          }).catch(function() {});
        }
      } catch (e) {}
    }
    document.addEventListener('visibilitychange', function() {
      if (document.visibilityState === 'visible' && !wakeLock) requestWakeLock();
    });

    // Auto fullscreen + orientation lock on the first user gesture.
    var didAutoFullscreen = false;
    function doAutoFullscreen() {
      if (didAutoFullscreen) return;
      didAutoFullscreen = true;
      var el = document.documentElement;
      var fsPromise = null;
      if (!document.fullscreenElement && el.requestFullscreen) {
        fsPromise = el.requestFullscreen();
      } else if (!document.webkitFullscreenElement && el.webkitRequestFullscreen) {
        fsPromise = el.webkitRequestFullscreen();
      }
      if (fsPromise && typeof fsPromise.then === 'function') {
        fsPromise.then(function() {
          try { if (screen.orientation && typeof screen.orientation.lock === 'function') screen.orientation.lock(${JSON.stringify(orientationLock)}).catch(function() {}); } catch (e) {}
        }).catch(function() {});
      } else {
        try { if (screen.orientation && typeof screen.orientation.lock === 'function') screen.orientation.lock(${JSON.stringify(orientationLock)}).catch(function() {}); } catch (e) {}
      }
    }
    ['click', 'touchstart', 'keydown', 'pointerdown'].forEach(function(evtName) {
      document.addEventListener(evtName, doAutoFullscreen, { once: true, capture: true });
      document.addEventListener(evtName, function() { requestWakeLock(); }, { once: true, capture: true });
    });

    // Resize guard — dispatch resize event when mobile URL bar shows/hides.
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', function() { try { window.dispatchEvent(new Event('resize')); } catch (e) {} });
      window.visualViewport.addEventListener('scroll', function() { try { window.dispatchEvent(new Event('resize')); } catch (e) {} });
    }
  })();
  </script>
  ${wasmPreloadScript}
  ${runtimeLoaderScript}
  <script>if ("serviceWorker" in navigator) navigator.serviceWorker.register("./service-worker.js").catch(() => {});</script>
</body>
</html>`;
}

interface ManifestOptions {
  title: string;
  themeColor: string;
  orientation: string;
  hasIcon: boolean;
}

function webManifest(opts: ManifestOptions): string {
  const orient = opts.orientation === "portrait" ? "portrait" : opts.orientation === "landscape" ? "landscape" : "any";
  const manifest: Record<string, any> = {
    name: opts.title,
    short_name: opts.title.slice(0, 24),
    start_url: "./index.html",
    display: "standalone",
    orientation: orient,
    background_color: opts.themeColor,
    theme_color: opts.themeColor,
  };
  if (opts.hasIcon) {
    manifest.icons = [
      { src: "./app-icon.png", sizes: "512x512", type: "image/png", purpose: "any maskable" },
    ];
  }
  return JSON.stringify(manifest, null, 2);
}

export function serviceWorker(hasIcon: boolean, hasSplash: boolean, hasEmbeddedRuntime: boolean): string {
  const extraFiles: string[] = [];
  if (hasIcon) extraFiles.push("./app-icon.png");
  if (hasSplash) extraFiles.push("./splash.png");
  // Only cache the runtime if it is embedded (offline mode).
  const runtimeFile = hasEmbeddedRuntime ? '"./game-runtime.js", ' : "";
  // Box2D C++ WASM physics engine ships with the embedded offline runtime
  // (physicsWorld.ts loads it via a relative script tag from ./wasm/).
  const box2dFiles = hasEmbeddedRuntime
    ? ', "./wasm/Box2D.js", "./wasm/Box2D.simd.js", "./wasm/Box2D.wasm", "./wasm/Box2D.simd.wasm"'
    : "";
  const files = `["./", "./index.html", "./game-package.js", ${runtimeFile}"./capacitor-stubs.js", "./manifest.webmanifest"${box2dFiles}${extraFiles.map(f => `, "${f}"`).join("")}]`;
  return `const CACHE = "applet-game-v1";
const FILES = ${files};
self.addEventListener("install", (event) => event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (event) => event.respondWith(caches.match(event.request).then((cached) => cached || fetch(event.request))));
`;
}

/**
 * Capacitor plugin stubs for web export.
 *
 * When a game is exported as a standalone HTML zip, there is no Capacitor
 * runtime. If the game's scripts call Capacitor plugins (e.g., fullscreen,
 * filesystem, share), they would crash. This script provides safe no-op
 * stubs so those calls silently succeed in the browser.
 *
 * These stubs are ONLY needed in the web export — in an APK, the real
 * Capacitor plugins are loaded by the native runtime.
 */
export function capacitorStubs(): string {
  return `// Capacitor plugin stubs for web export.
// These no-ops prevent crashes when game scripts reference Capacitor APIs
// that only exist in the native Android/iOS runtime (APK).
// In a browser, all native functionality gracefully degrades to web equivalents.
(function() {
  if (typeof window !== "undefined" && !window.Capacitor) {
    window.Capacitor = {
      isNative: false,
      isNativePlatform: function() { return false; },
      getPlatform: function() { return "web"; },
      addEventListener: function() {},
      removeEventListener: function() {},
    };
  }
  // Stub common Capacitor plugins that games might reference.
  if (typeof window !== "undefined") {
    window.Capacitor.Plugins = window.Capacitor.Plugins || {};
    // FullscreenPlugin — no-op in browser (browser has its own Fullscreen API).
    window.Capacitor.Plugins.Fullscreen = {
      isSupported: function() { return false; },
      enter: function() { return Promise.resolve(); },
      exit: function() { return Promise.resolve(); },
    };
    // Filesystem — no-op in browser (exported games don't have filesystem access).
    window.Capacitor.Plugins.Filesystem = {
      writeFile: function() { return Promise.resolve(); },
      readFile: function() { return Promise.resolve({ data: "" }); },
      deleteFile: function() { return Promise.resolve(); },
      getUri: function() { return Promise.resolve({ uri: "" }); },
    };
    // Share — no-op in browser (no native share sheet).
    window.Capacitor.Plugins.Share = {
      share: function() { return Promise.resolve(); },
    };
    // Browser — no-op in browser (no Chrome Custom Tab; just use window.open).
    window.Capacitor.Plugins.Browser = {
      open: function(opts) { if (opts && opts.url) window.open(opts.url, "_blank"); return Promise.resolve(); },
      close: function() { return Promise.resolve(); },
      prefetch: function() { return Promise.resolve(); },
    };
    // AdMob — REAL only inside the APK (android-template AdMobPlugin.java +
    // Google Mobile Ads SDK). On the web this stub is a fail-closed no-op:
    // the runtime ad bridge (adBridge.ts) only reports has_ads() = true when
    // a native plugin answers, so web games never "show" fake ads here.
    window.Capacitor.Plugins.AdMob = {
      initialize: function() { return Promise.resolve({ initialized: false }); },
      showBanner: function() { return Promise.resolve({ shown: false }); },
      hideBanner: function() { return Promise.resolve(); },
      prepareInterstitial: function() { return Promise.resolve({ loading: false }); },
      showInterstitial: function() { return Promise.resolve({ shown: false }); },
      addListener: function() { return Promise.resolve({ remove: function() {} }); },
      removeAllListeners: function() { return Promise.resolve(); },
    };
  }
})();
`;
}

/**
 * run-game.py — ships inside every web export ZIP.
 *
 * THE EASY TESTER (user request): double-click it on Windows (or
 * `python3 run-game.py` on macOS/Linux) and it serves the export folder on
 * http://localhost:8000 and opens the browser automatically — exactly how
 * itch.io / CrazyGames host games (real HTTP origin, no file:// restrictions).
 *
 * Zero packages needed: uses Flask when installed, otherwise Python's
 * built-in http.server. NOT included in APK builds — an APK's WebView serves
 * its own www/ assets, so Python is irrelevant there (user's concept, which
 * is correct).
 */
export function pythonGameServer(): string {
  return `#!/usr/bin/env python3
# Sweet game server - the EASY way to test your exported game.
# Double-click this file (Windows) or run:  python3 run-game.py
#
# What it does:
#   1. Serves THIS folder (the one with index.html) on http://localhost:8000
#   2. Opens your default browser at that address automatically
#
# Why this exists: when index.html is opened via file:// (double-click),
# browsers restrict what the game may load. A real web server (what itch.io
# and CrazyGames use) has no such restrictions. These files are IDENTICAL to
# what you upload to a host or convert into an APK - this script is only a
# local testing convenience and is NOT used in an APK (the APK serves its
# own files inside the Android WebView).
#
# Requirements: Python 3.7+ - no packages needed.
# Uses Flask if it is installed, otherwise Python's built-in web server.

import os
import socket
import sys
import threading
import webbrowser

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_PORT = 8000


def find_web_root():
    """Auto-find the folder containing index.html — this folder first, then
    www/ (APK source packages keep the game inside www/), then any single
    subfolder with an index.html. Saves users from 404 walls when they run
    this file from the wrong folder."""
    candidates = [HERE, os.path.join(HERE, "www")]
    try:
        for name in sorted(os.listdir(HERE)):
            path = os.path.join(HERE, name)
            if os.path.isdir(path) and os.path.exists(os.path.join(path, "index.html")):
                candidates.append(path)
    except OSError:
        pass
    for folder in candidates:
        if os.path.exists(os.path.join(folder, "index.html")):
            return folder
    return None

MIME = {
    ".wasm": "application/wasm",
    ".js": "text/javascript",
    ".mjs": "text/javascript",
    ".css": "text/css",
    ".html": "text/html; charset=utf-8",
    ".json": "application/json",
    ".webmanifest": "application/manifest+json",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".svg": "image/svg+xml",
    ".webp": "image/webp",
    ".ico": "image/x-icon",
    ".mp3": "audio/mpeg",
    ".ogg": "audio/ogg",
    ".wav": "audio/wav",
    ".m4a": "audio/mp4",
    ".mp4": "video/mp4",
    ".webm": "video/webm",
    ".ttf": "font/ttf",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".txt": "text/plain; charset=utf-8",
}


def pick_port(start):
    """If the default port is taken, try the next 20 ports."""
    for port in range(start, start + 20):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
            try:
                probe.bind(("127.0.0.1", port))
                return port
            except OSError:
                continue
    return start


def open_browser_soon(address):
    threading.Timer(0.8, lambda: webbrowser.open(address)).start()


def run_flask(port, address, root):
    from flask import Flask, send_from_directory

    app = Flask(__name__, static_folder=None)

    @app.route("/")
    @app.route("/<path:relpath>")
    def serve(relpath="index.html"):
        # SECURITY: traversal guard. startswith(root) SAJA adalah lubang —
        # "/game2/..".startswith("/game") ialah True (sibling prefix). Guna
        # commonpath + realpath supaya symlink/..  tak boleh keluar dari root.
        full = os.path.realpath(os.path.normpath(os.path.join(root, relpath)))
        root_real = os.path.realpath(root)
        if os.path.commonpath([root_real, full]) != root_real:
            return "Forbidden", 403
        if os.path.isdir(full):
            relpath = relpath.rstrip("/") + "/index.html"
        ext = os.path.splitext(relpath)[1].lower()
        response = send_from_directory(root, relpath, mimetype=MIME.get(ext))
        response.headers["Cache-Control"] = "no-cache"
        return response

    print("[Sweet] Flask server running at " + address)
    open_browser_soon(address)
    app.run(host="127.0.0.1", port=port, debug=False, use_reloader=False)


def run_builtin(port, address, root):
    from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

    class GameHandler(SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=root, **kwargs)

        def end_headers(self):
            self.send_header("Cache-Control", "no-cache")
            super().end_headers()

        def guess_type(self, path):
            ext = os.path.splitext(path)[1].lower()
            if ext in MIME:
                return MIME[ext]
            return super().guess_type(path)

    print("[Sweet] Built-in Python server running at " + address)
    print("[Sweet] Tip: 'pip install flask' upgrades the server. Optional.")
    open_browser_soon(address)
    ThreadingHTTPServer(("127.0.0.1", port), GameHandler).serve_forever()


if __name__ == "__main__":
    root = find_web_root()
    if root is None:
        print("[Sweet] ERROR: index.html was not found here, in ./www/,")
        print("[Sweet] or in any subfolder of:")
        print("[Sweet]   " + HERE)
        print("[Sweet] Extract the WHOLE zip first and keep run-game.py")
        print("[Sweet] inside it (or directly next to the www/ folder),")
        print("[Sweet] then run this again.")
        try:
            input("[Sweet] Press Enter to close...")
        except EOFError:
            pass
        sys.exit(1)
    port = pick_port(DEFAULT_PORT)
    if len(sys.argv) > 1 and sys.argv[1].isdigit():
        port = int(sys.argv[1])
    url = "http://localhost:" + str(port) + "/"
    print("[Sweet] Serving folder: " + root)
    try:
        try:
            import flask  # noqa: F401
            run_flask(port, url, root)
        except ImportError:
            run_builtin(port, url, root)
    except KeyboardInterrupt:
        print()
        print("[Sweet] Server stopped. You can close this window.")
`;
}

export interface ClientWebExport {
  blob: Blob;
  filename: string;
}

/**
 * Build a self-contained static web ZIP from a project, entirely in the browser.
 *
 * @param project The game project to export.
 * @param options Build options:
 *   - `runtimeUrl`: relative URL of the pre-bundled `public/export-runtime.js`
 *     (used to fetch the runtime script for OFFLINE embedding).
 *   - `runtimeOrigin`: if set, the build is in LIVE mode — index.html fetches
 *     the LATEST runtime from `${runtimeOrigin}/export-runtime.js` on every
 *     load (no embedding). Auto-update pattern. Pass null/undefined for
 *     OFFLINE mode (runtime embedded inline — required for APK export).
 *
 * Default is LIVE mode with `runtimeOrigin = ""` (origin-relative, so the
 * exported build fetches from the SAME origin that hosts the index.html).
 */
export async function buildClientWebExport(
  project: any,
  options: {
    runtimeUrl?: string;
    runtimeOrigin?: string | null;
  } = {},
): Promise<ClientWebExport> {
  // ONE ENGINE (PHASE-2): the export ships the SAME runtime-core engine the
  // editor and /play use (Box2D C++ WASM physics included). The separate
  // C++/WASM runner option (standalone-cpp) was removed — its physics was
  // never migrated and keeping it meant maintaining a second engine.
  // ANTI-STALE KERNEL: default runtimeUrl ialah API route yang mengesan
  // snapshot lapuk dan rebuild sebelum hidangkan (lihat
  // /api/export-runtime.js/route.ts). "./export-runtime.js" statik masih
  // boleh dipaksa melalui options.runtimeUrl.
  const runtimeUrl = options.runtimeUrl ?? "/api/export-runtime.js";
  // DEFAULT = OFFLINE (runtime + Box2D WASM embedded in the ZIP). The export
  // MUST run when the user double-clicks index.html straight from disk:
  // file:// blocks fetch(), so the old live-fetch default booted to a dead
  // black screen with no way to tell what failed. LIVE mode (pass a string
  // runtimeOrigin) stays opt-in for hosted auto-update builds.
  const runtimeOrigin = options.runtimeOrigin === undefined ? null : options.runtimeOrigin;
  const liveMode = runtimeOrigin !== null;

  const result = buildGamePackage(project);
  if (!result.ready) {
    const blockers = result.issues.filter((issue) => issue.severity === "error");
    throw new Error(`Export preflight failed: ${blockers.map((issue) => issue.message).join("; ") || "validation errors"}`);
  }

  let runtimeScript: string | null = null;
  if (!liveMode) {
    const response = await fetch(runtimeUrl, { cache: "no-store" });
    if (!response.ok) {
      throw new Error("Runtime was not found. Run `npm run build` (which builds export-runtime.js) first.");
    }
    runtimeScript = await response.text();
  }

  // Box2D C++ WASM physics engine files (public/wasm) — the embedded offline
  // runtime loads them via a relative script tag (./wasm/...). Without
  // these, exported games have no rigid-body physics. The two .wasm binaries
  // are ALSO embedded as base64 into index.html (embeddedWasm) so physics
  // keeps working when the game is opened via file:// — see physicsWorld.ts.
  const box2dFiles = new Map<string, ArrayBuffer>();
  const embeddedWasm: Record<string, string> = {};
  const embeddedBox2DJs: Record<string, string> = {};
  if (!liveMode) {
    const wasmBase = new URL("/wasm/", document.baseURI);
    for (const file of ["Box2D.js", "Box2D.simd.js", "Box2D.wasm", "Box2D.simd.wasm"]) {
      try {
        const response = await fetch(new URL(file, wasmBase), { cache: "no-store" });
        if (response.ok) {
          const buf = await response.arrayBuffer();
          box2dFiles.set(file, buf);
          if (file.endsWith(".wasm")) embeddedWasm[file] = arrayBufferToBase64(buf);
          else embeddedBox2DJs[file] = new TextDecoder().decode(buf);
        }
        else console.warn(`[export] Box2D asset ${file} not found (${response.status}) — exported game will fall back to origin /wasm/`);
      } catch {
        console.warn(`[export] Box2D asset ${file} fetch failed — exported game will fall back to origin /wasm/`);
      }
    }
  }

  const projectData = result.package.project;
  const gs = projectData.gameSettings || {};
  const title = String(gs.appName || projectData.name || "Applet Game");
  const themeColor = String(gs.themeColor || "#1e1e1e");
  const orientation = resolveProjectResolutionMode(projectData);
  const displayMode = String(gs.displayMode || "cover");
  const appIcon = gs.appIcon; // base64 data URL
  const splashScreen = gs.splashScreen; // base64 data URL
  const hasIcon = !!appIcon;
  const hasSplash = !!splashScreen;

  // FIX ICON 4× (user: "sumpah icon tak sama"): export dulu tulis bytes
  // WebP (compressImage output) ke fail bernama app-icon.png → penukar APK
  // menolaknya (bukan PNG magic) → APK sentiasa guna default icon. Sekarang
  // icon di-RE-ENCODE ke PNG SEBENAR (canvas) sebelum ditulis.
  const appIconPng = appIcon ? await dataUrlToPngDataUrl(appIcon) : null;
  const iconToWrite = appIconPng || appIcon;

  const zip = new JSZip();
  // OFFLINE mode inlines EVERYTHING into index.html (runtime, stubs, game
  // package, Box2D UMD + wasm) — the file boots alone, even if it is the only
  // file the user kept: double-click, preview-from-ZIP, WhatsApp, Android
  // content://, anything. The external files remain in the ZIP for hosting.
  // FIX (CRITICAL): Escape </script> in JSON to prevent premature tag closing.
  // JSON.stringify does NOT escape </ sequence — if any string value contains
  // "</script>", the browser would close the <script> tag and break the HTML.
  // Replacing </ with <\/ is the standard safe-embed-in-HTML technique.
  const safeJson = stringifyGamePackage(result.package).replace(/<\//g, "<\\/");
  zip.file("index.html", buildStandaloneIndexHtml({
    title, themeColor, orientation, displayMode, hasIcon,
    // Splash Studio (v1.3.0): satu sumber splash untuk export web + APK +
    // Run editor. hasSplash (untuk splash.png dalam service worker) kekal
    // dari splashScreen asal.
    splashBundle: buildSplashBundle(gs),
    runtimeOrigin: liveMode ? runtimeOrigin : undefined,
    embeddedWasm: liveMode ? undefined : embeddedWasm,
    embeddedBox2DJs: liveMode ? undefined : embeddedBox2DJs,
    inlineRuntime: liveMode ? undefined : (runtimeScript ?? "") || undefined,
    inlineStubs: liveMode ? undefined : capacitorStubs(),
    inlinePackage: liveMode ? undefined : `window.__APPLET_GAME_PACKAGE__ = ${safeJson};`,
  }));
  zip.file("manifest.webmanifest", webManifest({ title, themeColor, orientation, hasIcon }));
  zip.file("service-worker.js", serviceWorker(hasIcon, hasSplash, !liveMode));
  zip.file("capacitor-stubs.js", capacitorStubs());
  // Local test server (user request): double-click → serves this folder over
  // HTTP and opens the browser — the CrazyGames/itch.io style of hosting.
  // Only in web exports; APK builds never need Python.
  zip.file("run-game.py", pythonGameServer());
  if (!liveMode && runtimeScript !== null) {
    // Offline mode embeds the runtime (runtime-core kernel + Box2D WASM).
    zip.file("game-runtime.js", runtimeScript);
  }
  for (const [file, bytes] of box2dFiles) {
    zip.file(`wasm/${file}`, bytes);
  }
  // The external game-package.js stays in the ZIP for hosting/static deploys.
  zip.file("game-package.js", `window.__APPLET_GAME_PACKAGE__ = ${safeJson};\n`);

  // Include app icon in the zip for PWA manifest + splash screen.
  if (iconToWrite) {
    // Convert base64 data URL to binary.
    const iconBlob = dataUrlToBlob(iconToWrite);
    if (iconBlob) zip.file("app-icon.png", iconBlob);
  }

  // Include splash screen image in the zip.
  if (splashScreen) {
    const splashBlob = dataUrlToBlob(splashScreen);
    if (splashBlob) zip.file("splash.png", splashBlob);
  }

  // SPLASH NATIVE (v1.4.0, permintaan user: "kernel yang lebih dalam dari
  // JavaScript"): tulis config berstruktur + bitmap ke dalam ZIP supaya
  // penukar APK (convert.py / Vercel) injek assets/splash.json + bitmaps ke
  // APK — MainActivity melukis splash secara NATIVE (bukan JS) sebelum
  // WebView siap. Kos sifar pada game.
  const nativeSplash = buildNativeSplashConfig(gs);
  if (nativeSplash) {
    try {
      // FIX ICON-PARITY: sumber bitmap logo mesti ikut MOD yang dev pilih
      // (resolveSplash: image → splashScreen, icon → appIcon). Dahulu
      // "splashScreen || appIcon" tanpa tengok mod — splashScreen lama yang
      // masih tersimpan buat splash APK mod "icon" papar imej splash, bukan
      // icon app (tak sama dengan pratonton Game Settings).
      // v1.4.5: kedua-dua mod jatuh ke LOGO DEFAULT engine bila dev belum
      // upload apa-apa (selari dengan resolveSplash) — splash-logo.png
      // ditulis dari data URL pemalar, jadi APK native papar logo juga.
      const logoSrc =
        nativeSplash.logo.imageFile === "logo"
          ? nativeSplash.mode === "icon"
            ? (appIcon || splashScreen || DEFAULT_SPLASH_LOGO_DATA_URL)
            : (splashScreen || appIcon || DEFAULT_SPLASH_LOGO_DATA_URL)
          : null;
      const bgSrc = nativeSplash.bg.imageFile === "bg" ? gs.splashBgImage : null;
      const logoPng = logoSrc ? await dataUrlToPngDataUrl(logoSrc) : null;
      const bgPng = bgSrc ? await dataUrlToPngDataUrl(bgSrc) : null;
      // Simpan nama fail sebenar dalam config (penukar decode data URL →
      // assets/splash_logo.png / splash_bg.png).
      const configOut: any = {
        ...nativeSplash,
        bg: { ...nativeSplash.bg, imageFile: bgPng ? "bg" : null },
        logo: { ...nativeSplash.logo, imageFile: logoPng ? "logo" : nativeSplash.logo.imageFile },
      };
      zip.file("splash-config.json", JSON.stringify(configOut));
      // v1.4.5: guna Uint8Array (bukan Blob) — JSZip menerima bytes di
      // semua persekitaran (browser + jsdom/ujian); Blob jsdom gagal.
      if (logoPng) {
        const b = dataUrlToBytes(logoPng);
        if (b) zip.file("splash-logo.png", b);
      }
      if (bgPng) {
        const b = dataUrlToBytes(bgPng);
        if (b) zip.file("splash-bg.png", b);
      }
    } catch (e) {
      console.warn("[export] native splash config failed:", e);
    }
  }

  const modeLabel = liveMode
    ? `Runtime Mode: LIVE (fetches /export-runtime.js from ${runtimeOrigin || "same origin"} on every load — host on a web server)`
    : "Runtime Mode: OFFLINE (runtime + Box2D physics embedded — works straight from disk)";
  zip.file(
    "README.txt",
    `Standalone Web Export
=====================

HOW TO RUN
----------
1. EASIEST — double-click run-game.py (Windows), or run
   "python3 run-game.py" (macOS / Linux). Needs Python 3.7+, NO extra
   packages. A tiny local web server starts and your browser opens the game
   BY ITSELF — the same way itch.io / CrazyGames host games (real web
   origin, zero browser restrictions).
2. Or double-click index.html — the whole engine (runtime, game data, Box2D
   physics) is embedded INSIDE that one file, so it works even completely
   alone. If your browser still restricts something, use method 1.
3. To publish online: upload EVERY file in this folder to any static host
   (GitHub Pages, Netlify, itch.io, or locally: npx serve) and open the URL.

IF THE SCREEN STAYS DARK
------------------------
This build shows a red error panel with the reason instead of failing
silently. Follow the instructions in the panel. Most common causes:
- OLD DOWNLOAD — while loading, a fresh export shows
  "Sweet ${EXPORT_BUILD}" at the bottom-left and prints the same
  stamp to the browser console (F12). No stamp = you are on an old file:
  re-export and use the new ZIP.
- An old browser without WebAssembly — update the browser.
- The file got truncated while copying — re-download / re-copy it.

MAKING A ZIP ON ANDROID (for the APK converter)
-----------------------------------------------
The converter looks for a folder containing index.html. The easiest path
is to use the ORIGINAL export ZIP file (it is already correct). If you
must re-zip manually (e.g. the download was renamed without .zip):
1. Extract the export folder fully.
2. Select the WHOLE folder — or ALL files INSIDE it — including
   index.html, then use Compress/Zip.
3. Do NOT select only some files (missing index.html or game files
   breaks the game inside the APK), and do NOT rename files.

${modeLabel}

Game: ${title}
Package: ${gs.packageName || "(not set)"}
Version: ${gs.version || "1.0.0"}
Export template: ${EXPORT_BUILD}
Orientation: ${orientation}
Display Mode: ${displayMode}
Theme Color: ${themeColor}
Exported: ${result.package.exportedAt}

Preflight warnings:
${result.issues.filter((issue) => issue.severity === "warning").map((issue) => `- ${issue.code}: ${issue.message}`).join("\n") || "- none"}

Notes:
- The export runs the SAME shared engine as the editor and /play (runtime-core
  kernel + Box2D C++ WASM physics). One engine, zero drift.
- capacitor-stubs.js provides no-op stubs for native plugins (Fullscreen, Filesystem, Share).
  These plugins only work in APK builds; in the browser they gracefully degrade.
- Game settings (orientation, displayMode, themeColor) are baked into index.html.
- App icon is included as app-icon.png if set in Game Settings.
`,
  );

  const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 9 } });
  return { blob, filename: `${safeFileStem(title)}-web.zip` };
}

/**
 * Convert a base64 data URL to a Blob.
 * Returns null if the URL is not a valid data URL.
 */
export function dataUrlToBytes(dataUrl: string): Uint8Array | null {
  try {
    const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (!match) return null;
    const base64 = match[2];
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

export function dataUrlToBlob(dataUrl: string): Blob | null {
  try {
    const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (!match) return null;
    const bytes = dataUrlToBytes(dataUrl);
    if (!bytes) return null;
    return new Blob([bytes], { type: match[1] });
  } catch {
    return null;
  }
}

/**
 * Re-encode ANY image data URL (PNG/WebP/JPEG) into a TRUE PNG data URL.
 *
 * WHY THIS EXISTS (ICON BUG, laporan 4×): compressImage menyimpan icon
 * sebagai WebP bila imej tanpa telus — export lama menulis bytes WebP ke
 * fail bernama app-icon.png, penukar APK menolaknya (bukan PNG magic) dan
 * APK sentiasa membawa default icon. Re-encode canvas menjamin bytes PNG
 * sebenar untuk app-icon.png, splash-logo.png dan splash-bg.png.
 * Returns null bila canvas tak tersedia / imej gagal load — pemanggil
 * fallback ke data URL asal.
 */
export function dataUrlToPngDataUrl(dataUrl: string): Promise<string | null> {
  return new Promise((resolve) => {
    // Sudah PNG? Teruskan — tiada kerja tambahan.
    if (/^data:image\/png;base64,/.test(dataUrl)) {
      resolve(dataUrl);
      return;
    }
    try {
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = img.naturalWidth || img.width;
          canvas.height = img.naturalHeight || img.height;
          if (!canvas.width || !canvas.height) {
            resolve(null);
            return;
          }
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.drawImage(img, 0, 0);
          resolve(canvas.toDataURL("image/png"));
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = dataUrl;
    } catch {
      resolve(null);
    }
  });
}
