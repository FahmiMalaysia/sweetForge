/**
 * Script context (`ctx`) builder.
 *
 * Every script execution in the runtime gets the same `ctx` shape so
 * builtins (`play_sound`, `set_camera_shake`, `translate`, etc.) read
 * the same fields regardless of whether we're in the editor preview
 * or the standalone web export.
 *
 * The fields mirror `useScriptRunner.ts:1492-1564` (the editor) and
 * `entry.ts:1697-1762` (the runtime). Both sides had drifted — there
 * is now one source of truth.
 */
import { resolveInitialGameLocale, translateGameText } from "../gameI18n";
import { normalizeGameLocalization } from "../gameI18n";
import type { CachedProgram } from "./programCache";
import type { RuntimeServices, RuntimeState } from "./types";

/**
 * Shared state needed for ctx construction. Designed so the editor
 * can supply its own flavour: pass either `pkg.project.assets` or any
 * other asset array.
 */
export interface CtxAssets {
  assets: any[];
  animationClips: any[];
  scenes: Array<{ id: string; name: string }>;
}

/**
 * Compute the ctx object passed to `runBytecodeEvent` / `runEvent`.
 *
 * @param object - The script's parent object (used to scope `locals`).
 * @param cached - The compiled script triple (passed to `functions`).
 * @param services - Host services for audio / locale / log / cameraShake.
 * @param state - Runtime state.
 * @param pkgAssets - Project asset/animation clip/scene manifest.
 */
export function buildScriptContext(
  object: any,
  cached: CachedProgram,
  services: RuntimeServices,
  state: RuntimeState,
  pkgAssets: CtxAssets
): any {
  // === SCRIPT-ONLY CHILD REDIRECT (CRITICAL FIX) ===
  // Bila user tambah "Script Object" dari editor (createScriptObject di
  // objectFactories.ts), ia cipta OBJECT baru (root atau child) yang ada
  // HANYA component script (tiada sprite/rigidbody/collision). User expect
  // script ni "attached" kepada PARENT, jadi:
  //   - velocity(vx=200) patut gerakkan parent
  //   - position/scale/rotation/opacity/color/text/transform affect parent
  //   - get_position_x() / get_velocity_x() / get_color() etc. return parent
  //   - self keyword juga merujuk kepada parent
  //   - on collision_enter(...) fires bila PARENT collision (bukan script child)
  //
  // Fix: kalau `object` adalah script-only child (parentId set DAN semua
  // components adalah script), redirect ctx.objId kepada parent. Lokals
  // kekal di-check pada script-only child (l.* masih specific kepada script
  // ni), tapi semua self-context APIs dan `self` keyword baca parent.
  // NOTE: We DO NOT redirect ctx.objId to parent here. The `self` keyword
  // (PUSH_SELF in bytecode, evalAst case "self" in tree-walker) reads
  // ctx.objId, and many widget scripts rely on `self` referring to the
  // script-only child itself (e.g. HP Bar widget uses `self.props.hp`).
  // The redirect for self-context APIs (velocity, position, etc.) is done
  // locally inside execCall — see scriptEngine.ts "SCRIPT-ONLY CHILD REDIRECT".
  // This split lets both patterns work:
  //   - `self.props.hp` → reads script-only child's props ✓
  //   - `velocity(vx=200)` → moves parent ✓
  const objId = object.id;
  // FIX (PARITY): Persist `locals[objId]` so successive events on the
  // same object share state. Editor does the same in useScriptRunner.
  if (!state.locals[object.id]) state.locals[object.id] = {};

  return {
    globals: state.globals,
    locals: state.locals[object.id],
    allLocals: state.locals,
    objects: state.objects,
    inactiveObjects: state.inactiveObjects,
    velocities: state.velocities,
    objId,
    camera: state.camera,
    globalRAM: state.globalRAM,
    storagePrefix: state.storagePrefix,
    assets: pkgAssets.assets,
    animationClips: pkgAssets.animationClips,
    scenes: pkgAssets.scenes,
    _activeSceneId: state.activeSceneId,
    loadSceneTarget: null,
    localization: state.localization,
    activeLocale: state.activeLocale,
    setLocale: (locale: string): string => {
      // FIX (PARITY): Resolve via the shared gameI18n helper rather
      // than a custom inline switch — matches editor's setRuntimeLocale
      // and keeps locale handling in one place.
      const resolved = services.resolveSetLocale(locale);
      state.activeLocale = resolved;
      state.globals.locale = resolved;
      state.globals.language = resolved;
      return resolved;
    },
    setResolutionMode: (mode: "landscape" | "portrait") =>
      services.setResolutionMode?.(mode) ?? false,
    translate: (key: string, fallback?: string, variables?: Record<string, unknown>) =>
      services.translate(key, fallback, variables),
    waitUntil: 0,
    functions: cached.functions,
    // FIX (PARITY): Shared persistent maps (mirror editor). Previously
    // fresh per executeEvent call here — typewriter + stream + created
    // + error state was lost.
    typewriters: state.typewriters,
    debugVars: state.debugVars,
    streamSceneQueue: state.streamSceneQueue,
    streamCompleted: state.streamCompleted,
    loadingProgress: state.loadingProgress,
    createdIds: state.createdIds,
    runtimeErrors: state.runtimeErrors,
    // Audio callbacks — route through services so any host registry
    // (Map<string, HTMLAudioElement[]>) can be plugged.
    audioElements: undefined as any, // set by eventDispatcher (host-supplied Map)
    setCameraShake: (intensity: number, duration: number) => {
      services.setCameraShake(
        Math.max(0, Number(intensity) || 0),
        Math.max(0, Number(duration) || 0)
      );
    },
    log: (message: string, type: "log" | "error" = "log") =>
      services.log(message, type === "error" ? "error" : "log"),
    playSound: (id: string, volume: number) => services.playSound(id, volume),
    stopSound: (id: string) => services.stopSound(id),
    pauseSound: (id: string) => services.pauseSound(id),
    resumeSound: (id: string) => services.resumeSound(id),
    setVolume: (id: string, volume: number) => services.setVolume(id, volume),
    loopSound: (id: string, loop: boolean) => services.loopSound(id, loop),
    // Suggestions for "did you mean...?" in error messages.
    _allObjectNames: state.allObjectNames || [],
    _allSoundNames: state.allSoundNames || [],
    // Top-level cameraShake so `camera_shake()` builtin can read/write.
    cameraShake: state.cameraShake,
  };
}

