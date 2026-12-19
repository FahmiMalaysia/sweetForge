// @ts-nocheck
/**
 * physicsWorld — Box2D C++ (WebAssembly) adapter for the engine.
 *
 * REBUILT PHYSICS (USER: "ganti balik ah ke cpp, tolong download library
 * fizik cpp"): the rigid-body backend is now box2d-wasm — Erin Catto's
 * Box2D C++ solver (the industry-reference 2D engine behind Angry Birds)
 * compiled to WebAssembly with Emscripten. All rigid-body math (gravity,
 * contact impulses, restitution, friction, stacking, sleeping) runs inside
 * the C++ WASM module at near-native speed — faster than any pure-JS solver.
 * The previous Planck.js adapter kept this exact file structure; only the
 * library calls changed.
 *
 * Units & coordinate mapping (engine ↔ Box2D):
 *   engine: pixels, y DOWN, rot in degrees CLOCKWISE-positive, velocities px/s
 *   box2d:  metres, y UP,   angle in radians CCW-positive,      velocities m/s
 *   PX_PER_M = 25 → gravity 1500 px/s² becomes 60 m/s².
 *
 * WHY 25 (CONTACT QUALITY FIX — user: "fizik macam ada jarak sikit dari
 * bersentuh"): Box2D resolves contacts in METRES and lets resting bodies
 * keep ~0.015 m of penetration/gap around its linear slop. That error is a
 * CONSTANT in metres, so the pixel error it renders as scales with PX_PER_M:
 *   100 px/m → 1.5 px gap     (visible — stacked/touching sprites separate)
 *    50 px/m → 0.75 px
 *    25 px/m → 0.375 px       (sub-pixel — invisible at any zoom)
 * Everything else (gravity px/s², velocities px/s, density from engine px
 * sizes) is converted through this constant, so gameplay feel in pixels is
 * unchanged — only the metre-scale constants are re-derived, e.g. the
 * restitution threshold stays 200 px/s = 8 m/s at 25 px/m.
 *
 * WASM loading: the UMD builds (Box2D.js / Box2D.simd.js + .wasm) are served
 * from public/wasm/ and loaded via a script tag (see ensureBox2DReady).
 * Until the module arrives, stepPhysicsWorld() returns no contacts and skips
 * simulation (a few frames at most). Call ensureBox2DReady() at game start to
 * warm it up. Tests use box2dNodeLoader.ts which injects the binary straight
 * from node_modules.
 *
 * Fixed timestep: the engine's tick feeds variable dt (clamped 1/15..1/240).
 * Box2D quality requires a FIXED step, so an accumulator runs N × 1/60
 * slices per call (max 4 — heavy slow frames slow the sim, not explode).
 *
 * Ownership contract with the rest of the engine (unchanged):
 *   - DYNAMIC rigidbodies are owned by this world: gravity, contact
 *     response, sleeping, damping. resolveCollisions() (physicsTick.ts)
 *     delegates here and this module writes transforms + velocity-array
 *     entries back.
 *   - applyVelRecursive() must SKIP dynamic bodies (double integration).
 *   - Static/kinematic colliders and sensor-only objects are static or
 *     kinematic bodies. Script-set velocities on static bodies turn them
 *     kinematic so moving platforms carry dynamic objects.
 *   - Contact EVENTS keep the engine's per-frame list semantics
 *     (PhysicsContact[], A→B screen-coord normals from collisionMath) so
 *     the script engine's collision_enter/stay/exit keeps working.
 *   - Wall-slide contract: side contacts (|normal.x| > 0.7) get friction 0
 *     via Box2D's C++ b2ContactListener PreSolve hook; friction applies
 *     only to floor/ceiling contacts (see wallSlideGravity.test.ts).
 *   - Restitution threshold 2 m/s (contact overrides every step): kills
 *     micro-bounce limit cycles so resting objects actually fall asleep.
 */

import { testCollision, aabbBounds } from "./collisionMath";
import { resolveWheelFrame, type WheelFrame, type WheelMoveMode } from "./wheelLimits";
import { getTilemapCollisionCached, tilemapHasCollision } from "./tilemap";
import { composeChildWorld, childLocalFromWorld } from "./childUtils";
import { pushEngineDiagnostic } from "./errorReporter";

export const PX_PER_M = 25;
const FIXED_DT = 1 / 60;
const MAX_SLICES = 4;
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const MAX_SPIN_DEG = 1440; // safety clamp, matches old engine
const CONTACT_SLOP = 1.5; // resting-touch tolerance for the normal fallback
// Restitution cut-off in METRES/SECOND. Kept at 200 px/s across the PX_PER_M
// rescale (200/25 = 8) so micro-bounces below a 2px apex still die instantly
// and resting objects sleep instead of shimmering.
const RESTITUTION_THRESHOLD_MS = 8.0;

export interface PhysicsContact {
  key: string;
  aId: string;
  aName: string;
  bId: string;
  bName: string;
  normalX: number;
  normalY: number;
  overlapX: number;
  overlapY: number;
  sensor: boolean;
}

interface Velocity { id: string; vx: number; vy: number; vrot?: number }

interface BodyEntry {
  body: any;
  kind: "dynamic" | "kinematic" | "static" | "none";
  sig: string;
  obj: any;
  coll: any;
  rb: any;
  hasFixture: boolean;
  grounded: boolean;
  /** True when a script teleported the body this frame (SetTransform) —
   * interpolation must SKIP blending for one write-back so the sprite
   * jumps instantly instead of gliding across the screen. */
  teleported: boolean;
  /** Perubahan transform LOKAL objek pada write-back frame ini (px / darjah)
   * — dipakai fixChildWheelWriteBack untuk tayar yang jadi anak badan ini. */
  wbDx: number;
  wbDy: number;
  wbDrot: number;
  /** Badan TILEMAP (v1.6.0): satu badan statik, BANYAK fixture (segi empat
   * tergabung + segi tiga cerun), tiada komponen collision tunggal. Normal
   * sentuhan diambil daripada manifold Box2D, bukan collisionMath. */
  tilemap: boolean;
}

// === COLLISION LAYER / MASK (v1.5.9 — pola Godot) ===
// Godot 4: collision_layer = lapisan objek BERADA (1–32);
//           collision_mask  = lapisan yang objek LANGGAR (bitmask).
// Hukum Box2D (b2Filter): dua fixture bertindih bila
//   (A.category & B.mask) ≠ 0  DAN  (B.category & A.mask) ≠ 0
// — tepat sama dengan hukum dua-hala Godot. SATU tempat penukaran:
// layer nombor 1–32 → categoryBits 1 << (layer-1); mask → maskBits terus.
export const DEFAULT_COLLISION_LAYER = 1;
export const DEFAULT_COLLISION_MASK = 0xffff; // 65535 = semua lapisan

function collisionCategoryBits(coll: any): number {
  const layer = Math.round(Number(coll?.layer ?? DEFAULT_COLLISION_LAYER));
  if (!Number.isFinite(layer) || layer < 1 || layer > 32) return 1;
  return 1 << (layer - 1);
}

function collisionMaskBits(coll: any): number {
  const mask = Math.round(Number(coll?.mask ?? DEFAULT_COLLISION_MASK));
  if (!Number.isFinite(mask) || mask < 0) return DEFAULT_COLLISION_MASK;
  return Math.min(0xffff, mask);
}

// === WASM module state ===
let box2d: any = null;
let box2dPromise: Promise<boolean> | null = null;

/**
 * Load the Box2D C++ WASM module (idempotent). Resolves true when ready,
 * false on failure.
 *
 * Browser loading strategy: the npm entry of box2d-wasm contains Node-only
 * `require("fs")` branches that Next/Turbopack cannot bundle for the client,
 * so the UMD builds are served as static files from /wasm/ and loaded via a
 * script tag (SIMD variant when the browser supports it, plain otherwise).
 * The factory global is `window.Box2D`. Files live in public/wasm/ — keep
 * them in sync with node_modules/box2d-wasm/dist/umd/.
 * Tests bypass this entirely via box2dNodeLoader.ts (fs + wasmBinary).
 */
export function ensureBox2DReady(): Promise<boolean> {
  if (!box2dPromise) {
    box2dPromise = loadBox2DBrowser()
      .then((m: any) => { box2d = m; return true; })
      .catch((err: any) => {
        console.error("[physics] Box2D WASM failed to load:", err);
        box2dPromise = null;
        return false;
      });
  }
  return box2dPromise;
}

// Same SIMD feature probe box2d-wasm's own entry uses (wasm-feature-detect).
const SIMD_PROBE = new Uint8Array([0,97,115,109,1,0,0,0,1,5,1,96,0,1,123,3,2,1,0,10,10,1,8,0,65,0,253,15,253,98,11]);

// Base URL that served the Box2D script — reused for the .wasm binary.
// Exported games ship wasm/ next to index.html (relative), the site serves
// it from the public/ root (absolute).
let wasmBase = "/wasm/";

function loadScriptOnce(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const doc = document as any;
    const existing = doc.querySelector(`script[data-box2d-src="${src}"]`);
    if (existing) {
      if ((existing as any)._box2dLoaded) resolve();
      else {
        existing.addEventListener("load", () => resolve());
        existing.addEventListener("error", () => reject(new Error("script load failed: " + src)));
      }
      return;
    }
    const s = document.createElement("script");
    s.src = src;
    s.async = true;
    s.dataset.box2dSrc = src;
    (s as any)._box2dLoaded = false;
    s.addEventListener("load", () => { (s as any)._box2dLoaded = true; resolve(); });
    s.addEventListener("error", () => reject(new Error("script load failed: " + src)));
    document.head.appendChild(s);
  });
}

async function loadBox2DBrowser(): Promise<any> {
  if (typeof window === "undefined") throw new Error("Box2D browser loader used outside a browser");
  const w = window as any;
  // Which UMD script actually loaded — used to pick the matching .wasm.
  let loadedFile = "";
  if (typeof w.Box2D !== "function") {
    const hasSIMD = typeof WebAssembly !== "undefined" && WebAssembly.validate(SIMD_PROBE);
    const file = hasSIMD ? "Box2D.simd.js" : "Box2D.js";
    const fallbackFile = hasSIMD ? "Box2D.js" : "Box2D.simd.js";
    // SINGLE-FILE EXPORTS: fully self-contained index.html embeds the Box2D
    // UMD factory source itself (window.__BOX2D_WASM_JS__). Evaluate it
    // synchronously here — zero network, works when the HTML is opened alone
    // (moved out of its folder, previewed from inside a ZIP, content:// on
    // Android, file:// anywhere).
    const preJs = w.__BOX2D_WASM_JS__;
    if (preJs) {
      for (const name of [file, fallbackFile]) {
        const code = preJs[name];
        if (typeof code === "string" && code.length > 0) {
          try {
            const s = document.createElement("script");
            s.textContent = code;
            document.head.appendChild(s); // dynamic inline scripts run synchronously
            loadedFile = name;
            wasmBase = "./wasm/";
            break;
          } catch {
            /* fall through to script-tag loading */
          }
        }
      }
    }
    if (typeof w.Box2D !== "function") {
    // Try relative first (exported packages ship wasm/ beside index.html),
    // then absolute (the editor site serves public/ from the origin root).
    const bases = ["./wasm/", "/wasm/"];
    let loaded = false;
    for (const base of bases) {
      try {
        await loadScriptOnce(base + file);
        wasmBase = base;
        loadedFile = file;
        loaded = true;
        break;
      } catch {
        /* try the next base */
      }
    }
    if (!loaded) {
      // SIMD variant failed (old browser?) — fall back to the plain build.
      for (const base of bases) {
        try {
          await loadScriptOnce(base + fallbackFile);
          wasmBase = base;
          loadedFile = fallbackFile;
          loaded = true;
          break;
        } catch {
          /* try the next base */
        }
      }
    }
    if (!loaded) throw new Error("Box2D script could not be loaded from ./wasm/ or /wasm/");
    }
  }
  if (typeof w.Box2D !== "function") throw new Error("Box2D factory global missing after script load");
  // PRELOADED BINARY (single-file / file:// exports): self-contained exports
  // embed the Box2D .wasm as base64 in the HTML *before* the runtime boots.
  // Emscripten normally fetch()/XHRs the .wasm — BOTH are blocked on the
  // file:// protocol (null origin), which used to leave exported games with
  // no physics at all. Handing Emscripten the bytes directly (Module.wasmBinary)
  // skips the network entirely, so full Box2D physics runs even when the
  // index.html is opened straight from disk.
  let wasmBinary: Uint8Array | undefined;
  try {
    const preload = w.__BOX2D_WASM_BINARY__;
    const wantedWasm = loadedFile
      ? loadedFile.replace(/\.js$/, ".wasm")
      : (WebAssembly.validate(SIMD_PROBE) ? "Box2D.simd.wasm" : "Box2D.wasm");
    const b64 = preload && preload[wantedWasm];
    if (typeof b64 === "string" && b64.length > 0) {
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      wasmBinary = bytes;
    }
  } catch {
    /* no usable preload — fall back to network loading below */
  }
  const factoryOptions: any = { locateFile: (file: string) => (file.endsWith(".wasm") ? wasmBase + file : file) };
  if (wasmBinary) factoryOptions.wasmBinary = wasmBinary;
  return w.Box2D(factoryOptions);
}

/** Test-only: inject a Node-side loader (binary read from node_modules). */
export function injectBox2DLoader(modPromise: Promise<any>): void {
  box2dPromise = modPromise
    .then((m: any) => { box2d = m; return true; })
    .catch((err: any) => { console.error("[physics] injected Box2D failed:", err); return false; });
}

