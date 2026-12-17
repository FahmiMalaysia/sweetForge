#!/usr/bin/env python3
"""
Replace the joystick base PNG (currently a simple solid dark circle) in
JOYSTICK_WIDGET_ASSETS with the NEW white outline (ring) PNG.

After the previous refactor, createJoystickWidget references
JOYSTICK_WIDGET_ASSETS[0].url programmatically — so updating the asset
library entry is enough; no inline data URL to update.

Approach: find the OLD simple-solid-circle base64 (identified by its unique
signature `AAADeklEQVR42u3Yu3EqQRRFUbiJYBMB+ZtEgE0kyKckS9M997NW`) and
replace it with the NEW outline base64 from joystick_base_data_url.txt.
"""
import re
from pathlib import Path

WIDGETS_TS = Path("/home/z/my-project/src/lib/widgets.ts")
NEW_DATA_URL = Path("/home/z/my-project/scripts/joystick_base_data_url.txt").read_text(encoding="utf-8").strip()
assert NEW_DATA_URL.startswith("data:image/png;base64,"), "New data URL is malformed"
NEW_B64 = NEW_DATA_URL.split(",", 1)[1]
print(f"New outline PNG base64 length: {len(NEW_B64)} (mod 4 = {len(NEW_B64) % 4})")

src = WIDGETS_TS.read_text(encoding="utf-8")
original_len = len(src)

# OLD simple solid circle signature (the data URL we put in last time)
OLD_SIGNATURE = "AAADeklEQVR42u3Yu3EqQRRFUbiJYBMB+ZtEgE0kyKckS9M997NW"

# Build a regex that matches the full old data URL literal:
#   "data:image/png;base64,iVBORw0...<OLD_SIGNATURE>...<rest of base64>"
old_pattern = re.compile(
    r'"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAMgAAADICAYAAACtWK6e'
    + re.escape(OLD_SIGNATURE)
    + r'[A-Za-z0-9+/=]+"'
)
old_matches = list(old_pattern.finditer(src))
print(f"\nFound {len(old_matches)} OLD simple-circle base PNG occurrences")
for i, m in enumerate(old_matches):
    line_no = src.count("\n", 0, m.start()) + 1
    print(f"  match {i+1}: line {line_no} (length {m.end()-m.start()})")
assert len(old_matches) == 1, f"Expected 1 OLD simple-circle occurrence (in JOYSTICK_WIDGET_ASSETS only), got {len(old_matches)}"

# Replace with the new outline PNG
new_literal = f'"data:image/png;base64,{NEW_B64}"'
new_src = old_pattern.sub(lambda m: new_literal, src, count=1)

# Verify
remaining_old = new_src.count(OLD_SIGNATURE)
assert remaining_old == 0, f"Old signature still present: {remaining_old}"
print(f"  ✓ Old simple-circle PNG replaced with new outline PNG")

new_count = new_src.count(NEW_B64)
print(f"  ✓ New outline PNG appears {new_count} time(s) in widgets.ts")
assert new_count == 1

WIDGETS_TS.write_text(new_src, encoding="utf-8")
print(f"\nFile size: {original_len} -> {len(new_src)} bytes (delta {len(new_src) - original_len:+d})")
print("widgets.ts updated successfully.")
