# android-template — Sweet / Applet Engine (REAL Google AdMob)

This folder is the native Android project template copied into every game
export by `scripts/prepare-android-export.mjs` (and referenced by the
APK-source ZIP export). It is based on the real engine shell project
(Capacitor 8 + Gradle 8.11.1 + AGP 8.7.2, compileSdk 35) and ships a REAL
Google AdMob integration backed by the official Google Mobile Ads SDK
(`com.google.android.gms:play-services-ads:23.6.0`).

## What's inside

```
android-template/
├── app/
│   ├── build.gradle                    {{APP_ID}}/{{VERSION_*}} + play-services-ads
│   ├── capacitor.build.gradle          Capacitor plugin wiring (filesystem/share)
│   ├── proguard-rules.pro              keeps AdMob + Capacitor plugin classes
│   └── src/main/
│       ├── AndroidManifest.xml         {{ORIENTATION}} + AdMob APPLICATION_ID
│       ├── assets/capacitor.config.json
│       ├── java/com/applet/engine/
│       │   ├── MainActivity.java       fullscreen + cutout fixes, registers AdMobPlugin
│       │   ├── AdMobPlugin.java        REAL AdMob: banner + interstitial (Google SDK)
│       │   └── (WebView/native fixes)
│       └── res/                        launcher icons, splash (land+port), themes
├── capacitor.config.ts                 {{APP_ID}}/{{APP_NAME}}/AdMob ids
├── gradle/ + gradlew                   Gradle wrapper 8.11.1 (no local install needed)
├── variables.gradle                    SDK versions
└── game-engine-release.keystore        fallback release signing (see below)
```

## Placeholders replaced at export time

| Placeholder | Replaced with | Source |
|---|---|---|
| `{{APP_ID}}` | Android application id | Game Settings → Package Name |
| `{{APP_NAME}}` | App display name | Game Settings → App Name |
| `{{VERSION_CODE}}` / `{{VERSION_NAME}}` | versionCode / versionName | Game Settings → Version |
| `{{ORIENTATION}}` | `portrait` / `landscape` | Resolution mode parity rule (canvas mode wins) |
| `{{ADMOB_APP_ID}}` | AdMob APPLICATION_ID | Game Settings → AdMob App ID (falls back to Google TEST app id) |
| `{{ADMOB_BANNER_ID}}` / `{{ADMOB_INTERSTITIAL_ID}}` | ad unit ids | Game Settings → AdMob unit ids (fall back to Google TEST units) |

## REAL AdMob — how it works

1. `AndroidManifest.xml` carries the mandatory
   `com.google.android.gms.ads.APPLICATION_ID` meta-data. **The Google Mobile
   Ads SDK crashes at startup without it**, so the template/pipeline always
   injects a valid id (yours, or Google's public TEST app id
   `ca-app-pub-3940256099942544~3347511713`).
2. `MainActivity.java` calls `MobileAds.initialize()` at startup and registers
   `AdMobPlugin` with the Capacitor bridge.
3. `AdMobPlugin.java` implements the real ad flows:
   - `showBanner({ adUnitId, position })` — anchored adaptive banner (bottom/top)
   - `hideBanner()`
   - `prepareInterstitial({ adUnitId })` — pre-load
   - `showInterstitial({ adUnitId })` — load-then-show, resolves `{ shown }`
   - Events: `onAdLoaded`, `onAdFailedToLoad`, `onAdShown`, `onAdDismissed`
4. The export runtime (`export-runtime.js`) exposes the game-script API:
   - `has_ads()` → `true` inside an APK when the project has an AdMob App ID
   - `play_ad("banner" | "interstitial")` → shows the real ad
5. Unset ad unit ids fall back to **Google's official TEST ad units**
   (`6300978111` banner / `1033173712` interstitial) — safe, policy-compliant
   test ads while you wait for your real units to be approved.

### Going live (production checklist)

1. Enter your AdMob **App ID** + ad unit IDs in the editor:
   Game Settings → AdMob → paste the ids from <https://admob.google.com>.
2. Export the game (Export Web/Game → APK source, or
   `npm run android:prepare`) — the ids are baked into the manifest +
   `capacitor.config`.
3. Test on a real device. Google auto-detects emulators/dev devices and
   serves test ads; for forced test devices add your device hash via
   `RequestConfiguration` if needed.
4. Publish. Never click your own live ads.

## Release signing

> **SECURITY:** Tiada keystore lagi di-bundle dalam template, dan password
> tidak lagi disimpan dalam README/repo. Keystore lama yang passwordnya
> pernah terdedah dianggap TERKOMPROMI — jangan guna untuk Play Store.

`./gradlew assembleRelease` MENWAJIBkan `android/keystore.properties` milik
anda sendiri (debug build tidak perlu):

```
storeFile=/absolute/path/to/my-release-key.jks
storePassword=*****
keyAlias=my-key-alias
keyPassword=*****
```

`app/build.gradle` prefers `keystore.properties` and only falls back to the
bundled keystore when the file does not exist.
