package com.applet.engine;

import android.app.Activity;
import android.graphics.Color;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import com.google.android.gms.ads.AdError;
import com.google.android.gms.ads.AdListener;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.AdSize;
import com.google.android.gms.ads.AdValue;
import com.google.android.gms.ads.AdView;
import com.google.android.gms.ads.FullScreenContentCallback;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.MobileAds;
import com.google.android.gms.ads.initialization.InitializationStatus;
import com.google.android.gms.ads.initialization.OnInitializationCompleteListener;
import com.google.android.gms.ads.interstitial.InterstitialAd;
import com.google.android.gms.ads.interstitial.InterstitialAdLoadCallback;

/**
 * REAL Google AdMob Capacitor plugin (Sweet / Applet Engine).
 *
 * Backed by the official Google Mobile Ads SDK
 * (com.google.android.gms:play-services-ads) declared in app/build.gradle.
 * The AdMob APPLICATION_ID is read from AndroidManifest.xml meta-data
 * "com.google.android.gms.ads.APPLICATION_ID" (required by the SDK — the app
 * crashes at init without it, so the template ships Google's public TEST app
 * ID by default and the export pipeline swaps in the developer's real ID).
 *
 * JS API (window.Capacitor.Plugins.AdMob):
 *   initialize()                       -> MobileAds.initialize()
 *   showBanner({ adUnitId, position }) -> anchored banner (bottom|top)
 *   hideBanner()                       -> remove banner
 *   prepareInterstitial({ adUnitId })  -> pre-load interstitial
 *   showInterstitial({ adUnitId })     -> load-then-show interstitial
 *
 * Events (addListener):
 *   "onAdLoaded" / "onAdFailedToLoad" / "onAdShown" / "onAdDismissed"
 *   payloads: { type: "banner" | "interstitial", ... }
 *
 * The export runtime registers window.__sweetforgeHasAds / __sweetforgeShowAd
 * on top of this plugin, which lights up the game-script API functions
 * has_ads() and play_ad("banner"|"interstitial") inside exported APKs.
 *
 * All ad unit IDs fall back to Google's official TEST ad units, so a game
 * always serves test ads until the developer replaces the IDs in the
 * export pipeline — clicking test ads is safe and policy-compliant.
 */
@CapacitorPlugin(name = "AdMob")
public class AdMobPlugin extends Plugin {

    private static final String TAG = "AdMobPlugin";

    /** Google's official AdMob TEST app id (never ship a fake format here). */
    public static final String TEST_APP_ID = "ca-app-pub-3940256099942544~3347511713";
    /** Google's official TEST banner ad unit. */
    public static final String TEST_BANNER_UNIT_ID = "ca-app-pub-3940256099942544/6300978111";
    /** Google's official TEST interstitial ad unit. */
    public static final String TEST_INTERSTITIAL_UNIT_ID = "ca-app-pub-3940256099942544/1033173712";

    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    private AdView bannerView = null;
    private FrameLayout bannerContainer = null;
    private String bannerPosition = "bottom";

    private InterstitialAd interstitialAd = null;
    private String interstitialUnitId = null;
    /** Call that asked for an interstitial while one was still loading. */
    private PluginCall pendingShowCall = null;
    private boolean loadingInterstitial = false;
    private boolean mobileAdsInitialized = false;

    // ------------------------------------------------------------------
    // Lifecycle
    // ------------------------------------------------------------------

    @Override
    public void load() {
        super.load();
        // Initialize the Mobile Ads SDK as soon as the bridge is ready so the
        // first interstitial/banner request is not delayed by SDK init.
        initializeMobileAds(null);
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        if (bannerView != null) bannerView.resume();
    }

    @Override
    protected void handleOnPause() {
        super.handleOnPause();
        if (bannerView != null) bannerView.pause();
    }

    @Override
    protected void handleOnDestroy() {
        super.handleOnDestroy();
        removeBannerInternal();
        if (interstitialAd != null) {
            interstitialAd = null;
        }
    }

    // ------------------------------------------------------------------
    // JS API
    // ------------------------------------------------------------------

    /** initialize() — explicitly initialize the Google Mobile Ads SDK. */
    @PluginMethod
    public void initialize(final PluginCall call) {
        initializeMobileAds(new Runnable() {
            @Override public void run() { /* completion handled below */ }
        });
        // MobileAds.initialize is async; resolve immediately — the SDK queues
        // requests until initialization completes, so callers need not wait.
        JSObject ret = new JSObject();
        ret.put("initialized", true);
        call.resolve(ret);
    }

