/**
 * Type definitions for the runtime core.
 *
 * The `RuntimeState` interface intentionally mirrors what the editor's
 * RUN state (GameEngineApp.tsx → useScriptRunner → runState) used to
 * hold. After the Phase-1 refactor, BOTH the editor and the standalone
 * web export instantiate THIS state shape via `createInitialState`.
 *
 * Why duplicate it instead of using the editor's RunState?
 *   - Editor RunState is React-coupled (useRef, setDebugLogs, etc.).
 *   - The web export runs without React.
 *   common state shape lets us replace each side's runState with the
 * SAME one without losing either side's editor-only / export-only
 * niceties (they live in `RuntimeServices`, not in the state itself).
 */
import type { Velocity } from "./helpers";
import type { RuntimeSceneSnapshot } from "../runtimeBootstrap";

export interface RuntimeState {
  scenes: RuntimeSceneSnapshot[];
  activeSceneId: string;
  objects: any[];
  /** Inactive localStorage template trees: searchable/cloneable, never simulated. */
  inactiveObjects: any[];
  globals: Record<string, any>;
  locals: Record<string, Record<string, any>>;
  velocities: Velocity[];
  camera: any;
  cameraShake: { intensity: number; until: number };
  globalRAM: Record<string, any>;
  localization: any;
  activeLocale: string;
  storagePrefix: string;
  pendingSceneRef: string | null;
  running: boolean;
  paused: boolean;
  keyboard: Record<string, boolean>;
  typewriters: Record<string, any>;
  debugVars: Record<string, any>;
  streamSceneQueue: any[];
  streamCompleted: any[];
  loadingProgress: Record<string, number>;
  createdIds: string[];
  runtimeErrors: string[];
  allObjectNames: string[];
  allSoundNames: string[];
}

/**
 * Services that THE HOST injects.
 *
 * The core owns `RuntimeState`. The host owns everything that interacts
 * with the world: DOM, audio, frames, fonts. This separation lets one
 * `RuntimeCore` instance serve:
 *   - the editor preview (via useScriptRunner / GameEngineApp, React)
 *   - the /play page (also via GameEngineApp, React)
 *   - the standalone web export (via entry.ts, vanilla DOM)
 *
 * If two hosts supply identical services for the same input state,
 * the result MUST be identical (modulo time-stamps). That is the
 * correctness contract — and the whole point of this refactor.
 */
export interface RuntimeServices {
  /** Sink for runtime errors and `log()` builtin output. */
  log: (msg: string, level?: "log" | "error") => void;

  // ---------- Audio ----------
  playSound: (id: string, volume: number) => void;
  stopSound: (id: string) => void;
  pauseSound: (id: string) => void;
  resumeSound: (id: string) => void;
  setVolume: (id: string, volume: number) => void;
  loopSound: (id: string, loop: boolean) => void;

  // ---------- Camera shake ----------
  /** Mutates state.cameraShake with intensity + duration. */
  setCameraShake: (intensity: number, durationSec: number) => void;

  // ---------- Locale ----------
  /** Resolve an arbitrary locale string to a canonical locale. */
  resolveSetLocale: (locale: string) => string;
  /** Translate a game text key against loaded language packs. */
  translate: (key: string, fallback?: string, variables?: Record<string, unknown>) => string;
  /** Change the logical game canvas mode for the active Run session. */
  setResolutionMode?: (mode: "landscape" | "portrait") => boolean | void;

  // ---------- Frame loop ----------
  /** Frame hook — host decides whether to use rAF, node tick, etc. */
  requestFrame: (cb: (time: number) => void) => number;
  cancelFrame: (id: number) => void;
  /** Monotonic clock in milliseconds. */
  now: () => number;
  /** Host asks the shell to render the latest state. Called once per
   * committed frame, after physics, before next tick. */
  renderTick: () => void;
}

/**
 * Callbacks emitted by `RuntimeCore` for the host to observe.
 * Optional — only used by the editor's debug surface.
 */
export interface RuntimeObservers {
  onDebugLog?: (log: { type: "error" | "log"; msg: string }) => void;
  onFrameRender?: (state: RuntimeState) => void;
}
