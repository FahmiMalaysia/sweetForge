/**
 * refresh-demo-export.ts — jana semula public/demo-export dengan KERNEL
 * RUNTIME SEMASA (public/export-runtime.js).
 *
 * PUNCA: demo-export dalam repo dibina sekali (runtime pra-P10 — TANPA
 * stamp versi). Sesiapa yang menukar demo-export itu kepada APK mendapat
 * parser Python-like LAMA → "bug syntax muncul di APK tapi tak wujud di
 * engine". Skrip ini menyegerakkan demo-export dengan snapshot semasa.
 *
 * Jalankan dari akar engine:  bun scripts/refresh-demo-export.ts
 * (atau node selepas transpile — bun dipilih sebab ia boleh import .ts
 * webExportClient terus, termasuk alias "@/".)
 */
import { promises as fs } from "fs";
import path from "path";
import {
  buildStandaloneIndexHtml,
  capacitorStubs,
  serviceWorker,
  arrayBufferToBase64,
} from "../src/lib/webExportClient";

const ROOT = process.cwd();
const DEMO = path.join(ROOT, "public", "demo-export");
const RUNTIME = path.join(ROOT, "public", "export-runtime.js");

async function readJson(p: string) {
  return JSON.parse(await fs.readFile(p, "utf8"));
}

async function main() {
  const runtimeJs = await fs.readFile(RUNTIME, "utf8");
  const stamp = runtimeJs.match(/build \d{4}-\d{2}-\d{2} \d{2}:\d{2}/)?.[0] ?? "tiada-stamp";

  // Metadata demo (manifest.webmanifest dibina daripada Game Settings).
  const manifest = await readJson(path.join(DEMO, "manifest.webmanifest"));
  const title = String(manifest.name || "SweetForge Game");
  const themeColor = String(manifest.theme_color || manifest.background_color || "#1e1e1e");
  const orientation = manifest.orientation === "portrait" ? "portrait" : "landscape";

  // displayMode daripada game-package (Game Settings).
  let displayMode = "cover";
  try {
    const gp = await fs.readFile(path.join(DEMO, "game-package.js"), "utf8");
    const jsonText = gp.replace(/^window\.__APPLET_GAME_PACKAGE__\s*=\s*/, "").replace(/;\s*$/, "");
    const pkg = JSON.parse(jsonText.replace(/<\\\//g, "</"));
    displayMode = String(pkg?.project?.gameSettings?.displayMode || "cover");
  } catch {
    // kekal default
  }

  // Box2D WASM: UMD js sebagai teks, binari .wasm sebagai base64.
  const embeddedWasm: Record<string, string> = {};
  const embeddedBox2DJs: Record<string, string> = {};
  for (const file of ["Box2D.js", "Box2D.simd.js", "Box2D.wasm", "Box2D.simd.wasm"]) {
    try {
      const buf = await fs.readFile(path.join(DEMO, "wasm", file));
      if (file.endsWith(".wasm")) embeddedWasm[file] = arrayBufferToBase64(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
      else embeddedBox2DJs[file] = buf.toString("utf8");
    } catch {
      console.warn(`[refresh-demo] ${file} tiada — dilangkau`);
    }
  }

  // Pakej game inline (kekal sama — hanya runtime yang ditambah baik).
  const inlinePackage = await fs.readFile(path.join(DEMO, "game-package.js"), "utf8");

  const html = buildStandaloneIndexHtml({
    title,
    themeColor,
    orientation,
    displayMode,
    hasSplash: false,
    hasIcon: false,
    embeddedWasm,
    embeddedBox2DJs,
    inlineRuntime: runtimeJs,
    inlineStubs: capacitorStubs(),
    inlinePackage,
  });

  await fs.writeFile(path.join(DEMO, "index.html"), html);
  await fs.writeFile(path.join(DEMO, "game-runtime.js"), runtimeJs);
  await fs.writeFile(path.join(DEMO, "capacitor-stubs.js"), capacitorStubs());
  await fs.writeFile(path.join(DEMO, "service-worker.js"), serviceWorker(false, false, true));

  console.log(`[refresh-demo] demo-export disegarkan (runtime ${stamp}).`);
}

main().catch((e) => {
  console.error("[refresh-demo] GAGAL:", e);
  process.exit(1);
});
