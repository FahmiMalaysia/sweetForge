/**
 * first-joystick-player/checks.ts — semakan KHUSUS tutorial ini.
 *
 * v2: Lebih flexible. Bukan exact match.
 *   - Variable names: case-insensitive (joy_x, JOY_X, Joy_x — semua OK)
 *   - Number formats: 300, 300.0, 300.5 — semua OK
 *   - Order: vx=300*joy_x atau vx=joy_x*300 — keduanya OK
 *   - Truthy: joy_on == True, joy_on == true, joy_on, joy_on == 1, joy_on != 0 — semua OK
 *   - velocity(vx=0) atau vx=0 juga diterima dalam pelbagai format
 */

import type { TutorialObject } from "../types";

/** Joystick widget — root objek bernama "Joystick" (case-insensitive) dengan
 *  anak "Knob" (case-insensitive). */
export function isJoystickRoot(obj: TutorialObject): boolean {
  const nameLower = obj.name.toLowerCase();
  return (
    nameLower.startsWith("joystick") &&
    !!obj.children?.some((c) => c.name.toLowerCase() === "knob")
  );
}

export function rigidbodyOf(obj: TutorialObject | undefined) {
  return obj?.components?.find((c) => c.type === "rigidbody");
}

export function checkJoystickCode(code: string | undefined): boolean {
  if (!code) return false;

  // Ignore comments and keep indentation so the movement/stop statements must
  // actually belong to the intended if/else branches (not merely appear later).
  const lines = code.split(/\r?\n/)
    .map((raw) => {
      const uncommented = raw.replace(/#.*$/, "");
      const indent = uncommented.match(/^\s*/)?.[0].length ?? 0;
      return { indent, text: uncommented.trim().toLowerCase() };
    })
    .filter((line) => line.text.length > 0);

  // Widget instances may use joy_x or joy2_x/joy3_x when earlier project
  // scripts already reserve a joystick prefix.
  const xPat = "(?:g\\.)?(?:joy\\d*_x|joyx|joyv_x)";
  const onPat = "(?:g\\.)?(?:joy\\d*_on|joyon|joyv_on)";
  const ifPattern = new RegExp(`^if\\s+${onPat}(?:\\s*(==|!=)\\s*(true|false|1|0|on|off))?\\s*:$`);
  const isTruthyIf = (text: string) => {
    const match = ifPattern.exec(text);
    if (!match) return false;
    const [, operator, value] = match;
    if (!operator) return true;
    return operator === "=="
      ? value === "true" || value === "1" || value === "on"
      : value === "false" || value === "0" || value === "off";
  };
  const numPat = "(?:\\d+(?:\\.\\d+)?)";
  const movePattern = new RegExp(`^velocity\\s*\\(\\s*vx\\s*=\\s*(?:${numPat}\\s*\\*\\s*${xPat}|${xPat}\\s*\\*\\s*${numPat})\\s*\\)$`);
  const stopPattern = /^velocity\s*\(\s*vx\s*=\s*0(?:\.0+)?\s*\)$/;

  const tickIndex = lines.findIndex((line) => /^on\s+tick\s*:$/.test(line.text));
  if (tickIndex < 0) return false;

  const ifIndex = lines.findIndex((line, index) =>
    index > tickIndex && line.indent > lines[tickIndex].indent && isTruthyIf(line.text),
  );
  if (ifIndex < 0) return false;

  const elseIndex = lines.findIndex((line, index) =>
    index > ifIndex && line.indent === lines[ifIndex].indent && /^else\s*:$/.test(line.text),
  );
  if (elseIndex < 0) return false;

  const hasMoveInIf = lines.some((line, index) =>
    index > ifIndex && index < elseIndex && line.indent > lines[ifIndex].indent && movePattern.test(line.text),
  );
  const hasStopInElse = lines.some((line, index) =>
    index > elseIndex && line.indent > lines[elseIndex].indent && stopPattern.test(line.text),
  );

  return hasMoveInIf && hasStopInElse;
}

/** Kod contoh yang tutorial tunjuk. */
export const EXPECTED_CODE = `on tick:
    if joy_on == True:
        velocity(vx=300*joy_x)
    else:
        velocity(vx=0)`;
