/**
 * TILEMAP (v1.6.1) — teras data, alat lukis, autotile, animasi & collision.
 * Tanpa DOM (boleh diuji terus dengan Vitest).
 *
 * Model (ikut Godot TileMapLayer + TileSet / Unity Tilemap + Tile Palette):
 *   - Objek jenis "tilemap" = SATU lapisan grid. Beberapa lapisan = beberapa
 *     objek (latar, tanah, hiasan) — tertib ikut Z seperti objek lain.
 *   - TILESET = satu imej yang dipotong grid (tileW × tileH px).
 *   - SEL dunia = cellW × cellH px (lalai sama dengan saiz petak).
 *   - transform (x, y) objek = BUCU KIRI-ATAS sel (0, 0). Sel boleh negatif.
 *
 * Pengekodan nilai sel (integer positif 30-bit, serasi 100% dengan v1.6.0):
 *   - bit 0..20  : baseId = ((baris << 10) | lajur) + 1 (0 = kosong)
 *   - bit 24     : TILE_FLIP_H (terbalik mendatar)
 *   - bit 25     : TILE_FLIP_V (terbalik menegak)
 *   - bit 26..27 : rot (0 = 0°, 1 = 90° CW, 2 = 180°, 3 = 270° CW)
 * Bila tiada terbalik/putar, nilai sel = baseId tulen (sama dengan v1.6.0).
 *
 * Simpanan: CHUNK 16×16 (`chunks["cx,cy"]` = 256 nombor). Hanya chunk yang
 * berubah disalin pada setiap suntingan; chunk jauh kekal rujukan sama.
 */

export const TILEMAP_CHUNK = 16;
const CHUNK_CELLS = TILEMAP_CHUNK * TILEMAP_CHUNK;
const MAX_COORD = 1023;

export const TILE_ID_MASK = 0x1fffff;
export const TILE_FLIP_H = 1 << 24;
export const TILE_FLIP_V = 1 << 25;
export const TILE_ROT_SHIFT = 26;
export const TILE_ROT_MASK = 3 << TILE_ROT_SHIFT;

/** Bentuk collision satu petak. Cerun dinamakan ikut arah NAIK (sebelum putar/flip). */
export type TileCollisionShape = "full" | "slope-up-right" | "slope-up-left";
export const TILE_COLLISION_CYCLE: (TileCollisionShape | null)[] = [null, "full", "slope-up-right", "slope-up-left"];

/** Corak berbilang petak yang disimpan (boleh dicap berulang kali). */
export interface TilePattern {
  id: string;
  name: string;
  width: number;
  height: number;
  /** Row-major (width * height), nilai sel berkod. 0 = langkau/kosong. */
  cells: number[];
}

/** Petak beranimasi — berkunci pada baseId bingkai pertama. */
export interface TileAnimation {
  /** Senarai baseId bingkai mengikut urutan (sekurang-kurangnya 2). */
  frames: number[];
  /** Kelajuan animasi (bingkai per saat, 1..60). */
  fps: number;
}

/** Corak berbilang petak beranimasi (v1.9.0) — urutan corak W×H + FPS. */
export interface TilePatternAnimation {
  id: string;
  name: string;
  width: number;
  height: number;
  /** Setiap elemen ialah tatasusunan sel (panjang width * height). */
  frames: number[][];
  fps: number;
}

/**
 * Autotile terrain (4-bit bitmask jiran kardinal: Atas=1, Kanan=2, Bawah=4, Kiri=8).
 * Cara paling pantas untuk dev: pilih blok 3×3 daripada tileset → semua 16
 * topeng jiran dipetakan automatik ke 9 petak bucu/tepi/tengah itu.
 */
export interface TileTerrain {
  id: string;
  name: string;
  /** Peta topeng 0..15 → baseId petak. */
  masks: Record<number, number>;
  /** Set baseId yang tergolong dalam terrain ini (jiran yang diiktiraf). */
  members: number[];
}

export interface TilemapData {
  /** URL imej tileset (sama konvensyen sprite.assetUrl). "" = belum dipilih. */
  assetUrl: string;
  /** Saiz satu petak dalam imej tileset (px). */
  tileW: number;
  tileH: number;
  /** Saiz satu sel di dunia (px). */
  cellW: number;
  cellH: number;
  /** "cx,cy" → 256 sel berkod (0 = kosong). */
  chunks: Record<string, number[]>;
  /** baseId petak (rentetan) → bentuk collision. Tiada entri = tembus. */
  collision: Record<string, TileCollisionShape>;
  /** Corak simpanan (tab Patterns). */
  patterns?: TilePattern[];
  /** Petak beranimasi: String(baseId) → TileAnimation. */
  animations?: Record<string, TileAnimation>;
  /** Corak beranimasi (v1.9.0): animasi daripada Patterns. */
  patternAnimations?: TilePatternAnimation[];
  /** Terrain autotile. */
  terrains?: TileTerrain[];
  /** Dinaikkan pada SETIAP perubahan petak/collision — kunci murah untuk
   *  fizik (bina semula badan) dan paparan. */
  rev: number;
}

export interface TileTransform {
  flipH: boolean;
  flipV: boolean;
  rot: 0 | 1 | 2 | 3;
}

