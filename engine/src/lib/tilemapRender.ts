/**
 * TILEMAP — paparan DOM optimum (v1.6.1). SATU pelukis untuk editor, Debug
 * Run dan export runtime (APK/web) supaya rupa sama di semua tempat.
 *
 * PENGOPTIMUMAN MEMORI & RENDER:
 *  1. Viewport culling — bila `viewport` (koordinat lokal tilemap) diberi,
 *     HANYA chunk 16×16 yang masuk skrin (+ margin 1 chunk) dilekatkan ke DOM
 *     dan dilukis. Chunk luar skrin ditanggalkan daripada DOM.
 *  2. Cache LRU terhad (MAX_CACHED_CHUNKS = 36) + kitar semula kanvas —
 *     peta gergasi (cth. 500×500 petak) TIDAK lagi menyimpan ratusan kanvas
 *     dalam memori telefon. Bila chunk digugurkan, `canvas.width = 0`
 *     melepaskan memori GPU serta-merta.
 *  3. Animasi petak — `tick(timeMs)` menjejak kunci bingkai aktif dan hanya
 *     melukis semula chunk KELIHATAN yang mengandungi petak beranimasi,
 *     HANYA pada frame di mana bingkai animasi benar-benar bertukar.
 *  4. Laluan pantas tanpa `ctx.save/restore` untuk petak biasa; transformasi
 *     putar 90° / terbalik H / V hanya diaktifkan pada sel yang bertanda.
 */
import {
  TILEMAP_CHUNK,
  TILE_ID_MASK,
  tileColRow,
  tileTransform,
  resolveAnimatedTileBase,
  type TilemapData,
} from "./tilemap";

export interface TilemapViewport {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

const MAX_CACHED_CHUNKS = 36;
const MAX_POOL = 12;

type ImageEntry = { img: HTMLImageElement; loaded: boolean; failed: boolean; waiters: Set<() => void> };
const imageCache = new Map<string, ImageEntry>();

function getImage(url: string, onReady: () => void): ImageEntry | null {
  if (!url || typeof Image === "undefined") return null;
  let entry = imageCache.get(url);
  if (!entry) {
    const img = new Image();
    const created: ImageEntry = { img, loaded: false, failed: false, waiters: new Set() };
    img.onload = () => { created.loaded = true; created.waiters.forEach((fn) => fn()); created.waiters.clear(); };
    img.onerror = () => { created.failed = true; created.waiters.clear(); };
    img.src = url;
    imageCache.set(url, created);
    entry = created;
  }
  if (!entry.loaded && !entry.failed) entry.waiters.add(onReady);
  return entry;
}

interface ChunkCanvas {
  canvas: HTMLCanvasElement;
  drawn: number[] | null;
  styleKey: string;
  animKey: string;
  hasAnim: boolean;
  mounted: boolean;
  lastUsed: number;
}

export function tilemapHasAnimations(data: TilemapData | null | undefined): boolean {
  return !!(data && data.animations && Object.keys(data.animations).length > 0);
}

/** Kira kotak sempadan lokal (px) daripada kotak dunia + asalan/putaran objek. */
export function worldRectToTilemapViewport(
  worldMinX: number,
  worldMinY: number,
  worldMaxX: number,
  worldMaxY: number,
  originX: number,
  originY: number,
  rotDeg = 0,
): TilemapViewport {
  if (!rotDeg) {
    return {
      minX: worldMinX - originX,
      minY: worldMinY - originY,
      maxX: worldMaxX - originX,
      maxY: worldMaxY - originY,
    };
  }
  const rad = (-rotDeg * Math.PI) / 180;
  const c = Math.cos(rad), s = Math.sin(rad);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const corners = [
    [worldMinX - originX, worldMinY - originY],
    [worldMaxX - originX, worldMinY - originY],
    [worldMaxX - originX, worldMaxY - originY],
    [worldMinX - originX, worldMaxY - originY],
  ];
  for (const [dx, dy] of corners) {
    const lx = dx * c - dy * s;
    const ly = dx * s + dy * c;
    if (lx < minX) minX = lx;
    if (lx > maxX) maxX = lx;
    if (ly < minY) minY = ly;
    if (ly > maxY) maxY = ly;
  }
  return { minX, minY, maxX, maxY };
}

export class TilemapDomRenderer {
  readonly el: HTMLDivElement;
  private chunks = new Map<string, ChunkCanvas>();
  private pool: HTMLCanvasElement[] = [];
  private last: TilemapData | null = null;
  private lastViewport: TilemapViewport | null = null;
  private lastTimeMs = 0;
  private lastAnimKey = "";
  private useSeq = 0;
  private destroyed = false;
  private readonly onImageReady = () => { if (!this.destroyed && this.last) this.update(this.last, this.lastViewport, true); };

  constructor(doc: Document = document) {
    this.el = doc.createElement("div");
    this.el.setAttribute("data-tilemap", "");
    const st = this.el.style;
    st.position = "absolute";
    st.left = "50%";
    st.top = "50%";
    st.width = "0";
    st.height = "0";
    st.pointerEvents = "none";
  }

