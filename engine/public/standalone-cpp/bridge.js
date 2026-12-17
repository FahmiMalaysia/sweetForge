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
export {
  StandaloneCppBridge
};
