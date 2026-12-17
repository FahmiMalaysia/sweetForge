/**
 * tutorials/registry.ts — SENARAI SEMUA TUTORIAL.
 *
 * Nak tambah tutorial baru?
 *   1. Buat folder baru, cth. `src/lib/tutorials/scroll-level/`
 *      Ikut struktur `first-joystick-player/`: index.ts, texts.ts, checks.ts.
 *      index.ts mesti export `scrollLevel: TutorialModule`.
 *   2. Import dan tambah ke `TUTORIALS` di bawah.
 * Menu Tutorial (Game Settings → Tutorial) senarai terus dari sini.
 */
import type { TutorialModule } from "./types";
import { firstJoystickPlayer } from "./first-joystick-player";

export const TUTORIALS: TutorialModule[] = [firstJoystickPlayer];

export function getTutorial(id: string): TutorialModule | undefined {
  return TUTORIALS.find((t) => t.definition.id === id);
}
