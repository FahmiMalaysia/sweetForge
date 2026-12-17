/**
 * editorHistory.ts (v1.6.2) — sejarah Undo / Redo untuk kanvas editor.
 *
 * Reka bentuk:
 *  - Simpan rujukan tatasusunan `objects` (sudah immutable di editor — kos
 *    memori amat rendah kerana objek/chunk yang tak berubah berkongsi rujukan).
 *  - Penggabungan (coalescing): suntingan pantas berturutan (seret objek,
 *    seret slider, atau satu sapuan berus tilemap) dalam tetingkap `coalesceMs`
 *    atau dalam satu `batch` digabung jadi SATU langkah Undo.
 *  - Had `maxSteps` (lalai 60) supaya memori sentiasa terkawal di telefon.
 */

export interface EditorHistory<T> {
  past: T[];
  future: T[];
  lastPushAt: number;
  inBatch: boolean;
  batchRecorded: boolean;
}

export const DEFAULT_HISTORY_MAX = 60;
export const DEFAULT_COALESCE_MS = 350;

export function createEditorHistory<T>(): EditorHistory<T> {
  return { past: [], future: [], lastPushAt: 0, inBatch: false, batchRecorded: false };
}

/** Mula satu kumpulan suntingan (cth. satu sapuan berus tilemap = 1 langkah Undo). */
export function beginHistoryBatch<T>(h: EditorHistory<T>): void {
  h.inBatch = true;
  h.batchRecorded = false;
  h.lastPushAt = 0;
}

/** Tamatkan kumpulan suntingan supaya tindakan berikutnya jadi langkah Undo baharu. */
export function endHistoryBatch<T>(h: EditorHistory<T>): void {
  h.inBatch = false;
  h.batchRecorded = false;
  h.lastPushAt = 0;
}

/**
 * Rekod keadaan `prev` sebelum mutasi. Pulangkan true jika kedudukan butang
 * Undo/Redo berubah (atau boleh berubah).
 */
export function recordHistory<T>(
  h: EditorHistory<T>,
  prev: T,
  nowMs: number,
  maxSteps = DEFAULT_HISTORY_MAX,
  coalesceMs = DEFAULT_COALESCE_MS,
): boolean {
  if (h.inBatch) {
    if (h.batchRecorded) {
      h.lastPushAt = nowMs;
      return false;
    }
    h.batchRecorded = true;
  } else if (h.lastPushAt > 0 && nowMs - h.lastPushAt <= coalesceMs && h.past.length > 0) {
    h.lastPushAt = nowMs;
    if (h.future.length > 0) {
      h.future.length = 0;
      return true;
    }
    return false;
  }
  if (h.past.length > 0 && h.past[h.past.length - 1] === prev) {
    h.lastPushAt = nowMs;
    return false;
  }
  h.past.push(prev);
  if (h.past.length > maxSteps) h.past.splice(0, h.past.length - maxSteps);
  h.future.length = 0;
  h.lastPushAt = nowMs;
  return true;
}

export function undoHistory<T>(h: EditorHistory<T>, current: T, maxSteps = DEFAULT_HISTORY_MAX): T | null {
  if (h.past.length === 0) return null;
  const prev = h.past.pop()!;
  h.future.push(current);
  if (h.future.length > maxSteps) h.future.splice(0, h.future.length - maxSteps);
  h.inBatch = false;
  h.batchRecorded = false;
  h.lastPushAt = 0;
  return prev;
}

export function redoHistory<T>(h: EditorHistory<T>, current: T, maxSteps = DEFAULT_HISTORY_MAX): T | null {
  if (h.future.length === 0) return null;
  const next = h.future.pop()!;
  h.past.push(current);
  if (h.past.length > maxSteps) h.past.splice(0, h.past.length - maxSteps);
  h.inBatch = false;
  h.batchRecorded = false;
  h.lastPushAt = 0;
  return next;
}

export function clearHistory<T>(h: EditorHistory<T>): void {
  h.past.length = 0;
  h.future.length = 0;
  h.inBatch = false;
  h.batchRecorded = false;
  h.lastPushAt = 0;
}
