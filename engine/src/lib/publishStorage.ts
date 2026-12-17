/**
 * publishStorage.ts — Client for SweetForge server (now Next.js API routes).
 *
 * When the APK is deployed to Vercel, all API calls are same-origin
 * (relative URLs like /api/v1/...). No more /storage proxy needed.
 *
 * Auth:
 *  - JWT token from localStorage (set by AccountView login/signup)
 *  - Sent as `Authorization: Bearer <token>` header
 *  - Without token, server auto-creates anonymous IP-based user (1 IP = 1 user)
 *
 * Used by:
 *  - Applet Engine: publish a project (zip) to the server
 *  - GameHub UI: list published games, download zip on Install
 */

import { getAuthToken } from './apiClient';
import { isNativeApp, resolveNativeServerUrl } from './serverConfig';
import { trackEvent } from './tokenStorage';

/**
 * Get server base URL — always same-origin (Next.js API routes).
 * For APK (file://), uses window.__PUBLISH_SERVER_URL__ if set.
 */
function getServerBaseUrl(): string {
  if (typeof window === 'undefined') return '';
  // Runtime override
  const override = (window as any).__PUBLISH_SERVER_URL__;
  if (override) return String(override).replace(/\/$/, '');
  // APK: Capacitor WebView is http://localhost — check native FIRST
  if (isNativeApp()) return resolveNativeServerUrl();
  // Web (http/https) — same-origin relative URLs
  if (window.location.protocol === 'http:' || window.location.protocol === 'https:') {
    return ''; // empty = same-origin relative
  }
  return 'http://localhost:3000';
}

/**
 * @deprecated Use getServerBaseUrl() for dynamic resolution.
 */
export const PUBLISH_SERVER_URL = getServerBaseUrl();

function authHeaders(): Record<string, string> {
  const token = getAuthToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function getCurrentUserId(): string {
  if (typeof localStorage === 'undefined') return 'default-user';
  try {
    return localStorage.getItem('sweetforge:user-id') || 'default-user';
  } catch {
    return 'default-user';
  }
}

export const PUBLISH_USER_ID = getCurrentUserId();


/** Metadata stored alongside each published game. */
export interface PublishMeta {
  gameId: string;          // matches project.id from Applet Engine (stable across re-publishes)
  title: string;           // Tajuk Game
  tagline: string;         // Title deskripsi (short one-liner)
  description: string;     // Description (long)
  developer: string;
  version: string;
  headerImage: string;     // data URL or remote URL
  heroImage: string;
  screenshots: string[];  // up to 4
  tags: string[];
  publishedAt: number;
  /** Object key on the server, set after upload. */
  objectKey?: string;
  /** Size of the published zip in bytes. */
  sizeBytes?: number;
  /** Publisher's user id — lets the explorer adapter locate the zip. */
  ownerId?: string;
}

// ---------------------------------------------------------------------------
// Local-storage cache of last published meta per project.
// Used by PublishProjectModal to pre-fill the form when re-publishing (so the
// user does not have to re-upload images / retype title). Keyed by project.id.
// ---------------------------------------------------------------------------

const LS_PREFIX = 'sweetforge:published:';

export function saveLocalPublishedMeta(projectId: string, meta: PublishMeta): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(LS_PREFIX + projectId, JSON.stringify(meta));
  } catch (e) {
    console.warn('saveLocalPublishedMeta failed:', e);
  }
}

export function getLocalPublishedMeta(projectId: string): PublishMeta | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(LS_PREFIX + projectId);
    if (!raw) return null;
    return JSON.parse(raw) as PublishMeta;
  } catch (e) {
    console.warn('getLocalPublishedMeta failed:', e);
    return null;
  }
}

export function clearLocalPublishedMeta(projectId: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(LS_PREFIX + projectId);
  } catch {}
}

/** Fetch the latest published meta for a gameId straight from the server. */
export async function fetchPublishedMeta(gameId: string): Promise<PublishMeta | null> {
  try {
    await ensureUser();
    const url = `${getServerBaseUrl()}/api/v1/users/${getCurrentUserId()}/objects/${metaKey(gameId)}`;
    const resp = await fetch(url, { headers: { 'X-User-Id': getCurrentUserId() } });
    if (!resp.ok) return null;
    return (await resp.json()) as PublishMeta;
  } catch {
    return null;
  }
}

