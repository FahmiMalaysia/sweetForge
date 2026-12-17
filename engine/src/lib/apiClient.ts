/**
 * apiClient.ts — Centralized API client for SweetForge server (Next.js API routes).
 *
 * Server URL resolution:
 *   1. window.__PUBLISH_SERVER_URL__ (for APK file:// — set to Vercel URL)
 *   2. Same-origin relative URLs (when on http/https — Vercel deploy)
 *   3. Fallback to http://localhost:3000 (dev)
 *
 * localStorage keys:
 *   sweetforge:token      — JWT token (persistent login)
 *   sweetforge:user-id    — current user ID
 *   sweetforge:username   — current username
 */

import { isNativeApp, resolveNativeServerUrl } from './serverConfig';

const DEFAULT_LOCAL_SERVER = 'http://localhost:3000';

export function getServerBase(): string {
  if (typeof window === 'undefined') return DEFAULT_LOCAL_SERVER;

  // Runtime override (window.__PUBLISH_SERVER_URL__)
  const override = (window as any).__PUBLISH_SERVER_URL__;
  if (override) return override.replace(/\/$/, '');

  // APK (Capacitor WebView is http://localhost, so check native FIRST)
  if (isNativeApp()) return resolveNativeServerUrl();

  // Web (http/https) — same-origin relative URLs (empty string)
  const proto = window.location.protocol;
  if (proto === 'http:' || proto === 'https:') {
    return ''; // empty = same-origin
  }

  return DEFAULT_LOCAL_SERVER;
}

/**
 * Get JWT token from localStorage. Returns empty string if not logged in.
 */
export function getAuthToken(): string {
  if (typeof localStorage === 'undefined') return '';
  try {
    return localStorage.getItem('sweetforge:token') || '';
  } catch {
    return '';
  }
}

/**
 * Get user ID from localStorage.
 */
export function getUserId(): string | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    return localStorage.getItem('sweetforge:user-id');
  } catch {
    return null;
  }
}

/**
 * Get username from localStorage.
 */
export function getUsername(): string | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    return localStorage.getItem('sweetforge:username');
  } catch {
    return null;
  }
}

/**
 * Save auth session to localStorage (persistent login).
 */
export function saveAuthSession(token: string, userId: string, username: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem('sweetforge:token', token);
    localStorage.setItem('sweetforge:user-id', userId);
    localStorage.setItem('sweetforge:username', username);
  } catch {}
}

/**
 * Clear auth session (logout).
 */
export function clearAuthSession(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem('sweetforge:token');
    localStorage.removeItem('sweetforge:user-id');
    localStorage.removeItem('sweetforge:username');
    localStorage.removeItem('sweetforge:gift-has-claimable');
  } catch {}
}

/**
 * Check if user is logged in (has token).
 */
export function isLoggedIn(): boolean {
  return !!getAuthToken();
}

/**
 * Build auth headers for fetch() calls.
 * Returns {} if no token.
 */
export function getAuthHeaders(): Record<string, string> {
  const token = getAuthToken();
  if (!token) return {};
  return { Authorization: `Bearer ${token}` };
}

/**
 * Solve PoW captcha (SHA-256 starts with "0000").
 * Returns nonce, or -1 if failed.
 *
 * This runs on-device. Takes ~0.5-2s on modern phones.
 */
export async function solveCaptchaChallenge(challenge: string, difficulty: number = 4): Promise<number> {
  const prefix = '0'.repeat(difficulty);
  // Use Web Crypto API for SHA-256
  const encoder = new TextEncoder();

  for (let nonce = 0; nonce < 10_000_000; nonce++) {
    const data = encoder.encode(challenge + String(nonce));
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashHex = Array.from(new Uint8Array(hashBuffer))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');

    if (hashHex.startsWith(prefix)) {
      return nonce;
    }

    // Yield to UI every 1000 iterations to prevent blocking
    if (nonce % 1000 === 0) {
      await new Promise(resolve => setTimeout(resolve, 0));
    }
  }
  return -1;
}

/**
 * Request a captcha challenge from the server.
 */
export async function getCaptchaChallenge(): Promise<{
  challenge: string;
  expiresIn: number;
  difficulty: number;
  algorithm: string;
  prefix: string;
} | null> {
  try {
    const base = getServerBase();
    const resp = await fetch(`${base}/api/auth/captcha/challenge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    if (!resp.ok) return null;
    return await resp.json();
  } catch {
    return null;
  }
}

/**
 * Signup with captcha solution.
 */
export async function signupWithEmail(
  email: string,
  username: string,
  password: string,
  challenge: string,
  nonce: number
): Promise<{ ok: boolean; error?: string; token?: string; userId?: string; username?: string }> {
  try {
    const base = getServerBase();
    const resp = await fetch(`${base}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, username, password, challenge, nonce }),
    });
    const data = await resp.json();
    if (!resp.ok) {
      return { ok: false, error: data.error || 'Signup failed' };
    }
    // Save session
    saveAuthSession(data.token, data.user.id, data.user.username);
    return {
      ok: true,
      token: data.token,
      userId: data.user.id,
      username: data.user.username,
    };
  } catch (e: any) {
    return { ok: false, error: e.message || 'Network error' };
  }
}

/**
 * Login with email/username + password.
 */
export async function loginWithCredentials(
  emailOrUsername: string,
  password: string
): Promise<{ ok: boolean; error?: string; token?: string; userId?: string; username?: string }> {
  try {
    const base = getServerBase();
    const body: any = { password };
    if (emailOrUsername.includes('@')) {
      body.email = emailOrUsername;
    } else {
      body.username = emailOrUsername;
    }
    const resp = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await resp.json();
    if (!resp.ok) {
      return { ok: false, error: data.error || 'Login failed' };
    }
    saveAuthSession(data.token, data.user.id, data.user.username);
    return {
      ok: true,
      token: data.token,
      userId: data.user.id,
      username: data.user.username,
    };
  } catch (e: any) {
    return { ok: false, error: e.message || 'Network error' };
  }
}
