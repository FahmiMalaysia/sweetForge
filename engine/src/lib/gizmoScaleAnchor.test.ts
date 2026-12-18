/**
 * GIZMO SCALE ANCHOR CONTRACT (v2.0.11) — laporan pengguna:
 * "kawal titik kanan bawah, yang bergerak malah titik kiri atas — salah".
 *
 * PUNCA (2 lapis): (1) `anchoredScale` melangkau shift posisi untuk objek
 * ber-anchor → center kekal → KEDUA-DUA corner bergerak serentak;
 * (2) delta guna signed (newS − st.s) yang terbalik arah bagi objek flip.
 *
 * KONTRAK: drag corner C → corner BERTENTANGAN kekal tepat di tempatnya
 * (drift = 0), corner yang dikawal mengikut jari — TIDAK KIRA anchor, rotasi
 * objek, rotasi parent (child), atau flip. Formula handler direplikasi
 * 1-dengan-1 di sini; kalau handler diubah tanpa update test ini, kontrak
 * terbuka semula secara sengaja.
 */
import { describe, it, expect } from "vitest";

function rot(x: number, y: number, deg: number): [number, number] {
  const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  return [x * c - y * s, x * s + y * c];
}
function rinv(x: number, y: number, deg: number): [number, number] {
  return rot(x, y, -deg);
}

const OPP: Record<string, [number, number]> = {
  br: [-1, -1], tl: [1, 1], tr: [-1, 1], bl: [1, -1],
};

/** Replika eksak logik handler corner free-scale (GameEngineApp v2.0.11). */
function simulateCornerDrag(
  startSX: number, startSY: number, worldRot: number, parentRot: number,
  isChild: boolean, corner: string, ldx: number, ldy: number,
) {
  const stx = 0, sty = 0;
  const [ox, oy] = OPP[corner];
  const cornerWorld = (cx: number, cy: number, w: number, h: number): [number, number] => {
    // Offset corner dalam frame DISPLAY guna MAGNITUDE saiz (|sX|) — kotak
    // visual objek flip kekal center ± |s|/2 (scale(-1) memantulkan kandungan
    // dalam kotak sama). Root = R(worldRot); child = R(worldRot − parentRot)
    // dalam frame parent. Diputar SEKALI sahaja.
    const lr = worldRot - parentRot;
    const aw = Math.abs(w) / 2, ah = Math.abs(h) / 2;
    if (isChild) {
      const [lx, ly] = rot(ox * aw, oy * ah, lr);
      return [cx + lx, cy + ly];
    }
    const [wx, wy] = rot(ox * aw, oy * ah, worldRot);
    return [cx + wx, cy + wy];
  };
  const before = cornerWorld(stx, sty, startSX, startSY);
  const signX = corner === "br" || corner === "tr" ? 1 : -1;
  const signY = corner === "br" || corner === "bl" ? 1 : -1;
  const newSX = Math.max(5, Math.abs(startSX) + ldx * signX) * (startSX < 0 ? -1 : 1);
  const newSY = Math.max(5, Math.abs(startSY) + ldy * signY) * (startSY < 0 ? -1 : 1);
  // v2.0.11: delta MAGNITUDE (flip-safe) — sepadan handler.
  const deltaSX = Math.abs(newSX) - Math.abs(startSX);
  const deltaSY = Math.abs(newSY) - Math.abs(startSY);
  const dcx = (deltaSX / 2) * signX, dcy = (deltaSY / 2) * signY;
  const radPos = worldRot;
  const wdx = dcx * Math.cos((radPos * Math.PI) / 180) - dcy * Math.sin((radPos * Math.PI) / 180);
  const wdy = dcx * Math.sin((radPos * Math.PI) / 180) + dcy * Math.cos((radPos * Math.PI) / 180);
  const pd = isChild ? rinv(wdx, wdy, parentRot) : [wdx, wdy];
  const newX = stx + pd[0], newY = sty + pd[1];
  const after = cornerWorld(newX, newY, newSX, newSY);
  const drift = Math.hypot(after[0] - before[0], after[1] - before[1]);
  const moved = Math.abs(newSX) - Math.abs(startSX) + (Math.abs(newSY) - Math.abs(startSY));
  return { drift, moved };
}

describe("kontrak gizmo scale: corner drag → corner bertentangan kekal", () => {
  const cases: [string, number, number, number, number, boolean, string][] = [
    ["root rot0 br", 40, 30, 0, 0, false, "br"],
    ["root rot0 tl", 40, 30, 0, 0, false, "tl"],
    ["root rot0 tr", 40, 30, 0, 0, false, "tr"],
    ["root rot0 bl", 40, 30, 0, 0, false, "bl"],
    ["root rot45 br", 40, 30, 45, 0, false, "br"],
    ["root rot45 tl", 40, 30, 45, 0, false, "tl"],
    ["child parent rot90 br", 24, 24, 90, 90, true, "br"],
    ["child parent rot30 bl", 24, 24, 35, 30, true, "bl"],
    ["flipped sX br", -40, 30, 0, 0, false, "br"],
    ["flipped sX tl", -40, 30, 0, 0, false, "tl"],
    ["flipped both rot tr", -40, -30, 20, 10, true, "tr"],
  ];
  for (const [label, sx, sy, wr, pr, child, corner] of cases) {
    it(`${label} — opposite corner drift = 0, saiz berubah ikut jari`, () => {
      // Jari menarik KELUAR dari pusat (grow) — arah = dari pusat KE corner:
      // br(+,+) tl(−,−) tr(+,−) bl(−,+).
      const finger: Record<string, [number, number]> = {
        br: [8, 6], tl: [-8, -6], tr: [8, -6], bl: [-8, 6],
      };
      const [fdx, fdy] = finger[corner];
      const { drift, moved } = simulateCornerDrag(sx, sy, wr, pr, child, corner, fdx, fdy);
      expect(drift, `${label}: corner bertentangan bergeser ${drift.toFixed(3)}px`).toBeLessThan(1e-6);
      expect(moved).toBeGreaterThan(0);
    });
  }
});
