/**
 * CONTACT QUALITY — regression tests untuk laporan user:
 *  1) "fizik macam jarak sikit dari bersentuh" (gap kecil antara objek rehat)
 *  2) "objek jatuh tembus sikit pastu naik sikit, macam tolak sikit"
 *     (penetration → pop-out semasa impact)
 *
 * PUNCA: Box2D settle bersih pada ±0.015 m sekitar permukaan (linear slop
 * + speculative distance, konstanta dalam METRE). Pada PX_PER_M lama (100)
 * itu = 1.5 px — NAMPAK sebagai gap kecil antara objek yang diletak
 * bersentuh. FIX: PX_PER_M 100 → 25 menjadikan ralat berkesan 0.375 px
 * (sub-pixel). Lihat komen unit di atas physicsWorld.ts.
 *
 * Threshold asserts: |separation| ≤ 0.7 px (slop berkesan + margin), stack
 * mesti SLEEP dengan drift 60 frame ≈ 0. Run:
 *   npx vitest run src/lib/contactQuality.test.ts
 */
import { describe, it, expect, beforeAll } from "vitest";
import { resolveCollisions, flattenForCollision, applyVelRecursive } from "@/lib/physicsTick";
import { resetPhysicsWorld } from "@/lib/physicsWorld";
import { initBox2DForTests } from "@/lib/box2dNodeLoader";

beforeAll(async () => { await initBox2DForTests(); });

function makeScene(opts: {
  boxX: number; boxY: number; boxW?: number; boxH?: number;
  platX: number; platY: number; platW?: number; platH?: number;
  restitution?: number; freezeRotation?: boolean;
}) {
  const boxW = opts.boxW ?? 50;
  const boxH = opts.boxH ?? 50;
  const platW = opts.platW ?? 200;
  const platH = opts.platH ?? 20;
  const platform = {
    id: "plat", name: "platform",
    components: [
      { type: "rigidbody", gravity: 0, bodyType: "static", sensorType: "solid", friction: 0.3 },
      { type: "collision", collisionType: "box", width: platW, height: platH, offsetX: 0, offsetY: 0 },
    ],
    transform: { x: opts.platX, y: opts.platY, rot: 0, sX: 1, sY: 1 },
    children: [],
  };
  const box = {
    id: "box", name: "box",
    components: [
      { type: "rigidbody", gravity: 1, bodyType: "dynamic", sensorType: "solid", mass: 1,
        freezeRotation: opts.freezeRotation ?? false, friction: 0.3,
        restitution: opts.restitution ?? 0 },
      { type: "collision", collisionType: "box", width: boxW, height: boxH, offsetX: 0, offsetY: 0 },
    ],
    transform: { x: opts.boxX, y: opts.boxY, rot: 0, sX: 1, sY: 1 },
    children: [],
  };
  const velocities = [
    { id: "box", vx: 0, vy: 0, vrot: 0 },
    { id: "plat", vx: 0, vy: 0, vrot: 0 },
  ];
  return { objects: [platform, box], velocities, box, platform, boxW, boxH, platW, platH };
}

function runTicks(scene: any, n: number, dt: number = 1 / 60) {
  const worldGravity = 1500;
  for (let i = 0; i < n; i++) {
    applyVelRecursive(scene.objects, scene.velocities, dt, worldGravity, 3000, true);
    resolveCollisions(flattenForCollision(scene.objects), scene.velocities, dt, worldGravity, 3000);
  }
}