export function createTilemapData(patch: Partial<TilemapData> = {}): TilemapData {
  return normalizeTilemapData({
    assetUrl: "",
    tileW: 32,
    tileH: 32,
    cellW: 32,
    cellH: 32,
    chunks: {},
    collision: {},
    patterns: [],
    animations: {},
    patternAnimations: [],
    terrains: [],
    rev: 0,
    ...patch,
  });
}

function posInt(v: unknown, fallback: number, min = 1, max = 1024): number {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

/** Sahkan data dari projek/pakej (medan hilang, nilai pelik) — tak pernah throw. */
export function normalizeTilemapData(raw: any): TilemapData {
  const r = raw && typeof raw === "object" ? raw : {};
  const tileW = posInt(r.tileW, 32);
  const tileH = posInt(r.tileH, 32);
  const chunks: Record<string, number[]> = {};
  if (r.chunks && typeof r.chunks === "object") {
    for (const key of Object.keys(r.chunks)) {
      const arr = r.chunks[key];
      if (!/^-?\d+,-?\d+$/.test(key) || !Array.isArray(arr) || arr.length !== CHUNK_CELLS) continue;
      chunks[key] = arr;
    }
  }
  const collision: Record<string, TileCollisionShape> = {};
  if (r.collision && typeof r.collision === "object") {
    for (const key of Object.keys(r.collision)) {
      const s = r.collision[key];
      if (s === "full" || s === "slope-up-right" || s === "slope-up-left") collision[key] = s;
    }
  }
  const patterns: TilePattern[] = [];
  if (Array.isArray(r.patterns)) {
    for (const p of r.patterns) {
      if (!p || typeof p !== "object") continue;
      const w = posInt(p.width, 0, 1, 64);
      const h = posInt(p.height, 0, 1, 64);
      if (!Array.isArray(p.cells) || p.cells.length !== w * h) continue;
      patterns.push({
        id: typeof p.id === "string" && p.id ? p.id : `pat_${patterns.length + 1}`,
        name: typeof p.name === "string" && p.name ? p.name : `Pattern ${patterns.length + 1}`,
        width: w,
        height: h,
        cells: p.cells.map((v: any) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.floor(Number(v)) : 0)),
      });
    }
  }
  const animations: Record<string, TileAnimation> = {};
  if (r.animations && typeof r.animations === "object") {
    for (const key of Object.keys(r.animations)) {
      const a = r.animations[key];
      if (!a || !Array.isArray(a.frames)) continue;
      const frames = a.frames.map((v: any) => tileBaseId(Number(v))).filter((v: number) => v > 0);
      if (frames.length >= 2) {
        animations[String(tileBaseId(Number(key)) || frames[0])] = {
          frames,
          fps: posInt(a.fps, 6, 1, 60),
        };
      }
    }
  }
  const patternAnimations: TilePatternAnimation[] = [];
  if (Array.isArray(r.patternAnimations)) {
    for (const pa of r.patternAnimations) {
      if (!pa || typeof pa !== "object" || !Array.isArray(pa.frames) || pa.frames.length < 2) continue;
      const w = posInt(pa.width, 0, 1, 64);
      const h = posInt(pa.height, 0, 1, 64);
      const frames: number[][] = [];
      for (const f of pa.frames) {
        if (!Array.isArray(f) || f.length !== w * h) continue;
        frames.push(f.map((v: any) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.floor(Number(v)) : 0)));
      }
      if (frames.length < 2) continue;
      patternAnimations.push({
        id: typeof pa.id === "string" && pa.id ? pa.id : `panim_${patternAnimations.length + 1}`,
        name: typeof pa.name === "string" && pa.name ? pa.name : `Anim ${patternAnimations.length + 1}`,
        width: w,
        height: h,
        frames,
        fps: posInt(pa.fps, 6, 1, 60),
      });
    }
  }
  const terrains: TileTerrain[] = [];
  if (Array.isArray(r.terrains)) {
    for (const t of r.terrains) {
      if (!t || typeof t !== "object" || !t.masks || typeof t.masks !== "object") continue;
      const masks: Record<number, number> = {};
      const memberSet = new Set<number>();
      for (let m = 0; m < 16; m++) {
        const id = tileBaseId(Number(t.masks[m]));
        if (id > 0) {
          masks[m] = id;
          memberSet.add(id);
        }
      }
      if (Array.isArray(t.members)) {
        for (const v of t.members) {
          const id = tileBaseId(Number(v));
          if (id > 0) memberSet.add(id);
        }
      }
      if (memberSet.size === 0) continue;
      terrains.push({
        id: typeof t.id === "string" && t.id ? t.id : `ter_${terrains.length + 1}`,
        name: typeof t.name === "string" && t.name ? t.name : `Terrain ${terrains.length + 1}`,
        masks,
        members: [...memberSet],
      });
    }
  }
  return {
    assetUrl: typeof r.assetUrl === "string" ? r.assetUrl : "",
    tileW,
    tileH,
    cellW: posInt(r.cellW, tileW, 1, 4096),
    cellH: posInt(r.cellH, tileH, 1, 4096),
    chunks,
    collision,
    patterns,
    animations,
    patternAnimations,
    terrains,
    rev: Number.isFinite(Number(r.rev)) ? Number(r.rev) : 0,
  };
}

// --- id petak & transform (flip / rotate) ---------------------------------

