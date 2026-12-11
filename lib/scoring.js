/**
 * CyberFest 2027 CTF — Canonical Domains, Difficulty Tiers, Scoring & Cryptographic Flag Helpers.
 */
import crypto from 'node:crypto';
import { serializeTimestamp } from './http.js';

export const DOMAINS = [
  {
    id: 'web',
    code: '01',
    name: 'Web Exploitation',
    short: 'WEB',
    subtitle: 'SQLi, XSS, SSRF, IDOR, auth bypass & server-side chains.',
  },
  {
    id: 'crypto',
    code: '02',
    name: 'Cryptography',
    short: 'CRYPTO',
    subtitle: 'Ciphers, hashes, RSA, ECC, lattices & broken custom protocols.',
  },
  {
    id: 'pwn',
    code: '03',
    name: 'Binary Exploitation',
    short: 'PWN',
    subtitle: 'Memory corruption, overflows, ROP chains, heap & own the box.',
  },
  {
    id: 'rev',
    code: '04',
    name: 'Reverse Engineering',
    short: 'REV',
    subtitle: 'Disassemble, decompile, defeat obfuscation & uncover hidden logic.',
  },
  {
    id: 'forensics',
    code: '05',
    name: 'Digital Forensics',
    short: 'FORENSICS',
    subtitle: 'Memory dumps, disk images, timelines & covert file artifacts.',
  },
  {
    id: 'network',
    code: '06',
    name: 'Network Security',
    short: 'NETWORK',
    subtitle: 'Packet forensics, protocol abuse, C2 traffic & lateral movement.',
  },
  {
    id: 'osint',
    code: '07',
    name: 'OSINT',
    short: 'OSINT',
    subtitle: 'Track digital footprints, geolocation & open-source threat intel.',
  },
];

export const DOMAIN_MAP = Object.fromEntries(DOMAINS.map((d) => [d.id, d]));

export const DIFFICULTIES = {
  easy: {
    id: 'easy',
    label: 'EASY',
    estimatedMinutes: 30,
    estimatedLabel: '≥ 30 MIN',
    defaultPoints: 300,
    defaultFirstBloodBonus: 50,
  },
  medium: {
    id: 'medium',
    label: 'MEDIUM',
    estimatedMinutes: 60,
    estimatedLabel: '≥ 1 HR',
    defaultPoints: 500,
    defaultFirstBloodBonus: 100,
  },
  hard: {
    id: 'hard',
    label: 'HARD',
    estimatedMinutes: 90,
    estimatedLabel: '≥ 1 HR 30 MIN',
    defaultPoints: 800,
    defaultFirstBloodBonus: 150,
  },
};

// Default official CyberFest 2027 CTF window:
// Day 1 Fri 29 Jan 2027 15:30 IST -> Day 2 Sat 30 Jan 2027 09:00 IST (17.5 hours)
export const DEFAULT_EVENT_CONFIG = {
  eventName: 'CyberFest 2027 · Capture The Flag',
  status: 'pre_event', // 'pre_event' | 'live' | 'paused' | 'ended'
  scheduledStartMs: Date.parse('2027-01-29T15:30:00+05:30'),
  scheduledEndMs: Date.parse('2027-01-30T09:00:00+05:30'),
  startTimeMs: null,
  endTimeMs: null,
  pausedAtMs: null,
  totalPausedMs: 0,
  durationMinutes: 1050, // 17.5 hours
  scoreboardFrozen: false,
  flagPrefix: 'DDC{',
  flagSuffix: '}',
  scoring: {
    easy: { basePoints: 300, firstBloodBonus: 50 },
    medium: { basePoints: 500, firstBloodBonus: 100 },
    hard: { basePoints: 800, firstBloodBonus: 150 },
  },
};

