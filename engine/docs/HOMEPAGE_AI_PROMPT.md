# Prompt for a Dedicated Homepage AI

Use this prompt with another AI if you want it to polish only the homepage without touching engine/runtime code.

```text
You are improving ONLY the homepage/project launcher of an existing Next.js 16 + React + TypeScript + Tailwind game-engine app.

Important existing files:
- src/app/page.tsx
- src/app/components/home/ProjectHome.tsx
- src/app/components/home/HomeSettingsModal.tsx

Goal:
Create a polished but SIMPLE English-only homepage for local game projects.

Hard requirements:
1. Show ONLY real projects provided through the existing `projects` prop. Do not invent projects, game cards, screenshots, ratings, online users, templates, featured games, discover feeds, marketplace content, community content, or fake activity.
2. Keep the UI English.
3. The primary action is `New project`. Clicking it MUST open a modal/form asking for a project name first. It must not create a project before the user submits a non-empty name.
4. Do NOT add project image upload, cover art, icons, thumbnails, or placeholder screenshots yet. Project artwork will be added later.
5. Keep Home Settings as the ONLY place a user changes editor/interface language. Do not add language controls inside the editor/Engine Settings.
6. Preserve real callbacks and behavior:
   - `onCreateProject(name)`
   - `onOpenProject(id)`
   - `onRenameProject(id, name)`
   - `onDeleteProject(id)`
7. Keep project data local. Do not add cloud, authentication, social, analytics, fake sync state, or remote game discovery.
8. Do not modify GameEngineApp, scripting runtime, export logic, project schema, or IndexedDB APIs.
9. Use existing Tailwind styling and lucide-react only. Do not add external image URLs, CDNs, fonts, or new dependencies.
10. Make it responsive for narrow mobile screens and keyboard accessible.

Design direction:
- Clean dark tool-like workspace, not a game-store landing page.
- A compact header: product name, Home Settings button, New Project button.
- A simple real-project list/grid.
- Empty state when no project exists.
- Clear create/rename/delete confirmations.
- No large hero artwork and no marketing sections.

Before finishing:
- Preserve the current data flow.
- Add/adjust a focused test if behavior changes.
- Run npm run lint, npm run typecheck, npm run test, and npm run build.
```

## Additions already made beyond the original request

The core implementation also includes:

- real local-project listing sorted by last update;
- loading and empty states;
- safe project rename and delete confirmation;
- a small initials badge instead of an image/thumbnail;
- Home Settings with editor language selection plus i18 JSON import/export/remove;
- language controls removed from the editor Settings modal;
- returning from the editor now saves the project and returns to Home;
- project migration backup/restore support remains available through the editor Project menu;
- a homepage test that rejects fake Discover/Marketplace UI.
