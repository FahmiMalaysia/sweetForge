import { describe, expect, it } from "vitest";
import {
  buildSplashBundle,
  buildNativeSplashConfig,
  cssAngleToAndroidOrientation,
  normalizeSplashConfig,
  resolveSplash,
  DEFAULT_SPLASH_CONFIG,
  type SplashConfig,
} from "./splashConfig";
import { DEFAULT_SPLASH_LOGO_DATA_URL } from "./defaultSplashLogo";
import { buildStandaloneIndexHtml } from "./webExportClient";

const IMG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==";
const ICON = "data:image/png;base64,iVBORw0KGgoAAAABAAAAAQ==";

function cfg(patch: Partial<SplashConfig>): Partial<SplashConfig> {
  return { ...patch };
}

describe("normalizeSplashConfig", () => {
  it("default bila tiada config", () => {
    const c = normalizeSplashConfig(null);
    expect(c).toEqual(DEFAULT_SPLASH_CONFIG);
  });

  it("klam nilai di luar julat", () => {
    const c = normalizeSplashConfig(cfg({
      minDurationMs: 99999,
      fadeOutMs: -5,
      logoScalePct: 1,
      cornerRadius: 100,
      gradientAngle: 400,
    }));
    expect(c.minDurationMs).toBe(10000); // v1.5.14: had 10s (dulu 5s)
    expect(c.fadeOutMs).toBe(0);
    expect(c.logoScalePct).toBe(5); // v1.5.14: julat 5..100 (dulu 20..80)
    expect(c.cornerRadius).toBe(48);
    expect(c.gradientAngle).toBe(360);
  });

  it("tolak nilai bukan-nombor", () => {
    const c = normalizeSplashConfig(cfg({ minDurationMs: "abc" as unknown as number }));
    expect(c.minDurationMs).toBe(DEFAULT_SPLASH_CONFIG.minDurationMs);
  });

  it("tolak hex tidak sah (fallback default)", () => {
    const c = normalizeSplashConfig(cfg({ gradientFrom: "red", textColor: "#12345" }));
    expect(c.gradientFrom).toBe(DEFAULT_SPLASH_CONFIG.gradientFrom);
    expect(c.textColor).toBe(DEFAULT_SPLASH_CONFIG.textColor);
  });

  it("tolak mode/anim/bg tidak dikenali", () => {
    const c = normalizeSplashConfig({
      mode: "video" as never,
      enterAnim: "spin" as never,
      bg: "pattern" as never,
      logoPosition: "top" as never,
      bgFit: "fill" as never,
    });
    expect(c.mode).toBe("image");
    expect(c.enterAnim).toBe("fade");
    expect(c.bg).toBe("color");
    expect(c.logoPosition).toBe("center");
    expect(c.bgFit).toBe("cover");
  });
});

describe("resolveSplash — kandungan", () => {
  it("UNDUR v1.2.0: splashScreen sahaja (tiada splashConfig) → mod image, default penuh", () => {
    const r = resolveSplash({ splashScreen: IMG, themeColor: "#112233" });
    expect(r.active).toBe(true);
    expect(r.mode).toBe("image");
    expect(r.imageSrc).toBe(IMG);
    expect(r.minDurationMs).toBe(DEFAULT_SPLASH_CONFIG.minDurationMs);
    // v1.4.5: bgColor kosong → default HITAM (bukan themeColor lagi)
    expect(r.bgCss).toBe("#000000");
  });

  it("v1.4.5: mod image tanpa splashScreen → AKTIF dengan logo default engine", () => {
    const r = resolveSplash({ splashConfig: cfg({ mode: "image" }) });
    expect(r.active).toBe(true);
    expect(r.imageSrc).toBe(DEFAULT_SPLASH_LOGO_DATA_URL);
  });

  it("v1.4.5: splashScreen tidak sah (bukan data URL) → jatuh ke logo default", () => {
    const r = resolveSplash({ splashConfig: cfg({ mode: "image" }), splashScreen: "http://x/y.png" });
    expect(r.active).toBe(true);
    expect(r.imageSrc).toBe(DEFAULT_SPLASH_LOGO_DATA_URL);
  });

  it("mod icon guna appIcon", () => {
    const r = resolveSplash({ splashConfig: cfg({ mode: "icon" }), appIcon: ICON });
    expect(r.active).toBe(true);
    expect(r.imageSrc).toBe(ICON);
  });

  it("mod text guna appName", () => {
    const r = resolveSplash({ splashConfig: cfg({ mode: "text" }), appName: " Naga Emas " });
    expect(r.active).toBe(true);
    expect(r.text).toBe("Naga Emas");
  });

  it("mod text tanpa nama → tidak aktif", () => {
    expect(resolveSplash({ splashConfig: cfg({ mode: "text" }), appName: "  " }).active).toBe(false);
  });

  it("mod none sentiasa aktif walaupun tiada kandungan", () => {
    const r = resolveSplash({ splashConfig: cfg({ mode: "none" }) });
    expect(r.active).toBe(true);
    expect(r.imageSrc).toBeNull();
    expect(r.text).toBeNull();
  });
});

