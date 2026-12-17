"use client";

import React, { useCallback, useEffect, useState } from "react";
import GameEngineUI from "./components/GameEngineUI";
import { ProjectHome } from "./components/home/ProjectHome";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { ExportLoadingPopup } from "./components/panels/ExportLoadingPopup";
import { PlayExportOverlay, closePlayExportSession } from "./components/PlayExportOverlay";
import { TeamworkUrlHandler } from "./components/teamwork";
import { COLLAB_ENABLED } from "@/lib/featureFlags";
import {
  deleteProjectDB,
  getProjects,
  saveProjectBackupDB,
  saveProjectDB,
} from "./lib/db";
import { migrateProjectData } from "@/lib/projectSchema";
import { normalizeGameSettings } from "./components/game-settings/types";
import { parseGamePackage } from "@/lib/gamePackage";
import { buildGamePackageZip, parseGamePackageZip, detectPackageFormat } from "@/lib/gamePackageZip";
import { saveBlob, getPlayPlayerUrl } from "@/lib/capacitor";
import JSZip from "jszip";
// NOTE: buildClientWebExport is no longer imported — the broken web export
// system has been removed. "Export Game" now produces a complete APK source
// package with Capacitor + Android plugin + Game Settings data.
import { arrayBufferToBase64, buildStandaloneIndexHtml, pythonGameServer, capacitorStubs, EXPORT_BUILD, dataUrlToBlob } from "@/lib/webExportClient";
import { resolveExportOrientationLock } from "@/lib/gameResolution";
import { buildAndroidOverrideFiles } from "@/lib/android/javaTemplates";
import { buildMipmapIcons, toPngDataUrl } from "@/lib/appIconResizer";
import { APP_VERSION } from "@/lib/appVersion";
import { buildSplashBundle } from "@/lib/splashConfig";
import {
  sanitizeAppName,
  sanitizePackageName,
  sanitizeVersion,
  sanitizeVersionCode,
  sanitizeHexColor,
  sanitizeAdmobId,
  sanitizeOrientationLock,
  shellSingleQuote,
  tsStringLiteral,
} from "@/lib/android/sanitizeExport";
import { useConnectionState, useAccessMode } from "@/lib/teamwork/hooks";
import { publishGame, saveLocalPublishedMeta, type PublishMeta } from "@/lib/publishStorage";
import type { PublishMetaInput } from "./components/home/PublishProjectModal";

function makeProjectId() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/** Persist a schema-normalized project, keeping a restore point before migration. */
async function normalizeAndPersistProject(project: any) {
  const migration = migrateProjectData(project);
  const normalized = migration.project;
  if (migration.changed) {
    try {
      await saveProjectBackupDB(project, `Schema migration → v${normalized.schemaVersion}`);
    } catch (backupError) {
      // A blocked backup store should never prevent access to the project.
      console.warn("Failed to save migration backup", backupError);
    }
    await saveProjectDB(normalized);
    if (migration.notes.length) console.info("[project migration]", migration.notes);
  }
  return normalized;
}

/** Simple, fixed toast shown when a locked host action is attempted. */
function HostLockToast({ message }: { message: string }) {
  return (
    <div className="fixed top-3 left-1/2 -translate-x-1/2 z-[100] px-4 py-2 rounded bg-[#3a2a10] border border-[#8a6a20] text-[#f0c060] text-[12px] font-semibold shadow-xl max-w-[90vw] text-center">
      {message}
    </div>
  );
}

/**
 * Real local-project home. The homepage is always the first scene — no
 * auto-created demo projects, no auto-open, no fake data. Only real
 * user-created projects are shown.
 */
