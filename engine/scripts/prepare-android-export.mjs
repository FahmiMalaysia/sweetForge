#!/usr/bin/env node
/**
 * Turn a portable .aegame.json or .aegame.zip file into a Capacitor-ready
 * Android workspace.
 *
 * Usage:
 *   npm run build
 *   node scripts/prepare-android-export.mjs ./my-game.aegame.zip ./android-export
 *   node scripts/prepare-android-export.mjs ./my-game.aegame.json ./android-export
 *
 * What this script does:
 *   1. Reads the game package (zip or JSON).
 *   2. Generates www/ (game-runtime.js + game-package.js + index.html).
 *   3. Copies android-template/ into android-export/android/.
 *   4. Replaces placeholders in:
 *        - AndroidManifest.xml          {{APP_ID}} {{ORIENTATION}} {{ADMOB_APP_ID}}
 *        - capacitor.config.ts          {{APP_ID}} {{APP_NAME}} {{ADMOB_*}}
 *        - app/build.gradle             {{APP_ID}} {{VERSION_CODE}} {{VERSION_NAME}}
 *        - app/src/main/res/values/strings.xml
 *        - app/src/main/assets/capacitor.config.json
 *   5. Generates a package.json with Capacitor 8 dependencies matching
 *      the main project's installed versions.
 *
 * REAL GOOGLE ADMOB: the template ships AdMobPlugin.java backed by the
 * official Google Mobile Ads SDK (play-services-ads). The AdMob APPLICATION_ID
 * from Game Settings → AdMob is baked into the manifest; unset ids fall back
 * to Google's official TEST app/unit ids so the APK always builds and serves
 * policy-compliant test ads. See android-template/README.md.
 *
 * The generated android/ folder includes:
 *   - FullscreenPlugin.java — native fullscreen + edge-to-edge support
 *     for Android 13+ / ColorOS 13 (without it the game has black bars
 *     and the code editor's caret is misaligned).
 *   - AndroidManifest.xml with `adjustResize` keyboard handling and
 *     `hardwareAccelerated="true"` (required for caret positioning fix).
 *   - ProGuard rules that preserve Capacitor plugin classes in release builds.
 *   - Backup rules that preserve IndexedDB user projects.
 *
 * See android-template/README.md for full details.
 */