export function normalizeEventConfig(rawDoc) {
  const data = rawDoc || {};
  const rawSc = data?.scoring || {};
  const hasNewKeys = Boolean(rawSc.easy || rawSc.medium);
  const easySrc = hasNewKeys ? rawSc.easy : rawSc.hard;
  const medSrc = hasNewKeys ? rawSc.medium : rawSc.very_hard;
  const hardSrc = hasNewKeys ? rawSc.hard : rawSc.intense;

  const scoring = {
    easy: {
      basePoints: Number(easySrc?.basePoints ?? DEFAULT_EVENT_CONFIG.scoring.easy.basePoints),
      firstBloodBonus: Number(easySrc?.firstBloodBonus ?? DEFAULT_EVENT_CONFIG.scoring.easy.firstBloodBonus),
    },
    medium: {
      basePoints: Number(medSrc?.basePoints ?? DEFAULT_EVENT_CONFIG.scoring.medium.basePoints),
      firstBloodBonus: Number(medSrc?.firstBloodBonus ?? DEFAULT_EVENT_CONFIG.scoring.medium.firstBloodBonus),
    },
    hard: {
      basePoints: Number(hardSrc?.basePoints ?? DEFAULT_EVENT_CONFIG.scoring.hard.basePoints),
      firstBloodBonus: Number(hardSrc?.firstBloodBonus ?? DEFAULT_EVENT_CONFIG.scoring.hard.firstBloodBonus),
    },
  };

  return {
    eventName: data.eventName || DEFAULT_EVENT_CONFIG.eventName,
    status: ['pre_event', 'live', 'paused', 'ended'].includes(data.status)
      ? data.status
      : DEFAULT_EVENT_CONFIG.status,
    scheduledStartMs: serializeTimestamp(data.scheduledStartMs) ?? DEFAULT_EVENT_CONFIG.scheduledStartMs,
    scheduledEndMs: serializeTimestamp(data.scheduledEndMs) ?? DEFAULT_EVENT_CONFIG.scheduledEndMs,
    startTimeMs: serializeTimestamp(data.startTimeMs),
    endTimeMs: serializeTimestamp(data.endTimeMs),
    pausedAtMs: serializeTimestamp(data.pausedAtMs),
    totalPausedMs: Number(data.totalPausedMs || 0),
    durationMinutes: Number(data.durationMinutes || DEFAULT_EVENT_CONFIG.durationMinutes),
    scoreboardFrozen: Boolean(data.scoreboardFrozen),
    scoreboardSnapshotId: data.scoreboardSnapshotId || null,
    flagPrefix: data.flagPrefix || 'DDC{',
    flagSuffix: data.flagSuffix || '}',
    scoring,
  };
}

/**
 * Computes authoritative server clock state for the event.
 */
export function computeEventClock(config, nowMs = Date.now()) {
  let effectiveStatus = config.status;
  let remainingMs = 0;

  if (effectiveStatus === 'pre_event') {
    const target = config.scheduledStartMs || nowMs;
    remainingMs = Math.max(0, target - nowMs);
  } else if (effectiveStatus === 'live') {
    const endMs = config.endTimeMs || config.scheduledEndMs;
    if (endMs && nowMs >= endMs) {
      effectiveStatus = 'ended';
      remainingMs = 0;
    } else if (endMs) {
      remainingMs = Math.max(0, endMs - nowMs);
    }
  } else if (effectiveStatus === 'paused') {
    const endMs = config.endTimeMs || config.scheduledEndMs;
    const pausedAt = config.pausedAtMs || nowMs;
    remainingMs = endMs ? Math.max(0, endMs - pausedAt) : 0;
  } else {
    remainingMs = 0;
  }

  return {
    ...config,
    effectiveStatus,
    serverTimeMs: nowMs,
    remainingMs,
    canPlay: effectiveStatus === 'live',
  };
}

export function getChallengeTierDefaults(difficulty, eventConfig) {
  const tier = DIFFICULTIES[difficulty] || DIFFICULTIES.easy;
  const cfg = eventConfig?.scoring?.[tier.id] || DEFAULT_EVENT_CONFIG.scoring[tier.id];
  return {
    basePoints: Number(cfg.basePoints ?? tier.defaultPoints),
    firstBloodBonus: Number(cfg.firstBloodBonus ?? tier.defaultFirstBloodBonus),
    estimatedMinutes: tier.estimatedMinutes,
  };
}

