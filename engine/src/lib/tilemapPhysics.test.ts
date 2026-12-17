/**
 * TILEMAP × FIZIK (v1.6.0) — Box2D C++ WASM sebenar.
 * Tilemap = satu badan statik, fixture = segi empat tergabung + cerun.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { applyVelRecursive, resolveCollisions, flattenForCollision, type Velocity } from "@/lib/physicsTick";
import { resetPhysicsWorld } from "@/lib/physicsWorld";
import { initBox2DForTests } from "@/lib/box2dNodeLoader";
import { createTilemapData, fillTileRect, setTile, setTileCollision, tileIdOf, encodeTile } from "@/lib/tilemap";

beforeAll(async () => { await initBox2DForTests(); });

const SOLID = tileIdOf(0, 0);
const DECO = tileIdOf(1, 0);
const SLOPE = tileIdOf(2, 0);

function ball(id: string, x: number, y: number, r = 10, extra: any = {}) {
  return {
    id, name: id,
    components: [
      { type: "rigidbody", gravity: 1, bodyType: "dynamic", sensorType: "solid", mass: 1, freezeRotation: false, friction: 0.7, restitution: 0, ...extra },
      { type: "collision", collisionType: "circle", width: r * 2, height: r * 2, offsetX: 0, offsetY: 0 },
    ],
    transform: { x, y, rot: 0, sX: r * 2, sY: r * 2, anchor: "free" },
    children: [] as any[],
  };
}

function tilemapObj(id: string, x: number, y: number, data: any, rot = 0) {
  return { id, name: id, type: "tilemap", components: [] as any[], children: [] as any[], transform: { x, y, rot, sX: 32, sY: 32, anchor: "free" }, tilemap: data };
}

function step(objects: any[], velocities: Velocity[], n = 1) {
  let contacts: any[] = [];
  for (let i = 0; i < n; i++) {
    applyVelRecursive(objects, velocities, 1 / 60, 1500, 3000, true);
    contacts = resolveCollisions(flattenForCollision(objects), velocities, 1 / 60, 1500, 3000);
  }
  return contacts;
}

describe("tilemap sebagai lantai", () => {
  it("bola jatuh dan berhenti di ATAS sel pejal; sel hiasan (tiada collision) ditembusi", () => {
    resetPhysicsWorld();
    let data = setTileCollision(createTilemapData(), SOLID, "full");
    data = fillTileRect(data, 0, 5, 20, 5, SOLID); // lantai: atas pada y = 5*32 = 160 (lokal)
    data = fillTileRect(data, 0, 2, 20, 2, DECO);  // hiasan di udara — tembus
    const map = tilemapObj("map", 100, 50, data);  // dunia: lantai atas = 50 + 160 = 210
    const b = ball("b", 300, 0);
    const objects = [map, b];
    const vel: Velocity[] = [{ id: "b", vx: 0, vy: 0, vrot: 0 }];
    const contacts = step(objects, vel, 180);
    expect(b.transform.y, "bola duduk atas lantai (210 − jejari 10)").toBeGreaterThan(198);
    expect(b.transform.y).toBeLessThan(201);
    // sentuhan dilapor dengan konvensyen enjin + grounded
    const c = contacts.find((k: any) => (k.aId === "b" && k.bId === "map") || (k.aId === "map" && k.bId === "b"));
    expect(c, "sentuhan bola×tilemap dilapor").toBeTruthy();
    expect((b as any)._grounded).toBe(true);
    expect((b as any)._groundId).toBe("map");
  });

  it("tiada sel pejal → tiada badan (bola jatuh terus)", () => {
    resetPhysicsWorld();
    const data = fillTileRect(createTilemapData(), 0, 5, 20, 5, DECO);
    const objects = [tilemapObj("map", 0, 0, data), ball("b", 300, 0)];
    const vel: Velocity[] = [{ id: "b", vx: 0, vy: 0, vrot: 0 }];
    step(objects, vel, 120);
    expect(objects[1].transform.y).toBeGreaterThan(600);
  });

  it("bola bergolek merentas 40 sel lantai tanpa tersangkut di sambungan petak", () => {
    resetPhysicsWorld();
    let data = setTileCollision(createTilemapData(), SOLID, "full");
    data = fillTileRect(data, -5, 5, 60, 5, SOLID);
    const b = ball("b", 0, 140);
    const objects = [tilemapObj("map", 0, 0, data), b];
    const vel: Velocity[] = [{ id: "b", vx: 0, vy: 0, vrot: 0 }];
    step(objects, vel, 30);
    vel[0].vx = 400;
    let minY = Infinity, maxY = -Infinity, stalled = 0;
    for (let i = 0; i < 150; i++) {
      step(objects, vel);
      vel[0].vx = 400; // tolak berterusan
      if (i > 10) { minY = Math.min(minY, b.transform.y); maxY = Math.max(maxY, b.transform.y); }
      if (Math.abs(vel[0].vx) < 200) stalled++;
    }
    expect(b.transform.x, "bola merentas lebih 1000px").toBeGreaterThan(900);
    expect(maxY - minY, "tiada lonjakan di sambungan petak").toBeLessThan(1.5);
    expect(stalled).toBe(0);
  });

  it("perubahan petak (rev naik) membina semula collision — lubang dibuka, bola jatuh", () => {
    resetPhysicsWorld();
    let data = setTileCollision(createTilemapData(), SOLID, "full");
    data = fillTileRect(data, 0, 5, 20, 5, SOLID);
    const map = tilemapObj("map", 0, 0, data);
    const b = ball("b", 16 * 5, 100);
    const objects = [map, b];
    const vel: Velocity[] = [{ id: "b", vx: 0, vy: 0, vrot: 0 }];
    step(objects, vel, 90);
    expect(b.transform.y).toBeLessThan(151);
    // padam 3 sel di bawah bola
    map.tilemap = fillTileRect(map.tilemap, 1, 5, 3, 5, 0);
    step(objects, vel, 90);
    expect(b.transform.y, "bola jatuh melalui lubang").toBeGreaterThan(300);
  });

  it("cerun 45°: bola berehat di atas cerun bergolek ke bawah (ke kiri untuk slope-up-right)", () => {
    resetPhysicsWorld();
    let data = setTileCollision(createTilemapData(), SOLID, "full");
    data = setTileCollision(data, SLOPE, "slope-up-right");
    data = fillTileRect(data, -10, 5, 20, 5, SOLID);
    // tangga cerun naik ke kanan: sel (4,4), (5,3), (6,2) + isi di bawahnya
    data = setTile(data, 4, 4, SLOPE);
    data = setTile(data, 5, 3, SLOPE);
    data = setTile(data, 5, 4, SOLID);
    data = setTile(data, 6, 2, SLOPE);
    data = fillTileRect(data, 6, 3, 6, 4, SOLID);
    const b = ball("b", 6 * 32 + 10, 20, 8);
    const objects = [tilemapObj("map", 0, 0, data), b];
    const vel: Velocity[] = [{ id: "b", vx: 0, vy: 0, vrot: 0 }];
    const startX = b.transform.x;
    step(objects, vel, 240);
    expect(b.transform.x, "bergolek menuruni cerun ke kiri").toBeLessThan(startX - 60);
    expect(b.transform.y, "berakhir di lantai (160 − 8)").toBeGreaterThan(148);
    expect(b.transform.y).toBeLessThan(153);
  });

  it("tilemap berputar 90°: collision ikut putaran objek", () => {
    resetPhysicsWorld();
    let data = setTileCollision(createTilemapData(), SOLID, "full");
    // lajur menegak sel (0, 0..9) dalam ruang lokal → selepas putar 90° ikut
    // jam di sekitar asalan, ia jadi deretan MENDATAR ke kiri: x dunia −320..0,
    // y dunia 0..32 (paksi-y lokal → −x dunia; paksi-x lokal → +y dunia).
    data = fillTileRect(data, 0, 0, 0, 9, SOLID);
    const b = ball("b", 300 - 160, 100);
    const objects = [tilemapObj("map", 300, 200, data, 90), b];
    const vel: Velocity[] = [{ id: "b", vx: 0, vy: 0, vrot: 0 }];
    step(objects, vel, 120);
    expect(b.transform.y, "bola duduk atas deretan mendatar (200 − 10)").toBeGreaterThan(188);
    expect(b.transform.y).toBeLessThan(191);
  });

  it("cerun terbalik H (flipH): slope-up-right yang diterbalikkan menggolekkan bola ke KANAN", () => {
    resetPhysicsWorld();
    const FLIPPED_SLOPE = encodeTile(SLOPE, { flipH: true });
    let data = setTileCollision(createTilemapData(), SOLID, "full");
    data = setTileCollision(data, SLOPE, "slope-up-right");
    data = fillTileRect(data, -10, 5, 20, 5, SOLID);
    // tangga cerun turun ke kanan: (2,2), (3,3), (4,4)
    data = setTile(data, 2, 2, FLIPPED_SLOPE);
    data = fillTileRect(data, 2, 3, 2, 4, SOLID);
    data = setTile(data, 3, 3, FLIPPED_SLOPE);
    data = setTile(data, 3, 4, SOLID);
    data = setTile(data, 4, 4, FLIPPED_SLOPE);
    const b = ball("b", 2 * 32 + 22, 20, 8);
    const objects = [tilemapObj("map", 0, 0, data), b];
    const vel: Velocity[] = [{ id: "b", vx: 0, vy: 0, vrot: 0 }];
    const startX = b.transform.x;
    step(objects, vel, 240);
    expect(b.transform.x, "cerun terbalik H menggolekkan bola ke KANAN").toBeGreaterThan(startX + 60);
    expect(b.transform.y).toBeGreaterThan(148);
    expect(b.transform.y).toBeLessThan(153);
  });
});