export function tileIdOf(col: number, row: number): number {
  const c = Math.min(MAX_COORD, Math.max(0, Math.floor(col)));
  const r = Math.min(MAX_COORD, Math.max(0, Math.floor(row)));
  return ((r << 10) | c) + 1;
}

export function tileBaseId(cell: number): number {
  return Number.isFinite(cell) && cell > 0 ? cell & TILE_ID_MASK : 0;
}

export function tileColRow(id: number): { col: number; row: number } | null {
  const base = tileBaseId(id);
  if (base <= 0) return null;
  const v = base - 1;
  return { col: v & MAX_COORD, row: v >> 10 };
}

export function tileTransform(cell: number): TileTransform {
  if (!Number.isFinite(cell) || cell <= 0) return { flipH: false, flipV: false, rot: 0 };
  return {
    flipH: (cell & TILE_FLIP_H) !== 0,
    flipV: (cell & TILE_FLIP_V) !== 0,
    rot: (((cell & TILE_ROT_MASK) >>> TILE_ROT_SHIFT) & 3) as 0 | 1 | 2 | 3,
  };
}

export function encodeTile(baseId: number, xform?: Partial<TileTransform>): number {
  const base = tileBaseId(baseId);
  if (base <= 0) return 0;
  let out = base;
  if (xform?.flipH) out |= TILE_FLIP_H;
  if (xform?.flipV) out |= TILE_FLIP_V;
  const rot = (((xform?.rot ?? 0) % 4) + 4) % 4;
  if (rot) out |= rot << TILE_ROT_SHIFT;
  return out;
}

/** Putar sel 90° ikut jam × deltaSteps. */
export function rotateTileCell(cell: number, deltaSteps = 1): number {
  const base = tileBaseId(cell);
  if (base <= 0) return 0;
  const t = tileTransform(cell);
  const rot = (((t.rot + deltaSteps) % 4) + 4) % 4 as 0 | 1 | 2 | 3;
  return encodeTile(base, { flipH: t.flipH, flipV: t.flipV, rot });
}

/** Terbalikkan sel secara mendatar (dalam ruang skrin — hormati putaran semasa). */
export function flipTileCellH(cell: number): number {
  const base = tileBaseId(cell);
  if (base <= 0) return 0;
  const t = tileTransform(cell);
  // Dalam susunan render rotate(rot) -> scale(flipH, flipV):
  // cermin skrin X (sebelum rotate) = flipH bila rot genap, flipV bila rot ganjil.
  return t.rot % 2 === 0
    ? encodeTile(base, { flipH: !t.flipH, flipV: t.flipV, rot: t.rot })
    : encodeTile(base, { flipH: t.flipH, flipV: !t.flipV, rot: t.rot });
}

/** Terbalikkan sel secara menegak (dalam ruang skrin). */
export function flipTileCellV(cell: number): number {
  const base = tileBaseId(cell);
  if (base <= 0) return 0;
  const t = tileTransform(cell);
  return t.rot % 2 === 0
    ? encodeTile(base, { flipH: t.flipH, flipV: !t.flipV, rot: t.rot })
    : encodeTile(base, { flipH: !t.flipH, flipV: t.flipV, rot: t.rot });
}

// --- akses sel ------------------------------------------------------------

function chunkCoord(cell: number): number {
  return Math.floor(cell / TILEMAP_CHUNK);
}
function inChunk(cell: number): number {
  return ((cell % TILEMAP_CHUNK) + TILEMAP_CHUNK) % TILEMAP_CHUNK;
}
export function chunkKey(cx: number, cy: number): string {
  return `${cx},${cy}`;
}

export function getTile(data: TilemapData, cellX: number, cellY: number): number {
  const arr = data.chunks[chunkKey(chunkCoord(cellX), chunkCoord(cellY))];
  return arr ? arr[inChunk(cellY) * TILEMAP_CHUNK + inChunk(cellX)] || 0 : 0;
}

/**
 * Set banyak sel sekali gus → TilemapData BAHARU (hanya chunk disentuh disalin).
 * Pulangkan data ASAL jika tiada apa berubah. id 0 = padam.
 */
export function setTiles(data: TilemapData, cells: { x: number; y: number; id: number }[]): TilemapData {
  let chunks: Record<string, number[]> | null = null;
  const copied = new Set<string>();
  for (const cell of cells) {
    const x = Math.floor(cell.x), y = Math.floor(cell.y);
    const id = cell.id > 0 ? Math.floor(cell.id) : 0;
    const key = chunkKey(chunkCoord(x), chunkCoord(y));
    const idx = inChunk(y) * TILEMAP_CHUNK + inChunk(x);
    const src: Record<string, number[]> = chunks || data.chunks;
    const cur = src[key];
    if ((cur ? cur[idx] || 0 : 0) === id) continue;
    if (!chunks) chunks = { ...data.chunks };
    if (!copied.has(key)) {
      chunks[key] = cur ? cur.slice() : new Array(CHUNK_CELLS).fill(0);
      copied.add(key);
    }
    chunks[key][idx] = id;
  }
  if (!chunks) return data;
  for (const key of copied) {
    if (chunks[key].every((v) => !v)) delete chunks[key];
  }
  return { ...data, chunks, rev: data.rev + 1 };
}

export function setTile(data: TilemapData, cellX: number, cellY: number, id: number): TilemapData {
  return setTiles(data, [{ x: cellX, y: cellY, id }]);
}

