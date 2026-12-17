import { describe, it, expect } from "vitest";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  MAIN_ACTIVITY_JAVA_TEMPLATE,
  ADMOB_PLUGIN_JAVA_TEMPLATE,
  ANDROID_MANIFEST_TEMPLATE,
  PROGUARD_RULES_TEMPLATE,
  CAPACITOR_CONFIG_TEMPLATE,
  buildAndroidOverrideFiles,
  isValidAdmobAppId,
  isValidAdmobUnitId,
  ADMOB_TEST_APP_ID,
  ADMOB_TEST_BANNER_UNIT_ID,
  ADMOB_TEST_INTERSTITIAL_UNIT_ID,
} from "./javaTemplates";

/** android-template/ is the source of truth — the generated TS mirror must match. */
const TEMPLATE_DIR = path.resolve(__dirname, "../../../android-template");

const normalizeJava = (java: string) => java.replace(/^package com\.applet\.engine;$/m, "package __JAVA_PACKAGE__;");

describe("android-template sync (REAL AdMob)", () => {
  it("javaTemplates.ts matches android-template/MainActivity.java", async () => {
    const onDisk = await readFile(path.join(TEMPLATE_DIR, "app/src/main/java/com/applet/engine/MainActivity.java"), "utf8");
    expect(MAIN_ACTIVITY_JAVA_TEMPLATE).toBe(normalizeJava(onDisk));
  });

  it("javaTemplates.ts matches android-template/AdMobPlugin.java", async () => {
    const onDisk = await readFile(path.join(TEMPLATE_DIR, "app/src/main/java/com/applet/engine/AdMobPlugin.java"), "utf8");
    expect(ADMOB_PLUGIN_JAVA_TEMPLATE).toBe(normalizeJava(onDisk));
  });

  it("manifest template carries AdMob APPLICATION_ID meta-data + orientation placeholder", async () => {
    const onDisk = await readFile(path.join(TEMPLATE_DIR, "app/src/main/AndroidManifest.xml"), "utf8");
    expect(ANDROID_MANIFEST_TEMPLATE).toBe(onDisk);
    expect(ANDROID_MANIFEST_TEMPLATE).toContain("com.google.android.gms.ads.APPLICATION_ID");
    expect(ANDROID_MANIFEST_TEMPLATE).toContain("{{ADMOB_APP_ID}}");
    expect(ANDROID_MANIFEST_TEMPLATE).toContain('{{ORIENTATION}}');
    expect(ANDROID_MANIFEST_TEMPLATE).toMatch(/android\.permission\.INTERNET\b/);
  });

  it("proguard keeps AdMob classes", async () => {
    const onDisk = await readFile(path.join(TEMPLATE_DIR, "app/proguard-rules.pro"), "utf8");
    expect(PROGUARD_RULES_TEMPLATE).toBe(onDisk);
    expect(PROGUARD_RULES_TEMPLATE).toContain("com.google.android.gms.ads");
  });

  it("capacitor config template exposes AdMob ids", async () => {
    const onDisk = await readFile(path.join(TEMPLATE_DIR, "capacitor.config.ts"), "utf8");
    expect(CAPACITOR_CONFIG_TEMPLATE).toBe(onDisk);
    expect(CAPACITOR_CONFIG_TEMPLATE).toContain("{{ADMOB_BANNER_ID}}");
    expect(CAPACITOR_CONFIG_TEMPLATE).toContain("{{ADMOB_INTERSTITIAL_ID}}");
  });
});

describe("buildAndroidOverrideFiles", () => {
  const base = {
    appName: "My Game",
    packageName: "com.example.mygame",
    orientation: "portrait" as const,
    version: "1.0.0",
    versionCode: 1000001,
  };

  it("stamps MainActivity with the user package and AdMobPlugin with the engine package", () => {
    const files = buildAndroidOverrideFiles(base);
    expect(files["app/src/main/java/com/example/mygame/MainActivity.java"]).toContain("package com.example.mygame;");
    expect(files["app/src/main/java/com/applet/engine/AdMobPlugin.java"]).toContain("package com.applet.engine;");
    expect(files["app/build.gradle"]).toContain('applicationId "com.example.mygame"');
    expect(files["app/build.gradle"]).toContain("play-services-ads");
  });

  it("bakes valid AdMob ids and falls back to Google TEST ids for invalid ones", () => {
    const files = buildAndroidOverrideFiles({
      ...base,
      admobAppId: "ca-app-pub-1234567890123456~1234567890",
      admobBannerAdUnitId: "not-an-id",
      admobInterstitialAdUnitId: "ca-app-pub-1234567890123456/987654321",
    });
    expect(files["AndroidManifest.xml"]).toContain("ca-app-pub-1234567890123456~1234567890");
    expect(files["AndroidManifest.xml"]).not.toContain("{{ADMOB_APP_ID}}");
    expect(files["capacitor.config.ts"]).toContain(ADMOB_TEST_BANNER_UNIT_ID);
    expect(files["capacitor.config.ts"]).toContain("ca-app-pub-1234567890123456/987654321");
  });

  it("defaults to TEST ids when none configured", () => {
    const files = buildAndroidOverrideFiles(base);
    expect(files["AndroidManifest.xml"]).toContain(ADMOB_TEST_APP_ID);
    expect(files["capacitor.config.ts"]).toContain(ADMOB_TEST_BANNER_UNIT_ID);
    expect(files["capacitor.config.ts"]).toContain(ADMOB_TEST_INTERSTITIAL_UNIT_ID);
  });

  it("orientation lock lands in the manifest", () => {
    const files = buildAndroidOverrideFiles(base);
    expect(files["AndroidManifest.xml"]).toContain('android:screenOrientation="portrait"');
  });
});

describe("admob id validation", () => {
  it("accepts real-format ids", () => {
    expect(isValidAdmobAppId("ca-app-pub-3940256099942544~3347511713")).toBe(true);
    expect(isValidAdmobUnitId("ca-app-pub-3940256099942544/6300978111")).toBe(true);
  });
  it("rejects garbage", () => {
    expect(isValidAdmobAppId("bad-id")).toBe(false);
    expect(isValidAdmobAppId("")).toBe(false);
    expect(isValidAdmobUnitId("ca-app-pub-3940256099942544~3347511713")).toBe(false);
  });
});
