/**
 * Test-only Box2D WASM loader for vitest (Node environment).
 *
 * The browser loads /wasm/box2d.wasm via fetch; Node has no public/ origin,
 * so tests read the binary straight from node_modules and inject it into
 * physicsWorld.ts. Call `await initBox2DForTests()` in a beforeAll() before
 * any test that steps the physics world.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import Box2DFactory from "box2d-wasm";
import { injectBox2DLoader, ensureBox2DReady } from "./physicsWorld";

export async function initBox2DForTests(): Promise<void> {
  const req = createRequire(path.join(process.cwd(), "package.json"));
  const wasmPath = req.resolve("box2d-wasm/dist/es/Box2D.wasm");
  injectBox2DLoader(Box2DFactory({
    wasmBinary: fs.readFileSync(wasmPath),
    locateFile: () => wasmPath,
  }));
  const ok = await ensureBox2DReady();
  if (!ok) throw new Error("Box2D WASM failed to initialise in test environment");
}