export default function App() {
  const [projects, setProjects] = useState<any[]>([]);
  const [currentProject, setCurrentProject] = useState<any | null>(null);
  // FIX (LOADING POPUP): Track export operations so we can show a minimal
  // loading popup. Two separate states for the two export buttons so the
  // popup text matches the operation in progress.
  const [exportingPackage, setExportingPackage] = useState(false);
  const [exportingWeb, setExportingWeb] = useState(false);
  const [loading, setLoading] = useState(true);

  // FIX (HOOKS VIOLATION): This useState MUST be before the `if (loading) return`
  // early return below. Previously it was declared at line ~257 (AFTER the early
  // return), which caused "Rendered more hooks than during the previous render"
  // because the first render (loading=true) skipped it but the second render
  // (loading=false) called it → different hook count → React crash.
  // PLAY-IN-EDITOR: run the export web zip inline in an iframe preview,
  // so the user can verify the export works before deploying it.
  const [playingExportSrc, setPlayingExportSrc] = useState<string | null>(null);

  const connectionState = useConnectionState();
  const accessMode = useAccessMode();

  // HOST LOCK: while the local user is hosting a room, they're locked to the
  // current project — they can't open/run another project or exit to the
  // homepage until they stop hosting (Leave room in the editor). Simple
  // English notice, auto-dismissed.
  const isHosting = connectionState === "connected" && accessMode === "host";
  const [hostLockNotice, setHostLockNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!hostLockNotice) return;
    const t = setTimeout(() => setHostLockNotice(null), 3500);
    return () => clearTimeout(t);
  }, [hostLockNotice]);

  // FIX (ANDROID BACK EXITS APP DURING PLAY): register the @capacitor/app
  // backButton listener ONCE at the app root. Without it, Capacitor 8's
  // empty OnBackPressedDispatcher fallback finishes the Activity — pressing
  // Android back during a "Play like export" session killed the whole app.
  // With it: back during Play → exit Play (see PlayExportOverlay consumer),
  // back at root → exit app, otherwise → WebView history back. No-op on web.
  useEffect(() => {
    let cancelled = false;
    import("@/lib/backButton")
      .then((m) => { if (!cancelled) return m.initAndroidBackButton(); })
      .catch((err) => console.warn("[backButton] init failed:", err));
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let active = true;
    if (connectionState === "connected" && accessMode === "client" && !currentProject) {
      // Auto-enter editor for clients when successfully connected to a room.
      // Defer the state transition so this effect doesn't synchronously cause
      // a cascading render; the functional update also protects newer state.
      const placeholder = {
        id: "collaboration_client_project",
        name: "Shared Room Project",
        scenes: [{ id: "scene_1", name: "scene 1", objects: [], variables: [] }],
        assets: [],
        fonts: [],
        drawAssets: [],
        animationClips: [],
        gameSettings: normalizeGameSettings(undefined),
        isCollabPlaceholder: true,
      };
      queueMicrotask(() => {
        if (active) setCurrentProject((current) => current ?? placeholder);
      });
    } else if (connectionState !== "connected" && currentProject?.isCollabPlaceholder) {
      // Auto-exit editor if disconnected from room.
      queueMicrotask(() => {
        if (active) {
          setCurrentProject((current) => current?.isCollabPlaceholder ? null : current);
        }
      });
    }
    return () => { active = false; };
  }, [connectionState, accessMode, currentProject]);

  const refreshProjects = useCallback(async () => {
    const stored = await getProjects();
    const normalized = await Promise.all(stored.map((project) => normalizeAndPersistProject(project)));
    normalized.sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
    setProjects(normalized);
    return normalized;
  }, []);

  useEffect(() => {
    let active = true;
    // Defer startup loading so React does not see a synchronous state cascade
    // from inside the effect body.
    queueMicrotask(async () => {
      try {
        await refreshProjects();
        // Homepage is the first scene. No fake projects, no auto-open.
        // The user must explicitly create and open projects.
      } catch (error) {
        console.error("Failed to load projects", error);
        if (active) setProjects([]);
      } finally {
        if (active) setLoading(false);
      }
    });
    return () => { active = false; };
  }, [refreshProjects]);

  const createProject = async (name: string) => {
    const now = Date.now();
    const project = migrateProjectData({
      id: makeProjectId(),
      name,
      size: 0,
      createdAt: now,
      updatedAt: now,
      scenes: [{ id: "scene_1", name: "scene 1", objects: [], variables: [] }],
      assets: [],
      joysticks: [],
      gameSettings: normalizeGameSettings(undefined),
    }).project;
    project.size = JSON.stringify(project).length;
    await saveProjectDB(project);
    await refreshProjects();
    setCurrentProject(project);
  };

  const openProject = (id: string) => {
    if (isHosting) {
      setHostLockNotice("You're hosting a session. Stop hosting to open another project.");
      return;
    }
    const project = projects.find((entry) => entry.id === id);
    if (project) setCurrentProject(project);
  };

  const renameProject = async (id: string, name: string) => {
    const current = projects.find((entry) => entry.id === id);
    if (!current) throw new Error("Project not found.");
    const next = migrateProjectData({ ...current, name, updatedAt: Date.now() }).project;
    next.size = JSON.stringify(next).length;
    await saveProjectDB(next);
    await refreshProjects();
  };

  const removeProject = async (id: string) => {
    await deleteProjectDB(id);
    await refreshProjects();
  };

  const saveAndReturnHome = async (projectData: any) => {
    if (projectData?.isCollabPlaceholder) {
      const { getCollaborationManager } = await import("@/lib/teamwork");
      await getCollaborationManager().leaveRoom();
      setCurrentProject(null);
      return;
    }
    // HOST LOCK: don't let the host exit the editor while a room is active —
    // they must stop hosting first (this also protects the room's clients).
    if (isHosting) {
      setHostLockNotice("You're hosting a session. Stop hosting before leaving.");
      return;
    }
    const normalized = migrateProjectData(projectData).project;
    normalized.updatedAt = Date.now();
    normalized.size = JSON.stringify(normalized).length;
    await saveProjectDB(normalized);
    await refreshProjects();
    setCurrentProject(null);
  };

  if (loading) return <div className="min-h-screen bg-zinc-950" />;

  const handleExportPackage = async (id: string) => {
    const project = projects.find((p) => p.id === id);
    if (!project) return;
    setExportingPackage(true);
    try {
      // FIX (ZIP EXPORT): Export as .aegame.zip with separated asset files
      // instead of .aegame.json with embedded base64. This:
      //   - Saves ~33% on asset size (no base64 overhead)
      //   - Makes the package inspectable (binary files, not walls of text)
      //   - Reduces peak memory during parse (binary, not 66MB base64 string)
      // Combined with the compression in gamePackageCompress.ts, total zip
      // size is typically 50-60% smaller than the old .aegame.json.
      const { blob, filename } = await buildGamePackageZip(project);
      await saveBlob(blob, filename);
    } catch (error) {
      console.error("Export failed", error);
      alert(`Export failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setExportingPackage(false);
    }
  };

  const handleExportWeb = async (id: string) => {
    const project = projects.find((p) => p.id === id);
    if (!project) return;
    setExportingWeb(true);
    try {
      // EXPORT GAME = complete APK source package.
      // This is NOT for GameHub, NOT for import — it's for devs to convert
      // their game into a real Android APK. The ZIP contains:
      //   1. www/ — the game runtime (index.html + export-runtime.js + game package)
      //   2. capacitor.config.ts — configured with Game Settings (packageName, version, etc.)
      //   3. android/ — the Android project template (manifest, gradle, etc.)
      //   4. README.md — build instructions
      //
      // The game runs standalone (no server needed) using export-runtime.js.
      // Game Settings data (appName, packageName, version, appIcon, orientation,
      // displayMode, themeColor) is injected into capacitor.config.ts + AndroidManifest.xml.
      const gs = project.gameSettings || {};
      // SECURITY: SEMUA nilai user-controlled mesti melalui sanitizer sebelum
      // disuntik ke capacitor.config.ts (TS literal — di-import ts-node oleh
      // `npx cap sync`, jadi suntikan di sini = JS jalan pada mesin developer),
      // build.gradle (Groovy — jalan semasa gradle build) dan AndroidManifest.xml.
      const appName = sanitizeAppName(gs.appName || project.name || "My Game");
      const packageName = sanitizePackageName(gs.packageName || "com.example.mygame");
      const version = sanitizeVersion(gs.version || "1.0.0");
      const versionCode = sanitizeVersionCode(
        version.split('.').reduce((acc, p, i) => acc + parseInt(p || '0') * Math.pow(1000, 2 - i), 0) || 1,
      );
      // FIX (LANDSCAPE/PORTRAIT PARITY): android:screenOrientation must follow
      // the LOGICAL CANVAS mode the user designed in the editor (Engine
      // Settings → Resolution Mode, stored as project.resolutionMode).
      // Previously this read gameSettings.orientation directly, so a portrait
      // game (720×1280 canvas) was exported as a LANDSCAPE-locked APK by
      // default — the phone rotated, and cover-scale cropped the portrait
      // canvas into a tiny horizontal slice that matched nothing in the
      // editor preview. resolveExportOrientationLock honors an explicit
      // Game Settings device lock only when it agrees with the canvas; a
      // conflicting lock (and "auto") falls back to the canvas mode.
      const orientation = sanitizeOrientationLock(resolveExportOrientationLock(project));

      // Build the game package zip first
      const { blob: gameZipBlob } = await buildGamePackageZip(project);

      // Create the full APK source package
      const zip = new JSZip();

      // 1. www/ folder — standalone game runtime
      const wwwFolder = zip.folder("www")!;
      // Read the game package as a JS file that sets window.__APPLET_GAME_PACKAGE__
      const gamePackageArrayBuffer = await gameZipBlob.arrayBuffer();
      // Parse the game package to get the project JSON
      const gameZip = await JSZip.loadAsync(gameZipBlob);
      let packageInline: string | undefined;
      const packageJsonFile = gameZip.file("package.json");
      if (packageJsonFile) {
        const packageJsonText = await packageJsonFile.async("string");
        // Inline the game package as a JS file. "</" must be escaped to "<\/"
        // (valid JS string escape) or any "</script>" inside asset data would
        // close the inline <script> tag prematurely.
        packageInline = `window.__APPLET_GAME_PACKAGE__ = ${packageJsonText.replace(/<\//g, "<\\/")};`;
        wwwFolder.file("game-package.js", packageInline);
      }
      // Extract assets from the game zip into www/assets/
      const assetsFolder = gameZip.folder("assets");
      if (assetsFolder) {
        const assetFiles = Object.keys(gameZip.files).filter(f => f.startsWith("assets/"));
        for (const assetPath of assetFiles) {
          const file = gameZip.file(assetPath);
          if (file) {
            const assetData = await file.async("uint8array");
            wwwFolder.file(assetPath, assetData);
          }
        }
      }
      // Fetch the latest export-runtime.js — inlined into index.html AND kept
      // as an external file (hosting parity with the web export).
      // ANTI-STALE KERNEL: fetch melalui /api/export-runtime.js (bukan statik
      // /export-runtime.js) — route itu mengesan snapshot lapuk dan membina
      // semula dengan esbuild sebelum hidangkan. Tanpa ini, export yang
      // dibuat semasa dev membawa parser LAPUK → "bug di APK tapi tak wujud
      // di engine".
      let runtimeText: string | null = null;
      const runtimeResp = await fetch("/api/export-runtime.js");
      if (runtimeResp.ok) {
        runtimeText = await runtimeResp.text();
        wwwFolder.file("game-runtime.js", runtimeText);
      } else {
        console.warn("[export-apk] export-runtime.js not found (" + runtimeResp.status + ") — run the export-runtime build first; the APK would have no engine!");
      }
      // Box2D C++ WASM physics — REQUIRED, or the APK boots with NO physics
      // (dynamic bodies would never fall). The UMD loaders ship beside
      // game-runtime.js (wasm/), and the two .wasm binaries are ALSO embedded
      // as base64 into index.html (window.__BOX2D_WASM_BINARY__) so
      // physicsWorld.ts can hand Emscripten the bytes directly — the WebView
      // never needs to fetch them (same file://-style restriction as a
      // double-clicked index.html).
      const wasmBinaryMap: Record<string, string> = {};
      const embeddedBox2DJs: Record<string, string> = {};
      for (const wasmFile of ["Box2D.js", "Box2D.simd.js", "Box2D.wasm", "Box2D.simd.wasm"]) {
        try {
          const wasmResp = await fetch(`/wasm/${wasmFile}`);
          if (!wasmResp.ok) {
            console.warn(`[export-apk] Box2D asset ${wasmFile} not found (${wasmResp.status})`);
            continue;
          }
          const buf = await wasmResp.arrayBuffer();
          if (wasmFile.endsWith(".wasm")) {
            wasmBinaryMap[wasmFile] = arrayBufferToBase64(buf);
          } else {
            embeddedBox2DJs[wasmFile] = new TextDecoder().decode(buf);
            wwwFolder.file(`wasm/${wasmFile}`, buf);
          }
        } catch {
          console.warn(`[export-apk] Box2D asset ${wasmFile} fetch failed`);
        }
      }
      // index.html — THE ONE TEMPLATE (shared with Export Web). The old
      // hand-duplicated template here silently drifted (no boot status, no
      // version stamp, no touch/fullscreen system) — exactly the "two
      // engines" problem the user kept hitting. Both exports now call
      // buildStandaloneIndexHtml: runtime + package + Box2D UMD inlined,
      // .wasm preloaded as base64, full boot guard, and the same export
      // build stamp. www/index.html boots ALONE (double-click) AND in APK.
      // SPLASH (permintaan user): splash Game Settings kini BERFUNGSI —
      // overlay web inline dalam index.html (jalan sama di APK & web).
      // Dahulu hasSplash:false dengan harapan plugin native Capacitor yang
      // TIDAK dibawa oleh penukar cloud → tiada splash langsung di APK.
      // v1.3.0 Splash Studio: bundle dari lib/splashConfig (SATU SUMBER
      // markup — sama dengan Run editor + pratonton modal Game Settings).
      wwwFolder.file("index.html", buildStandaloneIndexHtml({
        title: appName,
        themeColor: sanitizeHexColor(gs.themeColor || "#1a1a1a"),
        orientation,
        displayMode: String(gs.displayMode || "cover"),
        hasIcon: false,   // native Android launcher icon handles the icon
        splashBundle: buildSplashBundle(gs),
        embeddedWasm: wasmBinaryMap,
        embeddedBox2DJs,
        inlineRuntime: runtimeText || undefined,
        inlineStubs: capacitorStubs(),
        inlinePackage: packageInline,
      }));
      // FIX (ORIENTASI FLIP): tulis manifest.webmanifest ke www/ — dahulu
      // APK export TIADA fail ini, penukar ZIP→APK baca orientation kosong
      // → jatuh ke fullSensor → APK auto-rotate & flip bila fon dit tegak.
      // Sekarang kunci ikut default dev (resolveExportOrientationLock).
      wwwFolder.file("manifest.webmanifest", JSON.stringify({
        name: appName,
        short_name: appName.slice(0, 24),
        start_url: "./index.html",
        display: "standalone",
        orientation: orientation === "portrait" ? "portrait" : "landscape",
        background_color: sanitizeHexColor(gs.themeColor || "#1a1a1a"),
        theme_color: sanitizeHexColor(gs.themeColor || "#1a1a1a"),
        ...(gs.appIcon ? {
          icons: [{ src: "./app-icon.png", sizes: "512x512", type: "image/png", purpose: "any maskable" }],
        } : {}),
      }, null, 2));
      // run-game.py — test the www/ content on a PC BEFORE building the APK:
      // double-click it and the game opens in the browser over local HTTP
      // (CrazyGames/itch.io style). Android ignores this file completely —
      // the APK's WebView serves its own www/ assets, no Python involved.
      wwwFolder.file("run-game.py", pythonGameServer());

      // VERSION STAMP (permintaan user): versi ENGINE di dalam ZIP — user
      // dan penukar ZIP→APK boleh sahkan export ini benar-benar dari
      // engine terkini, bukan tab lama/cache browser.
      const engineBuildDate = new Date().toISOString().slice(0, 10);
      wwwFolder.file("engine-version.txt", `${APP_VERSION} (build ${engineBuildDate})\n`);
      zip.file("engine-version.txt", `${APP_VERSION} (build ${engineBuildDate})\n`);

      // FIX (ICON APK): tulis app-icon.png (base64 data URL dari Game
      // Settings) SEBELAH index.html supaya penukar ZIP→APK (convert.py
      // readIcon / apk-converter meta.ts) membina launcher icon daripada
      // icon sebenar dev. Dahulu tiada fail icon dalam ZIP walaupun dev
      // dah pilih icon — APK sentiasa dapat default icon.
      if (gs.appIcon) {
        try {
          // FIX (ICON WEBP — PUNCA ICON TAK BERTUKAR): Game Settings simpan
          // icon sebagai data URL WebP (canvas compressor modal). dataUrlToBlob
          // menghasilkan blob WebP → app-icon.png berisi bytes RIFF bukan PNG
          // magic → penukar ZIP→APK menolak → APK dapat icon default! Normalkan
          // ke PNG sebenar melalui canvas sebelum ditulis.
          const pngDataUrl = await toPngDataUrl(gs.appIcon);
          const iconBlob = dataUrlToBlob(pngDataUrl || gs.appIcon);
          if (iconBlob) {
            wwwFolder.file("app-icon.png", iconBlob);
            // Salinan di akar ZIP — penukar yang imbas akar (bukan folder
            // game sahaja) juga jumpa.
            zip.file("app-icon.png", iconBlob);
          }
        } catch (iconError) {
          console.warn("[export-apk] app-icon.png gagal ditulis", iconError);
        }
      }

      // 2. capacitor.config.ts — configured with Game Settings (+ REAL AdMob ids)
      // SECURITY: semua nilai disuntik melalui tsStringLiteral (JSON literal —
      // sah dalam TS dan menguruskan escape dengan betul) + AdMob id melalui
      // whitelist format rasmi; themeColor melalui regex hex.
      const admobAppIdCfg = sanitizeAdmobId(gs.admobAppId, "app");
      const admobBannerCfg = sanitizeAdmobId(gs.admobBannerAdUnitId, "unit");
      const admobInterstitialCfg = sanitizeAdmobId(gs.admobInterstitialAdUnitId, "unit");
      const splashColorCfg = sanitizeHexColor(gs.themeColor || "#1a1a1a");
      zip.file("capacitor.config.ts", `import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: ${tsStringLiteral(packageName)},
  appName: ${tsStringLiteral(appName)},
  webDir: 'www',
  android: {
    allowMixedContent: true,
  },
  plugins: {
    SplashScreen: {
      // v1.5.14: 0 — splash sebenar ialah overlay HTML dalam index.html
      // (Splash settings: tempoh/fade ikut dev). Dahulu 2000ms TERTANAM di
      // sini menambah splash kedua yang tak boleh diubah.
      launchShowDuration: 0,
      launchAutoHide: true,
      backgroundColor: ${tsStringLiteral(splashColorCfg)},
    },
    AdMob: {
      appId: ${tsStringLiteral(admobAppIdCfg)},
      bannerAdUnitId: ${tsStringLiteral(admobBannerCfg)},
      interstitialAdUnitId: ${tsStringLiteral(admobInterstitialCfg)},
    },
  },
};

export default config;
`);

      // 3. android-override/ — REAL native Android files (same sources as
      // android-template/, generated by buildAndroidOverrideFiles):
      //   - AndroidManifest.xml with orientation lock + AdMob APPLICATION_ID
      //   - app/build.gradle with play-services-ads (REAL Google AdMob SDK)
      //   - MainActivity.java (fullscreen/cutout fixes) + AdMobPlugin.java
      //     (banner + interstitial) stamped with the user's package
      //   - proguard-rules.pro keeping AdMob + Capacitor classes
      // The user copies android-override/ over the generated android/ after
      // `npx cap add android` (see README below).
      const overrideFiles = buildAndroidOverrideFiles({
        appName,
        packageName,
        orientation,
        version,
        versionCode,
        admobAppId: String(gs.admobAppId || ""),
        admobBannerAdUnitId: String(gs.admobBannerAdUnitId || ""),
        admobInterstitialAdUnitId: String(gs.admobInterstitialAdUnitId || ""),
      });
      const androidOverrideFolder = zip.folder("android-override")!;
      for (const [relPath, content] of Object.entries(overrideFiles)) {
        androidOverrideFolder.file(relPath, content);
      }
      // FIX (ICON TANAM TERUS KE FAIL ANDROID): jana set mipmap ic_launcher
      // daripada icon Game Settings dan tanam DALAM android-override/.
      // Bila dev merge (cp -r android-override/. android/) — atau penukar
      // ZIP→APK baca folder ini — launcher phone terus guna icon dev,
      // bukan icon default Capacitor. AndroidManifest template rujuk
      // @mipmap/ic_launcher + @mipmap/ic_launcher_round, jadi nama fail
      // mesti sama persis supaya override berkesan.
      if (gs.appIcon) {
        try {
          const mipmaps = await buildMipmapIcons(gs.appIcon);
          for (const m of mipmaps) {
            androidOverrideFolder.file(m.relPath, m.blob);
          }
        } catch (iconError) {
          console.warn("[export-apk] mipmap icon gagal dijana", iconError);
        }
      }

      // 4. README.md — build instructions
      const admobConfigured = !!String(gs.admobAppId || "").trim();
      zip.file("README.md", `# ${appName}

Complete Android APK source package generated by Sweet / Applet Engine —
with a REAL Google AdMob integration (banner + interstitial via the official
Google Mobile Ads SDK).

## Game Settings
- Engine: ${APP_VERSION} (build ${engineBuildDate})
- App Name: ${appName}
- Package: ${packageName}
- Version: ${version} (versionCode ${versionCode})
- Orientation: ${orientation}
- Display Mode: ${gs.displayMode || 'cover'}
- AdMob: ${admobConfigured ? String(gs.admobAppId).trim() : 'not configured — the APK serves Google TEST ads until you set Game Settings → AdMob'}

## Build Instructions

### Prerequisites
- Node.js 18+
- Android Studio
- JDK 17

### Steps

1. Install Capacitor:
   \`\`\`bash
   npm install @capacitor/cli @capacitor/core @capacitor/android
   \`\`\`

2. Generate the native project and apply the engine overrides:
   \`\`\`bash
   npx cap init ${shellSingleQuote(appName)} ${shellSingleQuote(packageName)} --web-dir=www
   npx cap add android
   npx cap copy android
   # REAL AdMob + fullscreen fixes + orientation lock:
   cp -r android-override/. android/
   \`\`\`
   (Windows: open the android-override folder and copy its contents over
   android/, replacing files when asked.)

   android-override/ contains the REAL native plugin code:
   - app/src/main/java/.../MainActivity.java — immersive fullscreen + cutout fixes
   - app/src/main/java/com/applet/engine/AdMobPlugin.java — REAL AdMob
     (banner + interstitial, official com.google.android.gms:play-services-ads)
   - AndroidManifest.xml — orientation lock + AdMob APPLICATION_ID meta-data
   - app/build.gradle — play-services-ads dependency + versionCode
   - app/proguard-rules.pro — keeps AdMob classes in release builds

3. Open in Android Studio:
   \`\`\`bash
   npx cap open android
   \`\`\`

4. Build APK:
   - In Android Studio: Build → Build APK
   - Or command line: \`cd android && ./gradlew assembleDebug\` (or assembleRelease)

### AdMob — going live
- Set your real IDs in the editor (Game Settings → AdMob) BEFORE exporting:
  App ID + Banner / Interstitial unit IDs from https://admob.google.com.
- Unset unit IDs fall back to Google's official TEST units, so the build
  always works and shows policy-compliant test ads.
- In your game scripts: \`if has_ads(): ...\` and \`play_ad("interstitial")\`
  light up automatically inside the APK.

## Files
- \`www/\` — Game runtime (HTML + JS + assets)
- \`capacitor.config.ts\` — Capacitor configuration (from Game Settings)
- \`android-override/\` — REAL Android plugin files (copy over android/)

## Runtime
The game runs standalone using the export-runtime.js engine. No server needed.
The game package (game-package.js) contains all game data + assets.

## Test on PC first (no tools needed)
Double-click www/run-game.py (needs Python 3, NO extra packages) — a tiny
local web server starts and your browser opens the game BY ITSELF. The www/
files are EXACTLY what gets packed into the APK, so if it runs here it runs
on Android. While loading, a fresh build shows "Sweet ${EXPORT_BUILD}"
bottom-left and in the browser console (F12) — no stamp = old download.
Android ignores run-game.py completely (the APK WebView serves its own
assets — Python is only a PC testing convenience).
`);

      // Generate the ZIP
      const zipBlob = await zip.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 9 } });
      const filename = `${appName.replace(/[^a-zA-Z0-9]/g, '_')}-apk-source-v${version}.zip`;
      await saveBlob(zipBlob, filename);
    } catch (error) {
      console.error("Export Game failed", error);
      alert(`Export Game failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setExportingWeb(false);
    }
  };

  // PLAY-IN-EDITOR (REWRITTEN): Instead of building a standalone HTML blob
  // with the broken export-runtime.js, we now use the EXACT SAME system as
  // GameHub Play: open the project in GameEngineApp with playOnly=true.
  // This is 1:1 with the editor — same runtime, same code path, no divergence.
  // For LOCAL projects (not published), we pass the project data directly
  // via a blob URL + sessionStorage, so no internet is needed.
  // The overlay has NO exit button — the user exits with ESC (desktop) or
  // the Android back button.
  const handlePlayExportInEditor = async (id: string) => {
    const project = projects.find((p) => p.id === id);
    if (!project) return;
    setExportingWeb(true);
    try {
      // Build the game package zip (same as Export Package) so the /play
      // route can load it. We create a blob URL and pass it via URL parameter.
      const { blob } = await buildGamePackageZip(project);
      const blobUrl = URL.createObjectURL(blob);
      // Store the blob URL in sessionStorage so /play route can read it.
      // This avoids needing the storage server for local project play.
      sessionStorage.setItem('applet:local-play-blob', blobUrl);
      sessionStorage.setItem('applet:local-play-title', project.name || 'Local Game');
      // Open the player in a new overlay iframe. FIX (PLAY LIKE EXPORT IN
      // APK): use the platform-aware player URL — in the Capacitor APK,
      // "/play" is hijacked by html5mode and serves the editor's index.html;
      // "play.html" addresses the real exported file. Works offline.
      setPlayingExportSrc(getPlayPlayerUrl('local=blob'));
    } catch (error) {
      console.error("Play-in-editor failed", error);
      alert(`Play-in-editor failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setExportingWeb(false);
    }
  };

  const closePlayExport = () => {
    // Clean up sessionStorage blob URL.
    closePlayExportSession();
    setPlayingExportSrc(null);
  };

  const handleImportProject = () => {
    // Import project from .aegame.zip OR .aegame.json file.
    //   - .aegame.zip (new): separated binary assets + compressed package.json
    // Format is auto-detected by file extension + MIME type.
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".zip,.json,application/zip,application/json";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        const format = detectPackageFormat(file);
        let projectData: any;

        if (format === "zip") {
          // New .aegame.zip format — extract assets from zip.
          const parsed = await parseGamePackageZip(file);
          if (!parsed.ok) {
            alert(`Import failed: ${parsed.error}`);
            return;
          }
          projectData = parsed.package.project;
        } else if (format === "json") {
          // Legacy .aegame.json format — direct parse.
          const text = await file.text();
          const parsed = parseGamePackage(text);
          if (!parsed.ok) {
            alert(`Import failed: ${parsed.error}`);
            return;
          }
          projectData = parsed.package.project;
        } else {
          alert("Unknown file format. Please select a .aegame.zip or .aegame.json file.");
          return;
        }

        const imported = migrateProjectData({
          ...projectData,
          id: makeProjectId(),
          updatedAt: Date.now(),
        }).project;
        imported.size = JSON.stringify(imported).length;
        await saveProjectDB(imported);
        await refreshProjects();
      } catch (error) {
        console.error("Import failed", error);
        alert(`Import failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    };
    input.click();
  };

  // Publish a project to the C++ cloud storage server.
  // Same as Export Package (buildGamePackageZip) but uploads to the server
  // instead of saving to disk. Updates project.published flag locally.
  // The gameId is the project.id (stable across re-publishes) — so a subsequent
  // "Update" via the 3-dot menu uploads a new version under the same key, and
  // the Applet Engine UI remembers the last published meta in localStorage so
  // the Publish modal can pre-fill fields next time.
  const handlePublishProject = async (
    id: string,
    meta: PublishMetaInput,
    zipBlob: Blob
  ): Promise<void> => {
    const project = projects.find((p) => p.id === id);
    if (!project) {
      throw new Error("Project not found");
    }
    const publishedMeta: PublishMeta = {
      gameId: id,
      title: meta.title,
      tagline: meta.tagline,
      description: meta.description,
      developer: meta.developer,
      version: meta.version,
      headerImage: meta.headerImage,
      heroImage: meta.heroImage,
      screenshots: meta.screenshots,
      tags: meta.tags,
      publishedAt: Date.now(),
    };
    await publishGame(zipBlob, publishedMeta, (_loaded, _total) => {
      // Progress tracked by PublishProjectModal via the publishGame onProgress callback.
      // Note: this top-level handler doesn't expose progress to the modal; the modal
      // builds its own zip via buildGamePackageZip BEFORE calling onPublish, so the
      // upload progress here just gates the resolve/reject.
    });
    // Cache the just-published meta in localStorage so the next time the user
    // opens the Publish modal on this project, the form is pre-filled and the
    // button shows "Update" with an auto-incremented version. The gameId (=
    // project.id) is the stable key — re-publishing replaces the same server
    // object instead of creating duplicates, so media / comments / reviews on
    // the server stay attached to the same id across updates.
    saveLocalPublishedMeta(id, publishedMeta);
    // Mark project as published locally so the UI can show a badge + show
    // "Update" instead of "Publish" in the 3-dot menu.
    try {
      const updated = { ...project, published: true, publishedAt: Date.now() };
      await saveProjectDB(updated as any);
      await refreshProjects();
    } catch (e) {
      console.warn("Failed to update project published flag:", e);
    }
  };

  if (!currentProject) {
    return (
      <ErrorBoundary>
        <ProjectHome
          projects={projects}
          onCreateProject={createProject}
          onOpenProject={openProject}
          onRenameProject={renameProject}
          onDeleteProject={removeProject}
          onExportPackage={handleExportPackage}
          onExportWeb={handleExportWeb}
          onPlayExportInEditor={handlePlayExportInEditor}
          onImportProject={handleImportProject}
          onPublishProject={handlePublishProject}
        />
        {COLLAB_ENABLED && <TeamworkUrlHandler />}
        <ExportLoadingPopup open={exportingPackage} text="Exporting game package..." />
        <ExportLoadingPopup open={exportingWeb} text="Building web export..." />
        {hostLockNotice && <HostLockToast message={hostLockNotice} />}

        {/* PLAY-IN-EDITOR OVERLAY — runs the export build in a sandboxed
            iframe so the user can verify the export works before deploying
            the zip. Mirrors GameHub Play's GamePlayerOverlay but driven by
            playExportSrc instead of the GameHub UI state.
            NO exit button — exit via ESC or Android back (per spec). */}
        {playingExportSrc && (
          <PlayExportOverlay src={playingExportSrc} onClose={closePlayExport} />
        )}
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      {/* Re-mount editor after restore/import so every derived scene/runtime state is fresh. */}
      <GameEngineUI
        key={`${currentProject.id}:${currentProject.updatedAt}`}
        project={currentProject}
        onBack={saveAndReturnHome}
      />
      {/* Teamwork URL handler is mounted once here at the app root, for both
          homepage and editor states. GameEngineApp must not mount a second
          instance because duplicate modals/global deep-link handlers can race.
          Hidden bila COLLAB_ENABLED=false. */}
      {COLLAB_ENABLED && <TeamworkUrlHandler />}
      {hostLockNotice && <HostLockToast message={hostLockNotice} />}
    </ErrorBoundary>
  );
}
