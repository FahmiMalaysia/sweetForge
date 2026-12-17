/**
 * gamePackageZip.ts — ZIP-based project export/import with separated assets.
 *
 * WHY THIS FILE EXISTS
 * ====================
 * The old .aegame.json format embeds all assets (images, audio, fonts) as
 * base64 data URLs INSIDE the JSON. This has three problems:
 *
 * 1. SIZE: Base64 encoding adds ~33% overhead. A 1MB PNG becomes ~1.33MB
 *    of base64 text in the JSON.
 *
 * 2. MEMORY: The entire JSON string is held in memory during parse + stringify.
 *    For a project with 50MB of assets, that's 66MB of base64 text + the
 *    parsed object tree = easily 200MB+ peak memory.
 *
 * 3. READABILITY: The .json file is unreadable — every asset is a wall of
 *    base64 characters. Hard to inspect or debug.
 *
 * The new .aegame.zip format solves all three:
 *
 *   my-game.aegame.zip
 *   ├── package.json     ← compressed game data (NO base64, just asset refs)
 *   ├── manifest.json    ← asset manifest: [{id, name, file, mime, hash, bytes}]
 *   └── assets/
 *       ├── img-001.png  ← binary file, no base64 overhead
 *       ├── snd-001.mp3
 *       └── font-001.ttf
 *
 * SIZE COMPARISON (typical project with 10MB of assets):
 *   - Old .aegame.json:  ~14 MB (10MB × 1.33 base64 + JSON overhead)
 *   - New .aegame.zip:   ~10 MB (binary assets + tiny package.json + DEFLATE)
 *   - Saving: ~30%
 *
 * Combined with the compression in gamePackageCompress.ts (strips default
 * values), the package.json inside the zip is ~50-70% smaller than the old
 * .aegame.json. Total zip size is typically 50-60% smaller.
 *
 * BACKWARD COMPATIBILITY
 * ======================
 * - Old .aegame.json files are still importable (parseGamePackage handles them).
 * - New .aegame.zip files are importable via parseGamePackageZip.
 * - The editor detects format by file extension + content type.
 */

import JSZip from "jszip";
import { buildGamePackage, parseGamePackage, stringifyGamePackage, type GamePackage } from "./gamePackage";

/** Asset entry in the zip manifest. */
export interface ZipAssetManifestEntry {
  id: string;
  name: string;
  /** Path inside the zip (e.g. "assets/img-001.png"). */
  file: string;
  mime: string;
  /** FNV-1a hash of the binary content — for dedup on import. */
  hash: string;
  bytes: number;
}

/** Manifest file inside the zip. */
export interface ZipManifest {
  version: 1;
  assets: ZipAssetManifestEntry[];
}

/**
 * Parse a data URL into { mime, base64, bytes }.
 * Returns null if not a data URL.
 */
function parseDataUrl(url: string): { mime: string; base64: string; bytes: number } | null {
  const match = /^data:([^;,]+)?(;base64)?,/i.exec(url);
  if (!match) return null;
  const mime = match[1] || "application/octet-stream";
  const isBase64 = !!match[2];
  const payload = url.slice(url.indexOf(",") + 1);
  if (!isBase64) {
    // URL-encoded data URL — decode then re-encode as base64.
    const decoded = decodeURIComponent(payload);
    const bytes = new TextEncoder().encode(decoded).length;
    return { mime, base64: btoa(decoded), bytes };
  }
  // Estimate byte length from base64 length (4 chars = 3 bytes, minus padding).
  const padding = payload.endsWith("==") ? 2 : payload.endsWith("=") ? 1 : 0;
  const bytes = Math.floor((payload.length * 3) / 4) - padding;
  return { mime, base64: payload, bytes };
}

/**
 * Convert a base64 string to a Uint8Array (binary).
 */
function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/**
 * Convert binary bytes to a base64 data URL.
 */
function bytesToDataUrl(bytes: Uint8Array, mime: string): string {
  let binary = "";
  const chunkSize = 0x8000; // 32KB chunks — avoid call stack overflow on large files.
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return `data:${mime};base64,${btoa(binary)}`;
}

/**
 * FNV-1a hash for binary content (32-bit, hex string).
 * Used for dedup — if two assets have the same hash, they're identical.
 */