    /**
     * showBanner({ adUnitId?, position? }) — anchored adaptive banner pinned
     * to the bottom (default) or top of the game view.
     */
    @PluginMethod
    public void showBanner(final PluginCall call) {
        final String unitId = sanitizeUnitId(call.getString("adUnitId"), TEST_BANNER_UNIT_ID);
        final String position = "top".equalsIgnoreCase(call.getString("position", "bottom")) ? "top" : "bottom";
        final Activity activity = bridge.getActivity();
        if (activity == null || activity.isFinishing()) {
            call.reject("Activity not available");
            return;
        }
        mainHandler.post(new Runnable() {
            @Override public void run() {
                try {
                    showBannerOnUiThread(activity, unitId, position);
                    JSObject ret = new JSObject();
                    ret.put("shown", true);
                    ret.put("position", position);
                    call.resolve(ret);
                } catch (Exception e) {
                    Log.w(TAG, "showBanner failed: " + e.getMessage());
                    call.reject("showBanner failed: " + e.getMessage());
                }
            }
        });
    }

    /** hideBanner() — remove the banner from the view hierarchy. */
    @PluginMethod
    public void hideBanner(final PluginCall call) {
        mainHandler.post(new Runnable() {
            @Override public void run() {
                removeBannerInternal();
                call.resolve();
            }
        });
    }

    /**
     * prepareInterstitial({ adUnitId? }) — pre-load an interstitial so a
     * later showInterstitial() displays instantly.
     */
    @PluginMethod
    public void prepareInterstitial(final PluginCall call) {
        final String unitId = sanitizeUnitId(call.getString("adUnitId"), TEST_INTERSTITIAL_UNIT_ID);
        loadInterstitial(unitId, null);
        JSObject ret = new JSObject();
        ret.put("loading", true);
        call.resolve(ret);
    }

    /**
     * showInterstitial({ adUnitId? }) — shows a pre-loaded interstitial,
     * otherwise loads one first and shows it as soon as it arrives.
     * Resolves { shown: true } when an ad is actually displayed.
     */
    @PluginMethod
    public void showInterstitial(final PluginCall call) {
        final String unitId = sanitizeUnitId(call.getString("adUnitId"), TEST_INTERSTITIAL_UNIT_ID);
        final Activity activity = bridge.getActivity();
        if (activity == null || activity.isFinishing()) {
            call.reject("Activity not available");
            return;
        }
        if (interstitialAd != null) {
            showLoadedInterstitial(call);
            return;
        }
        // Nothing loaded yet — remember the call and load; onAdLoaded shows it.
        pendingShowCall = call;
        if (!loadingInterstitial) {
            loadInterstitial(unitId, new Runnable() {
                @Override public void run() {
                    // onAdLoaded path — handled by callback; if load failed the
                    // callback rejects the pending call.
                }
            });
        }
    }

    // ------------------------------------------------------------------
    // Internals
    // ------------------------------------------------------------------

    private void initializeMobileAds(final Runnable done) {
        if (mobileAdsInitialized) {
            if (done != null) done.run();
            return;
        }
        mobileAdsInitialized = true;
        try {
            MobileAds.initialize(getContext(), new OnInitializationCompleteListener() {
                @Override public void onInitializationComplete(InitializationStatus status) {
                    Log.d(TAG, "MobileAds initialized: " + status.getAdapterStatusMap().keySet());
                    if (done != null) mainHandler.post(done);
                }
            });
        } catch (Exception e) {
            // Missing/invalid AdMob app id in the manifest crashes here on some
            // SDK versions — swallow so the GAME keeps running without ads.
            Log.e(TAG, "MobileAds init failed: " + e.getMessage());
        }
    }

    private static String sanitizeUnitId(String raw, String fallback) {
        if (raw == null) return fallback;
        String id = raw.trim();
        // Real unit ids look like ca-app-pub-XXXX/YYYY. Anything else would
        // get the app flagged/rejected — fall back to Google's test unit.
        if (id.matches("ca-app-pub-\\d{10,}/\\d{5,}")) return id;
        return fallback;
    }

    private void showBannerOnUiThread(final Activity activity, final String unitId, final String position) {
        removeBannerInternal();
        bannerPosition = position;

        AdView adView = new AdView(activity);
        adView.setAdUnitId(unitId);
        try {
            // Anchored adaptive banner sized to the current screen width.
            AdSize adaptive = AdSize.getCurrentOrientationAnchoredAdaptiveBannerAdSize(activity, getScreenWidthDp(activity));
            adView.setAdSize(adaptive);
        } catch (Exception e) {
            adView.setAdSize(AdSize.BANNER);
        }
        adView.setAdListener(new AdListener() {
            @Override public void onAdLoaded() {
                notifyLoaded("banner");
            }
            @Override public void onAdFailedToLoad(LoadAdError error) {
                Log.w(TAG, "banner failed: " + error.getMessage());
                notifyFailed("banner", error.getMessage());
                // A failed banner is dead weight — drop it quietly.
                mainHandler.postDelayed(new Runnable() {
                    @Override public void run() { removeBannerInternal(); }
                }, 1000);
            }
            @Override public void onAdOpened() { notifyEvent("onAdShown", "banner"); }
            @Override public void onAdClosed() { notifyEvent("onAdDismissed", "banner"); }
        });
        adView.loadAd(new AdRequest.Builder().build());

        FrameLayout container = new FrameLayout(activity);
        container.setBackgroundColor(Color.TRANSPARENT);
        container.addView(adView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER));

