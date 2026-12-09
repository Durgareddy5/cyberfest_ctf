import { getDb, isFirebaseAdminConfigured } from '../lib/firebase-admin.js';
import {
  DEFAULT_EVENT_CONFIG,
  normalizeEventConfig,
  computeEventClock,
  sortScoreboardEntries,
} from '../lib/scoring.js';
import { json, handleOptions, serializeTimestamp } from '../lib/http.js';

export function OPTIONS() {
  return handleOptions();
}

export async function GET() {
  if (!isFirebaseAdminConfigured()) {
    return json({
      ok: true,
      configured: false,
      event: computeEventClock(DEFAULT_EVENT_CONFIG),
      frozen: false,
      rankings: [],
      firstBloods: [],
      timeline: [],
    });
  }

  try {
    const db = getDb();
    const [cfgSnap, teamsSnap, solvesSnap, hintsSnap] = await Promise.all([
      db.collection('ctfConfig').doc('event').get(),
      db.collection('teams').get(),
      db.collection('ctfSolves').get(),
      db.collection('ctfHintUnlocks').get(),
    ]);

    const config = normalizeEventConfig(cfgSnap.exists ? cfgSnap.data() : null);
    const clock = computeEventClock(config);

    // Map active (non-banned, non-admin-playtest) teams
    const teamMap = new Map();
    for (const doc of teamsSnap.docs) {
      const d = doc.data();
      if (d.banned || d.isAdminTeam) continue;
      teamMap.set(doc.id, {
        id: doc.id,
        name: d.name || 'Unnamed Team',
        institution: d.institution || '',
        memberCount: Array.isArray(d.memberEmails) ? d.memberEmails.length : 0,
        score: Number(d.score || 0),
        solveCount: Number(d.solveCount || 0),
        hintSpend: Number(d.hintSpend || 0),
        lastSolveAt: serializeTimestamp(d.lastSolveAt),
        firstBloodCount: 0,
        domainSolves: {},
      });
    }

    // Collect solves & First Bloods
    const firstBloods = [];
    const teamEvents = new Map(); // teamId -> [{ ts, delta }]

    for (const doc of solvesSnap.docs) {
      const s = doc.data();
      const team = teamMap.get(s.teamId);
      if (!team) continue;

      const ts = serializeTimestamp(s.solvedAt) || Date.now();
      const pts = Number(s.awardedPoints || s.basePoints || 0);
      if (s.domain) {
        team.domainSolves[s.domain] = (team.domainSolves[s.domain] || 0) + 1;
      }
      if (s.isFirstBlood) {
        team.firstBloodCount += 1;
        firstBloods.push({
          challengeId: s.challengeId,
          challengeTitle: s.challengeTitle || s.challengeId,
          domain: s.domain || 'web',
          difficulty: s.difficulty || 'hard',
          teamId: s.teamId,
          teamName: team.name,
          bonus: Number(s.firstBloodBonus || 0),
          awardedPoints: pts,
          solvedAt: ts,
        });
      }
      if (!teamEvents.has(s.teamId)) teamEvents.set(s.teamId, []);
      teamEvents.get(s.teamId).push({ ts, delta: pts });
    }

    for (const doc of hintsSnap.docs) {
      const h = doc.data();
      if (!teamMap.has(h.teamId)) continue;
      const ts = serializeTimestamp(h.unlockedAt) || Date.now();
      const cost = Number(h.cost || 0);
      if (cost > 0) {
        if (!teamEvents.has(h.teamId)) teamEvents.set(h.teamId, []);
        teamEvents.get(h.teamId).push({ ts, delta: -cost });
      }
    }

    const sorted = sortScoreboardEntries([...teamMap.values()]).map((entry, idx) => ({
      rank: idx + 1,
      ...entry,
    }));

    firstBloods.sort((a, b) => (b.solvedAt || 0) - (a.solvedAt || 0));

    // Build top-10 progression series for live Canvas chart
    const top10 = sorted.slice(0, 10);
    const baseStart =
      clock.startTimeMs ||
      clock.scheduledStartMs ||
      (top10.length ? Date.now() - 3600_000 : Date.now());

    const timeline = top10.map((t) => {
      const evs = (teamEvents.get(t.id) || []).sort((a, b) => a.ts - b.ts);
      let running = 0;
      const points = [{ ts: baseStart, score: 0 }];
      for (const ev of evs) {
        running = Math.max(0, running + ev.delta);
        points.push({ ts: ev.ts, score: running });
      }
      // Ensure final point matches authoritative team score (e.g. if admin adjusted score)
      if (points[points.length - 1].score !== t.score) {
        points.push({ ts: Date.now(), score: t.score });
      }
      return {
        teamId: t.id,
        name: t.name,
        rank: t.rank,
        score: t.score,
        points,
      };
    });

    return json({
      ok: true,
      configured: true,
      event: clock,
      frozen: Boolean(config.scoreboardFrozen),
      rankings: sorted,
      firstBloods,
      timeline,
    });
  } catch (err) {
    return json({ ok: false, error: err?.message || 'Failed to load scoreboard' }, 500);
  }
}
