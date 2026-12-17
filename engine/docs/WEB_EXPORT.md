# Standalone Web Export

Game Settings now has two related export actions:

1. **Export Portable Game Package** — downloads `game.aegame.json`; use this as a source artifact, backup, CI input, or future APK input.
2. **Export Standalone Web ZIP** — downloads a static web game ZIP containing:
   - `index.html`
   - `game-runtime.js`
   - `game-package.js`
   - `README.txt`

Extract the ZIP and deploy every file to any static host. `index.html` does not need the editor, Next.js, IndexedDB, or a server at runtime.

## Build contract

`npm run build` runs `scripts/build-export-runtime.mjs` first. That script bundles the browser runtime into `public/export-runtime.js`, which is then inserted into Web Export ZIPs by `/api/export-web`.

The export preflight blocks malformed projects and reports warnings/errors in Game Settings before a package is generated.

## Current browser-runtime coverage

The standalone runtime currently covers:

- Scene startup and deferred `load_scene()` by ID or name.
- `run`, `load`, `scene_enter`, `scene_exit`, `tick`, keyboard and screen-touch script events.
- Python-like code scripts, including package-local storage and game localization.
- Sprite, tiled sprite, text / Translation Key, hierarchy transforms, root anchors, camera follow, basic animation, virtual joystick and rigidbody gravity/collision events.
- Portable embedded data-URL assets, manifest checks and offline static hosting.

## Parity work still planned

Do not assume every editor-only feature has exact standalone parity yet. The next export-runtime work items are:

- polygon clip-mask rendering and rotated clip precision;
- richer device safe-area behavior for every anchor preset;
- full object-touch and collision target callback parity;
- advanced streaming UX;
- asset extraction/deduplication rather than data-URL-only packaging;
- Capacitor/Android packaging on top of this static web output.
