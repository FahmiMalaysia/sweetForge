/**
 * Plugin System — Type Definitions
 * ==================================
 *
 * Architecture: "Engine-only" plugin system. Semua plugin (built-in + import)
 * dapat full akses ke engine melalui PluginContext. Tiada sandboxing — user
 * bertanggungjawab atas apa yang dia import.
 *
 * Kenapa pilih "engine-only" (bukan "public sandbox")?
 *   1. Engine source boleh kekal closed — plugin cuma nampak PluginContext API,
 *      bukan internal code.
 *   2. Plugin dapat kuasa penuh (register object types, modify scene, add UI
 *      panels, hook events) — sesuai untuk plugin bawaan engine.
 *   3. Lebih simple dari dua-tier (sandbox + privileged) — satu API surface.
 *   4. Ecosystem masih terbuka: sesiapa boleh tulis plugin menggunakan API
 *      yang didokumentasikan, dan user import .sweet.plgn (ZIP).
 *
 * Risiko: plugin import boleh jadi malicious (full control). User kena
 * percaya sumber plugin. Macam browser extensions — user install on their
 * own risk.
 */

import type { RenderObject } from "@/lib/types";

/* ============================================================================
 * Plugin Manifest — metadata yang ada dalam plugin.json (dalam .sweet.plgn ZIP)
 * ============================================================================ */
export interface PluginManifest {
  /** Plugin ID — unik, lowercase, no spaces. e.g., "no-code", "parallax-pro". */
  id: string;
  /** Display name — boleh ada spaces, caps. e.g., "No Code Plugin". */
  name: string;
  /** Semantic version — "1.0.0", "0.2.1". */
  version: string;
  /** Author / developer name. */
  author?: string;
  /** Short description — 1-2 ayat. */
  description?: string;
  /** Tag kategori — "scene", "ui", "script", "animation", dll. */
  category?: PluginCategory;
  /** Icon — nama lucide-react atau emoji. Optional. */
  icon?: string;
  /** Entry point filename dalam ZIP (e.g., "code.js"). Untuk built-in, guna `activate`. */
  main?: string;
  /** Plugin permissions — untuk display info sahaja (no actual enforcement). */
  permissions?: PluginPermission[];
}

export type PluginCategory =
  | "scene"      // Modifies scene behavior (parallax, physics tweaks)
  | "ui"         // Adds UI panels / widgets to editor
  | "script"     // Extends script engine (custom commands)
  | "animation"  // Animation / tweening helpers
  | "object"     // Custom object types
  | "tool"       // Editor tools (e.g., debug, profiler)
  | "misc";

export type PluginPermission =
  | "engine.read"       // Read engine state (objects, scenes, assets)
  | "engine.write"      // Modify engine state
  | "ui.add"            // Add UI panels to editor
  | "script.register"  // Register custom script commands
  | "scene.modify"    // Modify scenes on load
  | "object.register"  // Register custom object types
  | "network"          // Make network requests (future)
  | "storage"          // Access localStorage / IndexedDB
  | "all";             // Full access — built-in engine plugins only

/* ============================================================================
 * PluginContext — API yang plugin dapat bila di-activate
 * ============================================================================ *
 *
 * Ini satu-satunya API surface yang plugin nampak. Engine internals
 * (scriptEngine, runtime-core, dll) tak ter-expose — hanya yang ada dalam
 * PluginContext.
 */
export interface PluginContext {
  /** Plugin ID — untuk logging, namespace, dll. */
  pluginId: string;
  /** Plugin name (display). */
  pluginName: string;

  /* ----------------------- Registration APIs ----------------------- */

  /** Register custom object type. Factory terima props optional dan pulang
   *  partial RenderObject yang akan di-merge dengan default. */
  registerObjectType(
    typeName: string,
    factory: (props?: Record<string, any>) => Partial<RenderObject>
  ): void;

  /** Register scene modifier — dipanggil bila scene load. Modifier dapat
   *  scene object dan boleh tambah/modify/remove objects. */
  registerSceneModifier(modifier: SceneModifierFn): void;

  /** Register custom UI panel yang muncul dalam editor. */
  registerUIPanel(panel: PluginUIPanel): void;

