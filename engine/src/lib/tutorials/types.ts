/**
 * tutorials/types.ts — kontrak untuk semua tutorial dalam engine.
 *
 * Satu tutorial = satu folder (cth. `first-joystick-player/`) yang ada:
 *   index.ts   — definisi (id, tajuk, senarai step + syarat tamat step)
 *   texts.ts   — teks ikut bahasa (en, ms, id, es)
 *   checks.ts  — fungsi semakan khusus tutorial itu (cth. semak kod skrip)
 *
 * Tutorial dipaparkan oleh `TutorialRunner` (components/tutorial/). Runner
 * hanya tahu kontrak di bawah — tak perlu tahu kandungan tutorial.
 */

/** Bentuk minimum objek engine yang tutorial perlu baca (RenderObject sepadan). */
export interface TutorialObject {
  id: string;
  name: string;
  transform?: {
    x?: number;
    y?: number;
    sX?: number;
    sY?: number;
    z?: number;
    ui?: boolean;
    /** Anchor grid: "tl".."br" (1-9 = tl,tc,tr,ml,mc,mr,bl,bc,br). */
    anchor?: string;
  };
  components?: Array<{ type: string; [key: string]: any }>;
  children?: TutorialObject[];
}

/**
 * Snapshot keadaan editor pada satu masa. Runner ambil ini dari GameEngineApp
 * setiap kali render; step guna ini untuk tahu user dah buat apa.
 */
export interface TutorialSnapshot {
  objects: TutorialObject[];
  /** ID objek yang benar-benar dipilih; child ID jika child sedang dipilih. */
  selectedId: string | null;
  /** Destinasi semasa dalam Add Object. */
  addDestination: "root" | "child";
  /** Menu Add (cube/joystick/script...) sedang terbuka. */
  addMenuOpen: boolean;
  /** Pilihan "+ Comp" (rigidbody/sprite...) sedang terbuka. */
  compMenuOpen: boolean;
  /** Editor skrip sedang terbuka. */
  editingScript: { objId: string; compId: string } | null;
  /** Bilangan kali butang RUN berjaya memulakan permainan. */
  runCount: number;
}

/**
 * Ingatan dalam satu sesi tutorial — ID objek yang tutorial jejak
 * (cth. Player yang user cipta). Diisi oleh `check` bila step berjaya.
 */
export interface TutorialMemory {
  playerId?: string;
  groundId?: string;
  joyId?: string;
  scriptObjId?: string;
}

export type StepCheck = (
  now: TutorialSnapshot,
  mem: TutorialMemory,
  base: TutorialSnapshot,
) => boolean;

export interface TutorialStep {
  /** ID unik dalam tutorial — dipakai untuk cari teks dalam texts.ts. */
  id: string;
  /**
   * Nilai `data-tutorial` elemen yang nak di-spotlight. `null` = tiada spotlight
   * (teks sahaja, di tengah skrin).
   */
  target: string | null;
  /**
   * "next"  → user klik Seterusnya (narasi).
   * check   → step tamat automatik bila syarat dipenuhi (user buat sendiri).
   */
  advance: "next" | StepCheck;
  /** Kod untuk dipaparkan dalam kad (pilihan). */
  codeSample?: string;
  /**
   * Jika di-set (ms), step auto-advance selepas delay ini. Berguna untuk
   * "watch this area for X seconds" steps. User boleh juga klik Next untuk
   * skip terus.
   */
  autoAdvanceMs?: number;
}

export interface TutorialDefinition {
  id: string;
  steps: TutorialStep[];
}

/** Teks ikut bahasa. Fallback ke en kalau bahasa tak ada. */
export type LangCode = "en" | "ms" | "id" | "es";
export type Localized = Partial<Record<LangCode, string>> & { en: string };

export function pickLang(l: Localized, lang: string): string {
  const key = (lang || "en").toLowerCase().slice(0, 2) as LangCode;
  return l[key] ?? l.en;
}

/** Teks satu step: narasi (body) dan arahan (hint). */
export interface StepCopy {
  body?: Localized;
  hint?: Localized;
}

/**
 * Modul lengkap satu tutorial — ini yang didaftarkan dalam registry.ts.
 * Folder tutorial mesti export satu `TutorialModule`.
 */
export interface TutorialModule {
  definition: TutorialDefinition;
  meta: Localized;
  description: Localized;
  /** Teks ikut step id. */
  steps: Record<string, StepCopy>;
  /** Label butang & mesej tetap untuk tutorial ini. */
  labels: Record<string, Localized>;
}
