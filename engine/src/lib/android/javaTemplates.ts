/**
 * GENERATED FILE — do not edit by hand.
 *
 * Regenerate with:  node scripts/sync-android-template.mjs
 * Source of truth:  android-template/ (MainActivity.java, AdMobPlugin.java,
 *                   AndroidManifest.xml, proguard-rules.pro, capacitor.config.ts)
 *
 * This module mirrors the native android-template sources as strings so the
 * in-browser APK-source export (Export Web/Game → android-override/) ships
 * EXACTLY the same REAL AdMob plugin code that the gradle template builds.
 * javaTemplates.test.ts fails when this file is out of sync with the
 * template files.
 */

/** Google's official public TEST AdMob APPLICATION_ID (always valid). */
export const ADMOB_TEST_APP_ID = "ca-app-pub-3940256099942544~3347511713";
/** Google's official TEST banner ad unit. */
export const ADMOB_TEST_BANNER_UNIT_ID = "ca-app-pub-3940256099942544/6300978111";
/** Google's official TEST interstitial ad unit. */
export const ADMOB_TEST_INTERSTITIAL_UNIT_ID = "ca-app-pub-3940256099942544/1033173712";

/** MainActivity.java from android-template (package templatized). */
export const MAIN_ACTIVITY_JAVA_TEMPLATE = "package __JAVA_PACKAGE__;\n\nimport android.graphics.Color;\nimport android.os.Build;\nimport android.os.Bundle;\nimport android.view.View;\nimport android.view.ViewParent;\nimport android.view.Window;\nimport android.view.WindowManager;\nimport android.webkit.WebView;\nimport android.webkit.WebSettings;\nimport androidx.core.view.WindowCompat;\nimport androidx.core.view.WindowInsetsCompat;\nimport androidx.core.view.WindowInsetsControllerCompat;\n\nimport com.getcapacitor.BridgeActivity;\nimport com.google.android.gms.ads.MobileAds;\n\npublic class MainActivity extends BridgeActivity {\n\n    // App background color — must match the game's dark theme.\n    // This color fills the cutout/notch area and any system bar gaps.\n    private static final int APP_BG_COLOR = Color.parseColor(\"#0e0e0e\");\n\n    @Override\n    protected void onCreate(Bundle savedInstanceState) {\n        requestWindowFeature(Window.FEATURE_NO_TITLE);\n        getWindow().setFlags(\n            WindowManager.LayoutParams.FLAG_FULLSCREEN,\n            WindowManager.LayoutParams.FLAG_FULLSCREEN\n        );\n\n        // Fix: Render into cutout area to prevent black/white bar on left/right\n        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {\n            WindowManager.LayoutParams lp = getWindow().getAttributes();\n            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;\n            getWindow().setAttributes(lp);\n        }\n\n        // Fix: Set window + decor view background to the app color so the\n        // cutout/notch area shows dark, not white/black\n        getWindow().setStatusBarColor(APP_BG_COLOR);\n        getWindow().setNavigationBarColor(APP_BG_COLOR);\n        getWindow().getDecorView().setBackgroundColor(APP_BG_COLOR);\n\n        hideSystemUI();\n\n        // REAL Google AdMob: register the native AdMob plugin bridge before\n        // super.onCreate() so window.Capacitor.Plugins.AdMob exists in the\n        // WebView as soon as the page loads.\n        registerPlugin(AdMobPlugin.class);\n\n        super.onCreate(savedInstanceState);\n\n        // Warm up the Google Mobile Ads SDK right away (async, non-blocking)\n        // so the first banner/interstitial request is instant.\n        try {\n            MobileAds.initialize(this, status -> { });\n        } catch (Exception e) {\n            // Invalid/missing AdMob App ID must never crash the game.\n        }\n\n        // Fix: Disable system font scaling in WebView (prevents cursor drift\n        // on Oppo/ColorOS) and inject cutout insets as CSS custom properties\n        fixWebView();\n    }\n\n    @Override\n    public void onResume() {\n        super.onResume();\n        hideSystemUI();\n    }\n\n    @Override\n    public void onWindowFocusChanged(boolean hasFocus) {\n        super.onWindowFocusChanged(hasFocus);\n        if (hasFocus) {\n            hideSystemUI();\n        }\n    }\n\n    private void hideSystemUI() {\n        Window window = getWindow();\n        View decorView = window.getDecorView();\n\n        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {\n            WindowInsetsControllerCompat controller =\n                WindowCompat.getInsetsController(window, decorView);\n            if (controller != null) {\n                controller.hide(WindowInsetsCompat.Type.systemBars());\n                controller.setSystemBarsBehavior(\n                    WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE\n                );\n            }\n        } else {\n            decorView.setSystemUiVisibility(\n                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY\n                | View.SYSTEM_UI_FLAG_FULLSCREEN\n                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION\n                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN\n                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION\n                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE\n            );\n        }\n        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);\n\n        // Re-apply bar colors after hiding system UI (Android can reset them)\n        window.setStatusBarColor(APP_BG_COLOR);\n        window.setNavigationBarColor(APP_BG_COLOR);\n    }\n\n    /**\n     * WebView fixes carried over from the engine shell (Android 13 / Oppo /\n     * ColorOS): dark background, fixed text zoom, no font boosting, and\n     * display-cutout insets exposed as CSS custom properties\n     * (--android-safe-left/right/top/bottom) so games can respect the notch.\n     */\n    private void fixWebView() {\n        try {\n            getWindow().getDecorView().post(() -> {\n                try {\n                    WebView webView = getBridge().getWebView();\n                    if (webView == null) return;\n\n                    // Fix 1: Dark WebView background — prevents white strips\n                    // in the cutout/notch area.\n                    webView.setBackgroundColor(APP_BG_COLOR);\n                    ViewParent parent = webView.getParent();\n                    while (parent != null) {\n                        if (parent instanceof android.view.ViewGroup) {\n                            ((android.view.ViewGroup) parent).setBackgroundColor(APP_BG_COLOR);\n                        }\n                        parent = parent.getParent();\n                    }\n\n                    WebSettings settings = webView.getSettings();\n\n                    // Fix 2: Force 100% text zoom — ignore system font scale.\n                    settings.setTextZoom(100);\n\n                    // Fix 3: Disable font boosting.\n                    settings.setMinimumFontSize(1);\n                    settings.setMinimumLogicalFontSize(1);\n\n                    // Fix 4: Inject cutout insets as CSS variables.\n                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {\n                        View decorView = getWindow().getDecorView();\n                        decorView.post(() -> {\n                            try {\n                                var insets = decorView.getRootWindowInsets();\n                                if (insets != null) {\n                                    var cutout = insets.getDisplayCutout();\n                                    if (cutout != null) {\n                                        float density = getResources().getDisplayMetrics().density;\n                                        int safeLeft = Math.round(cutout.getSafeInsetLeft() / density);\n                                        int safeRight = Math.round(cutout.getSafeInsetRight() / density);\n                                        int safeTop = Math.round(cutout.getSafeInsetTop() / density);\n                                        int safeBottom = Math.round(cutout.getSafeInsetBottom() / density);\n\n                                        String js = String.format(\n                                            \"document.documentElement.style.setProperty('--android-safe-left','%dpx');\" +\n                                            \"document.documentElement.style.setProperty('--android-safe-right','%dpx');\" +\n                                            \"document.documentElement.style.setProperty('--android-safe-top','%dpx');\" +\n                                            \"document.documentElement.style.setProperty('--android-safe-bottom','%dpx');\",\n                                            safeLeft, safeRight, safeTop, safeBottom\n                                        );\n                                        webView.evaluateJavascript(js, null);\n                                    }\n                                }\n                            } catch (Exception e) {\n                                // Cutout API not available or not needed\n                            }\n                        });\n                    }\n                } catch (Exception e) {\n                    // WebView not ready yet\n                }\n            });\n        } catch (Exception e) {\n            // Bridge not available\n        }\n    }\n}\n";

