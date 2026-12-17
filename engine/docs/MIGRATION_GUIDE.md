# Project Migration Guide

## Automatic migration

Projects now store `schemaVersion`. On load, the engine:

1. creates a bounded IndexedDB backup of the original project;
2. repairs scene/object/component IDs and parent links;
3. normalizes duplicate scene names;
4. stamps the current schema version;
5. saves the migrated project only after the backup attempt.

Backups are available from **Project Menu → Project Backups**. The engine keeps the ten newest migration backups per project.

## Before updating engine source

- Export a **Portable Game Package** from Game Settings.
- Download source or make a repository commit.
- Test the project in Run and Standalone Web Export after updating.

## Script migration notes

- `load_scene()` accepts scene ID or unique scene name.
- Scene names must be unique for name-based references.
- Visual scripts are preserved in the editor. During `.aegame.json` export they are converted to portable code scripts and the export preflight reports this as a warning.
- Persistent storage is namespaced by Game Settings package name. Legacy `game_` and `ais_game_` keys are migrated when read.

## Restore procedure

1. Open **Project Menu → Project Backups**.
2. Choose a backup created before the migration.
3. Confirm restore.
4. The editor saves the restored project and re-mounts with fresh state.
