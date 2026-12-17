package com.sweetforge.game;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.MimeTypeMap;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.SequenceInputStream;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

import org.json.JSONObject;

/**
 * SweetForge WebView host.
 *
 * The exported game (index.html + assets) is packaged inside the APK under
 * assets/www/. Instead of loading via file:// (CORS / ES-module / WebAssembly
 * restrictions), every request to https://appassets.local/... is intercepted
 * in shouldInterceptRequest and served straight from the asset store with a
 * correct MIME type. The https scheme makes the origin a secure context, so
 * fetch(), WebAssembly.instantiateStreaming() and web crypto all work.
 *
 * ==========================================================================
 * SPLASH NATIVE (v1.4.0) — kernel LEBIH DALAM daripada JavaScript
 * ==========================================================================
 * Splash dipaparkan oleh ANDROID ITU SENDIRI (ImageView/TextView di atas
 * WebView), BUKAN oleh JS. Sebab (permintaan dev):
 *  - WebView standalone lambat boot; splash JS hanya muncul selepas page
 *    parse — sebelum itu user nampak skrin hitam kosong.
 *  - Splash JS "bebankan" game: main thread parse + layout + rasterize
 *    overlay sebelum runtime mula. Splash native = kos SIFAR pada game.
 *  - Bila WebView akhirnya siap, splash HTML (satu templat sama dengan
 *    editor) sudah berada DI BAWAH overlay native — keduanya IDENTIK, jadi
 *    tiada kelip. Apabila runtime sedia, hideScript dalam page memanggil
 *    window.SFSplash.hide() → kedua-dua lapisan fade serentak.
 * Data (ditulis oleh penukar APK daripada splash-config.json dalam export
 * ZIP): assets/splash.json, assets/splash_logo.png, assets/splash_bg.png.
 * Kalau splash-config.json tiada (dev tak aktifkan splash), tiada overlay —
 * gelagat lama sepenuhnya.
 */
public class MainActivity extends Activity {

    private static final String HOST = "appassets.local";
    private static final String START_URL = "https://" + HOST + "/index.html";
    private static final String ASSET_ROOT = "www/";

    /**
     * Prepend guard: disable ServiceWorker registration on this intercepted
     * origin. Requests made from a ServiceWorker bypass
     * shouldInterceptRequest, so an activated worker would break asset
     * loading. The export registers with .catch(), so a rejected promise is
     * handled gracefully by the game.
     */
    private static final String SW_GUARD =
            "<script>if('serviceWorker' in navigator){try{navigator.serviceWorker.register="
            + "function(){return Promise.reject(new Error('service worker disabled in APK'));}}"
            + "catch(e){}}</script>";

    private WebView webView;
    /** Overlay splash native — null bila tiada splash config / sudah dibuang. */
    private FrameLayout splashOverlay;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#101820"));
        setContentView(webView);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        // Ignore the user's system font scale - games manage their own layout.
        s.setTextZoom(100);