  /** Bilangan kanvas yang sedang disimpan dalam cache (untuk ujian/diagnostik). */
  get cachedChunkCount(): number {
    return this.chunks.size;
  }

  /** Bilangan kanvas yang sedang dilekat dalam DOM (dalam viewport). */
  get mountedChunkCount(): number {
    let n = 0;
    for (const cc of this.chunks.values()) if (cc.mounted) n++;
    return n;
  }

  private allocCanvas(): HTMLCanvasElement {
    const recycled = this.pool.pop();
    if (recycled) return recycled;
    const canvas = this.el.ownerDocument.createElement("canvas");
    canvas.style.position = "absolute";
    canvas.style.pointerEvents = "none";
    canvas.style.imageRendering = "pixelated";
    return canvas;
  }

  private releaseCanvas(canvas: HTMLCanvasElement) {
    canvas.remove();
    // Lepaskan backing store GPU serta-merta (penting di telefon).
    canvas.width = 0;
    canvas.height = 0;
    if (this.pool.length < MAX_POOL) this.pool.push(canvas);
  }

  private computeAnimKey(data: TilemapData, timeMs: number): string {
    const anims = data.animations;
    if (!anims) return "";
    const keys = Object.keys(anims);
    if (keys.length === 0) return "";
    let out = "";
    for (let i = 0; i < keys.length; i++) {
      const a = anims[keys[i]];
      if (!a || a.frames.length < 2) continue;
      const idx = Math.floor((Math.max(0, timeMs) / 1000) * a.fps) % a.frames.length;
      out += (i ? "," : "") + idx;
    }
    return out;
  }

  private drawChunk(
    cc: ChunkCanvas,
    key: string,
    arr: number[],
    data: TilemapData,
    img: HTMLImageElement | null,
    styleKey: string,
    animKey: string,
    timeMs: number,
  ) {
    const chunkW = TILEMAP_CHUNK * data.cellW;
    const chunkH = TILEMAP_CHUNK * data.cellH;
    const comma = key.indexOf(",");
    const cx = parseInt(key.slice(0, comma), 10);
    const cy = parseInt(key.slice(comma + 1), 10);
    const canvas = cc.canvas;
    if (canvas.width !== chunkW) canvas.width = chunkW;
    if (canvas.height !== chunkH) canvas.height = chunkH;
    canvas.style.left = `${cx * chunkW}px`;
    canvas.style.top = `${cy * chunkH}px`;
    canvas.style.width = `${chunkW}px`;
    canvas.style.height = `${chunkH}px`;
    const ctx = canvas.getContext("2d");
    let hasAnim = false;
    const anims = data.animations;
    const hasAnyAnim = !!(anims && Object.keys(anims).length > 0);
    if (ctx) {
      ctx.clearRect(0, 0, chunkW, chunkH);
      ctx.imageSmoothingEnabled = false;
      const cw = data.cellW, ch = data.cellH, tw = data.tileW, th = data.tileH;
      for (let i = 0; i < arr.length; i++) {
        const cell = arr[i];
        if (!cell) continue;
        const dx = (i & 15) * cw;
        const dy = (i >>> 4) * ch;
        let baseId = cell & TILE_ID_MASK;
        if (hasAnyAnim && anims![String(baseId)]) {
          hasAnim = true;
          baseId = resolveAnimatedTileBase(data, baseId, timeMs);
        }
        const cr = tileColRow(baseId);
        if (img && cr) {
          const sx = cr.col * tw, sy = cr.row * th;
          if (sx + tw <= img.naturalWidth && sy + th <= img.naturalHeight) {
            if (cell <= TILE_ID_MASK) {
              ctx.drawImage(img, sx, sy, tw, th, dx, dy, cw, ch);
            } else {
              const xf = tileTransform(cell);
              ctx.save();
              ctx.translate(dx + cw / 2, dy + ch / 2);
              if (xf.rot) ctx.rotate((xf.rot * Math.PI) / 2);
              if (xf.flipH || xf.flipV) ctx.scale(xf.flipH ? -1 : 1, xf.flipV ? -1 : 1);
              ctx.drawImage(img, sx, sy, tw, th, -cw / 2, -ch / 2, cw, ch);
              ctx.restore();
            }
            continue;
          }
        }
        // Imej belum dimuat / petak di luar imej → petak pengganti.
        ctx.fillStyle = "rgba(160,160,170,0.35)";
        ctx.fillRect(dx, dy, cw, ch);
        ctx.strokeStyle = "rgba(255,255,255,0.35)";
        ctx.strokeRect(dx + 0.5, dy + 0.5, cw - 1, ch - 1);
      }
    }
    cc.drawn = arr;
    cc.styleKey = styleKey;
    cc.animKey = animKey;
    cc.hasAnim = hasAnim;
  }

