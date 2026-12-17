/**
 * WHEEL LIMITS (v1.5.11) — SATU sumber kebenaran untuk "ke mana tayar boleh
 * bergerak". Dikongsi oleh:
 *   - physicsWorld.ts   (sambungan Box2D + HAD KERAS selepas setiap step)
 *   - WheelTravelGizmo  (visual min/max di kanvas editor + Debug Run)
 *   - Inspector         (toggle Move X / Move Y + medan min/max)
 * supaya apa yang dev NAMPAK di editor = apa yang fizik KUATKUASAKAN.
 *
 * Model baharu (moveX / moveY ditetapkan):
 *   Paksi X dan Y ialah paksi BADAN KERETA (chassis-local, y ke bawah).
 *     moveY (default ON)  → tayar boleh naik/turun antara travelMin..travelMax
 *     moveX (default OFF) → tayar boleh kiri/kanan antara travelMinX..travelMaxX
 *   Paksi yang OFF dikunci pada 0 (tayar tak boleh lari di arah itu).
 *   Tanda: Y negatif = ATAS, Y positif = BAWAH; X negatif = KIRI, positif = KANAN.
 *
 * Model lama (moveX DAN moveY tak ditetapkan): paksi bebas (axisX, axisY)
 * dalam ruang DUNIA semasa sambungan dibina, had travelMin..travelMax
 * sepanjang paksi itu — projek lama & skrip wheel_joint(axis_x=…) kekal
 * berkelakuan sama.
 */

export type WheelMoveMode = "legacy" | "y" | "x" | "both" | "none";

export interface WheelLimitInput {
  axisX?: number;
  axisY?: number;
  travel?: number;
  travelMin?: number;
  travelMax?: number;
  travelMinX?: number;
  travelMaxX?: number;
  moveX?: boolean | null;
  moveY?: boolean | null;
}

export interface WheelFrame {
  mode: WheelMoveMode;
  /** true → paksi ikut putaran badan kereta (model baharu). false → paksi
   * dunia semasa sambungan dibina (model lama). */
  chassisLocal: boolean;
  /** Paksi 1 & 2 (unit, koordinat enjin y-ke-bawah). Paksi 2 ⟂ paksi 1. */
  a1: { x: number; y: number };
  a2: { x: number; y: number };
  /** Had (px) sepanjang paksi 1 dan paksi 2. Paksi terkunci = [0, 0]. */
  lo1: number;
  hi1: number;
  lo2: number;
  hi2: number;
  /** Kebenaran gerakan berkesan (untuk UI). */
  moveX: boolean;
  moveY: boolean;
}

export const DEFAULT_WHEEL_TRAVEL = 10;

