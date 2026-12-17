# SweetForge — Folder APK (client sahaja)

Folder ni **tiada server**. Semua API (login, publish, install, iklan) diambil dari server Vercel.

## 1. Set alamat server (WAJIB sebelum build)

Copy `.env.example` jadi `.env`, dan isi URL server kau:

```
NEXT_PUBLIC_SERVER_URL=https://NAMA-PROJECT.vercel.app
```

Tanpa ni, APK tak tahu nak connect ke mana (kecuali kau set manual dalam Settings → Server URL dalam APK).

## 2. Install & build bundle statik

```bash
npm install --legacy-peer-deps
NEXT_OUTPUT_MODE=export npm run build
```

Windows PowerShell:
```powershell
$env:NEXT_OUTPUT_MODE="export"; npm run build
```

Output ada dalam folder `out/`. Ikut proses APK kau yang biasa (Capacitor sync / `prepare-android-export`).

## 3. Nota

- `android-template/` **tiada** dalam zip ni. Kalau kau guna `scripts/prepare-android-export.mjs`, copy folder tu dari projek asal kau.
- Dalam APK, `Settings → Server URL` masih boleh override alamat server (berguna untuk tukar server tanpa build semula).
- Kalau server dah tukar URL, cuma perlu build semula dan install APK baru — atau tukar dalam Settings.
