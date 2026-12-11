import { getDb, isFirebaseAdminConfigured } from '../lib/firebase-admin.js';
import { DEFAULT_EVENT_CONFIG, computeEventClock } from '../lib/scoring.js';
import { json, handleOptions, serializeTimestamp, PUBLIC_CACHE_HEADERS } from '../lib/http.js';
import { getPublicScoreboard } from '../lib/scoreboard.js';
import { getActiveChallenges } from '../lib/arena-data.js';

export function OPTIONS() {
  return handleOptions();
}

export async function GET() {
  if (!isFirebaseAdminConfigured()) {
    const clock = computeEventClock(DEFAULT_EVENT_CONFIG);
    return json({
      ok: true,
      configured: false,
      event: clock,
      stats: {
        teamsCount: 0,
        activeChallenges: 0,
        totalSolves: 0,
      },
      latestAnnouncement: null,
    });
  }

  try {
    const db = getDb();
    const [board, chalSnap, annSnap] = await Promise.all([
      getPublicScoreboard(db),
      getActiveChallenges(db),
      db.collection('ctfAnnouncements').orderBy('createdAt', 'desc').limit(1).get().catch(() => ({ empty: true, docs: [] })),
    ]);

    const clock = board.event;
    const teamsCount = board.rankings.length;
    const totalSolves = board.rankings.reduce((sum, team) => sum + team.solveCount, 0);

    let latestAnnouncement = null;
    if (!annSnap.empty) {
      const doc = annSnap.docs[0];
      const d = doc.data();
      latestAnnouncement = {
        id: doc.id,
        title: d.title || '',
        message: d.message || '',
        severity: d.severity || 'info',
        pinned: Boolean(d.pinned),
        createdAt: serializeTimestamp(d.createdAt),
      };
    }

    return json({
      ok: true,
      configured: true,
      event: clock,
      stats: {
        teamsCount,
        activeChallenges: chalSnap.size,
        totalSolves,
      },
      latestAnnouncement,
    }, 200, PUBLIC_CACHE_HEADERS);
  } catch (err) {
    return json(
      {
        ok: false,
        error: err?.message || 'Failed to read event status',
      },
      500
    );
  }
}