/** Isi segi empat sel (inklusif kedua-dua bucu). id 0 = padam. */
export function fillTileRect(data: TilemapData, x0: number, y0: number, x1: number, y1: number, id: number): TilemapData {
  const ax = Math.min(x0, x1), bx = Math.max(x0, x1);
  const ay = Math.min(y0, y1), by = Math.max(y0, y1);
  if ((bx - ax + 1) * (by - ay + 1) > 250000) return data;
  const cells: { x: number; y: number; id: number }[] = [];
  for (let y = ay; y <= by; y++) for (let x = ax; x <= bx; x++) cells.push({ x, y, id });
  return setTiles(data, cells);
}

/**
 * Isi segi empat dengan corak berbilang petak (berulang secara tiler).
 * Jika corak 1×1, setara dengan fillTileRect.
 */
export function fillPatternRect(
  data: TilemapData,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  stamp: { width: number; height: number; cells: number[] },
): TilemapData {
  const ax = Math.min(x0, x1), bx = Math.max(x0, x1);
  const ay = Math.min(y0, y1), by = Math.max(y0, y1);
  if ((bx - ax + 1) * (by - ay + 1) > 250000) return data;
  const w = Math.max(1, stamp.width), h = Math.max(1, stamp.height);
  const cells: { x: number; y: number; id: number }[] = [];
  for (let y = ay; y <= by; y++) {
    const py = (y - ay) % h;
    for (let x = ax; x <= bx; x++) {
      const id = stamp.cells[py * w + ((x - ax) % w)] || 0;
      if (id > 0) cells.push({ x, y, id });
    }
  }
  return setTiles(data, cells);
}

// --- corak (patterns) & cap berbilang petak -------------------------------

/** Bina cap segi empat daripada tileset (col0..col1, row0..row1 inklusif). */
export function createStampFromTileset(col0: number, row0: number, col1: number, row1: number): { width: number; height: number; cells: number[] } {
  const c0 = Math.min(col0, col1), c1 = Math.max(col0, col1);
  const r0 = Math.min(row0, row1), r1 = Math.max(row0, row1);
  const width = c1 - c0 + 1, height = r1 - r0 + 1;
  const cells: number[] = [];
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) cells.push(tileIdOf(c, r));
  }
  return { width, height, cells };
}

/** Putar / terbalikkan keseluruhan cap atau corak (susunan sel + setiap sel). */
export function transformStamp(
  stamp: { width: number; height: number; cells: number[] },
  xform: TileTransform,
): { width: number; height: number; cells: number[] } {
  let w = stamp.width, h = stamp.height;
  let cells = stamp.cells.slice();

  // 1. Putar 90° ikut jam × rot
  for (let step = 0; step < (xform.rot & 3); step++) {
    const nextW = h, nextH = w;
    const next = new Array<number>(nextW * nextH).fill(0);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const val = cells[y * w + x];
        const nx = h - 1 - y;
        const ny = x;
        next[ny * nextW + nx] = val ? rotateTileCell(val, 1) : 0;
      }
    }
    w = nextW; h = nextH; cells = next;
  }
  // 2. Flip H
  if (xform.flipH) {
    const next = new Array<number>(w * h).fill(0);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const val = cells[y * w + x];
        next[y * w + (w - 1 - x)] = val ? flipTileCellH(val) : 0;
      }
    }
    cells = next;
  }
  // 3. Flip V
  if (xform.flipV) {
    const next = new Array<number>(w * h).fill(0);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const val = cells[y * w + x];
        next[(h - 1 - y) * w + x] = val ? flipTileCellV(val) : 0;
      }
    }
    cells = next;
  }
  return { width: w, height: h, cells };
}

/** Cap corak pada (originX, originY) — bucu kiri-atas corak. Sel 0 dilangkau. */
export function stampPattern(
  data: TilemapData,
  originX: number,
  originY: number,
  stamp: { width: number; height: number; cells: number[] },
): TilemapData {
  const cells: { x: number; y: number; id: number }[] = [];
  for (let y = 0; y < stamp.height; y++) {
    for (let x = 0; x < stamp.width; x++) {
      const id = stamp.cells[y * stamp.width + x] || 0;
      if (id > 0) cells.push({ x: originX + x, y: originY + y, id });
    }
  }
  return setTiles(data, cells);
}

export function addTilePattern(data: TilemapData, pattern: Omit<TilePattern, "id"> & { id?: string }): TilemapData {
  const existing = data.patterns || [];
  const id = pattern.id || `pat_${Date.now().toString(36)}_${existing.length + 1}`;
  return {
    ...data,
    patterns: [...existing, { id, name: pattern.name || `Pattern ${existing.length + 1}`, width: pattern.width, height: pattern.height, cells: pattern.cells.slice() }],
  };
}

export function removeTilePattern(data: TilemapData, patternId: string): TilemapData {
  const existing = data.patterns || [];
  const next = existing.filter((p) => p.id !== patternId);
  return next.length === existing.length ? data : { ...data, patterns: next };
}

// --- isi baldi (bucket / flood fill) --------------------------------------

