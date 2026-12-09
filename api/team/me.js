import { getDb } from '../../lib/firebase-admin.js';
import { verifyUser, resolvePlayerTeam, handleApiError } from '../../lib/auth.js';
import { normalizeEventConfig, computeEventClock, sortScoreboardEntries } from '../../lib/scoring.js';
import { json, handleOptions, serializeTimestamp } from '../../lib/http.js';

export function OPTIONS() {
  return handleOptions();
}

export async function GET(request) {
  try {
    const user = await verifyUser(request);
    const db = getDb();

    const [team, cfgSnap] = await Promise.all([
      resolvePlayerTeam(db, user),
      db.collection('ctfConfig').doc('event').get(),
    ]);

    const event = computeEventClock(normalizeEventConfig(cfgSnap.exists ? cfgSnap.data() : null));

    if (!team) {
      return json({
        ok: true,
        user,
        isAdmin: user.isAdmin,
        team: null,
        rank: null,
        solvedIds: [],
        solves: [],
        unlockedHints: [],
        event,
      });
    }

    const [solvesSnap, hintsSnap, teamsSnap] = await Promise.all([
      db.collection('ctfSolves').where('teamId', '==', team.id).get(),
      db.collection('ctfHintUnlocks').where('teamId', '==', team.id).get(),
      db.collection('teams').get(),
    ]);

    const activeTeams = [];
    for (const doc of teamsSnap.docs) {
      const d = doc.data();
      if (d.banned || d.isAdminTeam) continue;
      activeTeams.push({
        id: doc.id,
        name: d.name || '',
        score: Number(d.score || 0),
        solveCount: Number(d.solveCount || 0),
        lastSolveAt: serializeTimestamp(d.lastSolveAt),
      });
    }
    const ranked = sortScoreboardEntries(activeTeams);
    const rankIdx = ranked.findIndex((t) => t.id === team.id);
    const rank = rankIdx >= 0 ? rankIdx + 1 : null;

    const solves = solvesSnap.docs
      .map((doc) => {
        const s = doc.data();
        return {
          challengeId: s.challengeId,
          challengeTitle: s.challengeTitle || s.challengeId,
          domain: s.domain || 'web',
          difficulty: s.difficulty || 'easy',
          awardedPoints: Number(s.awardedPoints || 0),
          isFirstBlood: Boolean(s.isFirstBlood),
          solvedByEmail: s.solvedByEmail || '',
          solvedByName: s.solvedByName || '',
          solvedAt: serializeTimestamp(s.solvedAt),
        };
      })
      .sort((a, b) => (b.solvedAt || 0) - (a.solvedAt || 0));

    const unlockedHints = hintsSnap.docs.map((doc) => {
      const h = doc.data();
      return {
        challengeId: h.challengeId,
        hintId: h.hintId,
        cost: Number(h.cost || 0),
        content: h.content || '',
        unlockedAt: serializeTimestamp(h.unlockedAt),
      };
    });

    return json({
      ok: true,
      user,
      isAdmin: user.isAdmin,
      team,
      rank,
      totalTeams: ranked.length,
      solvedIds: solves.map((s) => s.challengeId),
      solves,
      unlockedHints,
      event,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