// === MODULE-LEVEL WORLD (one active runtime per page; export runtime and
// tests get their own module instance) ===
let world: any = null;
const registry = new Map<string, BodyEntry>();
const fixtureOwner = new Map<number, string>(); // b2Fixture ptr → obj id
/** Penunjuk fixture milik badan tilemap (lihat PreSolve — had dinding). */
const tilemapFixtures = new Set<number>();
let acc = 0;
let lastWorldGravity: number | null = null;
// Scratch objects created once after load — per-frame allocations avoided.
let V1: any = null;
let V2: any = null;
let WM: any = null;

/** Build the C++ contact listener. ALL four methods must exist as own
 * properties before the JSImpl constructor registers the table. */
function makeListener(): any {
  const listener = Object.create(box2d.JSContactListener.prototype);
  listener.BeginContact = () => {};
  listener.EndContact = () => {};
  listener.PreSolve = (contactPtr: number) => {
    try {
      const contact = box2d.wrapPointer(contactPtr, box2d.b2Contact);
      contact.GetWorldManifold(WM);
      const nx = WM.normal.get_x();
      // ENGINE CONTRACT (platformer): friction only on floor/ceiling
      // contacts; side contacts (walls) are frictionless so a player
      // pressing into a wall keeps falling at full gravity.
      // TILEMAP (v1.6.0): cerun petak segi empat sama ialah TEPAT 45°
      // (|nx| = 0.7071 > 0.7) — dengan had lama cerun tilemap jadi licin
      // sepenuhnya (tayar tak boleh mendaki). Untuk sentuhan dengan tilemap
      // had dinaikkan ke 0.75 (≈48.6°): cerun 45° ada geseran, dinding
      // tegak kekal licin. Sentuhan lain tak berubah.
      let wallLimit = 0.7;
      if (tilemapFixtures.size > 0 &&
          (tilemapFixtures.has(box2d.getPointer(contact.GetFixtureA())) ||
           tilemapFixtures.has(box2d.getPointer(contact.GetFixtureB())))) {
        wallLimit = 0.75;
      }
      if (Math.abs(nx) > wallLimit) contact.SetFriction(0);
      // MICRO-BOUNCE LIMIT CYCLE FIX: bounces under 200 px/s (apex under
      // 2px — invisible) become perfectly inelastic so objects come to
      // REST and sleep instead of shimmering forever. (8 m/s = 200 px/s
      // at PX_PER_M 25 — see the unit comment at the top of this file.)
      contact.SetRestitutionThreshold(RESTITUTION_THRESHOLD_MS);
    } catch {
      /* listener must never throw into the solver */
    }
  };
  listener.PostSolve = () => {};
  box2d.JSContactListener.call(listener);
  return listener;
}

function ensureWorld(worldGravity: number) {
  if (!box2d) return null;
  if (!world) {
    V1 = new box2d.b2Vec2(0, 0);
    V2 = new box2d.b2Vec2(0, 0);
    WM = new box2d.b2WorldManifold();
    world = new box2d.b2World(new box2d.b2Vec2(0, -worldGravity / PX_PER_M));
    world.SetContactListener(makeListener());
    lastWorldGravity = worldGravity;
  }
  // Scripts can change world_gravity mid-run — keep the world in sync.
  if (lastWorldGravity !== worldGravity) {
    // NOTE: b2Vec2.Set() returns void — never chain it into a C++ call.
    V2.Set(0, -worldGravity / PX_PER_M);
    world.SetGravity(V2);
    lastWorldGravity = worldGravity;
  }
  return world;
}

/** Destroy everything (tests / full scene swap). Bodies are freed via
 * DestroyBody; the world object itself is reused across resets (Box2D
 * worlds cannot be cheaply re-created and JS wrappers stay valid). */
export function resetPhysicsWorld() {
  if (world && box2d) {
    for (const [, rec] of wheelJoints) {
      if (rec?.joint) {
        try { world.DestroyJoint(rec.joint); } catch { /* already gone */ }
        rec.joint = null;
        rec.jointKind = null;
      }
    }
    for (const [, entry] of registry) {
      try {
        if (entry.obj) { delete entry.obj._prevT; delete entry.obj._renderT; }
      } catch { /* frozen object — ignore */ }
      try { world.DestroyBody(entry.body); } catch { /* already gone */ }
    }
  }
  registry.clear();
  fixtureOwner.clear();
  tilemapFixtures.clear();
  wheelJoints.clear();
  acc = 0;
  lastWorldGravity = null;
}

// === WHEEL JOINT — SISTEM TAYAR KERETA (Box2D b2WheelJoint) ===
// Tayar disambung ke badan kereta dengan SUSPENSI spring + MOTOR pacuan,
// seperti WheelCollider (Unity) / wheel joint (enjin-enjin lain). Reka bentuk
// "pending-materialize": skrip boleh panggil wheel_joint() bila-bila (sebelum
// step fizik pertama pun) — rekod menunggu di sini dan sambungan dibina pada
// step pertama di mana KEDUA-DUA badan wujud. Bila badan dirosakkan/dibina
// semula (signature change), Box2D memusnahkan sambungan bersama badan dan
// kita bina semula secara automatik — tiada pointer lapuk, tiada crash.
//
// v1.5.11 — HAD KERAS + MOVE X/Y:
//  - Move X / Move Y (lihat wheelLimits.ts): paksi yang OFF dikunci; paksi
//    yang ON bebas antara min..max. Kedua-dua ON → tayar terapung dalam
//    kotak min/max (b2DistanceJoint spring 2D + motor manual).
//  - HAD KERAS (enforceWheelLimits): selepas SETIAP step fizik, anjakan
//    tayar relatif badan kereta dikepit ke dalam had. Solver Box2D sahaja
//    membiarkan tayar terlajak 8–14px pada hentaman kuat (had 3px) — itu
//    aduan "tayar terlepas dari had dev". Kini mustahil secara binaan.
//  - Titik rehat (anchor) + paksi DISIMPAN dalam rekod (chassis-local) supaya
//    bina-semula sambungan di tengah game tidak menganjakkan had.

/** Opsyen wheel_joint() daripada skrip. */
export interface WheelJointOptions {
  axisX?: number;   // paksi suspensi (koordinat enjin, y ke bawah). Default 0.
  axisY?: number;   // Default 1 (menegak) — tayar boleh naik-turun (spring).
  stiffness?: number; // frekuensi spring Hz (0 = keras). Default 4.
  damping?: number;   // nisbah redaman 0..1 (1 = hampir kritikal). Default 0.6.
  collide?: boolean;  // tayar langgar badan sendiri? Default False (Unity-style).
  travel?: number;    // had luncur suspensi px (SIMETRI ±travel, legacy).
  travelMin?: number; // had luncur MIN px sepanjang paksi (arah sangkan = negatif). Default −travel.
  travelMax?: number; // had luncur MAX px sepanjang paksi (arah paksi = positif). Default +travel.
  moveX?: boolean;    // v1.5.11: benarkan gerak kiri/kanan (paksi X badan kereta).
  moveY?: boolean;    // v1.5.11: benarkan gerak naik/turun (paksi Y badan kereta).
  travelMinX?: number; // had X min px (negatif = kiri). Default −travel.
  travelMaxX?: number; // had X max px (positif = kanan). Default +travel.
}

interface WheelJointRecord {
  wheelId: string;
  chassisId: string;
  joint: any; // b2WheelJoint / b2DistanceJoint (embind) atau null bila belum/pembinaan semula
  jointKind: "wheel" | "distance" | null;
  axisX: number;
  axisY: number;
  stiffness: number;
  damping: number;
  collide: boolean;
  travelMin: number; // had luncur min (px, koordinat paksi enjin)
  travelMax: number; // had luncur max (px, koordinat paksi enjin)
  travelMinX: number; // had X min (px) — model Move X/Y
  travelMaxX: number; // had X max (px) — model Move X/Y
  moveX: boolean | null; // null + null = model paksi lama
  moveY: boolean | null;
  speedPxps: number; // kelajuan tanah sasaran px/s (positif = kanan)
  maxTorqueNm: number; // tork maksimum N·m (unit Box2d terus, TIADA skala)
  motorOn: boolean;
  /** Opsyen berubah semasa sambungan hidup → bina semula pada step depan. */
  dirty: boolean;
  /** Had paksi-1 aktif? (model lama: hanya bila max > min, seperti dahulu). */
  limitEnabled: boolean;
  /** Titik rehat tayar dalam ruang LOKAL badan kereta (metre Box2D). */
  hasRest: boolean;
  restLx: number;
  restLy: number;
  /** Paksi 1 & 2 dalam ruang lokal badan kereta (unit, Box2D y-ke-atas). */
  a1x: number; a1y: number;
  a2x: number; a2y: number;
  /** Kunci paksi lama yang sudah ditukar ke ruang lokal (elak kira semula). */
  axisKey: string;
  /** Anjakan semasa (px) sepanjang paksi 1 / 2 — untuk overlay debug. */
  t1: number;
  t2: number;
}

const wheelJoints = new Map<string, WheelJointRecord>(); // kunci: id objek tayar

/** Toleransi had keras: 0.5px. Di bawah ini solver Box2D dibiar menyelesaikan
 * sendiri (elak teleport mikro setiap frame bila kereta berehat di had). */
const WHEEL_CLAMP_TOL_M = 0.5 / PX_PER_M;

/** Radius roda SEBENAR (metre) daripada BENTUK FIZIK tayar pengguna —
 * bulat → radius bentuk; selain itu → separuh tinggi perlanggaran. Tiada
 * nombor ajaib: dipandu geometri objek pengguna sendiri. Lantai 1px hanya
 * mencegah pembahagian dengan sifar. */
function wheelRadiusMetres(entry: { body?: any; coll?: any } | undefined): number {
  try {
    const fix = entry?.body?.GetFixtureList?.();
    const shape = fix?.GetShape?.();
    if (shape && box2d && typeof shape.GetType === "function" && shape.GetType() === box2d.b2Shape.e_circle) {
      const r = Number(shape.get_m_radius?.() ?? shape.m_radius ?? 0);
      if (r > 0) return r;
    }
  } catch { /* bentuk luar jangka — guna fallback geometri di bawah */ }
  const collH = Number(entry?.coll?.height ?? 0);
  return collH > 0 ? collH / 2 / PX_PER_M : 1 / PX_PER_M;
}

/** Kelajuan sudut motor Box2D (rad/s) daripada kelajuan tanah px/s.
 * ω = v / r dengan radius roda sebenar: tayar besar berputar perlahan, tayar
 * kecil pantas — kelajuan kereta KEKAL sama walau saiz tayar berubah.
 * TANDA (handedness): enjin y-ke-bawah vs Box2D y-ke-atas membalikkan arah
 * putaran visual — v positif (kanan) = ω Box2D negatif. Disahkan oleh
 * wheelJointPhysics.test.ts (kereta mesti +x untuk speed +). */
function wheelMotorOmega(rec: WheelJointRecord): number {
  return -((rec.speedPxps / PX_PER_M) / wheelRadiusMetres(registry.get(rec.wheelId)));
}

/** Terapkan keadaan motor rekod pada sambungan Box2D. SATU-SATUNYA tempat
 * unit/tanda ditukar — setWheelJointMotor DAN materializeWheelJoints panggil
 * ini supaya tiada duplikasi konvensyen. (Mod Move X+Y guna b2DistanceJoint
 * yang tiada motor — tork digerakkan manual dalam driveFreeWheelMotors.) */
function applyMotorToJoint(rec: WheelJointRecord) {
  if (!rec.joint || !box2d) return;
  try {
    if (rec.jointKind === "wheel") {
      const wj = box2d.castObject(rec.joint, box2d.b2WheelJoint);
      wj.EnableMotor(rec.motorOn);
      wj.SetMotorSpeed(wheelMotorOmega(rec));
      wj.SetMaxMotorTorque(rec.maxTorqueNm); // N·m terus — TIADA skala tersembunyi
    }
    try { registry.get(rec.wheelId)?.body.SetAwake(true); } catch { /* already gone */ }
    try { registry.get(rec.chassisId)?.body.SetAwake(true); } catch { /* already gone */ }
  } catch {
    // Sambungan mati di tengah frame — dibina semula pada step seterusnya.
    rec.joint = null;
    rec.jointKind = null;
  }
}

function wheelFrameOf(rec: WheelJointRecord): WheelFrame {
  return resolveWheelFrame({
    axisX: rec.axisX, axisY: rec.axisY,
    travelMin: rec.travelMin, travelMax: rec.travelMax,
    travelMinX: rec.travelMinX, travelMaxX: rec.travelMaxX,
    moveX: rec.moveX, moveY: rec.moveY,
  });
}

/**
 * Daftar / kemas kini sambungan tayar. `fresh` = buang rekod lama dahulu
 * (dipakai syncWheelComponents pada permulaan Run supaya had/paksi yang dev
 * baru sunting di Inspector TERUS berkuat kuasa — dahulu sambungan hidup dari
 * Run sebelumnya kekal dengan had LAMA sehingga halaman dimuat semula).
 */
