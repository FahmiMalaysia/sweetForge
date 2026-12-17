# SweetForge — APK Build Guide

> **Checkout status (UPDATED):** this workspace NOW contains the real native
`android/` project (engine shell, Capacitor + Gradle 8.11.1 + AGP 8.7.2) and
`android-template/` used by `scripts/prepare-android-export.mjs`. Both ship a
**REAL Google AdMob integration**: `AdMobPlugin.java` (banner + interstitial)
built on the official Google Mobile Ads SDK (`com.google.android.gms:play-services-ads:23.6.0`),
with the AdMob APPLICATION_ID meta-data in the manifest and the runtime bridge
(`src/export-runtime/adBridge.ts`) lighting up `has_ads()` / `play_ad()` inside
exported APKs. The old `AdMobManager`/`AppOpenManager` classes are superseded
by `AdMobPlugin`.

This document describes the intended Android build pipeline. It covers both
the **GitHub Actions** pipeline (recommended for signed release builds) and a
**standalone local build** (for quick testing without installing the full
Capacitor + npm toolchain).

---

## What's in this zip

| Path | What it is |
|------|-----------|
| `android/` | **Present.** Capacitor Android project for the editor-shell APK. |
| `android/app/src/main/java/com/gameengine/app/` | **Present.** `MainActivity.java` (fullscreen/cutout fixes + plugin registration) and `AdMobPlugin.java` (REAL AdMob). |
| `android-template/` | **Present.** Per-game export template required by `scripts/prepare-android-export.mjs` — placeholders (`{{APP_ID}}`, `{{ORIENTATION}}`, `{{ADMOB_APP_ID}}`, …) replaced at export time. See `android-template/README.md`. |
| `android/game-engine-release.keystore` | **REMOVED (security).** Keystore bundle + password yang terdedah dalam repo dianggap terkompromi. Release build kini mahu `android/keystore.properties` milik anda — lihat bahagian *Signing credentials*. |
| `android/app/src/main/res/mipmap-*/ic_launcher*.png` | Launcher icons generated from `public/sweetforge-logo.png` (logo at 70%, white padding) |
| `android/app/src/main/res/drawable/ic_launcher_background.xml` | Solid white vector (replaces the old teal grid) |
| `src/` | Full Next.js 16 source code (TypeScript, React 19, Tailwind, shadcn/ui) |
| `public/sweetforge-logo.png` | The PNG logo used to regenerate launcher icons |
| `public/logo.svg` | The original SVG logo (used by the web app) |
| `scripts/generate-android-icons.py` | Python script to regenerate all launcher icons from the logo |
| `scripts/build-export-runtime.mjs` | Pre-build script (bundles the game runtime into `public/export-runtime.js`) |
| `.github/workflows/build-apk.yml` | GitHub Actions workflow that builds a signed release APK |
| `next.config.ts` | Next.js config (defaults to `output: "export"` for APK bundling) |
| `package.json` | npm manifest — `npm ci && npm run build` produces the static export in `out/` |
| `prisma/schema.prisma` | SQLite database schema (used by the web app, NOT the APK) |

---

## Patches applied to the original upload

This zip has 5 patches applied on top of the original Capacitor + Next.js
template so the APK builds cleanly. If you ever pull a fresh copy from
upstream and merge, here's what to re-apply:

### 1. `android/app/src/main/java/com/gameengine/app/LocalYjsServerPlugin.java`
**Why:** The original code calls three WebSocket APIs that don't exist in
the stock `org.java_websocket:Java-WebSocket:1.5.6` library:
- `WebSocketImpl.setMaxDecodedMessageSize(int)`
- `WebSocketServerFactory` constructor with the exact 4-method signature
- `WebSocketServer.isBound()`

**What was removed:**
- The custom `WebSocketServerFactory` override in `YjsRelayServer` constructor
  (it tried to raise the max message size to 100MB for large Yjs snapshots)
- The `isBound()` polling loop in `start()` — replaced with a 200ms sleep +
  log statement

**Trade-off:** The LAN relay now uses the default 16KB max message size.
If your game sends large Yjs snapshots with embedded audio assets over LAN,
those messages may be dropped. To restore the 100MB limit, swap the
dependency for a fork that supports `setMaxDecodedMessageSize`, OR implement
`wrapChannel()` yourself in the factory override.

