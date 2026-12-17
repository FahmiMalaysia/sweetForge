/**
 * gameSocialCore.ts — pure logic for game comments + like/unlike votes.
 *
 * No I/O here (no DB, no fetch) so it can be unit-tested and shared by the
 * storage adapter routes. Keep this file free of server-only imports.
 */

export type VoteType = 'like' | 'unlike';

export interface SocialComment {
  id: string;
  user: string;
  avatar: string;
  voteType: VoteType;
  text: string;
  date: string;
  voterId: string;
}

export interface ReviewSummary {
  likesCount: number;
  unlikesCount: number;
  totalReviews: number;
  reviewScorePercent: number | undefined;
  reviewStatus: string | undefined;
  /** Only the CALLER's vote is returned — never the full voter list. */
  voters: Record<string, VoteType>;
}

export const MAX_COMMENT_CHARS = 1000;
export const MAX_NAME_CHARS = 60;
export const MAX_ID_CHARS = 120;
export const MAX_COMMENTS_PER_REQUEST = 20;
export const COMMENT_RATE_WINDOW_MS = 10 * 60 * 1000;
export const COMMENT_RATE_LIMIT = 20;
export const COMMENTS_RETURNED = 200;

/**
 * Mirror of the GameHub bundle's score function `d(likes, unlikes)`, so the
 * server-computed numbers match what the explorer UI already expects.
 */
export function scoreFromCounts(likes: number, unlikes: number): {
  scorePercent: number | undefined;
  status: string | undefined;
  total: number;
} {
  const total = likes + unlikes;
  if (total === 0) return { scorePercent: undefined, status: undefined, total: 0 };
  const pct = Math.round((likes / total) * 100);
  let status: string;
  if (total < 10) {
    status = pct >= 70 ? 'Positive' : pct >= 50 ? 'Mostly Positive' : 'Mixed';
  } else if (pct >= 95) status = 'Overwhelmingly Positive';
  else if (pct >= 85) status = 'Very Positive';
  else if (pct >= 75) status = 'Positive';
  else if (pct >= 60) status = 'Mostly Positive';
  else status = 'Mixed';
  return { scorePercent: pct, status, total };
}

export function isVoteType(v: unknown): v is VoteType {
  return v === 'like' || v === 'unlike';
}

/** Voter ids come from the browser's localStorage (`v_<base36>_<rand>`). */
const VOTER_ID_RE = /^[A-Za-z0-9_.:-]{4,80}$/;
export function isValidVoterId(v: unknown): v is string {
  return typeof v === 'string' && VOTER_ID_RE.test(v);
}

/** Game ids are project ids — allow letters, digits and a few safe symbols. */
const GAME_ID_RE = /^[A-Za-z0-9_.:-]{1,120}$/;
export function isValidGameId(v: unknown): v is string {
  return typeof v === 'string' && GAME_ID_RE.test(v);
}

export function cleanText(v: unknown, max: number): string {
  if (typeof v !== 'string') return '';
  // Strip control characters, trim, and cap length.
  return v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max);
}

/** Build a summary from raw counts + the caller's own vote. */
export function buildReviewSummary(
  likes: number,
  unlikes: number,
  callerVote: VoteType | null,
  callerVoterId: string | null,
): ReviewSummary {
  const s = scoreFromCounts(likes, unlikes);
  const voters: Record<string, VoteType> = {};
  if (callerVote && callerVoterId) voters[callerVoterId] = callerVote;
  return {
    likesCount: likes,
    unlikesCount: unlikes,
    totalReviews: s.total,
    reviewScorePercent: s.scorePercent,
    reviewStatus: s.status,
    voters,
  };
}

/**
 * Validate a comment coming from a client PUT. Only comments whose voterId is
 * the caller (or absent) are accepted — the server never trusts a client to
 * author a comment as someone else.
 */
export function sanitizeIncomingComment(
  raw: unknown,
  callerVoterId: string,
): { id: string; displayName: string; avatar: string; voteType: VoteType; text: string } | null {
  if (!raw || typeof raw !== 'object') return null;
  const c = raw as Record<string, unknown>;
  if (c.voterId !== undefined && c.voterId !== callerVoterId) return null;
  const id = cleanText(c.id, MAX_ID_CHARS);
  if (!id) return null;
  const text = cleanText(c.text, MAX_COMMENT_CHARS);
  if (!text) return null;
  if (!isVoteType(c.voteType)) return null;
  return {
    id,
    displayName: cleanText(c.user, MAX_NAME_CHARS) || 'Anonymous',
    avatar: cleanText(c.avatar, 500),
    voteType: c.voteType,
    text,
  };
}

/** Pick the owner's user id out of a catalog entry (for zip lookups). */
export function pickOwnerId(game: Record<string, unknown>): string | null {
  for (const k of ['ownerUserId', 'ownerId', 'userId', 'developerId']) {
    const v = game[k];
    if (typeof v === 'string' && /^[A-Za-z0-9_.:-]{1,120}$/.test(v)) return v;
  }
  return null;
}
