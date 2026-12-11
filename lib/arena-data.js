// Authentication and current team/ban resolution must happen before these reads.
// Challenge metadata is public during play; progress is keyed by the verified
// team ID and its transactionally advanced revision, never by client input.
const databases = new WeakMap();
function state(db) {
  if (!databases.has(db)) databases.set(db, { progress: new Map(), challenges: null });
  return databases.get(db);
}
export function invalidateChallengeMetadata(db) { state(db).challenges = null; }
export function getActiveChallenges(db) {
  const s = state(db);
  if (s.challenges && s.challenges.until > Date.now()) return s.challenges.value;
  const entry = { until: Date.now() + 1000 };
  entry.value = db.collection('ctfChallenges').where('isActive', '==', true).get().catch(err => {
    if (s.challenges === entry) s.challenges = null;
    throw err;
  });
  s.challenges = entry;
  return entry.value;
}
export function getTeamProgress(db, team) {
  const cache = state(db).progress;
  const stamp = JSON.stringify([team.progressVersion, team.score, team.solveCount, team.hintSpend, team.lastSolveAt]);
  const previous = cache.get(team.id);
  if (previous && previous.stamp === stamp && previous.until > Date.now()) return previous.value;
  for (const [key, entry] of cache) if (entry.until <= Date.now()) cache.delete(key);
  if (cache.size >= 256) cache.delete(cache.keys().next().value);
  const entry = { stamp, until: Date.now() + 30000 };
  entry.value = Promise.all([
    db.collection('ctfSolves').where('teamId', '==', team.id).get(),
    db.collection('ctfHintUnlocks').where('teamId', '==', team.id).get(),
  ]).catch(err => {
    if (cache.get(team.id) === entry) cache.delete(team.id);
    throw err;
  });
  cache.set(team.id, entry);
  return entry.value;
}