/**
 * Isi baldi (BFS 4-arah) bermula dari (startX, startY).
 * Menggantikan semua sel bersambung yang mempunyai nilai SAMA dengan sel mula.
 * Had keselamatan (`maxCells`, lalai 4096) + kotak sempadan untuk kawasan
 * kosong (supaya mengetik ruang kosong tak terhingga tidak membekukan enjin).
 * Menyokong cap berbilang petak / corak (berulang secara tiler) dan padam (id=0).
 */
export function floodFillTiles(
  data: TilemapData,
  startX: number,
  startY: number,
  fill: number | { width: number; height: number; cells: number[] },
  maxCells = 4096,
): TilemapData {
  const sx = Math.floor(startX), sy = Math.floor(startY);
  const target = getTile(data, sx, sy);
  const isStamp = typeof fill === "object";
  if (!isStamp && target === fill) return data;

  // Sempadan carian untuk sel kosong: sempadan peta + margin 2 sel, atau ±24 sekitar titik klik jika peta kosong.
  const bounds = tilemapCellBounds(data);
  const pad = 2;
  const minX = target === 0 ? (bounds ? Math.min(bounds.minX - pad, sx - 16) : sx - 16) : -1e9;
  const maxX = target === 0 ? (bounds ? Math.max(bounds.maxX + pad, sx + 16) : sx + 16) : 1e9;
  const minY = target === 0 ? (bounds ? Math.min(bounds.minY - pad, sy - 16) : sy - 16) : -1e9;
  const maxY = target === 0 ? (bounds ? Math.max(bounds.maxY + pad, sy + 16) : sy + 16) : 1e9;

  const visited = new Set<string>();
  const queueX: number[] = [sx];
  const queueY: number[] = [sy];
  visited.add(`${sx},${sy}`);
  const out: { x: number; y: number; id: number }[] = [];

  for (let head = 0; head < queueX.length && out.length < maxCells; head++) {
    const x = queueX[head], y = queueY[head];
    let id: number;
    if (isStamp) {
      const w = Math.max(1, fill.width), h = Math.max(1, fill.height);
      const px = (((x - sx) % w) + w) % w;
      const py = (((y - sy) % h) + h) % h;
      id = fill.cells[py * w + px] || 0;
    } else {
      id = fill;
    }
    out.push({ x, y, id });
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let d = 0; d < 4; d++) {
      const nx = x + dirs[d][0], ny = y + dirs[d][1];
      if (nx < minX || nx > maxX || ny < minY || ny > maxY) continue;
      const k = `${nx},${ny}`;
      if (visited.has(k)) continue;
      if (getTile(data, nx, ny) !== target) continue;
      visited.add(k);
      queueX.push(nx);
      queueY.push(ny);
    }
  }
  return setTiles(data, out);
}

// --- animasi petak (animated tiles) ---------------------------------------

export function setTileAnimation(data: TilemapData, frames: number[], fps = 6): TilemapData {
  const clean = frames.map((f) => tileBaseId(f)).filter((f) => f > 0);
  if (clean.length < 2) return data;
  const animations = { ...(data.animations || {}) };
  animations[String(clean[0])] = { frames: clean, fps: posInt(fps, 6, 1, 60) };
  return { ...data, animations, rev: data.rev + 1 };
}

export function removeTileAnimation(data: TilemapData, baseId: number): TilemapData {
  const key = String(tileBaseId(baseId));
  if (!data.animations || !data.animations[key]) return data;
  const animations = { ...data.animations };
  delete animations[key];
  return { ...data, animations, rev: data.rev + 1 };
}

/**
 * Tambah animasi berasaskan Corak (Patterns) — setiap kedudukan sel (x, y)
 * disegerakkan ke `data.animations` pada FPS yang sama supaya cap bingkai
 * pertama beranimasi serentak di Editor, Debug Run, Play, dan Export/APK!
 */
export function addPatternAnimation(
  data: TilemapData,
  input: Omit<TilePatternAnimation, "id"> & { id?: string },
): TilemapData {
  if (!input.frames || input.frames.length < 2) return data;
  const w = Math.max(1, input.width);
  const h = Math.max(1, input.height);
  const fps = posInt(input.fps, 6, 1, 60);
  const existing = data.patternAnimations || [];
  const id = input.id || `panim_${Date.now().toString(36)}_${existing.length + 1}`;
  const entry: TilePatternAnimation = {
    id,
    name: input.name || `Pattern Anim ${existing.length + 1}`,
    width: w,
    height: h,
    frames: input.frames.map((f) => f.slice(0, w * h)),
    fps,
  };
  const animations = { ...(data.animations || {}) };
  const f0 = entry.frames[0]!;
  for (let i = 0; i < w * h; i++) {
    const base0 = tileBaseId(f0[i] || 0);
    if (!base0) continue;
    const seq = entry.frames.map((f) => tileBaseId(f[i] || 0) || base0);
    if (seq.some((v) => v !== base0)) {
      animations[String(base0)] = { frames: seq, fps };
    }
  }
  return {
    ...data,
    animations,
    patternAnimations: [...existing, entry],
    rev: data.rev + 1,
  };
}

export function removePatternAnimation(data: TilemapData, animId: string): TilemapData {
  const existing = data.patternAnimations || [];
  const target = existing.find((p) => p.id === animId);
  if (!target) return data;
  const nextList = existing.filter((p) => p.id !== animId);
  const animations = { ...(data.animations || {}) };
  const f0 = target.frames[0] || [];
  for (const cell of f0) {
    const k = String(tileBaseId(cell));
    if (k !== "0") delete animations[k];
  }
  return { ...data, animations, patternAnimations: nextList, rev: data.rev + 1 };
}

