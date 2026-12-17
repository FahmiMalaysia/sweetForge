/**
 * serverActive.ts — Server-active detection with persistent local cache.
 *
 * Behaviour:
 *  - On first call (no cache), performs an HTTP health-check against the
 *    publish/storage server.
 *  - The result is cached in localStorage. While the cache is fresh, callers
 *    get the cached value immediately WITHOUT making any network call.
 *  - TTL strategy (IMPORTANT — avoid stuck "false" state):
 *      - If server is ACTIVE: cache for 24 hours (no need to recheck constantly)
 *      - If server is INACTIVE: cache for only 30 seconds (so it recovers fast
 *        when the server comes back online)
 *  - Detection is silent: no toast, no notification, no console error.
 *
 * Storage layout:
 *   localStorage["sweetforge:server-active"] = {
 *     active: boolean,
 *     checkedAt: number (epoch ms),
 *     expiresAt: number (epoch ms),
 *   }
 */

import { checkServerHealth } from "./publishStorage";

const LS_KEY = "sweetforge:server-active-v2"; // bumped to v2 to invalidate old 24h-false cache
const TTL_ACTIVE_MS = 24 * 60 * 60 * 1000;   // 24 hours when server is UP
const TTL_INACTIVE_MS = 30 * 1000;            // 30 seconds when server is DOWN

// One-time migration: clear old cache key (v1 had 24h TTL for false values,
// which caused the server to appear offline for 24h after a single failed check).
const OLD_LS_KEY = "sweetforge:server-active";
if (typeof localStorage !== "undefined") {
  try {
    if (localStorage.getItem(OLD_LS_KEY)) {
      localStorage.removeItem(OLD_LS_KEY);
    }
  } catch {
    /* ignore */
  }
}

export interface ServerActiveState {
  active: boolean;
  checkedAt: number;
  expiresAt: number;
}

function readCache(): ServerActiveState | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ServerActiveState>;
    if (
      typeof parsed?.active !== "boolean" ||
      typeof parsed?.checkedAt !== "number" ||
      typeof parsed?.expiresAt !== "number"
    ) {
      return null;
    }
    return parsed as ServerActiveState;
  } catch {
    return null;
  }
}

function writeCache(state: ServerActiveState): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(state));
  } catch {
    /* ignore quota errors silently */
  }
}

/**
 * Returns the cached server-active state if fresh, otherwise null.
 * Fresh = expiresAt is in the future.
 */
export function getCachedServerActive(): ServerActiveState | null {
  const c = readCache();
  if (!c) return null;
  if (Date.now() >= c.expiresAt) return null;
  return c;
}

/**
 * Synchronous check: returns the cached boolean immediately.
 * If no cache exists yet, returns false (server assumed inactive
 * until proven otherwise by `ensureServerActiveChecked()`).
 *
 * Use this in render paths to decide whether to show server-dependent
 * UI elements (Publish button, hamburger menu, etc.). It will NOT
 * trigger any network call.
 */
export function isServerActiveCached(): boolean {
  const c = getCachedServerActive();
  return !!c?.active;
}

/**
 * Ensures a server-active check has been performed recently.
 *
 * - If the cache is fresh, returns the cached state WITHOUT touching
 *   the network.
 * - If the cache is stale or missing, performs ONE health-check and
 *   updates the cache. Subsequent calls within the TTL will reuse it.
 *
 * Returns the final ServerActiveState.
 */
export async function ensureServerActiveChecked(): Promise<ServerActiveState> {
  const cached = getCachedServerActive();
  if (cached) return cached;

  const active = await checkServerHealth();
  const now = Date.now();
  const ttl = active ? TTL_ACTIVE_MS : TTL_INACTIVE_MS;
  const state: ServerActiveState = {
    active,
    checkedAt: now,
    expiresAt: now + ttl,
  };
  writeCache(state);
  return state;
}

/**
 * Force a fresh health-check, ignoring any existing cache.
 * Use this from a "Re-check" button or similar explicit user action.
 */
export async function refreshServerActive(): Promise<ServerActiveState> {
  const active = await checkServerHealth();
  const now = Date.now();
  const ttl = active ? TTL_ACTIVE_MS : TTL_INACTIVE_MS;
  const state: ServerActiveState = {
    active,
    checkedAt: now,
    expiresAt: now + ttl,
  };
  writeCache(state);
  return state;
}

/**
 * Clear the cached state. The next call to `ensureServerActiveChecked()`
 * will perform a fresh network check.
 */
export function clearServerActiveCache(): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.removeItem(LS_KEY);
  } catch {
    /* ignore */
  }
}

// NOTE: The React hook `useServerActive()` lives in `./useServerActive.ts`
// (separate file) so the "use client" directive can sit at the very top
// of the file as required by Next.js.