  /** Register custom script command — bila script engine jump command ni,
   *  handler dipanggil. (Future: integrates with scriptApiRegistry). */
  registerScriptCommand(name: string, handler: (...args: any[]) => any): void;

  /* ----------------------- Event Subscription ----------------------- */

  /** Subscribe to engine events. Returns unsubscribe function. */
  on(event: PluginEvent, handler: PluginEventHandler): () => void;

  /* ----------------------- Engine Access ----------------------- */

  /** Engine state accessor — read-only snapshot. */
  engine: {
    getObjects(): RenderObject[];
    getScenes(): any[];
    getActiveSceneId(): string | null;
    getAssets(): any[];
  };

  /* ----------------------- Logging ----------------------- */

  log(...args: any[]): void;
  warn(...args: any[]): void;
  error(...args: any[]): void;
}

/* ============================================================================
 * Plugin Lifecycle
 * ============================================================================ */
export type SceneModifierFn = (scene: any, ctx: { sceneId: string }) => void;

export interface PluginUIPanel {
  /** Unique panel ID — "plugin-id:panel-name". */
  id: string;
  /** Display title. */
  title: string;
  /** Icon — lucide name or emoji. */
  icon?: string;
  /** Render function — returns React node. */
  render: () => any;
}

export type PluginEvent =
  | "tick"            // Engine tick (60fps by default)
  | "sceneLoad"       // Scene baru di-load
  | "sceneUnload"     // Scene di-unload
  | "objectAdd"      // Object ditambah ke scene
  | "objectRemove"   // Object dibuang dari scene
  | "engineStart"    // Engine mula jalan (Play)
  | "engineStop"     // Engine berhenti (Stop)
  | "projectOpen"    // Project dibuka
  | "projectClose";  // Project ditutup

export type PluginEventHandler = (data?: any) => void;

/** Function yang plugin export sebagai entry point. Dipanggil bila plugin
 *  di-enable. Boleh return cleanup function yang dipanggil bila disable. */
export type PluginActivateFn = (ctx: PluginContext) => (() => void) | void;

/* ============================================================================
 * Plugin Instance — stored in registry / localStorage
 * ============================================================================ */
export interface Plugin {
  /** Unique ID dari manifest. */
  id: string;
  /** Manifest metadata. */
  manifest: PluginManifest;
  /** Source: built-in (hardcoded) atau imported (dari .sweet.plgn). */
  source: "builtin" | "imported";
  /** Enabled atau tak (active vs dormant). */
  enabled: boolean;
  /** Timestamp install (epoch ms). */
  installedAt: number;
  /** Boleh uninstall? Built-in biasanya tak boleh (locked). */
  locked?: boolean;
  /** Untuk imported plugin: code.js content (string). */
  code?: string;
  /** Untuk imported plugin: asset filenames dalam ZIP. */
  assets?: string[];
  /** Activate function — dibina dari code (imported) atau hardcoded (builtin). */
  activate?: PluginActivateFn;
  /** Cleanup function — dipanggil bila disable. Di-set oleh registry selepas activate. */
  cleanup?: () => void;
}

/* ============================================================================
 * .sweet.plgn ZIP Format
 * ============================================================================ *
 *
 * .sweet.plgn file ialah ZIP archive. Struktur:
 *
 *   my-plugin.sweet.plgn (ZIP)
 *   ├── plugin.json        (manifest — required)
 *   ├── code.js            (entry point — required untuk imported)
 *   ├── README.md          (optional — documentation)
 *   └── assets/            (optional — images, sounds, dll)
 *       ├── icon.png
 *       └── ...
 *
 * plugin.json example:
 *   {
 *     "id": "my-plugin",
 *     "name": "My Plugin",
 *     "version": "1.0.0",
 *     "author": "Fahmi",
 *     "description": "Does cool stuff",
 *     "category": "scene",
 *     "main": "code.js",
 *     "permissions": ["engine.read", "scene.modify"]
 *   }
 *
 * code.js example:
 *   // CommonJS-style export — module.exports.activate
 *   module.exports.activate = function(ctx) {
 *     ctx.log("Plugin activated!");
 *     ctx.registerSceneModifier((scene) => {
 *       // Modify scene...
 *     });
 *     return function cleanup() {
 *       ctx.log("Plugin deactivated");
 *     };
 *   };
 */