describe("CONTACT QUALITY — settle separation sub-pixel", () => {

  const MAX_SEP_PX = 0.7; // slop berkesan 0.375px + margin render

  it("A) box diletak TEPAT touching platform → settle TANPA gap nampak", () => {
    // Plat top = 200-10 = 190. Box bottom = boxY+25. Touching tepat: boxY = 165.
    const scene = makeScene({ boxX: 100, boxY: 165, platX: 100, platY: 200, freezeRotation: true });
    runTicks(scene, 240);
    const platTop = scene.platform.transform.y - 10;
    const boxBottom = scene.box.transform.y + 25;
    const rest = platTop - boxBottom; // >0 = gap, <0 = penetrasi
    console.log(`[A] touching-start: akhir y=${scene.box.transform.y.toFixed(4)} rot=${scene.box.transform.rot.toFixed(3)} gap(+) / penetrate(-) = ${(rest).toFixed(4)}px`);
    expect(Math.abs(rest)).toBeLessThanOrEqual(MAX_SEP_PX);
    expect((scene.box as any)._grounded).toBe(true);
  });

  it("B) box jatuh dari 300px → ukur penetrasi max & pop", () => {
    const scene = makeScene({ boxX: 100, boxY: -140, platX: 100, platY: 200, freezeRotation: true });
    const platTop = scene.platform.transform.y - 10;
    let maxPen = 0; let samples: string[] = [];
    const worldGravity = 1500;
    for (let i = 0; i < 240; i++) {
      applyVelRecursive(scene.objects, scene.velocities, 1 / 60, worldGravity, 3000, true);
      resolveCollisions(flattenForCollision(scene.objects), scene.velocities, 1 / 60, worldGravity, 3000);
      const boxBottom = scene.box.transform.y + 25;
      const pen = boxBottom - platTop; // >0 = penetrasi, <0 = gap
      if (pen > maxPen) maxPen = pen;
      if (i > 55 && i < 100) samples.push(`f${i}: bottom=${boxBottom.toFixed(2)} pen=${pen.toFixed(2)} vy=${scene.velocities[0].vy.toFixed(1)}`);
    }
    console.log(`[B] jatuh tinggi: maxPenetrasi=${maxPen.toFixed(3)}px, akhir bottom-platTop=${(scene.box.transform.y + 25 - platTop).toFixed(3)}px`);
    // Tiada tunneling pada jatuh biasa, dan settle separasi sub-pixel:
    expect(maxPen).toBeLessThanOrEqual(2);
    expect(Math.abs(scene.box.transform.y + 25 - platTop)).toBeLessThanOrEqual(MAX_SEP_PX);
    console.log(samples.join("\n"));
  });

  it("C) dua dynamic boxes bertindan 2px → ukur sejauh mana di-repel", () => {
    const platTop = 190;
    const g1 = {
      id: "g", name: "ground",
      components: [
        { type: "rigidbody", gravity: 0, bodyType: "static", sensorType: "solid", friction: 0.3 },
        { type: "collision", collisionType: "box", width: 400, height: 20, offsetX: 0, offsetY: 0 },
      ],
      transform: { x: 100, y: 200, rot: 0, sX: 1, sY: 1 }, children: [],
    };
    const mkBox = (id: string, x: number, y: number) => ({
      id, name: id,
      components: [
        { type: "rigidbody", gravity: 1, bodyType: "dynamic", sensorType: "solid", mass: 1, friction: 0.3, restitution: 0, freezeRotation: true },
        { type: "collision", collisionType: "box", width: 50, height: 50, offsetX: 0, offsetY: 0 },
      ],
      transform: { x, y, rot: 0, sX: 1, sY: 1 }, children: [],
    });
    // a: bottom di 190 (touching), b: bottom di 192 (overlap 2px dengan a? tak — b di atas a)
    // Sisi: a & b sebelah2 rapat (gap 0 horizontal).
    const a = mkBox("a", 75, 165);
    const b = mkBox("b", 125, 165);
    const objects = [g1, a, b];
    const velocities = [
      { id: "g", vx: 0, vy: 0, vrot: 0 },
      { id: "a", vx: 0, vy: 0, vrot: 0 },
      { id: "b", vx: 0, vy: 0, vrot: 0 },
    ];
    const worldGravity = 1500;
    for (let i = 0; i < 240; i++) {
      applyVelRecursive(objects, velocities, 1 / 60, worldGravity, 3000, true);
      resolveCollisions(flattenForCollision(objects), velocities, 1 / 60, worldGravity, 3000);
    }
    const gapH = (b.transform.x - 25) - (a.transform.x + 25);
    console.log(`[C] sebelah2: a.x=${a.transform.x.toFixed(3)} b.x=${b.transform.x.toFixed(3)} gapHorizontal=${gapH.toFixed(4)}px | a.y=${a.transform.y.toFixed(3)} b.y=${b.transform.y.toFixed(3)}`);
    // Objek rapat TAK boleh terpisah dengan gap nampak (> 0.7px):
    expect(Math.abs(gapH)).toBeLessThanOrEqual(MAX_SEP_PX);
  });

  it("D) box rehat atas lantai → gap/penetrasi pada kelajuan rendah (drop 5px)", () => {
    const scene = makeScene({ boxX: 100, boxY: 160, platX: 100, platY: 200, freezeRotation: true });
    const platTop = scene.platform.transform.y - 10;
    runTicks(scene, 240);
    const boxBottom = scene.box.transform.y + 25;
    console.log(`[D] drop pendek: akhir bottom-platTop=${(boxBottom - platTop).toFixed(4)}px (positif=gap, negatif=penetrasi)`);
    expect(Math.abs(boxBottom - platTop)).toBeLessThanOrEqual(MAX_SEP_PX);
  });

  it("E) RAW Box2D tanpa pipeline engine — asingkan punca 1.5px", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const { createRequire } = await import("node:module");
    const { default: Box2DFactory } = await import("box2d-wasm");
    const req = createRequire(path.join(process.cwd(), "package.json"));
    const wasmPath = req.resolve("box2d-wasm/dist/es/Box2D.wasm");
    const B2: any = await Box2DFactory({ wasmBinary: fs.readFileSync(wasmPath), locateFile: () => wasmPath });
    (globalThis as any).__B2 = B2;
    const PX = 100;
    const world = new B2.b2World(new B2.b2Vec2(0, -1500 / PX));
    // floor: static 4m × 0.2m at y=2.0 (top = 1.9m)
    const fbd = new B2.b2BodyDef();
    fbd.type = B2.b2_staticBody;
    fbd.position.Set(2, -2.0); // engine y=200 → box2d y=-2.0; floor top at engine 190
    const floor = world.CreateBody(fbd);
    const fsh = new B2.b2PolygonShape();
    fsh.SetAsBox(2, 0.1);
    floor.CreateFixture(fsh, 0);
    // box: dynamic 0.5m at y=-1.65 (engine 165, bottom = 1.9m touching)
    const bbd = new B2.b2BodyDef();
    bbd.type = B2.b2_dynamicBody;
    bbd.position.Set(1, -1.65);
    const box = world.CreateBody(bbd);
    const bsh = new B2.b2PolygonShape();
    bsh.SetAsBox(0.25, 0.25);
    const fd = new B2.b2FixtureDef();
    fd.shape = bsh; fd.density = 1; fd.friction = 0.3; fd.restitution = 0;
    box.CreateFixture(fd);
    for (let i = 0; i < 240; i++) world.Step(1 / 60, 8, 3);
    const p = box.GetPosition();
    const boxBottomEngine = -p.get_y() * PX + 25;
    console.log(`[E] raw: boxBottom-platTop = ${(boxBottomEngine - 190).toFixed(4)}px | box2d b2_linearSlop=${B2.b2_linearSlop} m`);
  });

  /** Helper raw: PX berbeza-beza untuk uji teori "separation m/s konstan". */
  function rawDrop(PX: number, bullet: boolean, dropPx = 300, sizePx = 50) {
    const B2 = (globalThis as any).__B2;
    const world = new B2.b2World(new B2.b2Vec2(0, -1500 / PX));
    const floorTopPx = 190;                   // plat top engine = 190
    const fbd = new B2.b2BodyDef();
    fbd.type = B2.b2_staticBody;
    fbd.position.Set(floorTopPx / PX, -(floorTopPx / PX + 0.1));
    const floor = world.CreateBody(fbd);
    const fsh = new B2.b2PolygonShape();
    fsh.SetAsBox(floorTopPx * 4 / PX, 0.1);
    floor.CreateFixture(fsh, 0);
    const bbd = new B2.b2BodyDef();
    bbd.type = B2.b2_dynamicBody;
    bbd.bullet = bullet;
    const startYm = (floorTopPx - dropPx - sizePx / 2) / PX;
    bbd.position.Set(floorTopPx / PX, -startYm);
    const box = world.CreateBody(bbd);
    const bsh = new B2.b2PolygonShape();
    bsh.SetAsBox(sizePx / 2 / PX, sizePx / 2 / PX);
    const fd = new B2.b2FixtureDef();
    fd.shape = bsh; fd.density = 1; fd.friction = 0.3; fd.restitution = 0;
    box.CreateFixture(fd);
    let maxPen = 0, maxGap = 0;
    for (let i = 0; i < 300; i++) {
      world.Step(1 / 60, 8, 3);
      const p = box.GetPosition();
      const boxBottomPx = -p.get_y() * PX + sizePx / 2;
      const d = boxBottomPx - floorTopPx; // >0 = penetrasi, <0 = gap
      if (d > 0) maxPen = Math.max(maxPen, d);
      if (i < 100000) maxGap = Math.min(maxGap, d);
    }
    const p = box.GetPosition();
    const finalD = -p.get_y() * PX + sizePx / 2 - floorTopPx;
    return { maxPen, maxGap, final: finalD };
  }

  it("F) teori skala: PX eff 100 vs 50 vs 25 — separation konstan dalam metre?", () => {
    for (const PX of [100, 50, 25]) {
      const r = rawDrop(PX, false);
      console.log(`[F] PX=${PX} drop300: final=${r.final.toFixed(3)}px maxPen=${r.maxPen.toFixed(3)} maxGap=${r.maxGap.toFixed(3)}`);
    }
  });

  it("G) CCD bullet=true + drop sangat tinggi (3000px, v≈3000px/s)", () => {
    for (const bullet of [false, true]) {
      const r = rawDrop(100, bullet, 3000);
      console.log(`[G] PX=100 drop3000 bullet=${bullet}: final=${r.final.toFixed(3)}px maxPen=${r.maxPen.toFixed(3)} maxGap=${r.maxGap.toFixed(3)}`);
    }
  });

  it("H) PX=25 — body sleep stabil? (20s sim, drift 60 frame terakhir)", () => {
    const B2 = (globalThis as any).__B2;
    const PX = 25;
    const world = new B2.b2World(new B2.b2Vec2(0, -1500 / PX));
    const fbd = new B2.b2BodyDef();
    fbd.type = B2.b2_staticBody;
    fbd.position.Set(190 / PX, -(190 / PX + 0.4));
    const floor = world.CreateBody(fbd);
    const fsh = new B2.b2PolygonShape();
    fsh.SetAsBox(190 * 4 / PX, 0.4);
    floor.CreateFixture(fsh, 0);
    // Dua boxes bertindan (stack) + satu di atas — uji sleep dalam stack.
    const mk = (y: number) => {
      const bd = new B2.b2BodyDef();
      bd.type = B2.b2_dynamicBody;
      bd.position.Set(190 / PX, -y / PX);
      const b = world.CreateBody(bd);
      const sh = new B2.b2PolygonShape();
      sh.SetAsBox(1, 1); // 50px
      const fd = new B2.b2FixtureDef();
      fd.shape = sh; fd.density = 1; fd.friction = 0.3; fd.restitution = 0;
      b.CreateFixture(fd);
      return b;
    };
    const b1 = mk(190 - 50 / 2);           // atas lantai
    const b2 = mk(190 - 50 - 50 / 2);      // atas b1
    for (let i = 0; i < 1200; i++) world.Step(1 / 60, 8, 3);
    const p1 = b1.GetPosition(), p2 = b2.GetPosition();
    const d1 = (-p1.get_y() * PX + 25) - 190;
    const d2 = (-p2.get_y() * PX + 25) - 140;
    const snap1 = p1.get_y(), snap2 = p2.get_y();
    let drift = 0;
    for (let i = 0; i < 60; i++) {
      world.Step(1 / 60, 8, 3);
      const q1 = b1.GetPosition(), q2 = b2.GetPosition();
      drift = Math.max(drift, Math.abs(q1.get_y() - snap1), Math.abs(q2.get_y() - snap2));
    }
    console.log(`[H] PX=25 stack: b1 sep=${d1.toFixed(3)}px awake=${b1.IsAwake()} | b2 sep=${d2.toFixed(3)}px awake=${b2.IsAwake()} | drift60frame=${(drift * PX).toFixed(4)}px`);
    // Stack mesti SLEEP dengan separasi sub-pixel dan TANPA drift:
    expect(b1.IsAwake()).toBe(false);
    expect(b2.IsAwake()).toBe(false);
    expect(Math.abs(d1)).toBeLessThanOrEqual(0.8);
    expect(Math.abs(d2)).toBeLessThanOrEqual(1.0);
    expect(drift * PX).toBeLessThan(0.05);
  });
});
