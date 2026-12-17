#!/usr/bin/env node
/**
 * build-apk.mjs — Build a signed release APK from the current source.
 *
 * Workflow:
 *   1. Temporarily disable the dynamic /api routes (they can't be statically
 *      exported — they need a Node.js server, which the APK doesn't have).
 *   2. Build Next.js with NEXT_OUTPUT_MODE=export → produces static out/.
 *   3. Sync out/ → android/app/src/main/assets/public/ (Capacitor webDir).
 *   4. Run `./gradlew assembleRelease` to produce the signed APK.
 *   5. Copy the APK to /home/z/my-project/download/sweetforge-<sha>.apk
 *
 * Usage:
 *   node scripts/build-apk.mjs              # release APK
 *   node scripts/build-apk.mjs --debug      # debug APK (faster, unsigned)
 *
 * Requirements:
 *   - ANDROID_HOME set (with platforms;android-35 + build-tools;35.0.0)
 *   - JDK 17+
 *   - Node 20+
 */
import { execSync, spawnSync } from "node:child_process";
import { cp, mkdir, rm, readdir, stat, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const androidDir = path.join(root, "android");
const apiDir = path.join(root, "src", "app", "api");
const apiBackupDir = path.join(root, "src", "app", "_api_disabled_for_apk");
const outDir = path.join(root, "out");
const publicAssetsDir = path.join(androidDir, "app", "src", "main", "assets", "public");
const downloadDir = path.join(root, "download");

const buildDebug = process.argv.includes("--debug");
const buildType = buildDebug ? "debug" : "release";
const gradleTask = buildDebug ? "assembleDebug" : "assembleRelease";

const ANDROID_HOME = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || "/home/z/android-sdk";

console.log("=== SweetForge APK Build ===");
console.log(`Build type:    ${buildType}`);
console.log(`ANDROID_HOME:  ${ANDROID_HOME}`);
console.log(`Root:          ${root}\n`);

function run(cmd, opts = {}) {
  console.log(`$ ${cmd}`);
  execSync(cmd, { stdio: "inherit", ...opts });
}

async function step(name, fn) {
  console.log(`\n--- ${name} ---`);
  await fn();
}

try {
  await step("1. Disable dynamic /api routes (incompatible with static export)", async () => {
    if (existsSync(apiDir)) {
      // Move src/app/api → src/app/_api_disabled_for_apk so Next.js doesn't try
      // to statically export it. We restore it after the build.
      if (existsSync(apiBackupDir)) {
        await rm(apiBackupDir, { recursive: true, force: true });
      }
      await cp(apiDir, apiBackupDir, { recursive: true });
      await rm(apiDir, { recursive: true, force: true });
      console.log("✓ /api routes temporarily disabled (backup at src/app/_api_disabled_for_apk)");
    }
  });

  await step("2. Clean previous build outputs", async () => {
    if (existsSync(outDir)) {
      await rm(outDir, { recursive: true, force: true });
    }
    if (existsSync(publicAssetsDir)) {
      await rm(publicAssetsDir, { recursive: true, force: true });
    }
    // Clean previous APK output if any.
    const apkOutDir = path.join(androidDir, "app", "build", "outputs", "apk");
    if (existsSync(apkOutDir)) {
      await rm(apkOutDir, { recursive: true, force: true });
    }
    console.log("✓ Cleaned out/, public assets, previous APK");
  });

  await step("3. Build Next.js static export (output: export → out/)", async () => {
    run(
      "npm run build",
      {
        env: {
          ...process.env,
          NEXT_OUTPUT_MODE: "export",
          NEXT_SKIP_DB: "1",
          NEXT_PUBLIC_APP_URL: "https://sweetforge.app",
        },
      },
    );
    if (!existsSync(outDir)) {
      throw new Error("Build completed but out/ directory not found");
    }
    const files = await readdir(outDir);
    console.log(`✓ Static export ready (${files.length} files in out/)`);
  });

  await step("4. Restore /api routes", async () => {
    if (existsSync(apiBackupDir)) {
      await cp(apiBackupDir, apiDir, { recursive: true });
      await rm(apiBackupDir, { recursive: true, force: true });
      console.log("✓ /api routes restored");
    }
  });

  await step("5. Sync out/ → android/app/src/main/assets/public/", async () => {
    await mkdir(publicAssetsDir, { recursive: true });
    await cp(outDir, publicAssetsDir, { recursive: true });
    const files = await readdir(publicAssetsDir);
    console.log(`✓ Synced ${files.length} files to android assets`);
  });

  await step(`6. Gradle ${gradleTask} (this may take 5-10 minutes on first run)`, async () => {
    const gradlew = path.join(androidDir, "gradlew");
    const result = spawnSync(
      gradlew,
      [gradleTask, "--no-daemon", "--stacktrace"],
      {
        cwd: androidDir,
        stdio: "inherit",
        env: {
          ...process.env,
          ANDROID_HOME,
          ANDROID_SDK_ROOT: ANDROID_HOME,
          JAVA_HOME: process.env.JAVA_HOME || "/usr/lib/jvm/java-17-openjdk-amd64",
        },
      },
    );
    if (result.status !== 0) {
      throw new Error(`Gradle ${gradleTask} failed with exit code ${result.status}`);
    }
  });

  await step("7. Locate + copy APK to download/", async () => {
    const apkDir = path.join(
      androidDir,
      "app",
      "build",
      "outputs",
      "apk",
      buildType,
    );
    if (!existsSync(apkDir)) {
      throw new Error(`APK output directory not found: ${apkDir}`);
    }
    const apkFiles = (await readdir(apkDir)).filter((f) => f.endsWith(".apk"));
    if (apkFiles.length === 0) {
      throw new Error(`No .apk files found in ${apkDir}`);
    }
    const srcApk = path.join(apkDir, apkFiles[0]);

    // Get short git sha for filename (fallback to timestamp).
    let sha = "noshort";
    try {
      sha = execSync("git rev-parse --short HEAD", { encoding: "utf8" }).trim();
    } catch {
      sha = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
    }
    const apkName = `sweetforge-${buildType}-${sha}.apk`;
    await mkdir(downloadDir, { recursive: true });
    const destApk = path.join(downloadDir, apkName);
    await cp(srcApk, destApk);

    const stats = await stat(destApk);
    console.log(`\n✓ APK ready!`);
    console.log(`  Path: ${destApk}`);
    console.log(`  Size: ${(stats.size / 1024 / 1024).toFixed(2)} MB`);
    console.log(`  Type: ${buildType}`);
  });

  console.log("\n=== APK Build Complete ===\n");
} catch (err) {
  console.error("\n✗ APK build failed:", err.message);
  // Restore /api routes if they were disabled.
  if (existsSync(apiBackupDir) && !existsSync(apiDir)) {
    try {
      await cp(apiBackupDir, apiDir, { recursive: true });
      await rm(apiBackupDir, { recursive: true, force: true });
      console.error("✓ /api routes restored after failure");
    } catch (restoreErr) {
      console.error("✗ Failed to restore /api routes:", restoreErr.message);
    }
  }
  process.exit(1);
}