/** Pulangkan baseId bingkai aktif pada `timeMs` untuk satu sel. */
export function resolveAnimatedTileBase(data: TilemapData, baseId: number, timeMs: number): number {
  const anim = data.animations?.[String(baseId)];
  if (!anim || anim.frames.length < 2) return baseId;
  const idx = Math.floor((Math.max(0, timeMs) / 1000) * anim.fps) % anim.frames.length;
  return anim.frames[idx] || baseId;
}

// --- autotile (terrain 3×3 / 4-bit bitmask) -------------------------------

/**
 * Bina terrain autotile daripada blok 3×3 dalam tileset (bucu kiri-atas =
 * (col, row)). Memetakan semua 16 topeng jiran kardinal (Atas=1, Kanan=2,
 * Bawah=4, Kiri=8) kepada 9 petak bucu/tepi/tengah secara automatik.
 */
export function createTerrainFrom3x3(col: number, row: number, name?: string): TileTerrain {
  const TL = tileIdOf(col, row);
  const T  = tileIdOf(col + 1, row);
  const TR = tileIdOf(col + 2, row);
  const L  = tileIdOf(col, row + 1);
  const C  = tileIdOf(col + 1, row + 1);
  const R  = tileIdOf(col + 2, row + 1);
  const BL = tileIdOf(col, row + 2);
  const B  = tileIdOf(col + 1, row + 2);
  const BR = tileIdOf(col + 2, row + 2);
  // Bit jiran: 1=Atas, 2=Kanan, 4=Bawah, 8=Kiri
  const masks: Record<number, number> = {};
  for (let m = 0; m < 16; m++) {
    const up = (m & 1) !== 0;
    const right = (m & 2) !== 0;
    const down = (m & 4) !== 0;
    const left = (m & 8) !== 0;
    // Pilih baris (atas / tengah / bawah) & lajur (kiri / tengah / kanan):
    // untuk jalur 1 sel (tiada atas & tiada bawah) guna baris atas;
    // untuk tiang 1 sel (tiada kiri & tiada kanan) guna lajur tengah.
    const rowIdx = !up ? 0 : !down ? 2 : 1;
    const colIdx = !left && right ? 0 : !right && left ? 2 : 1;
    const grid = [
      [TL, T, TR],
      [L,  C, R],
      [BL, B, BR],
    ];
    masks[m] = grid[rowIdx][colIdx];
  }
  return {
    id: `ter_${Date.now().toString(36)}_${col}_${row}`,
    name: name || `Terrain (${col},${row})`,
    masks,
    members: [TL, T, TR, L, C, R, BL, B, BR],
  };
}

export function addTileTerrain(data: TilemapData, terrain: TileTerrain): TilemapData {
  return { ...data, terrains: [...(data.terrains || []), terrain] };
}

export function removeTileTerrain(data: TilemapData, terrainId: string): TilemapData {
  const existing = data.terrains || [];
  const next = existing.filter((t) => t.id !== terrainId);
  return next.length === existing.length ? data : { ...data, terrains: next };
}

/** Kira semula petak autotile untuk satu set sel + jiran kardinalnya. */
function recomputeTerrainAround(data: TilemapData, terrain: TileTerrain, coords: { x: number; y: number }[], presentSet: Set<string>, removeSet?: Set<string>): TilemapData {
  const memberSet = new Set(terrain.members);
  const isMember = (x: number, y: number): boolean => {
    const k = `${x},${y}`;
    if (removeSet?.has(k)) return false;
    if (presentSet.has(k)) return true;
    return memberSet.has(tileBaseId(getTile(data, x, y)));
  };
  const affected = new Map<string, { x: number; y: number }>();
  for (const c of coords) {
    const x = Math.floor(c.x), y = Math.floor(c.y);
    for (const [dx, dy] of [[0, 0], [0, -1], [1, 0], [0, 1], [-1, 0]]) {
      const nx = x + dx, ny = y + dy;
      affected.set(`${nx},${ny}`, { x: nx, y: ny });
    }
  }
  const updates: { x: number; y: number; id: number }[] = [];
  for (const [k, c] of affected) {
    if (removeSet?.has(k)) {
      updates.push({ x: c.x, y: c.y, id: 0 });
      continue;
    }
    if (!isMember(c.x, c.y)) continue;
    let mask = 0;
    if (isMember(c.x, c.y - 1)) mask |= 1;
    if (isMember(c.x + 1, c.y)) mask |= 2;
    if (isMember(c.x, c.y + 1)) mask |= 4;
    if (isMember(c.x - 1, c.y)) mask |= 8;
    const id = terrain.masks[mask] || terrain.members[0] || 0;
    if (id > 0) updates.push({ x: c.x, y: c.y, id });
  }
  return setTiles(data, updates);
}

/** Lukis sel menggunakan terrain autotile — semua bucu & jiran dikemas kini automatik. */
export function paintAutotile(data: TilemapData, terrain: TileTerrain, coords: { x: number; y: number }[]): TilemapData {
  if (coords.length === 0) return data;
  const present = new Set(coords.map((c) => `${Math.floor(c.x)},${Math.floor(c.y)}`));
  return recomputeTerrainAround(data, terrain, coords, present);
}

