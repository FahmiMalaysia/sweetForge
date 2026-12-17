# Standalone C++ runner

The TypeScript runtime is the default runtime for `/play` and client-built standalone web exports; its physics is powered by **Planck.js (Box2D)** via `src/lib/physicsWorld.ts`. The C++/WASM runtime remains selectable (`/play?engine=cpp`, `runtimeEngine: "cpp"`) while its hand-written physics is migrated to a library; it has not been deleted.

## Runtime wiring

- `/play` loads the TypeScript (Planck/Box2D) runtime by default. Add `?engine=cpp` to deliberately use the C++/WASM runner.
- The editor's local Play session reaches `/play`, so Run uses the same C++ runtime.
- `buildClientWebExport(project)` defaults to `runtimeEngine: "legacy-js"` (TS + Planck) so published games match the editor's Play session. The C++ export remains selectable with `runtimeEngine: "cpp"` and packages `public/standalone-cpp/export-host.js`, `cpp-runner.js`, and `cpp-runner.wasm` in the ZIP.
- `web/dom-host.ts` is shared by editor Play and exported web games. It forwards raw keyboard/pointer input, asks C++ whether a frame advances, and paints C++ snapshots. Game-state decisions and tick scheduling remain in C++.
- C++ load/runtime errors are visible. There is no silent fallback to TypeScript; Play provides a deliberate legacy-runner button after an error.

## Current C++ coverage

Implemented in the C++ kernel/WASM module:

- Package and startup-scene loading; basic `load_scene` transitions.
- Limited event-script parsing: `on run`, `on load`, `on tick`, keyboard, pointer/touch, scene, and box-collision events; scalar assignments and augmented assignments; `if`/`else`; arithmetic, comparisons, boolean expressions, and common scalar/math helpers.
- Keyboard edge/down state and pointer state/hit testing.
- Tick cadence/delta-time selection, velocity integration, gravity, basic axis-aligned box collision response, and enter/stay/exit event dispatch.
- Parent/child transform composition and inherited visibility (`visible=false` hides descendants).
- Basic DOM rendering of objects, text, color/opacity, and images; sprite contain vs. Stretch Image geometry, UV Repeat with intrinsic tile size/offsets, and optional RGB tint that preserves source alpha.

This is **not full parity** with the TypeScript engine yet. The C++ script VM/API, physics shapes/material behavior, camera, animations, audio, advanced scene streaming, UI/widgets, and renderer still need porting and validation. Games using unsupported script APIs stop with a C++ error; choose the TS runner explicitly to keep using the old implementation while those APIs are ported. Do not treat a smoke test as proof that every existing project works.

## Build

```sh
npm run build:cpp-runtime
```

If Emscripten is installed in `~/.cache/emsdk` or `EMSDK` points to an SDK root, the script compiles the WASM runner and bundles the browser hosts. If Emscripten is absent, it will reuse the prebuilt WASM only when `public/standalone-cpp/build-manifest.json` confirms that the C++ sources and compile configuration match. A source/config mismatch fails clearly instead of silently shipping stale WASM.

## Validation

Native smoke test:

```sh
g++ -std=c++17 -O2 -Wall -Wextra -Wpedantic \
  -Istandalone-cpp/include \
  standalone-cpp/src/runtime.cpp standalone-cpp/tests/runtime_smoke.cpp \
  -o /tmp/standalone-cpp-smoke && /tmp/standalone-cpp-smoke
```

Browser/WASM smoke test (requires Playwright + Chromium + `sharp` for pixel assertions):

```sh
PLAYWRIGHT_MODULE=/path/to/node_modules/playwright \
PLAYWRIGHT_BROWSERS_PATH=/path/to/playwright-browsers \
node standalone-cpp/tests/browser_smoke.mjs
```

The browser smoke test exercises the actual WASM module and bridge, input/script/movement, hierarchy visibility/transforms, pointer/touch dispatch, and standalone-host rendering. It samples Chromium screenshot pixels from a transparent PNG with Stretch Image both off and on (including RGB tint), then verifies UV Repeat's intrinsic tile size and offset. A separate end-to-end check opened and served a generated C++ web ZIP; it is not yet a permanent test command.