describe("resolveSplash — latar", () => {
  it("gradient menghasilkan linear-gradient dengan sudut", () => {
    const r = resolveSplash({
      splashConfig: cfg({
        mode: "none",
        bg: "gradient",
        gradientFrom: "#ff0000",
        gradientTo: "#0000ff",
        gradientAngle: 135,
      }),
    });
    expect(r.bgCss).toBe("linear-gradient(135deg, #ff0000, #0000ff)");
  });

  it("mod imej latar dengan fit contain", () => {
    const r = resolveSplash({
      splashConfig: cfg({ mode: "none", bg: "image", bgFit: "contain" }),
      splashBgImage: IMG,
    });
    expect(r.bgCss).toBe(`url("${IMG}") center/contain no-repeat`);
  });

  it("v1.4.5: mod imej latar tanpa imej → fallback bgColor (default hitam)", () => {
    const r = resolveSplash({
      splashConfig: cfg({ mode: "none", bg: "image" }),
      themeColor: "#abcdef",
    });
    expect(r.bgCss).toBe("#000000");
  });

  it("bgColor config mengatasi themeColor", () => {
    const r = resolveSplash({
      splashConfig: cfg({ mode: "none", bg: "color", bgColor: "#101010" }),
      themeColor: "#222222",
    });
    expect(r.bgCss).toBe("#101010");
  });

  it("v1.4.5: themeColor tidak sah → bgColor default hitam dipakai", () => {
    const r = resolveSplash({ splashConfig: cfg({ mode: "none" }), themeColor: "biru" });
    expect(r.bgCss).toBe("#000000");
  });
});

describe("resolveSplash — teks bawah logo", () => {
  it("showAppName + tagline dibawa keluar", () => {
    const r = resolveSplash({
      splashConfig: cfg({ mode: "icon", showAppName: true, tagline: "Edisi Klasik" }),
      appIcon: ICON,
      appName: "Naga Emas",
    });
    expect(r.nameText).toBe("Naga Emas");
    expect(r.tagline).toBe("Edisi Klasik");
  });

  it("showAppName false → nameText kosong walaupun ada nama", () => {
    const r = resolveSplash({ splashConfig: cfg({ mode: "icon" }), appIcon: ICON, appName: "Naga" });
    expect(r.nameText).toBe("");
  });
});

