/**
 * GameSandbox — isolate game runtime dari editor state untuk native export.
 *
 * Konsep:
 * Editor mode = ada UI, debug tools, ability to pause/edit. Bukan real game.
 * Sandbox mode = pure game. Hanya ada game canvas + touch input + minimal UI (Stop button).
 * Tiada debug console (kecuali debugrun), tiada FPS counter display (kecuali debugrun),
 * tiada editing capability, tiada scene switching UI.
 *
 * Tujuan sandbox:
 * 1. Realistic performance — tak ada React overhead dari editor UI
 * 2. Behavior parity dengan native APK export
 * 3. Cleaner separation — game logic 100% isolated
 *
 * Bila user klik Run, kita clone semua game state ke sandbox:
 * - objects (deep clone, bukan reference)
 * - variables (deep clone)
 * - scenes (deep clone)
 * - joysticks (deep clone)
 * - assets (reference, sebab URL string tak berubah)
 *
 * Sandbox jalan independent. Editor state tak boleh ganggu sandbox.
 * Bila Stop, sandbox destroy semua — release memory.
 *
 * Untuk export ke APK:
 * - Convert sandbox code ke standalone HTML/CSS/JS
 * - Bundle assets sebagai base64 atau file paths
 * - Wrap dengan WebView container (Capacitor / Cordova / Tauri)
 * - Game akan jalan exactly macam sandbox
 */

import type { RenderObject, GlobalVariable, JoystickSetting } from "./types";

export interface SandboxState {
  /** Game objects — deep cloned dari editor, independent */
  objects: RenderObject[];
  /** Per-object velocities */
  velocities: { id: string; vx: number; vy: number; vrot?: number }[];
  /** Global variables (g.xxx) */
  globals: Record<string, any>;
  /** Local variables per object (l.xxx) */
  locals: Record<string, Record<string, any>>;
  /** In-memory RAM storage (save_ram/load_ram) */
  globalRAM: Record<string, any>;
  /** Camera state */
  camera: {
    x: number;
    y: number;
    targetId: string | null;
    smooth: number;
  };
  /** Active typewriter animations */
  typewriters: Record<string, {
    fullText: string;
    charIndex: number;
    nextRevealAt: number;
    interval: number;
    done: boolean;
  }>;
  /** Scene list untuk load_scene() */
  scenes: { id: string; name: string; objects: RenderObject[]; variables: GlobalVariable[] }[];
  /** Pending scene load target (null = no pending) */
  loadSceneTarget: string | null;
  /** Wait timestamp — schedule next event */
  waitUntil: number;
  /** User-defined functions (def ...) */
  functions: Record<string, { params: string[]; body: any[] }>;
  /** Stop flag — bila true, game loop berhenti */
  isStopped: boolean;
  /** Running scripts tracking (avoid re-entrancy) */
  runningScripts: Set<string>;
  /** Assets (image URLs, sound IDs) — shared reference, tak clone */
  assets: { id: string; name: string; url: string }[];
  /** Last touch type ("down" / "up" / "move" / "tap") */
  lastTouchType: string;
  /** Last touch X/Y (logical coords) */
  lastTouchX: number;
  lastTouchY: number;
  /** Touch-down X/Y */
  touchdownX: number;
  touchdownY: number;
}

/**
 * Create a sandbox state from editor data.
 * Deep clones everything to ensure isolation.
 */