function num(v: unknown, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function ordered(a: number, b: number): [number, number] {
  return a <= b ? [a, b] : [b, a];
}

/** true bila komponen/rekod masih guna model paksi lama. */
export function isLegacyWheelAxis(c: WheelLimitInput): boolean {
  return (c.moveX === undefined || c.moveX === null) && (c.moveY === undefined || c.moveY === null);
}

/** Had Y (atau sepanjang paksi lama): travelMin/travelMax, jatuh balik ke ±travel. */
export function wheelLimitsY(c: WheelLimitInput): [number, number] {
  const sym = Math.abs(num(c.travel, DEFAULT_WHEEL_TRAVEL));
  return ordered(num(c.travelMin, -sym), num(c.travelMax, sym));
}

/** Had X: travelMinX/travelMaxX, jatuh balik ke ±travel. */
export function wheelLimitsX(c: WheelLimitInput): [number, number] {
  const sym = Math.abs(num(c.travel, DEFAULT_WHEEL_TRAVEL));
  return ordered(num(c.travelMinX, -sym), num(c.travelMaxX, sym));
}

export function resolveWheelFrame(c: WheelLimitInput): WheelFrame {
  if (isLegacyWheelAxis(c)) {
    let ax = num(c.axisX, 0);
    let ay = num(c.axisY, 1);
    const len = Math.hypot(ax, ay);
    if (len < 1e-6) { ax = 0; ay = 1; } else { ax /= len; ay /= len; }
    const [lo, hi] = wheelLimitsY(c);
    return {
      mode: "legacy",
      chassisLocal: false,
      a1: { x: ax, y: ay },
      a2: { x: -ay, y: ax },
      lo1: lo, hi1: hi, lo2: 0, hi2: 0,
      moveX: Math.abs(ax) > 1e-3,
      moveY: Math.abs(ay) > 1e-3,
    };
  }
  const moveX = c.moveX === true;
  const moveY = c.moveY === undefined || c.moveY === null ? true : c.moveY === true;
  const [loY, hiY] = wheelLimitsY(c);
  const [loX, hiX] = wheelLimitsX(c);
  const Y = { x: 0, y: 1 };
  const X = { x: 1, y: 0 };
  if (moveX && moveY) {
    return { mode: "both", chassisLocal: true, a1: Y, a2: X, lo1: loY, hi1: hiY, lo2: loX, hi2: hiX, moveX, moveY };
  }
  if (moveX) {
    return { mode: "x", chassisLocal: true, a1: X, a2: Y, lo1: loX, hi1: hiX, lo2: 0, hi2: 0, moveX, moveY };
  }
  if (moveY) {
    return { mode: "y", chassisLocal: true, a1: Y, a2: X, lo1: loY, hi1: hiY, lo2: 0, hi2: 0, moveX, moveY };
  }
  return { mode: "none", chassisLocal: true, a1: Y, a2: X, lo1: 0, hi1: 0, lo2: 0, hi2: 0, moveX, moveY };
}

/** Kepit anjakan (t1, t2) ke dalam had bingkai. */
export function clampWheelTravel(frame: WheelFrame, t1: number, t2: number): { t1: number; t2: number } {
  return {
    t1: Math.max(frame.lo1, Math.min(frame.hi1, t1)),
    t2: Math.max(frame.lo2, Math.min(frame.hi2, t2)),
  };
}

/**
 * Tukar komponen model lama kepada model Move X/Y bila boleh diwakili
 * TEPAT (paksi tegak atau mendatar). Pulangkan null untuk paksi serong —
 * itu kekal "custom axis" sehingga dev sendiri memilih Move X/Y.
 * Dipanggil Inspector sebelum menulis sebarang suntingan supaya projek lama
 * berpindah ke model baharu tanpa mengubah kelakuan.
 */
export function explicitWheelFields(c: WheelLimitInput): Required<Pick<WheelLimitInput, "moveX" | "moveY" | "travelMin" | "travelMax" | "travelMinX" | "travelMaxX" | "axisX" | "axisY">> | null {
  const sym = Math.abs(num(c.travel, DEFAULT_WHEEL_TRAVEL));
  if (!isLegacyWheelAxis(c)) {
    const [loY, hiY] = wheelLimitsY(c);
    const [loX, hiX] = wheelLimitsX(c);
    const moveX = c.moveX === true;
    const moveY = c.moveY === undefined || c.moveY === null ? true : c.moveY === true;
    return { moveX, moveY, travelMin: loY, travelMax: hiY, travelMinX: loX, travelMaxX: hiX, axisX: moveX && !moveY ? 1 : 0, axisY: moveX && !moveY ? 0 : 1 };
  }
  const f = resolveWheelFrame(c);
  const vertical = Math.abs(f.a1.x) < 1e-3;
  const horizontal = Math.abs(f.a1.y) < 1e-3;
  if (!vertical && !horizontal) return null;
  // Paksi menunjuk arah negatif (atas / kiri) → had terbalik tanda.
  const flip = vertical ? f.a1.y < 0 : f.a1.x < 0;
  const lo = flip ? -f.hi1 : f.lo1;
  const hi = flip ? -f.lo1 : f.hi1;
  if (vertical) {
    return { moveX: false, moveY: true, travelMin: lo, travelMax: hi, travelMinX: -sym, travelMaxX: sym, axisX: 0, axisY: 1 };
  }
  return { moveX: true, moveY: false, travelMin: -sym, travelMax: sym, travelMinX: lo, travelMaxX: hi, axisX: 1, axisY: 0 };
}

/** Medan komponen yang dikawal oleh satu hujung had gizmo (paksi 1|2, lo|hi). */
export function wheelLimitField(mode: WheelMoveMode, axis: 1 | 2, end: "lo" | "hi"): "travelMin" | "travelMax" | "travelMinX" | "travelMaxX" {
  const isX = (mode === "x" && axis === 1) || (mode === "both" && axis === 2);
  if (isX) return end === "lo" ? "travelMinX" : "travelMaxX";
  return end === "lo" ? "travelMin" : "travelMax";
}

/** Jejari tayar (px) daripada komponen collision / saiz objek — untuk gizmo. */
export function wheelVisualRadius(coll: any, transform: any): number {
  if (coll) {
    if ((coll.collisionType || "box") === "circle") return Math.max(5, Number(coll.width || coll.height || 50)) / 2;
    const h = Number(coll.height || 0);
    if (h > 0) return h / 2;
  }
  const s = Math.abs(Number(transform?.sY || transform?.sX || 50));
  return Math.max(2, s / 2);
}
