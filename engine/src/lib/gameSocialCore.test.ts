import { describe, it, expect } from 'vitest';
import {
  scoreFromCounts,
  isValidVoterId,
  isValidGameId,
  sanitizeIncomingComment,
  buildReviewSummary,
  pickOwnerId,
  cleanText,
} from './gameSocialCore';

describe('scoreFromCounts (parity with GameHub bundle)', () => {
  it('returns undefined score when there are no votes', () => {
    expect(scoreFromCounts(0, 0)).toEqual({ scorePercent: undefined, status: undefined, total: 0 });
  });
  it('uses the small-sample rule under 10 votes', () => {
    expect(scoreFromCounts(3, 1).status).toBe('Positive');     // 75%
    expect(scoreFromCounts(3, 2).status).toBe('Mostly Positive'); // 60%
    expect(scoreFromCounts(1, 3).status).toBe('Mixed');        // 25%
  });
  it('uses the full threshold ladder at 10+ votes', () => {
    expect(scoreFromCounts(96, 4).status).toBe('Overwhelmingly Positive');
    expect(scoreFromCounts(86, 14).status).toBe('Very Positive');
    expect(scoreFromCounts(76, 24).status).toBe('Positive');
    expect(scoreFromCounts(61, 39).status).toBe('Mostly Positive');
    expect(scoreFromCounts(50, 50).status).toBe('Mixed');
  });
});

describe('validation', () => {
  it('accepts device voter ids and rejects junk', () => {
    expect(isValidVoterId('v_lx9abc_k3j2dd')).toBe(true);
    expect(isValidVoterId('x')).toBe(false);
    expect(isValidVoterId('a/../../etc')).toBe(false);
    expect(isValidVoterId(undefined)).toBe(false);
  });
  it('validates game ids', () => {
    expect(isValidGameId('proj-123_abc')).toBe(true);
    expect(isValidGameId('../secret')).toBe(false);
    expect(isValidGameId('')).toBe(false);
  });
  it('strips control characters and caps length', () => {
    expect(cleanText('ab\u0007c  ', 10)).toBe('abc');
    expect(cleanText('x'.repeat(50), 5)).toBe('xxxxx');
    expect(cleanText(42, 5)).toBe('');
  });
});

describe('sanitizeIncomingComment', () => {
  const me = 'v_me_12345';
  it('accepts a comment authored by the caller', () => {
    const r = sanitizeIncomingComment(
      { id: 'c-1', user: 'Ali', voteType: 'like', text: 'best', voterId: me }, me);
    expect(r).toEqual({ id: 'c-1', displayName: 'Ali', avatar: '', voteType: 'like', text: 'best' });
  });
  it('rejects a comment forged for another voter', () => {
    expect(sanitizeIncomingComment(
      { id: 'c-2', user: 'X', voteType: 'like', text: 'hi', voterId: 'v_other_99999' }, me)).toBeNull();
  });
  it('rejects empty text and bad vote types', () => {
    expect(sanitizeIncomingComment({ id: 'c', voteType: 'like', text: '   ' }, me)).toBeNull();
    expect(sanitizeIncomingComment({ id: 'c', voteType: 'meh', text: 'x' }, me)).toBeNull();
  });
  it('defaults the display name to Anonymous', () => {
    expect(sanitizeIncomingComment({ id: 'c', voteType: 'unlike', text: 'x' }, me)?.displayName).toBe('Anonymous');
  });
});

describe('buildReviewSummary', () => {
  it('only exposes the caller vote, never the full voter map', () => {
    const s = buildReviewSummary(40, 10, 'like', 'v_me_12345');
    expect(s.voters).toEqual({ v_me_12345: 'like' });
    expect(s.totalReviews).toBe(50);
    expect(s.reviewScorePercent).toBe(80);
  });
  it('returns an empty voter map for anonymous callers', () => {
    expect(buildReviewSummary(1, 0, null, null).voters).toEqual({});
  });
});

describe('pickOwnerId', () => {
  it('prefers ownerId, then userId, then developerId', () => {
    expect(pickOwnerId({ ownerId: 'u1', userId: 'u2' })).toBe('u1');
    expect(pickOwnerId({ developerId: 'd1' })).toBe('d1');
    expect(pickOwnerId({ ownerUserId: 'o1', ownerId: 'u1' })).toBe('o1');
    expect(pickOwnerId({ title: 'x' })).toBeNull();
    expect(pickOwnerId({ ownerId: '../x' })).toBeNull();
  });
});
