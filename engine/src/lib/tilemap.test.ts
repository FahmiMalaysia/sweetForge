import { describe, expect, it } from "vitest";
import {
  createTilemapData,
  normalizeTilemapData,
  tileIdOf,
  tileBaseId,
  tileColRow,
  tileTransform,
  encodeTile,
  rotateTileCell,
  flipTileCellH,
  flipTileCellV,
  getTile,
  setTile,
  setTiles,
  fillTileRect,
  fillPatternRect,
  createStampFromTileset,
  transformStamp,
  stampPattern,
  addTilePattern,
  removeTilePattern,
  floodFillTiles,
  setTileAnimation,
  removeTileAnimation,
  addPatternAnimation,
  removePatternAnimation,
  resolveAnimatedTileBase,
  createTerrainFrom3x3,
  addTileTerrain,
  paintAutotile,
  eraseAutotile,
  setTileCollision,
  nextTileCollision,
  countTiles,
  tilemapCellBounds,
  worldToCell,
  buildTilemapCollision,
  getTilemapCollisionCached,
  tilemapHasCollision,
  TILEMAP_CHUNK,
} from "./tilemap";

describe("tilemap — id petak", () => {
  it("id = kedudukan (lajur, baris) dalam tileset, 0 = kosong", () => {
    expect(tileIdOf(0, 0)).toBe(1);
    expect(tileColRow(tileIdOf(5, 3))).toEqual({ col: 5, row: 3 });
    expect(tileColRow(tileIdOf(1023, 1023))).toEqual({ col: 1023, row: 1023 });
    expect(tileColRow(0)).toBeNull();
  });
});

describe("tilemap — sel & chunk", () => {
  it("set/get termasuk sel NEGATIF (peta tanpa sempadan)", () => {
    let d = createTilemapData();
    d = setTile(d, 0, 0, 7);
    d = setTile(d, -1, -1, 8);
    d = setTile(d, 40, -17, 9);
    expect(getTile(d, 0, 0)).toBe(7);
    expect(getTile(d, -1, -1)).toBe(8);
    expect(getTile(d, 40, -17)).toBe(9);
    expect(getTile(d, 1, 1)).toBe(0);
    expect(Object.keys(d.chunks).sort()).toEqual(["-1,-1", "0,0", "2,-2"]);
    expect(countTiles(d)).toBe(3);
  });

  it("suntingan TAK mengubah data asal; hanya chunk disentuh disalin; rev naik", () => {
    const a = setTile(createTilemapData(), 0, 0, 1);
    const far = setTile(a, 100, 100, 2);
    const b = setTile(far, 1, 0, 3);
    expect(getTile(far, 1, 0)).toBe(0); // asal tak berubah
    expect(b.chunks["6,6"]).toBe(far.chunks["6,6"]); // chunk jauh: rujukan SAMA (tak dilukis semula)
    expect(b.chunks["0,0"]).not.toBe(far.chunks["0,0"]);
    expect(b.rev).toBe(far.rev + 1);
  });

  it("tiada perubahan → pulangkan rujukan sama (tiada kemas kini state sia-sia)", () => {
    const a = setTile(createTilemapData(), 2, 2, 5);
    expect(setTile(a, 2, 2, 5)).toBe(a);
    expect(setTile(a, 9, 9, 0)).toBe(a);
  });

  it("padam sel terakhir membuang chunk", () => {
    const a = setTile(createTilemapData(), 3, 3, 5);
    const b = setTile(a, 3, 3, 0);
    expect(Object.keys(b.chunks)).toEqual([]);
    expect(tilemapCellBounds(b)).toBeNull();
  });

  it("fillTileRect merentas chunk; sempadan tepat", () => {
    const d = fillTileRect(createTilemapData(), -2, 14, 17, 16, 4);
    expect(countTiles(d)).toBe(20 * 3);
    expect(tilemapCellBounds(d)).toEqual({ minX: -2, minY: 14, maxX: 17, maxY: 16 });
    expect(getTile(d, TILEMAP_CHUNK, 16)).toBe(4);
  });

  it("worldToCell: asalan + saiz sel + putaran objek", () => {
    const d = createTilemapData({ cellW: 32, cellH: 16 });
    expect(worldToCell(d, 100, 50, 0, 100, 50)).toEqual({ x: 0, y: 0 });
    expect(worldToCell(d, 100, 50, 0, 99, 49)).toEqual({ x: -1, y: -1 });
    expect(worldToCell(d, 100, 50, 0, 100 + 65, 50 + 33)).toEqual({ x: 2, y: 2 });
    // putar 90° ikut jam: paksi-x lokal menunjuk ke BAWAH dunia
    expect(worldToCell(d, 0, 0, 90, -8, 70)).toEqual({ x: 2, y: 0 });
  });

  it("normalizeTilemapData membuang chunk/collision rosak, lalai sel = saiz petak", () => {
    const d = normalizeTilemapData({ tileW: 16, tileH: "x", chunks: { "0,0": [1, 2], "a,b": new Array(256).fill(0), "1,0": new Array(256).fill(3) }, collision: { "1": "full", "2": "banana" } });
    expect(d.tileW).toBe(16);
    expect(d.tileH).toBe(32);
    expect(d.cellW).toBe(16);
    expect(Object.keys(d.chunks)).toEqual(["1,0"]);
    expect(d.collision).toEqual({ "1": "full" });
  });
});

