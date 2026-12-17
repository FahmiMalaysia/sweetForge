/**
 * splashConfig.ts — SATU SUMBER logik splash screen (v1.3.0 "Splash Studio").
 *
 * WHY THIS EXISTS
 * ===============
 * Sebelum v1.3.0, markup splash ditulis keras dalam buildStandaloneIndexHtml
 * dan salinan kedua dalam komponen React SplashOverlay — dua templat yang
 * boleh lari (masalah "dua engine" yang user adu sebelum ini). Modul ini
 * jadikan SATU fungsi penjana (renderSplashBundle) yang dipakai oleh:
 *   1. Templat export (webExportClient.buildStandaloneIndexHtml) → APK/Web
 *   2. Komponen React SplashOverlay → Run / Play editor (parity 100%)
 *   3. Pratonton langsung dalam Game Settings (SplashSettings)
 * Semua tiga papar CSS/kandungan yang SAMA — pratonton jujur, templat tak
 * boleh lari lagi.
 *
 * Skema diilhamkan kajian engine besar (lihat dokumen R&D Splash Screen):
 * - Unity: tempoh minimum per-logo, animasi (Static/Dolly/Pan/Zoom), overlay
 * - Godot: minimum boot splash display time (ms), bg color, fullsize
 * - Android 12+: background warna + icon beranim + exit fade
 * Semua dilaksanakan pada lapisan web (CSS/JS inline) — jalan sama di APK,
 * editor Run dan halaman Play tanpa plugin native.
 */

export type SplashContentMode = "image" | "icon" | "text" | "none";
import { DEFAULT_SPLASH_LOGO_DATA_URL } from "./defaultSplashLogo";
export type SplashBgMode = "color" | "gradient" | "image";
export type SplashBgFit = "cover" | "contain";
export type SplashLogoPosition = "center" | "lower";
export type SplashEnterAnim = "none" | "fade" | "zoom" | "slide";
/** 8 orientasi gradient Android (GradientDrawable.Orientation) — dipra-kira
 *  supaya splash NATIVE (MainActivity) dan splash CSS sama arah tanpa math
 *  di sisi Android. Susunan mengikut SEKTOR 45° (index 0 = φ 0° = LEFT_RIGHT,
 *  1 = 45° = BL_TR, ... 7 = 315° = TL_BR) supaya cssAngleToAndroidOrientation
 *  boleh petakan dengan Math.round(φ/45) % 8 terus. */
export const ANDROID_GRADIENT_ORIENTATIONS = [
  "LEFT_RIGHT", "BL_TR", "BOTTOM_TOP", "BR_BL",
  "RIGHT_LEFT", "TR_BL", "TOP_BOTTOM", "TL_BR",
] as const;
export type AndroidGradientOrientation = (typeof ANDROID_GRADIENT_ORIENTATIONS)[number];

/**
 * CSS gradient angle (deg, ikut jam dari atas) → orientasi Android terdekat.
 * CSS: 0=ke atas, 90=ke kanan. Android CCW dari kanan: φ = (90 - θ) mod 360.
 * 8 sektor 45° dipetakan ke enum GradientDrawable.Orientation (URUTAN enum:
 * BL_TR, BOTTOM_TOP, BR_BL, RIGHT_LEFT, TR_BL, TOP_BOTTOM, TL_BR, LEFT_RIGHT).
 */
export function cssAngleToAndroidOrientation(angleDeg: number): AndroidGradientOrientation {
  // Vektor arah CSS θ: (sinθ, -cosθ). Vektor Android φ: (cosφ, -sinφ).
  // φ = (90 - θ) mod 360 → sektor 45° → index enum.
  const phi = ((90 - angleDeg) % 360 + 360) % 360;
  const idx = Math.round(phi / 45) % 8;
  return ANDROID_GRADIENT_ORIENTATIONS[idx];
}

