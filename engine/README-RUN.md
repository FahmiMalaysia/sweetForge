# SweetForge Game Engine — Latest Build

## Run

```bash
npm install --legacy-peer-deps
npm run dev
```

Open http://localhost:3000

## Play and standalone export runtime

- `/play` and client-built standalone web exports default to the C++/WASM runner.
- The TypeScript runtime remains in the workspace as the reference implementation and an explicit compatibility option (`/play?engine=ts` or `runtimeEngine: "legacy-js"` for web export).
- C++ migration is in progress and does not yet provide full script/API/rendering parity. Unsupported C++ scripts stop with an error rather than silently switching back to TypeScript. See `standalone-cpp/README.md` for current coverage and validation commands.

## Environment

The `.env` is pre-configured to connect to the deployed SweetForge backend:

```
NEXT_PUBLIC_SERVER_URL=https://sweetforge-backend-5k7jjgzd9-fami7.vercel.app
NEXT_OUTPUT_MODE=standalone
```

## What's inside (recent changes)

1. **PublishProjectModal** — bug fixed: registered users no longer see the
   "register" prompt; developer name is auto-filled from the logged-in account.
   UI redesigned: single image upload, no scroll, low corner radius (0–2px).

2. **ToolView (Ads UI)** — simplified, corner radius 0–2px, with an "Ad Syntax"
   button that opens the Scripting Guide at the new ads chapter.

3. **ScriptingGuidePopup** — new "Ads" chapter added (4 languages:
   ms/en/id/es) covering has_ads(), play_ad(), timing, and best practices.
   Popup now accepts an `initialChapterId` prop for deep-linking.

4. **Explorer (GameHub) UI** — ported from a newer GameHub build:
   - Steam-style theme with hero spotlight, genre filters, tabs, voting,
     comments, install-to-local (IndexedDB), play overlay, published drawer.
   - Icons removed from tab pills.
   - Exit icon changed from green LogOut to neutral-grey X.
   - Footer removed.
   - Connected to the SweetForge backend via adapter routes at
     `/storage/health`, `/storage/v1/users/[userId]/objects`, and
     `/storage/v1/users/[userId]/objects/games/[objectId]` — these translate
     cloud-storage semantics to backend `/api/games` so the explorer pulls
     real games without needing a separate C++ cloud-storage server.

5. **next.config.ts** — `/api/*` proxies to the deployed backend.
   `/storage/*` and `/health` are handled by App Router adapter routes
   (no longer proxied).

## Architecture

```
src/
  app/
    components/            ← engine UI (GameEngineApp, GameEngineUI, panels, etc.)
      home/                ← ProjectHome, PublishProjectModal, ToolView, AccountView,
                              InboxView, ExplorerView wrapper
      explorer/            ← ExplorerView (iframe wrapper for /game-hub)
      ScriptingGuidePopup  ← bilingual tutorial + reference
      game/AdsPlayer       ← overlay ad player (called by play_ad script)
    storage/               ← cloud-storage adapter routes (translates to /api/games)
    lib/                   ← apiClient, serverConfig, etc.
  lib/                     ← engine runtime (scriptEngine, runtimeBootstrap, etc.)
public/
  game-hub/                ← built GameHub UI (iframe target)
scripts/                   ← Python scripts used for setup / patching
docs/                      ← design notes
```

## Backend

The deployed SweetForge backend at
https://sweetforge-backend-5k7jjgzd9-fami7.vercel.app
serves:
- `/api/auth/*` — signup, login, captcha, JWT tokens
- `/api/games` — published games list
- `/api/storage/*` — user storage quota
- `/api/gifts/*` — gift rewards

All of these are reachable from the local dev server via the `/api/*`
rewrite in `next.config.ts`.