/** AdMobPlugin.java from android-template (package templatized). */
export const ADMOB_PLUGIN_JAVA_TEMPLATE = "package __JAVA_PACKAGE__;\n\nimport android.app.Activity;\nimport android.graphics.Color;\nimport android.os.Handler;\nimport android.os.Looper;\nimport android.util.Log;\nimport android.view.Gravity;\nimport android.view.View;\nimport android.view.ViewGroup;\nimport android.widget.FrameLayout;\n\nimport com.getcapacitor.JSObject;\nimport com.getcapacitor.Plugin;\nimport com.getcapacitor.PluginCall;\nimport com.getcapacitor.PluginMethod;\nimport com.getcapacitor.annotation.CapacitorPlugin;\n\nimport com.google.android.gms.ads.AdError;\nimport com.google.android.gms.ads.AdListener;\nimport com.google.android.gms.ads.AdRequest;\nimport com.google.android.gms.ads.AdSize;\nimport com.google.android.gms.ads.AdValue;\nimport com.google.android.gms.ads.AdView;\nimport com.google.android.gms.ads.FullScreenContentCallback;\nimport com.google.android.gms.ads.LoadAdError;\nimport com.google.android.gms.ads.MobileAds;\nimport com.google.android.gms.ads.initialization.InitializationStatus;\nimport com.google.android.gms.ads.initialization.OnInitializationCompleteListener;\nimport com.google.android.gms.ads.interstitial.InterstitialAd;\nimport com.google.android.gms.ads.interstitial.InterstitialAdLoadCallback;\n\n/**\n * REAL Google AdMob Capacitor plugin (Sweet / Applet Engine).\n *\n * Backed by the official Google Mobile Ads SDK\n * (com.google.android.gms:play-services-ads) declared in app/build.gradle.\n * The AdMob APPLICATION_ID is read from AndroidManifest.xml meta-data\n * \"com.google.android.gms.ads.APPLICATION_ID\" (required by the SDK — the app\n * crashes at init without it, so the template ships Google's public TEST app\n * ID by default and the export pipeline swaps in the developer's real ID).\n *\n * JS API (window.Capacitor.Plugins.AdMob):\n *   initialize()                       -> MobileAds.initialize()\n *   showBanner({ adUnitId, position }) -> anchored banner (bottom|top)\n *   hideBanner()                       -> remove banner\n *   prepareInterstitial({ adUnitId })  -> pre-load interstitial\n *   showInterstitial({ adUnitId })     -> load-then-show interstitial\n *\n * Events (addListener):\n *   \"onAdLoaded\" / \"onAdFailedToLoad\" / \"onAdShown\" / \"onAdDismissed\"\n *   payloads: { type: \"banner\" | \"interstitial\", ... }\n *\n * The export runtime registers window.__sweetforgeHasAds / __sweetforgeShowAd\n * on top of this plugin, which lights up the game-script API functions\n * has_ads() and play_ad(\"banner\"|\"interstitial\") inside exported APKs.\n *\n * All ad unit IDs fall back to Google's official TEST ad units, so a game\n * always serves test ads until the developer replaces the IDs in the\n * export pipeline — clicking test ads is safe and policy-compliant.\n */\n@CapacitorPlugin(name = \"AdMob\")\npublic class AdMobPlugin extends Plugin {\n\n    private static final String TAG = \"AdMobPlugin\";\n\n    /** Google's official AdMob TEST app id (never ship a fake format here). */\n    public static final String TEST_APP_ID = \"ca-app-pub-3940256099942544~3347511713\";\n    /** Google's official TEST banner ad unit. */\n    public static final String TEST_BANNER_UNIT_ID = \"ca-app-pub-3940256099942544/6300978111\";\n    /** Google's official TEST interstitial ad unit. */\n    public static final String TEST_INTERSTITIAL_UNIT_ID = \"ca-app-pub-3940256099942544/1033173712\";\n\n    private final Handler mainHandler = new Handler(Looper.getMainLooper());\n\n    private AdView bannerView = null;\n    private FrameLayout bannerContainer = null;\n    private String bannerPosition = \"bottom\";\n\n    private InterstitialAd interstitialAd = null;\n    private String interstitialUnitId = null;\n    /** Call that asked for an interstitial while one was still loading. */\n    private PluginCall pendingShowCall = null;\n    private boolean loadingInterstitial = false;\n    private boolean mobileAdsInitialized = false;\n\n    // ------------------------------------------------------------------\n    // Lifecycle\n    // ------------------------------------------------------------------\n\n    @Override\n    public void load() {\n        super.load();\n        // Initialize the Mobile Ads SDK as soon as the bridge is ready so the\n        // first interstitial/banner request is not delayed by SDK init.\n        initializeMobileAds(null);\n    }\n\n    @Override\n    protected void handleOnResume() {\n        super.handleOnResume();\n        if (bannerView != null) bannerView.resume();\n    }\n\n    @Override\n    protected void handleOnPause() {\n        super.handleOnPause();\n        if (bannerView != null) bannerView.pause();\n    }\n\n    @Override\n    protected void handleOnDestroy() {\n        super.handleOnDestroy();\n        removeBannerInternal();\n        if (interstitialAd != null) {\n            interstitialAd = null;\n        }\n    }\n\n    // ------------------------------------------------------------------\n    // JS API\n    // ------------------------------------------------------------------\n\n    /** initialize() — explicitly initialize the Google Mobile Ads SDK. */\n    @PluginMethod\n    public void initialize(final PluginCall call) {\n        initializeMobileAds(new Runnable() {\n            @Override public void run() { /* completion handled below */ }\n        });\n        // MobileAds.initialize is async; resolve immediately — the SDK queues\n        // requests until initialization completes, so callers need not wait.\n        JSObject ret = new JSObject();\n        ret.put(\"initialized\", true);\n        call.resolve(ret);\n    }\n\n    /**\n     * showBanner({ adUnitId?, position? }) — anchored adaptive banner pinned\n     * to the bottom (default) or top of the game view.\n     */\n    @PluginMethod\n    public void showBanner(final PluginCall call) {\n        final String unitId = sanitizeUnitId(call.getString(\"adUnitId\"), TEST_BANNER_UNIT_ID);\n        final String position = \"top\".equalsIgnoreCase(call.getString(\"position\", \"bottom\")) ? \"top\" : \"bottom\";\n        final Activity activity = bridge.getActivity();\n        if (activity == null || activity.isFinishing()) {\n            call.reject(\"Activity not available\");\n            return;\n        }\n        mainHandler.post(new Runnable() {\n            @Override public void run() {\n                try {\n                    showBannerOnUiThread(activity, unitId, position);\n                    JSObject ret = new JSObject();\n                    ret.put(\"shown\", true);\n                    ret.put(\"position\", position);\n                    call.resolve(ret);\n                } catch (Exception e) {\n                    Log.w(TAG, \"showBanner failed: \" + e.getMessage());\n                    call.reject(\"showBanner failed: \" + e.getMessage());\n                }\n            }\n        });\n    }\n\n    /** hideBanner() — remove the banner from the view hierarchy. */\n    @PluginMethod\n    public void hideBanner(final PluginCall call) {\n        mainHandler.post(new Runnable() {\n            @Override public void run() {\n                removeBannerInternal();\n                call.resolve();\n            }\n        });\n    }\n\n    /**\n     * prepareInterstitial({ adUnitId? }) — pre-load an interstitial so a\n     * later showInterstitial() displays instantly.\n     */\n    @PluginMethod\n    public void prepareInterstitial(final PluginCall call) {\n        final String unitId = sanitizeUnitId(call.getString(\"adUnitId\"), TEST_INTERSTITIAL_UNIT_ID);\n        loadInterstitial(unitId, null);\n        JSObject ret = new JSObject();\n        ret.put(\"loading\", true);\n        call.resolve(ret);\n    }\n\n    /**\n     * showInterstitial({ adUnitId? }) — shows a pre-loaded interstitial,\n     * otherwise loads one first and shows it as soon as it arrives.\n     * Resolves { shown: true } when an ad is actually displayed.\n     */\n    @PluginMethod\n    public void showInterstitial(final PluginCall call) {\n        final String unitId = sanitizeUnitId(call.getString(\"adUnitId\"), TEST_INTERSTITIAL_UNIT_ID);\n        final Activity activity = bridge.getActivity();\n        if (activity == null || activity.isFinishing()) {\n            call.reject(\"Activity not available\");\n            return;\n        }\n        if (interstitialAd != null) {\n            showLoadedInterstitial(call);\n            return;\n        }\n        // Nothing loaded yet — remember the call and load; onAdLoaded shows it.\n        pendingShowCall = call;\n        if (!loadingInterstitial) {\n            loadInterstitial(unitId, new Runnable() {\n                @Override public void run() {\n                    // onAdLoaded path — handled by callback; if load failed the\n                    // callback rejects the pending call.\n                }\n            });\n        }\n    }\n\n    // ------------------------------------------------------------------\n    // Internals\n    // ------------------------------------------------------------------\n\n    private void initializeMobileAds(final Runnable done) {\n        if (mobileAdsInitialized) {\n            if (done != null) done.run();\n            return;\n        }\n        mobileAdsInitialized = true;\n        try {\n            MobileAds.initialize(getContext(), new OnInitializationCompleteListener() {\n                @Override public void onInitializationComplete(InitializationStatus status) {\n                    Log.d(TAG, \"MobileAds initialized: \" + status.getAdapterStatusMap().keySet());\n                    if (done != null) mainHandler.post(done);\n                }\n            });\n        } catch (Exception e) {\n            // Missing/invalid AdMob app id in the manifest crashes here on some\n            // SDK versions — swallow so the GAME keeps running without ads.\n            Log.e(TAG, \"MobileAds init failed: \" + e.getMessage());\n        }\n    }\n\n    private static String sanitizeUnitId(String raw, String fallback) {\n        if (raw == null) return fallback;\n        String id = raw.trim();\n        // Real unit ids look like ca-app-pub-XXXX/YYYY. Anything else would\n        // get the app flagged/rejected — fall back to Google's test unit.\n        if (id.matches(\"ca-app-pub-\\\\d{10,}/\\\\d{5,}\")) return id;\n        return fallback;\n    }\n\n    private void showBannerOnUiThread(final Activity activity, final String unitId, final String position) {\n        removeBannerInternal();\n        bannerPosition = position;\n\n        AdView adView = new AdView(activity);\n        adView.setAdUnitId(unitId);\n        try {\n            // Anchored adaptive banner sized to the current screen width.\n            AdSize adaptive = AdSize.getCurrentOrientationAnchoredAdaptiveBannerAdSize(activity, getScreenWidthDp(activity));\n            adView.setAdSize(adaptive);\n        } catch (Exception e) {\n            adView.setAdSize(AdSize.BANNER);\n        }\n        adView.setAdListener(new AdListener() {\n            @Override public void onAdLoaded() {\n                notifyLoaded(\"banner\");\n            }\n            @Override public void onAdFailedToLoad(LoadAdError error) {\n                Log.w(TAG, \"banner failed: \" + error.getMessage());\n                notifyFailed(\"banner\", error.getMessage());\n                // A failed banner is dead weight — drop it quietly.\n                mainHandler.postDelayed(new Runnable() {\n                    @Override public void run() { removeBannerInternal(); }\n                }, 1000);\n            }\n            @Override public void onAdOpened() { notifyEvent(\"onAdShown\", \"banner\"); }\n            @Override public void onAdClosed() { notifyEvent(\"onAdDismissed\", \"banner\"); }\n        });\n        adView.loadAd(new AdRequest.Builder().build());\n\n        FrameLayout container = new FrameLayout(activity);\n        container.setBackgroundColor(Color.TRANSPARENT);\n        container.addView(adView, new FrameLayout.LayoutParams(\n                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER));\n\n        ViewGroup contentView = activity.findViewById(android.R.id.content);\n        FrameLayout.LayoutParams params = new FrameLayout.LayoutParams(\n                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);\n        params.gravity = \"top\".equals(position) ? Gravity.TOP : Gravity.BOTTOM;\n        contentView.addView(container, params);\n\n        bannerView = adView;\n        bannerContainer = container;\n    }\n\n    private static int getScreenWidthDp(Activity activity) {\n        try {\n            return Math.max(320, activity.getResources().getConfiguration().screenWidthDp);\n        } catch (Exception e) {\n            return 320;\n        }\n    }\n\n    private void removeBannerInternal() {\n        try {\n            if (bannerView != null) {\n                bannerView.destroy();\n                bannerView = null;\n            }\n            if (bannerContainer != null && bannerContainer.getParent() instanceof ViewGroup) {\n                ((ViewGroup) bannerContainer.getParent()).removeView(bannerContainer);\n                bannerContainer = null;\n            }\n        } catch (Exception e) {\n            Log.w(TAG, \"removeBanner: \" + e.getMessage());\n        }\n    }\n\n    private void loadInterstitial(final String unitId, final Runnable onReady) {\n        final Activity activity = bridge.getActivity();\n        if (activity == null || loadingInterstitial) return;\n        loadingInterstitial = true;\n        interstitialUnitId = unitId;\n        try {\n            InterstitialAd.load(getContext(), unitId, new AdRequest.Builder().build(),\n                new InterstitialAdLoadCallback() {\n                    @Override public void onAdLoaded(final InterstitialAd ad) {\n                        loadingInterstitial = false;\n                        interstitialAd = ad;\n                        ad.setFullScreenContentCallback(new FullScreenContentCallback() {\n                            @Override public void onAdShowedFullScreenContent() {\n                                notifyEvent(\"onAdShown\", \"interstitial\");\n                            }\n                            @Override public void onAdFailedToShowFullScreenContent(AdError error) {\n                                interstitialAd = null;\n                                notifyFailed(\"interstitial\", error.getMessage());\n                                rejectPending(\"interstitial failed to show: \" + error.getMessage());\n                            }\n                            @Override public void onAdDismissedFullScreenContent() {\n                                interstitialAd = null;\n                                notifyEvent(\"onAdDismissed\", \"interstitial\");\n                                rejectPending(null); // no-op when nothing pending\n                                // Pre-warm the next interstitial for rapid replay flows.\n                                loadInterstitial(interstitialUnitId != null ? interstitialUnitId : TEST_INTERSTITIAL_UNIT_ID, null);\n                            }\n                        });\n                        notifyLoaded(\"interstitial\");\n                        if (pendingShowCall != null && !pendingShowCall.isReleased()) {\n                            PluginCall pending = pendingShowCall;\n                            pendingShowCall = null;\n                            showLoadedInterstitial(pending);\n                        }\n                        if (onReady != null) mainHandler.post(onReady);\n                    }\n                    @Override public void onAdFailedToLoad(LoadAdError error) {\n                        loadingInterstitial = false;\n                        interstitialAd = null;\n                        Log.w(TAG, \"interstitial failed: \" + error.getMessage());\n                        notifyFailed(\"interstitial\", error.getMessage());\n                        rejectPending(\"interstitial failed to load: \" + error.getMessage());\n                    }\n                });\n        } catch (Exception e) {\n            loadingInterstitial = false;\n            Log.e(TAG, \"loadInterstitial: \" + e.getMessage());\n            rejectPending(\"interstitial load error: \" + e.getMessage());\n        }\n    }\n\n    private void showLoadedInterstitial(final PluginCall call) {\n        final InterstitialAd ad = interstitialAd;\n        final Activity activity = bridge.getActivity();\n        if (ad == null || activity == null) {\n            JSObject ret = new JSObject();\n            ret.put(\"shown\", false);\n            call.resolve(ret);\n            return;\n        }\n        mainHandler.post(new Runnable() {\n            @Override public void run() {\n                try {\n                    ad.show(activity);\n                    JSObject ret = new JSObject();\n                    ret.put(\"shown\", true);\n                    call.resolve(ret);\n                } catch (Exception e) {\n                    Log.w(TAG, \"show interstitial: \" + e.getMessage());\n                    interstitialAd = null;\n                    JSObject ret = new JSObject();\n                    ret.put(\"shown\", false);\n                    call.resolve(ret);\n                }\n            }\n        });\n    }\n\n    private void rejectPending(String message) {\n        if (pendingShowCall != null && !pendingShowCall.isReleased()) {\n            PluginCall pending = pendingShowCall;\n            pendingShowCall = null;\n            if (message != null) {\n                pending.reject(message);\n            } else {\n                JSObject ret = new JSObject();\n                ret.put(\"shown\", false);\n                pending.resolve(ret);\n            }\n        }\n    }\n\n    private void notifyLoaded(String type) {\n        JSObject data = new JSObject();\n        data.put(\"type\", type);\n        notifyListeners(\"onAdLoaded\", data);\n    }\n\n    private void notifyFailed(String type, String message) {\n        JSObject data = new JSObject();\n        data.put(\"type\", type);\n        data.put(\"message\", message == null ? \"\" : message);\n        notifyListeners(\"onAdFailedToLoad\", data);\n    }\n\n    private void notifyEvent(String event, String type) {\n        JSObject data = new JSObject();\n        data.put(\"type\", type);\n        notifyListeners(event, data);\n    }\n}\n";

