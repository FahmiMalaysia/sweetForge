/**
 * widgets.ts — engine "wrapped" UI presets.
 *
 * A widget is just a normal object tree the ENGINE builds for you — a parent
 * Node + child parts + a pre-written Python script. After adding it, the user
 * can inspect and edit every part like any other object (nothing is "static").
 */

/* ---------------------------------------------------------------------------
 * VARIABLE PREFIX (multi-instance support)
 * -------------------------------------------------------------------------
 * Every widget instance gets its OWN variable prefix so two Joysticks (or
 * two Bars) don't fight over the same globals.
 *
 *   1st Joystick added  → prefix "joy"  → g.joy_x, g.joy_y, g.joy_mag, ...
 *   2nd Joystick added  → prefix "joy2" → g.joy2_x, g.joy2_y, g.joy2_mag, ...
 *   3rd Joystick added  → prefix "joy3" → g.joy3_x, g.joy3_y, g.joy3_mag, ...
 *
 * Same for Bar (bar / bar2 / bar3 ...).
 *
 * HOW: the templates below use the placeholder token `JOYV` (and `BARV`).
 * At widget creation time, we string-replace `JOYV` with the actual prefix
 * before storing the script on the widget. So the engine never sees the
 * placeholder — it sees real Python identifiers like `g.joy_x` or `g.joy2_x`.
 */

/* Build the Joystick script with a specific variable prefix. */
export function buildJoystickScript(prefix: string): string {
  return JOYSTICK_SCRIPT_TEMPLATE.split("JOYV").join(prefix);
}

/* Build the Bar script with a specific variable prefix. */
export function buildBarScript(prefix: string): string {
  return BAR_SCRIPT_TEMPLATE.split("BARV").join(prefix);
}

/* Pick the next available variable prefix for a widget type.
 * Counts existing sibling object names matching `^<widgetBase>\d*$` and
 * returns `prefixBase` for the 1st, `prefixBase2` for the 2nd, etc.
 *
 *   nextWidgetPrefix([], "Joystick", "joy")            → "joy"
 *   nextWidgetPrefix(["Joystick"], "Joystick", "joy")  → "joy2"
 *   nextWidgetPrefix(["Joystick","Joystick2"], ...)    → "joy3"
 */
export function nextWidgetPrefix(existingNames: string[], widgetBase: string, prefixBase: string): string {
  const re = new RegExp(`^${widgetBase}\\d*$`);
  const count = existingNames.filter(n => re.test(n)).length;
  return count === 0 ? prefixBase : `${prefixBase}${count + 1}`;
}

/* SMARTER PREFIX DETECTION — scans ALL scripts in the project for actual
 * variable usage of `g.<prefixBase><number?>_<suffix>` and returns the
 * LOWEST-numbered prefix that is NOT yet used anywhere.
 *
 * Why: counting widget NAMES only catches widget scripts the engine itself
 * added. But a user can also TYPE `g.joy_x = ...` manually in any script
 * (player script, enemy script, etc.). If we naively return "joy" (because
 * no widget named "Joystick" exists yet), we'll COLLIDE with the user's
 * manual variable. So we scan actual code instead.
 *
 * `suffixes` is the list of variable suffixes this widget uses — e.g.
 * ["_x", "_y", "_mag", "_ang", "_deg", "_on", "_r"] for Joystick,
 * ["_val", "_max", "_width", "_var"] for Bar. A prefix is considered
 * "in use" if ANY of its suffixes appears in ANY script.
 *
 *   nextWidgetPrefixFromScripts([], "joy", ["_x","_y"])
 *     → "joy"            (nothing used → 1st instance)
 *   nextWidgetPrefixFromScripts(["g.joy_x = 0"], "joy", ["_x"])
 *     → "joy2"           (joy_x already used → next free)
 *   nextWidgetPrefixFromScripts(["g.joy_x = 0", "g.joy2_x = 0"], "joy", ["_x"])
 *     → "joy3"           (joy + joy2 used → joy3)
 *   nextWidgetPrefixFromScripts(["g.joy_x = 0", "g.joy3_x = 0"], "joy", ["_x"])
 *     → "joy2"           (joy + joy3 used → joy2 is free, pick lowest)
 */