describe("tilemap — collision", () => {
  const SOLID = tileIdOf(0, 0);
  const DECO = tileIdOf(1, 0);

  it("collision ialah sifat PETAK: tanda sekali, semua sel petak itu pejal", () => {
    let d = createTilemapData();
    d = fillTileRect(d, 0, 0, 9, 0, SOLID);
    d = fillTileRect(d, 0, -1, 9, -1, DECO);
    expect(tilemapHasCollision(d)).toBe(false);
    expect(buildTilemapCollision(d).rects).toEqual([]);
    d = setTileCollision(d, SOLID, "full");
    expect(tilemapHasCollision(d)).toBe(true);
    // lantai 10 sel = SATU segi empat (tiada sambungan dalaman)
    expect(buildTilemapCollision(d).rects).toEqual([{ x: 0, y: 0, w: 320, h: 32 }]);
  });

  it("gabung menegak larian yang sama; bentuk L jadi 2 segi empat", () => {
    let d = setTileCollision(createTilemapData(), SOLID, "full");
    d = fillTileRect(d, 0, 0, 3, 2, SOLID); // blok 4×3
    expect(buildTilemapCollision(d).rects).toEqual([{ x: 0, y: 0, w: 128, h: 96 }]);
    d = fillTileRect(d, 0, 3, 1, 4, SOLID); // kaki L 2×2 di bawah kiri
    const rects = buildTilemapCollision(d).rects.sort((a, b) => a.y - b.y);
    expect(rects).toEqual([{ x: 0, y: 0, w: 128, h: 96 }, { x: 0, y: 96, w: 64, h: 64 }]);
  });

  it("merentas sempadan chunk + sel negatif masih satu segi empat", () => {
    let d = setTileCollision(createTilemapData({ cellW: 10, cellH: 10 }), SOLID, "full");
    d = fillTileRect(d, -20, 5, 40, 5, SOLID);
    expect(buildTilemapCollision(d).rects).toEqual([{ x: -200, y: 50, w: 610, h: 10 }]);
  });

  it("cerun → segi tiga dalam sel; kitaran mod Collision", () => {
    const UP_R = tileIdOf(2, 0);
    let d = setTileCollision(createTilemapData(), UP_R, "slope-up-right");
    d = setTile(d, 1, 1, UP_R);
    const { rects, triangles } = buildTilemapCollision(d);
    expect(rects).toEqual([]);
    expect(triangles).toEqual([[{ x: 32, y: 64 }, { x: 64, y: 32 }, { x: 64, y: 64 }]]);
    expect(nextTileCollision(null)).toBe("full");
    expect(nextTileCollision("full")).toBe("slope-up-right");
    expect(nextTileCollision("slope-up-right")).toBe("slope-up-left");
    expect(nextTileCollision("slope-up-left")).toBeNull();
  });

  it("setTiles banyak sel = satu rev (satu bina-semula fizik)", () => {
    const a = createTilemapData();
    const b = setTiles(a, [{ x: 0, y: 0, id: 1 }, { x: 1, y: 0, id: 1 }, { x: 50, y: 50, id: 2 }]);
    expect(b.rev).toBe(a.rev + 1);
    expect(countTiles(b)).toBe(3);
  });
});

