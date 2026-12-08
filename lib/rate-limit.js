/**
 * Sliding-window per-team flag submission rate limiter.
 * Combines fast warm-instance memory buckets with Firestore verification to block brute-forcing.
 */
import { serializeTimestamp } from './http.js';

const PER_CHALLENGE_LIMIT = 6; // max 6 attempts per 60s per challenge
const GLOBAL_TEAM_LIMIT = 20; // max 20 attempts per 60s across all challenges
const WINDOW_MS = 60 * 1000;

const memoryBuckets = new Map();

function pruneBucket(key, nowMs) {
  const arr = memoryBuckets.get(key) || [];
  const fresh = arr.filter((ts) => nowMs - ts < WINDOW_MS);
  memoryBuckets.set(key, fresh);
  return fresh;
}

export async function checkSubmissionRateLimit(db, teamId, challengeId) {
  const nowMs = Date.now();
  const chalKey = `${teamId}:${challengeId}`;
  const teamKey = `${teamId}:*`;

  // Fast warm-instance check
  const chalHits = pruneBucket(chalKey, nowMs);
  if (chalHits.length >= PER_CHALLENGE_LIMIT) {
    const retryAfterSec = Math.max(1, Math.ceil((WINDOW_MS - (nowMs - chalHits[0])) / 1000));
    return { allowed: false, retryAfterSec, reason: 'Too many flag attempts on this challenge.' };
  }

  const teamHits = pruneBucket(teamKey, nowMs);
  if (teamHits.length >= GLOBAL_TEAM_LIMIT) {
    const retryAfterSec = Math.max(1, Math.ceil((WINDOW_MS - (nowMs - teamHits[0])) / 1000));
    return { allowed: false, retryAfterSec, reason: 'Submission rate limit exceeded for your team.' };
  }

  // Cross-instance Firestore check (gracefully skips if index not yet deployed)
  try {
    const cutoff = new Date(nowMs - WINDOW_MS);
    const recentSnap = await db
      .collection('ctfSubmissions')
      .where('teamId', '==', teamId)
      .where('challengeId', '==', challengeId)
      .where('createdAt', '>=', cutoff)
      .orderBy('createdAt', 'desc')
      .limit(PER_CHALLENGE_LIMIT + 1)
      .get();

    if (recentSnap.size >= PER_CHALLENGE_LIMIT) {
      const oldest = serializeTimestamp(recentSnap.docs[recentSnap.docs.length - 1].data().createdAt) || nowMs;
      const retryAfterSec = Math.max(1, Math.ceil((WINDOW_MS - (nowMs - oldest)) / 1000));
      return { allowed: false, retryAfterSec, reason: 'Too many flag attempts on this challenge.' };
    }
  } catch {
    // Fallback cleanly to memory bucket if composite index is still building
  }

  chalHits.push(nowMs);
  teamHits.push(nowMs);
  memoryBuckets.set(chalKey, chalHits);
  memoryBuckets.set(teamKey, teamHits);

  return { allowed: true, retryAfterSec: 0 };
}
