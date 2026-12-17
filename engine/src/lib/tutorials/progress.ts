/**
 * tutorials/progress.ts — rekod berapa kali tutorial dah siap.
 * Tutorial boleh diulang bila-bila masa; ini hanya untuk paparan
 * ("Selesai 2x") dan tak menyekat apa-apa.
 */

const KEY = "sweetforge:tutorial-progress";

export interface TutorialProgressEntry {
  completedCount: number;
  lastCompletedAt?: number;
}
type ProgressMap = Record<string, TutorialProgressEntry>;

function read(): ProgressMap {
  if (typeof localStorage === "undefined") return {};
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};

    const safe: ProgressMap = {};
    for (const [id, value] of Object.entries(parsed)) {
      if (!value || typeof value !== "object" || Array.isArray(value)) continue;
      const entry = value as Partial<TutorialProgressEntry>;
      const count = Number(entry.completedCount);
      if (!Number.isFinite(count) || count < 0) continue;
      safe[id] = {
        completedCount: Math.floor(count),
        ...(Number.isFinite(entry.lastCompletedAt) ? { lastCompletedAt: entry.lastCompletedAt } : {}),
      };
    }
    return safe;
  } catch {
    return {};
  }
}

export function getTutorialProgress(id: string): TutorialProgressEntry {
  return read()[id] ?? { completedCount: 0 };
}

export function markTutorialCompleted(id: string): TutorialProgressEntry {
  const map = read();
  const prev = map[id] ?? { completedCount: 0 };
  const next = { completedCount: prev.completedCount + 1, lastCompletedAt: Date.now() };
  map[id] = next;
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(KEY, JSON.stringify(map));
  } catch {
    /* storan penuh/diblok — tutorial tetap boleh dimainkan */
  }
  return next;
}

/* ---- Onboarding: popup "pengguna baharu nak ikut tutorial?" ----
 * Dipaparkan sekali bila pengguna masuk projek. Bila pengguna pilih
 * (Mula atau Batal), ia ditanda supaya tak muncul lagi. */
const ONBOARDING_KEY = "sweetforge:tutorial-onboarding-v1";

export function hasSeenOnboarding(): boolean {
  if (typeof localStorage === "undefined") return true;
  try {
    return localStorage.getItem(ONBOARDING_KEY) === "1";
  } catch {
    return true;
  }
}

export function markOnboardingSeen(): void {
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(ONBOARDING_KEY, "1");
  } catch {
    /* abaikan */
  }
}
