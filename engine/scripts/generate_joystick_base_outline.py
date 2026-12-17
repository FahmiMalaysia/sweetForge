#!/usr/bin/env python3
"""
Generate a SIMPLE joystick base PNG — a white OUTLINE (ring).

User request: "update Png base supaya buat base outline,warna putih"
= make the base PNG an outline (ring) shape, white color.

Design:
  - 200x200 canvas, transparent background
  - Solid white ring (filled circle with a smaller transparent circle inside)
  - Outline thickness: ~8px
  - Outer radius: 96 (leaves 4px transparent margin)
  - Inner radius: 88 (8px ring thickness)
  - Color: pure white (#ffffff)
  - No 3D, no shadow, no gradient, no extra elements — just a clean ring.
"""
import base64
import io
import struct
import zlib
from PIL import Image, ImageDraw

SIZE = 200
CENTER = SIZE / 2
OUTER_R = 96
INNER_R = 88  # 8px ring thickness

img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
draw = ImageDraw.Draw(img)

# Draw the outer filled circle in solid white
draw.ellipse(
    [CENTER - OUTER_R, CENTER - OUTER_R,
     CENTER + OUTER_R, CENTER + OUTER_R],
    fill=(255, 255, 255, 255),  # #ffffff solid white
)

# Cut out the inner circle (transparent) to leave just the ring
# Use alpha_composite with a transparent "hole" mask
hole = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
hole_draw = ImageDraw.Draw(hole)
hole_draw.ellipse(
    [CENTER - INNER_R, CENTER - INNER_R,
     CENTER + INNER_R, CENTER + INNER_R],
    fill=(0, 0, 0, 0),  # transparent — but we need to use this as a mask
)

# Use ImageChops or a composite mask to subtract the inner circle
# Simpler approach: draw a transparent ellipse directly on `img` with full alpha
# (drawing with fill alpha=0 over an existing pixel only replaces alpha if we
# use a mask). Instead, use Image.putalpha or paste with mask.
#
# Cleanest: rebuild the image from a mask.
mask = Image.new("L", (SIZE, SIZE), 0)  # black = transparent
mask_draw = ImageDraw.Draw(mask)
mask_draw.ellipse(
    [CENTER - OUTER_R, CENTER - OUTER_R,
     CENTER + OUTER_R, CENTER + OUTER_R],
    fill=255,  # white = opaque
)
mask_draw.ellipse(
    [CENTER - INNER_R, CENTER - INNER_R,
     CENTER + INNER_R, CENTER + INNER_R],
    fill=0,  # carve out the inner
)

# Build the final RGBA image: white where mask is white, transparent elsewhere
final = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
# Fill the entire image white, then apply the mask as the alpha channel
white_layer = Image.new("RGBA", (SIZE, SIZE), (255, 255, 255, 255))
final = Image.composite(white_layer, final, mask)

# Encode to PNG bytes
buf = io.BytesIO()
final.save(buf, format="PNG", optimize=True)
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
final.save(out_path)
print(f"Saved preview to: {out_path}")

data_url = f"data:image/png;base64,{b64}"
out_url = "/home/z/my-project/scripts/joystick_base_data_url.txt"
from pathlib import Path
Path(out_url).write_text(data_url, encoding="utf-8")
print(f"Saved data URL to: {out_url}")

print(f"\nFirst 80 chars: {data_url[:80]}")
print(f"Last 80 chars:  {data_url[-80:]}")
