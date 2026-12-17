#!/usr/bin/env python3
"""
SweetForge — Android launcher icon generator
=============================================

Regenerates ALL Android launcher icon PNGs from the SweetForge logo:

  - mipmap-{mdpi..xxxhdpi}/ic_launcher.png          (square, white bg, logo at 70%)
  - mipmap-{mdpi..xxxhdpi}/ic_launcher_round.png    (circular crop of above)
  - mipmap-{mdpi..xxxhdpi}/ic_launcher_foreground.png  (transparent, logo at 70%)
  - mipmap-{mdpi..xxxhdpi}/ic_launcher_background.png  (solid white square)
  - drawable/ic_launcher_background.xml              (solid white vector)
  - values/ic_launcher_background.xml                (#FFFFFF color)
  - mipmap-anydpi-v26/ic_launcher.xml                (adaptive icon descriptor)
  - mipmap-anydpi-v26/ic_launcher_round.xml          (adaptive icon descriptor)
  - playstore-icon.png (512×512, for Play Console)
  - icon-preview.png    (192×192, for quick eyeballing)

USAGE
-----
    python3 scripts/generate-android-icons.py [logo_path] [scale]

    logo_path   Path to the source logo PNG (default: public/sweetforge-logo.png)
    scale       Logo size as a fraction of the canvas (default: 0.70 = 70%)

EXAMPLES
--------
    # Default: use public/sweetforge-logo.png, logo at 70%
    python3 scripts/generate-android-icons.py

    # Use a different logo, slightly bigger (80%)
    python3 scripts/generate-android-icons.py path/to/other-logo.png 0.80

    # Make the logo smaller (50% — more white space around it)
    python3 scripts/generate-android-icons.py public/sweetforge-logo.png 0.50

WHY 70%
-------
The user requested that the logo NOT be at 100% size — they want some white
padding around it so it looks like a proper app icon rather than a sticker.
70% is the sweet spot: clearly visible logo with a clean white border that
matches Material Design's adaptive icon safe zone.

REQUIREMENTS
------------
    pip install Pillow
"""

import os
import sys
from PIL import Image, ImageDraw

# ----------------------------------------------------------------------------
# Configuration
# ----------------------------------------------------------------------------

# Resolve paths relative to the project root (one level up from scripts/)
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(SCRIPT_DIR)
DEFAULT_LOGO = os.path.join(PROJECT_ROOT, "public", "sweetforge-logo.png")
RES_DIR = os.path.join(PROJECT_ROOT, "android", "app", "src", "main", "res")
DOWNLOAD_DIR = os.path.join(PROJECT_ROOT, "download")

DEFAULT_SCALE = 0.70

DENSITIES = {
    "mdpi":    48,
    "hdpi":    72,
    "xhdpi":   96,
    "xxhdpi": 144,
    "xxxhdpi":192,
}

FG_DENSITIES = {
    "mdpi":   108,
    "hdpi":   162,
    "xhdpi":  216,
    "xxhdpi": 324,
    "xxxhdpi":432,
}

# ----------------------------------------------------------------------------
# Helpers
# ----------------------------------------------------------------------------

def fit_logo_on_white(canvas_px, scale, logo_path):
    """Place the logo centred on a solid-white square canvas at `scale`."""
    logo = Image.open(logo_path).convert("RGBA")
    target = int(canvas_px * scale)
    logo_resized = logo.resize((target, target), Image.LANCZOS)
    canvas = Image.new("RGBA", (canvas_px, canvas_px), (255, 255, 255, 255))
    offset = ((canvas_px - target) // 2, (canvas_px - target) // 2)
    canvas.alpha_composite(logo_resized, offset)
    return canvas


def make_round(icon):
    """Crop an icon into a circle (for legacy ic_launcher_round)."""
    w, h = icon.size
    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, w, h), fill=255)
    rounded = Image.new("RGBA", (w, h), (255, 255, 255, 255))
    rounded.paste(icon, (0, 0), mask)
    return rounded


