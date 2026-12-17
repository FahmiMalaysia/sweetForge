# Full Production Upgrade Plan

Status: **Started — Foundation / Phase 1**

This plan deliberately avoids a risky "big-bang rewrite". The editor remains runnable after every phase, while the old monolith is preserved as `src/app/components/GameEngineUI.txt` for reference.

## Architecture target

```text
src/app/components/
  GameEngineUI.tsx                 # tiny compatibility entry point
  GameEngineApp.tsx                # temporary host while extractions continue
  engine/
    project/                       # schema, migrations, persistence, scene identity
    runtime/                       # run bootstrap, scene lifecycle, streaming
    editor/                        # canvas, selection, transform interactions
    inspector/                     # properties and component editors
    dialogs/                       # asset/font/drawing/game settings orchestration
```

## Phase 1 — Safe refactor foundation (current)

- [x] Archive original `GameEngineUI.tsx` as inactive `GameEngineUI.txt`.
- [x] Replace public `GameEngineUI.tsx` with a compatibility facade.
- [x] Move active host to `GameEngineApp.tsx` without changing import consumers.
- [x] Extract pure project repair/schema code.
- [x] Extract scene registry transactions (add/switch/persist).
- [x] Extract runtime bootstrap helpers.
- [x] Extract pure runtime scene controller / deferred transition core.
- [x] Extract project persistence and font-registration hooks.
- [x] Add Vitest tooling and core regression tests.
- [x] Add an English-only real-project Home with explicit-name creation, Home-only interface language settings and no fake discovery/marketplace data.

**Exit gate:** the app compiles, lints, type-checks and behaves identically before moving visual/editor code.

## Phase 2 — Project data safety

- [x] Add `schemaVersion` and idempotent migrations.
- [x] Validate project input on load and create a bounded safe backup before migration.
- [x] Enforce scene ID/name policy and report broken references.
- [x] Add import/export validation and asset manifest checks.
- [x] Write migration tests for legacy projects.

**Exit gate:** old project data opens safely after an engine update and can be rolled back.

## Phase 3 — Runtime production boundary

- [~] Split runtime boot, input, game loop, scene lifecycle and debug bridge (pure runtime/scene cores extracted; remaining editor host extraction continues).
- [x] Keep Play state fully separate from editor state.
- [x] Add lifecycle contract: `run`, `load`, `scene_enter`, `scene_exit`, `pause`, `resume`, `stop`.
- [~] Replace remaining simulated/implicit state with typed runtime services.
- [x] Add pause, visibility/focus, audio cleanup and error recovery policy.

**Exit gate:** scene switching, streaming, localization and saves have automated regression coverage.

## Phase 4 — Actual export pipeline (P0 for full v1.0)

- [x] Define validated portable `.aegame.json` package format and export preflight.
- [x] Emit a standalone web ZIP (`index.html`, package data and browser runtime) from Game Settings.
- [~] Expand standalone runtime feature parity: basic animation, virtual joystick, anchors, collision events, coroutine waits and rectangular clip masks are implemented; polygon clip masks and advanced streaming UX remain.
- [x] Produce an asset manifest with hashes, MIME types and offline/external-URL preflight checks.
- [x] Add asset usage report, unused-asset preflight warnings and explicit image/drawing cleanup action.
- [x] Add Capacitor-ready Android workspace generation on top of the standalone web build.
- [ ] Execute signed APK/AAB builds and device QA in an Android SDK environment.
- [ ] Apply Game Settings: package name, icon, splash, orientation, startup scene and localization packs.
- [ ] Add Android smoke build / browser standalone smoke test.

**Exit gate:** exported game runs without editor source, IndexedDB editor state or localhost services.

## Phase 5 — QA, CI and release readiness

- [x] Baseline unit tests: localization, schema migration, runtime bootstrap.
- [~] Integration tests: portable runtime Run → `load_scene` is covered; script-level stream/merge/unload lifecycle is covered; browser/device end-to-end remains.
- [ ] Mobile test matrix: portrait/landscape, safe areas, touch, low-memory, offline storage.
- [x] CI quality gate: lint + typecheck + test + production build (`.github/workflows/quality.yml`).
- [x] Release notes, migration guide, support policy and versioning rules.

## Honest v1.0 definition

The engine is allowed to call itself **v1.0 production** only after Phase 4 and Phase 5 gates pass. Before that, label it **Preview**, **Beta**, or **Editor v1.0 Preview** — not APK-ready production.