/** AndroidManifest.xml template from android-template. */
export const ANDROID_MANIFEST_TEMPLATE = "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<manifest xmlns:android=\"http://schemas.android.com/apk/res/android\"\n    xmlns:tools=\"http://schemas.android.com/tools\">\n\n    <application\n        android:allowBackup=\"true\"\n        android:icon=\"@mipmap/ic_launcher\"\n        android:label=\"@string/app_name\"\n        android:roundIcon=\"@mipmap/ic_launcher_round\"\n        android:supportsRtl=\"true\"\n        android:theme=\"@style/AppTheme\"\n        android:networkSecurityConfig=\"@xml/network_security_config\"\n        android:usesCleartextTraffic=\"true\"\n        android:requestLegacyExternalStorage=\"true\"\n        android:hardwareAccelerated=\"true\"\n        tools:replace=\"android:allowBackup\">\n\n        <activity\n            android:configChanges=\"orientation|keyboardHidden|keyboard|screenSize|locale|smallestScreenSize|screenLayout|uiMode|navigation|density\"\n            android:name=\".MainActivity\"\n            android:label=\"@string/title_activity_main\"\n            android:theme=\"@style/AppTheme.NoActionBarLaunch\"\n            android:launchMode=\"singleTask\"\n            android:exported=\"true\"\n            android:screenOrientation=\"{{ORIENTATION}}\">\n\n            <intent-filter>\n                <action android:name=\"android.intent.action.MAIN\" />\n                <category android:name=\"android.intent.category.LAUNCHER\" />\n            </intent-filter>\n\n        </activity>\n\n        <!--\n          REAL Google AdMob (Google Mobile Ads SDK).\n          The APPLICATION_ID below is REQUIRED — the SDK crashes at init when\n          it is missing. The export pipeline replaces {{ADMOB_APP_ID}} with the\n          App ID entered in Game Settings → AdMob; when none is configured the\n          pipeline falls back to Google's official public TEST app id so the\n          APK still builds and serves test ads.\n        -->\n        <meta-data\n            android:name=\"com.google.android.gms.ads.APPLICATION_ID\"\n            android:value=\"{{ADMOB_APP_ID}}\"/>\n\n        <provider\n            android:name=\"androidx.core.content.FileProvider\"\n            android:authorities=\"\${applicationId}.fileprovider\"\n            android:exported=\"false\"\n            android:grantUriPermissions=\"true\">\n            <meta-data\n                android:name=\"android.support.FILE_PROVIDER_PATHS\"\n                android:resource=\"@xml/file_paths\"></meta-data>\n        </provider>\n    </application>\n\n    <uses-permission android:name=\"android.permission.INTERNET\" />\n    <uses-permission android:name=\"android.permission.ACCESS_NETWORK_STATE\" />\n</manifest>\n";