import { cp, mkdir, readFile, writeFile, readdir, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

const [packagePath, outputArg] = process.argv.slice(2);
if (!packagePath) {
  console.error("Usage: node scripts/prepare-android-export.mjs <game.aegame.zip|game.aegame.json> [output-dir]");
  process.exit(1);
}

const root = process.cwd();
const output = path.resolve(outputArg || "android-export");
const templateDir = path.join(root, "android-template");

// Verify the android-template directory exists.
if (!existsSync(templateDir)) {
  throw new Error(`android-template/ directory not found at ${templateDir}. It is required for APK generation.`);
}

// Load and parse the game package (zip or JSON).
const packageExt = path.extname(packagePath).toLowerCase();
let raw;

if (packageExt === ".zip") {
  // Lazy-load JSZip only when needed — keeps startup fast for JSON packages.
  const JSZip = (await import("jszip")).default;
  const zipBuffer = await readFile(path.resolve(packagePath));
  const zip = await JSZip.loadAsync(zipBuffer);
  // Look for package.json inside the zip (the standard .aegame.zip format).
  const packageJsonFile = zip.file(/^package\.json$/i)[0]
    || zip.file(/package\.json$/i)[0];
  if (!packageJsonFile) {
    throw new Error("No package.json found inside the .aegame.zip archive.");
  }
  const packageJsonText = await packageJsonFile.async("string");
  raw = JSON.parse(packageJsonText);
} else {
  // Assume JSON format.
  const text = await readFile(path.resolve(packagePath), "utf8");
  raw = JSON.parse(text);
}

if (raw?.format !== "applet-engine-game-package" || raw?.version !== 1 || !raw?.project) {
  throw new Error("Input must be a valid applet-engine-game-package v1 file (zip or json).");
}

const project = raw.project;
const settings = project.gameSettings || {};
const appId = String(settings.packageName || "com.example.appletgame").toLowerCase();
if (!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(appId)) {
  throw new Error(`Invalid Android application id: ${appId}`);
}
const appName = String(settings.appName || project.name || "Applet Game").replace(/[\r\n]/g, " ").trim();
// SECURITY: escape XML entities untuk {{APP_NAME}} (AndroidManifest.xml),
// validate version ({{VERSION_NAME}} masuk build.gradle string literal).
const appNameXml = appName.replace(/[<>&"']/g, (c) =>
  (c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === "&" ? "&amp;" : c === '"' ? "&quot;" : "&apos;"));
const themeColor = String(settings.themeColor || "#111111");
const version = /^\d+(\.\d+){0,3}(-[a-zA-Z0-9.]+)?$/.test(String(settings.version || "1.0.0").trim())
  ? String(settings.version || "1.0.0").trim()
  : "1.0.0";
const versionCode =
  version.split(".").reduce((acc, part, i) => acc + (parseInt(part || "0", 10) || 0) * Math.pow(1000, 2 - i), 0) || 1;

// ---------------------------------------------------------------------------
// Orientation parity (same rule as src/lib/gameResolution.ts).
// The exported APK must show the game exactly like the editor GAME VIEW.
// The logical canvas mode (project.resolutionMode) is authoritative; an
// explicit device lock (gameSettings.orientation) only applies when it agrees
// with the canvas — a conflicting lock would cover-crop the designed canvas.
// ---------------------------------------------------------------------------
function resolveExportOrientationLock(proj) {
  const canvasMode =
    proj?.resolutionMode === "portrait" || proj?.resolutionMode === "landscape"
      ? proj.resolutionMode
      : proj?.gameSettings?.orientation === "portrait"
        ? "portrait"
        : "landscape";
  const lock = proj?.gameSettings?.orientation;
  if (lock === "portrait" || lock === "landscape") {
    return lock === canvasMode ? lock : canvasMode;
  }
  return canvasMode;
}
const orientation = resolveExportOrientationLock(project);

// ---------------------------------------------------------------------------
// REAL Google AdMob — id extraction with strict format validation.
// The Mobile Ads SDK crashes at startup when the manifest APPLICATION_ID is
// missing/invalid, and Play rejects apps with malformed unit ids, so any
// value that fails validation falls back to Google's official TEST ids.
// ---------------------------------------------------------------------------
const ADMOB_TEST_APP_ID = "ca-app-pub-3940256099942544~3347511713";
const ADMOB_TEST_BANNER = "ca-app-pub-3940256099942544/6300978111";
const ADMOB_TEST_INTERSTITIAL = "ca-app-pub-3940256099942544/1033173712";

function admobAppId(value) {
  const id = String(value || "").trim();
  return /^ca-app-pub-\d{10,}~\d{5,}$/.test(id) ? id : ADMOB_TEST_APP_ID;
}
function admobUnitId(value) {
  const id = String(value || "").trim();
  return /^ca-app-pub-\d{10,}\/\d{5,}$/.test(id) ? id : "";
}

const admobApp = admobAppId(settings.admobAppId);
const admobBanner = admobUnitId(settings.admobBannerAdUnitId) || ADMOB_TEST_BANNER;
const admobInterstitial = admobUnitId(settings.admobInterstitialAdUnitId) || ADMOB_TEST_INTERSTITIAL;
const admobLive = admobApp !== ADMOB_TEST_APP_ID;

console.log(`\n=== Applet Engine — Android Export ===`);
console.log(`App ID:      ${appId}`);
console.log(`App name:    ${appName}`);
console.log(`Orientation: ${orientation} (canvas mode)`);
console.log(`AdMob:       ${admobLive ? admobApp : "TEST ids (set Game Settings → AdMob for production ads)"}`);
console.log(`Output:      ${output}\n`);

// 1. Generate www/ directory.
console.log("[1/4] Writing www/ (game runtime + package + index.html)...");
await mkdir(path.join(output, "www"), { recursive: true });
await cp(path.join(root, "public", "export-runtime.js"), path.join(output, "www", "game-runtime.js"));
await writeFile(
  path.join(output, "www", "game-package.js"),
  `window.__APPLET_GAME_PACKAGE__ = ${JSON.stringify(raw)};\n`,
);
await writeFile(
  path.join(output, "www", "index.html"),
  `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,user-scalable=no"><meta name="theme-color" content="${themeColor}"><title>${appName.replace(/[<>&"']/g, "")}</title><style>*{box-sizing:border-box}html,body,#app{margin:0;width:100%;height:100%;overflow:hidden;background:#000}body{font-family:system-ui,sans-serif;touch-action:none}.applet-stage{position:fixed;left:50%;top:50%;transform-origin:center;overflow:hidden;background:#181818}.applet-object{position:absolute;display:flex;align-items:center;justify-content:center;transform-origin:center;overflow:hidden}.applet-text{position:absolute;inset:0;display:flex;align-items:center;padding:0 4px;white-space:pre-wrap;overflow-wrap:anywhere}.applet-message{position:fixed;left:12px;right:12px;bottom:12px;color:#fecaca;font-size:12px}</style></head><body><div id="app"></div><script src="./game-package.js"></script><script src="./game-runtime.js"></script></body></html>`,
);

// 2. Copy the android-template/ directory recursively.
console.log("[2/4] Copying android-template/ → android/...");
const androidOut = path.join(output, "android");
await mkdir(androidOut, { recursive: true });
await cp(templateDir, androidOut, { recursive: true });

// 3. Replace placeholders in all files that contain them.
console.log("[3/4] Replacing placeholders (app, orientation, AdMob)...");
const placeholderFiles = [
  "android/app/src/main/AndroidManifest.xml",
  "android/capacitor.config.ts",
  "android/app/build.gradle",
  "android/app/src/main/res/values/strings.xml",
  "android/app/src/main/assets/capacitor.config.json",
];

for (const relPath of placeholderFiles) {
  const fullPath = path.join(output, relPath);
  if (!existsSync(fullPath)) {
    console.warn(`  Warning: ${relPath} not found, skipping placeholder replacement.`);
    continue;
  }
  let content = await readFile(fullPath, "utf8");
  content = content
    .replace(/\{\{APP_ID\}\}/g, appId)
    .replace(/\{\{APP_NAME\}\}/g, appNameXml)
    .replace(/\{\{VERSION_CODE\}\}/g, String(versionCode))
    .replace(/\{\{VERSION_NAME\}\}/g, version)
    .replace(/\{\{ORIENTATION\}\}/g, orientation)
    .replace(/\{\{ADMOB_APP_ID\}\}/g, admobApp)
    .replace(/\{\{ADMOB_BANNER_ID\}\}/g, admobBanner)
    .replace(/\{\{ADMOB_INTERSTITIAL_ID\}\}/g, admobInterstitial);
  await writeFile(fullPath, content);
  console.log(`  ✓ ${relPath}`);
}

// 4. Generate package.json with Capacitor 8 dependencies.
console.log("[4/4] Writing package.json (Capacitor 8)...");
await writeFile(
  path.join(output, "package.json"),
  JSON.stringify({
    private: true,
    name: appId.replace(/[^a-z0-9]+/g, "-"),
    scripts: {
      "android:add": "cap add android",
      "android:sync": "cap sync android",
      "android:open": "cap open android",
      "android:build": "cap sync android && cd android && ./gradlew assembleDebug",
      "android:release": "cap sync android && cd android && ./gradlew assembleRelease",
    },
    devDependencies: {
      "@capacitor/cli": "^8.0.0",
      "@capacitor/android": "^8.0.0",
    },
    dependencies: {
      "@capacitor/core": "^8.0.0",
      "@capacitor/filesystem": "^8.0.0",
      "@capacitor/share": "^8.0.0",
      "@capacitor/browser": "^6.0.0",
    },
  }, null, 2) + "\n",
);

// 5. Write README.
await writeFile(
  path.join(output, "README.md"),
  `# ${appName} — Android Export Workspace

This directory was generated from a validated \`.aegame.zip\`/\`.aegame.json\` package
using Applet Engine's \`prepare-android-export.mjs\` script.

## Prerequisites

- Node.js 20+
- Android Studio with Android SDK / platform tools (Hedgehog 2023.1.1 or newer)
- JDK 17 (required by Android Gradle Plugin 8.2)

## Quick build (debug APK)

\`\`\`bash
npm install
npm run android:sync
npm run android:build
\`\`\`

The debug APK will be at:
\`android/app/build/outputs/apk/debug/app-debug.apk\`

## Open in Android Studio

\`\`\`bash
npm run android:open
\`\`\`

## What's included

- \`www/\` — your game's runtime (game-runtime.js + game-package.js + index.html)
- \`android/\` — the native Android project, generated from \`android-template/\`:
  - \`MainActivity.java\` — immersive fullscreen + display-cutout fixes
  - \`AdMobPlugin.java\` — REAL Google AdMob (banner + interstitial) via the
    official Google Mobile Ads SDK (\`play-services-ads:23.6.0\`)
  - \`AndroidManifest.xml\` — orientation lock + AdMob APPLICATION_ID meta-data
  - ProGuard rules preserving Capacitor plugins and AdMob classes in release builds
  - Dark theme (\`#0e0e0e\`) for a no-flash launch

## Google AdMob

${admobLive
    ? `Your AdMob App ID is baked into the APK manifest:\n  ${admobApp}\nBanner: ${admobBanner}\nInterstitial: ${admobInterstitial}`
    : `No AdMob App ID configured — the APK serves Google TEST ads.\nEnter your IDs in the editor (Game Settings → AdMob) and re-export for production ads.`}

Game scripts can query ads at runtime:

- \`has_ads()\` → true inside the APK when an AdMob App ID is configured.
- \`play_ad("banner" | "interstitial")\` → shows the real ad.

## Release / Play Store

For a signed release build:

1. Generate a keystore:
   \`\`\`bash
   keytool -genkey -v -keystore my-release-key.jks -keyalg RSA -keysize 2048 -validity 10000 -alias my-key-alias
   \`\`\`
2. Add to \`android/keystore.properties\`:
   \`\`\`
   storeFile=my-release-key.jks
   storePassword=*****
   keyAlias=my-key-alias
   keyPassword=*****
   \`\`\`
3. Add signing config to \`android/app/build.gradle\` (see Android docs).
4. Run \`npm run android:release\`.

Keep the package ID \`${appId}\` stable after publishing — Play Console
rejects package ID changes after the first upload.
`,
);

console.log(`\n✓ Android workspace created: ${output}`);
console.log(`\nNext steps:`);
console.log(`  cd ${output}`);
console.log(`  npm install`);
console.log(`  npm run android:sync`);
console.log(`  npm run android:open    # opens Android Studio`);
console.log(`  # or: npm run android:build  # builds debug APK directly\n`);
