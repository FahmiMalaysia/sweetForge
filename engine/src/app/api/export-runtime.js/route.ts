import { promises as fs } from "fs";
import path from "path";
import { NextResponse } from "next/server";
import { extractRuntimeStamp } from "@/lib/exportRuntimeStamp";

/**
 * GET /api/export-runtime.js
 *
 * PENGENCENG "BUG DI APK TAPI TIADA DI ENGINE" (kernel beku vs kernel hidup):
 * export ZIP/APK menyalin snapshot `public/export-runtime.js` ke dalam
 * game-runtime.js. Snapshot itu HANYA dibina semula oleh
 * scripts/build-export-runtime.mjs (pretest/prebuild). Semasa pembangunan
 * (next dev), jika sumber runtime berubah tetapi snapshot tidak dibina
 * semula, SEMUA export selepas itu membawa parser/kernel LAPUK — bug yang
 * tidak wujud di engine (yang hidup dari sumber) muncul di APK.
 *
 * Route ini menjadi satu-satunya punca runtime untuk export:
 *  1. Baca snapshot sedia ada.
 *  2. Dalam dev: jika mana-mana sumber runtime (src/export-runtime,
 *     src/lib) lebih baharu daripada snapshot → BINA SEMULA dengan esbuild
 *     (konfigurasi sama dengan build-export-runtime.mjs), tulis balik ke
 *     public/, dan hidangkan yang segar.
 *  3. Dalam production (Vercel/next start): snapshot dijamin segar oleh
 *     `prebuild` (npm run build) — hidangkan statik sahaja (tiada esbuild
 *     pada runtime serverless).
 *  4. Sekiranya rebuild gagal, snapshot sedia ada tetap dihidangkan
 *     (dengan header X-Runtime-Fresh: 0) — export tidak pernah gagal
 *     sebab route ini.
 *
 * Header tindanan: X-Runtime-Stamp (cap versi), X-Runtime-Fresh (1/0).
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ROOT = process.cwd();
const OUT_FILE = path.join(ROOT, "public", "export-runtime.js");
const ENTRY = path.join(ROOT, "src", "export-runtime", "entry.ts");
const SOURCE_EXT = new Set([".ts", ".tsx"]);

let rebuildPromise: Promise<void> | null = null;

function computeBuildStamp(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const when = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { execSync } = require("child_process") as typeof import("child_process");
    const rev = execSync("git rev-parse --short HEAD", {
      cwd: ROOT,
      stdio: ["ignore", "pipe", "ignore"],
    }).toString().trim();
    return rev ? `build ${when} (${rev})` : `build ${when}`;
  } catch {
    return `build ${when}`;
  }
}

async function newestSourceMtime(dir: string, depth = 0): Promise<number> {
  let newest = 0;
  if (depth > 6) return newest;
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return newest;
  }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      newest = Math.max(newest, await newestSourceMtime(full, depth + 1));
      continue;
    }
    if (!SOURCE_EXT.has(path.extname(e.name))) continue;
    // Fail ujian bukan sebahagian bundle runtime — abaikan supaya
    // penyuntingan ujian tidak mencetuskan rebuild tanpa guna.
    if (/\.test\.|\.spec\./.test(e.name)) continue;
    try {
      const st = await fs.stat(full);
      newest = Math.max(newest, st.mtimeMs);
    } catch {
      // fail hilang secara rentetan — abaikan
    }
  }
  return newest;
}

async function snapshotIsStale(): Promise<boolean> {
  try {
    const st = await fs.stat(OUT_FILE);
    // Banding dengan pokok sumber runtime penuh (src) — merangkumi
    // src/export-runtime, src/lib (parser, runtime-core, gamePackage...).
    const newestSrc = await newestSourceMtime(path.join(ROOT, "src"));
    return newestSrc > st.mtimeMs;
  } catch {
    return true; // snapshot tiada langsung
  }
}

async function rebuildSnapshot(): Promise<void> {
  const esbuild = (await import("esbuild")) as unknown as typeof import("esbuild");
  const buildMod = (esbuild.default ?? esbuild) as typeof import("esbuild");
  await buildMod.build({
    entryPoints: [ENTRY],
    outfile: OUT_FILE,
    bundle: true,
    format: "iife",
    platform: "browser",
    target: ["es2020"],
    minify: true,
    sourcemap: false,
    alias: { "@": path.join(ROOT, "src") },
    legalComments: "none",
    define: { __EXPORT_BUILD__: JSON.stringify(computeBuildStamp()) },
    logLevel: "silent",
  });
}

async function ensureFreshSnapshot(): Promise<void> {
  if (process.env.NODE_ENV === "production") return; // prebuild jamin segar
  if (!(await snapshotIsStale())) return;
  if (!rebuildPromise) {
    rebuildPromise = rebuildSnapshot().finally(() => {
      rebuildPromise = null;
    });
  }
  await rebuildPromise;
}

export async function GET() {
  let fresh = true;
  let bytes: Buffer | null = null;
  try {
    await ensureFreshSnapshot();
  } catch (err) {
    console.error("[export-runtime] rebuild gagal — guna snapshot sedia ada:", err);
    fresh = false;
  }
  try {
    bytes = await fs.readFile(OUT_FILE);
  } catch {
    bytes = null;
  }
  if (!bytes) {
    return NextResponse.json(
      {
        error:
          "export-runtime.js tidak dijumpai dan rebuild gagal. Jalankan `node scripts/build-export-runtime.mjs`.",
      },
      { status: 503 },
    );
  }
  const stamp = extractRuntimeStamp(bytes.toString("utf8")) || "tiada-stamp";
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Runtime-Stamp": stamp,
      "X-Runtime-Fresh": fresh ? "1" : "0",
    },
  });
}
