#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
EMSDK_ROOT="${EMSDK:-${HOME:-}/.cache/emsdk}"
if [[ -n "$EMSDK_ROOT" && -f "$EMSDK_ROOT/emsdk_env.sh" ]]; then
  # shellcheck disable=SC1091
  source "$EMSDK_ROOT/emsdk_env.sh" >/dev/null 2>&1
fi
EMXX_BIN="${EMXX:-em++}"
OUT="$ROOT/public/standalone-cpp"
MANIFEST="$OUT/build-manifest.json"
mkdir -p "$OUT"

# Reuse the checked-in/prebuilt WASM in environments without Emscripten only
# when its recorded C++ source/config fingerprint still matches. This lets the
# normal Next build work without an SDK while preventing stale binaries after
# runtime source changes.
if command -v sha256sum >/dev/null 2>&1; then
  SOURCE_HASH=$(cat \
    "$ROOT/standalone-cpp/src/runtime.cpp" \
    "$ROOT/standalone-cpp/src/wasm_api.cpp" \
    "$ROOT/standalone-cpp/include/standalone_cpp/runtime.hpp" \
    "$ROOT/standalone-cpp/include/standalone_cpp/abi.h" \
    "$ROOT/standalone-cpp/include/third_party/json.hpp" \
    "$ROOT/standalone-cpp/build.sh" | sha256sum | awk '{print $1}')
elif command -v shasum >/dev/null 2>&1; then
  SOURCE_HASH=$(cat \
    "$ROOT/standalone-cpp/src/runtime.cpp" \
    "$ROOT/standalone-cpp/src/wasm_api.cpp" \
    "$ROOT/standalone-cpp/include/standalone_cpp/runtime.hpp" \
    "$ROOT/standalone-cpp/include/standalone_cpp/abi.h" \
    "$ROOT/standalone-cpp/include/third_party/json.hpp" \
    "$ROOT/standalone-cpp/build.sh" | shasum -a 256 | awk '{print $1}')
else
  echo "sha256sum or shasum is required to verify the prebuilt C++ WASM runner." >&2
  exit 1
fi

if command -v "$EMXX_BIN" >/dev/null 2>&1; then
  "$EMXX_BIN" \
    "$ROOT/standalone-cpp/src/runtime.cpp" \
    "$ROOT/standalone-cpp/src/wasm_api.cpp" \
    -I"$ROOT/standalone-cpp/include" \
    -std=c++17 -O3 -DNDEBUG \
    --no-entry \
    -sENVIRONMENT=web \
    -sMODULARIZE=1 \
    -sEXPORT_NAME=createStandaloneCppModule \
    -sEXPORTED_FUNCTIONS=_cpp_runner_create,_cpp_runner_destroy,_cpp_runner_load,_cpp_runner_key_event,_cpp_runner_pointer_event,_cpp_runner_frame,_cpp_runner_snapshot,_cpp_runner_last_error,_malloc,_free \
    -sEXPORTED_RUNTIME_METHODS=stringToUTF8,UTF8ToString,lengthBytesUTF8,HEAPU32 \
    -sALLOW_MEMORY_GROWTH=1 \
    -sEXIT_RUNTIME=0 \
    -sFILESYSTEM=0 \
    -o "$OUT/cpp-runner.js"
else
  if [[ ! -f "$OUT/cpp-runner.js" || ! -f "$OUT/cpp-runner.wasm" || ! -f "$MANIFEST" ]] || ! grep -Fq "\"sourceHash\":\"$SOURCE_HASH\"" "$MANIFEST"; then
    echo "Emscripten compiler '$EMXX_BIN' was not found and the prebuilt C++ WASM does not match the current sources. Install/activate Emscripten, set EMSDK or EMXX, then rerun: npm run build:cpp-runtime" >&2
    exit 1
  fi
  echo "Emscripten unavailable; reusing source-matched prebuilt C++ WASM."
fi

"$ROOT/node_modules/.bin/esbuild" \
  "$ROOT/standalone-cpp/web/bridge.ts" \
  --bundle --format=esm --target=es2020 \
  --outfile="$OUT/bridge.js"
"$ROOT/node_modules/.bin/esbuild" \
  "$ROOT/standalone-cpp/web/export-host.ts" \
  --bundle --format=iife --target=es2020 \
  --outfile="$OUT/export-host.js"

printf '{"sourceHash":"%s"}\n' "$SOURCE_HASH" > "$MANIFEST"
printf 'Built C++ runner: %s\n' "$OUT/cpp-runner.js"
printf 'WASM module:       %s\n' "$OUT/cpp-runner.wasm"
printf 'Browser adapter:   %s\n' "$OUT/bridge.js"
printf 'Export host:       %s\n' "$OUT/export-host.js"