  /** Segerakkan kanvas dengan data + viewport pilihan. Murah bila tiada apa berubah. */
  update(data: TilemapData, viewport?: TilemapViewport | null, force = false): void {
    if (this.destroyed) return;
    this.last = data;
    this.lastViewport = viewport || null;
    const entry = getImage(data.assetUrl, this.onImageReady);
    const img = entry && entry.loaded ? entry.img : null;
    const styleKey = `${data.assetUrl.length}:${data.assetUrl.slice(-24)}|${data.tileW}x${data.tileH}|${data.cellW}x${data.cellH}|${img ? 1 : 0}`;
    const animKey = this.computeAnimKey(data, this.lastTimeMs);
    this.lastAnimKey = animKey;
    const chunkW = TILEMAP_CHUNK * data.cellW;
    const chunkH = TILEMAP_CHUNK * data.cellH;

    // Sempadan chunk kelihatan (+ margin 1 chunk supaya kamera bergerak mulus)
    let minCx = -Infinity, maxCx = Infinity, minCy = -Infinity, maxCy = Infinity;
    if (viewport) {
      minCx = Math.floor(viewport.minX / chunkW) - 1;
      maxCx = Math.floor(viewport.maxX / chunkW) + 1;
      minCy = Math.floor(viewport.minY / chunkH) - 1;
      maxCy = Math.floor(viewport.maxY / chunkH) + 1;
    }

    // 1. Buang chunk yang dipadam daripada data
    for (const [key, cc] of this.chunks) {
      if (!data.chunks[key]) {
        this.releaseCanvas(cc.canvas);
        this.chunks.delete(key);
      }
    }

    // 2. Lekat & lukis chunk yang kelihatan; tanggalkan chunk luar viewport
    const dataKeys = Object.keys(data.chunks);
    const visibleKeys = new Set<string>();
    for (let i = 0; i < dataKeys.length; i++) {
      const key = dataKeys[i];
      const comma = key.indexOf(",");
      const cx = parseInt(key.slice(0, comma), 10);
      const cy = parseInt(key.slice(comma + 1), 10);
      const inView = cx >= minCx && cx <= maxCx && cy >= minCy && cy <= maxCy;
      if (!inView) {
        const existing = this.chunks.get(key);
        if (existing && existing.mounted) {
          existing.canvas.remove();
          existing.mounted = false;
        }
        continue;
      }
      visibleKeys.add(key);
      const arr = data.chunks[key];
      let cc = this.chunks.get(key);
      if (!cc) {
        cc = {
          canvas: this.allocCanvas(),
          drawn: null,
          styleKey: "",
          animKey: "",
          hasAnim: false,
          mounted: false,
          lastUsed: ++this.useSeq,
        };
        this.chunks.set(key, cc);
      } else {
        cc.lastUsed = ++this.useSeq;
      }
      if (!cc.mounted) {
        this.el.appendChild(cc.canvas);
        cc.mounted = true;
      }
      const needsDraw = force || cc.drawn !== arr || cc.styleKey !== styleKey || (cc.hasAnim && cc.animKey !== animKey);
      if (needsDraw) {
        this.drawChunk(cc, key, arr, data, img, styleKey, animKey, this.lastTimeMs);
      }
    }

    // 3. Had LRU: jika cache melebihi MAX_CACHED_CHUNKS, gugurkan chunk luar skrin paling lama.
    if (this.chunks.size > MAX_CACHED_CHUNKS) {
      const evictable: [string, ChunkCanvas][] = [];
      for (const pair of this.chunks) {
        if (!visibleKeys.has(pair[0])) evictable.push(pair);
      }
      evictable.sort((a, b) => a[1].lastUsed - b[1].lastUsed);
      let excess = this.chunks.size - MAX_CACHED_CHUNKS;
      for (let i = 0; i < evictable.length && excess > 0; i++) {
        const [k, cc] = evictable[i];
        this.releaseCanvas(cc.canvas);
        this.chunks.delete(k);
        excess--;
      }
    }
  }

  /**
   * Maju animasi petak pada `timeMs`. Sifar kos bila tiada animasi atau
   * bingkai tidak bertukar sejak lukisan terakhir.
   */
  tick(timeMs: number): void {
    if (this.destroyed || !this.last) return;
    this.lastTimeMs = timeMs;
    const animKey = this.computeAnimKey(this.last, timeMs);
    if (!animKey || animKey === this.lastAnimKey) return;
    this.lastAnimKey = animKey;
    const data = this.last;
    const entry = getImage(data.assetUrl, this.onImageReady);
    const img = entry && entry.loaded ? entry.img : null;
    const styleKey = `${data.assetUrl.length}:${data.assetUrl.slice(-24)}|${data.tileW}x${data.tileH}|${data.cellW}x${data.cellH}|${img ? 1 : 0}`;
    for (const [key, cc] of this.chunks) {
      if (!cc.mounted || !cc.hasAnim) continue;
      const arr = data.chunks[key];
      if (arr) this.drawChunk(cc, key, arr, data, img, styleKey, animKey, timeMs);
    }
  }

  destroy(): void {
    this.destroyed = true;
    for (const cc of this.chunks.values()) this.releaseCanvas(cc.canvas);
    this.chunks.clear();
    this.pool.length = 0;
    this.el.remove();
    this.last = null;
  }
}
