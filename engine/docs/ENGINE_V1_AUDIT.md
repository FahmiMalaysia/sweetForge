# Engine v1 Production Readiness Audit

Tarikh audit: 2026-08-10

## Keputusan ringkas

**Source kini layak sebagai v1.0 Release Candidate untuk Web Export dan Android-ready workspace.**

Ia belum boleh didakwa sebagai APK/AAB release yang telah siap ditandatangani kerana proses itu memerlukan Android SDK, device QA, keystore dan Play Console credentials milik penerbit. Semua bahagian yang boleh dibina secara selamat di dalam source telah disediakan: standalone web export, Capacitor-ready Android workspace, schema migration, backups, tests dan CI quality gate.

## Apa yang telah dibaiki / dinaik taraf

| Area | Status |
|---|---|
| Add Object, hierarchy ID, UV tiling/flip | Siap |
| Home Settings editor i18 file + Game i18 language packs | Siap |
| Runtime `load_scene`, startup scene, stream queue, unload | Siap |
| Scene lifecycle | `run`, `load`, `scene_enter`, `scene_exit`, `pause`, `resume`, `stop` |
| Runtime isolation | Play state tidak menulis balik ke editor scene |
| Persistent storage | Namespace per package + legacy read migration |
| Project schema | `schemaVersion`, deterministic migration, rollback backup |
| Backup restore | Project Menu → Project Backups |
| Export package | Validated `.aegame.json` |
| Standalone web | Static ZIP + PWA manifest/service worker |
| Android pipeline | Capacitor-ready workspace generator |
| CI | lint + typecheck + tests + production build |

## Scene / Python lifecycle yang kini standard

1. Run membina snapshot semua scene tanpa mengubah editor.
2. Startup scene daripada Game Settings digunakan jika ada; jika tiada, scene editor aktif digunakan.
3. `load_scene("Nama")` atau `load_scene("scene-id")` hanya queue request.
4. Selepas event batch tamat, `on scene_exit:` bagi scene lama berjalan.
5. Scene baru di-instantiate dengan globals, locals dan velocities baru.
6. `on load:` kemudian `on scene_enter:` bagi scene baru berjalan.
7. Browser hidden/background memicu `on pause:` dan runtime ditahan; Resume ialah tindakan eksplisit.
8. Stop memicu `on stop:` lalu membersihkan audio runtime.
9. `save_ram()` kekal sepanjang Run session, tetapi reset untuk Run baru; scene globals memang reset semasa scene change.

## Export production yang tersedia

### Portable package

Game Settings boleh export `.aegame.json` dengan:

- schema/version metadata;
- game settings dan localization;
- scene/object/asset validation;
- asset manifest hash + size + used/unused status;
- visual script conversion kepada portable code untuk export sahaja.

### Standalone Web ZIP

Game Settings boleh export ZIP yang mengandungi `index.html`, PWA manifest, service worker, runtime bundle dan package data. Ia tidak bergantung pada editor, IndexedDB, localhost atau Next.js semasa dimainkan.

### Android-ready workspace

```bash
npm run build
npm run android:prepare -- ./my-game.aegame.json ./android-export
cd android-export
npm install
npm run android:add
npm run android:sync
npm run android:open
```

Lihat `docs/WEB_EXPORT.md` dan `docs/ANDROID_EXPORT.md`.

## Validation semasa audit

```bash
npm run verify
npm ci --dry-run --ignore-scripts --no-audit --no-fund
```

`npm run verify` menjalankan lint, TypeScript check, 25 automated tests dan production build. CI yang sama berada di `.github/workflows/quality.yml`.

## Baki release sign-off luar source

Ini bukan bug yang boleh diselesaikan tanpa environment penerbit:

1. Build signed Android APK/AAB menggunakan keystore sebenar.
2. Test pada telefon Android sebenar: notch/safe area, touch, audio resume, orientation, low memory dan offline launch.
3. Browser matrix QA: Chrome Android, Safari iOS, desktop Chrome/Firefox.
4. Store listing, privacy policy, package ID freeze dan Play Console upload.

## P1 selepas v1.0 release

- Pecahkan baki `GameEngineApp.tsx` kepada canvas/inspector/dialog runtime modules secara incremental; source asal kekal di `GameEngineUI.txt` sebagai rujukan tidak aktif.
- Polygon clip precision, richer safe-area anchor behavior dan advanced stream loading UI.
- Asset deduplication kepada fail fizikal (bukan data URL sahaja).
- Editor translation spreadsheet, profiler dan deterministic replay.
