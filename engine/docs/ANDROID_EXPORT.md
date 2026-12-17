# Android / APK Export Pipeline

The engine has a complete Android APK export pipeline with a custom native
template that fixes several Android 13 / ColorOS WebView quirks (including
the code editor caret misalignment bug).

## Architecture

```
src/app/components/CodeEditor.tsx       ← Caret fix: symmetric padding on
                                          <pre> and <textarea>
src/lib/android/plugins.ts              ← TS interface to FullscreenPlugin
src/lib/capacitor.ts                    ← Native file save (Downloads folder)
src/lib/webExportClient.ts              ← Client-side web export ZIP builder
android-template/                       ← Native Android project template (REAL
  │                                        Google AdMob via official Mobile Ads SDK)
  app/src/main/java/com/applet/engine/
    MainActivity.java                   ← Immersive fullscreen + cutout fixes,
                                          registers AdMobPlugin, inits MobileAds
    AdMobPlugin.java                    ← REAL AdMob: banner + interstitial
                                          (com.google.android.gms:play-services-ads)
  app/src/main/AndroidManifest.xml      ← {{ORIENTATION}} + AdMob APPLICATION_ID
                                          ({{ADMOB_APP_ID}}; TEST app id fallback)
  app/build.gradle                      ← AGP 8.7.2 / compileSdk 35 +
                                          play-services-ads:23.6.0
  capacitor.config.ts                   ← {{APP_ID}}/{{APP_NAME}}/AdMob ids
  scripts/sync-android-template.mjs     ← Regenerates src/lib/android/javaTemplates.ts
                                          (keeps the in-browser APK-source export in
                                          sync with this template; drift fails tests)
scripts/prepare-android-export.mjs      ← Generates the workspace; replaces
                                          {{APP_ID}}, {{APP_NAME}}, {{ORIENTATION}},
                                          {{VERSION_*}}, {{ADMOB_APP_ID}},
                                          {{ADMOB_BANNER_ID}}, {{ADMOB_INTERSTITIAL_ID}}
```

### Orientation parity (landscape/portrait bug — FIXED)

Every export surface now derives the device lock from the LOGICAL CANVAS the
user designed in the editor (`project.resolutionMode`), via
`resolveExportOrientationLock()` in `src/lib/gameResolution.ts`: an explicit
Game Settings device lock applies ONLY when it agrees with the canvas; "auto"
and conflicting locks fall back to the canvas mode. This keeps the editor GAME
VIEW, the runner (`/play`, editor Run), the web export, and the APK manifest
(`android:screenOrientation`) showing the same thing — a portrait game no
longer exports as a landscape-locked, cover-cropped APK.

### Google AdMob (REAL)

- `Game Settings → AdMob`: App ID + banner/interstitial unit IDs.
- Exported APKs carry the official Google Mobile Ads SDK; the APPLICATION_ID
  meta-data is mandatory (SDK crashes without it), so invalid/missing values
  fall back to Google's public TEST ids (`ca-app-pub-3940256099942544~…`).
- Runtime: `src/export-runtime/adBridge.ts` registers `__sweetforgeHasAds` /
  `__sweetforgeShowAd`, activating the script API `has_ads()` / `play_ad()`
  inside the APK only when an AdMob App ID is configured (web stays fail-closed).

## 1. Export a portable package

In **Game Settings**:

1. Configure app name, Android package name, orientation, startup scene, icon and localization.
2. Use **Export Portable Game Package**.
3. Save the resulting `.aegame.zip` file.

## 2. Build the browser runtime

From engine source:

```bash
npm ci
npm run build
```

`npm run build` generates `public/export-runtime.js` automatically.

## 3. Generate Android workspace

```bash
npm run android:prepare -- ./my-game.aegame.zip ./android-export
cd android-export
npm install
npm run android:sync
npm run android:open      # opens Android Studio
# OR for a direct debug APK:
npm run android:build
```

The debug APK will be at:
```
android-export/android/app/build/outputs/apk/debug/app-debug.apk
```

