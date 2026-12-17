/**
 * Plugin Registry — install / uninstall / enable / disable.
 *
 * Manages:
 *   - Built-in plugins (loaded from builtins.ts, always available)
 *   - Imported plugins (saved in localStorage sebagai metadata + code string)
 *
 * Persistence:
 *   - Built-in: tak save (hardcoded)
 *   - Imported: save dalam localStorage["sweetforge:plugins:imported"] sebagai
 *     array of {manifest, code, enabled, installedAt}
 *   - Enable/disable state: save untuk kedua-dua built-in dan imported
 *
 * Activation flow (bila plugin di-enable):
 *   1. Bina PluginContext via createPluginContext(pluginId, pluginName)
 *   2. Panggil plugin.activate(ctx)
 *   3. Cleanup function (jika ada) disimpan ke plugin.cleanup
 *   4. Plugin sekarang "active" — registrations accessible to engine
 *
 * Deactivation flow (bila di-disable):
 *   1. Panggil plugin.cleanup() jika ada
 *   2. cleanupPluginRegistrations(pluginId) — buang semua registration
 */

"use client";

import { BUILTIN_PLUGINS, getBuiltinPlugin } from "./builtins";
import { createPluginContext, cleanupPluginRegistrations } from "./engineApi";
import type { Plugin } from "./types";

// Re-export engine API helpers supaya caller dapat satu import sahaja
export { setEngineStateProvider } from "./engineApi";
export { getUIPanels, getSceneModifiers, getObjectTypeFactories, getScriptCommands, emitPluginEvent } from "./engineApi";

/* ============================================================================
 * State
 * ============================================================================ */
const IMPORTED_KEY = "sweetforge:plugins:imported";
const ENABLED_KEY = "sweetforge:plugins:enabled";

/** In-memory cache of imported plugins (dengan activate fn dah dibina). */
let importedPluginsCache: Plugin[] | null = null;

/** Listeners untuk perubahan (UI react bila plugin install/uninstall). */
type ChangeListener = () => void;
const listeners = new Set<ChangeListener>();

export function addPluginChangeListener(listener: ChangeListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notifyListeners() {
  for (const l of listeners) {
    try { l(); } catch {}
  }
}

/* ============================================================================
 * Persistence helpers
 * ============================================================================ */
interface ImportedPluginSaved {
  manifest: Plugin["manifest"];
  code?: string;
  assets?: string[];
  enabled: boolean;
  installedAt: number;
}

function loadImported(): ImportedPluginSaved[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem(IMPORTED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    // SECURITY: purge stored `code` daripada rekod lama — kod tidak lagi
    // dilaksanakan, jadi buang terus supaya payload lama tak tersimpan.
    return parsed.map((s) => (s && typeof s === "object" ? { ...s, code: undefined } : s));
  } catch {
    return [];
  }
}

function saveImported(plugins: ImportedPluginSaved[]): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(IMPORTED_KEY, JSON.stringify(plugins));
  } catch {}
}

function loadEnabledSet(): Set<string> {
  if (typeof localStorage === "undefined") return new Set();
  try {
    const raw = localStorage.getItem(ENABLED_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((x): x is string => typeof x === "string"));
  } catch {
    return new Set();
  }
}

function saveEnabledSet(ids: Set<string>): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(ENABLED_KEY, JSON.stringify([...ids]));
  } catch {}
}

/* ============================================================================
 * Public API
 * ============================================================================ */

/** Dapatkan semua plugin (built-in + imported). Untuk display. */
export function getAllPlugins(): Plugin[] {
  const enabledSet = loadEnabledSet();
  const builtins = BUILTIN_PLUGINS.map((p) => ({
    ...p,
    enabled: enabledSet.has(p.id),
  }));

  if (!importedPluginsCache) {
    const saved = loadImported();
    importedPluginsCache = saved.map((s) => rebuildPluginFromSaved(s, enabledSet.has(s.manifest.id)));
  }

  return [...builtins, ...importedPluginsCache];
}

/** Bina Plugin dari saved record — SECURITY: kod TIDAK lagi dilaksanakan.
 *  Plugin lama yang tersimpan dengan `code` menjadi data sahaja; activate
 *  ialah undefined jadi enablePlugin akan menolak dengan mesej jelas.
 *  (Laporan keselamatan: rebuildPluginFromSaved lama guna `new Function`.) */
function rebuildPluginFromSaved(saved: ImportedPluginSaved, enabled: boolean): Plugin {
  return {
    id: saved.manifest.id,
    manifest: saved.manifest,
    source: "imported",
    enabled: false,
    installedAt: saved.installedAt,
    locked: false,
    code: undefined,
    assets: saved.assets,
    activate: undefined,
  };
}

