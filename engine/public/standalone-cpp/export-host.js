"use strict";
(() => {
  // src/lib/gameResolution.ts
  function resolveProjectResolutionMode(project) {
    if (project?.resolutionMode === "portrait" || project?.resolutionMode === "landscape") {
      return project.resolutionMode;
    }
    return project?.gameSettings?.orientation === "portrait" ? "portrait" : "landscape";
  }
  function getLogicalSizeForMode(mode) {
    return mode === "portrait" ? { w: 720, h: 1280 } : { w: 1280, h: 720 };
  }

  // src/lib/spriteRender.ts
  var DEFAULT_TILE_SIZE = 64;
  var MAX_TILE_SCALE = 64;
  var MAX_TILE_OFFSET = 1e6;
  function normalizeTileScale(value) {
    const numeric = typeof value === "number" ? value : Number(value);
    if (!Number.isFinite(numeric)) return 1;
    return Math.min(MAX_TILE_SCALE, Math.max(0, numeric));
  }
  function normalizeTileOffset(value) {
    const numeric = typeof value === "number" ? value : Number(value);
    if (!Number.isFinite(numeric)) return 0;
    return Math.min(MAX_TILE_OFFSET, Math.max(-MAX_TILE_OFFSET, numeric));
  }
  function channel(value) {
    const input = value.trim();
    const number = Number.parseFloat(input);
    if (!Number.isFinite(number)) return null;
    return Math.max(0, Math.min(1, input.endsWith("%") ? number / 100 : number / 255));
  }
  function alphaChannel(value) {
    if (!value) return 1;
    const input = value.trim();
    const number = Number.parseFloat(input);
    if (!Number.isFinite(number)) return 1;
    return Math.max(0, Math.min(1, input.endsWith("%") ? number / 100 : number));
  }
  function parseTintColor(color) {
    const value = color.trim().toLowerCase();
    if (!value) return null;
    const named = {
      black: "#000000",
      white: "#ffffff",
      red: "#ff0000",
      green: "#008000",
      blue: "#0000ff",
      yellow: "#ffff00",
      cyan: "#00ffff",
      magenta: "#ff00ff",
      gray: "#808080",
      grey: "#808080",
      orange: "#ffa500",
      purple: "#800080",
      transparent: "#ffffff00"
    };
    const normalized = named[value] || value;
    if (normalized.startsWith("#")) {
      const hex = normalized.slice(1);
      if (/^[\da-f]{3}$/i.test(hex)) {
        return {
          r: parseInt(hex[0] + hex[0], 16) / 255,
          g: parseInt(hex[1] + hex[1], 16) / 255,
          b: parseInt(hex[2] + hex[2], 16) / 255,
          a: 1
        };
      }
      if (/^[\da-f]{4}$/i.test(hex)) {
        return {
          r: parseInt(hex[0] + hex[0], 16) / 255,
          g: parseInt(hex[1] + hex[1], 16) / 255,
          b: parseInt(hex[2] + hex[2], 16) / 255,
          a: parseInt(hex[3] + hex[3], 16) / 255
        };
      }
      if (/^[\da-f]{6}$/i.test(hex) || /^[\da-f]{8}$/i.test(hex)) {
        return {
          r: parseInt(hex.slice(0, 2), 16) / 255,
          g: parseInt(hex.slice(2, 4), 16) / 255,
          b: parseInt(hex.slice(4, 6), 16) / 255,
          a: hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1
        };
      }
      return null;
    }
    const rgb = /^rgba?\((.*)\)$/i.exec(normalized);
    if (!rgb) return null;
    const parts = rgb[1].split("/");
    let channels = parts[0].trim().split(/[,\s]+/).filter(Boolean);
    let alpha = parts[1]?.trim();
    if (channels.length === 4 && !alpha) alpha = channels.pop() || "";
    if (channels.length !== 3) return null;
    const [r, g, b] = channels.map(channel);
    if (r === null || g === null || b === null) return null;
    return { r, g, b, a: alphaChannel(alpha) };
  }
  function getSpriteTintColorMatrix(color) {
    const tint = parseTintColor(color);
    if (!tint) return null;
    const factor = (value) => Number((1 - tint.a * (1 - value)).toFixed(6));
    const r = factor(tint.r);
    const g = factor(tint.g);
    const b = factor(tint.b);
    return `${r} 0 0 0 0 0 ${g} 0 0 0 0 0 ${b} 0 0 0 0 0 1 0`;
  }

  // standalone-cpp/web/bridge.ts
  function writeCString(module, value) {
    const bytes = module.lengthBytesUTF8(value) + 1;
    const ptr = module._malloc(bytes);
    if (!ptr) throw new Error("C++ runner could not allocate a string in WASM memory");
    module.stringToUTF8(value, ptr, bytes);
    return { ptr, bytes };
  }
  async function loadFactory(baseUrl) {
    if (typeof window === "undefined") throw new Error("The C++ runner browser bridge requires a browser window");
    if (!window.createStandaloneCppModule) {
      const script = document.createElement("script");
      script.src = new URL("cpp-runner.js", new URL(baseUrl, document.baseURI)).href;
      script.async = true;
      await new Promise((resolve, reject) => {
        script.onload = () => resolve();
        script.onerror = () => reject(new Error(`Unable to load ${script.src}`));
        document.head.appendChild(script);
      });
    }
    if (!window.createStandaloneCppModule) throw new Error("Emscripten did not expose createStandaloneCppModule");
    return window.createStandaloneCppModule;
  }
  var StandaloneCppBridge = class _StandaloneCppBridge {
    constructor(module, handle) {
      this.closed = false;
      this.module = module;
      this.handle = handle;
    }
    static async create(packageJson, baseUrl = "/standalone-cpp/") {
      const factory = await loadFactory(baseUrl);
      const assetBase = new URL(baseUrl, document.baseURI).href;
      const wasmModule = await factory({
        locateFile: (path) => path.endsWith(".wasm") ? new URL("cpp-runner.wasm", assetBase).href : new URL(path, assetBase).href
      });
      const handle = wasmModule._cpp_runner_create();
      if (!handle) throw new Error("C++ runner failed to allocate its runtime handle");
      const bridge = new _StandaloneCppBridge(wasmModule, handle);
      try {
        bridge.load(packageJson);
        return bridge;
      } catch (error) {
        bridge.close();
        throw error;
      }
    }
    load(packageJson) {
      this.assertOpen();
      const encoded = writeCString(this.module, packageJson);
      try {
        const ok = this.module._cpp_runner_load(this.handle, encoded.ptr, encoded.bytes - 1);
        if (!ok) throw new Error(this.lastError() || "C++ runner rejected the game package");
      } finally {
        this.module._free(encoded.ptr);
      }
    }
    keyEvent(key, down) {
      this.assertOpen();
      const encoded = writeCString(this.module, key);
      try {
        this.module._cpp_runner_key_event(this.handle, encoded.ptr, down ? 1 : 0);
      } finally {
        this.module._free(encoded.ptr);
      }
    }
    pointerEvent(kind, x, y, pointerId) {
      this.assertOpen();
      const encoded = writeCString(this.module, kind);
      try {
        this.module._cpp_runner_pointer_event(this.handle, encoded.ptr, x, y, pointerId);
      } finally {
        this.module._free(encoded.ptr);
      }
    }
    /** The C++ kernel decides whether the host timestamp advances a game tick. */
    frame(timestampMs) {
      this.assertOpen();
      return this.module._cpp_runner_frame(this.handle, timestampMs) !== 0;
    }
    snapshot() {
      this.assertOpen();
      const lengthPtr = this.module._malloc(4);
      if (!lengthPtr) throw new Error("C++ runner could not allocate snapshot metadata");
      try {
        const dataPtr = this.module._cpp_runner_snapshot(this.handle, lengthPtr);
        if (!dataPtr) throw new Error(this.lastError() || "C++ runner returned no snapshot");
        const heapU32 = this.module.HEAPU32;
        const byteLength = heapU32 ? heapU32[lengthPtr >>> 2] || 0 : 0;
        const json = byteLength > 0 ? this.module.UTF8ToString(dataPtr, byteLength) : this.module.UTF8ToString(dataPtr);
        return JSON.parse(json);
      } finally {
        this.module._free(lengthPtr);
      }
    }
    lastError() {
      const ptr = this.module._cpp_runner_last_error(this.handle);
      return ptr ? this.module.UTF8ToString(ptr) : "";
    }
    close() {
      if (this.closed) return;
      this.closed = true;
      this.module._cpp_runner_destroy(this.handle);
    }
    assertOpen() {
      if (this.closed) throw new Error("C++ runner bridge is already closed");
    }
  };

  // standalone-cpp/web/dom-host.ts
  var SVG_NS = "http://www.w3.org/2000/svg";
  function cssUrl(value) {
    return `url(${JSON.stringify(value)})`;
  }
  function mountStandaloneCppDomHost(root, packageObject, options = {}) {
    const project = packageObject?.project || packageObject;
    const logical = getLogicalSizeForMode(resolveProjectResolutionMode(project));
    const fit = project?.gameSettings?.displayMode === "fit";
    const baseUrl = options.baseUrl ?? "/standalone-cpp/";
    let runtime = null;
    let raf = 0;
    let disposed = false;
    let scale = 1;
    Object.assign(root.style, {
      position: "fixed",
      inset: "0",
      overflow: "hidden",
      touchAction: "none",
      background: project?.gameSettings?.themeColor || "#000"
    });
    const stage = document.createElement("div");
    Object.assign(stage.style, {
      position: "absolute",
      left: "50%",
      top: "50%",
      width: `${logical.w}px`,
      height: `${logical.h}px`,
      transformOrigin: "center center",
      overflow: "hidden",
      background: project?.gameSettings?.themeColor || "#000"
    });
    root.replaceChildren(stage);
    const resize = () => {
      const width = window.visualViewport?.width || window.innerWidth || 1;
      const height = window.visualViewport?.height || window.innerHeight || 1;
      scale = fit ? Math.min(width / logical.w, height / logical.h) : Math.max(width / logical.w, height / logical.h);
      stage.style.transform = `translate(-50%, -50%) scale(${scale})`;
    };
    const keyDown = (event) => {
      if (!event.repeat) runtime?.keyEvent(event.key, true);
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(event.key)) event.preventDefault();
    };
    const keyUp = (event) => runtime?.keyEvent(event.key, false);
    const keyEscape = (event) => {
      if (event.key === "Escape" && options.onBack) {
        event.preventDefault();
        options.onBack();
      }
    };
    const pointer = (kind) => (event) => {
      if (!runtime) return;
      const bounds = root.getBoundingClientRect();
      if (!Number.isFinite(scale) || scale <= 0) return;
      const x = (event.clientX - bounds.left - bounds.width / 2) / scale;
      const y = (event.clientY - bounds.top - bounds.height / 2) / scale;
      runtime.pointerEvent(kind, x, y, event.pointerId);
      if (kind === "down") {
        try {
          root.setPointerCapture(event.pointerId);
        } catch {
        }
        event.preventDefault();
      }
      if (kind === "up" || kind === "cancel") {
        try {
          if (root.hasPointerCapture(event.pointerId)) root.releasePointerCapture(event.pointerId);
        } catch {
        }
      }
    };
    const pointerDown = pointer("down");
    const pointerMove = pointer("move");
    const pointerUp = pointer("up");
    const pointerCancel = pointer("cancel");
    const tintSvg = document.createElementNS(SVG_NS, "svg");
    tintSvg.setAttribute("aria-hidden", "true");
    tintSvg.setAttribute("focusable", "false");
    tintSvg.setAttribute("width", "0");
    tintSvg.setAttribute("height", "0");
    Object.assign(tintSvg.style, { position: "absolute", width: "0", height: "0", overflow: "hidden", pointerEvents: "none" });
    const tintDefs = document.createElementNS(SVG_NS, "defs");
    tintSvg.appendChild(tintDefs);
    const imageSizes = /* @__PURE__ */ new Map();
    const pendingImageSizes = /* @__PURE__ */ new Set();
    let latestSnapshot = null;
    let renderLatestSnapshot = null;
    const requestImageSize = (url) => {
      if (!url || imageSizes.has(url) || pendingImageSizes.has(url)) return;
      pendingImageSizes.add(url);
      const image = new Image();
      image.onload = () => {
        pendingImageSizes.delete(url);
        if (!image.naturalWidth || !image.naturalHeight) return;
        imageSizes.set(url, { width: image.naturalWidth, height: image.naturalHeight });
        if (!disposed && latestSnapshot) renderLatestSnapshot?.(latestSnapshot);
      };
      image.onerror = () => pendingImageSizes.delete(url);
      image.src = url;
    };
    const render = (snapshot) => {
      latestSnapshot = snapshot;
      tintDefs.replaceChildren();
      const nodes = snapshot.objects.filter((object) => object.visible).sort((a, b) => a.z - b.z).map((object, index) => {
        const element = document.createElement("div");
        element.dataset.cppObjectId = object.id;
        Object.assign(element.style, {
          position: "absolute",
          left: `${logical.w / 2 + object.x - object.sX / 2}px`,
          top: `${logical.h / 2 + object.y - object.sY / 2}px`,
          width: `${Math.max(0, object.sX)}px`,
          height: `${Math.max(0, object.sY)}px`,
          zIndex: String(Math.trunc(object.z)),
          opacity: String(Math.max(0, Math.min(1, object.opacity))),
          transform: `rotate(${object.rot}deg)`,
          transformOrigin: "center center",
          // The source bitmap is responsible for its alpha; never fill its
          // transparent pixels with a tint-colored layer.
          backgroundColor: object.assetUrl ? "transparent" : object.color || "transparent",
          color: object.color || "#fff",
          overflow: "hidden",
          pointerEvents: "auto"
        });
        if (object.assetUrl) {
          requestImageSize(object.assetUrl);
          const imageLayer = document.createElement("div");
          const tileScale = normalizeTileScale(object.tileScale);
          const size = imageSizes.get(object.assetUrl);
          const tileWidth = Math.max(1, (size?.width || DEFAULT_TILE_SIZE) * tileScale);
          const tileHeight = Math.max(1, (size?.height || DEFAULT_TILE_SIZE) * tileScale);
          const tintMatrix = object.tint ? getSpriteTintColorMatrix(object.color || "") : null;
          Object.assign(imageLayer.style, {
            position: "absolute",
            inset: "0",
            pointerEvents: "none",
            backgroundImage: cssUrl(object.assetUrl),
            backgroundRepeat: object.tile ? "repeat" : "no-repeat",
            backgroundSize: object.tile ? `${tileWidth}px ${tileHeight}px` : object.stretch ? "100% 100%" : "contain",
            backgroundPosition: object.tile ? `${normalizeTileOffset(object.tileOffsetX)}px ${normalizeTileOffset(object.tileOffsetY)}px` : "center",
            filter: tintMatrix ? `url(#cpp-sprite-tint-${index})` : ""
          });
          if (tintMatrix) {
            const filter = document.createElementNS(SVG_NS, "filter");
            filter.setAttribute("id", `cpp-sprite-tint-${index}`);
            filter.setAttribute("color-interpolation-filters", "sRGB");
            const matrix = document.createElementNS(SVG_NS, "feColorMatrix");
            matrix.setAttribute("in", "SourceGraphic");
            matrix.setAttribute("type", "matrix");
            matrix.setAttribute("values", tintMatrix);
            filter.appendChild(matrix);
            tintDefs.appendChild(filter);
          }
          element.appendChild(imageLayer);
        }
        if (object.text) {
          const textLayer = document.createElement("div");
          Object.assign(textLayer.style, {
            position: "absolute",
            inset: "0",
            color: object.color || "#fff",
            whiteSpace: "pre-wrap",
            pointerEvents: "none"
          });
          textLayer.textContent = object.text;
          element.appendChild(textLayer);
        }
        return element;
      });
      stage.replaceChildren(tintSvg, ...nodes);
    };
    renderLatestSnapshot = render;
    window.addEventListener("resize", resize);
    window.visualViewport?.addEventListener("resize", resize);
    window.addEventListener("keydown", keyDown, { capture: true });
    window.addEventListener("keyup", keyUp, { capture: true });
    window.addEventListener("keydown", keyEscape);
    root.addEventListener("pointerdown", pointerDown, { passive: false });
    root.addEventListener("pointermove", pointerMove, { passive: false });
    root.addEventListener("pointerup", pointerUp, { passive: false });
    root.addEventListener("pointercancel", pointerCancel, { passive: false });
    resize();
    StandaloneCppBridge.create(JSON.stringify(packageObject), baseUrl).then((created) => {
      if (disposed) {
        created.close();
        return;
      }
      runtime = created;
      render(runtime.snapshot());
      const frame = (time) => {
        if (disposed || !runtime) return;
        if (runtime.frame(time)) render(runtime.snapshot());
        const runtimeError = runtime.lastError();
        if (runtimeError) {
          options.onError?.(runtimeError);
          runtime.close();
          runtime = null;
          return;
        }
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
    }).catch((error) => {
      if (!disposed) options.onError?.(error instanceof Error ? error.message : String(error));
    });
    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.visualViewport?.removeEventListener("resize", resize);
      window.removeEventListener("keydown", keyDown, { capture: true });
      window.removeEventListener("keyup", keyUp, { capture: true });
      window.removeEventListener("keydown", keyEscape);
      root.removeEventListener("pointerdown", pointerDown);
      root.removeEventListener("pointermove", pointerMove);
      root.removeEventListener("pointerup", pointerUp);
      root.removeEventListener("pointercancel", pointerCancel);
      runtime?.close();
      runtime = null;
      root.replaceChildren();
    };
  }

  // standalone-cpp/web/export-host.ts
  function start() {
    const root = document.getElementById("app");
    const packageObject = window.__APPLET_GAME_PACKAGE__;
    if (!root || !packageObject) throw new Error("C++ export could not find #app or game-package.js");
    const showError = (value) => {
      const box = document.createElement("div");
      Object.assign(box.style, {
        position: "fixed",
        inset: "0",
        zIndex: "10000",
        display: "grid",
        placeItems: "center",
        padding: "24px",
        color: "#fff",
        background: "rgba(0,0,0,.88)",
        font: "14px system-ui"
      });
      const panel = document.createElement("div");
      Object.assign(panel.style, { maxWidth: "560px", padding: "20px", border: "1px solid #444", borderRadius: "12px", background: "#171717" });
      panel.textContent = `C++ runtime stopped: ${value}`;
      box.appendChild(panel);
      document.body.appendChild(box);
    };
    const dispose = mountStandaloneCppDomHost(root, packageObject, {
      baseUrl: "./standalone-cpp/",
      onError: showError
    });
    window.addEventListener("pagehide", dispose, { once: true });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();
