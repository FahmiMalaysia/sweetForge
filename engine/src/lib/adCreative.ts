/**
 * adCreative.ts — the ad "creative" the engine renders locally.
 *
 * The server sends only a tiny JSON object (~100 bytes). Everything visual
 * (animation, colours, layout) is drawn by the engine itself, so there is no
 * video, no image download and no HTML from the server. A played ad therefore
 * costs almost nothing in bytes, and the same ad can be shown offline from the
 * local cache.
 */

import { AD_RECENT_KEY, AD_RECENT_LIMIT } from "@/lib/adsConfig";

export type AdStyle = "sweep" | "zoom" | "pulse";

export interface AdCreative {
  /** Game title shown big on the ad (max 40 chars). */
  title: string;
  /** One short line under the title (max 60 chars). */
  tagline: string;
  /** Accent colour as #rrggbb. */
  accent: string;
  /** Intro animation style. */
  style: AdStyle;
  /** Up to 3 short game features shown as chips (max 24 chars each). Optional. */
  features: string[];
  /** Game image shown behind the text. A cached URL, never embedded bytes. Optional. */
  imageUrl: string | null;
}

export interface CachedAd {
  campaignId: string;
  gameTitle: string;
  creative: AdCreative;
}

export interface PendingPlay {
  campaignId: string;
  hostGameId: string | null;
  at: number;
}

const PALETTE = ["#4a90e2", "#f5a623", "#2da04a", "#e25a8f", "#8e6cf0", "#27b5b0"];
const STYLES: AdStyle[] = ["sweep", "zoom", "pulse"];
const TAGLINE = "Play it on Sweet";
const HEX_RE = /^#[0-9a-fA-F]{6}$/;

export const AD_CACHE_KEY = "sweetforge:ads-cache";
export const PENDING_PLAYS_KEY = "sweetforge:ads-pending-plays";
export const PENDING_PLAYS_LIMIT = 50;

function hash(s: string): number {
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

/** Deterministic look for a game, used when the server sends no creative. */
export function buildFallbackCreative(gameTitle: string, gameId: string = gameTitle): AdCreative {
  const h = hash(gameId || gameTitle);
  return {
    title: (gameTitle || "Untitled").slice(0, 40),
    tagline: TAGLINE,
    accent: PALETTE[h % PALETTE.length],
    style: STYLES[h % STYLES.length],
    features: [],
    imageUrl: null,
  };
}

/** Validate whatever came from the server. Anything wrong falls back safely. */
export function sanitizeCreative(raw: unknown, gameTitle: string, gameId?: string): AdCreative {
  const fb = buildFallbackCreative(gameTitle, gameId);
  if (!raw || typeof raw !== "object") return fb;
  const r = raw as Record<string, unknown>;
  const title = typeof r.title === "string" && r.title.trim() ? r.title.trim().slice(0, 40) : fb.title;
  const tagline = typeof r.tagline === "string" && r.tagline.trim() ? r.tagline.trim().slice(0, 60) : fb.tagline;
  const accent = typeof r.accent === "string" && HEX_RE.test(r.accent) ? r.accent : fb.accent;
  const style = STYLES.includes(r.style as AdStyle) ? (r.style as AdStyle) : fb.style;
  const features = Array.isArray(r.features)
    ? r.features
        .filter((f): f is string => typeof f === "string" && f.trim().length > 0)
        .map((f) => f.trim().slice(0, 24))
        .slice(0, 3)
    : [];
  // Only a same-origin API path or https URL. Anything else (data:, javascript:) is ignored.
  const imageUrl =
    typeof r.imageUrl === "string" && r.imageUrl.length <= 300 &&
    (/^\/api\/games\/[A-Za-z0-9_.:-]+\/[A-Za-z0-9_.:-]+\/header(\?v=[0-9-]+)?$/.test(r.imageUrl) ||
      /^https:\/\/[^\s"'<>]+$/.test(r.imageUrl))
      ? r.imageUrl
      : null;
  return { title, tagline, accent, style, features, imageUrl };
}

// ---------------------------------------------------------------------------
// Local storage helpers (all best-effort: a blocked storage must never break a game)
// ---------------------------------------------------------------------------

export function readRecentIds(): string[] {
  try {
    const arr = JSON.parse(localStorage.getItem(AD_RECENT_KEY) || "[]");
    return Array.isArray(arr) ? arr.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function rememberRecentId(campaignId: string): void {
  try {
    const next = [campaignId, ...readRecentIds().filter((id) => id !== campaignId)].slice(0, AD_RECENT_LIMIT);
    localStorage.setItem(AD_RECENT_KEY, JSON.stringify(next));
  } catch {
    /* rotation is best-effort */
  }
}

export function readAdCache(): CachedAd | null {
  try {
    const raw = JSON.parse(localStorage.getItem(AD_CACHE_KEY) || "null");
    if (!raw || typeof raw.campaignId !== "string") return null;
    return {
      campaignId: raw.campaignId,
      gameTitle: String(raw.gameTitle || ""),
      creative: sanitizeCreative(raw.creative, String(raw.gameTitle || "")),
    };
  } catch {
    return null;
  }
}

export function writeAdCache(ad: CachedAd): void {
  try {
    localStorage.setItem(AD_CACHE_KEY, JSON.stringify(ad));
  } catch {
    /* ignore */
  }
}

export function readPendingPlays(): PendingPlay[] {
  try {
    const arr = JSON.parse(localStorage.getItem(PENDING_PLAYS_KEY) || "[]");
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function writePendingPlays(items: PendingPlay[]): void {
  try {
    localStorage.setItem(PENDING_PLAYS_KEY, JSON.stringify(items.slice(-PENDING_PLAYS_LIMIT)));
  } catch {
    /* ignore */
  }
}

/** Keep a play that could not be reported (offline) so it is sent later. */
export function enqueuePendingPlay(item: Omit<PendingPlay, "at">): void {
  writePendingPlays([...readPendingPlays(), { ...item, at: Date.now() }]);
}