export function requestWheelJoint(wheelId: string, chassisId: string, opts: WheelJointOptions = {}, fresh = false) {
  if (!wheelId || !chassisId || wheelId === chassisId) return;
  if (fresh) clearWheelJoint(wheelId);
  const existing = wheelJoints.get(wheelId);
  if (existing) {
    // Panggilan semula: kemas kini opsyen, kekalkan keadaan motor.
    const before = JSON.stringify([
      existing.chassisId, existing.axisX, existing.axisY, existing.stiffness, existing.damping,
      existing.collide, existing.travelMin, existing.travelMax, existing.travelMinX, existing.travelMaxX,
      existing.moveX, existing.moveY,
    ]);
    if (existing.chassisId !== chassisId) existing.hasRest = false; // badan kereta lain → titik rehat baharu
    existing.chassisId = chassisId;
    existing.axisX = Number(opts.axisX ?? existing.axisX);
    existing.axisY = Number(opts.axisY ?? existing.axisY);
    existing.stiffness = Number(opts.stiffness ?? existing.stiffness);
    existing.damping = Number(opts.damping ?? existing.damping);
    existing.collide = Boolean(opts.collide ?? existing.collide);
    if (opts.moveX !== undefined) existing.moveX = !!opts.moveX;
    if (opts.moveY !== undefined) existing.moveY = !!opts.moveY;
    // Had min/max: travel simetri hanya guna bila min/max TIDAK diberi
    // (backward compatible dengan projek lama yang set travel=).
    const legacyTravel = opts.travel !== undefined ? Number(opts.travel) : null;
    if (opts.travelMin !== undefined) existing.travelMin = Number(opts.travelMin);
    else if (legacyTravel !== null) existing.travelMin = -Math.abs(legacyTravel);
    if (opts.travelMax !== undefined) existing.travelMax = Number(opts.travelMax);
    else if (legacyTravel !== null) existing.travelMax = Math.abs(legacyTravel);
    if (opts.travelMinX !== undefined) existing.travelMinX = Number(opts.travelMinX);
    else if (legacyTravel !== null) existing.travelMinX = -Math.abs(legacyTravel);
    if (opts.travelMaxX !== undefined) existing.travelMaxX = Number(opts.travelMaxX);
    else if (legacyTravel !== null) existing.travelMaxX = Math.abs(legacyTravel);
    const after = JSON.stringify([
      existing.chassisId, existing.axisX, existing.axisY, existing.stiffness, existing.damping,
      existing.collide, existing.travelMin, existing.travelMax, existing.travelMinX, existing.travelMaxX,
      existing.moveX, existing.moveY,
    ]);
    // Opsyen berubah → sambungan hidup dibina semula (dahulu perubahan
    // DIABAIKAN sehingga badan dibina semula — had baharu tak berkuat kuasa).
    if (before !== after) existing.dirty = true;
    return;
  }
  const legacyTravel = Math.abs(Number(opts.travel ?? 10));
  wheelJoints.set(wheelId, {
    wheelId,
    chassisId,
    joint: null,
    jointKind: null,
    axisX: Number(opts.axisX ?? 0),
    axisY: Number(opts.axisY ?? 1),
    stiffness: Number(opts.stiffness ?? 4),
    damping: Math.max(0, Math.min(1, Number(opts.damping ?? 0.6))),
    collide: Boolean(opts.collide ?? false),
    travelMin: opts.travelMin !== undefined ? Number(opts.travelMin) : -legacyTravel,
    travelMax: opts.travelMax !== undefined ? Number(opts.travelMax) : legacyTravel,
    travelMinX: opts.travelMinX !== undefined ? Number(opts.travelMinX) : -legacyTravel,
    travelMaxX: opts.travelMaxX !== undefined ? Number(opts.travelMaxX) : legacyTravel,
    moveX: opts.moveX !== undefined ? !!opts.moveX : null,
    moveY: opts.moveY !== undefined ? !!opts.moveY : null,
    speedPxps: 0,
    maxTorqueNm: 0,
    motorOn: false,
    dirty: false,
    limitEnabled: true,
    hasRest: false,
    restLx: 0, restLy: 0,
    a1x: 0, a1y: -1, a2x: 1, a2y: 0,
    axisKey: "",
    t1: 0, t2: 0,
  });
}

/** Kawalan motor tayar. `speed` = kelajuan tanah sasaran px/s (positif =
 * kanan); `maxTorque` = N·m terus. Pulangkan false bila tiada wheel_joint
 * untuk objek ini (scriptEngine keluarkan amaran kepada pengguna). */
/** SATU TEMPAT penukaran unit suspensi (v1.5.7): masukan dalam unit
 * mesra pengguna (frekuensi Hz, nisbah redaman 0–1), keluaran unit Box2D
 * 2.4 (N/m, kg/s). Formula diambil TERUS daripada b2LinearStiffness Box2D
 * 2.4.1 (src/dynamics/b2_joint.cpp — "Utility to compute linear stiffness
 * values from frequency and damping ratio"):
 *   mass gabungan = jisim terkurang mA·mB/(mA+mB) bila kedua-dua jisim > 0,
 *                   selain itu jisim badan yang dinamik (b2_joint.cpp L44-58);
 *   ω = 2π × f;   k = mass × ω²;   c = 2 × mass × ζ × ω.
 * Lantai jisim 0.05 kg HANYA mencegah pembahagian sifar / spring sifar
 * pada badan tanpa jisim — bukan larasan rasa. Diuji unit dalam
 * wheelComponent.test.ts dengan nilai eksak. */
export function computeSuspensionStiffness(
  massA: number,
  massB: number,
  freqHz: number,
  dampingRatio: number,
): { stiffness: number; damping: number } {
  let mass: number;
  if (massA > 0 && massB > 0) mass = (massA * massB) / (massA + massB);
  else if (massA > 0) mass = massA;
  else mass = massB;
  mass = Math.max(0.05, mass);
  const omega = 2 * Math.PI * Math.max(0, freqHz);
  const stiffness = mass * omega * omega;
  const damping = 2 * mass * Math.max(0, Math.min(1, dampingRatio)) * omega;
  return { stiffness, damping };
}

/** Komponen "wheel" (Inspector) → wheel joint fizik TANPA skrip. Imbas
 * rekursif (root + anak) dan requestWheelJoint untuk setiap objek dengan
 * komponen wheel. Target = komponen targetId; jika kosong → parent objek
 * (tayar sebagai anak badan kereta di Hierarchy — pola Godot
 * VehicleWheel3D). Rekod komponen SENTIASA dibina segar (fresh) supaya
 * suntingan Inspector berkuat kuasa pada Run seterusnya; skrip wheel_joint()
 * pada objek sama masih boleh override selepas ini. Pulangkan bilangan
 * sambungan yang direquest. */
export function syncWheelComponents(objects: any[]): number {
  let requested = 0;
  const visit = (obj: any, parentObj: any) => {
    const comp = (obj.components || []).find((c: any) => c.type === "wheel");
    if (comp) {
      const targetId = comp.targetId || parentObj?.id || obj.parentId;
      if (targetId && targetId !== obj.id) {
        requestWheelJoint(obj.id, targetId, {
          axisX: comp.axisX,
          axisY: comp.axisY,
          stiffness: comp.stiffness,
          damping: comp.damping,
          collide: comp.collide,
          travel: comp.travel,
          travelMin: comp.travelMin,
          travelMax: comp.travelMax,
          moveX: comp.moveX ?? undefined,
          moveY: comp.moveY ?? undefined,
          travelMinX: comp.travelMinX,
          travelMaxX: comp.travelMaxX,
        }, true);
        requested++;
      } else {
        // DIAGNOSTIK (bug laporan pengguna "wheel di tayar glitch"): komponen
        // wheel tanpa chassis boleh dicapai = sambungan TIDAK dibina — tayar
        // jatuh bebas MELAMPAUI semua had suspensi (bukan bug had; sambungan
        // memang tak wujud). Pesan English (konvensyen errorReporter) —
        // keluar dalam Debug Run console melalui engine diagnostics queue.
        const msg = `Wheel "${obj.name || obj.id}" has a wheel component but no chassis target — it will fall freely past its travel limits. Add it as a CHILD of the car body (Target = parent), or set the wheel component's Target chassis in the Inspector.`;
        console.warn(`[wheel] ${msg}`);
        pushEngineDiagnostic(`wheel-no-chassis:${obj.id}`, msg);
      }
    }
    for (const child of obj.children || []) visit(child, obj);
  };
  for (const o of objects || []) visit(o, null);
  return requested;
}

export function setWheelJointMotor(wheelId: string, speed?: number, maxTorque?: number): boolean {
  const rec = wheelJoints.get(wheelId);
  if (!rec) return false;
  if (speed !== undefined) rec.speedPxps = Number(speed) || 0;
  if (maxTorque !== undefined) rec.maxTorqueNm = Math.max(0, Number(maxTorque) || 0);
  rec.motorOn = rec.maxTorqueNm > 0;
  applyMotorToJoint(rec);
  return true;
}

/** Tolak had rekod ke sambungan Box2D yang hidup (tanpa bina semula). */
function applyLimitsToJoint(rec: WheelJointRecord) {
  if (!rec.joint || !box2d) return;
  const frame = wheelFrameOf(rec);
  try {
    if (rec.jointKind === "wheel") {
      const wj = box2d.castObject(rec.joint, box2d.b2WheelJoint);
      wj.EnableLimit(rec.limitEnabled);
      // Translation Box2D positif = arah paksi enjin positif (lihat
      // materializeWheelJoints) → SetLimits(min, max) terus.
      wj.SetLimits(frame.lo1 / PX_PER_M, frame.hi1 / PX_PER_M);
    }
    // Mod Move X+Y (b2DistanceJoint): tiada had dalam sambungan — kotak had
    // dikuatkuasakan sepenuhnya oleh enforceWheelLimits, yang membaca rekod.
    registry.get(rec.wheelId)?.body.SetAwake(true);
    registry.get(rec.chassisId)?.body.SetAwake(true);
  } catch {
    rec.joint = null; // sambungan mati — dibina semula dengan rekod baharu
    rec.jointKind = null;
  }
}

/** Mod Move X+Y: b2DistanceJoint dipakai sebagai SPRING 2D sahaja. Panjang
 * maksimumnya sengaja sangat besar (tiada "tali") — tali yang ketat pernah
 * diuji dan ia menarik tayar ke atas bila tayar ditekan ke dinding had X,
 * menghalangnya turun ke had Y. Had kotak = enforceWheelLimits sahaja. */
const FREE_WHEEL_MAX_LENGTH_M = 1e4;

/** Kawalan runtime had suspensi (v1.5.9): `min`/`max` dalam px sepanjang
 * paksi suspensi (koordinat enjin — positif = arah paksi; model Move X/Y:
 * paksi Y, negatif = atas). `minX`/`maxX` (v1.5.11) = had paksi X. Kemas kini
 * rekod + sambungan hidup TERUS tanpa bina semula badan. Pulangkan false
 * bila tiada wheel_joint (scriptEngine beri amaran). */
export function setWheelJointLimits(wheelId: string, min?: number, max?: number, minX?: number, maxX?: number): boolean {
  const rec = wheelJoints.get(wheelId);
  if (!rec) return false;
  if (min !== undefined) rec.travelMin = Number(min) || 0;
  if (max !== undefined) rec.travelMax = Number(max) || 0;
  if (rec.travelMax < rec.travelMin) {
    const t = rec.travelMin; rec.travelMin = rec.travelMax; rec.travelMax = t;
  }
  if (minX !== undefined) rec.travelMinX = Number(minX) || 0;
  if (maxX !== undefined) rec.travelMaxX = Number(maxX) || 0;
  if (rec.travelMaxX < rec.travelMinX) {
    const t = rec.travelMinX; rec.travelMinX = rec.travelMaxX; rec.travelMaxX = t;
  }
  rec.limitEnabled = true; // set_wheel_limits sentiasa mengaktifkan had (seperti v1.5.9)
  applyLimitsToJoint(rec);
  return true;
}

export function hasWheelJoint(wheelId: string): boolean {
  return wheelJoints.has(wheelId);
}

/** Return true if Box2D currently holds a live body for the given object ID. */
export function hasPhysicsBody(objId: string): boolean {
  return registry.has(objId);
}

/** Flatten object tree (stamping parent refs) and invoke syncBodies if Box2D world is ready. */
export function syncPhysicsBodies(objects: any[], velocities: Velocity[] = [], worldGravity = 1500): boolean {
  if (!world) return false;
  const flat: any[] = [];
  const visit = (list: any[], parent: any | null) => {
    for (const o of list || []) {
      if (!o || !o.id) continue;
      if (parent) stampParentRef(o, parent);
      flat.push(o);
      if (Array.isArray(o.children) && o.children.length > 0) {
        visit(o.children, o);
      }
    }
  };
  visit(objects || [], null);
  const velMap = new Map<string, Velocity>();
  for (let i = 0; i < velocities.length; i++) velMap.set(velocities[i].id, velocities[i]);
  syncBodies(flat, velMap, worldGravity);
  return true;
}

/** Buang permintaan sambungan tayar (destroy_obj memanggil ini supaya
 * rekod tidak bergantung semula bila objek sama id dicipta semula). */
export function clearWheelJoint(wheelId: string) {
  const rec = wheelJoints.get(wheelId);
  if (rec?.joint && world && box2d) {
    try { world.DestroyJoint(rec.joint); } catch { /* already gone */ }
  }
  wheelJoints.delete(wheelId);
}

/** Maklumat had tayar untuk overlay Debug Run (RunPreview). Semua nilai
 * dalam px enjin (y ke bawah), dalam ruang LOKAL badan kereta: titik rehat
 * relatif pusat collider badan kereta, paksi unit, had & anjakan semasa. */
