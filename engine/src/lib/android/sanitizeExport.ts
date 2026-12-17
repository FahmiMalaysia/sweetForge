/**
 * sanitizeExport.ts — security hardening untuk APK-source export.
 *
 * SECURITY (laporan semakan: "Nama projek boleh menyebabkan kod dijalankan
 * pada komputer developer"):
 *   - packageName disuntik ke build.gradle (`applicationId "..."`) — Groovy
 *     string escape = KOD GROOVY JALAN pada mesin developer semasa gradle build.
 *   - packageName disuntik ke MainActivity.java (`package ...;`) — suntikan Java.
 *   - appName/themeColor/admob ids disuntik ke capacitor.config.ts — config tu
 *     di-import ts-node oleh Capacitor CLI (`npx cap sync`) = JS jalan pada
 *     mesin developer.
 *   - packageName juga jadi laluan folder ZIP (pkgPath) — zip-slip.
 *
 * Semua nilai user-controlled mesti melalui sanitizer di sini SEBELUM disuntik.
 * Strategi: reject → fallback ke nilai selamat (jangan crash export; warn jelas).
 */

export const SAFE_FALLBACK_PACKAGE = "com.example.mygame";
export const SAFE_FALLBACK_APP_NAME = "My Game";
export const SAFE_FALLBACK_VERSION = "1.0.0";
export const SAFE_FALLBACK_COLOR = "#1a1a1a";

const SEGMENT_RE = /^[a-z][a-z0-9_]*$/;
const RESERVED_PACKAGES = new Set(["java", "javax", "android", "com.android", "org.apache"]);

/** Package name Android yang selamat: 2+ segmen lowercase, tiada ajaib.
 *  Lalai fallback = com.example.mygame. */
export function sanitizePackageName(raw: unknown): string {
  const name = String(raw ?? "").trim().toLowerCase();
  const segments = name.split(".");
  const ok =
    name.length >= 3 &&
    name.length <= 255 &&
    segments.length >= 2 &&
    segments.every((s) => SEGMENT_RE.test(s)) &&
    !RESERVED_PACKAGES.has(name);
  if (!ok) return SAFE_FALLBACK_PACKAGE;
  return name;
}

/** Nama app: buang control chars, had panjang. XML/TS escaping dibuat di
 *  template masing-masing (escapeXml / JSON.stringify) — sanitizer ini hanya
 *  pastikan nilainya string biasa yang munasabah. */
export function sanitizeAppName(raw: unknown): string {
  const name = String(raw ?? "")
    // buang control characters (newline boleh pecahkan string literal)
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .trim();
  if (!name) return SAFE_FALLBACK_APP_NAME;
  return name.slice(0, 80);
}

/** Version semver-ringkas: digit + dot (+ optional -suffix). */
export function sanitizeVersion(raw: unknown): string {
  const v = String(raw ?? "").trim();
  if (!/^\d+(\.\d+){0,3}(-[a-zA-Z0-9.]+)?$/.test(v) || v.length > 30) {
    return SAFE_FALLBACK_VERSION;
  }
  return v;
}

/** versionCode integer positif sahaja. */
export function sanitizeVersionCode(raw: unknown): number {
  const n = Math.floor(Number(raw));
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(n, 2_100_000_000 - 1);
}

/** Warna hex #RGB / #RRGGBB / #AARRGGBB. */
export function sanitizeHexColor(raw: unknown): string {
  const c = String(raw ?? "").trim();
  if (/^#[0-9a-fA-F]{3}$/.test(c) || /^#[0-9a-fA-F]{6}$/.test(c) || /^#[0-9a-fA-F]{8}$/.test(c)) {
    return c;
  }
  return SAFE_FALLBACK_COLOR;
}

/** AdMob id: hanya format rasmi ca-app-pub-…~… (app) atau ca-app-pub-…/… (unit). */
export function sanitizeAdmobId(raw: unknown, kind: "app" | "unit"): string {
  const id = String(raw ?? "").trim();
  if (kind === "app") return /^ca-app-pub-\d{16}~\d{10}$/.test(id) ? id : "";
  return /^ca-app-pub-\d{16}\/\d{10}$/.test(id) ? id : "";
}

/** Orientation lock yang dibenarkan dalam AndroidManifest. */
export function sanitizeOrientationLock(raw: unknown): string {
  const v = String(raw ?? "");
  return ["fullSensor", "landscape", "portrait", "sensorLandscape"].includes(v)
    ? v
    : "fullSensor";
}

/** Escape string untuk single-quoted TS literal — lebih ketat daripada
 *  ganti `'` semata-mata (backslash juga di-escape supaya `\';` tak tipu). */
export function escapeTsSingleQuoted(s: string): string {
  return String(s)
    .replace(/\\/g, "\\\\")
    .replace(/'/g, "\\'");
}

/** Lagi selamat: guna JSON.stringify — literal JSON ialah literal TS yang sah
 *  untuk string, dan menguruskan semua escape dengan betul. */
export function tsStringLiteral(s: string): string {
  return JSON.stringify(String(s));
}

/** Quote untuk shell command dalam README (copy-paste safe):
 *  single-quote + escape '\'' gaya POSIX. */
export function shellSingleQuote(s: string): string {
  return `'${String(s).replace(/'/g, "'\\''")}'`;
}
