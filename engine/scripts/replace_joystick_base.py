#!/usr/bin/env python3
"""
Replace the BROKEN joystick base PNG base64 in src/lib/widgets.ts with the
freshly-generated valid one from scripts/joystick_base_data_url.txt.

The broken string appears TWICE in widgets.ts:
  1. In the JOYSTICK_WIDGET_ASSETS array (the asset library entry)
  2. Inline in createJoystickWidget's parent sprite component assetUrl

Both occurrences start with the same prefix:
    iVBORw0KGgoAAAANSUhEUgAAAKAAAACgCAYAAACLz2ct
and end with:
    ...rrgy7Pp/qgAdm0FQIqgAAAAASUVORK5CYII=",

We do a strict find-and-replace: find the OLD base64 by its unique prefix and
unique suffix, and substitute the NEW base64. We verify that exactly 2
replacements happened before writing the file back to disk.
"""
import re
from pathlib import Path

WIDGETS_TS = Path("/home/z/my-project/src/lib/widgets.ts")
NEW_DATA_URL = Path("/home/z/my-project/scripts/joystick_base_data_url.txt").read_text(encoding="utf-8").strip()
assert NEW_DATA_URL.startswith("data:image/png;base64,"), "New data URL is malformed"
NEW_B64 = NEW_DATA_URL.split(",", 1)[1]
print(f"New base64 length: {len(NEW_B64)} (mod 4 = {len(NEW_B64) % 4})")

src = WIDGETS_TS.read_text(encoding="utf-8")
original_len = len(src)

# Find every base64 string that starts with the broken prefix.
# The broken prefix decoded to "PNG\\n\\n\\x00IHDR...170x170" — uniquely broken.
# We match a maximal run of [A-Za-z0-9+/=]+ that starts with the broken prefix.
broken_prefix = "iVBORw0KGgoAAAANSUhEUgAAAKAAAACgCAYAAACLz2ct"
# Also need to make sure we end at the closing quote.
# Pattern: capture the base64 (greedy up to the next non-base64 char)
pattern = re.compile(r'("data:image/png;base64,)' + re.escape(broken_prefix) + r'([A-Za-z0-9+/=]+)(")')

matches = list(pattern.finditer(src))
print(f"Found {len(matches)} broken base64 strings to replace")
assert len(matches) == 2, f"Expected exactly 2 broken base64 occurrences, found {len(matches)}"

# Show positions
for i, m in enumerate(matches):
    print(f"  match {i+1}: chars {m.start()}-{m.end()} (length {m.end()-m.start()})")
    # Show line number
    line_no = src.count("\n", 0, m.start()) + 1
    print(f"           on line {line_no}")

# Do the replacement
new_src = pattern.sub(lambda m: m.group(1) + NEW_B64 + m.group(3), src)

# Verify the new file no longer contains the broken prefix
remaining = new_src.count(broken_prefix)
print(f"\nAfter replacement: occurrences of broken prefix = {remaining}")
assert remaining == 0, "Broken prefix still present after replacement!"

# Verify the new file now contains the new base64 twice
new_count = new_src.count(NEW_B64)
print(f"After replacement: occurrences of new base64 = {new_count}")
assert new_count == 2, f"Expected 2 new base64 occurrences, got {new_count}"

# Write back
WIDGETS_TS.write_text(new_src, encoding="utf-8")
new_len = len(new_src)
print(f"\nFile size: {original_len} -> {new_len} bytes (delta {new_len - original_len:+d})")
print("widgets.ts updated successfully.")
