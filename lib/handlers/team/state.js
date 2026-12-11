import { requireTeamPlayer, handleApiError } from '../../auth.js';
import { normalizeEventConfig, computeEventClock } from '../../scoring.js';
import { getLiveStandings } from '../../scoreboard.js';
import { json } from '../../http.js';
import { serializeMe } from './me.js';
import { serializeChallenges } from './challenges.js';
import { getActiveChallenges, getTeamProgress } from '../../arena-data.js';

// One authenticated arena read: resolve identity/team once and share the same
// solve/hint snapshots between the HUD and challenge list. Never shared-cache it.
export async function GET(request) {
  try {
    const { user, team, db } = await requireTeamPlayer(request);
    const cfg = await db.collection('ctfConfig').doc('event').get();
    const config = normalizeEventConfig(cfg.exists ? cfg.data() : null);
    const event = computeEventClock(config);
    const locked = !user.isAdmin && ['pre_event', 'paused'].includes(event.effectiveStatus);
    const [[solves, hints], challenges, standings] = await Promise.all([
      getTeamProgress(db, team),
      locked ? { docs: [] } : getActiveChallenges(db),
      getLiveStandings(db),
    ]);
    return json({
      ok: true, me: serializeMe(user, team, event, solves, hints, standings),
      arena: locked ? {
        ok: true, locked: true, event, challenges: [],
        lockReason: event.effectiveStatus === 'paused' ? 'The competition is currently paused by CTF Administration.' : 'The CTF Arena has not started yet.',
      } : serializeChallenges(challenges, solves, hints, config, event),
    });
  } catch (err) { return handleApiError(err); }
}