export function validateFlagFormat(flag) {
  if (typeof flag !== 'string') return false;
  const trimmed = flag.trim();
  if (trimmed.length < 6 || trimmed.length > 256) return false;
  return /^DDC\{[^\s{}][^}]*\}$/.test(trimmed);
}

export function hashFlag(flag, caseInsensitive = false) {
  const pepper = process.env.FLAG_PEPPER || 'cyberfest-2027-dev-pepper-change-me';
  const normalized = caseInsensitive ? String(flag).trim().toLowerCase() : String(flag).trim();
  return crypto.createHmac('sha256', pepper).update(normalized).digest('hex');
}

export function verifyFlagHash(submittedFlag, storedHash, caseInsensitive = false) {
  if (!storedHash || typeof submittedFlag !== 'string') return false;
  const candidate = hashFlag(submittedFlag, caseInsensitive);
  const a = Buffer.from(candidate, 'hex');
  const b = Buffer.from(String(storedHash), 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Generates a unique, unforgeable per-(challengeId, teamId) flag using HMAC-SHA256.
 * Because both challengeId and teamId are bound into the HMAC, a team's tag on
 * Challenge A reveals zero information about their tag on Challenge B.
 */
export function computeDynamicFlagTag(challengeId, teamId) {
  const pepper = process.env.FLAG_PEPPER || 'cyberfest-2027-dev-pepper-change-me';
  return crypto
    .createHmac('sha256', pepper)
    .update(`${String(challengeId).trim()}:${String(teamId).trim()}`)
    .digest('hex')
    .slice(0, 12);
}

export function generateDynamicTeamFlag(challengeId, teamId, flagBodyPrefix) {
  const cleanPrefix = String(flagBodyPrefix || challengeId)
    .trim()
    .replace(/^DDC\{/, '')
    .replace(/\}$/, '')
    .replace(/[^a-zA-Z0-9_-]/g, '_');
  const tag = computeDynamicFlagTag(challengeId, teamId);
  return `DDC{${cleanPrefix}_${tag}}`;
}

export function verifyDynamicTeamFlag(submittedFlag, challengeId, teamId, flagBodyPrefix) {
  if (typeof submittedFlag !== 'string' || !teamId) return false;
  const expected = generateDynamicTeamFlag(challengeId, teamId, flagBodyPrefix);
  const a = Buffer.from(submittedFlag.trim(), 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function detectStolenTeamFlag(submittedFlag, challengeId, currentTeamId, flagBodyPrefix, allTeams) {
  if (typeof submittedFlag !== 'string' || !Array.isArray(allTeams)) return null;
  const trimmed = submittedFlag.trim();
  for (const other of allTeams) {
    if (!other?.id || other.id === currentTeamId) continue;
    if (verifyDynamicTeamFlag(trimmed, challengeId, other.id, flagBodyPrefix)) {
      return {
        victimTeamId: other.id,
        victimTeamName: other.name || other.id,
      };
    }
  }
  return null;
}

export function sortScoreboardEntries(entries) {
  return [...entries].sort((a, b) => {
    const scoreDiff = Number(b.score || 0) - Number(a.score || 0);
    if (scoreDiff !== 0) return scoreDiff;
    const solvesDiff = Number(b.solveCount || 0) - Number(a.solveCount || 0);
    if (solvesDiff !== 0) return solvesDiff;
    const aTime = a.lastSolveAt ?? Number.MAX_SAFE_INTEGER;
    const bTime = b.lastSolveAt ?? Number.MAX_SAFE_INTEGER;
    if (aTime !== bTime) return aTime - bTime;
    return String(a.name || '').localeCompare(String(b.name || ''));
  });
}