/**
 * Resolve `eventArg` from the runtime state given an event type. This
 * is the third positional argument to `runBytecodeEvent` and
 * `runEvent`, used as the filter value (e.g. for `on obj_touch("up")`
 * we need `eventArg === "up"`).
 */
export function resolveEventArg(
  eventType: string,
  state: RuntimeState,
  fallbackTargetName?: string
): string | undefined {
  if (eventType === "event_joystick") {
    return state.globals._lastJoystickName;
  }
  if (eventType === "event_key") {
    return state.globals._lastKeyType;
  }
  if (eventType === "event_screen_touch" || eventType === "event_obj_touch") {
    return state.globals._lastTouchType;
  }
  // UI CONTROL EVENTS (v2.0.14) — filter ialah NAMA control yang
  // menghasilkan event (host set `_lastUiControlName` sebelum dispatch).
  // `on ui_change("btnMusic"):` hanya jalan bila control itu berubah;
  // `on ui_change:` tanpa arg jalan untuk semua control.
  if (
    eventType === "event_ui_change" ||
    eventType === "event_ui_submit" ||
    eventType === "event_ui_focus" ||
    eventType === "event_ui_blur"
  ) {
    return state.globals._lastUiControlName || fallbackTargetName;
  }
  return fallbackTargetName;
}

/**
 * Resolve initial locale (used by ctx.setLocale). Re-exported here to
 * keep kernel dependencies inside runtime-core instead of leaking.
 */
export function resolveInitialLocale(
  localization: any,
  hint: string
): string {
  return resolveInitialGameLocale(
    normalizeGameLocalization(localization),
    hint
  );
}