describe("renderSplashBundle", () => {
  it("null bila tidak aktif (v1.4.5: hanya mod text tanpa nama — image sentiasa ada logo default)", () => {
    expect(buildSplashBundle({ splashConfig: cfg({ mode: "text" }) })).toBeNull();
  });

  it("css ada keyframes, container-type dan cqw; innerHtml ada img", () => {
    const b = buildSplashBundle({
      splashConfig: cfg({ mode: "image", logoScalePct: 50, cornerRadius: 12, enterAnim: "zoom" }),
      splashScreen: IMG,
    })!;
    expect(b.css).toContain("@keyframes sfSplashZoom");
    expect(b.css).toContain("container-type:size");
    // v1.5.14: lebar logo = % LEBAR SKRIN sebenar (cqw), bukan max-width:%
    // pada bekas shrink-to-fit (yang bergantung pada saiz asal imej).
    expect(b.css).toContain(".sf-splash-logo{width:50cqw;");
    expect(b.css).toContain("max-height:58cqh");
    expect(b.css).toContain("border-radius:3.08cqw"); // 12px @ rujukan 390
    expect(b.innerHtml).toContain(`<img class="sf-splash-logo sf-round" src="${IMG}"`);
    expect(b.innerHtml).toContain("sf-anim-zoom");
  });

  it("hideScript bawa minDurationMs + fadeOutMs dari config", () => {
    const b = buildSplashBundle({
      splashConfig: cfg({ mode: "none", minDurationMs: 2000, fadeOutMs: 500 }),
    })!;
    expect(b.hideScript).toContain("var MIN_MS = 2000");
    expect(b.hideScript).toContain("var FADE_MS = 500");
    expect(b.hideScript).toContain('addEventListener("applet:ready"');
    // v1.5.14: TIADA lagi fallback 3s tersembunyi — hanya jaring keselamatan.
    expect(b.hideScript).not.toContain("3000");
    expect(b.hideScript).toContain("var SAFETY_MS = 20000");
    expect(b.hideScript).toContain("if (window.__APPLET_READY__) finish();");
  });

  it("teks di-escape (tiada suntikan HTML)", () => {
    const b = buildSplashBundle({
      splashConfig: cfg({ mode: "text", tagline: '<img src=x onerror=alert(1)>' }),
      appName: '<script>alert(1)</script>',
    })!;
    expect(b.innerHtml).not.toContain("<script>alert");
    expect(b.innerHtml).toContain("&lt;script&gt;");
    // Tagline di-escape sebagai TEKS — tag HTML tidak boleh terbina semula.
    expect(b.innerHtml).not.toContain("<img src=x");
    expect(b.innerHtml).toContain("&lt;img src=x onerror=alert(1)&gt;");
  });

  it("mod text saiz font ikut logoScalePct", () => {
    const b = buildSplashBundle({
      splashConfig: cfg({ mode: "text", logoScalePct: 80 }),
      appName: "Naga",
    })!;
    expect(b.css).toContain("font-size:18.00cqw"); // 9 * (80/40)
  });

  it("nama + tagline muncul di bawah logo", () => {
    const b = buildSplashBundle({
      splashConfig: cfg({ mode: "icon", showAppName: true, tagline: "Demo" }),
      appIcon: ICON,
      appName: "Naga Emas",
    })!;
    expect(b.innerHtml).toContain("sf-splash-name");
    expect(b.innerHtml).toContain("Naga Emas");
    expect(b.innerHtml).toContain("sf-splash-tagline");
    expect(b.innerHtml).toContain("Demo");
  });

  it("INTEGRASI: templat export suntik bundle splash (satu templat)", () => {
    const bundle = buildSplashBundle({
      splashConfig: cfg({ mode: "none", bg: "gradient", gradientFrom: "#112233", gradientTo: "#445566", gradientAngle: 45, minDurationMs: 1500 }),
      themeColor: "#111111",
    })!;
    const html = buildStandaloneIndexHtml({
      title: "T",
      themeColor: "#111111",
      orientation: "portrait",
      displayMode: "cover",
      hasIcon: false,
      splashBundle: bundle,
    });
    expect(html).toContain('id="splash"');
    expect(html).toContain("sf-splash");
    expect(html).toContain("linear-gradient(45deg, #112233, #445566)");
    expect(html).toContain("MIN_MS = 1500");
    expect(html).toContain("@keyframes sfSplashFade");
  });

  it("INTEGRASI: tiada bundle → tiada splash dalam templat", () => {
    const html = buildStandaloneIndexHtml({
      title: "T",
      themeColor: "#111111",
      orientation: "portrait",
      displayMode: "cover",
      hasIcon: false,
      splashBundle: null,
    });
    expect(html).not.toContain('id="splash"');
  });
});