export interface WheelDebugInfo {
  wheelId: string;
  chassisId: string;
  mode: WheelMoveMode;
  restX: number; restY: number;
  a1x: number; a1y: number;
  a2x: number; a2y: number;
  lo1: number; hi1: number; lo2: number; hi2: number;
  t1: number; t2: number;
  limitEnabled: boolean;
  radius: number;
}

export function getWheelDebugInfo(): WheelDebugInfo[] {
  const out: WheelDebugInfo[] = [];
  for (const rec of wheelJoints.values()) {
    if (!rec.joint || !rec.hasRest) continue;
    const frame = wheelFrameOf(rec);
    out.push({
      wheelId: rec.wheelId,
      chassisId: rec.chassisId,
      mode: frame.mode,
      restX: rec.restLx * PX_PER_M, restY: -rec.restLy * PX_PER_M,
      a1x: rec.a1x, a1y: -rec.a1y,
      a2x: rec.a2x, a2y: -rec.a2y,
      lo1: frame.lo1, hi1: frame.hi1, lo2: frame.lo2, hi2: frame.hi2,
      t1: rec.t1, t2: rec.t2,
      limitEnabled: rec.limitEnabled,
      radius: wheelRadiusMetres(registry.get(rec.wheelId)) * PX_PER_M,
    });
  }
  return out;
}

/** Bina sambungan tertunda yang kedua-dua badannya sudah wujud. Dipanggil
 * dalam stepPhysicsWorld selepas syncBodies — sekali per frame, murah. */
function materializeWheelJoints() {
  if (!box2d || !world) return;
  for (const rec of wheelJoints.values()) {
    const wheelEntry = registry.get(rec.wheelId);
    const chassisEntry = registry.get(rec.chassisId);
    if (!wheelEntry || !chassisEntry) {
      // Badan belum wujud ATAU baru dirosakkan (DestroyBody memusnahkan
      // sambungan sekali) → buang pointer lapuk; bila kedua-duanya kembali,
      // sambungan dibina semula di sini secara automatik.
      rec.joint = null;
      rec.jointKind = null;
      // DIAGNOSTIK: chassis direkodkan tetapi TIDAK berbadan fizik (tiada
      // Rigidbody) → sambungan takkan pernah terbina → tayar jatuh bebas
      // melampaui had. Beri amaran yang nampak dalam Debug Run console.
      if (!chassisEntry && wheelEntry) {
        const chassisName = registry.get(rec.chassisId)?.obj?.name || rec.chassisId;
        const wheelName = wheelEntry.obj?.name || rec.wheelId;
        pushEngineDiagnostic(`wheel-no-body:${rec.wheelId}`, `Wheel "${wheelName}" targets chassis "${chassisName}" which has no physics body — add a Rigidbody component to it, or parent the wheel directly to the car body.`);
      }
      continue;
    }
    if (rec.joint && rec.dirty) {
      // Opsyen berubah (skrip wheel_joint() dipanggil semula) → bina semula
      // dengan titik rehat yang SAMA.
      try { world.DestroyJoint(rec.joint); } catch { /* already gone */ }
      rec.joint = null;
      rec.jointKind = null;
    }
    rec.dirty = false;
    if (rec.joint) continue; // sudah hidup
    try {
      const frame = wheelFrameOf(rec);
      const chassisBody = chassisEntry.body;
      const wheelBody = wheelEntry.body;
      // TITIK REHAT: pusat tayar semasa sambungan PERTAMA dibina, disimpan
      // dalam ruang lokal badan kereta. Bina-semula (mass/layer berubah di
      // tengah game) guna titik yang sama — had tak teranjak.
      if (!rec.hasRest) {
        const wp = wheelBody.GetPosition();
        V1.Set(wp.get_x(), wp.get_y());
        const lp = chassisBody.GetLocalPoint(V1);
        rec.restLx = lp.get_x();
        rec.restLy = lp.get_y();
        rec.hasRest = true;
        rec.axisKey = "";
      }
      // PAKSI (ruang lokal badan kereta, Box2D y-ke-atas → y enjin dibalik).
      const axisKey = frame.chassisLocal ? `local:${frame.mode}` : `world:${frame.a1.x},${frame.a1.y}`;
      if (rec.axisKey !== axisKey) {
        if (frame.chassisLocal) {
          rec.a1x = frame.a1.x; rec.a1y = -frame.a1.y;
          rec.a2x = frame.a2.x; rec.a2y = -frame.a2.y;
        } else {
          // Model lama: paksi DUNIA semasa sambungan dibina (x, y-ke-bawah)
          // → Box2D (x, −y), ditukar sekali ke ruang lokal badan kereta.
          V1.Set(frame.a1.x, -frame.a1.y);
          const la = chassisBody.GetLocalVector(V1);
          rec.a1x = la.get_x(); rec.a1y = la.get_y();
          rec.a2x = -rec.a1y; rec.a2y = rec.a1x;
        }
        rec.axisKey = axisKey;
      }
      // SUSPENSI — SATU TEMPAT penukaran unit (v1.5.7): skrip/UI guna Hz +
      // nisbah redaman; Box2D 2.4 mahu N/m + kg/s. Formula diambil TERUS
      // daripada b2LinearStiffness (Box2D 2.4.1 src/dynamics/b2_joint.cpp),
      // termasuk JISIM TERKURANG mA·mB/(mA+mB) — bukan jisim chassis sahaja
      // (pepijat v1.5.6 yang dibetulkan dalam semakan ini).
      const susp = computeSuspensionStiffness(
        Number(chassisBody.GetMass?.() ?? 0) || 0,
        Number(wheelBody.GetMass?.() ?? 0) || 0,
        rec.stiffness,
        rec.damping,
      );
      if (frame.mode === "both") {
        // MOVE X + MOVE Y: tayar terapung dalam kotak had. b2WheelJoint hanya
        // satu paksi, jadi guna b2DistanceJoint panjang-rehat 0 = spring 2D
        // isotropik (F = −k·d) dengan redaman, putaran bebas. Had kotak
        // dikuatkuasakan enforceWheelLimits; motor oleh driveFreeWheelMotors.
        const def = new box2d.b2DistanceJointDef();
        def.set_bodyA(chassisBody);
        def.set_bodyB(wheelBody);
        def.localAnchorA.Set(rec.restLx, rec.restLy);
        def.localAnchorB.Set(0, 0);
        def.collideConnected = rec.collide;
        def.length = 0;
        def.minLength = 0;
        def.maxLength = FREE_WHEEL_MAX_LENGTH_M;
        def.stiffness = susp.stiffness;
        def.damping = susp.damping;
        rec.limitEnabled = true;
        rec.joint = world.CreateJoint(def);
        rec.jointKind = "distance";
        def.__destroy__();
      } else {
        const def = new box2d.b2WheelJointDef();
        def.set_bodyA(chassisBody);
        def.set_bodyB(wheelBody);
        def.localAnchorA.Set(rec.restLx, rec.restLy);
        def.localAnchorB.Set(0, 0); // pusat tayar
        def.localAxisA.Set(rec.a1x, rec.a1y);
        def.collideConnected = rec.collide; // default False: tayar tak langgar kereta sendiri
        def.stiffness = susp.stiffness;
        def.damping = susp.damping;
        // HAD luncur suspensi (metre) — MIN/MAX TAK SIMETRI (v1.5.9).
        // Tanda DISEMAK dengan b2WheelJoint::GetJointTranslation: translation
        // = proyeksi (anchor_tayar − anchor_chassis) pada paksi. Paksi Box2D
        // (0,−1) menunjuk KE BAWAH dunia (sama arah fizikal dengan paksi enjin
        // (0,1) — penukaran y membalikkan representasi, bukan arah dunia).
        // Jadi translation positif = displacement enjin POSITIF sepanjang
        // paksi → lower = min, upper = max (terus, tiada balikan).
        // Model lama: had hanya aktif bila max > min (kelakuan v1.5.9 kekal).
        // Model Move X/Y: SENTIASA aktif — min = max = 0 bermaksud terkunci.
        const minM = frame.lo1 / PX_PER_M;
        const maxM = frame.hi1 / PX_PER_M;
        rec.limitEnabled = frame.mode === "legacy" ? maxM > minM : true;
        def.enableLimit = rec.limitEnabled;
        def.lowerTranslation = minM;
        def.upperTranslation = maxM;
        rec.joint = world.CreateJoint(def);
        rec.jointKind = "wheel";
        def.__destroy__();
      }
      // FIX (bug laporan pengguna: "tayar jatuh lebih laju dari kereta"):
      // 1) gravityScale tayar = gravityScale badan kereta — tanpa ini tayar
      //    (rb.gravity 1) jatuh laju daripada kereta (rb.gravity ≠ 1) dan
      //    suspensi terus keta; 2) tayar mewarisi halaju kereta semasa
      //    sambungan dibina (mencipta di tengah-jatuh tak melenting).
      try {
        const chassisGs = Number(chassisEntry.rb?.gravity ?? 1);
        if (Number(wheelBody.GetGravityScale?.() ?? 1) !== chassisGs) {
          wheelBody.SetGravityScale(chassisGs);
        }
        const cv = chassisBody.GetLinearVelocity();
        const cvx = cv.get_x(), cvy = cv.get_y();
        const wv = wheelBody.GetLinearVelocity();
        if (Math.abs(cvx - wv.get_x()) > 1e-6 || Math.abs(cvy - wv.get_y()) > 1e-6) {
          const inherit = new box2d.b2Vec2(cvx, cvy);
          wheelBody.SetLinearVelocity(inherit);
          inherit.__destroy__();
        }
        wheelBody.SetAwake(true);
      } catch { /* badan sudah tiada — dibina semula step depan */ }
      applyMotorToJoint(rec); // motor + kebangkongan badan — konvensyen SATU tempat
    } catch (err) {
      rec.joint = null;
      rec.jointKind = null;
      console.error("[physics] wheel_joint failed:", err);
    }
  }
}

/** Motor manual untuk mod Move X+Y (b2DistanceJoint tiada motor). Formula
 * sama dengan motor b2WheelJoint: impuls sudut = −Ċ / (1/I_A + 1/I_B),
 * dikepit pada ±maxTorque·dt. Dipanggil SEBELUM setiap world.Step. */
function driveFreeWheelMotors() {
  for (const rec of wheelJoints.values()) {
    if (rec.jointKind !== "distance" || !rec.joint || !rec.motorOn) continue;
    const we = registry.get(rec.wheelId);
    const ce = registry.get(rec.chassisId);
    if (!we || !ce || we.kind !== "dynamic") continue;
    try {
      const iB = Number(we.body.GetInertia()) || 0;
      const iA = ce.kind === "dynamic" ? Number(ce.body.GetInertia()) || 0 : 0;
      const invB = iB > 0 ? 1 / iB : 0;
      const invA = iA > 0 ? 1 / iA : 0;
      if (invA + invB <= 0) continue;
      const cdot = we.body.GetAngularVelocity() - ce.body.GetAngularVelocity() - wheelMotorOmega(rec);
      const maxImpulse = rec.maxTorqueNm * FIXED_DT;
      const impulse = Math.max(-maxImpulse, Math.min(maxImpulse, -cdot / (invA + invB)));
      if (impulse === 0) continue;
      we.body.ApplyAngularImpulse(impulse, true);
      if (invA > 0) ce.body.ApplyAngularImpulse(-impulse, true);
    } catch { /* badan mati di tengah frame — dibina semula step depan */ }
  }
}

/** true bila menolak tayar sepanjang (cx, cy) akan menekannya MASUK ke
 * objek lain yang sedang disentuh (cth. lantai). Normal manifold Box2D
 * menunjuk A → B; kita balikkan supaya sentiasa "objek lain → tayar". */
function wheelBlockedAlong(wheelBody: any, chassisBody: any, cx: number, cy: number): boolean {
  const len = Math.hypot(cx, cy);
  if (len < 1e-9) return false;
  const wheelPtr = box2d.getPointer(wheelBody);
  const chassisPtr = box2d.getPointer(chassisBody);
  let edge = wheelBody.GetContactList();
  let guard = 0;
  while (edge && box2d.getPointer(edge) && guard++ < 64) {
    const contact = edge.get_contact();
    const other = edge.get_other();
    if (contact.IsTouching() && contact.IsEnabled() && box2d.getPointer(other) !== chassisPtr) {
      const fa = contact.GetFixtureA();
      const fb = contact.GetFixtureB();
      if (!fa.IsSensor() && !fb.IsSensor()) {
        contact.GetWorldManifold(WM);
        let nx = WM.normal.get_x();
        let ny = WM.normal.get_y();
        if (box2d.getPointer(fb.GetBody()) !== wheelPtr) { nx = -nx; ny = -ny; }
        if ((cx * nx + cy * ny) / len < -0.3) return true;
      }
    }
    edge = edge.get_next();
  }
  return false;
}

/** Ukuran satu tayar relatif badan keretanya (ruang dunia Box2D, metre). */
interface WheelMeasure {
  rec: WheelJointRecord;
  wheelBody: any;
  chassisBody: any;
  chassisDyn: boolean;
  /** Titik rehat (dunia). */
  ax: number; ay: number;
  /** Paksi 1 & 2 (dunia, unit). */
  a1wx: number; a1wy: number;
  a2wx: number; a2wy: number;
  /** Anjakan semasa & lebihan di luar had (0 = dalam had / dalam toleransi). */
  t1: number; t2: number;
  e1: number; e2: number;
  blocked: boolean;
}

