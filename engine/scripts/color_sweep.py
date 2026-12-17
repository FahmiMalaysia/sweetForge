#!/usr/bin/env python3
"""
Colour consolidation sweep — SweetForge editor chrome.

Goal (user: "lebih 10 warna pada setiap Ui, tak nampak macam AI slop"):
reduce the editor chrome to ONE accent (#4a90e2) + neutral greys.
Kept untouched: syntax-highlight palette (code editor), canvas gizmo
handles, destructive red, project/user DATA colours (sprite colours),
export runtime rendering.
"""
import re, sys, os

ROOT = "/home/z/my-project/sweetforge-engine/sweetforge-game-engine"

# (file, [(old, new, count_hint)])
EDITS = {
    "src/lib/anchorUtils.ts": [
        # Device frames — satu warna neutral untuk semua device
        ('{ id: "native", label: "Native (16:9)", aspect: 16 / 9, color: "#4a90e2" }',
         '{ id: "native", label: "Native (16:9)", aspect: 16 / 9, color: "#888888" }'),
        ('{ id: "tablet", label: "Tablet (4:3)", aspect: 4 / 3, color: "#e2a84a" }',
         '{ id: "tablet", label: "Tablet (4:3)", aspect: 4 / 3, color: "#888888" }'),
        ('{ id: "tall", label: "Tall (19.5:9)", aspect: 19.5 / 9, color: "#a84ae2" }',
         '{ id: "tall", label: "Tall (19.5:9)", aspect: 19.5 / 9, color: "#888888" }'),
        ('{ id: "ultra", label: "Ultra (21:9)", aspect: 21 / 9, color: "#e24a8a" }',
         '{ id: "ultra", label: "Ultra (21:9)", aspect: 21 / 9, color: "#888888" }'),
    ],
}

# Global token maps applied per-file (case-insensitive hex).
TOKEN_MAPS = {
    # cyan scene accent → single blue accent
    "4ac5e2": "4a90e2",
    "7dd8ea": "8ab8e8",
    "8fb6c2": "8fa6bd",
    "7cc4d4": "9aa8b8",
    # orange warning family → accent (states) — data-colour handled separately
    "e2a84a": "4a90e2",
    "ffd166": "4a90e2",
    "ffd27d": "8ab8e8",
    "e2a04a": "999999",
    "e2b04a": "888888",
    # pink / purple accents → accent
    "e24a8a": "4a90e2",
    "a78bfa": "4a90e2",
    "9a4ae2": "999999",
}

FILES = [
    "src/app/components/GameEngineApp.tsx",
    "src/app/components/panels/HierarchyPanel.tsx",
    "src/app/components/panels/AddObjectMenu.tsx",
    "src/app/components/DrawingEditor.tsx",
    "src/app/components/game-settings/GameSettingsModal.tsx",
    "src/app/components/ExpressionEditor.tsx",
    "src/app/components/ScriptingGuidePopup.tsx",
    "src/app/components/AnimationClipEditor.tsx",
    "src/app/components/AssetSelector.tsx",
    "src/app/components/FontSelector.tsx",
    "src/app/components/panels/ProjectBackupsModal.tsx",
    "src/app/components/home/ToolView.tsx",
]

# BEFORE the token sweep: parallax object DEFAULT DATA colour → neutral.
PRE = {
    "src/app/components/GameEngineApp.tsx": [
        ("color: '#e2a04a',", "color: '#666666',"),
    ],
    "src/app/components/panels/AddObjectMenu.tsx": [],
}

def main():
    for rel in FILES:
        path = os.path.join(ROOT, rel)
        if not os.path.exists(path):
            print(f"SKIP missing {rel}")
            continue
        s = open(path, encoding="utf-8").read()
        orig = s
        for old, new in PRE.get(rel, []):
            if old in s:
                s = s.replace(old, new)
        for oldc, newc in TOKEN_MAPS.items():
            # Replace case-insensitive hex occurrences, word-bounded
            s = re.sub(rf"#({oldc})\b", f"#{newc}", s, flags=re.IGNORECASE)
            s = re.sub(rf"#({oldc})(?=[/\"'])", f"#{newc}", s, flags=re.IGNORECASE)
        if s != orig:
            open(path, "w", encoding="utf-8").write(s)
            n = sum(1 for a, b in zip(orig, s) if False)
            print(f"UPDATED {rel}")
        else:
            print(f"no-change {rel}")
    # anchorUtils exact edits
    for rel, pairs in EDITS.items():
        path = os.path.join(ROOT, rel)
        s = open(path, encoding="utf-8").read()
        for old, new in pairs:
            if old in s:
                s = s.replace(old, new)
            else:
                print(f"WARN not found in {rel}: {old[:60]}")
        open(path, "w", encoding="utf-8").write(s)
        print(f"UPDATED {rel}")

if __name__ == "__main__":
    main()
