/**
 * errorReporter — Centralized runtime error/warning reporter for the game engine.
 *
 * WHY THIS MODULE EXISTS
 * ======================
 * Sebelum ni, script errors hanya keluar di console.log() — sukar untuk user
 * tahu kenapa script mereka tak jalan. Module ini menyediakan:
 *
 * 1. **Single source of truth** untuk semua runtime errors — supaya message
 *    konsisten (English), boleh di-filter, dan dikumpulkan untuk UI.
 *
 * 2. **Red-colored output** di debug run panel (bukan di run preview background).
 *    `print()` keluar hijau/putih; errors keluar MERAH supaya user nampak.
 *
 * 3. **Dynamic detection** untuk kesalahan biasa:
 *    - `get_position_x("GNode_player")` → "Object 'GNode_player' not found.
 *      Did you mean 'player'? (check object names in Hierarchy panel)"
 *    - `play_sound("musi")` → "Audio asset 'musi' not found. Did you mean 'music.mp3'?"
 *    - `set_text("UnknownName", ...)` → "Target 'UnknownName' not found..."
 *
 * 4. **Lightweight** — semua checks adalah O(n) di mana n = bilangan objects.
 *    Tiada regex mahal, tiada fuzzy match (kecuali Levenshtein 1-char untuk
 *    "did you mean"). Performance impact minimal walaupun dipanggil setiap frame.
 *
 * 5. **Dedup** — error yang sama takkan di-log berulang kali (rate-limited).
 *
 * USAGE
 * =====
 *   import { reportError, reportWarning, suggestName } from "./errorReporter";
 *
 *   if (!foundObj) {
 *     reportError(ctx, `Object "${name}" not found. ${suggestName(ctx, name)}`);
 *     return;
 *   }
 *
 * OUTPUT FORMAT
 * =============
 * Setiap error di-push ke `ctx.runtimeErrors[]` sebagai:
 *   { type: "error" | "warning", msg: string, time: number, count: number }
 * RunPreview akan render ini di debug panel (red text), bukan di game canvas.
 */

export type RuntimeErrorEntry = {
  type: "error" | "warning";
  msg: string;
  time: number;
  count: number;
  /** Stable dedup key — same key = same logical error, just bump count. */
  key: string;
};

export interface ErrorReporterCtx {
  /** Runtime error log — wired from runStateRef.runtimeErrors. */
  runtimeErrors?: RuntimeErrorEntry[];
  /** All known object names — for "did you mean" suggestions. */
  _allObjectNames?: string[];
  /** All known sound asset names — for audio suggestions. */
  _allSoundNames?: string[];
  /** Standard log callback (existing) — errors mirror here as fallback. */
  log?: (msg: string, type?: "log" | "error") => void;
}

/* ------------------------------------------------------------------ *
 * Internal: stable dedup key
 * ------------------------------------------------------------------ */
function makeKey(type: "error" | "warning", msg: string): string {
  // Normalize whitespace + lowercase so "Object  X" and "object x" dedup.
  return `${type}:${msg.replace(/\s+/g, " ").trim().toLowerCase()}`;
}

/* ------------------------------------------------------------------ *
 * Internal: Levenshtein distance (1-char only — fast + cheap)
 * Used for "did you mean" suggestions. Bounded to length ≤ 32 for perf.
 * Returns Infinity if either string is too long.
 * ------------------------------------------------------------------ */
function levenshtein(a: string, b: string): number {
  if (a.length > 32 || b.length > 32) return Infinity;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  const m = a.length;
  const n = b.length;
  const d: number[] = new Array((m + 1) * (n + 1));
  for (let i = 0; i <= m; i++) d[i * (n + 1)] = i;
  for (let j = 0; j <= n; j++) d[j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i * (n + 1) + j] = Math.min(
        d[(i - 1) * (n + 1) + j] + 1,
        d[i * (n + 1) + (j - 1)] + 1,
        d[(i - 1) * (n + 1) + (j - 1)] + cost,
      );
    }
  }
  return d[m * (n + 1) + n];
}

/**
 * Find closest matching name from a candidate list.
 * Returns suggestion string if a close match found (distance ≤ 2), else "".
 */
