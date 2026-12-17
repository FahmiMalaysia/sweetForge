/**
 * Runtime stamp helpers — waris daripada FIX (P10 — stamp lapuk).
 *
 * Setiap bundle export-runtime membawa cap versi yang dijana
 * scripts/build-export-runtime.mjs melalui define __EXPORT_BUILD__,
 * contoh: "build 2026-12-01 12:23 (fcfce5c)". Cap ini dilog oleh runtime
 * semasa boot ("[Applet] runtime build: ...") dan boleh diekstrak semula
 * daripada JS mentah untuk tahu versi parser/kernel yang dibawa oleh
 * satu export ZIP / APK — tanpa perlu jalankan JS itu.
 *
 * Kenapa penting: APK membawa SNAPSHOT runtime pada masa export. Jika
 * snapshot lapuk berbanding sumber (src/lib/scriptEngine.ts dll.), parser
 * Python-like dalam APK lebih tua → "bug syntax muncul di APK tapi tak
 * wujud di engine". Cap versi membolehkan kami mengesan kes itu secara
 * terang-terangan (lihat /api/export-runtime.js + convert.py).
 */

/** Cap versi runtime, cth "build 2026-12-01 12:23 (fcfce5c)". */
export const RUNTIME_STAMP_RE =
  /build \d{4}-\d{2}-\d{2} \d{2}:\d{2}(?: \([0-9a-f]+\))?/;

/**
 * Ekstrak cap versi runtime daripada kandungan JS runtime (mentah).
 * Pulangkan null jika JS itu terlalu lama (pra-P10) dan tiada cap.
 */
export function extractRuntimeStamp(runtimeJs: string): string | null {
  const m = runtimeJs.match(RUNTIME_STAMP_RE);
  return m ? m[0] : null;
}
