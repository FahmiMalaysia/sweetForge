/**
 * `createInitialState(pkg, services)` — single source of truth for
 * constructing a fresh `RuntimeState` from a `GamePackage`.
 *
 * Before this refactor: `entry.ts` constructed `StandaloneState` inline
 * in its constructor; the editor built its own `runStateRef` shape via
 * `useScriptRunner`. Both held overlapping state (camera, locals, globals,
 * scene stack, typewriters) but with subtly different defaults — a
 * canonical source of "Export-tak-sama-dengan-Engine" bugs.
 *
 * After: BOTH sides call this factory. Any divergence will surface as
 * a regression in the parity tests under `src/export-runtime/` or in
 * the editor's preview tests.
 */
import type { GamePackage } from "../gamePackage";
import {
  instantiateRuntimeScene,
  resolveRuntimeSceneReference,
} from "../runtimeSceneController";
import { normalizeGameLocalization } from "../gameI18n";
import { resolveProjectResolutionMode } from "../gameResolution";
import type { RuntimeState, RuntimeServices } from "./types";

/**
 * The full set of project fields we read. Inline type so callers can
 * grok what's actually used without chasing imports.
 */
interface LocaleHintSource {
  /** Locale used to bootstrap the player if package has no explicit
   * defaultLocale. The editor passes the user's selected project locale;
   * the web export typically uses `navigator.language`. */
  initialLocaleHint?: string;
}

/**
 * Build the initial RuntimeState from a GamePackage.
 *
 * @param pkg - GamePackage produced by `buildGamePackage(project)`.
 * @param services - Host services; only `log` is read here (and only
 *     to report the startup-scene lookup failure).
 * @param localeHint - initial locale hint; passed to
 *     `resolveRuntimeGameLocale` so both editor (project language) and
 *     web export (browser language) bootstrap with their preferred value.
 */
export function createInitialState(
  pkg: GamePackage,
  services: Pick<RuntimeServices, "log">,
  localeHint: string = ""
): RuntimeState {
  const project = (pkg as any).project || {};
  const settings = project.gameSettings || {};
  const scenes = project.scenes || [];

  const localization = normalizeGameLocalization(settings.localization);
  const locale = localeHint || undefined as unknown as string;

  const startup = resolveRuntimeSceneReference(
    scenes,
    settings.startupSceneId || scenes[0]?.id
  );
  if (!startup.ok) {
    throw new Error(
      `Game package has no valid startup scene: ${startup.reason || "unknown"}.`
    );
  }
  const instance = instantiateRuntimeScene(startup.scene, locale, scenes);
  instance.globals.resolution_mode = resolveProjectResolutionMode(project);

  // Build allObjectNames for `did you mean...?` error suggestions —
  // mirrors both editor and runtime.
  const allObjectNames: string[] = [];
  const collect = (arr: any[]) => {
    for (const o of arr || []) {
      if (o.name) allObjectNames.push(o.name);
      if (o.children) collect(o.children);
    }
  };
  collect(instance.objects);
  collect(instance.inactiveObjects);

  // Build allSoundNames — assets with audio data URLs.
  const allSoundNames: string[] = ((project.assets || []) as any[])
    .filter((a: any) => String(a.url || "").startsWith("data:audio"))
    .map((a: any) => a.name as string)
    .filter(Boolean);

  const storagePrefix = `applet-game:${String(
    settings.packageName || project.id || "default"
  ).replace(/[^a-z0-9._-]+/gi, "_")}:`;

  return {
    scenes,
    activeSceneId: instance.scene.id,
    objects: instance.objects,
    inactiveObjects: instance.inactiveObjects,
    globals: instance.globals,
    locals: instance.locals,
    velocities: instance.velocities as any,
    // IMPORTANT: camera shape matches editor's default — including the
    // existing `cameraShake` nested object (legacy field), the
    // shake_offset tracking, and smooth/offset/deadzone. The shared
    // updateCamera in physicsTick.ts reads both top-level and nested.
    camera: {
      x: 0,
      y: 0,
      targetId: null,
      smooth: 0,
      offsetX: 0,
      offsetY: 0,
      deadzone: 0,
      cameraShake: { intensity: 0, until: 0 },
      _shakeOffsetX: 0,
      _shakeOffsetY: 0,
    },
    // FIX (PARITY): cameraShake is at the TOP LEVEL of state (sibling
    // to camera), matching the editor and the shared updateCamera.
    cameraShake: { intensity: 0, until: 0 },
    globalRAM: {},
    localization,
    activeLocale: locale,
    storagePrefix,
    pendingSceneRef: null,
    running: true,
    paused: false,
    keyboard: {},
    // FIX (PARITY): Persistent across calls — was previously fresh per
    // executeEvent which lost typewriter / stream / createdItems state.
    typewriters: {},
    debugVars: {},
    streamSceneQueue: [],
    streamCompleted: [],
    loadingProgress: {},
    createdIds: [],
    runtimeErrors: [],
    allObjectNames,
    allSoundNames,
  };
}