describe("tilemap — pakej game & aset", () => {
  it("compress → decompress mengekalkan data petak + collision (Play / web / APK)", async () => {
    const { compressProject, decompressProject } = await import("./gamePackageCompress");
    const { collectAssetUsage } = await import("./assetUsage");
    let data = setTileCollision(createTilemapData({ assetUrl: "data:image/png;base64,AAAA", tileW: 16, tileH: 16, cellW: 32, cellH: 32 }), tileIdOf(0, 0), "full");
    data = fillTileRect(data, -3, 4, 20, 4, tileIdOf(0, 0));
    const project = {
      scenes: [{ id: "s1", name: "scene 1", objects: [
        { id: "m1", name: "Tilemap", type: "tilemap", components: [], children: [], transform: { x: 10, y: 20, sX: 32, sY: 32, rot: 0, anchor: "free" }, tilemap: data },
      ], variables: [] }],
      assets: [{ id: "a1", name: "tiles.png", url: "data:image/png;base64,AAAA" }, { id: "a2", name: "unused.png", url: "data:image/png;base64,BBBB" }],
    };
    const back = decompressProject(JSON.parse(JSON.stringify(compressProject(project))));
    const obj = back.scenes[0].objects[0];
    expect(obj.type).toBe("tilemap");
    expect(obj.tilemap.tileW).toBe(16);
    expect(obj.tilemap.cellW).toBe(32);
    expect(countTiles(obj.tilemap)).toBe(24);
    expect(getTile(obj.tilemap, -3, 4)).toBe(tileIdOf(0, 0));
    expect(buildTilemapCollision(obj.tilemap).rects).toEqual([{ x: -96, y: 128, w: 768, h: 32 }]);
    // imej tileset dikira "digunakan"; aset lain masih dilapor tak digunakan
    const usage = collectAssetUsage(project);
    expect(usage.unusedAssetIds).toEqual(["a2"]);
  });

  it("compress → decompress mengekalkan patterns, animations, terrains & sel berputar/terbalik", async () => {
    const { compressProject, decompressProject } = await import("./gamePackageCompress");
    let data = createTilemapData({ assetUrl: "data:image/png;base64,AAAA", tileW: 16, tileH: 16 });
    const flipped = encodeTile(tileIdOf(2, 1), { flipH: true, flipV: false, rot: 1 });
    data = setTile(data, 3, 4, flipped);
    data = addTilePattern(data, { name: "Tree", width: 2, height: 2, cells: [1, 2, 3, 4] });
    data = setTileAnimation(data, [tileIdOf(0, 0), tileIdOf(1, 0), tileIdOf(2, 0)], 8);
    data = addTileTerrain(data, createTerrainFrom3x3(0, 0, "Grass"));
    const project = {
      scenes: [{ id: "s1", name: "scene 1", objects: [
        { id: "m1", name: "Tilemap", type: "tilemap", components: [], children: [], transform: { x: 0, y: 0, sX: 16, sY: 16, rot: 0, anchor: "free" }, tilemap: data },
      ], variables: [] }],
      assets: [],
    };
    const back = decompressProject(JSON.parse(JSON.stringify(compressProject(project)))).scenes[0].objects[0].tilemap;
    expect(getTile(back, 3, 4)).toBe(flipped);
    expect(tileTransform(getTile(back, 3, 4))).toEqual({ flipH: true, flipV: false, rot: 1 });
    expect(back.patterns).toHaveLength(1);
    expect(back.patterns[0].cells).toEqual([1, 2, 3, 4]);
    expect(back.animations[String(tileIdOf(0, 0))].fps).toBe(8);
    expect(back.terrains).toHaveLength(1);
    expect(back.terrains[0].members).toHaveLength(9);
  });
});