        ViewGroup contentView = activity.findViewById(android.R.id.content);
        FrameLayout.LayoutParams params = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        params.gravity = "top".equals(position) ? Gravity.TOP : Gravity.BOTTOM;
        contentView.addView(container, params);

        bannerView = adView;
        bannerContainer = container;
    }

    private static int getScreenWidthDp(Activity activity) {
        try {
            return Math.max(320, activity.getResources().getConfiguration().screenWidthDp);
        } catch (Exception e) {
            return 320;
        }
    }

    private void removeBannerInternal() {
        try {
            if (bannerView != null) {
                bannerView.destroy();
                bannerView = null;
            }
            if (bannerContainer != null && bannerContainer.getParent() instanceof ViewGroup) {
                ((ViewGroup) bannerContainer.getParent()).removeView(bannerContainer);
                bannerContainer = null;
            }
        } catch (Exception e) {
            Log.w(TAG, "removeBanner: " + e.getMessage());
        }
    }

    private void loadInterstitial(final String unitId, final Runnable onReady) {
        final Activity activity = bridge.getActivity();
        if (activity == null || loadingInterstitial) return;
        loadingInterstitial = true;
        interstitialUnitId = unitId;
        try {
            InterstitialAd.load(getContext(), unitId, new AdRequest.Builder().build(),
                new InterstitialAdLoadCallback() {
                    @Override public void onAdLoaded(final InterstitialAd ad) {
                        loadingInterstitial = false;
                        interstitialAd = ad;
                        ad.setFullScreenContentCallback(new FullScreenContentCallback() {
                            @Override public void onAdShowedFullScreenContent() {
                                notifyEvent("onAdShown", "interstitial");
                            }
                            @Override public void onAdFailedToShowFullScreenContent(AdError error) {
                                interstitialAd = null;
                                notifyFailed("interstitial", error.getMessage());
                                rejectPending("interstitial failed to show: " + error.getMessage());
                            }
                            @Override public void onAdDismissedFullScreenContent() {
                                interstitialAd = null;
                                notifyEvent("onAdDismissed", "interstitial");
                                rejectPending(null); // no-op when nothing pending
                                // Pre-warm the next interstitial for rapid replay flows.
                                loadInterstitial(interstitialUnitId != null ? interstitialUnitId : TEST_INTERSTITIAL_UNIT_ID, null);
                            }
                        });
                        notifyLoaded("interstitial");
                        if (pendingShowCall != null && !pendingShowCall.isReleased()) {
                            PluginCall pending = pendingShowCall;
                            pendingShowCall = null;
                            showLoadedInterstitial(pending);
                        }
                        if (onReady != null) mainHandler.post(onReady);
                    }
                    @Override public void onAdFailedToLoad(LoadAdError error) {
                        loadingInterstitial = false;
                        interstitialAd = null;
                        Log.w(TAG, "interstitial failed: " + error.getMessage());
                        notifyFailed("interstitial", error.getMessage());
                        rejectPending("interstitial failed to load: " + error.getMessage());
                    }
                });
        } catch (Exception e) {
            loadingInterstitial = false;
            Log.e(TAG, "loadInterstitial: " + e.getMessage());
            rejectPending("interstitial load error: " + e.getMessage());
        }
    }

    private void showLoadedInterstitial(final PluginCall call) {
        final InterstitialAd ad = interstitialAd;
        final Activity activity = bridge.getActivity();
        if (ad == null || activity == null) {
            JSObject ret = new JSObject();
            ret.put("shown", false);
            call.resolve(ret);
            return;
        }
        mainHandler.post(new Runnable() {
            @Override public void run() {
                try {
                    ad.show(activity);
                    JSObject ret = new JSObject();
                    ret.put("shown", true);
                    call.resolve(ret);
                } catch (Exception e) {
                    Log.w(TAG, "show interstitial: " + e.getMessage());
                    interstitialAd = null;
                    JSObject ret = new JSObject();
                    ret.put("shown", false);
                    call.resolve(ret);
                }
            }
        });
    }

    private void rejectPending(String message) {
        if (pendingShowCall != null && !pendingShowCall.isReleased()) {
            PluginCall pending = pendingShowCall;
            pendingShowCall = null;
            if (message != null) {
                pending.reject(message);
            } else {
                JSObject ret = new JSObject();
                ret.put("shown", false);
                pending.resolve(ret);
            }
        }
    }

    private void notifyLoaded(String type) {
        JSObject data = new JSObject();
        data.put("type", type);
        notifyListeners("onAdLoaded", data);
    }

    private void notifyFailed(String type, String message) {
        JSObject data = new JSObject();
        data.put("type", type);
        data.put("message", message == null ? "" : message);
        notifyListeners("onAdFailedToLoad", data);
    }

    private void notifyEvent(String event, String type) {
        JSObject data = new JSObject();
        data.put("type", type);
        notifyListeners(event, data);
    }
}