/** Knob yang dev kawal dalam Splash Studio (Game Settings). */
export interface SplashConfig {
  /** v1.5.14: splash dipaparkan? false = tiada splash langsung (Play, web
   *  export dan APK). Projek lama tanpa medan ini = true. (Unity: "Show
   *  Splash Screen"; Godot: boot_splash/show_image.) */
  enabled: boolean;
  /** Kandungan utama: imej custom / icon app / nama game (teks) / kosong. */
  mode: SplashContentMode;
  /** TEMPOH splash (ms), 0..10000 — splash kekal SEKURANG-KURANGNYA selama
   *  ini, dikira dari saat ia muncul; jika game masih memuat ia tunggu
   *  sehingga sedia (Godot: boot_splash/minimum_display_time; Unity: Logo
   *  Duration). 0 = hilang sebaik game sedia. */
  minDurationMs: number;
  /** Durasi fade-out (ms). 0..2000. */
  fadeOutMs: number;
  /** Latar: warna pepejal / gradient 2 warna / imej. */
  bg: SplashBgMode;
  /** Warna latar mod color. Kosong = guna themeColor (undur v1.2.0). */
  bgColor: string;
  /** Gradient: warna mula, warna akhir, sudut (deg). */
  gradientFrom: string;
  gradientTo: string;
  gradientAngle: number;
  /** Mod imej latar: cover (isi penuh, crop) / contain (penuh, letterbox). */
  bgFit: SplashBgFit;
  /** Saiz logo — % LEBAR SKRIN sebenar (5..100). v1.5.14: CSS kini guna
   *  unit cqw; dahulu `max-width:%` pada bekas shrink-to-fit → saiz logo di
   *  Play bergantung pada saiz asal imej, bukan pada nilai ini. */
  logoScalePct: number;
  /** Kedudukan menegak kandungan. */
  logoPosition: SplashLogoPosition;
  /** Radius sudut logo (px pada lebar rujukan 390px). 0..48. */
  cornerRadius: number;
  /** Papar nama game di bawah logo/kandungan. */
  showAppName: boolean;
  /** Teks pilihan di bawah nama. */
  tagline: string;
  /** Animasi masuk kandungan. */
  enterAnim: SplashEnterAnim;
  /** Warna huruf untuk nama/tagline/teks. Hex. */
  textColor: string;
  /** Kawalan posisi teks (nama+tagline) — anjakan mendatar, % lebar skrin
   *  (-40..40). Positif = ke kanan. 0 = ikut layout default (bawah logo). */
  captionOffsetXPct: number;
  /** Kawalan posisi teks — anjakan menegak, % tinggi skrin (-40..40).
   *  Positif = ke bawah. 0 = ikut layout default. */
  captionOffsetYPct: number;
  /** Saiz huruf nama+tagline — % berbanding saiz default (30..200). */
  captionScalePct: number;
}

/** Had tempoh (ms) — dikongsi oleh normalize + UI supaya medan input dan
 *  klam tak boleh lari. */
export const SPLASH_DURATION_MAX_MS = 10000;
export const SPLASH_FADE_MAX_MS = 2000;
/** Jaring keselamatan: jika runtime tak pernah mengisyaratkan sedia (ralat
 *  boot), splash dibuang selepas ini supaya ralat kelihatan. BUKAN tempoh
 *  splash — dahulu "fallback 3s" di sini yang menentukan tempoh sebenar di
 *  export/APK (lihat SPLASH_READY_FLAG). */
export const SPLASH_SAFETY_MS = 20000;
/**
 * Bendera global yang diset runtime SEJURUS SEBELUM event "applet:ready".
 * PEPIJAT LAMA (v1.3–v1.5.13): dalam export standalone / APK, runtime boot
 * SEGERAK semasa <script> runtime dinilai dan menghantar "applet:ready"
 * SEBELUM skrip splash mendaftar pendengarnya → event terlepas → splash
 * hanya hilang melalui fallback 3000ms. Hasilnya tempoh 0–3s yang dev set
 * TIDAK memberi kesan (sentiasa ~3s) di web export & APK, sedangkan Play
 * editor mengikut tetapan. Kini skrip splash didaftar SEBELUM runtime dan
 * juga menyemak bendera ini — mustahil terlepas.
 */
export const SPLASH_READY_FLAG = "__APPLET_READY__";

/** Baki masa (ms) sebelum splash boleh hilang: tempoh − masa sudah berlalu. */
export function splashRemainingMs(durationMs: number, elapsedMs: number): number {
  return Math.max(0, durationMs - Math.max(0, elapsedMs));
}