export function createSandbox(
  objects: RenderObject[],
  variables: GlobalVariable[],
  scenes: { id: string; name: string; objects: RenderObject[]; variables: GlobalVariable[] }[],
  assets: { id: string; name: string; url: string }[],
  joysticks: JoystickSetting[],
): SandboxState {
  // Deep clone objects — penting! editor tak boleh ganggu sandbox
  const clonedObjects: RenderObject[] = JSON.parse(JSON.stringify(objects));

  // Parse variable values (string → number/boolean bila perlu)
  const globals: Record<string, any> = {};
  for (const v of variables) {
    let val: any = v.value;
    if (typeof val === "string") {
      if (val === "true") val = true;
      else if (val === "false") val = false;
      else if (!isNaN(Number(val)) && val.trim() !== "") val = Number(val);
    }
    globals[v.name] = val;
  }

  // Init local vars for each object
  const locals: Record<string, Record<string, any>> = {};
  for (const obj of clonedObjects) {
    locals[obj.id] = {};
    for (const comp of obj.components || []) {
      if (comp.type === "script") {
        const scriptComp = comp as any;
        for (const lv of scriptComp.localVars || []) {
          let val: any = lv.value;
          if (typeof val === "string") {
            if (val === "true") val = true;
            else if (val === "false") val = false;
            else if (!isNaN(Number(val)) && val.trim() !== "") val = Number(val);
          }
          locals[obj.id][lv.name] = val;
        }
      }
    }
  }

  return {
    objects: clonedObjects,
    velocities: clonedObjects.map(o => ({ id: o.id, vx: 0, vy: 0 })),
    globals,
    locals,
    globalRAM: {},
    camera: { x: 0, y: 0, targetId: null, smooth: 0 },
    typewriters: {},
    scenes: JSON.parse(JSON.stringify(scenes)),
    loadSceneTarget: null,
    waitUntil: 0,
    functions: {},
    isStopped: false,
    runningScripts: new Set(),
    assets: assets,  // shared, tak clone
    lastTouchType: "",
    lastTouchX: 0,
    lastTouchY: 0,
    touchdownX: 0,
    touchdownY: 0,
  };
}

/**
 * Destroy sandbox — release memory, stop loops.
 */
export function destroySandbox(sandbox: SandboxState) {
  sandbox.isStopped = true;
  sandbox.objects = [];
  sandbox.velocities = [];
  sandbox.globals = {};
  sandbox.locals = {};
  sandbox.typewriters = {};
  sandbox.scenes = [];
  sandbox.functions = {};
  sandbox.runningScripts.clear();
}

/**
 * Validate sandbox integrity — check for duplicate IDs, missing refs, etc.
 * Returns list of issues (empty = OK).
 */
export function validateSandbox(sandbox: SandboxState): string[] {
  const issues: string[] = [];

  // Check for duplicate object IDs
  const idCounts: Record<string, number> = {};
  for (const obj of sandbox.objects) {
    idCounts[obj.id] = (idCounts[obj.id] || 0) + 1;
    if (idCounts[obj.id] > 1) {
      issues.push(`Duplicate object ID: ${obj.id}`);
    }
  }

  // Check for objects with invalid transforms
  for (const obj of sandbox.objects) {
    const t = obj.transform;
    if (typeof t.x !== "number" || isNaN(t.x)) {
      issues.push(`Object ${obj.id} (${obj.name}): invalid x`);
    }
    if (typeof t.y !== "number" || isNaN(t.y)) {
      issues.push(`Object ${obj.id} (${obj.name}): invalid y`);
    }
    if (typeof t.sX !== "number" || t.sX === 0) {
      issues.push(`Object ${obj.id} (${obj.name}): invalid sX`);
    }
  }

  // Check for orphan velocities (vel.id without matching obj.id)
  for (const vel of sandbox.velocities) {
    if (!sandbox.objects.find(o => o.id === vel.id)) {
      issues.push(`Orphan velocity: ${vel.id}`);
    }
  }

  return issues;
}

/**
 * Export sandbox as standalone HTML — for APK packaging.
 * Returns complete HTML string that can be saved as index.html.
 *
 * Output includes:
 * - Game canvas (logicalSize × scale)
 * - Object rendering (pure DOM, no React)
 * - Touch input handlers
 * - Physics loop (60fps cap)
 * - All Python scripts compiled to JS
 *
 * NOTE: This is a stub — actual export pipeline needs to be implemented
 * separately. For now, just return a basic template.
 */
export function exportSandboxToHTML(sandbox: SandboxState, logicalSize: { w: number; h: number }): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
<title>Game</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { width: 100%; height: 100%; overflow: hidden; background: #000; }
  #game-canvas {
    position: fixed; top: 50%; left: 50%;
    transform: translate(-50%, -50%);
    background: #383838;
    overflow: hidden;
    touch-action: none;
  }
</style>
</head>
<body>
<div id="game-canvas"></div>
<script>
  // TODO: Inline compiled game logic here for APK export.
  // For now, this is a stub — actual export needs script compilation.
  var LOGICAL_W = ${logicalSize.w};
  var LOGICAL_H = ${logicalSize.h};
  var OBJECTS = ${JSON.stringify(sandbox.objects)};
  console.log("Game sandbox loaded:", OBJECTS.length, "objects");
</script>
</body>
</html>`;
}