describe("SPLASH NATIVE — buildNativeSplashConfig (v1.5.14: lapisan native = LATAR sahaja)", () => {
  it("aktif → config latar sahaja: mode none, tiada logo, tiada teks, tempoh 0", () => {
    const native = buildNativeSplashConfig({ splashConfig: cfg({ mode: "image" }) });
    expect(native).not.toBeNull();
    // Kandungan (logo/teks/animasi/tempoh) dilukis oleh splash HTML yang
    // sama dengan Play — native tak melukis semula apa-apa.
    expect(native!.mode).toBe("none");
    expect(native!.logo.imageFile).toBeNull();
    expect(native!.text.name).toBe("");
    expect(native!.text.bigText).toBeNull();
    expect(native!.text.tagline).toBe("");
    expect(native!.minDurationMs).toBe(0);
    expect(native!.fadeOutMs).toBe(0);
  });

  it("null bila splash tak aktif (mod text tanpa nama)", () => {
    expect(
      buildNativeSplashConfig({ splashConfig: cfg({ mode: "text" }) })
    ).toBeNull();
  });

  it("null bila splash DIMATIKAN (enabled: false)", () => {
    expect(buildNativeSplashConfig({ splashConfig: cfg({ enabled: false }), splashScreen: IMG })).toBeNull();
    expect(buildSplashBundle({ splashConfig: cfg({ enabled: false }), splashScreen: IMG })).toBeNull();
  });

  it("latar gradient dibawa penuh; logo/kapsyen dev TIDAK dihantar ke native", () => {
    const native = buildNativeSplashConfig({
      splashConfig: cfg({
        mode: "image",
        minDurationMs: 2000,
        fadeOutMs: 400,
        bg: "gradient",
        gradientFrom: "#101028",
        gradientTo: "#4a2a6a",
        gradientAngle: 160,
        logoScalePct: 40,
        showAppName: true,
        tagline: "powered by",
        captionOffsetXPct: 5,
      }),
      splashScreen: IMG,
      appName: "My Game",
      themeColor: "#1e1e1e",
    })!;
    expect(native.active).toBe(true);
    expect(native.bg.type).toBe("gradient");
    expect(native.bg.from).toBe("#101028");
    expect(native.bg.to).toBe("#4a2a6a");
    expect(native.bg.orient).toBe("TOP_BOTTOM"); // CSS 160° → φ 290° → sektor 270°
    expect(native.mode).toBe("none");
    expect(native.logo.imageFile).toBeNull();
    expect(native.text.name).toBe("");
    expect(native.text.tagline).toBe("");
    expect(native.text.offsetXPct).toBe(0);
  });

  it("mod text → native tetap latar sahaja (teks besar dilukis oleh HTML)", () => {
    const native = buildNativeSplashConfig({
      splashConfig: cfg({ mode: "text" }),
      appName: "Text Game",
    })!;
    expect(native.mode).toBe("none");
    expect(native.logo.imageFile).toBeNull();
    expect(native.text.bigText).toBeNull();
  });

  it("bg image → ref bg; tanpa imej latar → ref null (fallback warna)", () => {
    const withBg = buildNativeSplashConfig({
      splashConfig: cfg({ mode: "image", bg: "image", bgColor: "#222222" }),
      splashScreen: IMG,
      splashBgImage: IMG,
    })!;
    expect(withBg.bg.imageFile).toBe("bg");
    const noBg = buildNativeSplashConfig({
      splashConfig: cfg({ mode: "image", bg: "image", bgColor: "#222222" }),
      splashScreen: IMG,
    })!;
    expect(noBg.bg.imageFile).toBeNull();
    expect(noBg.bg.color).toBe("#222222");
  });
});

describe("SPLASH NATIVE v1.4.0 — cssAngleToAndroidOrientation", () => {
  it("petakan sudut CSS ke sektor 45° terdekat", () => {
    // CSS 0 = ke atas → Android BOTTOM_TOP (φ 90)
    expect(cssAngleToAndroidOrientation(0)).toBe("BOTTOM_TOP");
    // CSS 90 = ke kanan → Android LEFT_RIGHT (φ 0)
    expect(cssAngleToAndroidOrientation(90)).toBe("LEFT_RIGHT");
    // CSS 180 = ke bawah → Android TOP_BOTTOM (φ 270)
    expect(cssAngleToAndroidOrientation(180)).toBe("TOP_BOTTOM");
    // CSS 160 (default) → φ 290 → sektor 270 = TOP_BOTTOM
    expect(cssAngleToAndroidOrientation(160)).toBe("TOP_BOTTOM");
    // CSS 270 = ke kiri → Android RIGHT_LEFT (φ 180)
    expect(cssAngleToAndroidOrientation(270)).toBe("RIGHT_LEFT");
  });
});

describe("v1.4.0 — kawalan posisi kapsyen dalam bundle CSS", () => {
  it("sf-splash-caption membawa translate ikut offset dev", () => {
    const bundle = buildSplashBundle({
      splashConfig: cfg({
        mode: "none",
        showAppName: true,
        tagline: "x",
        captionOffsetXPct: 7,
        captionOffsetYPct: -12,
        captionScalePct: 150,
      }),
      appName: "N",
    })!;
    expect(bundle.css).toContain("sf-splash-caption");
    expect(bundle.css).toContain("translate(7.00cqw,-12.00cqh)");
    expect(bundle.css).toContain("scale(1.50)");
  });

  it("hideScript isyarat SFSplash.hide() untuk splash native", () => {
    const bundle = buildSplashBundle({
      splashConfig: cfg({ mode: "none" }),
      appName: "N",
    })!;
    expect(bundle.hideScript).toContain("SFSplash");
    expect(bundle.hideScript).toContain('SFSplash.hide()');
  });
});
