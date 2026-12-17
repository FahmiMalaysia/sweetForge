// @vitest-environment happy-dom
/**
 * SPLASH TIMING (v1.5.14) — "adjust masa macam tak jadi apa-apa".
 *
 * PUNCA: dalam export standalone / APK, runtime boot SEGERAK semasa
 * <script> runtime dinilai dan menghantar "applet:ready" SEBELUM skrip
 * splash (yang dahulu berada SELEPAS runtime) mendaftar pendengarnya. Event
 * terlepas → splash hanya hilang melalui fallback 3000ms tersembunyi → di
 * web export & APK splash sentiasa ~3s walau dev set 0–3s; Play editor pula
 * mengikut tetapan (laluan lain) — Play ≠ APK.
 *
 * Ujian ini MENJALANKAN skrip splash sebenar (rentetan yang masuk ke
 * index.html) dalam DOM dengan pemasa palsu, jadi tempoh diukur, bukan
 * diteka.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildSplashBundle,
  splashRemainingMs,
  SPLASH_SAFETY_MS,
  type SplashConfig,
} from "./splashConfig";
import { buildStandaloneIndexHtml } from "./webExportClient";

function scriptBody(hideScript: string): string {
  return hideScript.replace(/^\s*<script>/, "").replace(/<\/script>\s*$/, "");
}

function mountSplash(cfg: Partial<SplashConfig>) {
  const bundle = buildSplashBundle({ splashConfig: { mode: "none", ...cfg } })!;
  document.body.innerHTML = `<div id="splash" class="sf-splash">${bundle.innerHtml}</div>`;
  return bundle;
}

function splashState(): "visible" | "fading" | "gone" {
  const el = document.getElementById("splash");
  if (!el) return "gone";
  return el.style.opacity === "0" ? "fading" : "visible";
}

function run(js: string) {
  // eslint-disable-next-line no-new-func
  new Function(js)();
}

describe("skrip splash — tempoh ikut tetapan dev", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    delete (window as any).__APPLET_READY__;
    delete (window as any).SFSplash;
  });
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  it("runtime sedia SERTA-MERTA + tempoh 500ms → hilang pada 500ms (dahulu 3000ms)", () => {
    const b = mountSplash({ minDurationMs: 500, fadeOutMs: 200 });
    run(scriptBody(b.hideScript));
    // runtime boot segerak sejurus selepas skrip splash (tertib index.html baharu)
    (window as any).__APPLET_READY__ = true;
    window.dispatchEvent(new CustomEvent("applet:ready"));
    vi.advanceTimersByTime(499);
    expect(splashState()).toBe("visible");
    vi.advanceTimersByTime(1);
    expect(splashState()).toBe("fading");
    vi.advanceTimersByTime(200 + 60);
    expect(splashState()).toBe("gone");
  });

  it("event sudah dihantar SEBELUM skrip berjalan (tertib lama) → bendera menyelamatkan, masih ikut tempoh", () => {
    const b = mountSplash({ minDurationMs: 800, fadeOutMs: 0 });
    (window as any).__APPLET_READY__ = true;
    window.dispatchEvent(new CustomEvent("applet:ready")); // tiada pendengar lagi
    run(scriptBody(b.hideScript));
    vi.advanceTimersByTime(799);
    expect(splashState()).toBe("visible");
    vi.advanceTimersByTime(1);
    expect(splashState()).toBe("fading");
  });

  it("tempoh 0 → hilang sebaik game sedia", () => {
    const b = mountSplash({ minDurationMs: 0, fadeOutMs: 0 });
    run(scriptBody(b.hideScript));
    vi.advanceTimersByTime(1200);
    expect(splashState()).toBe("visible"); // game belum sedia — splash menunggu
    (window as any).__APPLET_READY__ = true;
    window.dispatchEvent(new CustomEvent("applet:ready"));
    vi.advanceTimersByTime(0);
    expect(splashState()).toBe("fading");
  });

  it("game lambat (sedia pada 6s) + tempoh 2s → splash tunggu game, BUKAN hilang pada 3s", () => {
    const b = mountSplash({ minDurationMs: 2000, fadeOutMs: 0 });
    run(scriptBody(b.hideScript));
    vi.advanceTimersByTime(3500);
    expect(splashState()).toBe("visible");
    vi.advanceTimersByTime(2500);
    window.dispatchEvent(new CustomEvent("applet:ready"));
    vi.advanceTimersByTime(0);
    expect(splashState()).toBe("fading");
  });

  it("tempoh panjang 8s dihormati sepenuhnya", () => {
    const b = mountSplash({ minDurationMs: 8000, fadeOutMs: 0 });
    run(scriptBody(b.hideScript));
    window.dispatchEvent(new CustomEvent("applet:ready"));
    vi.advanceTimersByTime(7999);
    expect(splashState()).toBe("visible");
    vi.advanceTimersByTime(1);
    expect(splashState()).toBe("fading");
  });

  it("runtime TAK PERNAH sedia → jaring keselamatan membuang splash (ralat boot kelihatan)", () => {
    const b = mountSplash({ minDurationMs: 1000, fadeOutMs: 0 });
    run(scriptBody(b.hideScript));
    vi.advanceTimersByTime(SPLASH_SAFETY_MS - 1);
    expect(splashState()).toBe("visible");
    vi.advanceTimersByTime(2); // jaring keselamatan + pemasa 0ms susulan
    expect(splashState()).toBe("fading");
  });

  it("APK: lapisan native (latar) dibuang sebaik splash HTML dilukis, dan sekali lagi bila splash tamat", () => {
    const hide = vi.fn();
    (window as any).SFSplash = { hide };
    const b = mountSplash({ minDurationMs: 1500, fadeOutMs: 0 });
    run(scriptBody(b.hideScript));
    expect(hide).toHaveBeenCalledTimes(0);
    vi.advanceTimersByTime(100); // 2× requestAnimationFrame
    expect(hide).toHaveBeenCalledTimes(1); // native latar dibuang awal → HTML ambil alih
    expect(splashState()).toBe("visible"); // splash HTML (sama dengan Play) masih dipapar
    window.dispatchEvent(new CustomEvent("applet:ready"));
    vi.advanceTimersByTime(1399); // jumlah 1499ms sejak splash muncul
    expect(splashState()).toBe("visible");
    vi.advanceTimersByTime(1); // 1500ms = tempoh dev
    expect(splashState()).toBe("fading");
    expect(hide).toHaveBeenCalledTimes(2);
  });
});

describe("templat export — skrip splash SEBELUM runtime", () => {
  it("index.html: markup splash → skrip splash → runtime (event segerak tak terlepas)", () => {
    const bundle = buildSplashBundle({ splashConfig: { mode: "none", minDurationMs: 700 } })!;
    const html = buildStandaloneIndexHtml({
      title: "T",
      themeColor: "#000000",
      orientation: "landscape",
      displayMode: "cover",
      hasIcon: false,
      splashBundle: bundle,
      inlineRuntime: "/*RUNTIME_MARK*/window.__APPLET_READY__=true;window.dispatchEvent(new CustomEvent('applet:ready'));",
    } as any);
    const iMarkup = html.indexOf('id="splash"');
    const iScript = html.indexOf("var MIN_MS = 700");
    const iRuntime = html.indexOf("/*RUNTIME_MARK*/");
    expect(iMarkup).toBeGreaterThan(-1);
    expect(iScript).toBeGreaterThan(iMarkup);
    expect(iRuntime).toBeGreaterThan(iScript);
    expect(html).not.toContain("setTimeout(finish, 3000)");
  });
});

describe("splashRemainingMs", () => {
  it("baki = tempoh − berlalu, tak pernah negatif", () => {
    expect(splashRemainingMs(1500, 0)).toBe(1500);
    expect(splashRemainingMs(1500, 400)).toBe(1100);
    expect(splashRemainingMs(1500, 9000)).toBe(0);
    expect(splashRemainingMs(0, 0)).toBe(0);
  });
});