export function nextWidgetPrefixFromScripts(
  allScriptCodes: string[],
  prefixBase: string,
  suffixes: string[],
): string {
  // Build a regex that matches `g.<prefixBase>[<digits>]?<suffix>` word-boundary.
  // We capture the optional digit part to know WHICH numbered prefix is used.
  // Examples for prefixBase="joy", suffix="_x":
  //   /\bg\.joy(\d*)_x\b/  → matches "g.joy_x" (digits=undefined) and "g.joy2_x" (digits="2")
  // NOTE: suffixes already include the leading underscore (e.g. "_x", "_mag"),
  // so we DON'T add another `_` between `(\d*)` and the alternation.
  const suffixAlt = suffixes.map(s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  const reUsed = new RegExp(`\\bg\\.${prefixBase}(\\d*)(?:${suffixAlt})\\b`, "g");

  const usedNumbers = new Set<number>(); // 0 = "joy" (no number), 1 = "joy2", 2 = "joy3"...
  for (const code of allScriptCodes) {
    if (!code || typeof code !== "string") continue;
    let m: RegExpExecArray | null;
    reUsed.lastIndex = 0;
    while ((m = reUsed.exec(code)) !== null) {
      const digits = m[1];
      // "joy" → no digits → number 0. "joy2" → "2" → number 1 (joy{2}).
      // We treat "joy" as slot 0, "joy2" as slot 1, "joy3" as slot 2, etc.
      const slot = digits && digits.length > 0 ? parseInt(digits, 10) - 1 : 0;
      if (slot >= 0) usedNumbers.add(slot);
    }
  }

  // Find the lowest unused slot. Slot 0 = "joy", slot 1 = "joy2", slot 2 = "joy3"...
  let slot = 0;
  while (usedNumbers.has(slot)) slot++;
  return slot === 0 ? prefixBase : `${prefixBase}${slot + 1}`;
}

/* The variable suffixes each widget type uses — for prefix collision
 * detection (see nextWidgetPrefixFromScripts above). */
export const JOYSTICK_VAR_SUFFIXES = ["_x", "_y", "_r", "_mag", "_ang", "_deg", "_on", "_tid"];
export const BAR_VAR_SUFFIXES = ["_val", "_max", "_width", "_var"];

export const JOYSTICK_SCRIPT_TEMPLATE = [
  "# JOYSTICK WIDGET - drag the small knob to move.",
  "# Structure: Joystick (big circle, parent) -> Knob (small circle, child) + Script (this code).",
  "# self = Script child. self.parent = Joystick. self.parent.Knob = the knob.",
  "",
  "# VARIABLES (prefix auto-set when widget is added):",
  "#   g.JOYV_x   - horizontal position  (-1 .. +1, left = negative, right = positive)",
  "#   g.JOYV_y   - vertical position    (-1 .. +1, up = negative, down = positive)",
  "#   g.JOYV_r   - RADIUS (max distance the knob can travel from center).",
  "#                 STATIC — based on the joystick's width, NOT the finger",
  "#                 position. Don't expect this to change while dragging.",
  "#   g.JOYV_mag - MAGNITUDE (current distance from center, 0 .. 1).",
  "#                 Dynamic — 0 when released, 1 when at the edge. Perfect",
  "#                 for triggers: 'if g.JOYV_mag > 0.5: fire()'.",
  "#   g.JOYV_ang - ANGLE in RADIANS (-pi .. +pi). 0 = right, pi/2 = down,",
  "#                 pi = left, -pi/2 = up. Use with sin/cos for 360 aim.",
  "#   g.JOYV_deg - ANGLE in DEGREES (-180 .. +180). Human-readable version",
  "#                 of ang. Useful for rotation(rot=g.JOYV_deg).",
  "#   g.JOYV_on  - True while the joystick's finger is touching it.",
  "#   g.JOYV_tid - TOUCH ID — the pointerId of the finger that activated",
  "#                 this joystick (0 = no finger captured). Each joystick",
  "#                 captures its OWN finger, so two joysticks work at the same",
  "#                 time (one finger per joystick).",
  "",
  "# MULTI-TOUCH: g.touch_id is the engine's pointerId for the CURRENT",
  "# screen_touch event. The script captures g.touch_id on touchdown, then",
  "# only responds to subsequent move/up events that have the SAME touch_id.",
  "# This prevents the 'joystick jumps to the last finger' bug when a second",
  "# finger touches elsewhere on the screen (button, another joystick, etc).",
  "",
  "# MULTI-JOYSTICK: each widget has its own prefix (joy, joy2, joy3 ...).",
  "# To use a different joystick in another script, change the prefix here,",
  "# e.g. replace every 'JOYV' with 'joyR' for a right-side joystick.",
  "",
  "# UI LAYER (transform.ui=true on the parent):",
  "#   When the parent Joystick is a UI object (sticks to screen, no camera",
  "#   offset), the script reads touch position in CANVAS-CENTER-RELATIVE",
  "#   coords (g.touchdown_screen_x) instead of WORLD coords (g.touchdown_x).",
  "#   This prevents the knob from drifting away when the camera moves. The",
  "#   touch globals set both versions: g.<name>_x = world, g.<name>_screen_x",
  "#   = canvas-centered. The script picks the matching source per parent.",
  "",
  "# ---------- INIT ----------",
  "# Read the base width to compute the touch radius. abs() handles flipped (negative) scale.",
  "on run:",
  "    w = self.parent.sX",
  "    if not w or w == 0:",
  "        w = 120",
  "    g.JOYV_r = abs(w) / 2",
  "    g.JOYV_on = False",
  "    g.JOYV_tid = 0",
  "    g.JOYV_x = 0",
  "    g.JOYV_y = 0",
  "    g.JOYV_mag = 0",
  "    g.JOYV_ang = 0",
  "    g.JOYV_deg = 0",
  "",
  "# ---------- TICK (safety net) ----------",
  "# Every frame, if active, re-sync the knob to the joystick's OWN finger",
  "# position (read from g._touches[g.JOYV_tid]). Critical for mobile where",
  "# pointermove events get throttled by the OS - the knob still follows the",
  "# correct finger because we track it specifically.",
  "# FLAT STRUCTURE: avoid deep if-nesting — the script parser misgroups",
  "# sibling if-blocks when they follow a deeply nested if. Each check is",
  "# its own top-level statement inside `if g.JOYV_on:`.",
  "on tick:",
  "    if g.JOYV_on:",
  "        # Pick coordinate system based on parent's UI flag.",
  "        # UI parent -> canvas-center-relative (touch screen_x, parent.x).",
  "        # Non-UI parent -> world coords (touch world_x, parent.world_x).",
  "        # Using ternary expressions to avoid nested if/else (parser bug).",
  "        is_ui = self.parent.ui",
  "        # Pre-compute touch position from cascading sources.",
  "        # Each source: read world AND screen versions, then pick at the end.",
  "        wt = 0",
  "        wy = 0",
  "        st = 0",
  "        sy = 0",
  "        if g._touches and g.JOYV_tid and g._touches[g.JOYV_tid]:",
  "            wt = g._touches[g.JOYV_tid].x",
  "            wy = g._touches[g.JOYV_tid].y",
  "            st = g._touches[g.JOYV_tid].screen_x",
  "            sy = g._touches[g.JOYV_tid].screen_y",
  "        if (not wt) and (not wy):",
  "            wt = g._lastTouchX",
  "            wy = g._lastTouchY",
  "            st = g._lastTouchScreenX",
  "            sy = g._lastTouchScreenY",
  "        if (not wt) and (not wy):",
  "            wt = g.last_touch_x",
  "            wy = g.last_touch_y",
  "            st = g.last_touch_screen_x",
  "            sy = g.last_touch_screen_y",
  "        # Select based on UI mode (ternary expression — parser-safe).",
  "        tx = st if is_ui else wt",
  "        ty = sy if is_ui else wy",
  "        if (not tx) and (not ty):",
  "            # All sources empty — finger vanished. Auto-release.",
  "            g.JOYV_on = False",
  "            g.JOYV_tid = 0",
  "            self.parent.Knob.x = 0",
  "            self.parent.Knob.y = 0",
  "            g.JOYV_x = 0",
  "            g.JOYV_y = 0",
  "            g.JOYV_mag = 0",
  "            g.JOYV_ang = 0",
  "            g.JOYV_deg = 0",
  "        else:",
  "            r = g.JOYV_r",
  "            if not r or r <= 0:",
  "                w = self.parent.sX",
  "                if not w or w == 0:",
  "                    w = 120",
  "                r = abs(w) / 2",
  "                g.JOYV_r = r",
  "            cx = (self.parent.x if is_ui else self.parent.world_x)",
  "            cy = (self.parent.y if is_ui else self.parent.world_y)",
  "            dx = tx - cx",
  "            dy = ty - cy",
  "            dist = sqrt(dx * dx + dy * dy)",
  "            if dist > r:",
  "                dx = dx * r / dist",
  "                dy = dy * r / dist",
  "            self.parent.Knob.x = dx",
  "            self.parent.Knob.y = dy",
  "            g.JOYV_x = dx / r",
  "            g.JOYV_y = dy / r",
  "            g.JOYV_mag = sqrt(g.JOYV_x * g.JOYV_x + g.JOYV_y * g.JOYV_y)",
  "            g.JOYV_ang = atan2(g.JOYV_y, g.JOYV_x)",
  "            g.JOYV_deg = g.JOYV_ang * 180 / 3.14159265358979",
  "",
  "# ---------- TOUCH DOWN ----------",
  "# Activate the joystick IF (a) we're not already tracking a finger, and",
  "# (b) this touchdown is within the base circle (1.5x tolerance ring for",
  "# fat fingers). Capture the touch_id so we only follow THIS finger.",
  'on screen_touch("down"):',
  "    # If we already captured a finger, ignore new touches. (Two fingers on",
  "    # one joystick is meaningless — keep the first.)",
  "    if g.JOYV_tid:",
  "        return",
  "    w = self.parent.sX",
  "    if not w or w == 0:",
  "        w = 120",
  "    r = abs(w) / 2",
  "    g.JOYV_r = r",
  "    is_ui = self.parent.ui",
  "    # Pick touch + center coords via ternary (parser-safe, no nested if/else).",
  "    cx = (self.parent.x if is_ui else self.parent.world_x)",
  "    cy = (self.parent.y if is_ui else self.parent.world_y)",
  "    tx_down = (g.touchdown_screen_x if is_ui else g.touchdown_x)",
  "    ty_down = (g.touchdown_screen_y if is_ui else g.touchdown_y)",
  "    dx = tx_down - cx",
  "    dy = ty_down - cy",
  "    dist2 = dx * dx + dy * dy",
  "    # 1.5x activation radius (fat-finger friendly).",
  "    if dist2 <= (r * 1.5) * (r * 1.5):",
  "        g.JOYV_on = True",
  "        # Capture THIS finger so we only react to its move/up events.",
  "        g.JOYV_tid = g.touch_id",
  "        # Move knob immediately (clamped to visual radius r) for instant feedback.",
  "        dist = sqrt(dx * dx + dy * dy)",
  "        if dist > r:",
  "            dx = dx * r / dist",
  "            dy = dy * r / dist",
  "        self.parent.Knob.x = dx",
  "        self.parent.Knob.y = dy",
  "        g.JOYV_x = dx / r",
  "        g.JOYV_y = dy / r",
  "        g.JOYV_mag = sqrt(g.JOYV_x * g.JOYV_x + g.JOYV_y * g.JOYV_y)",
  "        g.JOYV_ang = atan2(g.JOYV_y, g.JOYV_x)",
  "        g.JOYV_deg = g.JOYV_ang * 180 / 3.14159265358979",
  "",
  "# ---------- TOUCH MOVE ----------",
  "# Only react if this move event belongs to OUR captured finger. Other",
  "# fingers moving elsewhere on the screen are ignored entirely.",
  "# NOTE: if g.JOYV_tid is 0/undefined (legacy single-touch engine or not",
  "# yet captured), we skip the per-finger guard and proceed.",
  "# FLAT STRUCTURE: avoid deep if-nesting (parser bug misgroups siblings).",
  'on screen_touch("move"):',
  "    if g.JOYV_tid and g.touch_id != g.JOYV_tid:",
  "        return",
  "    if g.JOYV_on:",
  "        r = g.JOYV_r",
  "        if not r or r <= 0:",
  "            w = self.parent.sX",
  "            if not w or w == 0:",
  "                w = 120",
  "            r = abs(w) / 2",
  "            g.JOYV_r = r",
  "        is_ui = self.parent.ui",
  "        # Pre-compute both world + screen versions of touch position.",
  "        # Pick at the end via ternary (parser-safe, no nested if/else).",
  "        wt = 0",
  "        wy = 0",
  "        st = 0",
  "        sy = 0",
  "        if g._touches and g.JOYV_tid and g._touches[g.JOYV_tid]:",
  "            wt = g._touches[g.JOYV_tid].x",
  "            wy = g._touches[g.JOYV_tid].y",
  "            st = g._touches[g.JOYV_tid].screen_x",
  "            sy = g._touches[g.JOYV_tid].screen_y",
  "        if (not wt) and (not wy):",
  "            wt = g._lastTouchX",
  "            wy = g._lastTouchY",
  "            st = g._lastTouchScreenX",
  "            sy = g._lastTouchScreenY",
  "        if (not wt) and (not wy):",
  "            wt = g.last_touch_x",
  "            wy = g.last_touch_y",
  "            st = g.last_touch_screen_x",
  "            sy = g.last_touch_screen_y",
  "        # Select based on UI mode (ternary — parser-safe).",
  "        tx = st if is_ui else wt",
  "        ty = sy if is_ui else wy",
  "        cx = (self.parent.x if is_ui else self.parent.world_x)",
  "        cy = (self.parent.y if is_ui else self.parent.world_y)",
  "        dx = tx - cx",
  "        dy = ty - cy",
  "        dist = sqrt(dx * dx + dy * dy)",
  "        if dist > r:",
  "            dx = dx * r / dist",
  "            dy = dy * r / dist",
  "        self.parent.Knob.x = dx",
  "        self.parent.Knob.y = dy",
  "        g.JOYV_x = dx / r",
  "        g.JOYV_y = dy / r",
  "        g.JOYV_mag = sqrt(g.JOYV_x * g.JOYV_x + g.JOYV_y * g.JOYV_y)",
  "        g.JOYV_ang = atan2(g.JOYV_y, g.JOYV_x)",
  "        g.JOYV_deg = g.JOYV_ang * 180 / 3.14159265358979",
  "",
  "# ---------- TOUCH UP ----------",
  "# Snap the knob back to center and zero the outputs — but ONLY if this",
  "# up event belongs to OUR captured finger. Other fingers lifting (e.g. a",
  "# button finger) must NOT release the joystick.",
  "# NOTE: if g.JOYV_tid is 0/undefined (legacy single-touch engine), we",
  "# skip the per-finger guard and release unconditionally.",
  'on screen_touch("up"):',
  "    if g.JOYV_tid and g.touch_id != g.JOYV_tid:",
  "        return",
  "    if g.JOYV_on:",
  "        g.JOYV_on = False",
  "        g.JOYV_tid = 0",
  "        self.parent.Knob.x = 0",
  "        self.parent.Knob.y = 0",
  "        g.JOYV_x = 0",
  "        g.JOYV_y = 0",
  "        g.JOYV_mag = 0",
  "        g.JOYV_ang = 0",
  "        g.JOYV_deg = 0",
  "",
  "# --- HOW TO MOVE THE PLAYER ---",
  "# Put this on the PLAYER object:",
  "#   on tick:",
  "#       velocity(vx=g.JOYV_x * 400, vy=g.JOYV_y * 400)",
  "# To lock an axis, delete one line:",
  "#   - delete the vy line -> player moves LEFT/RIGHT only",
  "#   - delete the vx line -> player moves UP/DOWN only",
  "#",
  "# AIM with the angle (e.g. rotate the player to face the joystick):",
  "#   on tick:",
  "#       rotation(rot=g.JOYV_deg)",
  "#",
  "# FIRE while the stick is pushed past 50%:",
  "#   on tick:",
  "#       if g.JOYV_mag > 0.5:",
  "#           spawn('Bullet')",
].join("\n");

/* Default-prefixed version, kept for backwards compat (tests, etc.). */
export const JOYSTICK_SCRIPT_CODE = buildJoystickScript("joy");

/** PNG assets the engine embeds for the Joystick widget.
 * These are REAL images (transparent background) that get added to the
 * user's Resources library. Adding another Joystick reuses the SAME asset
 * (fixed id); if the user deletes it from Resources, the next "add Joystick"
 * re-adds it automatically. */
export const JOYSTICK_WIDGET_ASSETS = [
  { id: "__widget_joystick_base", name: "Joystick Base", url: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAMgAAADICAYAAACtWK6eAAAEmklEQVR42u3di3XjMAwFUYn99+w0sHtsSSSFz50KIgCTByhOchwAAAAAsI9TCfbx+Xw+0xp3nnpHkN4SkIcgZCANQQhBGIIQgjAEIQVZCEIMEIUgpCALQUKJMXPIKjwDQRqKEWGAujwnQRIMTIZB6f78BNk4GBUGQl2aCzJ7ACp/l1SrRoL4MKD6EWRhc733V89ygmik+hJkUfOIodYlBSGG2hNkQYOIoQ+lBbnbFGLoSWlBiKFHbzEUHlO+096sd/RPVJ/V5CCGvrVIEHL0SpOoSXISA/qZJEHIIU2ipckgB0gSfMW6Wgxi9Fm53u71UDBETpO3k2SQAyQJKAg5SJJBkkEOkCSQIORAJklGpeKhhyRlBbliPzlIEiFFBjlAkpcFIQeySjLIAZIkONLJgYjzsFSQX+0mB57MxcoUGeQASTYLQg5UkWQoP7BREOmBSikyyAGSBFqxyIFM8zNNEP9SGZGYNY9j5xcjPZBt1RrRHgqINE+PBbFaofKqNSrZDikSKkF+sZMceFuSJyniJ+nACkGkBzqkiAQBZgsiPdAlRSQIMFMQ6YFOKSJBgFmCSA90SxEJAuwSRHogS4pMF8SHElGJX+d5RLQWiDKPY6ZtQLUUcaQDqwWxXqHqmvVVEOsVOq9ZVixgpSDWK1ResyQIcFcQ9we63yGPEsR6heprlhULIAgwWRD3B9whDxLE/YEOd4gVCyAIQBBgjyDfDnT3ByreIf+aewkCWLEAggAEAQgCEARIKIhXvKjM1Ve9EgSwYgEEAQgCEAQgCEAQgCAAQQCCACAIQBCAIABBAIIABAEIAhAEaCnInb8+B2Th6q+USxDAigUQBCAIQBCAIEBSQbzqRUXu/NVQCQJYsQCCAHEEcYeg0v1xWRD/5gCd+N+8W7EANwjwgiDuEFS+P74K4g5B5/vDigWsvkGsWai6XkkQ4Kkg7hB0vT+mJYg1CxXXKysWMEMQaxY6rldTE8SahWrr1SVBpAi6pcf0G0SKoFJ6ONKBmYL8EktSBNHT48q5IEGAmYJIEXRJDwkCrBBEiqBDekgQYJUgUgTV00OCACsFkSKonB7bEoQkyDpXjwXxIUZE5ul8jkq2Q3qES5ArlpIEO+WYsd1MSxCrFiqtVttXLCmCjPMz3rCWJIi+Wi1LEJKgihyvrFhAJpYIIkVQIT2WJghJkF2O5SsWSZBZjlA3CEkQcR6WC3LFbpLg6hys/gH1lgQhCTLKsXXFIgmyybH9BiEJMskR6kgnCTkisl2Qq/aThBxvpcdrCUISZJDj1RWLJOSILsfrNwhJyBFZjhBHOknIEVWO4ziOM2vhIhQP9fsb5jXvnWJIE3K0EYQk5Ii4GZwKC/1LkiDShBzh5rBisaWJXpVPkKfFkybkaJEg0kRPCLIpGYiiD+UFmbE+EUXtSwtCFLUmyMZjnCjqW1YQjVRPgmxsamdZ1K+4ICsaXV0WtWooyKrmVxkAdSHI8oHINBjdn58gAQYl0sB0eU6CJB6g1UNV4RkIQpQ6g9L0Fbj3/mQhBUGIQgyCkIUUBCEMIQhCGEIQhDRkIAgWyUMCAAAAJOUPkB5pgR/kx2gAAAAASUVORK5CYII=", isWidgetAsset: true },
  { id: "__widget_joystick_knob", name: "Joystick Knob", url: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAAC8UlEQVR42u3dMY7aQBTGcU4QThBxgUj0aai3ok1Hl5YqNXfIBbhCThBOEHGBSBwgBUcg+SJttEG7XgxeM/b8/tJUgD34Pb/3zZvxeDIBAAAAAAAAAAAAAAAAAAAAAAAokOl0+m6xWHzcbDZfttvt191u922/338/nU6/nmv5LN/Jd/Ob/DbHcCUHxHK5fIgBD4fDj5cM3bblWDlmju0KF2z04/H4syujv9RyDs5QSHhfr9efu7zTr4kM6YM00bPhk5/7uNvbRIX0iSP0EOrvecdfEhGkhjdgNpu9jzov1fDnLX1Nn1muA1ar1aeSwn2btJC+s+ANRG0PzfDnLf+BJa8Qek0Fm6G1/BcC8ULm8/mHkoXeLQIx/42FXzH+EPN9G13ACSo1Pid4JeePMew3pQOa4AljEnxthCHLj2SoZ4h4Q5GnVuM/tmqLRSmV1iD6LhGFVZaNh1Tb72PuoLpZPYb/v1Uzi1jbkM/Q8IwsnGDw51uuzejvfsKvWRCOOgpk/RxDN7dco9E6gNx/mRag/I0IxjciqLnkq0T8B+KvnRgU/qWBB+FfGqD+jQZGUPxh0OvaKIpCecaeMa9ruXZq/+YGCEBC0MIPC0WGSo0rfq0cfgJD3tY4AAfgAByAA3AADsABOAAHMAw0DFQIUghSClYKNhlkMsh0sOlgC0IsCLEkzJIwQpAALBvLwj0d5MGQmh8MkQY8GiYN2C7GaKDqx8ODDSIq3yDCFjGVbxFjbqDyTaIeowAtUPkO4kYEFW8UaaGIrWL/YrPoyjeLDraLr3i7eCViL4z4h1fGVI6XRsFr4+DFkZh4dSwmXh6NEQ0RDfU6KBYNURekz9UXebosGw9p7iB9rba8+9aziCULxPStulm9ewjELJwoKS2kL+kTodezI2T93D0jQs6dPjB8AakharuPqJBz5FxCfeHO0GVkyLEYfaBpIs/YJz/HgFHnTQWmfJbv5Lv5TX4rvAMAAAAAAAAAAAAAAAAAAAAAgFL5DeK/vDnOKaxCAAAAAElFTkSuQmCC", isWidgetAsset: true },
];

/** Create a Joystick widget: big circle (parent) + small circle (Knob) + script.
 *
 * Both parts are CUBE-style objects (a colored sprite, no ) — exactly
 * like the "Cube" from Add Object. The circle look comes from the embedded
 * PNG (transparent background), which the user can replace via the normal
 * "Change Asset" button in the Sprite properties panel.
 *
 * Each instance gets its OWN variable prefix (joy, joy2, joy3 ...) so two
 * joysticks can coexist without fighting over g.joy_x. */
export function createJoystickWidget(
  existingNames: string[],
  genId: (p: string) => string,
  uniqueName: (p: string, names: string[]) => string,
  /** Optional: ALL script codes in the project (for smart prefix collision
   * detection). When provided, the prefix is chosen by scanning actual code
   * for `g.joy*_<suffix>` usage, so a manually-typed `g.joy_x = ...` in any
   * script will push the next Joystick to `joy2`. Falls back to name-counting
   * if not provided (backwards compat). */
  allScriptCodes?: string[],
): any {
  const parentId = genId("joy");
  const scriptCompId = genId("comp");
  const name = uniqueName("Joystick", existingNames);
  const prefix = allScriptCodes && allScriptCodes.length > 0
    ? nextWidgetPrefixFromScripts(allScriptCodes, "joy", JOYSTICK_VAR_SUFFIXES)
    : nextWidgetPrefix(existingNames, "Joystick", "joy");
  return {
    id: parentId,
    name,
    color: "#4a90e2",
    components: [
      { type: "sprite", id: genId("comp"), assetUrl: JOYSTICK_WIDGET_ASSETS[0].url, color: "#ffffff", tint: false },
    ],
    children: [
      {
        id: genId("knob"),
        name: "Knob",
        parentId,
        color: "#ffffff",
        components: [
          { type: "sprite", id: genId("comp"), assetUrl: JOYSTICK_WIDGET_ASSETS[1].url, color: "#ffffff", tint: false },
        ],
        children: [],
        transform: { x: 0, y: 0, sX: 40, sY: 40, rot: 0, anchor: "free" },
        visible: true,
      },
      {
        // FIX (WIDGET SCRIPT VISIBLE): the script is a REAL OBJECT in the
        // hierarchy (Joystick -> Script), not a hidden component on the parent.
        // Click it to open/edit the code. self.parent = the joystick object.
        id: genId("joy_script"),
        name: "Script",
        parentId,
        color: "#e2a04a",
        components: [
          { type: "script", id: scriptCompId, name: "Joystick Script", nodes: [], wires: [], localVars: [], useCode: true, code: buildJoystickScript(prefix) },
        ],
        children: [],
        transform: { x: 0, y: 0, sX: 50, sY: 50, rot: 0, anchor: "free" },
        visible: true,
      },
    ],
    transform: { x: 0, y: 0, sX: 120, sY: 120, rot: 0, anchor: "free" },
    visible: true,
  };
}

/* ---------------------------------------------------------------------------
 * BAR widget — health / progress bar (track + fill, plain colored sprites).
 * ------------------------------------------------------------------------- */

export const BAR_SCRIPT_TEMPLATE = [
  "# BAR — health / progress bar.",
  "# This script is a VISIBLE object in the hierarchy (Bar -> Script).",
  "# self = the Bar (script-only child's parent). self.Clip = the crop, and Fill is inside.",
  "# The Fill has a FIXED width and SLIDES left as the value drops:",
  "#   value full  -> Fill.x = 0          (covers the whole track)",
  "#   value empty -> Fill.x = -bar_width (fully slid out, hidden by the Clip)",
  "# So Fill.x == 0 means the bar is FULL.",
  "",
  "# VARIABLES (prefix auto-set when widget is added):",
  "#   g.BARV_width - full bar width in pixels (match the track size).",
  "#   g.BARV_max   - maximum value (HP, mana, ammo...).",
  "#   g.BARV_val   - current value (0 .. max).",
  "#   g.BARV_var   - OPTIONAL: bind a global name, e.g. \"nyawa\" — the bar",
  "#                  reads g.nyawa automatically and ignores val.",
  "#",
  "# MULTI-BAR: each widget has its own prefix (bar, bar2, bar3 ...).",
  "# To use a different bar in another script, change the prefix here,",
  "# e.g. replace every 'BARV' with 'hp' for a health bar.",
  "",
  "on run:",
  "    g.BARV_width = 200   # full bar width (px) — match the track size",
  "    g.BARV_max = 100     # max value (HP, mana, ammo...)",
  "    g.BARV_val = 100     # current value",
  "    g.BARV_var = \"\"      # OPTIONAL: bind a global name, e.g. \"nyawa\"",
  "    g._BARV_last = -1    # cache to detect changes",
  "    refresh_bar()",
  "",
  "def current_value():",
  "    # If a variable is bound, read that global; otherwise use val.",
  "    if g.BARV_var != \"\":",
  "        return get_var(g.BARV_var)",
  "    return g.BARV_val",
  "",
  "def refresh_bar():",
  "    val = current_value()",
  "    pct = val / g.BARV_max",
  "    if pct < 0:",
  "        pct = 0",
  "    if pct > 1:",
  "        pct = 1",
  "    # Slide the fill: x=0 = full, x=-width = empty.",
  "    self.parent.Clip.Fill.x = -g.BARV_width * (1 - pct)",
  "",
  "# Auto-refresh only when the value changes (cheap check, not every frame).",
  "on tick:",
  "    val = current_value()",
  "    if val != g._BARV_last:",
  "        g._BARV_last = val",
  "        refresh_bar()",
  "",
  "def heal(amount):",
  "    g.BARV_val += amount",
  "    if g.BARV_val > g.BARV_max:",
  "        g.BARV_val = g.BARV_max",
  "    refresh_bar()",
  "",
  "def damage(amount):",
  "    g.BARV_val -= amount",
  "    if g.BARV_val < 0:",
  "        g.BARV_val = 0",
  "    refresh_bar()",
  "",
  "# --- HOW TO USE ---",
  "# (a) Direct: set g.BARV_val and the bar follows:",
  "#     g.BARV_val = 50",
  "# (b) Bind a variable (e.g. player HP):",
  "#     g.BARV_var = \"nyawa\"",
  "#     g.nyawa = 100   # the bar reads this automatically",
].join("\n");

/* Default-prefixed version, kept for backwards compat (tests, etc.). */
export const BAR_SCRIPT_CODE = buildBarScript("bar");

/**
 * Build a Bar widget:
 *   Bar (track, dark) -> Clip (crops to the track size) -> Fill (colored)
 * The Clip has EXACTLY the same size as the Bar so the fill is cropped to the
 * bar bounds — the fill can shrink left-anchored without ever spilling out.
 *
 * Each instance gets its OWN variable prefix (bar, bar2, bar3 ...) so two
 * bars can coexist without fighting over g.bar_val. */
export function createBarWidget(
  existingNames: string[],
  genId: (p: string) => string,
  uniqueName: (p: string, names: string[]) => string,
  /** Optional: ALL script codes in the project (for smart prefix collision
   * detection). See createJoystickWidget for details. */
  allScriptCodes?: string[],
): any {
  const parentId = genId("bar");
  const clipId = genId("clip");
  const scriptCompId = genId("comp");
  const name = uniqueName("Bar", existingNames);
  const prefix = allScriptCodes && allScriptCodes.length > 0
    ? nextWidgetPrefixFromScripts(allScriptCodes, "bar", BAR_VAR_SUFFIXES)
    : nextWidgetPrefix(existingNames, "Bar", "bar");
  return {
    id: parentId,
    name,
    color: "#222222",
    components: [
      { type: "sprite", id: genId("comp"), color: "#222222", tint: false },
    ],
    children: [
      {
        id: clipId,
        name: "Clip",
        type: "clip",
        parentId,
        color: "#4ac5e2",
        components: [],
        children: [
          {
            id: genId("fill"),
            name: "Fill",
            parentId: clipId,
            color: "#4ade80",
            components: [
              { type: "sprite", id: genId("comp"), color: "#4ade80", tint: false },
            ],
            children: [],
            transform: { x: 0, y: 0, sX: 200, sY: 18, rot: 0, anchor: "free" },
            visible: true,
          },
        ],
        transform: { x: 0, y: 0, sX: 200, sY: 24, rot: 0, anchor: "free" },
        visible: true,
        allowAddComponent: false,
        clipShape: "rect",
        clipInset: 0,
        clipPoints: [],
      },
      {
        // FIX (WIDGET SCRIPT VISIBLE): the script is a REAL OBJECT in the
        // hierarchy (Bar -> Script), not a hidden component on the parent.
        // Click it to open/edit the code. self.parent = the Bar object.
        id: genId("bar_script"),
        name: "Script",
        parentId,
        color: "#e2a04a",
        components: [
          { type: "script", id: scriptCompId, name: "Bar Script", nodes: [], wires: [], localVars: [], useCode: true, code: buildBarScript(prefix) },
        ],
        children: [],
        transform: { x: 0, y: 0, sX: 50, sY: 50, rot: 0, anchor: "free" },
        visible: true,
      },
    ],
    transform: { x: 0, y: 0, sX: 200, sY: 24, rot: 0, anchor: "free" },
    visible: true,
  };
}

/* ---------------------------------------------------------------------------
 * HP BAR widget — PER-OBJECT health bar (attaches to an owner).
 * -------------------------------------------------------------------------
 * The regular Bar widget is GLOBAL-driven (g.bar_val ...) — one bar tracks
 * one shared value. The HP Bar is different: it attaches to an OBJECT and
 * reads that object's OWN `props.hp` / `props.hp_max`. Every clone spawned
 * with `create("Enemy", ...)` gets its OWN bar with its OWN hp — no globals,
 * no prefix collisions, no per-instance variable juggling.
 *
 * Structure:
 *   Owner (e.g. Enemy — any object the user made)
 *     └── HpBar (track, dark) ── added as a CHILD via Add → widget
 *           ├── Clip ── crops the fill to the bar bounds
 *           │     └── Fill (green, slides left as hp drops)
 *           └── Script ── this code (reads self.props.hp each tick)
 *
 * The script uses `self.props.hp` directly — when the script is on a
 * script-only child of the HpBar, `self` auto-redirects to the HpBar
 * (the script-only child's parent). So `self.props.hp` is on the BAR,
 * not on the script-only child. Clones made by create() automatically
 * point at their OWN bar after the engine re-ids the cloned tree.
 */

export const HPBAR_SCRIPT_TEMPLATE = [
  "# HP BAR WIDGET - per-object health bar.",
  "# Attach me as a CHILD of the object whose HP I should show (e.g. Enemy).",
  "# I float above the object and read self.props.hp / self.props.hp_max -",
  "# no globals involved, so every spawned clone gets its own hp bar.",
  "#",
  "# HOW IT WORKS (self auto-redirects to script-only child's parent):",
  "#   self         = the HpBar (track + Clip + Fill) — script-only child's parent",
  "#   self.props   = HpBar's props (where hp / hp_max are stored)",
  "#   self.parent.Clip.Fill = the green fill that slides left as hp drops",
  "#",
  "# HOW TO USE:",
  "#   1. Select the owner object (e.g. Enemy).",
  "#   2. Add -> widget HP Bar (as Child of the owner).",
  "#   3. Damage the bar from any script:",
  "#        self.props.hp -= 10    (script on the bar's script-only child)",
  "#        target.props.hp -= 10  (any other script with a bar reference)",
  "#   4. Spawn enemies - every clone gets its own bar + own hp:",
  "#        create(\"Enemy\", x=200, y=100)",
  "#        (clones start from the TEMPLATE's current props - keep the",
  "#         template undamaged, or reset hp in the enemy's own on load)",
  "#",
  "# DEFAULTS (auto-set on load if missing):",
  "#   props.hp = 100",
  "#   props.hp_max = 100",
  "#   (change them on the owner: self.parent(2).props.hp_max = 50, then self.parent(2).props.hp = 50)",
  "#",
  "# ARCHITECTURE: `hp` is stored on the OWNER's props (e.g. Enemy.props.hp),",
  "# accessed via `self.parent(2).props.hp` from this script (since self is",
  "# the script-only child of HpBar: self → parent(1)=HpBar → parent(2)=Enemy=owner).",
  "#",
  "# DAMAGE: write `self.props.hp -= 1` from a script attached to the OWNER",
  "# (e.g. Enemy's own script component). That modifies the owner's props.hp",
  "# directly, and the widget's tick refresh picks it up automatically.",
  "# For scripts NOT on the owner, use a reference: target = find_obj(\"Enemy\");",
  "# target.props.hp -= 1",
  "# For scripts ON THE SCRIPT-ONLY CHILD (like this one), `self.props.hp -= 1`",
  "# auto-redirects to the parent's props (HpBar.props) — useful if you want",
  "# the bar itself to be the data owner (not the Enemy).",
  "",
  "on load:",
  "    owner = self.parent(2)",
  "    if owner == None:",
  "        owner = self.parent(1)",
  "    if not owner.props.has(\"hp\"):",
  "        owner.props.hp = 100",
  "    if not owner.props.has(\"hp_max\"):",
  "        owner.props.hp_max = 100",
  "    refresh()",
  "",
  "def get_owner():",
  "    # self = Script (script-only child), self.parent(1) = HpBar,",
  "    # self.parent(2) = owner (e.g. Enemy).",
  "    # If this bar sits at the ROOT (no owner), fall back to self.parent(1)",
  "    # (the HpBar itself) — a standalone bar still works that way.",
  "    owner = self.parent(2)",
  "    if owner == None:",
  "        owner = self.parent(1)",
  "    return owner",
  "",
  "def refresh():",
  "    owner = get_owner()",
  "    hp = owner.props.get(\"hp\", 0)",
  "    hp_max = owner.props.get(\"hp_max\", 100)",
  "    if hp_max <= 0:",
  "        hp_max = 100",
  "    pct = hp / hp_max",
  "    if pct < 0:",
  "        pct = 0",
  "    if pct > 1:",
  "        pct = 1",
  "    w = self.parent.sX",
  "    if not w or w == 0:",
  "        w = 48",
  "    # Slide the fill left as HP drops: x=0 -> full, x=-w -> empty.",
  "    # The Clip crops whatever slides out.",
  "    self.parent.Clip.Fill.x = w * (pct - 1)",
  "",
  "# Cheap auto-refresh: only re-draw when the value changes.",
  "on tick:",
  "    refresh()",
].join("\n");

/**
 * Build an HP Bar widget:
 *   HpBar (track, dark) -> Clip -> Fill (green)
 *                       -> Script (per-object hp logic)
 *
 * Attach as a CHILD of the owner object (the Add menu's "Child of <sel>"
 * destination does this). No variable prefix needed — the script uses only
 * relative references and per-object props.
 */
export function createHpBarWidget(
  existingNames: string[],
  genId: (p: string) => string,
  uniqueName: (p: string, names: string[]) => string,
): any {
  const parentId = genId("hpbar");
  const clipId = genId("clip");
  const scriptCompId = genId("comp");
  const name = uniqueName("HpBar", existingNames);
  return {
    id: parentId,
    name,
    color: "#222222",
    components: [
      { type: "sprite", id: genId("comp"), color: "#222222", tint: false },
    ],
    children: [
      {
        id: clipId,
        name: "Clip",
        type: "clip",
        parentId,
        color: "#4ac5e2",
        components: [],
        children: [
          {
            id: genId("fill"),
            name: "Fill",
            parentId: clipId,
            color: "#4ade80",
            components: [
              { type: "sprite", id: genId("comp"), color: "#4ade80", tint: false },
            ],
            children: [],
            transform: { x: 0, y: 0, sX: 48, sY: 6, rot: 0, anchor: "free" },
            visible: true,
          },
        ],
        transform: { x: 0, y: 0, sX: 48, sY: 6, rot: 0, anchor: "free" },
        visible: true,
        allowAddComponent: false,
        clipShape: "rect",
        clipInset: 0,
        clipPoints: [],
      },
      {
        // The script is a REAL OBJECT in the hierarchy (HpBar -> Script).
        // self.parent = the HpBar; self.parent.parent = the owner object.
        id: genId("hpbar_script"),
        name: "Script",
        parentId,
        color: "#e2a04a",
        components: [
          { type: "script", id: scriptCompId, name: "HP Bar Script", nodes: [], wires: [], localVars: [], useCode: true, code: HPBAR_SCRIPT_TEMPLATE },
        ],
        children: [],
        transform: { x: 0, y: 0, sX: 50, sY: 50, rot: 0, anchor: "free" },
        visible: true,
      },
    ],
    // Floats ABOVE the owner by default (y = -40 fits a ~50px object).
    transform: { x: 0, y: -40, sX: 48, sY: 6, rot: 0, anchor: "free" },
    visible: true,
  };
}
