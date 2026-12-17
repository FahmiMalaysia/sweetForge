import { afterEach, describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { buildClientWebExport } from "./webExportClient";

const project = {
  id: "web-export-test",
  name: "Web Export Test",
  resolutionMode: "landscape",
  scenes: [{ id: "main", name: "Main", objects: [], variables: [] }],
  assets: [],
  joysticks: [],
  gameSettings: {
    appName: "Web Export Test",
    packageName: "com.example.webexporttest",
    startupSceneId: "main",
    orientation: "portrait",
    displayMode: "fit",
    themeColor: "#101820",
  },
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("client web export runtime selection", () => {
  it("OFFLINE mode embeds EVERYTHING into index.html (single self-contained file)", async () => {
    vi.stubGlobal("document", { baseURI: "https://builder.example/editor/" });
    const fetchMock = vi.fn(async () => new Response("shared-runtime", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const { blob } = await buildClientWebExport(project, {
      runtimeOrigin: null,
      runtimeUrl: "https://builder.example/export-runtime.js",
    });
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const index = await zip.file("index.html")!.async("string");
    const serviceWorker = await zip.file("service-worker.js")!.async("string");

    expect(fetchMock).toHaveBeenCalledTimes(5); // 1 runtime + 4 Box2D wasm assets
    expect(await zip.file("game-runtime.js")!.async("string")).toBe("shared-runtime");
    // ONE ENGINE (PHASE-2): the separate C++/WASM runner was removed — no
    // standalone-cpp files may ever appear in an export again.
    expect(zip.file("standalone-cpp/cpp-runner.wasm")).toBeNull();
    expect(zip.file("standalone-cpp/export-host.js")).toBeNull();
    expect(index).not.toContain("standalone-cpp");
    expect(serviceWorker).not.toContain("standalone-cpp");
    // Box2D C++ WASM physics engine ships with the embedded offline runtime.
    expect(zip.file("wasm/Box2D.js")).not.toBeNull();
    expect(zip.file("wasm/Box2D.simd.js")).not.toBeNull();
    expect(zip.file("wasm/Box2D.wasm")).not.toBeNull();
    expect(zip.file("wasm/Box2D.simd.wasm")).not.toBeNull();
  });

  it("index.html is 100% self-contained: runtime + package + stubs + Box2D UMD + wasm all inline, ZERO external scripts", async () => {
    vi.stubGlobal("document", { baseURI: "https://builder.example/editor/" });
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("export-runtime.js")) {
        return new Response("shared-runtime", { status: 200 });
      }
      return new Response("binary-stub", { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    // No options at all — this is exactly what the editor's Export Web calls.
    const { blob } = await buildClientWebExport(project);
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const index = await zip.file("index.html")!.async("string");

    // ZERO external <script src> — the file must boot when it is the ONLY
    // file on disk (double-clicked inside a ZIP preview, moved alone, opened
    // from WhatsApp/Android content://). fetch()/XHR are blocked there and
    // even sibling files disappear, so nothing may be loaded externally.
    expect(index).not.toContain("<script src=");
    // Runtime inlined (the fixture runtime text appears inside the HTML).
    expect(index).toContain("shared-runtime");
    // Game package + capacitor stubs inlined.
    expect(index).toContain("window.__APPLET_GAME_PACKAGE__");
    expect(index).toContain("window.Capacitor");
    // Box2D UMD factory sources + .wasm binaries preloaded as inline data —
    // physicsWorld evaluates the JS and passes wasmBinary to Emscripten, so
    // physics runs with zero network and zero sibling files.
    expect(index).toContain("window.__BOX2D_WASM_JS__");
    expect(index).toContain("window.__BOX2D_WASM_BINARY__");
    expect(index).toContain('"Box2D.wasm"');
    expect(index).toContain('"Box2D.simd.wasm"');
    // Boot guard: any startup failure must be VISIBLE, never a silent black
    // screen (the exact complaint this fixes).
    expect(index).toContain('id="boot-error"');
    expect(index).toContain('id="boot-status"');
    expect(index).toContain("applet:ready");
    // Version stamp — a fresh export identifies itself (status bar + console)
    // so an old/cached download is instantly tellable from a new one.
    // FIX (P10): stamp kini dijana dinamik (define bundle / tarikh sesi dev),
    // jadi ujian menyemak corak, bukan string hardcoded yang tidak pernah berubah.
    expect(index).toMatch(/build \d{4}-\d{2}-\d{2}/);
    // README explains the double-click workflow.
    const readme = await zip.file("README.txt")!.async("string");
    expect(readme).toContain("double-click run-game.py");
    expect(readme).toContain("double-click index.html");
    expect(readme).toContain("works even completely");
    expect(readme).toContain("run-game.py");
    expect(readme).toMatch(/build \d{4}-\d{2}-\d{2}/);
    // run-game.py ships in every web ZIP: one double-click starts a local
    // HTTP server + opens the browser (CrazyGames/itch.io-style hosting on
    // the user's own machine). Python is NOT needed for APK builds.
    const pyServer = await zip.file("run-game.py")!.async("string");
    expect(pyServer).toContain("ThreadingHTTPServer");
    expect(pyServer).toContain("application/wasm");
    expect(pyServer).toContain("webbrowser.open");
    expect(pyServer).toContain("import flask");
    // Auto-finds index.html (own folder → www/ → any subfolder) so running
    // it from the wrong folder shows a clear message, not a raw Flask 404.
    expect(pyServer).toContain("find_web_root");
    expect(pyServer).toContain('"www"');
  });

  it("LIVE mode (runtimeOrigin string) stays opt-in: index fetches the runtime from the origin", async () => {
    vi.stubGlobal("document", { baseURI: "https://builder.example/editor/" });
    const fetchMock = vi.fn(async () => new Response("shared-runtime", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const { blob } = await buildClientWebExport(project, { runtimeOrigin: "https://cdn.example" });
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const index = await zip.file("index.html")!.async("string");

    // LIVE fetches on every load; nothing is embedded.
    expect(index).toContain("https://cdn.example/export-runtime.js");
    expect(zip.file("game-runtime.js")).toBeNull();
    expect(zip.file("wasm/Box2D.wasm")).toBeNull();
    // …and even a LIVE build must fail VISIBLY (boot guard still present).
    expect(index).toContain('id="boot-error"');
  });

  // LANDSCAPE/PORTRAIT PARITY REGRESSION — the exported build's device
  // orientation lock + rotate-warning CSS must follow the LOGICAL CANVAS mode
  // (project.resolutionMode — what the user designed in the editor GAME VIEW),
  // NOT gameSettings.orientation. The fixture above is the exact conflict that
  // used to break users: portrait device lock + landscape canvas.
  it("orientation lock + warn CSS follow the canvas mode, not gameSettings.orientation", async () => {
    vi.stubGlobal("document", { baseURI: "https://builder.example/editor/" });
    const fetchMock = vi.fn(async () => new Response("shared-runtime", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const { blob } = await buildClientWebExport(project, { runtimeOrigin: "https://cdn.example" });
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const index = await zip.file("index.html")!.async("string");
    const manifest = await zip.file("manifest.webmanifest")!.async("string");

    // Canvas is landscape (resolutionMode: "landscape") → the lock request in
    // the boot script and the PWA manifest must be landscape even though
    // gameSettings.orientation says "portrait".
    expect(index).toContain('screen.orientation.lock("landscape")');
    expect(manifest).toContain('"orientation": "landscape"');
    // Orientation warn overlay telah DIBUANG — APK/OS ikut tetapan dev
    // (orientation lock), jadi tiada arahan "Please rotate your device".
    expect(index).not.toContain("applet-orientation-warn");
    expect(index).not.toContain("Please rotate your device");
  });

  it("portrait canvas exports lock portrait (editor GAME VIEW parity)", async () => {
    vi.stubGlobal("document", { baseURI: "https://builder.example/editor/" });
    const fetchMock = vi.fn(async () => new Response("shared-runtime", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const { blob } = await buildClientWebExport(
      { ...project, resolutionMode: "portrait", gameSettings: { ...project.gameSettings, orientation: "landscape" } },
      { runtimeOrigin: "https://cdn.example" },
    );
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const index = await zip.file("index.html")!.async("string");
    const manifest = await zip.file("manifest.webmanifest")!.async("string");

    // Portrait canvas wins over the conflicting "landscape" device lock —
    // a portrait-designed game must never ship as a landscape-locked build.
    expect(index).toContain('screen.orientation.lock("portrait")');
    expect(manifest).toContain('"orientation": "portrait"');
    // Tiada orientation warn dalam kedua-dua mod (overlay dibuang).
    expect(index).not.toContain("applet-orientation-warn");
    expect(index).not.toContain("Please rotate your device");
  });
});
