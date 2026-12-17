# Sweet / Applet Engine game export — ProGuard rules.

# --- Capacitor bridge -------------------------------------------------
# Capacitor plugins are reached via reflection from the WebView bridge.
-keepclassmembers class * extends com.getcapacitor.Plugin {
    public <methods>;
}
-keep class com.getcapacitor.** { *; }

# --- Engine plugins (Fullscreen / AdMob) -------------------------------
-keep class com.applet.engine.** { *; }

# --- REAL Google AdMob (play-services-ads) -----------------------------
-keep class com.google.android.gms.ads.** { *; }
-keep class com.google.android.gms.internal.ads.** { *; }
-keep class com.google.android.gms.common.GoogleApiAvailability { *; }
-dontwarn com.google.android.gms.ads.**
-dontwarn com.google.android.gms.internal.ads.**

# If your project uses WebView with JS, uncomment the following
# and specify the fully qualified class name to the JavaScript interface
# class:
#-keepclassmembers class fqcn.of.javascript.interface.for.webview {
#   public *;
#}

# Uncomment this to preserve the line number information for
# debugging stack traces.
#-keepattributes SourceFile,LineNumberTable

# If you keep the line number information, uncomment this to
# hide the original source file name.
#-renamesourcefileattribute SourceFile
