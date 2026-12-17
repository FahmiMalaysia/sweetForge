/**
 * Built-in Plugins — hardcoded dalam engine source.
 *
 * Built-in plugins ni "engine plugins" — mereka dapat full PluginContext
 * access dan di-trust sepenuhnya. Mereka tak boleh di-uninstall (locked),
 * tapi boleh di-enable/disable.
 *
 * Untuk tambah built-in plugin baru: tambah entry kat BUILTIN_PLUGINS bawah.
 */

import type { Plugin, PluginActivateFn } from "./types";

/* ============================================================================
 * "No Code" Plugin — dummy / starter plugin
 * ============================================================================ *
 *
 * Ni plugin demo. Yang buat:
 *   - Log message bila activate / deactivate
 *   - Register satu UI panel kosong (display "No Code Plugin Active")
 *   - Subscribe ke engineStart / engineStop events
 *
 * Tiada sebenar effect ke game — cuma bukti yang plugin lifecycle jalan.
 * User boleh copy pattern ni untuk bina plugin sendiri.
 */
const noCodeActivate: PluginActivateFn = (ctx) => {
  ctx.log("No Code plugin activated — demo mode, no actual effect on engine.");

  // Register a UI panel — appears in editor
  ctx.registerUIPanel({
    id: "status",
    title: "No Code Status",
    icon: "Code2",
    render: () => {
      // React node — guna string untuk simplicity (PluginUIPanel.render returns any)
      // Real plugin akan import React & return JSX
      return "No Code Plugin Active ✓";
    },
  });

  // Subscribe to engine events
  ctx.on("engineStart", () => {
    ctx.log("Engine started — No Code plugin is observing.");
  });
  ctx.on("engineStop", () => {
    ctx.log("Engine stopped — No Code plugin is resting.");
  });

  // Cleanup function — dipanggil bila disable
  return () => {
    ctx.log("No Code plugin deactivated.");
  };
};

/* ============================================================================
 * Built-in plugin list
 * ============================================================================ */
export const BUILTIN_PLUGINS: Plugin[] = [
  {
    id: "no-code",
    manifest: {
      id: "no-code",
      name: "No Code",
      version: "1.0.0",
      author: "Sweet",
      description: "Demo plugin — bukti lifecycle jalan. Tiada effect sebenar pada game. Sesuai sebagai template untuk plugin lain.",
      category: "misc",
      icon: "Code2",
      permissions: ["engine.read", "ui.add"],
    },
    source: "builtin",
    enabled: false,
    installedAt: 0,
    locked: true,
    activate: noCodeActivate,
  },
];

/** Cari built-in plugin by ID. */
export function getBuiltinPlugin(id: string): Plugin | undefined {
  return BUILTIN_PLUGINS.find((p) => p.id === id);
}
