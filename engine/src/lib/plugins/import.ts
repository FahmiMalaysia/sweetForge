/**
 * Plugin Import — parse .sweet.plgn ZIP files.
 *
 * .sweet.plgn ialah ZIP archive mengandungi:
 *   ├── plugin.json   (required — manifest)
 *   ├── code.js       (NO LONGER SUPPORTED — ditolak atas sebab keselamatan)
 *   ├── README.md     (optional)
 *   └── assets/       (optional)
 *
 * SECURITY (laporan semakan: "Plugin boleh menjalankan kod JavaScript tanpa
 * perlindungan"): Versi lama jalankan code.js daripada fail import guna
 * `new Function` — kod daripada internet/file share boleh lari dalam app
 * utama (baca localStorage, fetch, dsb.) tanpa sandbox.
 *
 * Sekarang plugin adalah DATA-ONLY: manifest + assets sahaja. Fail yang
 * mengandungi code.js DITOLAK dengan mesej jelas. Built-in plugins
 * (builtins.ts) kekal — mereka first-party compiled code, bukan data import.
 *
 * Parse flow:
 *   1. User pilih file → check extension (.sweet.plgn atau .zip)
 *   2. Load ZIP dengan JSZip
 *   3. Parse plugin.json → PluginManifest
 *   4. Validate required fields (id, name, version)
 *   5. TOLAK code.js (security)
 *   6. Return Plugin data-only (belum install — caller yang install via registry)
 */

import JSZip from "jszip";
import type { Plugin, PluginActivateFn, PluginManifest } from "./types";

const VALID_FILE_EXTS = [".sweet.plgn", ".plgn", ".zip"];

/** Check filename — valid .sweet.plgn atau .zip? */
export function isPluginFile(filename: string): boolean {
  const lower = filename.toLowerCase();
  return VALID_FILE_EXTS.some((ext) => lower.endsWith(ext));
}

/** Parse dan validate plugin.json manifest. */
function parseManifest(json: any): PluginManifest {
  if (typeof json !== "object" || json === null) {
    throw new Error("plugin.json mesti objek");
  }
  if (typeof json.id !== "string" || !json.id.trim()) {
    throw new Error("plugin.json: 'id' field required (string)");
  }
  if (typeof json.name !== "string" || !json.name.trim()) {
    throw new Error("plugin.json: 'name' field required (string)");
  }
  if (typeof json.version !== "string" || !json.version.trim()) {
    throw new Error("plugin.json: 'version' field required (string)");
  }

  // Sanitize ID — lowercase, no spaces, alphanumeric + dash
  const sanitizedId = json.id
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

  return {
    id: sanitizedId,
    name: json.name.trim(),
    version: json.version.trim(),
    author: typeof json.author === "string" ? json.author.trim() : undefined,
    description: typeof json.description === "string" ? json.description.trim() : undefined,
    category: json.category,
    icon: typeof json.icon === "string" ? json.icon : undefined,
    main: typeof json.main === "string" ? json.main : "code.js",
    permissions: Array.isArray(json.permissions) ? json.permissions : undefined,
  };
}

/** Parse .sweet.plgn ZIP file → Plugin (belum install).
 *  Throws error kalau format tak betul. */
export async function parsePlgnZip(file: File | Blob): Promise<Plugin> {
  if (!file) throw new Error("Tiada file");

  // JSZip baca Blob melalui FileReader — wujud dalam browser, tetapi TIADA
  // dalam Node/test environment. Convert ke arrayBuffer sendiri supaya
  // parser berfungsi di mana-mana (perilaku sama, bytes sama).
  let input: File | Blob | ArrayBuffer = file;
  if (typeof FileReader === "undefined" && typeof file.arrayBuffer === "function") {
    input = await file.arrayBuffer();
  }

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(input);
  } catch (err) {
    throw new Error("File bukan ZIP yang valid — tak boleh parse");
  }

  // Find plugin.json (case-insensitive)
  const pluginJsonFile =
    zip.file("plugin.json") ||
    zip.file("plugin.JSON") ||
    zip.file("PLUGIN.json");
  if (!pluginJsonFile) {
    throw new Error("plugin.json tak jumpa dalam ZIP — file wajib ada");
  }

  const jsonText = await pluginJsonFile.async("string");
  let manifestJson: any;
  try {
    manifestJson = JSON.parse(jsonText);
  } catch {
    throw new Error("plugin.json tidak valid — parse JSON gagal");
  }

  const manifest = parseManifest(manifestJson);

  // SECURITY: code.js TIDAK lagi dilaksanakan. Kalau ada dalam ZIP, tolak
  // dengan mesej jelas supaya user tahu plugin jenis ini tak disokong.
  const mainFile = manifest.main || "code.js";
  const codeFile = zip.file(mainFile) || zip.file("code.js");
  if (codeFile) {
    throw new Error(
      "Plugin dengan code.js tidak lagi disokong (risiko keselamatan — kod luar tidak dilaksanakan). Plugin mesti data-only: manifest + assets sahaja."
    );
  }

  // Collect asset filenames (untuk display)
  const assets: string[] = [];
  zip.forEach((path, entry) => {
    if (!entry.dir && path.startsWith("assets/")) {
      assets.push(path);
    }
  });

  return {
    id: manifest.id,
    manifest,
    source: "imported",
    enabled: false,
    installedAt: Date.now(),
    locked: false,
    code: undefined,
    assets: assets.length > 0 ? assets : undefined,
    activate: undefined,
  };
}
