/**
 * game-settings/types.ts — Type definitions for game/app configuration.
 *
 * WHY THIS FILE EXISTS
 * ====================
 * Game settings adalah data META tentang app anda — nama, package, icon, scene
 * permulaan, dll. Data ni tak berkaitan dengan scene/objects, tapi berkaitan
 * dengan APP itu sendiri (untuk APK export).
 *
 * Dipisah ke folder khusus (`game-settings/`) sebab:
 * - Bila app matang, settings akan berkembang (permissions, build config, signing, dll)
 * - Editor component tak perlu tahu pasal APK export details
 * - Mudah maintain — semua game config di satu tempat
 *
 * STORAGE
 * =======
 * Game settings disimpan dalam `project.gameSettings` (IndexedDB via Prisma).
 * Survives app restart, persists across sessions.
 */

import {
  createDefaultGameLocalization,
  normalizeGameLocalization,
  type GameLocalizationSettings,
} from "@/lib/gameI18n";
import type { SplashConfig } from "@/lib/splashConfig";

export type ScreenOrientation = "portrait" | "landscape" | "auto";

/**
 * Display mode for the GAME (Run mode + APK export).
 *
 * This is the AUTHORITATIVE display mode — what the user sees when they
 * press Run, and what gets baked into the APK. It is SEPARATE from the
 * editor's preview display mode (which only affects how the editor canvas
 * looks during editing, never affects Run or APK).
 *
 * - "cover": Canvas fills the entire screen, cropping overflow. No black
 *   bars. On Android, this signals FullscreenPlugin to use "edge-to-edge"
 *   mode (content extends behind camera cutout).
 *
 * - "fit": Canvas fits inside the screen, preserving aspect ratio. Black
 *   bars appear on the sides. On Android, this signals FullscreenPlugin
 *   to use "respect-cutout" mode (Android's permission-based inset
 *   handles the safe area — NOT JS-added black bg).
 *
 * WHY THIS IS A GAME SETTING, NOT AN EDITOR SETTING:
 * The display mode is part of the game's identity — it determines how the
 * game looks when published. Different games need different modes (e.g. a
 * puzzle game might want "fit" so all pieces are visible; an action game
 * might want "cover" for immersion). Storing it in gameSettings ensures
 * it persists with the project and applies consistently across Run + APK.
 */
export type GameDisplayMode = "cover" | "fit";

export interface GameSettings {
  /** App display name — shown on Android home screen, app drawer. */
  appName: string;
  /** Android package name — must be unique, format: com.company.appname. */
  packageName: string;
  /** App version — semver format (1.0.0). Used for APK versioning. */
  version: string;
  /** App icon — base64 data URL. Recommended 512x512 px PNG. */
  appIcon?: string;
  /** Splash screen image — shown briefly when app opens. */
  splashScreen?: string;
  /**
   * Splash Studio (v1.3.0) — kawalan penuh splash: mod kandungan, tempoh,
   * latar, saiz/kedudukan, animasi, teks. Partial — digabung dengan
   * DEFAULT_SPLASH_CONFIG melalui lib/splashConfig (normalizeSplashConfig).
   * Projek lama tanpa splashConfig terus berfungsi (mod image + default).
   */
  splashConfig?: Partial<SplashConfig>;
  /** Imej latar splash (mod bg=image) — base64 data URL. */
  splashBgImage?: string;
  /** Scene ID to load first when app opens. Usually menu or intro scene. */
  startupSceneId?: string;
  /** Screen orientation lock for the app. */
  orientation: ScreenOrientation;
  /**
   * Display mode for the game (Run + APK). Authoritative source —
   * editor preview has its own separate displayMode that does NOT affect
   * Run or APK output.
   */
  displayMode: GameDisplayMode;
  /** Theme color — used for status bar, splash background. Hex format (#RRGGBB). */
  themeColor: string;
  /** Game-facing localization packs (.json i18 files), separate from editor UI language. */
  localization: GameLocalizationSettings;
  /** Author/company name — for APK metadata. */
  author?: string;
  /** Short description — shown in app store listings. */
  description?: string;
  /** AdMob App ID saved in project settings; native integration is not bundled in this checkout. */
  admobAppId?: string;
  /** AdMob Banner Ad Unit ID saved for a future native APK integration. */
  admobBannerAdUnitId?: string;
  /** AdMob Interstitial Ad Unit ID saved for a future native APK integration. */
  admobInterstitialAdUnitId?: string;
}

/** Default game settings untuk project baru. */
export const DEFAULT_GAME_SETTINGS: GameSettings = {
  appName: "My Game",
  packageName: "com.example.mygame",
  version: "1.0.0",
  appIcon: undefined,
  splashScreen: undefined,
  startupSceneId: undefined,
  orientation: "landscape",
  displayMode: "cover",
  themeColor: "#1e1e1e",
  localization: createDefaultGameLocalization(),
  author: "",
  description: "",
};

/** Load legacy project data safely while ensuring localization always exists. */
export function normalizeGameSettings(value?: Partial<GameSettings> | null): GameSettings {
  const raw = value || {};
  return {
    ...DEFAULT_GAME_SETTINGS,
    ...raw,
    orientation: raw.orientation === "portrait" || raw.orientation === "auto" ? raw.orientation : "landscape",
    displayMode: raw.displayMode === "fit" || raw.displayMode === "cover" ? raw.displayMode : "cover",
    localization: normalizeGameLocalization(raw.localization),
  };
}

/**
 * Validate package name format.
 * Must be: lowercase letters, digits, dots. Each segment must start with letter.
 * Examples: com.company.app, org.open.source.game
 */
export function validatePackageName(name: string): { valid: boolean; error?: string } {
  if (!name) return { valid: false, error: "Package name is required" };
  if (name.length < 3) return { valid: false, error: "Package name too short (min 3 chars)" };
  if (name.length > 255) return { valid: false, error: "Package name too long (max 255 chars)" };
  // Must match Java package name conventions.
  const segments = name.split(".");
  if (segments.length < 2) return { valid: false, error: "Must have at least 2 segments (e.g., com.app)" };
  for (const seg of segments) {
    if (!seg) return { valid: false, error: "Empty segment (consecutive dots)" };
    if (!/^[a-z][a-z0-9_]*$/.test(seg)) {
      return { valid: false, error: `Segment "${seg}" must start with lowercase letter, only lowercase/digits/underscore` };
    }
  }
  // Reserved Java keywords — can't use as package name.
  const reserved = new Set(["java", "javax", "android", "com.android", "org.apache"]);
  if (reserved.has(name.toLowerCase())) {
    return { valid: false, error: "Reserved package name" };
  }
  return { valid: true };
}

/**
 * Validate app version (semver-ish).
 * Accepts: 1.0.0, 1.0, 1, 1.0.0-beta, etc.
 */
export function validateVersion(ver: string): { valid: boolean; error?: string } {
  if (!ver) return { valid: false, error: "Version is required" };
  if (!/^\d+(\.\d+)*(-[a-zA-Z0-9.]+)?$/.test(ver)) {
    return { valid: false, error: "Invalid version format (use 1.0.0)" };
  }
  return { valid: true };
}
