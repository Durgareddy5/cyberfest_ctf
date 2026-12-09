import { getDb, isFirebaseAdminConfigured } from '../lib/firebase-admin.js';
import { DEFAULT_EVENT_CONFIG, normalizeEventConfig, computeEventClock } from '../lib/scoring.js';
import { json, handleOptions, serializeTimestamp } from '../lib/http.js';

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
    const [cfgSnap, teamsSnap, chalSnap, annSnap] = await Promise.all([
      db.collection('ctfConfig').doc('event').get(),
      db.collection('teams').get(),
      db.collection('ctfChallenges').where('isActive', '==', true).get(),
      db.collection('ctfAnnouncements').orderBy('createdAt', 'desc').limit(1).get().catch(() => ({ empty: true, docs: [] })),
    ]);

    const config = normalizeEventConfig(cfgSnap.exists ? cfgSnap.data() : null);
    const clock = computeEventClock(config);

    let teamsCount = 0;
    let totalSolves = 0;
    for (const doc of teamsSnap.docs) {
      const d = doc.data();
      if (!d.banned && !d.isAdminTeam) {
        teamsCount += 1;
        totalSolves += Number(d.solveCount || 0);
      }
    }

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
    });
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
