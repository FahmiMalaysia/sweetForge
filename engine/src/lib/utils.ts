import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * ID generator — sequential, short, predictable.
 *
 * Format: "o1", "o2", "o3", ... (3-5 chars max for most projects)
 *
 * Menggantikan random ID lama (9 chars base36) yang membazir byte.
 * Sequential ID lebih kecil, mudah dibaca, dan boleh dirujuk dalam Python
 * dengan cara yang consistency: `find_obj_by_id("o3")`.
 *
 * Existing random IDs (legacy) masih supported — find_obj_by_id() boleh
 * cari by either format.
 *
 * @param existingIds - array of existing object IDs (to find next available)
 */
export function generateId(existingIds?: string[]): string {
  // If no existing IDs given, just return o1 (caller should manage counter)
  if (!existingIds || existingIds.length === 0) return "o1";

  // Find highest numeric suffix from "o<n>" pattern
  let max = 0;
  for (const id of existingIds) {
    const match = /^o(\d+)$/.exec(id);
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > max) max = n;
    }
  }
  return `o${max + 1}`;
}

/**
 * Generate next sequential ID given a counter (faster than scanning array).
 * Use when caller maintains its own counter.
 */
export function nextSequentialId(counter: number): string {
  return `o${counter + 1}`;
}

/**
 * Generate unique ID dengan crypto.randomUUID (fallback ke timestamp+random).
 * Untuk child components, nodes — elak duplicate ID walaupun add cepat.
 */
export function genUniqueId(prefix: string = "obj"): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Migrate legacy random ID to sequential if needed.
 * Returns the same ID if it's already sequential format.
 */
export function normalizeId(id: string, existingIds: string[]): string {
  // Already sequential? Keep as-is.
  if (/^o\d+$/.test(id)) return id;
  // Legacy random ID — find next available sequential
  return generateId(existingIds);
}

/**
 * Dedupe objects array by ID — keep first occurrence, reassign sequential IDs pada yang duplicate.
 * Juga dedupe component IDs WITHIN each object (component IDs mesti unik per object).
 * Ini ensure data sendiri tak ada duplicate ID, bukan cuma React key.
 */
export function dedupeObjectIds<T extends { id: string; components?: { id: string }[] }>(objs: T[]): T[] {
  if (!Array.isArray(objs) || objs.length === 0) return objs;

  // Check object ID duplicates
  const seenObj = new Set<string>();
  let hasObjDup = false;
  for (const o of objs) {
    if (seenObj.has(o.id)) { hasObjDup = true; break; }
    seenObj.add(o.id);
  }

  // Check component ID duplicates within each object
  let hasCompDup = false;
  for (const o of objs) {
    if (!o.components || o.components.length === 0) continue;
    const seenComp = new Set<string>();
    for (const c of o.components) {
      if (seenComp.has(c.id)) { hasCompDup = true; break; }
      seenComp.add(c.id);
    }
    if (hasCompDup) break;
  }

  if (!hasObjDup && !hasCompDup) return objs;

  // Reassign sequential object IDs + component IDs
  let objCounter = 0;
  const newObjSeen = new Set<string>();
  return objs.map(o => {
    objCounter++;
    let newObjId = `o${objCounter}`;
    while (newObjSeen.has(newObjId)) {
      objCounter++;
      newObjId = `o${objCounter}`;
    }
    newObjSeen.add(newObjId);

    // Reassign component IDs (c1, c2, ... per object)
    let compCounter = 0;
    const newCompSeen = new Set<string>();
    const newComponents = (o.components || []).map(c => {
      compCounter++;
      let newCompId = `c${compCounter}`;
      while (newCompSeen.has(newCompId)) {
        compCounter++;
        newCompId = `c${compCounter}`;
      }
      newCompSeen.add(newCompId);
      return { ...c, id: newCompId };
    });

    return { ...o, id: newObjId, components: newComponents };
  });
}

export const DUMMY_COLORS = [
  "#FF6B6B", "#4ECDC4", "#45B7D1", "#FDCB6E", 
  "#6C5CE7", "#A8E6CF", "#FF8ED4", "#FAD390"
];
