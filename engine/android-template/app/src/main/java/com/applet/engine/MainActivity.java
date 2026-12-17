package com.applet.engine;

import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.ViewParent;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebView;
import android.webkit.WebSettings;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;
import com.google.android.gms.ads.MobileAds;

public class MainActivity extends BridgeActivity {

    // App background color — must match the game's dark theme.
    // This color fills the cutout/notch area and any system bar gaps.
    private static final int APP_BG_COLOR = Color.parseColor("#0e0e0e");

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        getWindow().setFlags(
            WindowManager.LayoutParams.FLAG_FULLSCREEN,
            WindowManager.LayoutParams.FLAG_FULLSCREEN
        );

        // Fix: Render into cutout area to prevent black/white bar on left/right
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }

        // Fix: Set window + decor view background to the app color so the
        // cutout/notch area shows dark, not white/black
        getWindow().setStatusBarColor(APP_BG_COLOR);
        getWindow().setNavigationBarColor(APP_BG_COLOR);
        getWindow().getDecorView().setBackgroundColor(APP_BG_COLOR);

        hideSystemUI();

        // REAL Google AdMob: register the native AdMob plugin bridge before
        // super.onCreate() so window.Capacitor.Plugins.AdMob exists in the
        // WebView as soon as the page loads.
        registerPlugin(AdMobPlugin.class);

        super.onCreate(savedInstanceState);

        // Warm up the Google Mobile Ads SDK right away (async, non-blocking)
        // so the first banner/interstitial request is instant.
        try {
            MobileAds.initialize(this, status -> { });
        } catch (Exception e) {
            // Invalid/missing AdMob App ID must never crash the game.
        }

        // Fix: Disable system font scaling in WebView (prevents cursor drift
        // on Oppo/ColorOS) and inject cutout insets as CSS custom properties
        fixWebView();
    }

    @Override
    public void onResume() {
        super.onResume();
        hideSystemUI();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            hideSystemUI();
        }
    }

    private void hideSystemUI() {
        Window window = getWindow();
        View decorView = window.getDecorView();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowInsetsControllerCompat controller =
                WindowCompat.getInsetsController(window, decorView);
            if (controller != null) {
                controller.hide(WindowInsetsCompat.Type.systemBars());
                controller.setSystemBarsBehavior(
                    WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                );
            }
        } else {
            decorView.setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
            );
        }
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        // Re-apply bar colors after hiding system UI (Android can reset them)
        window.setStatusBarColor(APP_BG_COLOR);
        window.setNavigationBarColor(APP_BG_COLOR);
    }

    /**
     * WebView fixes carried over from the engine shell (Android 13 / Oppo /
     * ColorOS): dark background, fixed text zoom, no font boosting, and
     * display-cutout insets exposed as CSS custom properties
     * (--android-safe-left/right/top/bottom) so games can respect the notch.
     */
    private void fixWebView() {
        try {
            getWindow().getDecorView().post(() -> {
                try {
                    WebView webView = getBridge().getWebView();
                    if (webView == null) return;

                    // Fix 1: Dark WebView background — prevents white strips
                    // in the cutout/notch area.
                    webView.setBackgroundColor(APP_BG_COLOR);
                    ViewParent parent = webView.getParent();
                    while (parent != null) {
                        if (parent instanceof android.view.ViewGroup) {
                            ((android.view.ViewGroup) parent).setBackgroundColor(APP_BG_COLOR);
                        }
                        parent = parent.getParent();
                    }

                    WebSettings settings = webView.getSettings();

                    // Fix 2: Force 100% text zoom — ignore system font scale.
                    settings.setTextZoom(100);

                    // Fix 3: Disable font boosting.
                    settings.setMinimumFontSize(1);
                    settings.setMinimumLogicalFontSize(1);

                    // Fix 4: Inject cutout insets as CSS variables.
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                        View decorView = getWindow().getDecorView();
                        decorView.post(() -> {
                            try {
                                var insets = decorView.getRootWindowInsets();
                                if (insets != null) {
                                    var cutout = insets.getDisplayCutout();
                                    if (cutout != null) {
                                        float density = getResources().getDisplayMetrics().density;
                                        int safeLeft = Math.round(cutout.getSafeInsetLeft() / density);
                                        int safeRight = Math.round(cutout.getSafeInsetRight() / density);
                                        int safeTop = Math.round(cutout.getSafeInsetTop() / density);
                                        int safeBottom = Math.round(cutout.getSafeInsetBottom() / density);

                                        String js = String.format(
                                            "document.documentElement.style.setProperty('--android-safe-left','%dpx');" +
                                            "document.documentElement.style.setProperty('--android-safe-right','%dpx');" +
                                            "document.documentElement.style.setProperty('--android-safe-top','%dpx');" +
                                            "document.documentElement.style.setProperty('--android-safe-bottom','%dpx');",
                                            safeLeft, safeRight, safeTop, safeBottom
                                        );
                                        webView.evaluateJavascript(js, null);
                                    }
                                }
                            } catch (Exception e) {
                                // Cutout API not available or not needed
                            }
                        });
                    }
                } catch (Exception e) {
                    // WebView not ready yet
                }
            });
        } catch (Exception e) {
            // Bridge not available
        }
    }
}
