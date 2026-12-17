import { getLiveStandings } from '../../scoreboard.js';
import { getTeamProgress } from '../../arena-data.js';
import { getDb } from '../../firebase-admin.js';
import { verifyUser, resolvePlayerTeam, handleApiError } from '../../auth.js';
import { normalizeEventConfig, computeEventClock } from '../../scoring.js';
import { json, handleOptions, serializeTimestamp } from '../../http.js';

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

    const [[solvesSnap, hintsSnap], standings] = await Promise.all([
      getTeamProgress(db, team),
      getLiveStandings(db),
    ]);

    return json(serializeMe(user, team, event, solvesSnap, hintsSnap, standings));
  } catch (err) {
    return handleApiError(err);
  }
}

export function serializeMe(user, team, event, solvesSnap, hintsSnap, standings) {
    const ranked = standings.rankings;
    const rank = ranked.find(t => t.id === team.id)?.rank || null;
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

    return {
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
    };
}