### 2. `src/app/api/route.ts`
**Why:** Next.js refuses to statically export API routes unless they are
explicitly marked as static.

**What was added:** `export const dynamic = "force-static";`

### 3. `src/app/api/download-source/` → `src/app/api/_download-source-disabled/`
**Why:** The `/api/download-source` route uses `export const dynamic = "force-dynamic"`,
which is incompatible with `output: "export"` (the mode needed for APK
bundling).

**What was done:** Renamed the folder so Next.js skips it during static
export. To restore it for non-APK deployments (web/standalone), rename
back and either set `NEXT_OUTPUT_MODE=standalone` or remove the route.

### 4. `android/app/src/main/res/mipmap-*/ic_launcher*.png` (all 5 density buckets)
**Why:** The original icons were the default Android Studio bug-droid
placeholder — not the SweetForge logo.

**What was done:** All 20 PNG icons regenerated from `public/sweetforge-logo.png`
with the logo at 70% size on a solid-white background (per user request:
"logo jangan guna 100% saiz image, buat jauh sikit pastu tepi dia putih").

To regenerate after changing the logo:
```bash
python3 scripts/generate-android-icons.py [logo_path] [scale]
# e.g. python3 scripts/generate-android-icons.py public/sweetforge-logo.png 0.70
```

### 5. `android/app/src/main/res/drawable/ic_launcher_background.xml` + `values/ic_launcher_background.xml`
**Why:** The original background was a teal (#26A69A) grid pattern — didn't
match the white icon design.

**What was done:** Both files now specify solid white (#FFFFFF).

---

## Option A — Build via GitHub Actions (recommended for releases)

This is the pipeline the project was designed for. It produces a signed
release APK with full code shrinking + resource shrinking.

### Prerequisites
- A GitHub repo with this zip's contents pushed to `main` (or `master`)
- The `game-engine-release.keystore` is already checked into `android/`,
  so no secrets setup is required (the workflow uses it directly)

### Steps
1. Push to `main` (or trigger manually via `workflow_dispatch`)
2. The `Build Android APK` workflow runs:
   - `npm ci` — installs dependencies
   - `npm run build` — builds Next.js static export to `out/`
   - Copies `out/*` into `android/app/src/main/assets/public/`
   - `./gradlew assembleRelease` — builds the signed APK
3. Download the APK from the workflow's Artifacts section (30-day retention)

### Output
- `sweetforge-<branch>-<sha>.apk` — signed release APK, ~4 MB

---

## Option B — Build locally (full pipeline)

This replicates the GitHub Actions build on your own machine. Use this
when you want to test a release build before pushing.

### Prerequisites
- Node.js 20+ and npm
- JDK 21 (Temurin recommended)
- Android SDK with:
  - `platforms;android-35`
  - `build-tools;35.0.0`
  - `platform-tools`
- Python 3 + Pillow (only if you want to regenerate icons)
- Set `ANDROID_HOME` to your SDK path

### Steps
```bash
# 1. Install dependencies
npm ci

# 2. Generate Prisma client (the build references it)
DATABASE_URL="file:./prisma/dev.db" npx prisma generate

# 3. Build Next.js static export → out/
DATABASE_URL="file:./prisma/dev.db" \
NEXT_PUBLIC_APP_URL="https://sweetforge.app" \
NEXT_SKIP_DB=1 \
npm run build

# 4. Sync the static export into the Android project
mkdir -p android/app/src/main/assets/public
cp -r out/* android/app/src/main/assets/public/

# 5. (Optional) Regenerate launcher icons
python3 scripts/generate-android-icons.py

# 6. Build the APK
cd android
./gradlew assembleRelease --no-daemon

# 7. Find the APK
ls app/build/outputs/apk/release/app-release.apk
```

---

## Option C — Build locally (standalone, no npm install)

This is the **fast** path for rebuilding just the APK when you haven't
changed the web app. It skips the `npm ci && npm run build` step and
uses pre-built web assets.

### Prerequisites
- JDK 21
- Android SDK (same as Option B)
- The web bundle already at `android/app/src/main/assets/public/`

### Steps
```bash
cd android
export ANDROID_HOME=/path/to/your/android-sdk
./gradlew assembleRelease --no-daemon
# → app/build/outputs/apk/release/app-release.apk
```

If you need to switch Capacitor dependencies from subproject references
to Maven Central artifacts (because you don't have `node_modules/@capacitor/*`
available), see the inline comments in `android/app/build.gradle` —
the project is set up to work either way.

---

## Signing credentials

> **SECURITY (laporan semakan: "Password keystore Android disimpan dalam
> dokumentasi"):** Credentials TIDAK lagi didokumenkan di sini. Keystore yang
> terdahulunya di-bundle dalam repo (`android/game-engine-release.keystore`)
> bersama password dalam fail ini dianggap **TERKOMPROMI** — jangan gunakan
> untuk release sebenar. Tukar keystore baharu SEBELUM publish ke Google Play.

Setup yang betul:

1. Jana keystore release baharu (jangan commit ke Git):
   ```bash
   keytool -genkeypair -v -keystore my-release.keystore -alias myapp \
     -keyalg RSA -keysize 2048 -validity 10000
   ```
2. Simpan credentials dalam `android/keystore.properties` (di-gitignore) atau
   GitHub Secrets (`KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS`,
   `KEY_PASSWORD`).
3. Gunakan **Google Play App Signing** dengan upload key berasingan — upload
   key yang hilang boleh di-reset; app signing key kekal di Google.

Gradle membaca signing daripada `keystore.properties` jika fail itu wujud —
tiada password diperlukan dalam repo atau dokumentasi.

**Warning:** Never commit a real production keystore to a public repo.
This keystore is for development/sideloading only.

---

## Troubleshooting

### "Could not find com.capacitorjs:capacitor-android:7.0.0"
The Maven artifact is `com.capacitorjs:core` (NOT `capacitor-android`).
The bundled `app/build.gradle` uses subproject refs (`project(':capacitor-android')`)
which require `node_modules/@capacitor/android/capacitor/` to exist. Run
`npm ci` first, OR swap to Maven deps:
```gradle
implementation 'com.capacitorjs:core:7.0.1'
implementation 'com.capacitorjs:filesystem:7.0.1'
implementation 'com.capacitorjs:share:7.0.1'
```

### "export const dynamic = 'force-dynamic' cannot be used with output: 'export'"
Some API routes use `force-dynamic` (e.g. `/api/download-source`). For APK
builds (which use `output: "export"`), these routes must be disabled. The
zip ships with the offending route renamed to `_download-source-disabled`.
If you add new dynamic API routes, either disable them or wrap them with
`export const dynamic = "force-static"`.

### "Toolchain installation does not provide the required capabilities: [JAVA_COMPILER]"
You installed the JRE but not the JDK. Install a full JDK (Temurin 21
recommended) — the JRE alone lacks `javac`.

### "Duplicate resources: [color/ic_launcher_background]"
The color is defined in both `values/colors.xml` and
`values/ic_launcher_background.xml`. Delete it from `colors.xml` and keep
only the dedicated `ic_launcher_background.xml`.

### Icons look wrong (showing the old Android bug logo)
The PNG icons in `mipmap-*/` are stale. Regenerate them:
```bash
python3 scripts/generate-android-icons.py
```

### App shows a white screen on launch
The web bundle isn't synced into `android/app/src/main/assets/public/`.
Re-run step 4 of Option B (`cp -r out/* ...`).

---

## File counts (for sanity-checking the zip)

- Native Java files: **not present in this checkout** (including the previously referenced AdMobManager and AppOpenManager)
- Mipmap PNG icons: **20** (4 per density × 5 densities)
- Splash PNGs: **10** (1 per orientation × 5 densities, kept from original)
- Gradle infrastructure: **9** files at `android/` root (build.gradle, settings.gradle, capacitor.settings.gradle, variables.gradle, gradle.properties, gradlew, gradlew.bat, .gitignore, game-engine-release.keystore) + 2 in `gradle/wrapper/`
- Next.js source files: **489** (per the original upload)

If any of these counts don't match what you see, something went wrong
during extraction. Re-download the zip.
