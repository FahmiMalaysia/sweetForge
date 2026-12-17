/**
 * socialIdentity.ts — SERVER-ONLY. Identiti pengundi yang diterbitkan server.
 *
 * Laporan keselamatan (komen & undian):
 *   - Sistem lama percaya header `X-Voter-Id` daripada client → sesiapa boleh
 *     menukar ID dan menyamar pengguna lain (undi/komen ditulis atas nama mangsa).
 *   - Rate limit guna ID yang sama → boleh di-rotate untuk bypass.
 *
 * Penyelesaian (zero bundle changes — kuki mengalir automatik untuk fetch
 * same-origin dari GameHub bundle):
 *   - Server terbitkan kuki `sf_voter` (HttpOnly, SameSite=Lax, 1 tahun).
 *   - identityHash = HMAC-SHA256(serverSecret, token) — client tak boleh pilih.
 *   - Semua WRITE diikat pada identityHash ini; baris undi milik token lain
 *     ditolak 403.
 *   - Rate limit per identityHash (per browser) + per IP.
 *
 * NOTA deploy: set SOCIAL_IDENTITY_SECRET (env) supaya secret konsisten antara
 * instance serverless. Tanpa env, secret rawak per-process — undi yang dibuat
 * melalui instance lain akan ditolak (fail-safe, bukan fail-open).
 */

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const VOTER_COOKIE = "sf_voter";
const COOKIE_MAX_AGE = 60 * 60 * 24 * 365; // 1 tahun

// Secret: env dulu; kalau tak ada, random per-process (fail-safe).
const processSecret: string =
  process.env.SOCIAL_IDENTITY_SECRET || randomBytes(32).toString("hex");

/** Hash identiti daripada token kuki. */
export function identityFromToken(token: string): string {
  return createHmac("sha256", processSecret).update(`v1:${token}`).digest("hex");
}

/** Baca token kuki daripada Request. */
export function readVoterCookie(req: Request): string | null {
  const cookieHeader = req.headers.get("cookie") || "";
  for (const part of cookieHeader.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === VOTER_COOKIE) {
      const v = rest.join("=").trim();
      if (/^[a-f0-9]{64}$/.test(v)) return v;
      return null;
    }
  }
  return null;
}

/** Token baharu + header Set-Cookie. */
export function newVoterCookie(): { token: string; setCookie: string } {
  const token = randomBytes(32).toString("hex");
  const setCookie =
    `${VOTER_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${COOKIE_MAX_AGE}`;
  return { token, setCookie };
}

/** IdentityHash untuk request ini — null kalau tiada kuki sah. */
export function identityFromRequest(req: Request): { identity: string; token: string } | null {
  const token = readVoterCookie(req);
  if (!token) return null;
  return { identity: identityFromToken(token), token };
}

/** IP client untuk rate limit (proxy-aware: ambil hop pertama XFF). */
export function clientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0].trim();
    if (first) return first;
  }
  return req.headers.get("x-real-ip") || "unknown";
}

/** Constant-time string compare. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  try {
    return timingSafeEqual(Buffer.from(a), Buffer.from(b));
  } catch {
    return false;
  }
}