function measureWheel(rec: WheelJointRecord): WheelMeasure | null {
  if (!rec.joint || !rec.hasRest) return null;
  const we = registry.get(rec.wheelId);
  const ce = registry.get(rec.chassisId);
  if (!we || !ce) return null;
  const wheelBody = we.body;
  const chassisBody = ce.body;
  const cp = chassisBody.GetPosition();
  const cpx = cp.get_x(), cpy = cp.get_y();
  const ca = chassisBody.GetAngle();
  const cc = Math.cos(ca), cs = Math.sin(ca);
  const wp = wheelBody.GetPosition();
  const wpx = wp.get_x(), wpy = wp.get_y();
  const ax = cpx + cc * rec.restLx - cs * rec.restLy;
  const ay = cpy + cs * rec.restLx + cc * rec.restLy;
  const a1wx = cc * rec.a1x - cs * rec.a1y, a1wy = cs * rec.a1x + cc * rec.a1y;
  const a2wx = cc * rec.a2x - cs * rec.a2y, a2wy = cs * rec.a2x + cc * rec.a2y;
  const dx = wpx - ax, dy = wpy - ay;
  const t1 = dx * a1wx + dy * a1wy;
  const t2 = dx * a2wx + dy * a2wy;
  rec.t1 = t1 * PX_PER_M;
  rec.t2 = t2 * PX_PER_M;
  let e1 = 0, e2 = 0;
  if (we.kind === "dynamic") { // tayar bukan dinamik — tiada apa boleh digerakkan
    const frame = wheelFrameOf(rec);
    if (rec.limitEnabled) {
      const lo = frame.lo1 / PX_PER_M, hi = frame.hi1 / PX_PER_M;
      e1 = t1 - Math.max(lo, Math.min(hi, t1));
    }
    const lo2 = frame.lo2 / PX_PER_M, hi2 = frame.hi2 / PX_PER_M;
    e2 = t2 - Math.max(lo2, Math.min(hi2, t2));
    if (Math.abs(e1) <= WHEEL_CLAMP_TOL_M) e1 = 0;
    if (Math.abs(e2) <= WHEEL_CLAMP_TOL_M) e2 = 0;
  }
  return {
    rec, wheelBody, chassisBody, chassisDyn: ce.kind === "dynamic",
    ax, ay, a1wx, a1wy, a2wx, a2wy, t1, t2, e1, e2, blocked: false,
  };
}

/**
 * HAD KERAS tayar (v1.5.11) — dipanggil SELEPAS setiap world.Step.
 *
 * Ukur anjakan pusat tayar daripada titik rehat dalam bingkai badan kereta
 * (t1 sepanjang paksi 1, t2 sepanjang paksi 2). Jika melebihi had + 0.5px:
 *   A. HALAJU relatif yang masih menuju keluar had dimatikan dengan impuls
 *      tak-anjal di titik sambungan (momentum terpelihara antara tayar &
 *      badan kereta). Beberapa lelaran berjujukan atas SEMUA tayar supaya
 *      kereta dua tayar yang mendarat rata tidak dipusing oleh tayar yang
 *      kebetulan diproses dahulu.
 *   B. KEDUDUKAN dibetulkan terus ke had. Biasanya tayar yang digerakkan;
 *      tetapi jika itu akan menekan tayar MASUK ke lantai (tayar disokong
 *      dan badan kereta yang menghempap), badan kereta yang diangkat —
 *      macam bump-stop sebenar.
 * Hasil: pada akhir setiap step fizik, tayar TIDAK PERNAH berada > 0.5px di
 * luar had dev — hentaman kuat, jatuh tinggi atau lantunan sekalipun.
 */
const WHEEL_CLAMP_VELOCITY_ITERATIONS = 4;

/** (v2.0.5) TALI KESELAMATAN: selepas had suspensi dikuatkuasakan, kekunci
 * pusat tayar dalam kotak MESIN di sekeliling titik rehat (chassis-local).
 * Kalau solver pernah meletup (hentaman melampau/teleport), tayar TIDAKKAN
 * terpelanting jauh dari badan kereta — di-snap balik ke sempadan dan
 * halajunya diredam. Selepas fix frame-live write-back ni jarang terpicu;
 * ia jaminan keras laporan "tayar glitch terpelanting jauh" tidak berulang. */
const WHEEL_CONTAIN_MARGIN_PX = 40;
function containWheels() {
  if (!box2d || !world || wheelJoints.size === 0 || !V1 || !V2) return;
  for (const rec of wheelJoints.values()) {
    if (!rec.joint) continue;
    const we = registry.get(rec.wheelId);
    const ce = registry.get(rec.chassisId);
    if (!we?.body || !ce?.body) continue;
    try {
      const wp = we.body.GetPosition();
      V1.Set(wp.get_x(), wp.get_y());
      const local = ce.body.GetLocalPoint(V1);
      const dx = local.get_x() - rec.restLx;
      const dy = local.get_y() - rec.restLy;
      const travelPx = Math.max(Math.abs(Number(rec.travelMax) || 0), Math.abs(Number(rec.travelMin) || 0));
      const boundM = (travelPx + WHEEL_CONTAIN_MARGIN_PX) / PX_PER_M;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist <= boundM || dist < 1e-9) continue;
      const k = boundM / dist;
      V1.Set(rec.restLx + dx * k, rec.restLy + dy * k);
      const worldPt = ce.body.GetWorldPoint(V1);
      V2.Set(worldPt.get_x(), worldPt.get_y());
      we.body.SetTransform(V2, we.body.GetAngle());
      // Redam separuh halaju tayar — buang tenaga letupan solver.
      const v = we.body.GetLinearVelocity();
      V1.Set(v.get_x() * 0.5, v.get_y() * 0.5);
      we.body.SetLinearVelocity(V1);
    } catch { /* badan mati di tengah frame */ }
  }
}

function enforceWheelLimits() {
  if (!box2d || !world || wheelJoints.size === 0) return;
  let violated: WheelMeasure[] | null = null;
  for (const rec of wheelJoints.values()) {
    try {
      const m = measureWheel(rec);
      if (!m || (m.e1 === 0 && m.e2 === 0)) continue;
      // Vektor pembetulan TAYAR = −(lebihan). Tayar tersekat ke arah itu?
      m.blocked = m.chassisDyn && wheelBlockedAlong(
        m.wheelBody, m.chassisBody,
        -(m.e1 * m.a1wx + m.e2 * m.a2wx),
        -(m.e1 * m.a1wy + m.e2 * m.a2wy),
      );
      (violated || (violated = [])).push(m);
    } catch { /* badan/sambungan mati di tengah frame — dibina semula step depan */ }
  }
  if (!violated) return;

  // A) HALAJU — impuls berjujukan (sequential impulses) atas semua tayar.
  for (let iter = 0; iter < WHEEL_CLAMP_VELOCITY_ITERATIONS; iter++) {
    for (let i = 0; i < violated.length; i++) {
      const m = violated[i];
      try {
        const invMw = 1 / Math.max(1e-6, Number(m.wheelBody.GetMass()) || 0);
        const invMc = m.chassisDyn ? 1 / Math.max(1e-6, Number(m.chassisBody.GetMass()) || 0) : 0;
        const iC = m.chassisDyn ? Number(m.chassisBody.GetInertia()) || 0 : 0;
        const invIc = iC > 0 ? 1 / iC : 0;
        const com = m.chassisBody.GetWorldCenter();
        const rx = m.ax - com.get_x(), ry = m.ay - com.get_y();
        for (let k = 0; k < 2; k++) {
          const e = k === 0 ? m.e1 : m.e2;
          if (e === 0) continue;
          const sgn = e > 0 ? 1 : -1;
          const nx = sgn * (k === 0 ? m.a1wx : m.a2wx);
          const ny = sgn * (k === 0 ? m.a1wy : m.a2wy);
          const wv = m.wheelBody.GetLinearVelocity();
          const wvx = wv.get_x(), wvy = wv.get_y();
          V1.Set(m.ax, m.ay);
          const cv = m.chassisBody.GetLinearVelocityFromWorldPoint(V1);
          const vrel = (wvx - cv.get_x()) * nx + (wvy - cv.get_y()) * ny;
          if (vrel <= 1e-6) continue; // sudah bergerak balik ke dalam had
          const rn = rx * ny - ry * nx;
          const kC = invMc + invIc * rn * rn;
          if (m.blocked && kC > 0) {
            // Tayar disokong (lantai) → badan kereta sahaja yang menyerap.
            const j = vrel / kC;
            V1.Set(j * nx, j * ny);
            V2.Set(m.ax, m.ay);
            m.chassisBody.ApplyLinearImpulse(V1, V2, true);
          } else {
            const j = vrel / (invMw + kC);
            V1.Set(-j * nx, -j * ny);
            m.wheelBody.ApplyLinearImpulseToCenter(V1, true);
            if (kC > 0) {
              V1.Set(j * nx, j * ny);
              V2.Set(m.ax, m.ay);
              m.chassisBody.ApplyLinearImpulse(V1, V2, true);
            }
          }
        }
      } catch { /* badan mati di tengah frame */ }
    }
  }

  // B) KEDUDUKAN — ukur semula (badan kereta mungkin sudah diangkat oleh
  // tayar sebelumnya dalam senarai) dan betulkan terus ke had.
  for (let i = 0; i < violated.length; i++) {
    const was = violated[i];
    try {
      const m = measureWheel(was.rec);
      if (!m || (m.e1 === 0 && m.e2 === 0)) continue;
      const fixX = -(m.e1 * m.a1wx + m.e2 * m.a2wx);
      const fixY = -(m.e1 * m.a1wy + m.e2 * m.a2wy);
      if (was.blocked) {
        const cp = m.chassisBody.GetPosition();
        V2.Set(cp.get_x() - fixX, cp.get_y() - fixY);
        m.chassisBody.SetTransform(V2, m.chassisBody.GetAngle());
      } else {
        const wp = m.wheelBody.GetPosition();
        V2.Set(wp.get_x() + fixX, wp.get_y() + fixY);
        m.wheelBody.SetTransform(V2, m.wheelBody.GetAngle());
      }
      was.rec.t1 = (m.t1 - m.e1) * PX_PER_M;
      was.rec.t2 = (m.t2 - m.e2) * PX_PER_M;
    } catch { /* badan mati di tengah frame */ }
  }
}

/** Rantaian objek dari `root` turun ke PARENT `target` (inklusif root), atau
 * null jika `target` bukan keturunan `root`. */
function ancestorChain(root: any, target: any, depth = 0): any[] | null {
  const kids = root?.children;
  if (!kids || kids.length === 0 || depth > 16) return null;
  for (let i = 0; i < kids.length; i++) {
    if (kids[i] === target) return [root];
  }
  for (let i = 0; i < kids.length; i++) {
    const sub = ancestorChain(kids[i], target, depth + 1);
    if (sub) { sub.unshift(root); return sub; }
  }
  return null;
}

function getComps(obj: any) {
  const comps = obj?.components;
  let rb: any = null, coll: any = null;
  if (comps) {
    for (let k = 0; k < comps.length; k++) {
      const c = comps[k];
      if (c.type === "rigidbody") rb = c;
      else if (c.type === "collision") coll = c;
      if (rb && coll) break;
    }
  }
  return { rb, coll };
}

/**
 * Body kind for an object, honouring the "scripted velocity turns static
 * into kinematic" rule (moving platforms).
 */
function bodyKindOf(obj: any, rb: any, coll: any, vel: Velocity | undefined): "dynamic" | "kinematic" | "static" | "none" {
  // TILEMAP: dinding statik selagi ada sel ber-collision (kinematik jika
  // skrip memberi halaju — platform bergerak daripada petak). tilemapHasCollision
  // sudah di-cache per (data, rev) dalam lib/tilemap.
  if (obj && obj.type === "tilemap") {
    if (!tilemapHasCollision(obj.tilemap)) return "none";
    return vel && (vel.vx !== 0 || vel.vy !== 0 || (vel.vrot || 0) !== 0) ? "kinematic" : "static";
  }
  const hasFixture = !!(coll && (!rb || rb.sensorType !== "none"));
  if (rb && rb.bodyType === "dynamic") return "dynamic";
  if (rb && rb.bodyType === "kinematic") return hasFixture ? "kinematic" : "none";
  if (rb && rb.bodyType === "static") return hasFixture ? ((vel && (vel.vx !== 0 || vel.vy !== 0 || (vel.vrot || 0) !== 0)) ? "kinematic" : "static") : "none";
  // No rigidbody: a plain collider is a static wall; anything else is not simulated.
  return hasFixture ? "static" : "none";
}

function shapeSignature(coll: any): string {
  if (!coll) return "";
  const type = coll.collisionType || "box";
  if (type === "circle") {
    const d = Math.max(5, Number(coll.width || coll.height || 50));
    return `circle:${d}`;
  }
  if (type === "polygon" && Array.isArray(coll.points) && coll.points.length >= 3) {
    const pts = coll.points.map((p: any) => `${Number(p.x || 0).toFixed(2)},${Number(p.y || 0).toFixed(2)}`).join(";");
    return `polygon:${pts}`;
  }
  return `box:${Number(coll.width || 50)}x${Number(coll.height || 50)}`;
}