/** proguard-rules.pro from android-template (engine package normalized). */
export const PROGUARD_RULES_TEMPLATE = "# Sweet / Applet Engine game export — ProGuard rules.\n\n# --- Capacitor bridge -------------------------------------------------\n# Capacitor plugins are reached via reflection from the WebView bridge.\n-keepclassmembers class * extends com.getcapacitor.Plugin {\n    public <methods>;\n}\n-keep class com.getcapacitor.** { *; }\n\n# --- Engine plugins (Fullscreen / AdMob) -------------------------------\n-keep class com.applet.engine.** { *; }\n\n# --- REAL Google AdMob (play-services-ads) -----------------------------\n-keep class com.google.android.gms.ads.** { *; }\n-keep class com.google.android.gms.internal.ads.** { *; }\n-keep class com.google.android.gms.common.GoogleApiAvailability { *; }\n-dontwarn com.google.android.gms.ads.**\n-dontwarn com.google.android.gms.internal.ads.**\n\n# If your project uses WebView with JS, uncomment the following\n# and specify the fully qualified class name to the JavaScript interface\n# class:\n#-keepclassmembers class fqcn.of.javascript.interface.for.webview {\n#   public *;\n#}\n\n# Uncomment this to preserve the line number information for\n# debugging stack traces.\n#-keepattributes SourceFile,LineNumberTable\n\n# If you keep the line number information, uncomment this to\n# hide the original source file name.\n#-renamesourcefileattribute SourceFile\n";