export function closestMatch(input: string, candidates: string[]): string {
  if (!input || candidates.length === 0) return "";
  const lower = input.toLowerCase();
  let best = "";
  let bestDist = Infinity;
  for (const c of candidates) {
    const cl = c.toLowerCase();
    // Exact case-insensitive match — instant win.
    if (cl === lower) return c;
    // Prefix match — strong signal.
    if (cl.startsWith(lower) || lower.startsWith(cl)) {
      if (c.length < (best.length || Infinity)) best = c;
      bestDist = 1;
      continue;
    }
    const d = levenshtein(lower, cl);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return bestDist <= 2 ? best : "";
}

/* ------------------------------------------------------------------ *
 * Public: engine (non-script) diagnostics queue
 * ------------------------------------------------------------------ *
 * Fizik layer (physicsWorld) berjalan LUAR ctx skrip — sebelum ni amaran
 * seperti "[wheel] no chassis target" hanya console.warn yang pengguna tak
 * nampak. Queue ni dikongsi: fizik push (dedup ikut key), run loop drain
 * ke ctx.runtimeErrors supaya amaran keluar dalam Debug Run console sama
 * seperti error skrip (merah/kuning).
 */
const engineDiagnostics: { key: string; msg: string; time: number }[] = [];

/** Push a physics/engine warning (dedup ikut key, window 2s, cap 50). */
export function pushEngineDiagnostic(key: string, msg: string): void {
  const now = performance.now();
  const existing = engineDiagnostics.find((d) => d.key === key);
  if (existing) {
    if (now - existing.time > 2000) {
      existing.time = now;
      existing.msg = msg;
    }
    return;
  }
  engineDiagnostics.push({ key, msg, time: now });
  if (engineDiagnostics.length > 50) engineDiagnostics.splice(0, engineDiagnostics.length - 50);
}

/** Ambil & kosongkan semua diagnostic menunggu (dipanggil setiap frame run). */
export function drainEngineDiagnostics(): { key: string; msg: string }[] {
  if (engineDiagnostics.length === 0) return [];
  return engineDiagnostics.splice(0, engineDiagnostics.length);
}

/* ------------------------------------------------------------------ *
 * Public: suggestion helpers
 * ------------------------------------------------------------------ */

/**
 * Suggest an object name based on what user typed.
 * Example: input="GNode_player" → returns "Did you mean: 'player'? Check object names in the Hierarchy panel."
 */
export function suggestObjectName(ctx: ErrorReporterCtx, input: string): string {
  const candidates = ctx._allObjectNames || [];
  if (candidates.length === 0) return "";
  const match = closestMatch(input, candidates);
  if (match && match !== input) {
    return `Did you mean: "${match}"? Check object names in the Hierarchy panel.`;
  }
  return `No matching object found. Check object names in the Hierarchy panel.`;
}

/**
 * Suggest a sound asset name.
 */
export function suggestSoundName(ctx: ErrorReporterCtx, input: string): string {
  const candidates = ctx._allSoundNames || [];
  if (candidates.length === 0) return "";
  const match = closestMatch(input, candidates);
  if (match && match !== input) {
    return `Did you mean: "${match}"? Open Sound Manager to see available sounds.`;
  }
  return `No matching sound found. Open Sound Manager to see available sounds.`;
}

/* ------------------------------------------------------------------ *
 * Public: error/warning reporters
 * ------------------------------------------------------------------ */

/**
 * Report a runtime error. Mirrors to ctx.log() as fallback.
 * Dedup: if same key already logged, just bump count + update time.
 */
export function reportError(ctx: ErrorReporterCtx, msg: string): void {
  if (!ctx) return;
  if (!ctx.runtimeErrors) ctx.runtimeErrors = [];
  const key = makeKey("error", msg);
  const now = performance.now();
  // Dedup window: 2 seconds. If same error logged within 2s, just bump count.
  const existing = ctx.runtimeErrors.find((e) => e.key === key);
  if (existing) {
    if (now - existing.time > 2000) {
      existing.time = now;
      existing.count++;
    } else {
      existing.count++;
    }
    return;
  }
  ctx.runtimeErrors.push({ type: "error", msg, time: now, count: 1, key });
  // Cap to last 100 errors to prevent memory bloat in long sessions.
  if (ctx.runtimeErrors.length > 100) {
    ctx.runtimeErrors.splice(0, ctx.runtimeErrors.length - 100);
  }
  // Mirror to console as well.
  if (ctx.log) ctx.log(msg, "error");
  else console.error("[Engine Error]", msg);
}

/**
 * Report a runtime warning (less severe — yellow/red depending on UI).
 */
export function reportWarning(ctx: ErrorReporterCtx, msg: string): void {
  if (!ctx) return;
  if (!ctx.runtimeErrors) ctx.runtimeErrors = [];
  const key = makeKey("warning", msg);
  const now = performance.now();
  const existing = ctx.runtimeErrors.find((e) => e.key === key);
  if (existing) {
    if (now - existing.time > 2000) {
      existing.time = now;
      existing.count++;
    } else {
      existing.count++;
    }
    return;
  }
  ctx.runtimeErrors.push({ type: "warning", msg, time: now, count: 1, key });
  if (ctx.runtimeErrors.length > 100) {
    ctx.runtimeErrors.splice(0, ctx.runtimeErrors.length - 100);
  }
  if (ctx.log) ctx.log(msg, "log");
}

/**
 * Clear all runtime errors. Called when Run starts.
 */
export function clearErrors(ctx: ErrorReporterCtx): void {
  if (ctx && ctx.runtimeErrors) {
    ctx.runtimeErrors.length = 0;
  }
}

/* ------------------------------------------------------------------ *
 * Public: convenience helpers for common error patterns
 * ------------------------------------------------------------------ */

/**
 * Helper: validate that an object name resolves to at least one object.
 * If not, report a dynamic "not found" error with suggestion.
 *
 * @param ctx       Engine context
 * @param name      Name user passed (may be tag like "#enemy")
 * @param found     Number of objects actually found
 * @param apiName   e.g. "get_position_x" — for error message
 * @returns true if valid (found > 0), false otherwise
 */
export function requireObjectFound(
  ctx: ErrorReporterCtx,
  name: string,
  found: number,
  apiName: string,
): boolean {
  if (found > 0) return true;
  // Tag/layer syntax (#xxx, .xxx) — different message
  if (name.startsWith("#") || name.startsWith(".")) {
    reportWarning(
      ctx,
      `${apiName}("${name}") matched 0 objects. Check tag/layer in Hierarchy panel.`,
    );
    return false;
  }
  reportError(
    ctx,
    `${apiName}("${name}") failed: object "${name}" not found. ${suggestObjectName(ctx, name)}`,
  );
  return false;
}

/**
 * Helper: validate that an audio asset name resolves.
 */
export function requireSoundFound(
  ctx: ErrorReporterCtx,
  name: string,
  found: boolean,
  apiName: string,
): boolean {
  if (found) return true;
  reportWarning(
    ctx,
    `${apiName}("${name}") failed: sound asset "${name}" not found. ${suggestSoundName(ctx, name)}`,
  );
  return false;
}

/**
 * Helper: validate numeric argument.
 */
export function requireNumber(
  ctx: ErrorReporterCtx,
  value: any,
  argName: string,
  apiName: string,
): boolean {
  if (typeof value === "number" && !isNaN(value) && isFinite(value)) return true;
  reportError(
    ctx,
    `${apiName}() invalid argument: "${argName}" must be a number, got ${typeof value === "undefined" ? "undefined" : JSON.stringify(value)}.`,
  );
  return false;
}

/**
 * Helper: validate range [min, max].
 */
export function requireRange(
  ctx: ErrorReporterCtx,
  value: number,
  min: number,
  max: number,
  argName: string,
  apiName: string,
): boolean {
  if (!requireNumber(ctx, value, argName, apiName)) return false;
  if (value < min || value > max) {
    reportError(
      ctx,
      `${apiName}() out of range: "${argName}" must be between ${min} and ${max}, got ${value}.`,
    );
    return false;
  }
  return true;
}