function signatureOf(obj: any, rb: any, coll: any, kind: string): string {
  return JSON.stringify([
    kind,
    shapeSignature(coll),
    coll ? Number(coll.offsetX || 0) : 0,
    coll ? Number(coll.offsetY || 0) : 0,
    // COLLISION LAYER/MASK (v1.5.9): bits dalam signature supaya perubahan
    // (Inspector ATAU skrip) bina semula badan dan filter terus hidup.
    coll ? collisionCategoryBits(coll) : 0,
    coll ? collisionMaskBits(coll) : 0,
    rb ? Number(rb.mass ?? 1) : 0,
    rb ? Number(rb.friction ?? 0.3) : 0,
    rb ? Number(rb.restitution ?? 0) : 0,
    rb ? Number(rb.gravity ?? 1) : 1,
    rb ? !!rb.freezeRotation : false,
    rb ? String(rb.sensorType || "solid") : "solid",
    obj.id,
    // TILEMAP: rev naik pada setiap perubahan petak/collision → badan
    // dibina semula (murah: nombor, bukan cincang seluruh peta).
    obj.type === "tilemap" && obj.tilemap
      ? `tm:${Number(obj.tilemap.rev || 0)}:${obj.tilemap.cellW}x${obj.tilemap.cellH}`
      : "",
  ]);
}

function makeShape(coll: any) {
  const type = coll.collisionType || "box";
  if (type === "circle") {
    const d = Math.max(5, Number(coll.width || coll.height || 50));
    const s = new box2d.b2CircleShape();
    s.set_m_radius(d / 2 / PX_PER_M);
    return s;
  }
  if (type === "polygon" && Array.isArray(coll.points) && coll.points.length >= 3) {
    // Box2D polygons: convex, ≤8 vertices. Hull + sample handles both.
    const hull = convexHullFlipped(coll.points);
    const [vecs, destroy] = box2d.pointsToVec2Array(hull);
    const s = new box2d.b2PolygonShape();
    s.Set(vecs, hull.length);
    destroy();
    return s;
  }
  const w = Math.max(5, Number(coll.width || 50));
  const h = Math.max(5, Number(coll.height || 50));
  const s = new box2d.b2PolygonShape();
  s.SetAsBox(w / 2 / PX_PER_M, h / 2 / PX_PER_M);
  return s;
}

/**
 * True when this object's motion is simulated by the physics world and the
 * velocity-integration passes (root pass + applyVelRecursive) must SKIP it
 * — otherwise it would be integrated twice per frame (2× speed bug).
 */
export function isPlanckOwned(obj: any, vel: any): boolean {
  if (!obj) return false;
  let rb: any = null, hasColl = false;
  const comps = obj.components;
  if (comps) {
    for (let k = 0; k < comps.length; k++) {
      const c = comps[k];
      if (c.type === "rigidbody") rb = c;
      else if (c.type === "collision") hasColl = true;
    }
  }
  if (!rb) return false;
  if (rb.bodyType === "dynamic") return true;
  const solidCollider = hasColl && rb.sensorType !== "none";
  if (rb.bodyType === "kinematic") return solidCollider;
  if (rb.bodyType === "static") {
    return solidCollider && !!vel && (vel.vx !== 0 || vel.vy !== 0 || (vel.vrot || 0) !== 0);
  }
  return false;
}

function fixtureArea(coll: any): number {
  const type = coll.collisionType || "box";
  if (type === "circle") {
    const d = Math.max(5, Number(coll.width || coll.height || 50)) / PX_PER_M;
    return Math.PI * (d / 2) * (d / 2);
  }
  if (type === "polygon" && Array.isArray(coll.points) && coll.points.length >= 3) {
    let area = 0;
    const pts = coll.points;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      area += Number(a.x || 0) * Number(b.y || 0) - Number(b.x || 0) * Number(a.y || 0);
    }
    return Math.abs(area) / 2 / (PX_PER_M * PX_PER_M);
  }
  const w = Math.max(5, Number(coll.width || 50)) / PX_PER_M;
  const h = Math.max(5, Number(coll.height || 50)) / PX_PER_M;
  return w * h;
}

/**
 * Convex hull (monotone chain) — polygon colliders may be concave or have
 * >8 points, but Box2D polygons are convex with max 8 vertices. Returns
 * box2d-space (y-flipped) hull vertices in metres, sampled to maxVertices.
 */
