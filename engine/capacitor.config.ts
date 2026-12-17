/**
 * capacitor.config.ts — single source of truth for the Capacitor web app.
 *
 * This file was MISSING from the project root: the only config that existed
 * was android/app/src/main/assets/capacitor.config.json (a generated copy),
 * which meant `npx cap sync` from the root had no config to read and the
 * android/ project could drift from the template.
 *
 * Key settings (required for teamwork to work):
 *   - server.androidScheme: "http" — Capacitor serves the WebView from
 *     http://localhost so LAN-mode ws:// WebSocket connections work without
 *     triggering Chromium's mixed-content blocking. (http://localhost is still
 *     a secure context, so crypto/camera/storage APIs keep working.)
 *   - android.allowMixedContent: true — allows ws:// (e.g. ws://192.168.x.x:7777)
 *     from the page.
 *
 * Regenerate the native project after changing this:
 *   npm run android:prepare   (or)   npx cap sync android
 */
import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.sweetforge.app",
  appName: "Sweet",
  webDir: "out",
  server: {
    androidScheme: "http",
    // FIX (PLAY LIKE EXPORT IN APK): html5mode defaults to true, which makes
    // Capacitor's WebViewLocalServer serve index.html (the EDITOR) for every
    // extension-less path — including /play. The "Play like export" overlay
    // points an iframe at /play, so inside the APK it loaded the editor
    // homepage instead of the game player. With html5mode disabled, only real
    // files are served ("/" still maps to index.html) and the play route is
    // addressed by its literal file name (play.html) — see
    // src/lib/capacitor.ts getPlayPlayerUrl().
    //
    // NOTE: @capacitor/cli 8.5.0's TS type omits html5mode, but the native
    // side DOES read it (CapConfig.java: JSONUtils.getBoolean("server.html5mode"))
    // and the CLI serializes the config object as-is into
    // android/app/src/main/assets/capacitor.config.json — hence the cast.
    html5mode: false,
  } as CapacitorConfig["server"],
  plugins: {
    SplashScreen: {
      launchShowDuration: 0,
    },
  },
  android: {
    backgroundColor: "#1e1e1e",
    allowMixedContent: true,
  },
};

export default config;