/** Install plugin baru (dari import). Returns true kalau berjaya. */
export function installPlugin(plugin: Plugin): { ok: boolean; error?: string } {
  // Check duplicate ID
  const all = getAllPlugins();
  if (all.some((p) => p.id === plugin.id)) {
    return { ok: false, error: `Plugin ID "${plugin.id}" dah wujud` };
  }

  // Add to cache
  if (!importedPluginsCache) importedPluginsCache = [];
  importedPluginsCache.push(plugin);

  // Save to localStorage — SECURITY: code TIDAK pernah disimpan lagi.
  const saved: ImportedPluginSaved = {
    manifest: plugin.manifest,
    code: undefined,
    assets: plugin.assets,
    enabled: false,
    installedAt: plugin.installedAt,
  };
  const allSaved = loadImported();
  allSaved.push(saved);
  saveImported(allSaved);

  notifyListeners();
  return { ok: true };
}

/** Uninstall plugin (hanya imported, built-in locked). */
export function uninstallPlugin(pluginId: string): { ok: boolean; error?: string } {
  const all = getAllPlugins();
  const plugin = all.find((p) => p.id === pluginId);
  if (!plugin) return { ok: false, error: "Plugin tak jumpa" };
  if (plugin.locked) return { ok: false, error: "Built-in plugin tak boleh uninstall" };

  // Disable dulu kalau enabled
  if (plugin.enabled) {
    disablePlugin(pluginId);
  }

  // Buang dari cache
  if (importedPluginsCache) {
    importedPluginsCache = importedPluginsCache.filter((p) => p.id !== pluginId);
  }

  // Buang dari localStorage
  const allSaved = loadImported().filter((s) => s.manifest.id !== pluginId);
  saveImported(allSaved);

  // Buang dari enabled set (jika ada)
  const enabledSet = loadEnabledSet();
  enabledSet.delete(pluginId);
  saveEnabledSet(enabledSet);

  notifyListeners();
  return { ok: true };
}

/** Enable plugin — call activate, register cleanup, save state. */
export function enablePlugin(pluginId: string): { ok: boolean; error?: string } {
  const all = getAllPlugins();
  const plugin = all.find((p) => p.id === pluginId);
  if (!plugin) return { ok: false, error: "Plugin tak jumpa" };
  if (plugin.enabled) return { ok: true }; // Dah enabled, no-op

  if (!plugin.activate) {
    return { ok: false, error: "Plugin tiada activate function" };
  }

  try {
    const ctx = createPluginContext(pluginId, plugin.manifest.name);
    const cleanup = plugin.activate(ctx);
    plugin.cleanup = typeof cleanup === "function" ? cleanup : undefined;
    plugin.enabled = true;

    // Update cache
    if (importedPluginsCache) {
      const idx = importedPluginsCache.findIndex((p) => p.id === pluginId);
      if (idx >= 0) importedPluginsCache[idx] = { ...plugin };
    }

    // Save enabled state
    const enabledSet = loadEnabledSet();
    enabledSet.add(pluginId);
    saveEnabledSet(enabledSet);

    notifyListeners();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: `Gagal activate: ${(err as Error).message}` };
  }
}

/** Disable plugin — call cleanup, remove registrations, save state. */
export function disablePlugin(pluginId: string): { ok: boolean; error?: string } {
  const all = getAllPlugins();
  const plugin = all.find((p) => p.id === pluginId);
  if (!plugin) return { ok: false, error: "Plugin tak jumpa" };
  if (!plugin.enabled) return { ok: true }; // Dah disabled, no-op

  // Call cleanup
  if (plugin.cleanup) {
    try { plugin.cleanup(); } catch {}
  }
  plugin.cleanup = undefined;
  plugin.enabled = false;

  // Remove all registrations
  cleanupPluginRegistrations(pluginId);

  // Update cache
  if (importedPluginsCache) {
    const idx = importedPluginsCache.findIndex((p) => p.id === pluginId);
    if (idx >= 0) importedPluginsCache[idx] = { ...plugin };
  }

  // Save
  const enabledSet = loadEnabledSet();
  enabledSet.delete(pluginId);
  saveEnabledSet(enabledSet);

  notifyListeners();
  return { ok: true };
}

/** Initialize — activate semua plugins yang enabled state. Dipanggil bila
 *  editor mount (untuk re-activate plugin selepas page reload). */
export function initializePlugins(): void {
  const all = getAllPlugins();
  for (const plugin of all) {
    // Check enabled state dari localStorage (not from plugin object,
    // sebab plugin.enabled might be stale after reload)
    const enabledSet = loadEnabledSet();
    if (enabledSet.has(plugin.id) && !plugin.enabled && plugin.activate) {
      try {
        const ctx = createPluginContext(plugin.id, plugin.manifest.name);
        const cleanup = plugin.activate(ctx);
        plugin.cleanup = typeof cleanup === "function" ? cleanup : undefined;
        plugin.enabled = true;
      } catch (err) {
        console.error(`[plugin:${plugin.id}] failed to activate on init:`, err);
      }
    }
  }
}

/** Cleanup semua plugins — dipanggil bila editor unmount. */
export function shutdownPlugins(): void {
  const all = getAllPlugins();
  for (const plugin of all) {
    if (plugin.enabled) {
      if (plugin.cleanup) {
        try { plugin.cleanup(); } catch {}
      }
      plugin.cleanup = undefined;
      plugin.enabled = false;
      cleanupPluginRegistrations(plugin.id);
    }
  }
}
