#!/usr/bin/env node
/**
 * Generates src/lib/android/javaTemplates.ts from the physical
 * android-template/ sources so the in-browser "Export Web/Game" ZIP
 * (page.tsx → android-override/) and the gradle template can never drift.
 *
 * Source of truth:
 *   android-template/app/src/main/java/com/applet/engine/MainActivity.java
 *   android-template/app/src/main/java/com/applet/engine/AdMobPlugin.java
 *   android-template/app/src/main/AndroidManifest.xml
 *   android-template/app/proguard-rules.pro
 *   android-template/capacitor.config.ts
 *
 * The Java package line is templatized to `package __JAVA_PACKAGE__;` so the
 * export can stamp in the user's own application id / engine package.
 *
 * Run manually:  node scripts/sync-android-template.mjs
 * javaTemplates.test.ts fails when the generated file is stale.
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const templateDir = path.join(root, "android-template");
const outFile = path.join(root, "src", "lib", "android", "javaTemplates.ts");

const read = async (rel) => await readFile(path.join(templateDir, rel), "utf8");

const mainActivity = await read("app/src/main/java/com/applet/engine/MainActivity.java");
const admobPlugin = await read("app/src/main/java/com/applet/engine/AdMobPlugin.java");
const manifest = await read("app/src/main/AndroidManifest.xml");
const proguard = await read("app/proguard-rules.pro");
const capacitorConfig = await read("capacitor.config.ts");

const templatizePackage = (java) =>
  java.replace(/^package com\.applet\.engine;$/m, "package __JAVA_PACKAGE__;");

if (!templatizePackage(mainActivity).includes("__JAVA_PACKAGE__")) {
  throw new Error("MainActivity.java: package line not found — template drift");
}
if (!templatizePackage(admobPlugin).includes("__JAVA_PACKAGE__")) {
  throw new Error("AdMobPlugin.java: package line not found — template drift");
}

const ADMOB_TEST_APP_ID = "ca-app-pub-3940256099942544~3347511713";
const ADMOB_TEST_BANNER_UNIT_ID = "ca-app-pub-3940256099942544/6300978111";
const ADMOB_TEST_INTERSTITIAL_UNIT_ID = "ca-app-pub-3940256099942544/1033173712";

/**
 * Make a JSON string literal safe to embed inside a TS template literal
 * (backtick and ${ would otherwise terminate/interpolate the literal).
 * The escape sequences are what the TS template literal un-escapes back to
 * the original characters at runtime.
 */
const tsEmbed = (value) =>
  JSON.stringify(value)
    .replace(/`/g, "\\`")
    .replace(/\$\{/g, "\\${");

const body = `/**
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
export const ADMOB_TEST_APP_ID = ${JSON.stringify(ADMOB_TEST_APP_ID)};
/** Google's official TEST banner ad unit. */
export const ADMOB_TEST_BANNER_UNIT_ID = ${JSON.stringify(ADMOB_TEST_BANNER_UNIT_ID)};
/** Google's official TEST interstitial ad unit. */
export const ADMOB_TEST_INTERSTITIAL_UNIT_ID = ${JSON.stringify(ADMOB_TEST_INTERSTITIAL_UNIT_ID)};

/** MainActivity.java from android-template (package templatized). */
export const MAIN_ACTIVITY_JAVA_TEMPLATE = ${tsEmbed(templatizePackage(mainActivity))};

/** AdMobPlugin.java from android-template (package templatized). */
export const ADMOB_PLUGIN_JAVA_TEMPLATE = ${tsEmbed(templatizePackage(admobPlugin))};

/** AndroidManifest.xml template from android-template. */
export const ANDROID_MANIFEST_TEMPLATE = ${tsEmbed(manifest)};

/** proguard-rules.pro from android-template (engine package normalized). */
export const PROGUARD_RULES_TEMPLATE = ${tsEmbed(proguard)};

/** capacitor.config.ts template from android-template. */
export const CAPACITOR_CONFIG_TEMPLATE = ${tsEmbed(capacitorConfig)};

/** A real AdMob APPLICATION_ID looks like ca-app-pub-XXXXXXXXXX~YYYYYYYYY. */
export function isValidAdmobAppId(value: unknown): boolean {
  return /^ca-app-pub-\\d{10,}~\\d{5,}$/.test(String(value ?? "").trim());
}

/** A real AdMob ad unit id looks like ca-app-pub-XXXXXXXXXX/YYYYYYYYY. */
export function isValidAdmobUnitId(value: unknown): boolean {
  return /^ca-app-pub-\\d{10,}\\/\\d{5,}$/.test(String(value ?? "").trim());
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
  const enginePackage = cfg.enginePackage || "com.applet.engine";
  const appId = isValidAdmobAppId(cfg.admobAppId)
    ? String(cfg.admobAppId).trim()
    : ADMOB_TEST_APP_ID;
  const bannerId = isValidAdmobUnitId(cfg.admobBannerAdUnitId)
    ? String(cfg.admobBannerAdUnitId).trim()
    : ADMOB_TEST_BANNER_UNIT_ID;
  const interstitialId = isValidAdmobUnitId(cfg.admobInterstitialAdUnitId)
    ? String(cfg.admobInterstitialAdUnitId).trim()
    : ADMOB_TEST_INTERSTITIAL_UNIT_ID;
  const pkgPath = cfg.packageName.split(".").join("/");
  const enginePath = enginePackage.split(".").join("/");

  const manifest = ANDROID_MANIFEST_TEMPLATE.replace(/\\{\\{APP_NAME\\}\\}/g, escapeXml(cfg.appName))
    .replace(/\\{\\{ORIENTATION\\}\\}/g, cfg.orientation)
    .replace(/\\{\\{ADMOB_APP_ID\\}\\}/g, appId);

  const capacitorConfig = CAPACITOR_CONFIG_TEMPLATE.replace(/\\{\\{APP_ID\\}\\}/g, cfg.packageName)
    .replace(/\\{\\{APP_NAME\\}\\}/g, escapeXml(cfg.appName))
    .replace(/\\{\\{ADMOB_APP_ID\\}\\}/g, appId)
    .replace(/\\{\\{ADMOB_BANNER_ID\\}\\}/g, bannerId)
    .replace(/\\{\\{ADMOB_INTERSTITIAL_ID\\}\\}/g, interstitialId);

  // Gradle file built from plain lines — gradle uses $var interpolation in
  // double-quoted strings, so no TS template literals here.
  const g = [
    "apply plugin: 'com.android.application'",
    "",
    "android {",
    "    namespace '" + enginePackage + "'",
    "    compileSdk rootProject.ext.compileSdkVersion",
    "    defaultConfig {",
    '        applicationId "' + cfg.packageName + '"',
    "        minSdkVersion rootProject.ext.minSdkVersion",
    "        targetSdkVersion rootProject.ext.targetSdkVersion",
    "        versionCode " + cfg.versionCode,
    '        versionName "' + cfg.version + '"',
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
  const gradle = g.join("\\n") + "\\n";

  const proguard = PROGUARD_RULES_TEMPLATE.replace(/com\\.applet\\.engine/g, enginePackage);

  const mainActivity = MAIN_ACTIVITY_JAVA_TEMPLATE.replace(
    "package __JAVA_PACKAGE__;",
    "package " + cfg.packageName + ";",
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
`;

await writeFile(outFile, body, "utf8");
console.log(`✓ wrote ${path.relative(root, outFile)}`);