describe("tilemap — flip / rotate, patterns, bucket fill, animasi & autotile", () => {
  it("pengekodan flip/rotate: serasi v1.6.0 & pusing 4× balik asal", () => {
    const id = tileIdOf(7, 3);
    expect(encodeTile(id, { flipH: false, flipV: false, rot: 0 })).toBe(id);
    let c = id;
    for (let i = 0; i < 4; i++) c = rotateTileCell(c, 1);
    expect(c).toBe(id);
    const h = flipTileCellH(id);
    expect(tileBaseId(h)).toBe(id);
    expect(tileTransform(h)).toEqual({ flipH: true, flipV: false, rot: 0 });
    expect(flipTileCellH(h)).toBe(id);
    const v = flipTileCellV(id);
    expect(tileTransform(v)).toEqual({ flipH: false, flipV: true, rot: 0 });
  });

  it("corak (pattern): bina, putar 90°, cap & isi segi empat", () => {
    const stamp = createStampFromTileset(0, 0, 1, 0); // 2×1: [id(0,0), id(1,0)]
    expect(stamp.width).toBe(2);
    expect(stamp.height).toBe(1);
    const rotated = transformStamp(stamp, { flipH: false, flipV: false, rot: 1 });
    expect(rotated.width).toBe(1);
    expect(rotated.height).toBe(2);
    expect(tileTransform(rotated.cells[0]).rot).toBe(1);

    let d = stampPattern(createTilemapData(), 5, 5, stamp);
    expect(getTile(d, 5, 5)).toBe(tileIdOf(0, 0));
    expect(getTile(d, 6, 5)).toBe(tileIdOf(1, 0));

    d = fillPatternRect(createTilemapData(), 0, 0, 3, 1, stamp);
    expect(getTile(d, 2, 1)).toBe(tileIdOf(0, 0));
    expect(getTile(d, 3, 1)).toBe(tileIdOf(1, 0));

    d = addTilePattern(d, { id: "p1", name: "P1", ...stamp });
    expect(d.patterns?.length).toBe(1);
    d = removeTilePattern(d, "p1");
    expect(d.patterns?.length).toBe(0);
  });

  it("isi baldi (bucket fill): isi kawasan tertutup, tukar warna, & padam baldi", () => {
    const WALL = tileIdOf(0, 0);
    const FILL = tileIdOf(1, 0);
    // bingkai 5×5 dengan dalaman kosong 3×3 di (1..3, 1..3)
    let d = fillTileRect(createTilemapData(), 0, 0, 4, 0, WALL);
    d = fillTileRect(d, 0, 4, 4, 4, WALL);
    d = fillTileRect(d, 0, 0, 0, 4, WALL);
    d = fillTileRect(d, 4, 0, 4, 4, WALL);
    d = floodFillTiles(d, 2, 2, FILL);
    expect(getTile(d, 1, 1)).toBe(FILL);
    expect(getTile(d, 3, 3)).toBe(FILL);
    expect(getTile(d, 0, 0)).toBe(WALL);
    expect(getTile(d, -1, 2)).toBe(0); // luar bingkai tidak bocor
    // padam baldi pada dalaman
    d = floodFillTiles(d, 2, 2, 0);
    expect(getTile(d, 2, 2)).toBe(0);
    expect(getTile(d, 0, 0)).toBe(WALL);
  });

  it("petak beranimasi: bingkai maju ikut fps & boleh dibuang", () => {
    const f0 = tileIdOf(0, 0), f1 = tileIdOf(1, 0), f2 = tileIdOf(2, 0);
    let d = setTileAnimation(createTilemapData(), [f0, f1, f2], 4); // 250ms per bingkai
    expect(resolveAnimatedTileBase(d, f0, 0)).toBe(f0);
    expect(resolveAnimatedTileBase(d, f0, 260)).toBe(f1);
    expect(resolveAnimatedTileBase(d, f0, 510)).toBe(f2);
    expect(resolveAnimatedTileBase(d, f0, 760)).toBe(f0);
    d = removeTileAnimation(d, f0);
    expect(resolveAnimatedTileBase(d, f0, 260)).toBe(f0);
  });

  it("animasi corak (patternAnimations): segerakkan semua sel W×H dan boleh dipadam", () => {
    const f0 = [tileIdOf(0, 0), tileIdOf(1, 0)];
    const f1 = [tileIdOf(0, 1), tileIdOf(1, 1)];
    let d = addPatternAnimation(createTilemapData(), { id: "pa1", name: "Wave", width: 2, height: 1, frames: [f0, f1], fps: 4 });
    expect(d.patternAnimations).toHaveLength(1);
    expect(resolveAnimatedTileBase(d, f0[0]!, 260)).toBe(f1[0]);
    expect(resolveAnimatedTileBase(d, f0[1]!, 260)).toBe(f1[1]);
    d = removePatternAnimation(d, "pa1");
    expect(d.patternAnimations).toHaveLength(0);
    expect(resolveAnimatedTileBase(d, f0[0]!, 260)).toBe(f0[0]);
  });

  it("autotile 3×3: bucu, tepi, tengah & kemas kini jiran bila padam", () => {
    const ter = createTerrainFrom3x3(0, 0, "Ground");
    let d = addTileTerrain(createTilemapData(), ter);
    // lukis blok 3×3 pada (0..2, 0..2)
    const cells: { x: number; y: number }[] = [];
    for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) cells.push({ x, y });
    d = paintAutotile(d, ter, cells);
    expect(getTile(d, 0, 0)).toBe(tileIdOf(0, 0)); // TL
    expect(getTile(d, 1, 0)).toBe(tileIdOf(1, 0)); // T
    expect(getTile(d, 2, 0)).toBe(tileIdOf(2, 0)); // TR
    expect(getTile(d, 0, 1)).toBe(tileIdOf(0, 1)); // L
    expect(getTile(d, 1, 1)).toBe(tileIdOf(1, 1)); // C
    expect(getTile(d, 2, 2)).toBe(tileIdOf(2, 2)); // BR
    // padam (1, 0) → sel (1, 1) kini tiada jiran atas → bertukar jadi tepi atas T!
    d = eraseAutotile(d, [{ x: 1, y: 0 }]);
    expect(getTile(d, 1, 0)).toBe(0);
    expect(getTile(d, 1, 1)).toBe(tileIdOf(1, 0));
  });

  it("collision optimum: cache berkongsi rujukan + 10,000 sel pejal digabung jadi 1 segi empat (<50ms)", () => {
    const SOLID = tileIdOf(0, 0);
    let d = setTileCollision(createTilemapData(), SOLID, "full");
    d = fillTileRect(d, 0, 0, 199, 49, SOLID); // 10,000 sel
    const t0 = performance.now();
    const c1 = getTilemapCollisionCached(d);
    const ms = performance.now() - t0;
    expect(c1.shapes.rects).toEqual([{ x: 0, y: 0, w: 200 * 32, h: 50 * 32 }]);
    expect(ms).toBeLessThan(150);
    // panggilan kedua datang daripada cache (rujukan tepat sama)
    const c2 = getTilemapCollisionCached(d);
    expect(c2.shapes).toBe(c1.shapes);
  });
});
