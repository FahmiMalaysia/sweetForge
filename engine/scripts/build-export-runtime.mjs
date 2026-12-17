import path from "node:path";
import { execSync } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { build } from "esbuild";

const root = process.cwd();
const outdir = path.join(root, "public");
await mkdir(outdir, { recursive: true });

// FIX (P10 — stamp lapuk): cap sesuai versi runtime dijana automatik pada
// setiap build bundle. Tanpa ini, EXPORT_BUILD kekal "build 3 (2026-11-01)"
// walaupun parser skrip sudah berubah, dan tiada cara untuk tahu parser
// versi apa yang dibawa oleh APK/export lama. Override manual melalui env
// EXPORT_BUILD_OVERRIDE masih disokong.
function computeBuildStamp() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const when = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
  let rev = "";
  try {
    rev = execSync("git rev-parse --short HEAD", {
      cwd: root,
      stdio: ["ignore", "pipe", "ignore"],
    })
      .toString()
      .trim();
  } catch {
    // tiada git (contoh build di Vercel tanpa repo penuh) — tarikh sahaja
  }
  return rev ? `build ${when} (${rev})` : `build ${when}`;
}

const exportBuild =
  process.env.EXPORT_BUILD_OVERRIDE || computeBuildStamp();

await build({
  entryPoints: [path.join(root, "src/export-runtime/entry.ts")],
  outfile: path.join(outdir, "export-runtime.js"),
  bundle: true,
  format: "iife",
  platform: "browser",
  target: ["es2020"],
  minify: true,
  sourcemap: false,
  alias: { "@": path.join(root, "src") },
  legalComments: "none",
  define: { __EXPORT_BUILD__: JSON.stringify(exportBuild) },
});

console.log(`Built public/export-runtime.js (${exportBuild})`);
