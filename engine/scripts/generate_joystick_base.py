#!/usr/bin/env python3
"""
Generate a clean, valid joystick BASE PNG (transparent background) and emit it
as a base64 data URL string ready to paste into widgets.ts.

The previous joystick_base PNG in widgets.ts was corrupted (8435 chars, not a
multiple of 4 -> 'Incorrect padding' on decode -> browser shows broken image).

Design goals for the replacement:
  - 200x200 canvas (matches the current 170-ish but rounder)
  - Outer ring: dark navy (#1f2937) with a soft outer glow
  - Middle ring: medium slate (#374151)
  - Inner area: subtle radial gradient (dark navy -> darker navy) for depth
  - A faint top highlight to suggest 3D
  - Fully transparent background outside the circle
"""
import base64
import io
import struct
import zlib
from PIL import Image, ImageDraw, ImageFilter

SIZE = 200
CENTER = SIZE / 2
OUTER_R = 96   # outer ring radius
INNER_R = 86   # inner area radius
HIGHLIGHT_R = 70

# Build the image
img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
draw = ImageDraw.Draw(img)

# Soft outer glow (drop shadow ring)
glow = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
glow_draw = ImageDraw.Draw(glow)
glow_draw.ellipse(
    [CENTER - OUTER_R - 4, CENTER - OUTER_R - 4,
     CENTER + OUTER_R + 4, CENTER + OUTER_R + 4],
    fill=(0, 0, 0, 90),
)
glow = glow.filter(ImageFilter.GaussianBlur(4))
img.alpha_composite(glow)

# Outer ring (dark navy)
draw.ellipse(
    [CENTER - OUTER_R, CENTER - OUTER_R,
     CENTER + OUTER_R, CENTER + OUTER_R],
    fill=(31, 41, 55, 255),  # #1f2937
)

# Inner well (slightly darker, gives a 'recessed' look)
draw.ellipse(
    [CENTER - INNER_R, CENTER - INNER_R,
     CENTER + INNER_R, CENTER + INNER_R],
    fill=(17, 24, 39, 255),  # #111827
)

# Radial gradient inside the well: brighter at top-left, darker at bottom-right
# (cheap version: stamp progressively smaller ellipses with decreasing alpha)
for i in range(40):
    t = i / 40.0
    r = int(INNER_R - t * (INNER_R - 20))
    alpha = int(8 + 18 * t)
    color = (55, 65, 81, alpha)  # #374151 with low alpha
    draw.ellipse(
        [CENTER - r, CENTER - r, CENTER + r, CENTER + r],
        fill=color,
    )

# Faint top highlight (gives a glossy 3D look)
highlight = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
hd = ImageDraw.Draw(highlight)
hd.ellipse(
    [CENTER - HIGHLIGHT_R, CENTER - HIGHLIGHT_R * 0.95,
     CENTER + HIGHLIGHT_R, CENTER + HIGHLIGHT_R * 0.4],
    fill=(255, 255, 255, 28),
)
highlight = highlight.filter(ImageFilter.GaussianBlur(6))
img.alpha_composite(highlight)

# Thin inner stroke (rim light) — 2px ring right at INNER_R
rim = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
rd = ImageDraw.Draw(rim)
rd.ellipse(
    [CENTER - INNER_R + 1, CENTER - INNER_R + 1,
     CENTER + INNER_R - 1, CENTER + INNER_R - 1],
    outline=(75, 85, 99, 200),
    width=2,
)
img.alpha_composite(rim)

# Encode to PNG bytes
buf = io.BytesIO()
img.save(buf, format="PNG", optimize=True)
png_bytes = buf.getvalue()
print(f"PNG bytes: {len(png_bytes)}")

# Verify PNG structure
assert png_bytes[:8] == b"\x89PNG\r\n\x1a\n", "PNG signature missing!"
ihdr_len = struct.unpack(">I", png_bytes[8:12])[0]
ihdr_type = png_bytes[12:16]
assert ihdr_type == b"IHDR", "IHDR chunk missing!"
width = struct.unpack(">I", png_bytes[16:20])[0]
height = struct.unpack(">I", png_bytes[20:24])[0]
bit_depth = png_bytes[24]
color_type = png_bytes[25]
print(f"IHDR: {width}x{height}, bit_depth={bit_depth}, color_type={color_type}")
assert b"IEND" in png_bytes, "IEND chunk missing!"

# Verify CRC of first chunk (sanity check)
ihdr_data = png_bytes[16:16+ihdr_len]
crc_stored = struct.unpack(">I", png_bytes[16+ihdr_len:20+ihdr_len])[0]
crc_calc = zlib.crc32(ihdr_type + ihdr_data) & 0xffffffff
assert crc_stored == crc_calc, f"CRC mismatch on IHDR: {crc_stored} vs {crc_calc}"
print(f"IHDR CRC: OK ({crc_stored:#010x})")

# Encode as base64 data URL
b64 = base64.b64encode(png_bytes).decode("ascii")
print(f"\nbase64 length: {len(b64)} (mod 4 = {len(b64) % 4})")
print(f"Trailing '=' count: {len(b64) - len(b64.rstrip('='))}")

# Round-trip: decode the base64 back to bytes and verify it matches
rt = base64.b64decode(b64, validate=True)
assert rt == png_bytes, "Round-trip decode mismatch!"
print("Round-trip decode: OK")

# Save the PNG to disk for visual inspection
out_path = "/home/z/my-project/download/joystick_base_preview.png"
img.save(out_path)
print(f"Saved preview to: {out_path}")

# Also save the base64 data URL to a file for easy copy/paste
data_url = f"data:image/png;base64,{b64}"
out_url = "/home/z/my-project/scripts/joystick_base_data_url.txt"
Path = __import__("pathlib").Path
Path(out_url).write_text(data_url, encoding="utf-8")
print(f"Saved data URL to: {out_url}")

# Print first 80 and last 80 chars so we can eyeball it
print(f"\nFirst 80 chars: {data_url[:80]}")
print(f"Last 80 chars:  {data_url[-80:]}")
