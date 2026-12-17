import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { createRequire } from "node:module";

const root = resolve(new URL("../..", import.meta.url).pathname);
const publicCpp = join(root, "public/standalone-cpp");
const playwrightPath = process.env.PLAYWRIGHT_MODULE || "/home/user/.cache/playwright-runner/node_modules/playwright";
const require = createRequire(import.meta.url);
const { chromium } = require(playwrightPath);
const sharp = require("sharp");

const html = `<!doctype html><html><head><meta charset="utf-8"></head><body>
<script type="module">
  import { StandaloneCppBridge } from "/standalone-cpp/bridge.js";
  window.createCppBridge = (json) => StandaloneCppBridge.create(json, "/standalone-cpp/");
  window.cppBridgeReady = true;
</script></body></html>`;

const server = createServer((request, response) => {
  const pathname = new URL(request.url || "/", "http://127.0.0.1").pathname;
  if (pathname === "/") {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(html);
    return;
  }
  if (pathname === "/export") {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(`<!doctype html><html><head><meta charset="utf-8"><style>html,body,#app{margin:0;width:100%;height:100%;overflow:hidden}</style></head><body><div id="app"></div><script>window.__APPLET_GAME_PACKAGE__=${JSON.stringify(project)}</script><script src="/standalone-cpp/export-host.js"></script></body></html>`);
    return;
  }
  const assets = {
    "/standalone-cpp/export-host.js": ["export-host.js", "text/javascript; charset=utf-8"],
    "/standalone-cpp/bridge.js": ["bridge.js", "text/javascript; charset=utf-8"],
    "/standalone-cpp/cpp-runner.js": ["cpp-runner.js", "text/javascript; charset=utf-8"],
    "/standalone-cpp/cpp-runner.wasm": ["cpp-runner.wasm", "application/wasm"],
  };
  const asset = assets[pathname];
  if (!asset) { response.writeHead(404).end(); return; }
  response.writeHead(200, { "content-type": asset[1], "cache-control": "no-store" });
  response.end(readFileSync(join(publicCpp, asset[0])));
});

