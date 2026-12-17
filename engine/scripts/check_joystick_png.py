#!/usr/bin/env python3
"""
Check the joystick widget PNG base64 strings in widgets.ts.

The user reported the joystick BASE (big circle) PNG shows as a broken image
("macam jadi logo png yg tak dapat reload"). This script extracts the base64
from the source file and tries to decode it as a real PNG to confirm the bug.
"""
import base64
import re
import sys
import struct
from pathlib import Path

WIDGETS_TS = Path("/home/z/my-project/src/lib/widgets.ts")
src = WIDGETS_TS.read_text(encoding="utf-8")

# Find every base64 PNG data URL in the file
pattern = re.compile(r'data:image/png;base64,([A-Za-z0-9+/=]+)')
matches = pattern.findall(src)
print(f"Found {len(matches)} base64 PNG data URLs in widgets.ts\n")

# Also figure out which line each one is on, so we know which is base vs knob
line_pattern = re.compile(r'^(.*?data:image/png;base64,)([A-Za-z0-9+/=]+)(.*)$', re.MULTILINE | re.DOTALL)

# Simpler: just walk line by line and find which lines have a base64 png
hits = []
for i, line in enumerate(src.split("\n"), start=1):
    m = re.search(r'data:image/png;base64,([A-Za-z0-9+/=]+)', line)
    if m:
        b64 = m.group(1)
        # Try to identify which asset this is by surrounding context
        if "Joystick Base" in line or "__widget_joystick_base" in line:
            label = "JOYSTICK_BASE_ASSET_DECL"
        elif "Joystick Knob" in line or "__widget_joystick_knob" in line:
            label = "JOYSTICK_KNOB_ASSET_DECL"
        elif 'assetUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAK' in line:
            label = "JOYSTICK_BASE_INLINE (in createJoystickWidget parent sprite)"
        elif 'assetUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAAC' in line:
            label = "JOYSTICK_KNOB_INLINE (in createJoystickWidget knob sprite)"
        else:
            label = "OTHER"
        hits.append((i, label, b64))

for line_no, label, b64 in hits:
    print(f"=== line {line_no}: {label} ===")
    print(f"  base64 length: {len(b64)} chars")
    # Check for stray '=' in the middle (the bug)
    eq_positions = [i for i, c in enumerate(b64) if c == "="]
    if not eq_positions:
        print("  no '=' characters  -> OK so far")
    elif len(eq_positions) <= 2 and all(p >= len(b64) - 2 for p in eq_positions):
        print(f"  '=' positions: {eq_positions} -> all at end (valid)")
    else:
        print(f"  *** INVALID '=' positions: {eq_positions} (stray '=' in middle!)")
    # Try to actually decode
    try:
        raw = base64.b64decode(b64, validate=True)
        print(f"  decoded bytes: {len(raw)}")
        # Check PNG signature
        if raw[:8] == b"\x89PNG\r\n\x1a\n":
            print("  PNG signature: OK")
            # Read IHDR
            ihdr_len = struct.unpack(">I", raw[8:12])[0]
            ihdr_type = raw[12:16]
            width = struct.unpack(">I", raw[16:20])[0]
            height = struct.unpack(">I", raw[20:24])[0]
            bit_depth = raw[24]
            color_type = raw[25]
            print(f"  IHDR: {width}x{height}, bit_depth={bit_depth}, color_type={color_type}")
            # Check for IEND chunk
            if b"IEND" in raw:
                print("  IEND chunk: present (PNG looks complete)")
            else:
                print("  *** IEND chunk MISSING (PNG is truncated)")
        else:
            print(f"  *** NOT a PNG. First 8 bytes: {raw[:8]!r}")
    except Exception as e:
        print(f"  *** DECODE FAILED: {type(e).__name__}: {e}")
    print()

print("\nDone. If any entry above shows INVALID '=' positions or DECODE FAILED,")
print("that is the broken PNG the user is seeing.")