/** Padam sel dan kemas kini jiran terrain mana-mana yang bersebelahan. */
export function eraseAutotile(data: TilemapData, coords: { x: number; y: number }[]): TilemapData {
  if (coords.length === 0) return data;
  const terrains = data.terrains || [];
  const removeSet = new Set(coords.map((c) => `${Math.floor(c.x)},${Math.floor(c.y)}`));
  let next = setTiles(data, coords.map((c) => ({ x: c.x, y: c.y, id: 0 })));
  if (terrains.length === 0) return next;
  const empty = new Set<string>();
  for (const terrain of terrains) {
    next = recomputeTerrainAround(next, terrain, coords, empty, removeSet);
  }
  return next;
}

// --- collision petak ------------------------------------------------------

export function setTileCollision(data: TilemapData, tileId: number, shape: TileCollisionShape | null): TilemapData {
  const key = String(tileBaseId(tileId));
  if (key === "0") return data;
  if ((data.collision[key] || null) === shape) return data;
  const collision = { ...data.collision };
  if (shape) collision[key] = shape; else delete collision[key];
  return { ...data, collision, rev: data.rev + 1 };
}

/** Bentuk seterusnya bila dev mengetik petak dalam mod Collision. */
export function nextTileCollision(current: TileCollisionShape | null | undefined): TileCollisionShape | null {
  const i = TILE_COLLISION_CYCLE.indexOf(current ?? null);
  return TILE_COLLISION_CYCLE[(i + 1) % TILE_COLLISION_CYCLE.length];
}

export function countTiles(data: TilemapData): number {
  let n = 0;
  for (const key of Object.keys(data.chunks)) {
    const arr = data.chunks[key];
    for (let i = 0; i < arr.length; i++) if (arr[i]) n++;
  }
  return n;
}