const project = {
  format: "applet-engine-game-package",
  version: 1,
  _c: 1,
  project: {
    id: "cpp-browser-smoke",
    resolutionMode: "landscape",
    gameSettings: { startupSceneId: "scene-1", themeColor: "#123456", displayMode: "fit" },
    scenes: [{ id: "scene-1", name: "Main", objects: [
      {
        id: "parent", name: "Parent", type: "node",
        transform: { x: 10, y: 20, sX: 100, sY: 100, rot: 0, visible: false },
        components: [],
        children: [{
          id: "player", name: "Player", type: "node",
          transform: { x: 5, y: 0, sX: 20, sY: 20, rot: 0, visible: true },
          components: [
            { id: "rb", type: "rigidbody", bodyType: "dynamic", gravity: 1, mass: 1, sensorType: "solid" },
            { id: "script", type: "script", useCode: true, code: `on run:\n    velocity(vx=0)\non tick:\n    if key_down("ArrowRight"):\n        velocity(vx=120)\n    else:\n        velocity(vx=0)` },
          ],
          children: [],
        }],
      },
      {
        id: "floor", name: "Floor", type: "node",
        transform: { x: 100, y: 120, sX: 300, sY: 20, rot: 0, visible: true },
        components: [
          { id: "f-rb", type: "rigidbody", bodyType: "static", gravity: 0, mass: 1, sensorType: "solid" },
          { id: "f-col", type: "collision", collisionType: "box", width: 300, height: 20 },
        ],
        children: [],
      },
      {
        id: "button", name: "Button", type: "node",
        transform: { x: 300, y: 200, sX: 80, sY: 80, rot: 0, visible: true, z: 5 },
        components: [
          { id: "button-text", type: "text", text: "Tap me" },
          { id: "button-script", type: "script", useCode: true, code: `on touch:\n    g.clicks += 1\n    g.pointer_x = pointer_x()\n    if pointer_down():\n        g.pointer_seen = True\n    set_text("Clicked")\non touch_up:\n    g.released = True` },
        ],
        children: [],
      },
      {
        id: "alpha-sprite", name: "Alpha Sprite", type: "node",
        transform: { x: -250, y: 0, sX: 80, sY: 80, visible: true, z: 6 },
        components: [{ id: "alpha", type: "sprite", color: "#ff00ff", stretch: false, assetUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAEUlEQVR42mNgYGBg+M/A8B8ABQQB/7afCykAAAAASUVORK5CYII=" }],
        children: [],
      },
      {
        id: "alpha-stretch", name: "Alpha Stretch", type: "node",
        transform: { x: -100, y: 0, sX: 80, sY: 80, visible: true, z: 7 },
        components: [{ id: "stretch", type: "sprite", color: "#00ff00", stretch: true, tint: true, assetUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAEUlEQVR42mNgYGBg+M/A8B8ABQQB/7afCykAAAAASUVORK5CYII=" }],
        children: [],
      },
      {
        id: "uv-repeat", name: "UV Repeat", type: "node",
        transform: { x: 150, y: 0, sX: 160, sY: 80, visible: true, z: 8 },
        components: [{ id: "tile", type: "sprite", color: "#ff00ff", stretch: false, tile: true, tileScale: 32, tileOffsetX: 1, tileOffsetY: 0, assetUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAEUlEQVR42mNgYGBg+M/A8B8ABQQB/7afCykAAAAASUVORK5CYII=" }],
        children: [],
      },
    ]}],
  },
};

await new Promise((resolveListen, rejectListen) => {
  server.once("error", rejectListen);
  server.listen(0, "127.0.0.1", resolveListen);
});
const address = server.address();
if (!address || typeof address === "string") throw new Error("Could not start C++ browser smoke server");

let browser;
try {
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  const page = await browser.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto(`http://127.0.0.1:${address.port}/`, { waitUntil: "load" });
  await page.waitForFunction(() => window.cppBridgeReady === true);
  const results = await page.evaluate(async (packageProject) => {
    const bridge = await window.createCppBridge(JSON.stringify(packageProject));
    const initial = bridge.snapshot();
    bridge.keyEvent("ArrowRight", true);
    const advanced = bridge.frame(1000 / 120);
    const moving = bridge.snapshot();
    bridge.keyEvent("ArrowRight", false);
    bridge.frame(2 * 1000 / 120);
    const stopped = bridge.snapshot();
    bridge.pointerEvent("down", 300, 200, 7);
    const tapped = bridge.snapshot();
    bridge.pointerEvent("up", 300, 200, 7);
    const released = bridge.snapshot();
    bridge.close();
    return { initial, advanced, moving, stopped, tapped, released };
  }, project);
  if (pageErrors.length) throw new Error(`Browser errors: ${pageErrors.join("; ")}`);

  const player = (snapshot) => snapshot.objects.find((object) => object.id === "player");
  if (player(results.initial).visible !== false) throw new Error("C++ hierarchy visibility inheritance failed");
  if (Math.abs(player(results.initial).x - 15) > 1e-9) throw new Error("C++ hierarchy transform composition failed");
  if (!results.advanced) throw new Error("C++ runner did not advance the first browser frame");
  if (Math.abs(player(results.moving).vx - 120) > 1e-9) throw new Error("C++ script/input did not set velocity");
  if (Math.abs(player(results.moving).x - 16) > 1e-7) throw new Error("C++ tick did not integrate movement");
  if (Math.abs(player(results.stopped).vx) > 1e-9) throw new Error("C++ key-up/script path did not stop movement");
  const button = (snapshot) => snapshot.objects.find((object) => object.id === "button");
  if (button(results.tapped).text !== "Clicked") throw new Error("C++ pointer/touch event did not update the button text");
  if (results.tapped.globals.clicks !== 1 || results.tapped.globals.pointer_seen !== true) throw new Error("C++ pointer hit-test or touch script dispatch failed");
  if (results.released.globals.released !== true) throw new Error("C++ pointer-up did not dispatch the release script event");

  const exportPage = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const exportErrors = [];
  exportPage.on("pageerror", (error) => exportErrors.push(error.message));
  await exportPage.goto(`http://127.0.0.1:${address.port}/export`, { waitUntil: "load" });
  await exportPage.waitForSelector('[data-cpp-object-id="floor"]', { timeout: 15000 });
  await exportPage.waitForSelector('[data-cpp-object-id="alpha-sprite"]', { timeout: 15000 });
  await exportPage.waitForSelector('[data-cpp-object-id="alpha-stretch"]', { timeout: 15000 });
  await exportPage.waitForSelector('[data-cpp-object-id="uv-repeat"]', { timeout: 15000 });
  await exportPage.waitForFunction(() => {
    const image = document.querySelector('[data-cpp-object-id="uv-repeat"] > div');
    return image && getComputedStyle(image).backgroundSize === "64px 32px";
  }, null, { timeout: 15000 });

  const exportObjectCount = await exportPage.locator("[data-cpp-object-id]").count();
  const rendererStyles = await exportPage.evaluate(() => {
    const getImageStyle = (id) => {
      const element = document.querySelector(`[data-cpp-object-id="${id}"]`);
      const image = element?.querySelector(":scope > div");
      if (!element || !image) return null;
      const style = getComputedStyle(image);
      const bounds = element.getBoundingClientRect();
      return {
        background: getComputedStyle(element).backgroundColor,
        size: style.backgroundSize,
        repeat: style.backgroundRepeat,
        position: style.backgroundPosition,
        bounds: { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height },
      };
    };
    return {
      contain: getImageStyle("alpha-sprite"),
      stretch: getImageStyle("alpha-stretch"),
      tile: getImageStyle("uv-repeat"),
      theme: getComputedStyle(document.getElementById("app")).backgroundColor,
    };
  });
  const screenshot = await sharp(await exportPage.screenshot()).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const screenshotScaleX = screenshot.info.width / 1280;
  const screenshotScaleY = screenshot.info.height / 720;
  const screenshotPixel = (bounds, x, y) => {
    const px = Math.floor((bounds.x + x) * screenshotScaleX);
    const py = Math.floor((bounds.y + y) * screenshotScaleY);
    const offset = (py * screenshot.info.width + px) * screenshot.info.channels;
    return Array.from(screenshot.data.subarray(offset, offset + 4));
  };
  const alphaPixels = {
    containTransparent: screenshotPixel(rendererStyles.contain.bounds, 10, 40),
    containOpaque: screenshotPixel(rendererStyles.contain.bounds, 60, 40),
    containLetterbox: screenshotPixel(rendererStyles.contain.bounds, 60, 10),
    stretchTransparent: screenshotPixel(rendererStyles.stretch.bounds, 10, 10),
    stretchOpaque: screenshotPixel(rendererStyles.stretch.bounds, 60, 10),
    tilePattern: [
      screenshotPixel(rendererStyles.tile.bounds, 17, 16),
      screenshotPixel(rendererStyles.tile.bounds, 49, 16),
      screenshotPixel(rendererStyles.tile.bounds, 81, 16),
      screenshotPixel(rendererStyles.tile.bounds, 113, 16),
    ],
  };
  const expectedBackground = [18, 52, 86, 255];
  const expectedRed = [255, 0, 0, 255];
  const expectedBlack = [0, 0, 0, 255];
  const pixelMatches = (actual, expected) => actual.every((channel, index) => channel === expected[index]);
  const pixelNear = (actual, expected, tolerance = 6) => actual.every((channel, index) => Math.abs(channel - expected[index]) <= tolerance);
  if (exportErrors.length) throw new Error(`Standalone C++ export host errors: ${exportErrors.join("; ")}`);
  if (exportObjectCount < 1) throw new Error("Standalone export host did not render C++ snapshots");
  if (rendererStyles.contain?.size !== "contain") throw new Error(`Stretch Image off did not preserve contain geometry: ${JSON.stringify(rendererStyles.contain)}`);
  if (rendererStyles.stretch?.size !== "100% 100%") throw new Error(`Stretch Image on did not fill the object bounds: ${JSON.stringify(rendererStyles.stretch)}`);
  if (rendererStyles.tile?.repeat !== "repeat" || rendererStyles.tile?.size !== "64px 32px" || rendererStyles.tile?.position !== "1px 0px") {
    throw new Error(`UV Repeat export styles are wrong: ${JSON.stringify(rendererStyles.tile)}`);
  }
  if (!pixelMatches(alphaPixels.containTransparent, expectedBackground) || !pixelMatches(alphaPixels.containOpaque, expectedRed) || !pixelMatches(alphaPixels.containLetterbox, expectedBackground)) {
    throw new Error(`Stretch Image off alpha/contain rendering failed: ${JSON.stringify(alphaPixels)}`);
  }
  if (!pixelMatches(alphaPixels.stretchTransparent, expectedBackground) || !pixelMatches(alphaPixels.stretchOpaque, expectedBlack)) {
    throw new Error(`Stretch Image on alpha rendering failed: ${JSON.stringify(alphaPixels)}`);
  }
  const expectedTilePattern = [expectedBackground, expectedRed, expectedBackground, expectedRed];
  if (alphaPixels.tilePattern.some((pixel, index) => !pixelNear(pixel, expectedTilePattern[index]))) {
    throw new Error(`UV Repeat did not render its transparent/opaque pattern: ${JSON.stringify(alphaPixels.tilePattern)}`);
  }

  console.log(JSON.stringify({
    status: "PASS",
    browser: "Chromium",
    wasm: "loaded through C ABI bridge and standalone export host",
    verified: ["WASM load", "C ABI package load", "C++ script dispatch", "keyboard input forwarding", "C++ tick", "velocity/movement", "hierarchy transform", "visible=false inheritance", "pointer hit-test/touch/down/up script dispatch", "source-alpha pixel composition in contain and stretch modes", "alpha-preserving RGB tint", "UV Repeat with intrinsic tile size and offset", "standalone export host renders C++ snapshots"],
    initial: { x: player(results.initial).x, y: player(results.initial).y, visible: player(results.initial).visible },
    afterRightInput: { x: player(results.moving).x, vx: player(results.moving).vx, frame: results.moving.frame },
    afterKeyUp: { x: player(results.stopped).x, vx: player(results.stopped).vx, frame: results.stopped.frame },
    pointerButton: { text: button(results.tapped).text, clicks: results.tapped.globals.clicks, released: results.released.globals.released },
    rendererStyles,
    alphaPixels,
  }, null, 2));
} finally {
  if (browser) await browser.close();
  await new Promise((resolveClose) => server.close(() => resolveClose()));
}
