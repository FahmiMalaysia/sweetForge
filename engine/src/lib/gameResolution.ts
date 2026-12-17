export type ResolutionMode = "landscape" | "portrait";

export interface LogicalResolutionSize {
  w: number;
  h: number;
}

/**
 * Resolve the game's logical canvas mode.
 *
 * `project.resolutionMode` is authoritative when present. The app-level
 * `gameSettings.orientation` is only a migration fallback for older projects
 * that do not carry a resolution mode; its `auto` value intentionally falls
 * back to the default landscape canvas.
 */
export function resolveProjectResolutionMode(project: any): ResolutionMode {
  if (project?.resolutionMode === "portrait" || project?.resolutionMode === "landscape") {
    return project.resolutionMode;
  }
  return project?.gameSettings?.orientation === "portrait" ? "portrait" : "landscape";
}

/** Fixed logical canvas dimensions shared by the editor and standalone runtime. */
export function getLogicalSizeForMode(mode: ResolutionMode | string): LogicalResolutionSize {
  return mode === "portrait" ? { w: 720, h: 1280 } : { w: 1280, h: 720 };
}

/**
 * Per-game DEVICE orientation lock preference (`gameSettings.orientation`).
 *
 * "portrait" / "landscape" = hard rotation lock request.
 * "auto" (or missing)      = follow the logical canvas mode instead, so the
 *                            device orientation can never contradict the
 *                            canvas the user designed against.
 *
 * PARITY RULE (landscape/portrait bug): the exported build must show the game
 * exactly like the editor GAME VIEW preview. A device lock that disagrees with
 * `resolveProjectResolutionMode()` would cover-crop the canvas into a sliver
 * (e.g. portrait 720×1280 game force-locked to a landscape phone). Therefore
 * every lock consumer (editor Run, web export template, APK manifest) must
 * resolve the lock through `resolveExportOrientationLock()`.
 */
export function resolveDeviceOrientationLock(project: any): "portrait" | "landscape" | "auto" {
  const orientation = project?.gameSettings?.orientation;
  return orientation === "portrait" || orientation === "landscape" ? orientation : "auto";
}

/**
 * Effective device orientation lock for editor Run + exported builds.
 *
 * FIX (KUNCI ORIENTASI DEV): kunci `gameSettings.orientation` yang eksplisit
 * (landscape/portrait) SENTIASA MENANG — termasuk bila bertentangan dengan
 * mod canvas. Dev yang tentukan orientasi APK ("kunci default yang diset
 * oleh dev"), bukan sensor telefon. "auto" ikut mod canvas.
 */
export function resolveExportOrientationLock(project: any): ResolutionMode {
  const canvasMode = resolveProjectResolutionMode(project);
  const deviceLock = resolveDeviceOrientationLock(project);
  if (deviceLock === "portrait" || deviceLock === "landscape") {
    return deviceLock;
  }
  return canvasMode;
}
