#!/usr/bin/env python3
"""
Generate a SIMPLE joystick base PNG.

User request: "buat simple je base PNG, jangan ada element tambahan"
= "make the base PNG simple, no extra elements"

So: a plain solid dark circle on a transparent background. No 3D, no shadow,
no highlight, no rim light, no gradient. Just a circle. 200x200, RGBA, color
type 6 (alpha), fully opaque inside the circle, fully transparent outside.

The image is intentionally minimal so the user can recolor / replace it from
the Resources panel without any baked-in shading getting in the way.
"""
import base64
import io
import struct
import zlib
from PIL import Image, ImageDraw

SIZE = 200
CENTER = SIZE / 2
RADIUS = 96  # leave a 4px transparent margin so the circle doesn't touch edges

img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
draw = ImageDraw.Draw(img)
draw.ellipse(
    [CENTER - RADIUS, CENTER - RADIUS, CENTER + RADIUS, CENTER + RADIUS],
    fill=(31, 41, 55, 255),  # #1f2937 dark slate, single solid color
)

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

# Verify CRC of IHDR
ihdr_data = png_bytes[16:16+ihdr_len]
crc_stored = struct.unpack(">I", png_bytes[16+ihdr_len:20+ihdr_len])[0]
crc_calc = zlib.crc32(ihdr_type + ihdr_data) & 0xffffffff
assert crc_stored == crc_calc, f"CRC mismatch: {crc_stored} vs {crc_calc}"
print(f"IHDR CRC: OK ({crc_stored:#010x})")

# Encode as base64 data URL
b64 = base64.b64encode(png_bytes).decode("ascii")
print(f"\nbase64 length: {len(b64)} (mod 4 = {len(b64) % 4})")

# Round-trip verify
rt = base64.b64decode(b64, validate=True)
assert rt == png_bytes, "Round-trip decode mismatch!"
print("Round-trip decode: OK")

# Save preview + data URL
out_path = "/home/z/my-project/download/joystick_base_preview.png"
img.save(out_path)
print(f"Saved preview to: {out_path}")

data_url = f"data:image/png;base64,{b64}"
out_url = "/home/z/my-project/scripts/joystick_base_data_url.txt"
from pathlib import Path
Path(out_url).write_text(data_url, encoding="utf-8")
print(f"Saved data URL to: {out_url}")

print(f"\nFirst 80 chars: {data_url[:80]}")
print(f"Last 80 chars:  {data_url[-80:]}")
