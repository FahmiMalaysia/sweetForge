// @vitest-environment happy-dom
/**
 * TILEMAP RENDER OPTIMIZATION (v1.6.1):
 *  - Viewport culling: hanya chunk kelihatan (+ margin 1) dilekat ke DOM.
 *  - LRU cap: peta 64 chunk (1024×1024 sel) tak pernah melebihi 36 kanvas
 *    dalam cache walaupun kamera menjelajah seluruh peta.
 */
import { describe, expect, it } from "vitest";
import { createTilemapData, setTiles, tileIdOf, TILEMAP_CHUNK } from "./tilemap";
import { TilemapDomRenderer } from "./tilemapRender";

describe("TilemapDomRenderer — viewport culling & LRU cap", () => {
  it("hanya lekat chunk dalam viewport dan hadkan cache LRU ≤ 36 pada peta 64 chunk", () => {
    const id = tileIdOf(0, 0);
    // 8×8 = 64 chunk berasingan (1 petak setiap chunk)
    const cells: { x: number; y: number; id: number }[] = [];
    for (let cy = 0; cy < 8; cy++) {
      for (let cx = 0; cx < 8; cx++) {
        cells.push({ x: cx * TILEMAP_CHUNK, y: cy * TILEMAP_CHUNK, id });
      }
    }
    const data = setTiles(createTilemapData({ cellW: 32, cellH: 32 }), cells);
    expect(Object.keys(data.chunks).length).toBe(64);

    const renderer = new TilemapDomRenderer(document);
    const chunkPx = TILEMAP_CHUNK * 32; // 512px

    // Kamera lihat chunk (0,0) sahaja → margin 1 = 2×2 = 4 chunk maksimum dilekat
    renderer.update(data, { minX: 10, minY: 10, maxX: 400, maxY: 400 });
    expect(renderer.mountedChunkCount).toBe(4);
    expect(renderer.cachedChunkCount).toBe(4);

    // Gerak kamera merentas semua 64 chunk → cache LRU kekal ≤ 36
    for (let cy = 0; cy < 8; cy++) {
      for (let cx = 0; cx < 8; cx++) {
        renderer.update(data, {
          minX: cx * chunkPx + 10,
          minY: cy * chunkPx + 10,
          maxX: cx * chunkPx + 400,
          maxY: cy * chunkPx + 400,
        });
      }
    }
    expect(renderer.cachedChunkCount).toBeLessThanOrEqual(36);
    expect(renderer.mountedChunkCount).toBeLessThanOrEqual(9);
    renderer.destroy();
    expect(renderer.cachedChunkCount).toBe(0);
  });
});