function convexHullFlipped(points: any[], maxVertices = 8): { x: number; y: number }[] {
  const pts = points
    .map((p) => ({ x: Number(p.x || 0) / PX_PER_M, y: -Number(p.y || 0) / PX_PER_M }))
    .sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x));
  const cross = (o: any, a: any, b: any) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: any[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: any[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  let hull = lower.slice(0, -1).concat(upper.slice(0, -1));
  if (hull.length < 3) hull = pts.slice(0, 3); // degenerate — let box2d assert
  if (hull.length > maxVertices) {
    // Evenly sample hull vertices down to the max (shape approximation).
    const sampled: any[] = [];
    for (let i = 0; i < maxVertices; i++) sampled.push(hull[Math.round((i * hull.length) / maxVertices)]);
    hull = sampled;
  }
  return hull.map((p) => ({ x: p.x, y: p.y }));
}

/**
 * BENTUK COLLIDER SEBENAR untuk overlay debug (v1.5.12).
 *
 * Pulangkan TEPAT bentuk yang makeShape() beri kepada Box2D, dalam px enjin
 * (y ke bawah) relatif pusat badan fizik:
 *   - circle  → diameter sama formula makeShape
 *   - polygon → HULL CEMBUNG ≤ 8 bucu (Box2D tak sokong poligon cekung /
 *               > 8 bucu) — bukan titik mentah yang dev lukis
 *   - box     → lebar/tinggi sama formula makeShape
 * Overlay kuning Debug Run melukis INI, jadi "visual" = collision sebenar.
 * `authored` = titik mentah poligon bila ia berbeza daripada hull (dilukis
 * malap supaya dev nampak bahagian cekung yang fizik abaikan).
 */
export type PhysicsColliderOutline =
  | { kind: "circle"; diameter: number }
  | { kind: "polygon"; points: { x: number; y: number }[]; authored: { x: number; y: number }[] | null };

export function physicsColliderOutline(coll: any): PhysicsColliderOutline | null {
  if (!coll) return null;
  const type = coll.collisionType || "box";
  if (type === "circle") {
    return { kind: "circle", diameter: Math.max(5, Number(coll.width || coll.height || 50)) };
  }
  if (type === "polygon" && Array.isArray(coll.points) && coll.points.length >= 3) {
    const hull = convexHullFlipped(coll.points).map((p) => ({ x: p.x * PX_PER_M, y: -p.y * PX_PER_M }));
    const raw = coll.points.map((p: any) => ({ x: Number(p.x || 0), y: Number(p.y || 0) }));
    // Sama set bucu (tertib boleh berbeza) → tiada beza untuk ditunjuk.
    const key = (pts: { x: number; y: number }[]) => pts.map((q) => `${q.x.toFixed(2)},${q.y.toFixed(2)}`).sort().join(";");
    return { kind: "polygon", points: hull, authored: key(hull) === key(raw) ? null : raw };
  }
  const w = Math.max(5, Number(coll.width || 50));
  const h = Math.max(5, Number(coll.height || 50));
  return {
    kind: "polygon",
    points: [{ x: -w / 2, y: -h / 2 }, { x: w / 2, y: -h / 2 }, { x: w / 2, y: h / 2 }, { x: -w / 2, y: h / 2 }],
    authored: null,
  };
}

/** Parent-chain world offset stamped by flattenForCollision() (roots: 0).
 * Physics simulates in WORLD space so embedded scene instances (children of
 * a type:"scene" anchor) land where the renderer draws them — see
 * sceneInstancePhysics.test.ts. */
function parentWorldOffset(obj: any): { x: number; y: number; rot: number } {
  return {
    x: Number(obj?._pwx || 0),
    y: Number(obj?._pwy || 0),
    rot: Number(obj?._pwrot || 0),
  };
}

// (v2.0.5) Rujukan parent HIDUP per frame — WeakMap (bukan property pada
// objek) supaya serialisasi projek (JSON.stringify) kekal selamat. Di-stamp
// oleh flattenForCollision setiap frame; dibaca oleh write-back & diagnostik.
const parentRefs = new WeakMap<object, any>();
export function stampParentRef(obj: any, parent: any): void {
  if (obj) parentRefs.set(obj, parent ?? null);
}
export function getParentRef(obj: any): any {
  return obj ? (parentRefs.get(obj) ?? null) : null;
}

/** (v2.0.5) Frame parent LIVE (pasca-step) — berbeza daripada
 * parentWorldOffset (stamp pra-step): jalan rujukan parent HIDUP (_parentRef)
 * dan baca transform SEMASA. Write-back panggil ini selepas parent ditulis
 * (entries disort ikut kedalaman pohon). Memo per-frame melalui `memo`. */
function liveParentWorldFrame(
  obj: any,
  memo: Map<any, { x: number; y: number; rot: number }>,
  guard = 0,
): { x: number; y: number; rot: number } {
  const cached = memo.get(obj);
  if (cached) return cached;
  const parent = getParentRef(obj);
  let f: { x: number; y: number; rot: number };
  if (!parent || guard > 32) {
    f = { x: 0, y: 0, rot: 0 };
  } else {
    const pf = liveParentWorldFrame(parent, memo, guard + 1);
    const t = parent.transform || {};
    const w = composeChildWorld(pf.x, pf.y, pf.rot, Number(t.x || 0), Number(t.y || 0));
    f = { x: w.x, y: w.y, rot: pf.rot + Number(t.rot || 0) };
  }
  memo.set(obj, f);
  return f;
}

/** World-space view of an object for geometry queries (testCollision /
 * aabbBounds read obj.transform directly). Returns the object itself when
 * there is no parent offset — zero cost for flat scenes. */
function worldView(obj: any): any {
  const pw = parentWorldOffset(obj);
  if (pw.x === 0 && pw.y === 0 && pw.rot === 0) return obj;
  const t = obj.transform || {};
  // v2.0.2 ORBIT: sama komposisi dengan renderer/flattenForCollision.
  const w = composeChildWorld(pw.x, pw.y, pw.rot, Number(t.x || 0), Number(t.y || 0));
  return {
    ...obj,
    transform: {
      ...t,
      x: w.x,
      y: w.y,
      rot: Number(t.rot || 0) + pw.rot,
    },
  };
}

function createBodyFor(obj: any, rb: any, coll: any, kind: string, worldGravity: number): BodyEntry {
  const t = obj.transform || {};
  const offX = coll ? Number(coll.offsetX || 0) : 0;
  const offY = coll ? Number(coll.offsetY || 0) : 0;
  const pw = parentWorldOffset(obj);
  const gravityScale = kind === "dynamic" ? Number(rb?.gravity ?? 1) : 0;
  const bd = new box2d.b2BodyDef();
  bd.type = kind === "dynamic" ? box2d.b2_dynamicBody
    : kind === "kinematic" ? box2d.b2_kinematicBody
    : box2d.b2_staticBody;
  // v2.0.2 ORBIT: world = parent + R(parentRot)·(local + collOffset) —
  // sama komposisi dengan renderer; root & parent tegak kekal seperti lama.
  const wpos = composeChildWorld(pw.x, pw.y, pw.rot, Number(t.x || 0) + offX, Number(t.y || 0) + offY);
  bd.position.Set(wpos.x / PX_PER_M, -wpos.y / PX_PER_M);
  bd.angle = -(Number(t.rot || 0) + pw.rot) * DEG2RAD;
  bd.fixedRotation = kind === "dynamic" ? !!rb?.freezeRotation : false;
  bd.gravityScale = gravityScale;
  // Legacy zero-g projects: light linear drag so things don't slide forever.
  bd.linearDamping = kind === "dynamic" && gravityScale === 0 ? 0.693 : 0;
  bd.angularDamping = 0.12;
  bd.allowSleep = kind === "dynamic";
  // (v2.0.5) CCD (continuous collision detection) untuk semua badan dynamic:
  // halaju tinggi (jatuh melampau / letupan solver) tidak lagi MEROBOS
  // lantai nipis dan "terkeluar dari fizik" — laporan pengguna. Kos rendah
  // untuk bilangan badan kecil enjin ini.
  bd.bullet = kind === "dynamic";
  bd.awake = true;
  const body = world.CreateBody(bd);
  bd.__destroy__();

  const isTilemap = obj.type === "tilemap";
  if (isTilemap) {
    // TILEMAP (v1.6.1 OPTIMUM):
    //   1. Kongsi hasil collision yang sudah di-cache (tiada imbas ulang).
    //   2. Segi empat guna SetAsBox(hx, hy, center, 0) + guna semula V1 &
    //      b2FixtureDef tunggal — sifar peruntukan tatasusunan bucu WASM.
    //   3. shape.__destroy__() selepas CreateFixture (Box2D menyalin bentuk)
    //      supaya memori heap WASM tidak bocor pada peta besar / edit laju.
    const { shapes } = getTilemapCollisionCached(obj.tilemap);
    const fd = new box2d.b2FixtureDef();
    fd.density = 0;
    fd.friction = Math.max(0, Math.min(1, Number(rb?.friction ?? 0.6)));
    fd.restitution = Math.max(0, Math.min(1, Number(rb?.restitution ?? 0)));
    fd.restitutionThreshold = RESTITUTION_THRESHOLD_MS;
    const shape = new box2d.b2PolygonShape();
    for (let i = 0; i < shapes.rects.length; i++) {
      const r = shapes.rects[i];
      try {
        const hx = r.w / 2 / PX_PER_M;
        const hy = r.h / 2 / PX_PER_M;
        if (hx <= 1e-4 || hy <= 1e-4) continue;
        V1.Set((r.x + r.w / 2) / PX_PER_M, -(r.y + r.h / 2) / PX_PER_M);
        shape.SetAsBox(hx, hy, V1, 0);
        fd.shape = shape;
        const fix = body.CreateFixture(fd);
        const ptr = box2d.getPointer(fix);
        fixtureOwner.set(ptr, obj.id);
        tilemapFixtures.add(ptr);
      } catch { /* satu bentuk rosak tak boleh menggagalkan seluruh peta */ }
    }
    for (let i = 0; i < shapes.triangles.length; i++) {
      const tri = shapes.triangles[i];
      try {
        const [vecs, destroy] = box2d.pointsToVec2Array(tri.map((q) => ({ x: q.x / PX_PER_M, y: -q.y / PX_PER_M })));
        shape.Set(vecs, tri.length);
        destroy();
        fd.shape = shape;
        const fix = body.CreateFixture(fd);
        const ptr = box2d.getPointer(fix);
        fixtureOwner.set(ptr, obj.id);
        tilemapFixtures.add(ptr);
      } catch { /* satu bentuk rosak tak boleh menggagalkan seluruh peta */ }
    }
    shape.__destroy__();
    fd.__destroy__();
  }
  const hasFixture = isTilemap ? true : !!coll && (!rb || rb.sensorType !== "none");
  if (hasFixture && !isTilemap) {
    const density = kind === "dynamic" ? Math.max(0.01, Number(rb?.mass ?? 1)) / Math.max(1e-6, fixtureArea(coll)) : 0;
    const fd = new box2d.b2FixtureDef();
    fd.shape = makeShape(coll);
    fd.density = Math.min(density, 1e6);
    fd.friction = Math.max(0, Math.min(1, Number(rb?.friction ?? 0.3)));
    fd.restitution = Math.max(0, Math.min(1, Number(rb?.restitution ?? 0)));
    fd.restitutionThreshold = RESTITUTION_THRESHOLD_MS;
    fd.isSensor = rb ? rb.sensorType === "sensor" : false;
    // COLLISION LAYER/MASK (v1.5.9 — Godot semantics): Box2D b2Filter.
    // (A.category & B.mask) ≠ 0 DAN (B.category & A.mask) ≠ 0 → bertindih.
    try {
      fd.filter.categoryBits = collisionCategoryBits(coll);
      fd.filter.maskBits = collisionMaskBits(coll);
    } catch { /* embind lama tanpa filter — tinggal default Box2D */ }
    const fix = body.CreateFixture(fd);
    fd.__destroy__();
    fixtureOwner.set(box2d.getPointer(fix), obj.id);
  }
  const entry: BodyEntry = {
    body, kind, obj, coll, rb, hasFixture,
    sig: signatureOf(obj, rb, coll, kind),
    grounded: false,
    teleported: false,
    wbDx: 0, wbDy: 0, wbDrot: 0,
    tilemap: isTilemap,
  };
  registry.set(obj.id, entry);
  return entry;
}

/** Destroy a body and forget its fixtures' ownership mappings. Also strips
 * the interpolation stamps (prev/render) so a later non-physics render of
 * the same object never reads a stale cached position. */
function destroyBodyEntry(entry: BodyEntry) {
  let f = entry.body.GetFixtureList();
  while (f) {
    const p = box2d.getPointer(f);
    if (!p) break;
    fixtureOwner.delete(p);
    tilemapFixtures.delete(p);
    f = f.GetNext();
  }
  try {
    if (entry.obj) { delete entry.obj._prevT; delete entry.obj._renderT; }
  } catch { /* frozen object — ignore */ }
  // Wheel joint yang melekat pada badan ini telah dimusnahkan automatik oleh
  // DestroyBody → buang pointer lapuk (jangan DestroyJoint semula — freed).
  // Rekod KEKAL (pending) supaya sambungan dibina semula automatik bila
  // kedua-dua badan wujud lagi (lihat materializeWheelJoints).
  const destroyedId = entry.obj?.id;
  if (destroyedId) {
    for (const rec of wheelJoints.values()) {
      if (rec.wheelId === destroyedId || rec.chassisId === destroyedId) rec.joint = null;
    }
  }
  world.DestroyBody(entry.body);
}

/** Bring the world's body set in line with the current object list. */
function syncBodies(allObjs: any[], velMap: Map<string, Velocity>, worldGravity: number) {
  const seen = new Set<string>();
  for (let i = 0; i < allObjs.length; i++) {
    const obj = allObjs[i];
    if (!obj || !obj.id) continue;
    seen.add(obj.id);
    const { rb, coll } = getComps(obj);
    const kind = bodyKindOf(obj, rb, coll, velMap.get(obj.id));
    // (v2.0.5) DIAGNOSTIK — laporan pengguna "rigidbody anak dalam parent
    // yang ada rigidbody juga rosak": dua badan dynamic bersarang TANPA
    // sambungan (wheel component) ialah DUA BADAN BEBAS — anak tidak ikut
    // parent dan fiziknya kelihatan "rosak". Beri amaran yang nampak dalam
    // Debug Run console (sama seperti wheel-no-chassis v2.0.3).
    if (kind === "dynamic" && !wheelJoints.has(obj.id) &&
        !(obj.components || []).some((c: any) => c?.type === "wheel")) {
      const par = getParentRef(obj);
      if (par && par.id) {
        const pe = registry.get(par.id);
        if (pe && pe.obj === par && pe.kind === "dynamic") {
          pushEngineDiagnostic(`nested-dynamic:${obj.id}`, `Object "${obj.name || obj.id}" has a Rigidbody inside parent "${par.name || par.id}" which also has one — the child simulates independently and will NOT follow the parent. Attach it with a wheel component (Target chassis = parent), or remove the child's Rigidbody.`);
        }
      }
    }
    const existing = registry.get(obj.id);

    if (!existing) {
      if (kind !== "none") createBodyFor(obj, rb, coll, kind, worldGravity);
      continue;
    }
    if (kind === "none") {
      destroyBodyEntry(existing);
      registry.delete(obj.id);
      continue;
    }
    const sig = signatureOf(obj, rb, coll, kind);
    if (sig !== existing.sig) {
      // Body-def-level change (type/shape/mass flags) → recreate in place.
      destroyBodyEntry(existing);
      registry.delete(obj.id);
      createBodyFor(obj, rb, coll, kind, worldGravity);
      continue;
    }
    // Keep fresh references for the stepping phase.
    existing.obj = obj; existing.rb = rb; existing.coll = coll;
  }

  // Destroy bodies for removed objects.
  for (const [id, entry] of registry) {
    if (!seen.has(id)) {
      destroyBodyEntry(entry);
      registry.delete(id);
    }
  }
}

/** Push script-written velocities into bodies (wake on change). */
function syncVelocities(velocities: Velocity[], velMap: Map<string, Velocity>) {
  for (const [id, entry] of registry) {
    if (entry.kind !== "dynamic" && entry.kind !== "kinematic") continue;
    const vel = velMap.get(id);
    const body = entry.body;
    if (!vel) {
      if (entry.kind === "dynamic") {
        // Ensure a velocity entry exists so scripts can read/set it later.
        const bv = body.GetLinearVelocity();
        const fresh: Velocity = {
          id,
          vx: bv.get_x() * PX_PER_M,
          vy: -bv.get_y() * PX_PER_M,
          vrot: -body.GetAngularVelocity() * RAD2DEG,
        };
        velocities.push(fresh);
        velMap.set(id, fresh);
      }
      continue;
    }
    if (entry.kind === "kinematic") {
      // Kinematic bodies are ALWAYS driven by the velocity array.
      V1.Set(vel.vx / PX_PER_M, -vel.vy / PX_PER_M); // Set() returns void
      body.SetLinearVelocity(V1);
      body.SetAngularVelocity(-(vel.vrot || 0) * DEG2RAD);
      continue;
    }
    const bv = body.GetLinearVelocity();
    const curVx = bv.get_x() * PX_PER_M;
    const curVy = -bv.get_y() * PX_PER_M;
    const curVrot = -body.GetAngularVelocity() * RAD2DEG;
    if (Math.abs(vel.vx - curVx) > 0.01 || Math.abs(vel.vy - curVy) > 0.01) {
      V1.Set(vel.vx / PX_PER_M, -vel.vy / PX_PER_M); // Set() returns void
      body.SetLinearVelocity(V1);
      body.SetAwake(true);
    }
    // freezeRotation bodies never gain spin — don't push script vrot in.
    if (!body.IsFixedRotation() && Math.abs((vel.vrot || 0) - curVrot) > 0.01) {
      body.SetAngularVelocity(-(vel.vrot || 0) * DEG2RAD);
      body.SetAwake(true);
    }
  }
}

/**
 * Render interpolation fraction (0..1): how far the renderer is between the
 * previous and current physics states. acc holds the leftover unsimulated
 * time after the step loop; the render lags the sim by at most FIXED_DT
 * (16.7 ms) in exchange for motion that advances EVERY rendered frame on
 * 90/120/144 Hz displays — the same trade Unity's Rigidbody.Interpolate and
 * Godot's physics interpolation make.
 */
export function getPhysicsInterpolationAlpha(): number {
  return Math.max(0, Math.min(1, acc / FIXED_DT));
}

/**
 * Stamp every simulated object with obj._renderT = { x, y, rot } — the
 * blended display transform. Renderers prefer _renderT over transform;
 * scripts/contacts/camera math keep reading transform (simulation truth).
 * Teleported bodies stamp curr directly (no glide). Objects whose body left
 * the registry keep no stamp (destroyBodyEntry strips it).
 */
function stampRenderInterpolation() {
  const a = getPhysicsInterpolationAlpha();
  for (const [, entry] of registry) {
    const { obj, kind } = entry;
    if (kind !== "dynamic" && kind !== "kinematic") continue;
    if (!obj || !obj.transform) continue;
    const prev = obj._prevT;
    const t = obj.transform;
    if (!prev || a <= 0) {
      obj._renderT = { x: t.x, y: t.y, rot: t.rot || 0 };
      continue;
    }
    obj._renderT = {
      x: prev.x + (t.x - prev.x) * a,
      y: prev.y + (t.y - prev.y) * a,
      rot: (prev.rot || 0) + ((t.rot || 0) - (prev.rot || 0)) * a,
    };
  }
}

/**
 * Step the world with the engine's object list and write results back.
 * Called from resolveCollisions() — the single physics entry point shared by
 * the editor, the export runtime and runtime-core.
 * Until the WASM module has loaded (see ensureBox2DReady) this is a no-op
 * that reports no contacts.
 */
export function stepPhysicsWorld(
  allObjs: any[],
  velocities: Velocity[],
  dt: number = 1 / 60,
  worldGravity: number = 1500,
  terminalVy: number = 3000,
): PhysicsContact[] {
  const w = ensureWorld(worldGravity);
  if (!w) return [];

  const velMap = new Map<string, Velocity>();
  for (let i = 0; i < velocities.length; i++) velMap.set(velocities[i].id, velocities[i]);
  syncBodies(allObjs, velMap, worldGravity);
  syncVelocities(velocities, velMap);
  // Per-frame body property sync (cheap ops only).
  for (const [id, entry] of registry) {
    const { obj, coll, rb, kind, body } = entry;
    const t = obj.transform || {};
    const offX = coll ? Number(coll.offsetX || 0) : 0;
    const offY = coll ? Number(coll.offsetY || 0) : 0;
    const pw = parentWorldOffset(obj);
    // Scripts may teleport objects (set_position) — transforms are authoritative.
    // FIX (SLEEP): re-setting the same transform every frame kept resting
    // bodies awake FOREVER (residual solver noise never got the chance to
    // decay into sleep). Skip the call when the transform is already the
    // body's current state (round-trip FP noise ~1e-12px stays far below
    // this gate); a REAL change (script set_position) still goes through
    // and wakes. Box2D's SetTransform does NOT auto-wake, so SetAwake
    // comes first — a genuine teleport re-settles at the new location
    // instead of floating frozen.
    // v2.0.2 ORBIT: sama komposisi dengan createBodyFor / renderer.
    const wposSync = composeChildWorld(pw.x, pw.y, pw.rot, Number(t.x || 0) + offX, Number(t.y || 0) + offY);
    const nx = wposSync.x / PX_PER_M;
    const ny = -wposSync.y / PX_PER_M;
    const nAngle = -(Number(t.rot || 0) + pw.rot) * DEG2RAD;
    const bp = body.GetPosition();
    const moved = Math.abs(bp.get_x() - nx) > 1e-6 || Math.abs(bp.get_y() - ny) > 1e-6 ||
      Math.abs(body.GetAngle() - nAngle) > 1e-9;
    if (moved) {
      body.SetAwake(true);
      V2.Set(nx, ny); // Set() returns void — pass the wrapper itself
      body.SetTransform(V2, nAngle);
      // INTERPOLATION: a genuine teleport must render INSTANTLY (no 1-frame
      // glide from the old position). Flag it so this frame's write-back
      // snaps the render stamp to the new location.
      entry.teleported = true;
    }
    if (kind === "dynamic") {
      let gs = Number(rb?.gravity ?? 1);
      // FIX ("tayar jatuh lebih laju dari kereta"): tayar bersambung dengan
      // wheel joint menuruni gravityScale BADAN KERETA, bukan rb.gravity
      // sendiri — kalau kereta gravity 0.6 dan tayar 1, tayar meluru
      // ke bawah dan suspensi kekal diregangkan. Sync setiap frame supaya
      // perubahan gravity kereta di tengah game ikut menular ke tayar.
      const wrec = wheelJoints.get(id);
      if (wrec && wrec.chassisId !== id) {
        const chassisEntry = registry.get(wrec.chassisId);
        if (chassisEntry && chassisEntry.kind === "dynamic") {
          gs = Number(chassisEntry.rb?.gravity ?? 1);
        }
      }
      if (body.GetGravityScale() !== gs) body.SetGravityScale(gs);
      const groundedDamp = entry.grounded ? 4.5 : 0.12;
      if (body.GetAngularDamping() !== groundedDamp) body.SetAngularDamping(groundedDamp);
    }
  }

  // Wheel joint: bina sambungan tertunda yang kedua-dua badannya sudah siap.
  // Dipanggil SELEPAS penyegerakan transform di atas (v1.5.11) supaya titik
  // rehat diambil daripada kedudukan objek yang SAH — dahulu ia dipanggil
  // sebelum itu, jadi badan yang diguna semula dari Run sebelumnya memberi
  // titik rehat lapuk (had teranjak beberapa px selepas Run kedua).
  materializeWheelJoints();

  // Fixed-timestep accumulator.
  acc += Math.max(0, Math.min(dt, 1 / 15));
  let slices = Math.floor(acc / FIXED_DT);
  if (slices > MAX_SLICES) { slices = MAX_SLICES; acc = 0; }
  else acc -= slices * FIXED_DT;
  for (let s = 0; s < slices; s++) {
    driveFreeWheelMotors(); // motor manual mod Move X+Y (tiada kos tanpa tayar)
    w.Step(FIXED_DT, 8, 3);
    // HAD KERAS tayar: selepas SETIAP step, bukan sekali per frame — frame
    // perlahan (2–4 step) pun tak boleh melepaskan tayar keluar had.
    enforceWheelLimits();
    // (v2.0.5) Tali keselamatan: tayar tidak boleh terpelanting jauh.
    containWheels();
  }

  // === WRITE BACK ===
  // (v2.0.5) FRAME PARENT LIVE (pasca-step): local anak dikira TERUS dalam
  // frame semasa parent (walk _parentRef; parent ditulis DAHULU — sort ikut
  // kedalaman pohon). Ini membetulkan punca "tayar terpelanting bila kereta
  // terpusing": dulu write-back guna stamp pra-step lalu
  // fixChildWheelWriteBack menolak delta parent dengan rumusan yang SALAH
  // bila parent berputar (delta diterjemah tanpa diputar ke frame baharu &
  // offset anak tidak dirotasi) → tayar di-teleport sedikit SETIAP frame
  // sementara kereta berpusing → solver membalas → letupan tenaga → tayar
  // terpelanting jauh / terobos fizik. Kini komposisi EKSAK untuk kedalaman
  // dan rotasi arbitrari; fixChildWheelWriteBack dibuang sepenuhnya.
  const wbEntries = Array.from(registry.entries());
  const depthMemo = new Map<any, number>();
  const chainDepth = (o: any, guard = 0): number => {
    if (guard > 32) return 0;
    const c = depthMemo.get(o);
    if (c !== undefined) return c;
    const pr = getParentRef(o);
    const d = pr ? chainDepth(pr, guard + 1) + 1 : 0;
    depthMemo.set(o, d);
    return d;
  };
  wbEntries.sort((a, b) => chainDepth(a[1].obj) - chainDepth(b[1].obj));
  const liveFrameMemo = new Map<any, { x: number; y: number; rot: number }>();
  for (const [id, entry] of wbEntries) {
    const { obj, coll, kind, body } = entry;
    entry.wbDx = 0; entry.wbDy = 0; entry.wbDrot = 0;
    if (kind === "static" || kind === "none") continue;
    const pos = body.GetPosition();
    const offX = coll ? Number(coll.offsetX || 0) : 0;
    const offY = coll ? Number(coll.offsetY || 0) : 0;
    const pw = liveParentWorldFrame(obj, liveFrameMemo);
    if (!obj.transform) obj.transform = { x: 0, y: 0, sX: 50, sY: 50, rot: 0, anchor: "free" };
    // INTERPOLATION STASH (slices > 0 only): before overwriting the
    // transform with the freshly-stepped state, remember the PREVIOUS
    // stepped state. On 0-slice frames (rAF faster than 60 Hz) the old
    // prev must SURVIVE — the renderer blends prev→curr with the growing
    // accumulator fraction, which is exactly what makes motion on 90/120/
    // 144 Hz displays advance every frame instead of every other frame.
    if (entry.teleported) {
      // Script set_position: snap prev to the NEW location so the render
      // blend can never glide from the old one (0-slice frames included).
      obj._prevT = { x: obj.transform.x, y: obj.transform.y, rot: obj.transform.rot || 0 };
    } else if (slices > 0) {
      // INTERPOLATION STASH (slices > 0 only): before overwriting the
      // transform with the freshly-stepped state, remember the PREVIOUS
      // stepped state. On 0-slice frames (rAF faster than 60 Hz) the old
      // prev must SURVIVE — the renderer blends prev→curr with the growing
      // accumulator fraction, which is exactly what makes motion on 90/120/
      // 144 Hz displays advance every frame instead of every other frame.
      obj._prevT = { x: obj.transform.x, y: obj.transform.y, rot: obj.transform.rot || 0 };
    }
    const oldX = Number(obj.transform.x || 0);
    const oldY = Number(obj.transform.y || 0);
    const oldRot = Number(obj.transform.rot || 0);
    // v2.0.2 ORBIT write-back: body world = parent + R(parentRot)·(local + off)
    // → local = R(−parentRot)·(world − parent) − off. Parent putar → anak
    // di-write-back pada posisi LOCAL yang betul (ikut orbit), bukan lagi
    // local dijadikan world − parent linear.
    const wscreen = childLocalFromWorld(
      pos.get_x() * PX_PER_M,
      -pos.get_y() * PX_PER_M,
      pw.x,
      pw.y,
      pw.rot,
    );
    obj.transform.x = wscreen.x - offX;
    obj.transform.y = wscreen.y - offY;
    if (kind === "dynamic") obj.transform.rot = -body.GetAngle() * RAD2DEG - pw.rot;
    entry.wbDx = obj.transform.x - oldX;
    entry.wbDy = obj.transform.y - oldY;
    entry.wbDrot = Number(obj.transform.rot || 0) - oldRot;
    // (v2.0.7) SNAP lompatan besar: kalau satu step menggerakkan badan
    // > 64px (teleport skrip, load scene, rebuild badan), adunan render
    // prev→curr akan "terbang" melintasi jarak itu selama beberapa frame —
    // inilah rupa "visual lari / melayang jauh dari collision" selepas
    // tukar scene semasa Run. Snap prev = curr supaya render terus di
    // kedudukan sebenar pada frame ini.
    if (Math.abs(entry.wbDx) + Math.abs(entry.wbDy) > 64) {
      obj._prevT = { x: obj.transform.x, y: obj.transform.y, rot: obj.transform.rot || 0 };
    }
    entry.teleported = false;

    let vel = velMap.get(id);
    if (!vel) { vel = { id, vx: 0, vy: 0, vrot: 0 }; velocities.push(vel); velMap.set(id, vel); }

    if (!body.IsAwake() && kind === "dynamic") {
      // SLEEPING: hard-zero velocities so scripts see a fully stopped body.
      vel.vx = 0; vel.vy = 0; vel.vrot = 0;
      continue;
    }
    const bv = body.GetLinearVelocity();
    let vx = bv.get_x() * PX_PER_M;
    let vy = -bv.get_y() * PX_PER_M;
    let vrot = kind === "dynamic" && !body.IsFixedRotation() ? -body.GetAngularVelocity() * RAD2DEG : 0;
    // Terminal velocity + spin clamps (engine-level safety nets).
    vy = Math.max(-terminalVy, Math.min(terminalVy, vy));
    vx = Math.max(-terminalVy, Math.min(terminalVy, vx));
    vrot = Math.max(-MAX_SPIN_DEG, Math.min(MAX_SPIN_DEG, vrot));
    if (Math.abs(vrot) < 0.8) vrot = 0; // deadsnap — sub-visible spins stop
    vel.vx = vx; vel.vy = vy; vel.vrot = vrot;
  }

  // === RENDER INTERPOLATION STAMP ===
  // Stamp every simulated object with the BLENDED render transform
  // (prev → curr by the accumulator fraction). Renderers (editor RunPreview
  // + export runtime) read _renderT when present; the authoritative
  // obj.transform stays the post-step state for scripts/contacts/camera
  // math that wants the simulation truth. Runs every call — including
  // 0-slice frames — so high-refresh displays see sub-step motion.
  stampRenderInterpolation();

  // === CONTACTS (per-frame list, engine A→B screen-coord convention) ===
  const contacts: PhysicsContact[] = [];
  // Reset grounded flags (recomputed below).
  for (const [, entry] of registry) entry.grounded = false;
  for (const [, entry] of registry) {
    if (entry.kind === "dynamic" && entry.obj) {
      entry.obj._grounded = false;
      entry.obj._groundId = null;
      entry.obj._groundName = "";
      entry.obj._groundNormalY = 0;
    }
  }

  const tilemapPairsSeen = new Set<string>();
  let contact = w.GetContactList();
  while (contact) {
    if (!box2d.getPointer(contact)) break;
    const next = contact.GetNext();
    if (contact.IsTouching()) {
      const fa = contact.GetFixtureA();
      const fb = contact.GetFixtureB();
      const aId = fixtureOwner.get(box2d.getPointer(fa));
      const bId = fixtureOwner.get(box2d.getPointer(fb));
      const ea = registry.get(aId);
      const eb = registry.get(bId);
      if (ea && eb) {
        const objA = ea.obj, objB = eb.obj;
        const isSensor = fa.IsSensor() || fb.IsSensor();
        // Normal via the engine's own math on CURRENT WORLD transforms —
        // keeps the exact A→B screen-coord convention the script engine
        // expects. worldView() adds the parent-chain offset so children of
        // embedded scene anchors collide in the space they are drawn in.
        let normalX = 0, normalY = 0, overlapX = 0;
        // TILEMAP: tiada komponen collision tunggal untuk collisionMath —
        // guna normal manifold Box2D (A → B; y dibalik ke ruang enjin). Arah
        // & tanda sama dengan konvensyen enjin (normalY > 0 = A di atas B).
        const viaManifold = ea.tilemap || eb.tilemap;
        if (viaManifold) {
          contact.GetWorldManifold(WM);
          normalX = WM.normal.get_x();
          normalY = -WM.normal.get_y();
        }
        const hit = viaManifold ? null : testCollision(worldView(objA), ea.coll, worldView(objB), eb.coll);
        if (viaManifold) {
          // normal sudah diisi di atas
        } else if (hit) {
          normalX = hit.normalX; normalY = hit.normalY; overlapX = hit.overlap;
        } else {
          // Touching within solver slop but SAT sees no overlap — use the old
          // resting-branch fallback so grounded/enter events stay stable.
          const bA = aabbBounds(worldView(objA), ea.coll);
          const bB = aabbBounds(worldView(objB), eb.coll);
          const hOverlap = Math.min(bA.right, bB.right) - Math.max(bA.left, bB.left);
          if (hOverlap > 0 && Math.abs(bA.bottom - bB.top) <= CONTACT_SLOP && bA.top < bB.top) {
            normalY = 1; overlapX = hOverlap;
          } else if (hOverlap > 0 && Math.abs(bB.bottom - bA.top) <= CONTACT_SLOP && bB.top < bA.top) {
            normalY = -1; overlapX = hOverlap;
          } else if (hOverlap > 0) {
            normalX = bA.left + bA.width / 2 < bB.left + bB.width / 2 ? -1 : 1;
          } else {
            normalY = bA.top < bB.top ? 1 : -1;
          }
        }
        if (normalX !== 0 || normalY !== 0) {
          // TILEMAP ada banyak fixture → beberapa sentuhan untuk pasangan
          // objek yang sama. Senarai sentuhan kekal SATU entri per pasangan
          // (semantik collision_enter/stay/exit), tetapi bendera grounded di
          // bawah tetap dinilai untuk setiap sentuhan.
          const pairKey = `${objA.id}|${objB.id}`;
          const duplicatePair = viaManifold && tilemapPairsSeen.has(pairKey);
          if (viaManifold) tilemapPairsSeen.add(pairKey);
          if (!duplicatePair) contacts.push({
            key: pairKey,
            aId: objA.id,
            aName: objA.name || "",
            bId: objB.id,
            bName: objB.name || "",
            normalX, normalY,
            overlapX,
            overlapY: 0,
            sensor: isSensor,
          });
          // Grounded flags — same rule as the old solver.
          if (!isSensor) {
            if (normalY > 0.5) {
              objA._grounded = true; objA._groundId = objB.id;
              objA._groundName = objB.name || ""; objA._groundNormalY = Math.abs(normalY);
              if (ea.kind === "dynamic") ea.grounded = true;
            } else if (normalY < -0.5) {
              objB._grounded = true; objB._groundId = objA.id;
              objB._groundName = objA.name || ""; objB._groundNormalY = Math.abs(normalY);
              if (eb.kind === "dynamic") eb.grounded = true;
            }
          }
        }
      }
    }
    contact = next;
  }

  return contacts;
}