function hashBytes(bytes: Uint8Array): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 0x01000193);
  }
  return `fnv1a-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

/**
 * Pick a file extension based on MIME type.
 */
function extensionForMime(mime: string): string {
  if (mime.startsWith("image/png")) return "png";
  if (mime.startsWith("image/jpeg")) return "jpg";
  if (mime.startsWith("image/webp")) return "webp";
  if (mime.startsWith("image/gif")) return "gif";
  if (mime.startsWith("image/svg")) return "svg";
  if (mime.startsWith("audio/mpeg") || mime.startsWith("audio/mp3")) return "mp3";
  if (mime.startsWith("audio/wav")) return "wav";
  if (mime.startsWith("audio/ogg")) return "ogg";
  if (mime.startsWith("font/ttf")) return "ttf";
  if (mime.startsWith("font/otf")) return "otf";
  if (mime.startsWith("font/woff2")) return "woff2";
  if (mime.startsWith("font/woff")) return "woff";
  if (mime.startsWith("application/font")) return "ttf";
  return "bin";
}

/**
 * Build a .aegame.zip Blob from a project.
 *
 * The zip contains:
 *   - package.json: compressed game data (assets have `file` instead of `url`)
 *   - manifest.json: asset manifest with hashes + sizes
 *   - assets/*: binary asset files (no base64 overhead)
 *
 * @param project The project to export
 * @param opts.fast Skip DEFLATE compression (STORE) — use for LOCAL play
 *        sessions where the zip never touches disk/network. Assets like
 *        PNG/MP3 are already compressed, so DEFLATE-9 burns 1-3s of CPU
 *        for ~0% gain and made "Play (export)" feel like server-side
 *        processing. STORE keeps the EXACT same zip structure + parse
 *        pipeline — only the compression differs.
 * @returns { blob, filename } for saving
 */
export async function buildGamePackageZip(
  project: any,
  opts?: { fast?: boolean },
): Promise<{ blob: Blob; filename: string }> {
  const result = buildGamePackage(project);
  if (!result.ready) {
    const blockers = result.issues.filter((i) => i.severity === "error");
    throw new Error(`Export preflight failed: ${blockers.map((i) => i.message).join("; ") || "validation errors"}`);
  }

  const pkg = result.package;
  const projectData = pkg.project;

  // Build asset manifest + extract binary files.
  const manifest: ZipManifest = { version: 1, assets: [] };
  const zip = new JSZip();
  const assetsFolder = zip.folder("assets");
  if (!assetsFolder) throw new Error("Failed to create assets folder in zip");

  // Deep-clone project data so we can mutate asset entries without touching original.
  const projectForZip: any = JSON.parse(JSON.stringify(projectData));
  projectForZip.assets = projectForZip.assets || [];

  const seenHashes = new Map<string, string>(); // hash → file path (for dedup)

  for (const asset of projectForZip.assets) {
    const url = String(asset.url || "");
    const parsed = parseDataUrl(url);
    if (!parsed) {
      // External URL or missing — keep as-is, don't add to assets folder.
      // The manifest entry will note it's not embedded.
      manifest.assets.push({
        id: String(asset.id || ""),
        name: String(asset.name || ""),
        file: "",
        mime: "external",
        hash: "",
        bytes: 0,
      });
      continue;
    }

    const bytes = base64ToBytes(parsed.base64);
    const hash = hashBytes(bytes);

    // Dedup: if we've seen this exact binary before, reuse the file path.
    let file = seenHashes.get(hash);
    if (!file) {
      const ext = extensionForMime(parsed.mime);
      const idx = manifest.assets.filter((a) => a.file).length + 1;
      file = `assets/asset-${String(idx).padStart(3, "0")}.${ext}`;
      assetsFolder.file(file.replace("assets/", ""), bytes);
      seenHashes.set(hash, file);
    }

    manifest.assets.push({
      id: String(asset.id || ""),
      name: String(asset.name || ""),
      file,
      mime: parsed.mime,
      hash,
      bytes: parsed.bytes,
    });

    // Replace the data URL with the file path — saves ~33% on JSON size.
    asset.url = file;
    // Keep a marker so import knows to restore from zip.
    asset._zipRef = true;
  }

  // Write package.json (compressed, no base64).
  zip.file("package.json", stringifyGamePackage({ ...pkg, project: projectForZip }));
  zip.file("manifest.json", JSON.stringify(manifest, null, 2));

  // README for humans.
  const title = String(projectData.gameSettings?.appName || projectData.name || "Applet Game");
  zip.file("README.txt", `Applet Engine Game Package\n=========================\n\nGame: ${title}\nPackage: ${projectData.gameSettings?.packageName || "(not set)"}\nExported: ${pkg.exportedAt}\nAssets: ${manifest.assets.length} files (${manifest.assets.reduce((s, a) => s + a.bytes, 0)} bytes total)\n\nTo import: open this .aegame.zip file in the Applet Engine homepage.\n`);

  const blob = await zip.generateAsync(
    opts?.fast
      ? { type: "blob", compression: "STORE" }
      : {
          type: "blob",
          compression: "DEFLATE",
          compressionOptions: { level: 9 },
        },
  );

  const safeName = String(title).trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "game";
  return { blob, filename: `${safeName}.aegame.zip` };
}

/**
 * Parse a .aegame.zip file (Blob or ArrayBuffer) back into a GamePackage.
 *
 * Reads the zip, extracts package.json + manifest.json, then for each asset
 * in the manifest, reads the binary file from the zip and converts it back
 * to a data URL. The result is a fully-restored GamePackage with `url` fields
 * populated — ready to pass to migrateProjectData.
 *
 * @param input Blob or ArrayBuffer containing the zip data
 * @returns { ok: true, package } or { ok: false, error }
 */
export async function parseGamePackageZip(input: Blob | ArrayBuffer): Promise<{ ok: true; package: GamePackage } | { ok: false; error: string }> {
  try {
    const zip = await JSZip.loadAsync(input);

    // Read package.json — this is the compressed game data with asset refs.
    const packageFile = zip.file("package.json");
    if (!packageFile) {
      return { ok: false, error: "Zip is missing package.json — not a valid .aegame.zip" };
    }
    const packageJson = await packageFile.async("string");

    // Parse using the existing parseGamePackage (handles _c:1 compression).
    const parsed = parseGamePackage(packageJson);
    if (!parsed.ok) return parsed;

    const pkg = parsed.package;

    // Read manifest.json (optional — if missing, assets are already data URLs).
    const manifestFile = zip.file("manifest.json");
    if (!manifestFile) {
      // Old-format zip without manifest — package.json already has data URLs.
      return { ok: true, package: pkg };
    }
    const manifestJson = await manifestFile.async("string");
    let manifest: ZipManifest;
    try {
      manifest = JSON.parse(manifestJson);
    } catch {
      return { ok: false, error: "manifest.json is invalid JSON." };
    }

    // Restore asset data URLs from binary files in the zip.
    if (Array.isArray(pkg.project.assets)) {
      for (const asset of pkg.project.assets) {
        if (!asset._zipRef) continue; // external URL or already a data URL
        const entry = manifest.assets.find((a) => a.id === asset.id);
        if (!entry || !entry.file) continue;
        const assetFile = zip.file(entry.file);
        if (!assetFile) {
          console.warn(`[import] Asset file missing in zip: ${entry.file}`);
          continue;
        }
        const bytes = await assetFile.async("uint8array");
        asset.url = bytesToDataUrl(bytes, entry.mime);
        delete asset._zipRef;
      }
    }

    return { ok: true, package: pkg };
  } catch (err) {
    return {
      ok: false,
      error: `Failed to read zip: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

/**
 * Detect whether a file is a .aegame.zip (binary) or .aegame.json (text).
 *
 * Used by the import handler to pick the right parser.
 *
 * @param file The File object from the file input
 * @returns "zip" | "json" | "unknown"
 */
export function detectPackageFormat(file: File): "zip" | "json" | "unknown" {
  const name = file.name.toLowerCase();
  if (name.endsWith(".zip")) return "zip";
  if (name.endsWith(".json")) return "json";
  // Fallback: check MIME type.
  if (file.type === "application/zip" || file.type === "application/x-zip-compressed") return "zip";
  if (file.type === "application/json" || file.type === "text/json") return "json";
  return "unknown";
}