        // SPLASH NATIVE: bridge JS↔Android mesti wujud SEBELUM page load —
        // hideScript (applet:ready) memanggil window.SFSplash.hide().
        // NOTA: class bridge WAJIB public + static (syarat reflection
        // JavascriptInterface — class private/inner menyebabkan method tak
        // dijumpai dan window.SFSplash undefined).
        webView.addJavascriptInterface(new SFSplashBridge(this), "SFSplash");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return serveAsset(request.getUrl());
            }

            // FIX (BLUE SCREEN, v1.4.6): bila halaman utama gagal dimuatkan
            // (aset rosak, 404, ralat WebView), buang splash native SEGERA.
            // Splash yang warnanya biru (pilihan dev) tidak boleh menutup
            // kegagalan — user mesti nampak ralat, bukan skrin biru kosong.
            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request != null && request.isForMainFrame()) {
                    removeSplashOverlayNow();
                }
                super.onReceivedError(view, request, error);
            }
        });
        webView.setWebChromeClient(new WebChromeClient());

        // SPLASH NATIVE: lukis overlay SEBELUM loadUrl supaya frame pertama
        // yang user nampak ialah splash, bukan skrin kosong WebView.
        installNativeSplash();

        webView.loadUrl(START_URL);
    }

    // ------------------------------------------------------------------
    // SPLASH NATIVE
    // ------------------------------------------------------------------

    /** Baca assets/splash.json + bitmaps, bina overlay native di atas WebView. */
    private void installNativeSplash() {
        try {
            String raw = readAssetString("splash.json");
            if (raw == null) return;
            JSONObject cfg = new JSONObject(raw);
            if (!cfg.optBoolean("active", false)) return;

            JSONObject bg = cfg.optJSONObject("bg");
            JSONObject logo = cfg.optJSONObject("logo");
            JSONObject text = cfg.optJSONObject("text");
            if (bg == null || logo == null || text == null) return;

            long minMs = cfg.optLong("minDurationMs", 1500);
            long fadeMs = cfg.optLong("fadeOutMs", 300);

            FrameLayout root = new FrameLayout(this);
            root.setBackgroundColor(parseHex(bg.optString("color", "#1e1e1e"), 0xFF1E1E1E));

            // --- Latar: gradient / imej / warna ---
            String bgType = bg.optString("type", "color");
            if ("gradient".equals(bgType)) {
                try {
                    GradientDrawable.Orientation o;
                    try {
                        o = GradientDrawable.Orientation.valueOf(bg.optString("orient", "TOP_BOTTOM"));
                    } catch (Exception e) {
                        o = GradientDrawable.Orientation.TOP_BOTTOM;
                    }
                    int from = parseHex(bg.optString("from", "#1e1e1e"), 0xFF1E1E1E);
                    int to = parseHex(bg.optString("to", "#3d2f4f"), 0xFF3D2F4F);
                    GradientDrawable gd = new GradientDrawable(o, new int[]{from, to});
                    root.setBackgroundDrawable(gd);
                } catch (Exception e) {
                    // kekal warna pepejal
                }
            } else if ("image".equals(bgType) && "bg".equals(bg.optString("imageFile"))) {
                Bitmap bmp = decodeAssetBitmap("splash_bg.png");
                if (bmp != null) {
                    ImageView bgView = new ImageView(this);
                    bgView.setImageBitmap(bmp);
                    // cover = CENTER_CROP (isi penuh, crop), contain = FIT_CENTER
                    boolean contain = "contain".equals(bg.optString("fit", "cover"));
                    bgView.setScaleType(contain ? ImageView.ScaleType.FIT_CENTER : ImageView.ScaleType.CENTER_CROP);
                    root.addView(bgView, new FrameLayout.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
                }
            }

            // --- Kandungan: container (center / lower) ---
            FrameLayout content = new FrameLayout(this);
            boolean lower = "lower".equals(logo.optString("position", "center"));
            FrameLayout.LayoutParams contentLp = new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            contentLp.gravity = lower ? (Gravity.CENTER_HORIZONTAL | Gravity.BOTTOM) : Gravity.CENTER;
            if (lower) contentLp.bottomMargin = Math.round(
                    getResources().getDisplayMetrics().heightPixels * 0.09f); // 9% (pariti CSS 9cqh)
            root.addView(content, contentLp);

            LinearLayout inner = new LinearLayout(this);
            inner.setOrientation(LinearLayout.VERTICAL);
            inner.setGravity(Gravity.CENTER);
            content.addView(inner, new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT,
                    Gravity.CENTER));

            int textColor = parseHex(text.optString("color", "#ffffff"), 0xFFFFFFFF);
            float scalePct = (float) text.optDouble("scalePct", 100.0) / 100f;

            // --- Logo / teks utama ---
            String mode = cfg.optString("mode", "image");
            if (("image".equals(mode) || "icon".equals(mode))
                    && "logo".equals(logo.optString("imageFile"))) {
                Bitmap bmp = decodeAssetBitmap("splash_logo.png");
                if (bmp != null) {
                    ImageView iv = new ImageView(this);
                    iv.setImageBitmap(bmp);
                    iv.setScaleType(ImageView.ScaleType.FIT_CENTER);
                    float scale = logo.optLong("scalePct", 40) / 100f;
                    int targetW = Math.round(
                            getResources().getDisplayMetrics().widthPixels * scale);
                    int targetH = Math.round(targetW * bmp.getHeight() / (float) bmp.getWidth());
                    final float radiusDp = (float) logo.optDouble("cornerRadius", 0.0);
                    if (radiusDp > 0f) {
                        // Radius CSS px @lebar rujukan 390 ≈ dp — × density → px.
                        final float r = radiusDp * getResources().getDisplayMetrics().density;
                        iv.setClipToOutline(true);
                        iv.setOutlineProvider(new ViewOutlineProviderRounded(r));
                    }
                    inner.addView(iv, new LinearLayout.LayoutParams(targetW, targetH));
                }
            } else if ("text".equals(mode)) {
                String big = text.optString("bigText", "");
                if (big != null && big.length() > 0) {
                    TextView tv = new TextView(this);
                    tv.setText(big);
                    tv.setTextColor(textColor);
                    tv.setGravity(Gravity.CENTER);
                    tv.setTypeface(tv.getTypeface(), android.graphics.Typeface.BOLD);
                    float px = getResources().getDisplayMetrics().widthPixels * 0.09f
                            * (logo.optLong("scalePct", 40) / 40f) * scalePct;
                    tv.setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX, Math.max(24f, px));
                    inner.addView(tv, new LinearLayout.LayoutParams(
                            ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
                }
            }

            // --- Kapsyen: nama + tagline (posisi dikawal dev: X/Y % skrin).
            // buildNativeSplashConfig hanya isi "name" bila showAppName aktif —
            // jadi kehadiran teks = nama tak kosong.
            String name = text.optString("name", "");
            String tagline = text.optString("tagline", "");
            boolean showName = name != null && name.length() > 0;
            boolean showTag = tagline != null && tagline.length() > 0;
            if (showName || showTag) {
                LinearLayout caption = new LinearLayout(this);
                caption.setOrientation(LinearLayout.VERTICAL);
                caption.setGravity(Gravity.CENTER);
                if (showName) {
                    TextView tv = new TextView(this);
                    tv.setText(name);
                    tv.setTextColor(textColor);
                    tv.setGravity(Gravity.CENTER);
                    tv.setTypeface(tv.getTypeface(), android.graphics.Typeface.BOLD);
                    float px = getResources().getDisplayMetrics().widthPixels * 0.046f * scalePct;
                    tv.setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX, Math.max(12f, px));
                    tv.setLetterSpacing(0.08f);
                    caption.addView(tv, new LinearLayout.LayoutParams(
                            ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
                }
                if (showTag) {
                    TextView tv = new TextView(this);
                    tv.setText(tagline);
                    tv.setTextColor(textColor);
                    tv.setGravity(Gravity.CENTER);
                    float px = getResources().getDisplayMetrics().widthPixels * 0.03f * scalePct;
                    tv.setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX, Math.max(10f, px));
                    tv.setAlpha(0.75f);
                    caption.addView(tv, new LinearLayout.LayoutParams(
                            ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
                }
                // KAWALAN POSISI TEKS (X/Y % lebar/tinggi skrin — pariti CSS
                // transform translate(cqw, cqh) pada .sf-splash-caption).
                float ox = (float) text.optDouble("offsetXPct", 0.0) / 100f;
                float oy = (float) text.optDouble("offsetYPct", 0.0) / 100f;
                caption.setTranslationX(ox * getResources().getDisplayMetrics().widthPixels);
                caption.setTranslationY(oy * getResources().getDisplayMetrics().heightPixels);
                LinearLayout.LayoutParams clp = new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
                clp.gravity = Gravity.CENTER_HORIZONTAL;
                clp.topMargin = Math.round(getResources().getDisplayMetrics().heightPixels * 0.02f);
                inner.addView(caption, clp);
            }

            // --- Pasang overlay di atas WebView (content root) ---
            splashOverlay = root;
            ViewGroup contentView = (ViewGroup) findViewById(android.R.id.content);
            contentView.addView(root, new ViewGroup.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

            // FALLOUT SAFETY: walaupun JS gagal isyarat hide (page rosak,
            // event tak sampai), splash MESTI hilang — auto-hide selepas
            // minDuration + fade + 8s, dan JANGAN sekali-kali sekat game.
            long capMs = minMs + fadeMs + 8000;
            contentView.postDelayed(new Runnable() {
                public void run() {
                    hideSplashOverlay(fadeMs);
                }
            }, capMs);
        } catch (Exception e) {
            // Splash MESTI tak pernah crash game — buang separuh overlay.
            removeSplashOverlayNow();
        }
    }

    /** Panggilan JS: window.SFSplash.hide() — dari hideScript (applet:ready).
     *  WAJIB public static (reflection JavascriptInterface Android hanya
     * jumpa method pada class public). */
    public static class SFSplashBridge {
        private final java.lang.ref.WeakReference<MainActivity> activityRef;
        SFSplashBridge(MainActivity activity) {
            this.activityRef = new java.lang.ref.WeakReference<MainActivity>(activity);
        }
        @JavascriptInterface
        public void hide() {
            final MainActivity act = activityRef.get();
            if (act == null) return;
            act.runOnUiThread(new Runnable() {
                public void run() {
                    act.onSFSplashHideRequested();
                }
            });
        }
    }

    /** Entry point dari SFSplashBridge (public — dipanggil lintas class). */
    public void onSFSplashHideRequested() {
        long minMs = 1500;
        long fadeMs = 300;
        try {
            String raw = readAssetString("splash.json");
            if (raw != null) {
                JSONObject cfg = new JSONObject(raw);
                minMs = cfg.optLong("minDurationMs", 1500);
                fadeMs = cfg.optLong("fadeOutMs", 300);
            }
        } catch (Exception e) {
            // guna default
        }
        hideSplashOverlay(fadeMs);
    }

    /** Fade-out overlay (sekali sahaja) — dipanggil oleh JS bridge atau cap. */
    private void hideSplashOverlay(long fadeMs) {
        final FrameLayout overlay = splashOverlay;
        if (overlay == null) return;
        splashOverlay = null; // idempotent — panggilan kedua diabaikan
        final long f = Math.max(0, fadeMs);
        overlay.animate().alpha(0f).setDuration(f).withEndAction(new Runnable() {
            public void run() {
                try {
                    ViewGroup parent = (ViewGroup) overlay.getParent();
                    if (parent != null) parent.removeView(overlay);
                } catch (Exception e) {
                    // biar
                }
            }
        }).start();
    }

    private void removeSplashOverlayNow() {
        FrameLayout overlay = splashOverlay;
        splashOverlay = null;
        if (overlay != null) {
            try {
                ViewGroup parent = (ViewGroup) overlay.getParent();
                if (parent != null) parent.removeView(overlay);
            } catch (Exception e) {
                // biar
            }
        }
    }

    /** Outline provider bulat untuk logo (cornerRadius > 0). */
    private static class ViewOutlineProviderRounded extends android.view.ViewOutlineProvider {
        private final float radiusPx;
        ViewOutlineProviderRounded(float radiusPx) {
            this.radiusPx = radiusPx;
        }
        @Override
        public void getOutline(View view, android.graphics.Outline outline) {
            outline.setRoundRect(0, 0, view.getWidth(), view.getHeight(), radiusPx);
        }
    }

    private String readAssetString(String name) {
        try {
            InputStream in = getAssets().open(name);
            java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
            byte[] buf = new byte[4096];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            in.close();
            return new String(out.toByteArray(), "UTF-8");
        } catch (IOException e) {
            return null; // tiada splash config — gelagat lama
        }
    }

    private Bitmap decodeAssetBitmap(String name) {
        try {
            InputStream in = getAssets().open(name);
            Bitmap bmp = BitmapFactory.decodeStream(in);
            in.close();
            return bmp;
        } catch (IOException e) {
            return null;
        }
    }

    /** Parse "#RRGGBB" / "#AARRGGBB" → int ARGB; fallback bila tak sah. */
    private static int parseHex(String hex, int fallback) {
        try {
            if (hex == null) return fallback;
            String h = hex.trim();
            if (h.startsWith("#")) h = h.substring(1);
            if (h.length() == 6) h = "FF" + h;
            if (h.length() != 8) return fallback;
            return (int) Long.parseLong(h, 16);
        } catch (Exception e) {
            return fallback;
        }
    }

    // ------------------------------------------------------------------

    private WebResourceResponse serveAsset(Uri url) {
        if (url == null || !HOST.equals(url.getHost())) {
            return null; // let WebView handle non-asset URLs normally
        }
        String path = url.getPath();
        if (path == null || path.length() == 0 || "/".equals(path)) {
            path = "/index.html";
        }
        path = path.substring(1);
        if (path.contains("..") || path.contains("\\") || path.startsWith("/")) {
            return notFound();
        }
        try {
            InputStream in = getAssets().open(ASSET_ROOT + path);
            String mime = guessMime(path);
            boolean isText = mime.startsWith("text/")
                    || mime.contains("javascript")
                    || mime.contains("json")
                    || mime.contains("svg")
                    || mime.contains("xml");
            if ("text/html".equals(mime)) {
                in = new SequenceInputStream(
                        new ByteArrayInputStream(SW_GUARD.getBytes("UTF-8")), in);
            }
            Map<String, String> headers = new HashMap<String, String>();
            headers.put("Access-Control-Allow-Origin", "*");
            WebResourceResponse resp = new WebResourceResponse(mime, isText ? "utf-8" : null, in);
            resp.setResponseHeaders(headers);
            return resp;
        } catch (IOException e) {
            return notFound();
        }
    }

    private WebResourceResponse notFound() {
        try {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found",
                    null, new ByteArrayInputStream("404".getBytes("UTF-8")));
        } catch (IOException e) {
            return null;
        }
    }

    private static String guessMime(String path) {
        String p = path.toLowerCase(Locale.US);
        if (p.endsWith(".html") || p.endsWith(".htm")) return "text/html";
        if (p.endsWith(".js") || p.endsWith(".mjs")) return "application/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".json") || p.endsWith(".webmanifest") || p.endsWith(".map")) return "application/json";
        if (p.endsWith(".wasm")) return "application/wasm";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
        if (p.endsWith(".gif")) return "image/gif";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".webp")) return "image/webp";
        if (p.endsWith(".ico")) return "image/x-icon";
        if (p.endsWith(".mp3")) return "audio/mpeg";
        if (p.endsWith(".wav")) return "audio/wav";
        if (p.endsWith(".ogg")) return "audio/ogg";
        if (p.endsWith(".m4a")) return "audio/mp4";
        if (p.endsWith(".mp4")) return "video/mp4";
        if (p.endsWith(".webm")) return "video/webm";
        if (p.endsWith(".ttf")) return "font/ttf";
        if (p.endsWith(".otf")) return "font/otf";
        if (p.endsWith(".woff")) return "font/woff";
        if (p.endsWith(".woff2")) return "font/woff2";
        if (p.endsWith(".glb")) return "model/gltf-binary";
        if (p.endsWith(".gltf")) return "model/gltf+json";
        if (p.endsWith(".bin")) return "application/octet-stream";
        if (p.endsWith(".xml")) return "text/xml";
        if (p.endsWith(".txt") || p.endsWith(".md")) return "text/plain";
        String ext = MimeTypeMap.getFileExtensionFromUrl(p);
        if (ext != null) {
            String m = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
            if (m != null) return m;
        }
        return "application/octet-stream";
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            hideSystemUi();
        }
    }

    private void hideSystemUi() {
        View decor = getWindow().getDecorView();
        decor.setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_FULLSCREEN);
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (webView != null) {
            webView.onPause();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.onResume();
        }
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