export const DEFAULT_SPLASH_CONFIG: SplashConfig = {
  enabled: true,
  mode: "image",
  minDurationMs: 1500,
  fadeOutMs: 300,
  bg: "color",
  // v1.4.5 (permintaan user): background HITAM sebagai default splash.
  bgColor: "#000000",
  gradientFrom: "#1e1e1e",
  gradientTo: "#3d2f4f",
  gradientAngle: 160,
  bgFit: "cover",
  // v1.4.5 (permintaan user): logo default saiz 20% (dulu 40%).
  logoScalePct: 20,
  logoPosition: "center",
  cornerRadius: 0,
  showAppName: false,
  tagline: "",
  enterAnim: "fade",
  textColor: "#ffffff",
  captionOffsetXPct: 0,
  captionOffsetYPct: 0,
  captionScalePct: 100,
};

const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const DATAURL_RE = /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/;
/** Lebar rujukan untuk unit cqw (px → cqw): cornerRadius 12px @390px ≈ 3.08cqw. */
const REF_WIDTH = 390;

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function hexColor(v: unknown, fallback: string): string {
  return typeof v === "string" && HEX_RE.test(v) ? v : fallback;
}

function dataUrl(v: unknown): string | null {
  return typeof v === "string" && DATAURL_RE.test(v) ? v : null;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Gabung config raw (dari projek) dengan default + klam semua nilai. */
export function normalizeSplashConfig(raw?: Partial<SplashConfig> | null): SplashConfig {
  const r = raw || {};
  const mode: SplashContentMode =
    r.mode === "icon" || r.mode === "text" || r.mode === "none" || r.mode === "image" ? r.mode : "image";
  return {
    enabled: r.enabled !== false,
    mode,
    minDurationMs: clampNum(r.minDurationMs, 0, SPLASH_DURATION_MAX_MS, DEFAULT_SPLASH_CONFIG.minDurationMs),
    fadeOutMs: clampNum(r.fadeOutMs, 0, SPLASH_FADE_MAX_MS, DEFAULT_SPLASH_CONFIG.fadeOutMs),
    bg: r.bg === "gradient" || r.bg === "image" || r.bg === "color" ? r.bg : "color",
    bgColor: hexColor(r.bgColor, DEFAULT_SPLASH_CONFIG.bgColor),
    gradientFrom: hexColor(r.gradientFrom, DEFAULT_SPLASH_CONFIG.gradientFrom),
    gradientTo: hexColor(r.gradientTo, DEFAULT_SPLASH_CONFIG.gradientTo),
    gradientAngle: clampNum(r.gradientAngle, 0, 360, DEFAULT_SPLASH_CONFIG.gradientAngle),
    bgFit: r.bgFit === "contain" ? "contain" : "cover",
    logoScalePct: clampNum(r.logoScalePct, 5, 100, DEFAULT_SPLASH_CONFIG.logoScalePct),
    logoPosition: r.logoPosition === "lower" ? "lower" : "center",
    cornerRadius: clampNum(r.cornerRadius, 0, 48, DEFAULT_SPLASH_CONFIG.cornerRadius),
    showAppName: !!r.showAppName,
    tagline: typeof r.tagline === "string" ? r.tagline.slice(0, 120) : "",
    enterAnim:
      r.enterAnim === "none" || r.enterAnim === "zoom" || r.enterAnim === "slide" ? r.enterAnim : "fade",
    textColor: hexColor(r.textColor, DEFAULT_SPLASH_CONFIG.textColor),
    captionOffsetXPct: clampNum(r.captionOffsetXPct, -40, 40, DEFAULT_SPLASH_CONFIG.captionOffsetXPct),
    captionOffsetYPct: clampNum(r.captionOffsetYPct, -40, 40, DEFAULT_SPLASH_CONFIG.captionOffsetYPct),
    captionScalePct: clampNum(r.captionScalePct, 30, 200, DEFAULT_SPLASH_CONFIG.captionScalePct),
  };
}

/** Input struktur minimum untuk resolveSplash — subset GameSettings. */
export interface SplashSettingsInput {
  splashConfig?: Partial<SplashConfig> | null;
  splashScreen?: string;
  appIcon?: string;
  appName?: string;
  themeColor?: string;
  splashBgImage?: string;
}

/** Hasil resolve — semua nilai sah & siap diguna untuk CSS/HTML. */
export interface ResolvedSplash {
  active: boolean;
  mode: SplashContentMode;
  /** Data URL untuk mod image/icon; null untuk text/none. */
  imageSrc: string | null;
  /** Kandungan teks untuk mod text; null selainnya. */
  text: string | null;
  /** Nama game di bawah kandungan (bila showAppName). "" = tiada. */
  nameText: string;
  tagline: string;
  /** Nilai CSS `background` untuk elemen #splash. */
  bgCss: string;
  minDurationMs: number;
  fadeOutMs: number;
  logoScalePct: number;
  logoPosition: SplashLogoPosition;
  /** Radius sudut dalam cqw (css) + nilai asal (untuk kelas sf-round). */
  cornerRadius: number;
  cornerRadiusCqw: string;
  enterAnim: SplashEnterAnim;
  textColor: string;
  /** Kawalan posisi teks (nama+tagline) — lihat SplashConfig. */
  captionOffsetXPct: number;
  captionOffsetYPct: number;
  captionScalePct: number;
}

/**
 * Resolve konfigurasi splash daripada GameSettings — SATU titik keputusan:
 * - Undur v1.2.0: projek lama tanpa splashConfig → mod image dengan default
 *   (tempoh min 1500ms).
 * - v1.4.5 (permintaan user): mod image/icon TANPA imej → jatuh ke LOGO
 *   DEFAULT engine (DEFAULT_SPLASH_LOGO_DATA_URL) — splash aktif sentiasa,
 *   saiz 20% + latar hitam (default config). Dev yang dah ubah splash boleh
 *   dapat balik default ini melalui butang Reset di Splash Studio.
 * - Mod none sentiasa aktif (latar sahaja). Mod text tanpa nama → tidak
 *   aktif (tiada apa untuk papar).
 */
export function resolveSplash(gs: SplashSettingsInput): ResolvedSplash {
  const cfg = normalizeSplashConfig(gs.splashConfig);
  const themeFallback = hexColor(gs.themeColor, "#1e1e1e");
  const appName = typeof gs.appName === "string" ? gs.appName.trim() : "";

  // Kandungan
  let imageSrc: string | null = null;
  let text: string | null = null;
  let active = true;
  if (cfg.mode === "image") {
    imageSrc = dataUrl(gs.splashScreen) || DEFAULT_SPLASH_LOGO_DATA_URL;
    active = true;
  } else if (cfg.mode === "icon") {
    imageSrc = dataUrl(gs.appIcon) || DEFAULT_SPLASH_LOGO_DATA_URL;
    active = true;
  } else if (cfg.mode === "text") {
    text = appName || null;
    active = !!text;
  } // mode "none": sentiasa aktif (latar sahaja)
  if (!cfg.enabled) active = false; // v1.5.14: suis utama

  // Latar
  let bgCss: string;
  if (cfg.bg === "gradient") {
    bgCss = `linear-gradient(${cfg.gradientAngle}deg, ${cfg.gradientFrom}, ${cfg.gradientTo})`;
  } else if (cfg.bg === "image") {
    const bgImage = dataUrl(gs.splashBgImage);
    bgCss = bgImage
      ? `url("${bgImage}") center/${cfg.bgFit} no-repeat`
      : hexColor(cfg.bgColor, themeFallback);
  } else {
    bgCss = hexColor(cfg.bgColor, themeFallback);
  }

  return {
    active,
    mode: cfg.mode,
    imageSrc,
    text,
    nameText: cfg.showAppName ? appName : "",
    tagline: cfg.tagline.trim(),
    bgCss,
    minDurationMs: cfg.minDurationMs,
    fadeOutMs: cfg.fadeOutMs,
    logoScalePct: cfg.logoScalePct,
    logoPosition: cfg.logoPosition,
    cornerRadius: cfg.cornerRadius,
    cornerRadiusCqw: `${(cfg.cornerRadius / (REF_WIDTH / 100)).toFixed(2)}cqw`,
    enterAnim: cfg.enterAnim,
    textColor: cfg.textColor,
    captionOffsetXPct: cfg.captionOffsetXPct,
    captionOffsetYPct: cfg.captionOffsetYPct,
    captionScalePct: cfg.captionScalePct,
  };
}

export interface SplashBundle {
  /** CSS penuh untuk .sf-splash + children + keyframes. Suntik dalam <style>. */
  css: string;
  /** Kandungan DALAM #splash (tanpa elemen #splash itu sendiri). */
  innerHtml: string;
  /** Nilai background untuk #splash. */
  bgCss: string;
  minDurationMs: number;
  fadeOutMs: number;
  /** <script> hide untuk templat export (React ada logik hide sendiri). */
  hideScript: string;
}

/**
 * Satu templat splash: CSS + innerHTML + skrip hide. Dipakai oleh templat
 * export, komponen React dan pratonton modal — jadi paparan sentiasa sama.
 */
export function renderSplashBundle(r: ResolvedSplash): SplashBundle | null {
  if (!r.active) return null;

  const pct = r.logoScalePct;
  const textCqw = Math.min(20, Math.max(4, 9 * (pct / 40))).toFixed(2);
  const parts: string[] = [];

  if (r.imageSrc) {
    const round = r.cornerRadius > 0 ? " sf-round" : "";
    parts.push(`<img class="sf-splash-logo${round}" src="${r.imageSrc}" alt="">`);
  } else if (r.text) {
    parts.push(`<div class="sf-splash-text">${escapeHtml(r.text)}</div>`);
  }
  // Kapsyen (nama + tagline) dibalut dalam .sf-splash-caption supaya kedua-dua
  // baris boleh digerakkan SATU kawalan posisi (X/Y) oleh dev.
  const captionParts: string[] = [];
  if (r.nameText) {
    captionParts.push(`<div class="sf-splash-name">${escapeHtml(r.nameText)}</div>`);
  }
  if (r.tagline) {
    captionParts.push(`<div class="sf-splash-tagline">${escapeHtml(r.tagline)}</div>`);
  }
  if (captionParts.length) {
    parts.push(`<div class="sf-splash-caption">${captionParts.join("")}</div>`);
  }

  const animClass = r.enterAnim === "none" ? "" : ` sf-anim-${r.enterAnim}`;
  const innerHtml = `<div class="sf-splash-inner${animClass}">${parts.join("")}</div>`;

  const css = [
    `.sf-splash{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;opacity:1;transition:opacity ${r.fadeOutMs}ms ease;container-type:size;font-family:Arial,Helvetica,sans-serif}`,
    `.sf-splash.sf-pos-lower{justify-content:flex-end;padding-bottom:9cqh}`,
    `.sf-splash-inner{display:flex;flex-direction:column;align-items:center;gap:3cqw;max-width:86cqw}`,
    `.sf-splash-inner.sf-anim-fade{animation:sfSplashFade .45s ease-out both}`,
    `.sf-splash-inner.sf-anim-zoom{animation:sfSplashZoom .55s cubic-bezier(.22,1,.36,1) both}`,
    `.sf-splash-inner.sf-anim-slide{animation:sfSplashSlide .5s cubic-bezier(.22,1,.36,1) both}`,
    // v1.5.14: lebar logo = pct% LEBAR SKRIN (cqw), tinggi ikut nisbah imej,
    // dihadkan 58% tinggi skrin. Sama di pratonton, Play, web dan APK.
    `.sf-splash-logo{width:${pct}cqw;height:auto;max-width:86cqw;max-height:58cqh;object-fit:contain}`,
    `.sf-splash-logo.sf-round{border-radius:${r.cornerRadiusCqw}}`,
    `.sf-splash-text{font-size:26px;font-size:${textCqw}cqw;font-weight:700;letter-spacing:.06em;color:${r.textColor};text-align:center;text-shadow:0 2px 12px rgba(0,0,0,.35)}`,
    `.sf-splash-name{font-size:14px;font-size:4.6cqw;font-weight:700;letter-spacing:.08em;color:${r.textColor};text-align:center}`,
    `.sf-splash-tagline{font-size:11px;font-size:3cqw;color:${r.textColor};opacity:.75;text-align:center}`,
    `.sf-splash-caption{display:flex;flex-direction:column;align-items:center;gap:1cqw;transform:translate(${r.captionOffsetXPct.toFixed(2)}cqw,${r.captionOffsetYPct.toFixed(2)}cqh) scale(${(r.captionScalePct / 100).toFixed(2)});transform-origin:center center}`,
    `@keyframes sfSplashFade{from{opacity:0}to{opacity:1}}`,
    `@keyframes sfSplashZoom{from{opacity:0;transform:scale(.86)}to{opacity:1;transform:scale(1)}}`,
    `@keyframes sfSplashSlide{from{opacity:0;transform:translateY(26px)}to{opacity:1;transform:none}}`,
  ].join("\n");

  // SKRIP SPLASH (v1.5.14) — diletak SEJURUS SELEPAS markup #splash, iaitu
  // SEBELUM <script> runtime (lihat buildStandaloneIndexHtml):
  //   1. t0 diambil di sini → tempoh dikira dari saat splash muncul.
  //   2. Pendengar "applet:ready" didaftar sebelum runtime boot, DAN bendera
  //      SPLASH_READY_FLAG disemak — event yang dihantar segerak tak terlepas.
  //   3. Splash hilang pada max(tempoh dev, game sedia). Tiada lagi "3 saat"
  //      tersembunyi; hanya jaring keselamatan SPLASH_SAFETY_MS untuk boot
  //      yang gagal.
  //   4. APK: lapisan native hanya LATAR (lihat buildNativeSplashConfig).
  //      Selepas splash HTML dilukis (2× rAF) kita isyarat SFSplash.hide()
  //      supaya lapisan native dibuang dan splash HTML ini — yang SAMA
  //      dengan Play — mengambil alih.
  const hideScript = `
  <script>
    (function() {
      var t0 = Date.now();
      var MIN_MS = ${r.minDurationMs};
      var FADE_MS = ${r.fadeOutMs};
      var SAFETY_MS = ${SPLASH_SAFETY_MS};
      var done = false, scheduled = false;
      function nativeHide() {
        try { if (window.SFSplash && typeof window.SFSplash.hide === "function") window.SFSplash.hide(); } catch (e) {}
      }
      function hideSplash() {
        if (done) return;
        done = true;
        nativeHide();
        var s = document.getElementById("splash");
        if (s) {
          s.style.opacity = "0";
          setTimeout(function() { if (s && s.parentNode) s.parentNode.removeChild(s); }, FADE_MS + 60);
        }
      }
      function finish() {
        if (scheduled) return;
        scheduled = true;
        setTimeout(hideSplash, Math.max(0, MIN_MS - (Date.now() - t0)));
      }
      window.addEventListener("applet:ready", finish);
      if (window.${SPLASH_READY_FLAG}) finish();
      setTimeout(finish, SAFETY_MS);
      var raf = window.requestAnimationFrame || function(cb) { return setTimeout(cb, 16); };
      raf(function() { raf(nativeHide); });
    })();
  </script>`;

  return {
    css,
    innerHtml,
    bgCss: r.bgCss,
    minDurationMs: r.minDurationMs,
    fadeOutMs: r.fadeOutMs,
    hideScript,
  };
}

/** Helper ringkas untuk pemanggil: resolve + render sekali gus. */
export function buildSplashBundle(gs: SplashSettingsInput): SplashBundle | null {
  return renderSplashBundle(resolveSplash(gs));
}

// ---------------------------------------------------------------------------
// SPLASH NATIVE (kernel Android) — config berstruktur untuk MainActivity
// ---------------------------------------------------------------------------
// Importent: splash APK TIDAK lagi diangkat oleh JavaScript semata-mata.
// MainActivity melukis splash secara NATIVE (ImageView/TextView di atas
// WebView) sebelum pun WebView siap — kos sifar pada game, tiada delay JS.
// Fail data:
//   assets/splash.json      — config di bawah (this)
//   assets/splash_logo.png  — bitmap logo/icon (penukar decode data URL)
//   assets/splash_bg.png    — bitmap latar mod bg=image (penukar decode)
// WebView pula terus papar splash HTML (satu templat) di bawah overlay
// native — apabila runtime sedia, hideScript isyarat window.SFSplash.hide()
// dan kedua-dua lapisan fade serentak. Kalau WebView lambat, user nampak
// splash native yang IDENTIK — tiada kelip putih/hitam.

/** Ref imej dalam APK assets — nilai "logo" | "bg" dijitam oleh penukar. */
export type NativeSplashImageRef = "logo" | "bg" | null;

export interface NativeSplashConfig {
  active: boolean;
  mode: SplashContentMode;
  minDurationMs: number;
  fadeOutMs: number;
  bg: {
    type: SplashBgMode;
    /** Warna latar mod color — juga fallback bila bg image gagal didekod. */
    color: string;
    from: string;
    to: string;
    /** Orientasi gradient Android terdekat (enum GradientDrawable.Orientation). */
    orient: AndroidGradientOrientation;
    /** Nama fail bitmap latar dalam assets (mod image) — null jika tiada. */
    imageFile: NativeSplashImageRef;
    fit: SplashBgFit;
  };
  logo: {
    /** Fail bitmap dalam assets untuk mod image/icon — null untuk text/none. */
    imageFile: NativeSplashImageRef;
    scalePct: number;
    position: SplashLogoPosition;
    cornerRadius: number;
  };
  text: {
    /** Nama game (mod text atau showAppName). "" = tiada. */
    name: string;
    /** Teks utama mod "text" (guna nama game). Null = bukan mod text. */
    bigText: string | null;
    tagline: string;
    color: string;
    offsetXPct: number;
    offsetYPct: number;
    scalePct: number;
  };
}

/**
 * Config untuk lapisan NATIVE Android (assets/splash.json dalam APK).
 *
 * v1.5.14 — LATAR SAHAJA. Dahulu MainActivity melukis semula logo + teks
 * secara native (ImageView/TextView) dengan formula sendiri: tiada animasi
 * masuk, saiz teks lain, saiz logo lain daripada CSS → splash APK ≠ splash
 * Play. Kini lapisan native hanya memaparkan LATAR (warna / gradient / imej)
 * serta-merta semasa WebView dihidupkan — tiada kelip putih/hitam — dan
 * SEMUA kandungan (logo, teks, animasi, tempoh, fade) dilukis oleh splash
 * HTML yang sama dengan Play. Skrip splash memanggil SFSplash.hide() sebaik
 * splash HTML dilukis, jadi lapisan native hilang dan paparan di APK =
 * paparan di Play, piksel demi piksel (enjin render sama: WebView/Chromium).
 *
 * Serasi dengan MainActivity sedia ada (tiada binaan semula dex): mode
 * "none" + teks kosong ialah laluan "latar sahaja" yang memang disokong;
 * minDurationMs/fadeOutMs = 0 supaya lapisan dibuang serta-merta bila
 * diisyarat, dan had keselamatan native kekal (min + fade + 8s).
 */
export function buildNativeSplashConfig(gs: SplashSettingsInput): NativeSplashConfig | null {
  const r = resolveSplash(gs);
  const cfg = normalizeSplashConfig(gs.splashConfig);
  if (!r.active) return null;

  const bgColor = hexColor(cfg.bgColor, hexColor(gs.themeColor, "#1e1e1e"));
  const bgImageFile: NativeSplashImageRef = cfg.bg === "image" && dataUrl(gs.splashBgImage) ? "bg" : null;

  return {
    active: true,
    mode: "none",
    minDurationMs: 0,
    fadeOutMs: 0,
    bg: {
      type: cfg.bg,
      color: bgColor,
      from: cfg.gradientFrom,
      to: cfg.gradientTo,
      orient: cssAngleToAndroidOrientation(cfg.gradientAngle),
      imageFile: bgImageFile,
      fit: cfg.bgFit,
    },
    logo: {
      imageFile: null,
      scalePct: cfg.logoScalePct,
      position: cfg.logoPosition,
      cornerRadius: cfg.cornerRadius,
    },
    text: {
      name: "",
      bigText: null,
      tagline: "",
      color: r.textColor,
      offsetXPct: 0,
      offsetYPct: 0,
      scalePct: 100,
    },
  };
}
