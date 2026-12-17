#!/usr/bin/env python3
"""
Seed the storage server with a demo published game so the Steam UI
has real content to display (not empty state).

Builds a minimal .aegame.zip package + .meta.json sidecar, then uploads
both to the C++ storage server at /storage/v1/users/default-user/objects/games/.
"""
import json
import urllib.request
import urllib.parse
import zipfile
import io
import os

STORAGE_BASE = "http://localhost:8440"
STORAGE_USER = "default-user"

# Build a minimal but valid game project.
# This is a simple "click the box" game — 1 scene with a button that
# counts clicks. Demonstrates: sprites, text, scripts (click handler).
def make_game_project():
    return {
        "id": "demo-click-counter",
        "name": "Demo Click Counter",
        "resolutionMode": "landscape",
        "assets": [],
        "joysticks": [],
        "animationClips": [],
        "fonts": [],
        "drawAssets": [],
        "gameSettings": {
            "appName": "Click Counter Demo",
            "packageName": "com.applet.demo.clickcounter",
            "version": "1.0.0",
            "orientation": "landscape",
            "displayMode": "cover",
            "themeColor": "#1a1a2e",
            "startupSceneId": "menu",
        },
        "scenes": [
            {
                "id": "menu",
                "name": "Menu",
                "variables": [],
                "objects": [
                    {
                        "id": "bg",
                        "name": "Background",
                        "type": "node",
                        "color": "#1a1a2e",
                        "transform": {
                            "x": 0, "y": 0, "sX": 1280, "sY": 720,
                            "rot": 0, "z": -10, "anchor": "stretch",
                            "opacity": 1, "ui": True, "visible": True,
                        },
                        "components": [{"id": "bg-sp", "type": "sprite", "color": "#1a1a2e"}],
                        "children": [],
                        "visible": True,
                    },
                    {
                        "id": "title",
                        "name": "Title",
                        "type": "node",
                        "color": "#ffffff",
                        "transform": {
                            "x": 0, "y": -200, "sX": 600, "sY": 80,
                            "rot": 0, "z": 10, "anchor": "free",
                            "opacity": 1, "ui": True, "visible": True,
                        },
                        "components": [
                            {
                                "id": "title-txt",
                                "type": "text",
                                "text": "Click Counter Demo",
                                "fontSize": 48,
                                "color": "#ffffff",
                                "align": "center",
                            }
                        ],
                        "children": [],
                        "visible": True,
                    },
                    {
                        "id": "btn",
                        "name": "ClickButton",
                        "type": "node",
                        "color": "#1a9fff",
                        "transform": {
                            "x": 0, "y": 0, "sX": 300, "sY": 120,
                            "rot": 0, "z": 20, "anchor": "free",
                            "opacity": 1, "ui": True, "visible": True,
                        },
                        "components": [
                            {"id": "btn-sp", "type": "sprite", "color": "#1a9fff"},
                            {
                                "id": "btn-txt",
                                "type": "text",
                                "text": "Click me!",
                                "fontSize": 32,
                                "color": "#ffffff",
                                "align": "center",
                            },
                            {
                                "id": "btn-script",
                                "type": "script",
                                "useCode": True,
                                "code": (
                                    "on touch:\n"
                                    "    g.clicks = (g.clicks or 0) + 1\n"
                                    "    say('Clicked ' + str(g.clicks) + ' times!')"
                                ),
                                "localVars": [],
                            },
                        ],
                        "children": [],
                        "visible": True,
                    },
                    {
                        "id": "init",
                        "name": "InitController",
                        "type": "node",
                        "color": "#ffffff",
                        "transform": {
                            "x": 0, "y": 0, "sX": 1, "sY": 1,
                            "rot": 0, "z": 0, "anchor": "free",
                            "opacity": 0, "ui": True, "visible": True,
                        },
                        "components": [
                            {
                                "id": "init-script",
                                "type": "script",
                                "useCode": True,
                                "code": (
                                    "on run:\n"
                                    "    g.clicks = 0\n"
                                    "    say('Welcome! Click the button.')"
                                ),
                                "localVars": [],
                            }
                        ],
                        "children": [],
                        "visible": True,
                    },
                ],
            }
        ],
    }


def build_zip(project):
    """Build a minimal .aegame.zip in-memory."""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        # package.json — compressed game data (no _c:1 compression for simplicity)
        pkg = {
            "format": "applet-engine-game-package",
            "version": 1,
            "engineSchemaVersion": 1,
            "exportedAt": "2026-08-19T00:00:00.000Z",
            "assetManifest": {"assets": []},
            "project": project,
        }
        zf.writestr("package.json", json.dumps(pkg))
        zf.writestr("manifest.json", json.dumps({"version": 1, "assets": []}, indent=2))
        zf.writestr(
            "README.txt",
            "Applet Engine Game Package\n=========================\n\n"
            f"Game: {project['name']}\n"
            f"Package: {project['gameSettings']['packageName']}\n"
            "Exported: 2026-08-19T00:00:00.000Z\n"
            "Assets: 0 files\n",
        )
    return buf.getvalue()


def upload_object(key, content_bytes, content_type="application/octet-stream"):
    """PUT an object to the storage server."""
    url = f"{STORAGE_BASE}/v1/users/{STORAGE_USER}/objects/{key}"
    req = urllib.request.Request(
        url,
        data=content_bytes,
        method="PUT",
        headers={
            "Content-Type": content_type,
            "X-User-Id": STORAGE_USER,
        },
    )
    with urllib.request.urlopen(req) as resp:
        return resp.status, resp.read().decode("utf-8")


def main():
    project = make_game_project()
    game_id = "demo-click-counter"

    # Build zip
    zip_bytes = build_zip(project)
    print(f"Built zip: {len(zip_bytes)} bytes")

    # Upload zip
    zip_key = f"games/{game_id}.aegame.zip"
    status, body = upload_object(zip_key, zip_bytes, "application/zip")
    print(f"PUT {zip_key}: HTTP {status}")

    # Build + upload meta sidecar
    meta = {
        "gameId": game_id,
        "title": "Click Counter Demo",
        "tagline": "A simple demo game — click the button to count!",
        "description": (
            "A minimal demo game showcasing the Applet Engine. "
            "Click the blue button to increment a counter. "
            "Each click triggers a script that updates the global 'clicks' variable "
            "and displays a message. Built with the Applet Engine's visual scripting."
        ),
        "developer": "Applet Engine Demo",
        "tags": ["Demo", "Casual", "Indie"],
        "version": "1.0.0",
        "publishedAt": 1787078400000,  # 2026-08-19 in ms
        "headerImage": "",
        "screenshots": [],
    }
    meta_key = f"games/{game_id}.meta.json"
    meta_bytes = json.dumps(meta).encode("utf-8")
    status, body = upload_object(meta_key, meta_bytes, "application/json")
    print(f"PUT {meta_key}: HTTP {status}")

    # Verify listing
    list_url = f"{STORAGE_BASE}/v1/users/{STORAGE_USER}/objects?prefix=games/"
    req = urllib.request.Request(list_url, headers={"X-User-Id": STORAGE_USER})
    with urllib.request.urlopen(req) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    print(f"\nListed {len(data.get('objects', []))} objects:")
    for obj in data.get("objects", []):
        print(f"  - {obj['key']}: {obj.get('sizeBytes', 0)} bytes")


if __name__ == "__main__":
    main()
