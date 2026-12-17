/**
 * gameHubBackend.ts — SERVER-ONLY helpers for the /storage adapter routes.
 *
 *  - Catalog cache: the explorer used to call /api/games once PER GAME
 *    (N+1 requests every refresh). Now one upstream call is shared by every
 *    request for CATALOG_TTL_MS, with in-flight de-duplication.
 *  - Social DB: comments + votes live in Neon (see sql/002_game_social.sql).
 *    If DATABASE_URL is missing the social endpoints answer 503 and the
 *    explorer degrades gracefully (browsing still works).
 *
 * Never import this from a client component.
 */

import { neon } from '@neondatabase/serverless';
import { pickOwnerId } from '../gameSocialCore';

export const BACKEND_URL = (
  process.env.NEXT_PUBLIC_SERVER_URL ||
  'https://sweetforge-backend-5k7jjgzd9-fami7.vercel.app'
).replace(/\/$/, '');

export interface CatalogGame {
  gameId: string;
  title?: string;
  tagline?: string;
  description?: string;
  developer?: string;
  version?: string;
  headerImage?: string;
  heroImage?: string;
  screenshots?: string[];
  tags?: string[];
  publishedAt?: number;
  ownerId?: string;
  [k: string]: unknown;
}

// ---------------------------------------------------------------------------
// Catalog cache (per server instance). 60s is short enough that new publishes
// appear quickly, long enough that one explorer open costs ~1 upstream call.
// ---------------------------------------------------------------------------
const CATALOG_TTL_MS = 60_000;
let catalogCache: { at: number; games: CatalogGame[] } | null = null;
let catalogInflight: Promise<CatalogGame[] | null> | null = null;
let catalogRequestGeneration = 0;

async function requestCatalog(serveStaleOnError: boolean): Promise<CatalogGame[] | null> {
  const generation = ++catalogRequestGeneration;
  try {
    const resp = await fetch(`${BACKEND_URL}/api/games`, {
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
    });
    if (!resp.ok) return serveStaleOnError ? catalogCache?.games ?? null : null;
    const data = (await resp.json()) as { games?: CatalogGame[] };
    const games = Array.isArray(data.games) ? data.games : [];
    // A slower earlier request must not overwrite the result of a later refresh.
    if (generation === catalogRequestGeneration) catalogCache = { at: Date.now(), games };
    return games;
  } catch {
    return serveStaleOnError ? catalogCache?.games ?? null : null;
  }
}

export async function getCatalog(options: { fresh?: boolean } = {}): Promise<CatalogGame[] | null> {
  // Published Play passes fresh=true because the catalog's ordinary 60s cache
  // can otherwise keep a just-republished package hidden behind an old token.
  if (options.fresh) return requestCatalog(false);

  const now = Date.now();
  if (catalogCache && now - catalogCache.at < CATALOG_TTL_MS) return catalogCache.games;
  if (catalogInflight) return catalogInflight;

  const request = requestCatalog(true);
  catalogInflight = request;
  try {
    return await request;
  } finally {
    if (catalogInflight === request) catalogInflight = null;
  }
}

export async function findGame(
  gameId: string,
  options: { fresh?: boolean } = {},
): Promise<CatalogGame | null> {
  const games = await getCatalog(options);
  if (!games) return null;
  return games.find((g) => g.gameId === gameId) ?? null;
}

// ---------------------------------------------------------------------------
// Neon (social data). Lazy so that builds without DATABASE_URL still work.
// ---------------------------------------------------------------------------
type Sql = ReturnType<typeof neon>;
let sqlClient: Sql | null = null;

export function getSql(): Sql | null {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  if (!sqlClient) sqlClient = neon(url);
  return sqlClient;
}

export function socialUnavailable(): Response {
  return Response.json(
    { error: 'social-db-not-configured', message: 'DATABASE_URL is not set' },
    { status: 503 },
  );
}

export { pickOwnerId };
