#!/usr/bin/env bash
#
# build-template.sh — one-time build of the precompiled pieces every APK
# conversion needs. NOT run per upload.
#
#   1. Compile MainActivity.java with ECJ (no full JDK needed) and dex it
#      with d8 -> out/classes.dex
#   2. Generate the default launcher icon (PIL)      -> out/default_icon.png
#   3. Generate the local signing keystore (keytool) -> out/sweetforge.ks
#
# Requirements:
#   - Android SDK layout:  $ANDROID_SDK_ROOT/platforms/android-34/android.jar
#                          $ANDROID_SDK_ROOT/build-tools/34.0.0/{d8,...}
#   - ECJ jar              /home/z/my-project/tools/ecj/ecj.jar
#   - java (JRE 17+) + python3 + PIL
#
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$HERE/out"
SDK="${ANDROID_SDK_ROOT:-/home/z/my-project/tools/android-sdk}"
BT="$SDK/build-tools/34.0.0"
PLATFORM="$SDK/platforms/android-34/android.jar"
ECJ_JAR="${ECJ_JAR:-/home/z/my-project/tools/ecj/ecj.jar}"
KS_PASS="${SWEETFORGE_KS_PASS:-sweetforge-local-signing}"

mkdir -p "$OUT/classes"

echo "--- 1/3 compile MainActivity.java -> dex"
rm -f "$OUT/classes"/*.class "$OUT/classes.dex" 2>/dev/null || true
java -jar "$ECJ_JAR" -nowarn -source 8 -target 8 \
  -classpath "$PLATFORM" \
  -d "$OUT/classes" \
  "$HERE/MainActivity.java"

"$BT/d8" --release --lib "$PLATFORM" \
  --output "$OUT" \
  $(find "$OUT/classes" -name '*.class')

echo "--- 2/3 default launcher icon"
python3 "$HERE/make_default_icon.py" "$OUT/default_icon.png"

echo "--- 3/3 signing keystore"
if [ ! -f "$OUT/sweetforge.ks" ]; then
  keytool -genkeypair \
    -keystore "$OUT/sweetforge.ks" \
    -alias sweetforge \
    -keyalg RSA -keysize 2048 -validity 10950 \
    -storepass "$KS_PASS" -keypass "$KS_PASS" \
    -dname "CN=SweetForge Local Signing,O=SweetForge,C=MY" >/dev/null 2>&1
  echo "keystore generated: $OUT/sweetforge.ks"
else
  echo "keystore already exists: $OUT/sweetforge.ks"
fi

echo ""
echo "template OK:"
ls -la "$OUT/classes.dex" "$OUT/default_icon.png" "$OUT/sweetforge.ks"
