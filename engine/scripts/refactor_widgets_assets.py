#!/usr/bin/env python3
"""
Refactor widgets.ts to:

1. Replace the (complex 3D) joystick base PNG in JOYSTICK_WIDGET_ASSETS with
   the new SIMPLE plain-circle PNG from joystick_base_data_url.txt.
2. In createJoystickWidget, REMOVE the inline duplicated data URL on the parent
   sprite component and instead reference JOYSTICK_WIDGET_ASSETS[0].url
   programmatically. Same for the knob: reference JOYSTICK_WIDGET_ASSETS[1].url.

Note: the OLD 3D PNG and the NEW simple PNG are both 200x200, so they share the
same PNG header prefix. We use a LONGER unique signature (the IHDR CRC + start
of IDAT data) to distinguish the OLD 3D PNG from the NEW simple one.
"""
import re
from pathlib import Path

WIDGETS_TS = Path("/home/z/my-project/src/lib/widgets.ts")
NEW_DATA_URL = Path("/home/z/my-project/scripts/joystick_base_data_url.txt").read_text(encoding="utf-8").strip()
assert NEW_DATA_URL.startswith("data:image/png;base64,"), "New data URL is malformed"
NEW_B64 = NEW_DATA_URL.split(",", 1)[1]
print(f"New simple PNG base64 length: {len(NEW_B64)} (mod 4 = {len(NEW_B64) % 4})")

src = WIDGETS_TS.read_text(encoding="utf-8")
original_len = len(src)

# ---------------------------------------------------------------------------
# Step 1: Replace the OLD 3D-complex base PNG with the NEW simple one.
# ---------------------------------------------------------------------------
# The 3D-complex PNG is uniquely identified by the bytes AFTER the shared
# 200x200 header. Specifically: the old one has `AABMOElEQVR42u29PbvsyHEm`
# right after `tWK6e`, while the new simple one has `AAADeklEQVR42u3d` instead.
# So we match the FULL old base64 string (starting from the shared header and
# extending to the OLD unique signature), and replace it with the new one.
#
# Old 3D PNG signature (after 200x200 header):
OLD_3D_SIGNATURE = "AABMOElEQVR42u29PbvsyHEmGBGZ"

# Find old base64 strings that match the OLD signature
# A base64 string runs from [A-Za-z0-9+/=]+ and is wrapped in quotes
old_pattern = re.compile(
    r'("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAMgAAADICAYAAACtWK6e'
    + re.escape(OLD_3D_SIGNATURE)
    + r'[A-Za-z0-9+/=]+")'
)
old_matches = list(old_pattern.finditer(src))
print(f"\nStep 1: Found {len(old_matches)} OLD 3D-complex base PNG occurrences")
for i, m in enumerate(old_matches):
    line_no = src.count("\n", 0, m.start()) + 1
    print(f"  match {i+1}: line {line_no} (length {m.end()-m.start()})")
assert len(old_matches) == 2, f"Expected 2 OLD 3D PNG occurrences, got {len(old_matches)}"

# Replace with new simple PNG
new_data_url_literal = f'"data:image/png;base64,{NEW_B64}"'
src_after_step1 = old_pattern.sub(lambda m: new_data_url_literal, src)

# Verify old signature is gone
remaining_old = src_after_step1.count(OLD_3D_SIGNATURE)
assert remaining_old == 0, f"Old 3D signature still present: {remaining_old}"
print(f"  ✓ All {len(old_matches)} OLD occurrences replaced with new simple PNG")

# Verify new simple PNG appears twice now
new_count = src_after_step1.count(NEW_B64)
print(f"  ✓ New simple PNG now appears {new_count} time(s)")

# ---------------------------------------------------------------------------
# Step 2: In createJoystickWidget, replace the inline duplicate data URL with
#          a programmatic reference: JOYSTICK_WIDGET_ASSETS[0].url
# ---------------------------------------------------------------------------
# After step 1, the new simple PNG base64 appears in 2 places:
#   - JOYSTICK_WIDGET_ASSETS[0].url (asset library entry)
#   - createJoystickWidget's parent sprite inline assetUrl (duplicate)
# We want to replace the SECOND one (the inline duplicate) with the programmatic
# reference. Same for the knob (its base64 also appears in 2 places).

# Replace the SECOND occurrence of new base PNG with the programmatic reference
new_b64_pattern = re.compile(re.escape(NEW_B64))
new_b64_matches = list(new_b64_pattern.finditer(src_after_step1))
print(f"\nStep 2a: New simple PNG base64 appears {len(new_b64_matches)} times after step 1")
for i, m in enumerate(new_b64_matches):
    line_no = src_after_step1.count("\n", 0, m.start()) + 1
    print(f"  occurrence {i+1}: line {line_no}")
assert len(new_b64_matches) == 2, f"Expected 2 occurrences, got {len(new_b64_matches)}"

second_match = new_b64_matches[1]
before = src_after_step1[:second_match.start()]
after = src_after_step1[second_match.end():]
src_after_step2a = before + "JOYSTICK_WIDGET_ASSETS[0].url" + after

# Verify new base PNG now appears only once
remaining_new = src_after_step2a.count(NEW_B64)
print(f"  ✓ After step 2a: new base PNG base64 appears {remaining_new} time(s) (expected 1)")
assert remaining_new == 1

# Now do the same for the knob
KNOB_PREFIX = "iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHL"
knob_b64_pattern = re.compile(re.escape(KNOB_PREFIX) + r'[A-Za-z0-9+/=]+')
knob_matches = list(knob_b64_pattern.finditer(src_after_step2a))
print(f"\nStep 2b: Knob PNG base64 appears {len(knob_matches)} times")
for i, m in enumerate(knob_matches):
    line_no = src_after_step2a.count("\n", 0, m.start()) + 1
    print(f"  occurrence {i+1}: line {line_no}")
assert len(knob_matches) == 2, f"Expected 2 knob occurrences, got {len(knob_matches)}"

second_knob_match = knob_matches[1]
before = src_after_step2a[:second_knob_match.start()]
after = src_after_step2a[second_knob_match.end():]
src_after_step2 = before + "JOYSTICK_WIDGET_ASSETS[1].url" + after

# Verify knob now appears only once
remaining_knob = src_after_step2.count(KNOB_PREFIX)
print(f"  ✓ After step 2b: knob base64 appears {remaining_knob} time(s) (expected 1)")
assert remaining_knob == 1

# ---------------------------------------------------------------------------
# Step 3: Verify the programmatic references are in place
# ---------------------------------------------------------------------------
refs = re.findall(r'JOYSTICK_WIDGET_ASSETS\[\d\]\.url', src_after_step2)
print(f"\nStep 3: Found {len(refs)} JOYSTICK_WIDGET_ASSETS[N].url references:")
for r in set(refs):
    print(f"  {r} (count: {refs.count(r)})")
assert refs.count("JOYSTICK_WIDGET_ASSETS[0].url") == 1, "Base ref missing"
assert refs.count("JOYSTICK_WIDGET_ASSETS[1].url") == 1, "Knob ref missing"

# Write back
WIDGETS_TS.write_text(src_after_step2, encoding="utf-8")
print(f"\nFile size: {original_len} -> {len(src_after_step2)} bytes (delta {len(src_after_step2) - original_len:+d})")
print("widgets.ts refactored successfully.")
