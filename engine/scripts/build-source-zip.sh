#!/bin/bash
# Build the complete latest source zip of the SweetForge / Applet Engine.
# Output: /home/z/my-project/download/sweetforge-app-v3.zip
set -e

ROOT=/home/z/my-project
STAGE="$ROOT/.zscripts/zip-stage/sweetforge-app"
OUT="$ROOT/download/sweetforge-app-v3.zip"

rm -rf "$ROOT/.zscripts/zip-stage"
mkdir -p "$STAGE"
mkdir -p "$ROOT/download"
rm -f "$OUT"

cd "$ROOT"

# ---- Core source trees ----
cp -r src               "$STAGE/src"
cp -r public            "$STAGE/public"
cp -r prisma            "$STAGE/prisma"
cp -r cloud             "$STAGE/cloud"
cp -r android-template  "$STAGE/android-template"
cp -r docs              "$STAGE/docs"

# ---- scripts/ : include code, exclude session test artifacts (png/py from QA runs) ----
mkdir -p "$STAGE/scripts"
for f in scripts/*; do
  base="$(basename "$f")"
  case "$base" in
    *.png) continue ;;                       # session screenshots
    verify_camera_lines*.py) continue ;;     # session QA scripts
    *) cp -r "$f" "$STAGE/scripts/$base" ;;
  esac
done

# ---- Root config files ----
for f in package.json package-lock.json bun.lock next.config.ts tsconfig.json \
         .tsconfig.runtime-core.json tailwind.config.ts postcss.config.mjs \
         components.json eslint.config.mjs vitest.config.mts capacitor.config.ts \
         next-env.d.ts .gitignore Caddyfile start-server.sh watch-server.sh \
         .env.example; do
  [ -f "$ROOT/$f" ] && cp "$ROOT/$f" "$STAGE/$f"
done

# ---- Project dev log (from the original archive) ----
cp "$ROOT/sweetforge-app/sweetforge-app/worklog.md" "$STAGE/worklog.md"

# ---- Build the zip ----
cd "$ROOT/.zscripts/zip-stage"
zip -r -q "$OUT" sweetforge-app
cd "$ROOT"

echo "-------------------------------------"
echo "ZIP created: $OUT"
du -h "$OUT"
echo "-------------------------------------"
unzip -l "$OUT" | tail -3
echo "--- top-level contents ---"
unzip -l "$OUT" | awk '{print $4}' | grep -E "^sweetforge-app/[^/]+/?$" | sort -u
