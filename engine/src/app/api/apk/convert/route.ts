import { NextRequest, NextResponse } from "next/server";
import { spawn } from "child_process";
import { promises as fs } from "fs";
import path from "path";
import os from "os";

/**
 * POST /api/apk/convert
 *
 * Multipart form:
 *   file     - ZIP hasil export dari game engine (wajib)
 *   appName  - nama aplikasi Android (pilihan; auto dari manifest.webmanifest)
 *
 * Pipeline: scripts/apk/convert.py (aapt2 + zipalign + apksigner, tanpa Gradle).
 * Balikkan APK sebagai binary attachment.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_ZIP_BYTES = 200 * 1024 * 1024;
const CONVERT_TIMEOUT_MS = 240_000;
const LOG_CAP = 65_536;

function slugifyFileName(name: string): string {
  const s = (name || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
  return s || "sweetforge-game";
}

function readResultJson(log: string): Record<string, unknown> | null {
  // convert.py prints json.dumps({...}) which pads ": " after colons.
  const match = log.match(/\{\s*"result"\s*:\s*"ok"[^\n]*\}/);
  if (!match) return null;
  try {
    return JSON.parse(match[0]);
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  let job = "";
  try {
    const form = await req.formData();
    const file = form.get("file");
    const appNameRaw = form.get("appName");
    const appName =
      typeof appNameRaw === "string" ? appNameRaw.trim().slice(0, 60) : "";

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Tiada fail dimuat naik. Pilih fail ZIP hasil export." },
        { status: 400 },
      );
    }
    if (file.size === 0) {
      return NextResponse.json({ error: "Fail ZIP kosong." }, { status: 400 });
    }
    if (file.size > MAX_ZIP_BYTES) {
      return NextResponse.json(
        { error: "Fail ZIP terlalu besar (had 200 MB)." },
        { status: 413 },
      );
    }
    const magic = new Uint8Array(await file.slice(0, 2).arrayBuffer());
    if (magic.length < 2 || magic[0] !== 0x50 || magic[1] !== 0x4b) {
      return NextResponse.json(
        { error: "Fail yang dimuat naik bukan fail ZIP." },
        { status: 400 },
      );
    }

    job = path.join(
      os.tmpdir(),
      `apk-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    );
    await fs.mkdir(job, { recursive: true });

    const zipPath = path.join(job, "upload.zip");
    await fs.writeFile(zipPath, Buffer.from(await file.arrayBuffer()));
    const outPath = path.join(job, "game.apk");

    const script = path.join(process.cwd(), "scripts", "apk", "convert.py");
    const args = [script, "--zip", zipPath, "--out", outPath];
    if (appName) args.push("--app-name", appName);

    const { code, log } = await new Promise<{ code: number; log: string }>(
      (resolve) => {
        const child = spawn("python3", args, {
          cwd: process.cwd(),
          timeout: CONVERT_TIMEOUT_MS,
        });
        let log = "";
        child.stdout?.on("data", (d: Buffer) => {
          if (log.length < LOG_CAP) log += d.toString();
        });
        child.stderr?.on("data", (d: Buffer) => {
          if (log.length < LOG_CAP) log += d.toString();
        });
        child.on("close", (c) => resolve({ code: c ?? -1, log }));
        child.on("error", (e) => resolve({ code: -1, log: log + String(e) }));
      },
    );

    if (code !== 0) {
      return NextResponse.json(
        {
          error: "Penukaran ke APK gagal. Semak butiran di bawah.",
          detail: log.trim().slice(-1200),
        },
        { status: 500 },
      );
    }

    const apk = await fs.readFile(outPath);
    const info = readResultJson(log) || {};
    const apkName = `${slugifyFileName(
      typeof info.app_name === "string" ? info.app_name : "",
    )}.apk`;

    return new NextResponse(new Uint8Array(apk), {
      headers: {
        "Content-Type": "application/vnd.android.package-archive",
        "Content-Disposition": `attachment; filename="${apkName}"; filename*=UTF-8''${encodeURIComponent(
          apkName,
        )}`,
        "Cache-Control": "no-store",
        "X-Apk-Info": encodeURIComponent(JSON.stringify(info)),
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: "Kesilapan pelayan semasa penukaran.", detail: String(err) },
      { status: 500 },
    );
  } finally {
    if (job) {
      fs.rm(job, { recursive: true, force: true }).catch(() => {});
    }
  }
}