/** Auto-increment the patch segment of a semver-style "X.Y.Z" version. */
export function bumpVersion(version: string): string {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(version.trim());
  if (!m) return '1.0.0';
  const major = parseInt(m[1], 10);
  const minor = parseInt(m[2], 10);
  const patch = parseInt(m[3], 10);
  return `${major}.${minor}.${patch + 1}`;
}

const META_SUFFIX = '.meta.json';
const ZIP_SUFFIX = '.aegame.zip';

function gamesPrefix() {
  return `games/`;
}

function metaKey(gameId: string) {
  return `${gamesPrefix()}${gameId}${META_SUFFIX}`;
}

function zipKey(gameId: string) {
  return `${gamesPrefix()}${gameId}${ZIP_SUFFIX}`;
}

// QUOTA FIX: ensureUser used to POST /api/v1/users before EVERY list/meta/
// comment/vote call. Now it runs once per user id per session (de-duplicated
// while in flight).
let ensuredUserId: string | null = null;
let ensuringUser: Promise<void> | null = null;

async function ensureUser(): Promise<void> {
  const uid = getCurrentUserId();
  if (ensuredUserId === uid) return;
  if (!ensuringUser) {
    ensuringUser = (async () => {
      const resp = await fetch(`${getServerBaseUrl()}/api/v1/users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ userId: uid }),
      });
      // 201 = created, 409 = already exists — both fine.
      if (!resp.ok && resp.status !== 409) {
        throw new Error(`Failed to register user: ${resp.status}`);
      }
      ensuredUserId = uid;
    })().finally(() => {
      ensuringUser = null;
    });
  }
  return ensuringUser;
}

/** Publish a game: uploads the zip + the metadata sidecar. */
export async function publishGame(
  zipBlob: Blob,
  meta: PublishMeta,
  onProgress?: (loaded: number, total: number) => void
): Promise<{ metaKey: string; zipKey: string }> {
  await ensureUser();
  const stamped: PublishMeta = { ...meta, ownerId: getCurrentUserId() };

  // 1. Upload zip via PUT with progress tracking (XHR for progress).
  await putObject(zipKey(meta.gameId), zipBlob, 'application/zip', onProgress);

  // 2. Upload metadata sidecar as a small JSON object.
  const metaBlob = new Blob([JSON.stringify(stamped, null, 2)], {
    type: 'application/json',
  });
  await putObject(metaKey(meta.gameId), metaBlob, 'application/json');

  // 3. Track publish event for progress/reward system (fire-and-forget).
  //    Server dedupes by refId, so re-publishing same gameId doesn't double-count.
  try {
    await trackEvent('publish', meta.gameId);
  } catch {}

  invalidateGameList();
  return { metaKey: metaKey(meta.gameId), zipKey: zipKey(meta.gameId) };
}

/** PUT an object with optional progress callback (uses XHR for progress events). */
function putObject(
  key: string,
  blob: Blob,
  contentType: string,
  onProgress?: (loaded: number, total: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const url = `${getServerBaseUrl()}/api/v1/users/${getCurrentUserId()}/objects/${key}`;
    xhr.open('PUT', url, true);
    xhr.setRequestHeader('Content-Type', contentType);
    // Add Authorization header if logged in
    const token = getAuthToken();
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);

    if (onProgress && xhr.upload) {
      xhr.upload.onprogress = (e: ProgressEvent) => {
        if (e.lengthComputable) {
          onProgress(e.loaded, e.total);
        }
      };
    }

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
      } else {
        reject(new Error(`PUT ${key} failed: ${xhr.status} ${xhr.responseText || ''}`));
      }
    };
    xhr.onerror = () => reject(new Error(`PUT ${key} network error`));
    xhr.send(blob);
  });
}

// QUOTA FIX: published-game list cache. Each call used to cost 1 list + N meta
// requests; polls every 30s multiplied that. Now cached for 60s per user.
const LIST_TTL_MS = 60_000;
let listCache: { uid: string; at: number; metas: PublishMeta[] } | null = null;
let listInflight: Promise<PublishMeta[]> | null = null;

function invalidateGameList(): void {
  listCache = null;
}

/** List all published games by scanning the games/ prefix for *.meta.json files. */
export async function listPublishedGames(): Promise<PublishMeta[]> {
  const uid = getCurrentUserId();
  if (listCache && listCache.uid === uid && Date.now() - listCache.at < LIST_TTL_MS) {
    return listCache.metas;
  }
  if (listInflight) return listInflight;
  listInflight = fetchPublishedGamesFromServer()
    .then((metas) => {
      listCache = { uid, at: Date.now(), metas };
      return metas;
    })
    .finally(() => {
      listInflight = null;
    });
  return listInflight;
}

async function fetchPublishedGamesFromServer(): Promise<PublishMeta[]> {
  await ensureUser();

  const url = `${getServerBaseUrl()}/api/v1/users/${getCurrentUserId()}/objects?prefix=${encodeURIComponent(
    gamesPrefix()
  )}`;
  const resp = await fetch(url, {
    headers: authHeaders(),
  });
  if (!resp.ok) {
    throw new Error(`List failed: ${resp.status}`);
  }
  const data = await resp.json();
  const items: Array<{ key: string; size?: number; modifiedAt?: string }> = data.items || data.objects || [];

  // Fetch each .meta.json sidecar.
  const metaEntries = items.filter((it) => it.key.endsWith(META_SUFFIX));
  const metas: PublishMeta[] = [];
  for (const entry of metaEntries) {
    try {
      const mResp = await fetch(
        `${getServerBaseUrl()}/api/v1/users/${getCurrentUserId()}/objects/${entry.key}`,
        { headers: authHeaders() }
      );
      if (!mResp.ok) continue;
      const meta = (await mResp.json()) as PublishMeta;
      meta.objectKey = zipKey(meta.gameId);
      metas.push(meta);
    } catch (e) {
      console.warn('Failed to fetch meta for', entry.key, e);
    }
  }
  metas.sort((a, b) => (b.publishedAt || 0) - (a.publishedAt || 0));
  return metas;
}

/** Download a published game's zip blob. */
export async function downloadPublishedZip(gameId: string): Promise<Blob> {
  const url = `${getServerBaseUrl()}/api/v1/users/${getCurrentUserId()}/objects/${zipKey(gameId)}`;
  const resp = await fetch(url, { headers: authHeaders() });
  if (!resp.ok) {
    throw new Error(`Download failed: ${resp.status}`);
  }
  return await resp.blob();
}

/** Delete a published game from the server (zip + meta sidecar). */
export async function unpublishGame(gameId: string): Promise<void> {
  await deleteObject(zipKey(gameId));
  await deleteObject(metaKey(gameId));
  invalidateGameList();
}

async function deleteObject(key: string): Promise<void> {
  try {
    const url = `${getServerBaseUrl()}/api/v1/users/${getCurrentUserId()}/objects/${key}`;
    await fetch(url, {
      method: 'DELETE',
      headers: authHeaders(),
    });
  } catch (e) {
    console.warn('deleteObject failed', key, e);
  }
}

/**
 * Quick health check — returns true if the server is reachable.
 * Retries once on failure (handles transient network blips).
 * Timeout: 5 seconds per attempt.
 */
// QUOTA FIX: health results are cached briefly so several components mounting
// at once (or a 30s poll) don't each fire 1–2 probes.
const HEALTH_TTL_OK_MS = 60_000;
const HEALTH_TTL_FAIL_MS = 20_000;
let healthCache: { ok: boolean; at: number } | null = null;
let healthInflight: Promise<boolean> | null = null;

export async function checkServerHealth(): Promise<boolean> {
  if (healthCache) {
    const ttl = healthCache.ok ? HEALTH_TTL_OK_MS : HEALTH_TTL_FAIL_MS;
    if (Date.now() - healthCache.at < ttl) return healthCache.ok;
  }
  if (healthInflight) return healthInflight;
  healthInflight = probeServerHealth()
    .then((ok) => {
      healthCache = { ok, at: Date.now() };
      return ok;
    })
    .finally(() => {
      healthInflight = null;
    });
  return healthInflight;
}

async function probeServerHealth(): Promise<boolean> {
  const url = `${getServerBaseUrl()}/api/health`;

  async function attempt(): Promise<boolean> {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const resp = await fetch(url, {
        headers: authHeaders(),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      return resp.ok;
    } catch {
      return false;
    }
  }

  // First attempt
  if (await attempt()) return true;
  // Retry once after 500ms (transient failure)
  await new Promise(r => setTimeout(r, 500));
  return attempt();
}
