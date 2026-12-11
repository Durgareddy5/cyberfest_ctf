import { getDb, isFirebaseAdminConfigured } from '../lib/firebase-admin.js';
import { DEFAULT_EVENT_CONFIG, computeEventClock } from '../lib/scoring.js';
import { json, handleOptions, PUBLIC_CACHE_HEADERS } from '../lib/http.js';
import { getPublicScoreboard } from '../lib/scoreboard.js';

export function OPTIONS() { return handleOptions(); }
export async function GET() {
  if (!isFirebaseAdminConfigured()) return json({
    ok: true, configured: false, event: computeEventClock(DEFAULT_EVENT_CONFIG),
    frozen: false, rankings: [], firstBloods: [], timeline: [],
  });
  try {
    return json(await getPublicScoreboard(getDb()), 200, PUBLIC_CACHE_HEADERS);
  } catch (err) {
    console.error('[scoreboard] Read failed:', err?.message);
    return json({ ok: false, error: 'Scoreboard temporarily unavailable. Please retry.' }, 503);
  }
}
