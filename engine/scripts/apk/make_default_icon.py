#!/usr/bin/env python3
"""Generate the default launcher icon (used when the export has no app-icon.png).

Rounded dark square + white play triangle - intentionally neutral so it works
for any game. Output: 512x512 RGBA PNG.
"""
import os
import sys

try:
    from PIL import Image, ImageDraw
except ImportError:
    print("PIL not available - skipping default icon", file=sys.stderr)
    sys.exit(1)

SIZE = 512
RADIUS = 100
BG = (16, 24, 32, 255)        # #101820 - engine theme color
FG = (255, 255, 255, 255)


def main(out_path: str) -> None:
    img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, SIZE - 1, SIZE - 1], radius=RADIUS, fill=BG)

    cx, cy = SIZE // 2, SIZE // 2
    tri_w, tri_h = 150, 170
    offset = 14  # optical centering
    d.polygon(
        [
            (cx - tri_w // 2 + offset, cy - tri_h // 2),
            (cx - tri_w // 2 + offset, cy + tri_h // 2),
            (cx + tri_w // 2 + offset, cy),
        ],
        fill=FG,
    )

    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    img.save(out_path, "PNG")
    print("icon written: " + out_path)


if __name__ == "__main__":
    if len(sys.argv) != 2:
        print("usage: make_default_icon.py <out.png>", file=sys.stderr)
        sys.exit(2)
    main(sys.argv[1])