## Release APK / AAB

A signed production release requires credentials owned by the publisher.
Configure a signing key in Android Studio/Gradle, then build a release AAB/APK.
Keep `Game Settings → Package Name` unchanged after publishing to Play Store.

## What is automated vs external

| Automated by engine | Requires developer environment |
|---|---|
| Project preflight, package creation, standalone runtime, `www/`, Capacitor config, native FullscreenPlugin, AndroidManifest, theme, ProGuard, backup rules | Android SDK, JDK 17, signing keystore, Play Console account, device QA |

This boundary is intentional: the engine never stores private signing keys or Play credentials.

## Android 13 / ColorOS fixes baked into the template

The template includes fixes for known Android 13 (especially Oppo/ColorOS 13)
WebView bugs that affect the code editor:

### 1. Caret misalignment (the main bug)

**Symptom:** The text caret `|` in the code editor appears at the wrong
X coordinate on Android 13 (typically shifted ~40px to the left of where
the text actually renders). On desktop Chrome and the Z.ai web preview,
the caret is perfectly aligned.

**Root cause:** Chromium bug
[#41346641](https://issues.chromium.org/41346641) — Android WebView
computes the caret position using a different code path than the text
glyph position when a `<textarea>` has asymmetric horizontal padding.
Desktop Chrome uses the same code path for both, so the bug doesn't
manifest.

**Fix:** In `CodeEditor.tsx`, both the `<pre>` highlight layer and the
`<textarea>` overlay now have IDENTICAL padding (including `padding-left:
40px`). The line numbers were moved out of the `<pre>` into a separate
sticky column so the symmetric padding can be maintained.

### 2. Edge-to-edge rendering (black bars)

**Symptom:** On Android 13+ with a notch/punch-hole (most Oppo/OnePlus
phones), the game has black bars at the top/sides instead of filling
the screen.

**Fix:** `FullscreenPlugin.java` sets
`LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS` on Android 9+ and uses
`setDecorFitsSystemWindows(false)` on Android 11+ for true edge-to-edge.

### 3. Keyboard covering the textarea

**Symptom:** When the user taps the code editor, the on-screen keyboard
covers the textarea, and the caret appears to "jump" to a wrong position
behind the keyboard.

**Fix:** `AndroidManifest.xml` sets
`android:windowSoftInputMode="adjustResize"` so the WebView is resized
when the keyboard opens, keeping the textarea and caret visible.

### 4. Software rendering fallback

**Symptom:** On some ColorOS 13 builds, the WebView falls back to
software rendering, which breaks caret positioning calculations.

**Fix:** `AndroidManifest.xml` sets `android:hardwareAccelerated="true"`
to force hardware-accelerated rendering.

### 5. Plugin stripping in release builds

**Symptom:** Release builds (signed APKs) crash when calling
`FullscreenPlugin.setFullscreenMode()` because R8 strips the plugin
class (it's only referenced reflectively via `@CapacitorPlugin`).

**Fix:** `proguard-rules.pro` keeps all classes in `com.getcapacitor.**`
and `com.applet.engine.**`.

## Homepage export buttons inside an APK

If you package the **whole editor** (the homepage with its "Export Package" /
"Export Web" dropdown) into an Android APK via Capacitor, two changes were
made so those buttons still work without a server:

1. **Native file saving** — `src/lib/capacitor.ts` detects the Capacitor
   runtime and, instead of a browser `<a download>` (which a WebView can't
   perform), writes the file to the app's Documents directory with
   `@capacitor/filesystem` and opens the native share sheet with
   `@capacitor/share`. In a normal browser it still falls back to a plain
   download.

2. **Client-side web export** — `src/lib/webExportClient.ts` builds the
   static web ZIP entirely in the browser (the runtime is a bundled static
   asset in `public/`), so "Export Web" works even though `/api/export-web`
   does not exist inside an APK.

### Play-like-export / player route inside an APK (v1.0.3 fix)

**Symptom:** Tapping RUN ("Play like export") or the home "Play" menu inside
the APK showed the editor homepage (or a blank screen) instead of the game.

**Root cause:** Capacitor's `WebViewLocalServer` runs in **html5mode** by
default: every extension-less path (`/play`, `/anything`) is served
`index.html` — the editor. The Play overlay's iframe therefore loaded the
editor instead of `play.html`, and `sessionStorage` blob hand-off never
reached the real player.

**Fix (both applied):**
- `capacitor.config.ts` sets `server.html5mode: false` — extension-less
  paths no longer fall back to index.html ("/" still serves index.html).
- `src/lib/capacitor.ts` adds `getPlayPlayerUrl()`: web keeps the clean
  `/play` route; native uses the literal exported file `play.html`
  (paths containing a "." are always served as real files, and Capacitor
  still injects its native bridge into `.html` responses). Both call sites
  (`page.tsx` home Play menu, `openPlayExportSession()` used by the RUN
  button) go through this helper. The whole flow — package zip built in
  browser → blob URL via sessionStorage → `/play` player — is 100% offline.

For these to work in the native Android project, the plugins are registered
automatically when you run `npm run android:sync` (Capacitor scans
`package.json` for `@capacitor/*` packages).

`public/export-runtime.js` must exist (it is produced by `npm run build`,
which runs `build-export-runtime.mjs`) and must be bundled into the app's
`www/` so the client-side export can fetch it. Keep the URL relative
(`./export-runtime.js`) so it resolves under Capacitor's `https://localhost`
scheme.

## Upgrading Capacitor

To upgrade to a newer Capacitor version:

1. Bump `@capacitor/core`, `@capacitor/cli`, `@capacitor/android`,
   `@capacitor/filesystem`, `@capacitor/share` in the **main project's**
   `package.json`.
2. Run `npm install`.
3. Update `android-template/app/build.gradle`'s Capacitor dependency
   versions to match.
4. Update `android-template/variables.gradle` if the AGP version changes.
5. Regenerate the Android project:
   ```bash
   npm run android:prepare -- ./my-game.aegame.zip ./android-export
   cd android-export && npm install && npm run android:sync
   ```

See `android-template/README.md` for the full template structure.

## FIX (v1.0.4): Android back button keluar dari Play, bukan keluar app

**Punca:** Capacitor 8 `BridgeActivity` TIDAK override `onBackPressed` — back
didelegasikan ke AndroidX `OnBackPressedDispatcher`. Tanpa plugin
`@capacitor/app`, dispatcher tiada callback → fallback → Activity `finish()`
→ seluruh app tertutup, walaupun sedang bermain dalam mod "Play like export".
(Sentinel history state yang di-push oleh iframe `/play` tidak pernah
digunakan kerana Capacitor 8 tidak memanggil `webView.goBack()`.)

**Pembaikian:**
1. Plugin `@capacitor/app` dipasang (`bun add @capacitor/app`).
2. `src/lib/backButton.ts` — listener global `backButton` didaftarkan SEKALI
   di root app (`src/app/page.tsx`). Dengan listener ini, AppPlugin menerima
   back press dan memajukannya ke JS dengan `{ canGoBack }`:
   - PlayExportOverlay terbuka → consumer overlay menutup sesi Play
     (`applet-stop` dihantar ke iframe dahulu supaya game loop + audio berhenti).
   - Tiada consumer + `canGoBack` → `history.back()`.
   - Tiada consumer + tiada sejarah → `App.exitApp()` (kelakuan Android biasa).
3. `RunPreview` (playOnly): sentinel `history.pushState` dilangkau pada
   native (hanya web) — entry sejarah iframe akan tertinggal selepas iframe
   dimusnahkan dan menyebabkan back perlu ditekan dua kali.
4. `src/app/play/page.tsx`: ESC kini berfungsi walaupun semasa fasa loading
   (menghantar `applet-exit` ke overlay induk).

**Hasil:** Bila tekan back Android (atau ESC) semasa Play → keluar dari Play
ke editor/home. Bila tekan back di root screen → app keluar seperti biasa.
