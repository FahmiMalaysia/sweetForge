/**
 * tokenStorage.ts — Client for SweetForge server's gift/progress/token API.
 *
 * Responsibilities:
 *   - Track events (publish, play, install, comment, vote, login)
 *   - Check if user has claimable gifts (cached in localStorage)
 *   - Claim rewards (server-side verification, not local)
 *   - Get token balance
 *
 * localStorage caching strategy for "hasClaimable" (red dot indicator):
 *   - Poll /api/me/gift-status every 60s when gift popup is closed
 *   - On any trackEvent call, refresh gift status immediately
 *   - On app open, refresh gift status once
 *   - Red dot shown when cached hasClaimable === true
 */

import { getServerBase, getAuthToken, getAuthHeaders } from './apiClient';

const GIFT_CACHE_KEY = 'sweetforge:gift-has-claimable';
const GIFT_CACHE_TTL_MS = 60 * 1000; // 1 minute

export interface ProgressItem {
  id: string;
  eventType: string;
  target: number;
  tokens: number;
  title: string;
  description: string;
  isDistinct?: boolean;
  isDaily?: boolean;
  current: number;
  completed: boolean;
  claimed: boolean;
  claimable: boolean;
}

export interface GiftStatus {
  hasClaimable: boolean;
  timestamp: number;
}

export interface UserState {
  user: {
    id: string;
    username: string;
    displayName: string;
    isAnonymous: boolean;
    email: string | null;
    createdAt: number;
    lastLoginAt: number | null;
  };
  storage: {
    quota: number;
    used: number;
    free: number;
  };
  tokens: number;
}

/**
 * Get cached hasClaimable from localStorage (no network call).
 */
export function getCachedHasClaimable(): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    const raw = localStorage.getItem(GIFT_CACHE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as GiftStatus;
    if (Date.now() - parsed.timestamp > GIFT_CACHE_TTL_MS) return false;
    return parsed.hasClaimable;
  } catch {
    return false;
  }
}

/**
 * Refresh hasClaimable from server. Updates localStorage cache.
 */
export async function refreshGiftStatus(): Promise<boolean> {
  try {
    const base = getServerBase();
    const resp = await fetch(`${base}/api/me/gift-status`, {
      headers: getAuthHeaders(),
    });
    if (!resp.ok) return getCachedHasClaimable();
    const data = await resp.json() as GiftStatus;
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(GIFT_CACHE_KEY, JSON.stringify(data));
      } catch {}
    }
    return data.hasClaimable;
  } catch {
    return getCachedHasClaimable();
  }
}

/**
 * Get all progress items (claimable + claimed + locked).
 */
export async function getProgress(): Promise<ProgressItem[]> {
  try {
    const base = getServerBase();
    const resp = await fetch(`${base}/api/me/progress`, {
      headers: getAuthHeaders(),
    });
    if (!resp.ok) return [];
    const data = await resp.json();
    return (data.progress || []) as ProgressItem[];
  } catch {
    return [];
  }
}

/**
 * Track an event. Server dedupes by refId.
 * After tracking, refresh gift status (so red dot appears immediately).
 */
export async function trackEvent(
  eventType: 'publish' | 'play' | 'install' | 'comment' | 'vote' | 'login',
  refId?: string
): Promise<void> {
  try {
    const base = getServerBase();
    await fetch(`${base}/api/me/progress/track`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({ eventType, refId }),
    });
    // Refresh gift status so red dot shows
    await refreshGiftStatus();
  } catch (e) {
    console.warn('trackEvent failed:', e);
  }
}

/**
 * Claim a reward. Server-side verification + token award.
 * Returns { claimed, tokensAwarded, newBalance } or null on failure.
 */
export async function claimReward(
  rewardId: string
): Promise<{ claimed: boolean; tokensAwarded: number; newBalance: number } | null> {
  try {
    const base = getServerBase();
    const resp = await fetch(`${base}/api/me/progress/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({ rewardId }),
    });
    if (!resp.ok) return null;
    const data = await resp.json();
    if (data.claimed) {
      // Refresh gift status (red dot may disappear)
      await refreshGiftStatus();
    }
    return data;
  } catch {
    return null;
  }
}

/**
 * Get current user state (id, storage, tokens).
 */
export async function getUserState(): Promise<UserState | null> {
  try {
    const base = getServerBase();
    const resp = await fetch(`${base}/api/me`, {
      headers: getAuthHeaders(),
    });
    if (!resp.ok) return null;
    return (await resp.json()) as UserState;
  } catch {
    return null;
  }
}

/**
 * Get token balance.
 */
export async function getTokenBalance(): Promise<number> {
  const state = await getUserState();
  return state?.tokens || 0;
}

/**
 * Format bytes to human-readable string (e.g. "1.2 MB", "500 KB").
 */
export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(i === 0 ? 0 : 1)} ${sizes[i]}`;
}
