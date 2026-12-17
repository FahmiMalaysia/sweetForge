# v1.0 Release Candidate Notes

## Home and project workflow

- English-only local-project Home; no fake Discover, marketplace, screenshot, rating or community data.
- New Project requires an explicit project name before anything is created.
- Home provides real open, rename, delete and Home Settings actions.
- Interface language selection/import/export moved from editor settings to Home Settings.

## Runtime and scene lifecycle

- Editor Play state is isolated from editor scene state.
- `load_scene()` is deferred until the current event batch completes.
- Runtime lifecycle supports `run`, `load`, `scene_enter`, `scene_exit`, `pause`, `resume` and `stop`.
- Browser visibility auto-pauses the game; resume is explicit.
- Stop releases tracked audio instances.
- Scene streaming now uses real image/audio preload progress rather than simulated frame progress.

## Project safety

- Schema versioning and deterministic migrations.
- Automatic bounded backups before migration.
- Project backup restore UI.
- Stable scene references and duplicate-name repair.
- Package preflight, asset manifest and unused/external asset warnings.

## Localization

- Editor language packs (`applet-engine-editor-i18n`).
- Game language packs (`applet-engine-game-i18n`).
- Translation Key on text components and Python helpers `tr`, `set_locale`, `get_locale`, `available_locales`, `has_translation`.

## Export

- Portable `.aegame.json` package export.
- Static standalone web ZIP export with PWA manifest/service worker.
- Asset manifest, export preflight and unused image/drawing cleanup action.
- Capacitor-ready Android workspace generator.

## Quality gate

```bash
npm run verify
```

Runs lint, TypeScript checking, unit/runtime tests and production build.

## Remaining release-signoff work

Physical Android/iOS/browser-device QA and signed APK/AAB generation still require the publisher's SDK, hardware and signing credentials.
