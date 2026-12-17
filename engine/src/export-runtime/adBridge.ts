/**
 * REAL AdMob runtime bridge for exported games (APK + web).
 *
 * The game-script engine exposes `has_ads()` and `play_ad("banner"|"interstitial")`
 * (see src/lib/scriptEngine.ts). They only fire when a host registers:
 *   window.__sweetforgeHasAds(): boolean
 *   window.__sweetforgeShowAd(adType): boolean | Promise<boolean>
 *
 * This module registers those handlers on top of the REAL native AdMob
 * Capacitor plugin shipped in android-template (AdMobPlugin.java backed by
 * Google's official play-services-ads SDK).
 *
 * Activation rules (fail-closed):
 *   - Web export / browser: no native plugin → has_ads() stays false.
 *   - APK: plugin exists → has_ads() is true only when the project actually
 *     configured an AdMob App ID (Game Settings → AdMob). Unit ids fall back
 *     to Google's official TEST units, so play_ad() always shows something
 *     valid once the App ID is set.
 */

const ADMOB_TEST_BANNER_UNIT_ID = "ca-app-pub-3940256099942544/6300978111";
const ADMOB_TEST_INTERSTITIAL_UNIT_ID = "ca-app-pub-3940256099942544/1033173712";

type RuntimeAdType = "banner" | "interstitial";

interface RuntimeAdsWindow {
  __sweetforgeAdBridgeRegistered?: boolean;
  __sweetforgeHasAds?: () => boolean;
  __sweetforgeShowAd?: (adType: RuntimeAdType) => boolean | Promise<boolean>;
}

function isValidAdmobAppId(value: unknown): boolean {
  return /^ca-app-pub-\d{10,}~\d{5,}$/.test(String(value ?? "").trim());
}

function isValidAdmobUnitId(value: unknown): boolean {
  return /^ca-app-pub-\d{10,}\/\d{5,}$/.test(String(value ?? "").trim());
}

function getNativeAdMobPlugin(): any | null {
  if (typeof window === "undefined") return null;
  try {
    const cap = (window as any).Capacitor;
    if (!cap || typeof cap.isNativePlatform !== "function" || !cap.isNativePlatform()) return null;
    const plugin = cap.Plugins?.AdMob;
    if (!plugin || typeof plugin !== "object") return null;
    if (typeof plugin.showInterstitial !== "function") return null;
    return plugin;
  } catch {
    return null;
  }
}

/**
 * Register the ad bridge for an exported game. Safe to call multiple times —
 * only the first call wins (idempotent per page load).
 */
export function registerAdBridge(settings: Record<string, any> | undefined | null): void {
  if (typeof window === "undefined") return;
  const w = window as any as RuntimeAdsWindow;
  if (w.__sweetforgeAdBridgeRegistered) return;
  w.__sweetforgeAdBridgeRegistered = true;

  const appConfigured = isValidAdmobAppId(settings?.admobAppId);
  const bannerUnitIdRaw = String(settings?.admobBannerAdUnitId ?? "").trim();
  const interstitialUnitIdRaw = String(settings?.admobInterstitialAdUnitId ?? "").trim();
  const bannerUnitId = isValidAdmobUnitId(bannerUnitIdRaw) ? bannerUnitIdRaw : ADMOB_TEST_BANNER_UNIT_ID;
  const interstitialUnitId = isValidAdmobUnitId(interstitialUnitIdRaw)
    ? interstitialUnitIdRaw
    : ADMOB_TEST_INTERSTITIAL_UNIT_ID;

  w.__sweetforgeHasAds = (): boolean => {
    return !!getNativeAdMobPlugin() && appConfigured;
  };

  w.__sweetforgeShowAd = (adType: RuntimeAdType = "interstitial"): boolean | Promise<boolean> => {
    const plugin = getNativeAdMobPlugin();
    if (!plugin || !appConfigured) return false;
    try {
      if (adType === "banner") {
        return Promise.resolve(plugin.showBanner({ adUnitId: bannerUnitId, position: "bottom" }))
          .then(() => true)
          .catch(() => false);
      }
      return Promise.resolve(plugin.showInterstitial({ adUnitId: interstitialUnitId }))
        .then((res: any) => !(res && res.shown === false))
        .catch(() => false);
    } catch {
      return false;
    }
  };
}
