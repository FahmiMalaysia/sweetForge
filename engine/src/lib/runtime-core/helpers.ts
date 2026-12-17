/**
 * Pure helper functions reused by the runtime core and the editor's
 * RUN state. None of these touch the DOM, so they're imports-safe from
 * both the React editor shell (`useScriptRunner.ts`, `GameEngineApp.tsx`)
 * and the vanilla-JS web export (`entry.ts`).
 *
 * Inlined from `entry.ts` (the standalone runtime previously kept its
 * own copy). Extracted to `runtime-core/` as the first step of the
 * Phase-1 refactor (docs/WEB_EXPORT.md / export-system-analysis.md
 * sections 11-13).
 */

export interface Velocity {
  id: string;
  vx: number;
  vy: number;
  vrot?: number;
}

export function byId(objects: any[], id: string): any | null {
  for (const object of objects || []) {
    if (object.id === id) return object;
    const child = byId(object.children || [], id);
    if (child) return child;
  }
  return null;
}

export function walk(
  objects: any[],
  callback: (object: any, parent: any | null) => void,
  parent: any | null = null
): void {
  for (const object of objects || []) {
    callback(object, parent);
    walk(object.children || [], callback, object);
  }
}

export function flatten(objects: any[]): any[] {
  const result: any[] = [];
  walk(objects, (object) => result.push(object));
  return result;
}

export function removeDestroyed(objects: any[]): any[] {
  return (objects || [])
    .filter((object) => !object._destroyed)
    .map((object) => ({ ...object, children: removeDestroyed(object.children || []) }));
}

export function genUniqueId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function normalizeKey(key: string): string {
  const value = String(key || "").toLowerCase();
  const aliases: Record<string, string> = {
    " ": "space",
    spacebar: "space",
    arrowleft: "left",
    arrowright: "right",
    arrowup: "up",
    arrowdown: "down",
    escape: "esc",
  };
  return (aliases[value] || value).replace(/[^a-z0-9_]/g, "_");
}

export function rgbWithOpacity(color: string | undefined, opacity: number): string {
  if (!color || opacity >= 1) return color || "transparent";
  if (/^#[0-9a-f]{6}$/i.test(color)) {
    const hex = color.slice(1);
    return `rgba(${parseInt(hex.slice(0, 2), 16)}, ${parseInt(hex.slice(2, 4), 16)}, ${parseInt(hex.slice(4, 6), 16)}, ${opacity})`;
  }
  return color;
}
