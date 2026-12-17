# Support and Compatibility Policy

## Supported project format

The engine reads the current `schemaVersion` and migrates older projects forward. Project migrations are designed to be deterministic and idempotent.

## Backup policy

- A backup is created before automatic schema migration.
- The ten newest migration backups per project are retained locally.
- Portable `.aegame.json` exports are the recommended external backup format.

## Runtime compatibility

A game should be validated using all of these before release:

```bash
npm run verify
# Then test: Run Preview, Standalone Web ZIP, target mobile workspace.
```

## Security policy

- Source download is development-only.
- Web export accepts validated game packages and enforces a request-size limit.
- Android signing keys and store credentials are intentionally never stored by the engine.

## Versioning policy

- Patch releases: bug fixes without package/schema change.
- Minor releases: backward-compatible features; migration may add optional fields.
- Major releases: incompatible API or export runtime changes; include migration guide and backup validation.
