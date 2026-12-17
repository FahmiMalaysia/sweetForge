// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { registerAdBridge } from "./adBridge";

type TestWindow = {
  __sweetforgeAdBridgeRegistered?: boolean;
  __sweetforgeHasAds?: () => boolean;
  __sweetforgeShowAd?: (adType: "banner" | "interstitial") => boolean | Promise<boolean>;
  Capacitor?: any;
};

const APP_ID = "ca-app-pub-1234567890123456~1234567890";
const BANNER_ID = "ca-app-pub-1234567890123456/1111111111";
const INTERSTITIAL_ID = "ca-app-pub-1234567890123456/2222222222";

describe("export-runtime adBridge (REAL AdMob)", () => {
  const w = window as any as TestWindow;

  beforeEach(() => {
    delete w.__sweetforgeAdBridgeRegistered;
    delete w.__sweetforgeHasAds;
    delete w.__sweetforgeShowAd;
    delete w.Capacitor;
  });

  afterEach(() => {
    delete w.Capacitor;
  });

  it("fails closed on plain web (no Capacitor)", () => {
    registerAdBridge({ admobAppId: APP_ID, admobInterstitialAdUnitId: INTERSTITIAL_ID });
    expect(w.__sweetforgeHasAds!()).toBe(false);
    expect(w.__sweetforgeShowAd!("interstitial")).toBe(false);
  });

  it("fails closed in APK when no AdMob App ID is configured", () => {
    w.Capacitor = {
      isNativePlatform: () => true,
      Plugins: { AdMob: { showInterstitial: () => Promise.resolve({ shown: true }) } },
    };
    registerAdBridge({});
    expect(w.__sweetforgeHasAds!()).toBe(false);
    expect(w.__sweetforgeShowAd!("interstitial")).toBe(false);
  });

  it("activates in APK when the App ID is configured — even with TEST unit ids", () => {
    w.Capacitor = {
      isNativePlatform: () => true,
      Plugins: { AdMob: { showInterstitial: () => Promise.resolve({ shown: true }) } },
    };
    registerAdBridge({ admobAppId: APP_ID });
    expect(w.__sweetforgeHasAds!()).toBe(true);
  });

  it("routes play_ad through the native plugin with the configured unit id", async () => {
    let received: any = null;
    w.Capacitor = {
      isNativePlatform: () => true,
      Plugins: {
        AdMob: {
          showInterstitial: (opts: any) => {
            received = opts;
            return Promise.resolve({ shown: true });
          },
          showBanner: (opts: any) => {
            received = opts;
            return Promise.resolve();
          },
        },
      },
    };
    registerAdBridge({
      admobAppId: APP_ID,
      admobBannerAdUnitId: BANNER_ID,
      admobInterstitialAdUnitId: INTERSTITIAL_ID,
    });
    await expect(Promise.resolve(w.__sweetforgeShowAd!("interstitial"))).resolves.toBe(true);
    expect(received).toMatchObject({ adUnitId: INTERSTITIAL_ID });
    await expect(Promise.resolve(w.__sweetforgeShowAd!("banner"))).resolves.toBe(true);
    expect(received).toMatchObject({ adUnitId: BANNER_ID, position: "bottom" });
  });

  it("falls back to Google TEST unit ids for invalid configured ids", async () => {
    let received: any = null;
    w.Capacitor = {
      isNativePlatform: () => true,
      Plugins: {
        AdMob: {
          showInterstitial: (opts: any) => {
            received = opts;
            return Promise.resolve({ shown: true });
          },
        },
      },
    };
    registerAdBridge({ admobAppId: APP_ID, admobInterstitialAdUnitId: "garbage" });
    await Promise.resolve(w.__sweetforgeShowAd!("interstitial"));
    expect(received?.adUnitId).toBe("ca-app-pub-3940256099942544/1033173712");
  });

  it("reports false when the plugin rejects (no crash)", async () => {
    w.Capacitor = {
      isNativePlatform: () => true,
      Plugins: { AdMob: { showInterstitial: () => Promise.reject(new Error("no fill")) } },
    };
    registerAdBridge({ admobAppId: APP_ID });
    await expect(Promise.resolve(w.__sweetforgeShowAd!("interstitial"))).resolves.toBe(false);
  });

  it("does not treat the web stub (isNativePlatform false) as native", () => {
    w.Capacitor = {
      isNativePlatform: () => false,
      Plugins: { AdMob: { showInterstitial: () => Promise.resolve({ shown: true }) } },
    };
    registerAdBridge({ admobAppId: APP_ID });
    expect(w.__sweetforgeHasAds!()).toBe(false);
  });

  it("registration is idempotent", () => {
    registerAdBridge({});
    const first = w.__sweetforgeHasAds;
    registerAdBridge({ admobAppId: APP_ID });
    expect(w.__sweetforgeHasAds).toBe(first);
  });
});