/** capacitor.config.ts template from android-template. */
export const CAPACITOR_CONFIG_TEMPLATE = "import type { CapacitorConfig } from '@capacitor/cli';\n\n/**\n * Capacitor configuration for this exported game.\n * Generated by Applet Engine's prepare-android-export.mjs / Game Settings.\n *\n * Placeholders replaced at export time:\n *   {{APP_ID}}   — Android application id (Game Settings → Package Name)\n *   {{APP_NAME}} — display name\n *   {{ADMOB_APP_ID}}          — AdMob APPLICATION_ID (also in the manifest)\n *   {{ADMOB_BANNER_ID}}       — default banner ad unit id (test id if unset)\n *   {{ADMOB_INTERSTITIAL_ID}} — default interstitial ad unit id (test id if unset)\n */\nconst config: CapacitorConfig = {\n  appId: '{{APP_ID}}',\n  appName: '{{APP_NAME}}',\n  webDir: 'www',\n  server: {\n    androidScheme: 'https',\n  },\n  android: {\n    allowMixedContent: true,\n    backgroundColor: '#0e0e0e',\n  },\n  plugins: {\n    SplashScreen: {\n      launchShowDuration: 0,\n      backgroundColor: '#0e0e0e',\n    },\n    AdMob: {\n      appId: '{{ADMOB_APP_ID}}',\n      bannerAdUnitId: '{{ADMOB_BANNER_ID}}',\n      interstitialAdUnitId: '{{ADMOB_INTERSTITIAL_ID}}',\n    },\n  },\n};\n\nexport default config;\n";

