export type CppObjectSnapshot = {
  id: string;
  name: string;
  parent: number;
  x: number;
  y: number;
  localX: number;
  localY: number;
  rot: number;
  sX: number;
  sY: number;
  z: number;
  opacity: number;
  visible: boolean;
  color: string;
  assetUrl: string;
  text: string;
  stretch: boolean;
  tile: boolean;
  tint: boolean;
  tileScale: number;
  tileOffsetX: number;
  tileOffsetY: number;
  vx: number;
  vy: number;
  vrot: number;
  grounded: boolean;
  groundId: string;
  type: string;
};

export type CppRuntimeSnapshot = {
  frame: number;
  timeMs: number;
  delta: number;
  fixedDelta: number;
  sceneId: string;
  objects: CppObjectSnapshot[];
  contacts: Array<Record<string, unknown>>;
  globals: Record<string, unknown>;
  eventLog: string[];
};

type CppWasmModule = {
  /** Memory views are only present when EXPORTED_RUNTIME_METHODS includes
   *  them (newer Emscripten omits them by default) — snapshot() falls back to
   *  NUL-terminated reads when they are absent. */
  HEAPU8?: Uint8Array;
  HEAPU32?: Uint32Array;
  _malloc(size: number): number;
  _free(ptr: number): void;
  _cpp_runner_create(): number;
  _cpp_runner_destroy(handle: number): void;
  _cpp_runner_load(handle: number, jsonPtr: number, length: number): number;
  _cpp_runner_key_event(handle: number, keyPtr: number, down: number): void;
  _cpp_runner_pointer_event(handle: number, kindPtr: number, x: number, y: number, pointerId: number): void;
  _cpp_runner_frame(handle: number, timestampMs: number): number;
  _cpp_runner_snapshot(handle: number, lengthPtr: number): number;
  _cpp_runner_last_error(handle: number): number;
  stringToUTF8(value: string, ptr: number, maxBytes: number): void;
  lengthBytesUTF8(value: string): number;
  UTF8ToString(ptr: number, maxBytesToRead?: number): string;
};

type CppFactory = (options?: Record<string, unknown>) => Promise<CppWasmModule>;

declare global {
  interface Window {
    createStandaloneCppModule?: CppFactory;
  }
}

function writeCString(module: CppWasmModule, value: string): { ptr: number; bytes: number } {
  const bytes = module.lengthBytesUTF8(value) + 1;
  const ptr = module._malloc(bytes);
  if (!ptr) throw new Error("C++ runner could not allocate a string in WASM memory");
  module.stringToUTF8(value, ptr, bytes);
  return { ptr, bytes };
}

async function loadFactory(baseUrl: string): Promise<CppFactory> {
  if (typeof window === "undefined") throw new Error("The C++ runner browser bridge requires a browser window");
  if (!window.createStandaloneCppModule) {
    const script = document.createElement("script");
    script.src = new URL("cpp-runner.js", new URL(baseUrl, document.baseURI)).href;
    script.async = true;
    await new Promise<void>((resolve, reject) => {
      script.onload = () => resolve();
      script.onerror = () => reject(new Error(`Unable to load ${script.src}`));
      document.head.appendChild(script);
    });
  }
  if (!window.createStandaloneCppModule) throw new Error("Emscripten did not expose createStandaloneCppModule");
  return window.createStandaloneCppModule;
}

/**
 * Thin browser adapter. It only forwards raw device input and timestamps,
 * and returns snapshots; game state, tick decisions, script dispatch,
 * hierarchy and movement live in the C++ WASM module.
 */
export class StandaloneCppBridge {
  private readonly module: CppWasmModule;
  private readonly handle: number;
  private closed = false;

  private constructor(module: CppWasmModule, handle: number) {
    this.module = module;
    this.handle = handle;
  }

  static async create(packageJson: string, baseUrl = "/standalone-cpp/"): Promise<StandaloneCppBridge> {
    const factory = await loadFactory(baseUrl);
    const assetBase = new URL(baseUrl, document.baseURI).href;
    const wasmModule = await factory({
      locateFile: (path: string) => path.endsWith(".wasm") ? new URL("cpp-runner.wasm", assetBase).href : new URL(path, assetBase).href,
    });
    const handle = wasmModule._cpp_runner_create();
    if (!handle) throw new Error("C++ runner failed to allocate its runtime handle");
    const bridge = new StandaloneCppBridge(wasmModule, handle);
    try {
      bridge.load(packageJson);
      return bridge;
    } catch (error) {
      bridge.close();
      throw error;
    }
  }

  load(packageJson: string): void {
    this.assertOpen();
    const encoded = writeCString(this.module, packageJson);
    try {
      const ok = this.module._cpp_runner_load(this.handle, encoded.ptr, encoded.bytes - 1);
      if (!ok) throw new Error(this.lastError() || "C++ runner rejected the game package");
    } finally {
      this.module._free(encoded.ptr);
    }
  }

  keyEvent(key: string, down: boolean): void {
    this.assertOpen();
    const encoded = writeCString(this.module, key);
    try { this.module._cpp_runner_key_event(this.handle, encoded.ptr, down ? 1 : 0); }
    finally { this.module._free(encoded.ptr); }
  }

  pointerEvent(kind: "down" | "move" | "up" | "cancel", x: number, y: number, pointerId: number): void {
    this.assertOpen();
    const encoded = writeCString(this.module, kind);
    try { this.module._cpp_runner_pointer_event(this.handle, encoded.ptr, x, y, pointerId); }
    finally { this.module._free(encoded.ptr); }
  }

  /** The C++ kernel decides whether the host timestamp advances a game tick. */
  frame(timestampMs: number): boolean {
    this.assertOpen();
    return this.module._cpp_runner_frame(this.handle, timestampMs) !== 0;
  }

  snapshot(): CppRuntimeSnapshot {
    this.assertOpen();
    const lengthPtr = this.module._malloc(4);
    if (!lengthPtr) throw new Error("C++ runner could not allocate snapshot metadata");
    try {
      const dataPtr = this.module._cpp_runner_snapshot(this.handle, lengthPtr);
      if (!dataPtr) throw new Error(this.lastError() || "C++ runner returned no snapshot");
      // FIX: newer Emscripten builds no longer export HEAP views by default.
      // Before this fix, `undefined[ptr]` crashed the whole runner with
      // "Cannot read properties of undefined (reading '<ptr>')" on every play
      // session. Prefer the typed view when exported; otherwise read the
      // NUL-terminated JSON string directly (the kernel writes a C string).
      const heapU32 = this.module.HEAPU32;
      const byteLength = heapU32 ? (heapU32[lengthPtr >>> 2] || 0) : 0;
      const json = byteLength > 0 ? this.module.UTF8ToString(dataPtr, byteLength) : this.module.UTF8ToString(dataPtr);
      return JSON.parse(json) as CppRuntimeSnapshot;
    } finally {
      this.module._free(lengthPtr);
    }
  }

  lastError(): string {
    const ptr = this.module._cpp_runner_last_error(this.handle);
    return ptr ? this.module.UTF8ToString(ptr) : "";
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.module._cpp_runner_destroy(this.handle);
  }

  private assertOpen(): void {
    if (this.closed) throw new Error("C++ runner bridge is already closed");
  }
}