/** Sempadan sel yang berisi (inklusif), atau null bila peta kosong. */
export function tilemapCellBounds(data: TilemapData): { minX: number; minY: number; maxX: number; maxY: number } | null {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const key of Object.keys(data.chunks)) {
    const comma = key.indexOf(",");
    const cx = parseInt(key.slice(0, comma), 10);
    const cy = parseInt(key.slice(comma + 1), 10);
    const baseX = cx * TILEMAP_CHUNK;
    const baseY = cy * TILEMAP_CHUNK;
    const arr = data.chunks[key];
    for (let i = 0; i < arr.length; i++) {
      if (!arr[i]) continue;
      const x = baseX + (i & 15);
      const y = baseY + (i >>> 4);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  return Number.isFinite(minX) ? { minX, minY, maxX, maxY } : null;
}

/** Kedudukan lokal (px relatif asalan tilemap, sebelum putaran) → sel. */
export function localToCell(data: TilemapData, localX: number, localY: number): { x: number; y: number } {
  return { x: Math.floor(localX / data.cellW), y: Math.floor(localY / data.cellH) };
}

/**
 * Kedudukan DUNIA → sel, mengambil kira asalan + putaran objek (darjah, ikut jam).
 */
export function worldToCell(data: TilemapData, originX: number, originY: number, rotDeg: number, worldX: number, worldY: number): { x: number; y: number } {
  const dx = worldX - originX, dy = worldY - originY;
  const rad = (-(rotDeg || 0) * Math.PI) / 180;
  const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
  const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
  return localToCell(data, lx, ly);
}

// --- collision (optimum + cache + sokong cerun berputar/terbalik) ---------

export interface TilemapCollisionShapes {
  /** Segi empat (px lokal, bucu kiri-atas + saiz) — sel penuh yang DIGABUNG. */
  rects: { x: number; y: number; w: number; h: number }[];
  /** Segi tiga cerun (px lokal, 3 bucu dalam tertib positif). */
  triangles: { x: number; y: number }[][];
}

/** Ubah titik unit (0..1, 0..1) dalam sel ikut flip/rot sel (sepadan render). */
function transformUnitPoint(u: number, v: number, t: TileTransform): { u: number; v: number } {
  // Urutan render: scale(flipH, flipV) dalam ruang imej → rotate(rot * 90° CW) di pusat (0.5, 0.5).
  let x = u - 0.5;
  let y = v - 0.5;
  if (t.flipH) x = -x;
  if (t.flipV) y = -y;
  for (let i = 0; i < t.rot; i++) {
    const nx = -y;
    const ny = x;
    x = nx; y = ny;
  }
  return { u: x + 0.5, v: y + 0.5 };
}

/**
 * Bina segi empat tergabung (horizontal-first) dalam unit sel.
 * Menggunakan kunci integer `x0 * 1048576 + x1` (bukan rentetan) → cepat
 * walaupun untuk 10,000+ sel.
 */
function mergeRowsToRects(rows: Map<number, number[]>, cellW: number, cellH: number): { x: number; y: number; w: number; h: number }[] {
  const rects: { x: number; y: number; w: number; h: number }[] = [];
  type Run = { x0: number; x1: number; y0: number; y1: number };
  let open = new Map<number, Run>();
  const ys = [...rows.keys()].sort((a, b) => a - b);
  let prevY: number | null = null;
  const flush = (run: Run) => rects.push({
    x: run.x0 * cellW,
    y: run.y0 * cellH,
    w: (run.x1 - run.x0 + 1) * cellW,
    h: (run.y1 - run.y0 + 1) * cellH,
  });
  for (let yi = 0; yi < ys.length; yi++) {
    const y = ys[yi];
    const xs = rows.get(y)!;
    xs.sort((a, b) => a - b);
    const next = new Map<number, Run>();
    let i = 0;
    const n = xs.length;
    while (i < n) {
      let j = i;
      while (j + 1 < n && xs[j + 1] === xs[j] + 1) j++;
      const x0 = xs[i], x1 = xs[j];
      // Kunci integer unik bagi pasangan (x0, x1) dalam ±500,000
      const k = (x0 + 524288) * 1048576 + (x1 + 524288);
      const above = prevY !== null && y === prevY + 1 ? open.get(k) : undefined;
      if (above) {
        above.y1 = y;
        next.set(k, above);
        open.delete(k);
      } else {
        next.set(k, { x0, x1, y0: y, y1: y });
      }
      i = j + 1;
    }
    for (const run of open.values()) flush(run);
    open = next;
    prevY = y;
  }
  for (const run of open.values()) flush(run);
  return rects;
}

/**
 * Bentuk collision untuk fizik.
 *  - Sel "penuh" digabung secara greedy → lantai 200 sel = 1 segi empat,
 *    tiada sambungan dalaman ("ghost collision").
 *  - Cerun menyokong flip H/V & putaran 90°/180°/270° (boleh jadi cerun
 *    lantai atau siling), dengan tertib bucu sentiasa cembung & sah.
 */
export function buildTilemapCollision(data: TilemapData): TilemapCollisionShapes {
  const triangles: TilemapCollisionShapes["triangles"] = [];
  const coll = data.collision;
  if (!coll || Object.keys(coll).length === 0) return { rects: [], triangles };

  // Peta integer pantas: baseId → kod (1=full, 2=up-right, 3=up-left)
  const shapeCode = new Map<number, number>();
  for (const key of Object.keys(coll)) {
    const id = tileBaseId(Number(key));
    if (!id) continue;
    const s = coll[key];
    shapeCode.set(id, s === "full" ? 1 : s === "slope-up-right" ? 2 : 3);
  }
  if (shapeCode.size === 0) return { rects: [], triangles };

  const rows = new Map<number, number[]>();
  const cw = data.cellW, ch = data.cellH;
  for (const key of Object.keys(data.chunks)) {
    const comma = key.indexOf(",");
    const baseX = parseInt(key.slice(0, comma), 10) * TILEMAP_CHUNK;
    const baseY = parseInt(key.slice(comma + 1), 10) * TILEMAP_CHUNK;
    const arr = data.chunks[key];
    for (let i = 0; i < arr.length; i++) {
      const cell = arr[i];
      if (!cell) continue;
      const code = shapeCode.get(cell & TILE_ID_MASK);
      if (!code) continue;
      const x = baseX + (i & 15);
      const y = baseY + (i >>> 4);
      if (code === 1) {
        let row = rows.get(y);
        if (!row) { row = []; rows.set(y, row); }
        row.push(x);
      } else {
        const l = x * cw, t = y * ch;
        const unitPts = code === 2
          ? [[0, 1], [1, 0], [1, 1]] // slope-up-right ◢
          : [[0, 0], [1, 1], [0, 1]]; // slope-up-left ◣
        const xf = cell > TILE_ID_MASK ? tileTransform(cell) : null;
        const pts = unitPts.map(([u, v]) => {
          const p = xf ? transformUnitPoint(u, v, xf) : { u, v };
          return { x: l + p.u * cw, y: t + p.v * ch };
        });
        // Pastikan luas bertanda positif (tertib seragam walaupun di-flip)
        const cross = (pts[1].x - pts[0].x) * (pts[2].y - pts[0].y) - (pts[1].y - pts[0].y) * (pts[2].x - pts[0].x);
        if (cross < 0) { const tmp = pts[1]; pts[1] = pts[2]; pts[2] = tmp; }
        triangles.push(pts);
      }
    }
  }

  return { rects: rows.size > 0 ? mergeRowsToRects(rows, cw, ch) : [], triangles };
}

/** Cache WeakMap per (TilemapData, rev): fizik + debug outline kongsi SATU
 *  pengiraan tanpa imbas ulang setiap frame. */
const collisionCache = new WeakMap<object, { rev: number; shapes: TilemapCollisionShapes; hasCollision: boolean }>();

export function getTilemapCollisionCached(data: TilemapData | null | undefined): { shapes: TilemapCollisionShapes; hasCollision: boolean } {
  if (!data || typeof data !== "object") return { shapes: { rects: [], triangles: [] }, hasCollision: false };
  const rev = Number(data.rev || 0);
  const hit = collisionCache.get(data);
  if (hit && hit.rev === rev) return { shapes: hit.shapes, hasCollision: hit.hasCollision };
  const shapes = buildTilemapCollision(data);
  const hasCollision = shapes.rects.length > 0 || shapes.triangles.length > 0;
  collisionCache.set(data, { rev, shapes, hasCollision });
  return { shapes, hasCollision };
}

/** true bila tilemap ada sekurang-kurangnya satu sel ber-collision (bercache). */
export function tilemapHasCollision(data: TilemapData | null | undefined): boolean {
  return getTilemapCollisionCached(data).hasCollision;
}