def make_foreground(canvas_px, scale, logo_path):
    """Adaptive-icon foreground: TRANSPARENT canvas + logo centred at `scale`."""
    logo = Image.open(logo_path).convert("RGBA")
    target = int(canvas_px * scale)
    logo_resized = logo.resize((target, target), Image.LANCZOS)
    canvas = Image.new("RGBA", (canvas_px, canvas_px), (0, 0, 0, 0))
    offset = ((canvas_px - target) // 2, (canvas_px - target) // 2)
    canvas.alpha_composite(logo_resized, offset)
    return canvas


def save_png(img, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path, "PNG", optimize=True)
    print(f"  wrote {os.path.relpath(path, PROJECT_ROOT)}  ({img.size[0]}x{img.size[1]})")


# ----------------------------------------------------------------------------
# Main
# ----------------------------------------------------------------------------

def main():
    logo_path = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_LOGO
    scale = float(sys.argv[2]) if len(sys.argv) > 2 else DEFAULT_SCALE

    if not os.path.exists(logo_path):
        print(f"ERROR: logo not found at {logo_path}", file=sys.stderr)
        print(f"       Expected default at: {DEFAULT_LOGO}", file=sys.stderr)
        sys.exit(1)

    print("== Generating SweetForge launcher icons ==")
    print(f"  source logo : {os.path.relpath(logo_path, PROJECT_ROOT)}")
    print(f"  logo scale  : {scale*100:.0f}% of canvas (white padding around)")
    print(f"  res dir     : {os.path.relpath(RES_DIR, PROJECT_ROOT)}")
    print()

    # 1. Legacy per-density ic_launcher.png + ic_launcher_round.png
    for density, size in DENSITIES.items():
        out_dir = os.path.join(RES_DIR, f"mipmap-{density}")
        save_png(fit_logo_on_white(size, scale, logo_path),
                 os.path.join(out_dir, "ic_launcher.png"))
        save_png(make_round(fit_logo_on_white(size, scale, logo_path)),
                 os.path.join(out_dir, "ic_launcher_round.png"))

    # 2. Adaptive-icon foregrounds (108dp per density, transparent canvas)
    for density, size in FG_DENSITIES.items():
        out_dir = os.path.join(RES_DIR, f"mipmap-{density}")
        save_png(make_foreground(size, scale, logo_path),
                 os.path.join(out_dir, "ic_launcher_foreground.png"))

    # 3. Per-density solid-white ic_launcher_background.png (some launchers
    #    prefer a bitmap over the vector drawable)
    for density, size in DENSITIES.items():
        out_dir = os.path.join(RES_DIR, f"mipmap-{density}")
        bg = Image.new("RGBA", (size, size), (255, 255, 255, 255))
        save_png(bg, os.path.join(out_dir, "ic_launcher_background.png"))

    # 4. Vector drawable background (solid white) — replaces the old teal grid
    bg_xml = '''<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportHeight="108"
    android:viewportWidth="108">
    <path
        android:fillColor="#FFFFFF"
        android:pathData="M0,0h108v108h-108z" />
</vector>
'''
    bg_xml_path = os.path.join(RES_DIR, "drawable", "ic_launcher_background.xml")
    os.makedirs(os.path.dirname(bg_xml_path), exist_ok=True)
    with open(bg_xml_path, "w") as f:
        f.write(bg_xml)
    print(f"  wrote {os.path.relpath(bg_xml_path, PROJECT_ROOT)}")

    # 5. Color resource for ic_launcher_background (referenced by adaptive-icon XMLs)
    color_xml = '''<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#FFFFFF</color>
</resources>
'''
    color_xml_path = os.path.join(RES_DIR, "values", "ic_launcher_background.xml")
    os.makedirs(os.path.dirname(color_xml_path), exist_ok=True)
    with open(color_xml_path, "w") as f:
        f.write(color_xml)
    print(f"  wrote {os.path.relpath(color_xml_path, PROJECT_ROOT)}")

    # 6. Adaptive icon descriptors (Android 8.0+ / API 26+) — keep existing
    #    mipmap-anydpi-v26/ic_launcher.xml and ic_launcher_round.xml as-is.
    #    They should already reference @color/ic_launcher_background and
    #    @mipmap/ic_launcher_foreground.
    anydpi = os.path.join(RES_DIR, "mipmap-anydpi-v26")
    os.makedirs(anydpi, exist_ok=True)
    for name in ("ic_launcher.xml", "ic_launcher_round.xml"):
        path = os.path.join(anydpi, name)
        if not os.path.exists(path):
            xml = (
                '<?xml version="1.0" encoding="utf-8"?>\n'
                '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
                '    <background android:drawable="@color/ic_launcher_background" />\n'
                '    <foreground android:drawable="@mipmap/ic_launcher_foreground" />\n'
                '</adaptive-icon>\n'
            )
            with open(path, "w") as f:
                f.write(xml)
            print(f"  wrote {os.path.relpath(path, PROJECT_ROOT)}")

    # 7. 512x512 Play Store icon + 192x192 preview
    os.makedirs(DOWNLOAD_DIR, exist_ok=True)
    playstore = fit_logo_on_white(512, scale, logo_path)
    playstore_path = os.path.join(DOWNLOAD_DIR, "sweetforge_playstore_icon_512.png")
    playstore.save(playstore_path, "PNG", optimize=True)
    print(f"  wrote {os.path.relpath(playstore_path, PROJECT_ROOT)}  (512x512)")

    preview = fit_logo_on_white(192, scale, logo_path)
    preview_path = os.path.join(DOWNLOAD_DIR, "sweetforge_icon_preview.png")
    preview.save(preview_path, "PNG", optimize=True)
    print(f"  wrote {os.path.relpath(preview_path, PROJECT_ROOT)}  (192x192)")

    print()
    print(f"Done. Logo centred at {scale*100:.0f}% on solid-white background.")


if __name__ == "__main__":
    main()