/** A real AdMob APPLICATION_ID looks like ca-app-pub-XXXXXXXXXX~YYYYYYYYY. */
export function isValidAdmobAppId(value: unknown): boolean {
  return /^ca-app-pub-\d{10,}~\d{5,}$/.test(String(value ?? "").trim());
}

/** A real AdMob ad unit id looks like ca-app-pub-XXXXXXXXXX/YYYYYYYYY. */
export function isValidAdmobUnitId(value: unknown): boolean {
  return /^ca-app-pub-\d{10,}\/\d{5,}$/.test(String(value ?? "").trim());
}

export interface AndroidExportConfig {
  appName: string;
  packageName: string;
  /** Effective orientation lock — resolved through the canvas-parity rule. */
  orientation: "portrait" | "landscape";
  version: string;
  versionCode: number;
  admobAppId?: string;
  admobBannerAdUnitId?: string;
  admobInterstitialAdUnitId?: string;
  /** Engine java package used by the template sources. */
  enginePackage?: string;
}

const escapeXml = (s: string): string =>
  String(s).replace(/[<>&"']/g, (c) =>
    (c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === "&" ? "&amp;" : c === '"' ? "&quot;" : "&apos;"),
  );

/**
 * Build every android-override/ file for the APK-source export ZIP.
 * The user copies this folder over the generated android/ project after
 * 'npx cap add android' (see the export README) — or merges the same
 * content manually. The engine java package (AdMobPlugin) stays in its own
 * package while MainActivity is stamped with the user's application package.
 */
export function buildAndroidOverrideFiles(cfg: AndroidExportConfig): Record<string, string> {
  // SECURITY (defense in depth): suntingan input di sini JUGA walaupun
  // page.tsx sudah sanitize — function ini mesti selamat berdiri sendiri.
  // packageName → gradle applicationId, Java `package`, ZIP folder path
  // (zip-slip); version/versionCode → gradle literals.
  const safePackage = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(cfg.packageName)
    ? cfg.packageName
    : "com.example.mygame";
  const safeVersion = /^\d+(\.\d+){0,3}(-[a-zA-Z0-9.]+)?$/.test(cfg.version) ? cfg.version : "1.0.0";
  const safeVersionCode = Number.isFinite(cfg.versionCode) && cfg.versionCode >= 1 ? Math.floor(cfg.versionCode) : 1;
  const enginePackage = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(cfg.enginePackage || "")
    ? (cfg.enginePackage as string)
    : "com.applet.engine";
  const appId = isValidAdmobAppId(cfg.admobAppId)
    ? String(cfg.admobAppId).trim()
    : ADMOB_TEST_APP_ID;
  const bannerId = isValidAdmobUnitId(cfg.admobBannerAdUnitId)
    ? String(cfg.admobBannerAdUnitId).trim()
    : ADMOB_TEST_BANNER_UNIT_ID;
  const interstitialId = isValidAdmobUnitId(cfg.admobInterstitialAdUnitId)
    ? String(cfg.admobInterstitialAdUnitId).trim()
    : ADMOB_TEST_INTERSTITIAL_UNIT_ID;
  const pkgPath = safePackage.split(".").join("/");
  const enginePath = enginePackage.split(".").join("/");

  const manifest = ANDROID_MANIFEST_TEMPLATE.replace(/\{\{APP_NAME\}\}/g, escapeXml(cfg.appName))
    .replace(/\{\{ORIENTATION\}\}/g, cfg.orientation)
    .replace(/\{\{ADMOB_APP_ID\}\}/g, appId);

  const capacitorConfig = CAPACITOR_CONFIG_TEMPLATE.replace(/\{\{APP_ID\}\}/g, safePackage)
    .replace(/\{\{APP_NAME\}\}/g, escapeXml(cfg.appName))
    .replace(/\{\{ADMOB_APP_ID\}\}/g, appId)
    .replace(/\{\{ADMOB_BANNER_ID\}\}/g, bannerId)
    .replace(/\{\{ADMOB_INTERSTITIAL_ID\}\}/g, interstitialId);

  // Gradle file built from plain lines — gradle uses $var interpolation in
  // double-quoted strings, so no TS template literals here.
  const g = [
    "apply plugin: 'com.android.application'",
    "",
    "android {",
    "    namespace '" + enginePackage + "'",
    "    compileSdk rootProject.ext.compileSdkVersion",
    "    defaultConfig {",
    '        applicationId "' + safePackage + '"',
    "        minSdkVersion rootProject.ext.minSdkVersion",
    "        targetSdkVersion rootProject.ext.targetSdkVersion",
    "        versionCode " + safeVersionCode,
    '        versionName "' + safeVersion + '"',
    '        testInstrumentationRunner "androidx.test.runner.AndroidJUnitRunner"',
    "        aaptOptions {",
    "            ignoreAssetsPattern '!.svn:!.git:!.ds_store:!*.scc:.*:!CVS:!thumbs.db:!picasa.ini:!*~'",
    "        }",
    "    }",
    "",
    "    signingConfigs {",
    "        release {",
    "            // Optional signing — create keystore.properties next to the",
    "            // android/ folder to sign release builds for the Play Store.",
    "            def keystoreProps = new Properties()",
    "            def keystorePropsFile = file('../keystore.properties')",
    "            if (keystorePropsFile.exists()) {",
    "                keystorePropsFile.withInputStream { keystoreProps.load(it) }",
    "                storeFile file(keystoreProps['storeFile'])",
    "                storePassword keystoreProps['storePassword']",
    "                keyAlias keystoreProps['keyAlias']",
    "                keyPassword keystoreProps['keyPassword']",
    "            }",
    "        }",
    "    }",
    "",
    "    buildTypes {",
    "        release {",
    "            minifyEnabled true",
    "            shrinkResources true",
    "            proguardFiles getDefaultProguardFile('proguard-android.txt'), 'proguard-rules.pro'",
    "            if (file('../keystore.properties').exists()) {",
    "                signingConfig signingConfigs.release",
    "            }",
    "        }",
    "        debug {",
    "            minifyEnabled false",
    "        }",
    "    }",
    "}",
    "",
    "repositories {",
    "    flatDir {",
    "        dirs '../capacitor-cordova-android-plugins/src/main/libs', 'libs'",
    "    }",
    "}",
    "",
    "apply from: 'capacitor.build.gradle'",
    "",
    "dependencies {",
    "    implementation fileTree(include: ['*.jar'], dir: 'libs')",
    '    implementation "androidx.appcompat:appcompat:$androidxAppCompatVersion"',
    '    implementation "androidx.coordinatorlayout:coordinatorlayout:$androidxCoordinatorLayoutVersion"',
    '    implementation "androidx.core:core-splashscreen:$coreSplashScreenVersion"',
    "    implementation project(':capacitor-android')",
    '    testImplementation "junit:junit:$junitVersion"',
    '    androidTestImplementation "androidx.test.ext:junit:$androidxJunitVersion"',
    '    androidTestImplementation "androidx.test.espresso:espresso-core:$androidxEspressoCoreVersion"',
    "    implementation project(':capacitor-cordova-android-plugins')",
    "",
    "    // REAL Google AdMob — official Google Mobile Ads SDK.",
    "    // AdMobPlugin is registered in MainActivity; the APPLICATION_ID",
    "    // meta-data lives in AndroidManifest.xml.",
    "    implementation 'com.google.android.gms:play-services-ads:23.6.0'",
    "}",
  ];
  const gradle = g.join("\n") + "\n";

  const proguard = PROGUARD_RULES_TEMPLATE.replace(/com\.applet\.engine/g, enginePackage);

  const mainActivity = MAIN_ACTIVITY_JAVA_TEMPLATE.replace(
    "package __JAVA_PACKAGE__;",
    "package " + safePackage + ";",
  );
  const admobPlugin = ADMOB_PLUGIN_JAVA_TEMPLATE.replace(
    "package __JAVA_PACKAGE__;",
    "package " + enginePackage + ";",
  );

  return {
    "AndroidManifest.xml": manifest,
    "capacitor.config.ts": capacitorConfig,
    "app/build.gradle": gradle,
    "app/proguard-rules.pro": proguard,
    ["app/src/main/java/" + pkgPath + "/MainActivity.java"]: mainActivity,
    ["app/src/main/java/" + enginePath + "/AdMobPlugin.java"]: admobPlugin,
  };
}
