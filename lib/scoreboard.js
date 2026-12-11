import { randomUUID } from 'node:crypto';
import { serializeTimestamp } from './http.js';
import { sortScoreboardEntries, normalizeEventConfig, computeEventClock } from './scoring.js';

const VERSION = 1;
const MAX_POINTS = 128;
const caches = new WeakMap();

function state(db) {
  if (!caches.has(db)) caches.set(db, { generation: 0 });
  return caches.get(db);
}
export function invalidateScoreboard(db) {
  const s = state(db);
  s.generation++;
  delete s.live;
  delete s.public;
}
// Coalesce concurrent misses; cache only public data for one second per instance.
async function cached(db, key, load) {
  const s = state(db);
  const entry = s[key];
  if (entry && entry.generation === s.generation && (entry.pending || entry.until > Date.now())) return entry.value;
  const next = { generation: s.generation, pending: true };
  next.value = load().then(value => {
    next.pending = false;
    next.until = Date.now() + 1000;
    return value;
  }, err => {
    if (s[key] === next) delete s[key];
    throw err;
  });
  s[key] = next;
  return next.value;
}
function profile(id, team) {
  return {
    id, name: team.name || 'Unnamed Team', institution: team.institution || '',
    memberCount: Array.isArray(team.memberEmails) ? team.memberEmails.length : 0,
    score: Number(team.score || 0), solveCount: Number(team.solveCount || 0),
    hintSpend: Number(team.hintSpend || 0), lastSolveAt: serializeTimestamp(team.lastSolveAt),
  };
}
function boundPoints(points) {
  if (points.length <= MAX_POINTS) return points;
  return Array.from({ length: MAX_POINTS }, (_, i) => points[Math.round(i * (points.length - 1) / (MAX_POINTS - 1))]);
}
export function updateProjection(previous, id, team, change = null, now = Date.now()) {
  const next = {
    ...profile(id, team), schemaVersion: VERSION,
    domainSolves: { ...(previous?.domainSolves || {}) },
    firstBloods: [...(previous?.firstBloods || [])], points: [...(previous?.points || [])],
  };
  if (change?.solve) {
    const solve = change.solve;
    next.domainSolves[solve.domain] = (next.domainSolves[solve.domain] || 0) + 1;
    if (solve.isFirstBlood) next.firstBloods.push({ ...solve, teamId: id, teamName: next.name });
  }
  next.firstBloodCount = next.firstBloods.length;
  if (!next.points.length) next.points.push({ ts: Math.min(now, serializeTimestamp(team.createdAt) || now), score: 0 });
  if (change || next.points.at(-1).score !== next.score) next.points.push({ ts: now, score: next.score });
  next.points = boundPoints(next.points);
  return next;
}
// Upgrade legacy records once, transactionally with any concurrent score mutation.
// All reads here must finish before the caller starts its transaction's writes.
export async function readTeamProjection(tx, db, id, team) {
  const snap = await tx.get(db.collection('scoreboard').doc(id));
  if (snap.exists && snap.data().schemaVersion === VERSION) return snap.data();
  const [solves, hints] = await Promise.all([
    tx.get(db.collection('ctfSolves').where('teamId', '==', id)),
    tx.get(db.collection('ctfHintUnlocks').where('teamId', '==', id)),
  ]);
  const events = [], firstBloods = [];
  const domainSolves = {};
  for (const doc of solves.docs) {
    const s = doc.data();
    const ts = serializeTimestamp(s.solvedAt) || Date.now();
    const points = Number(s.awardedPoints ?? s.basePoints ?? 0);
    const domain = s.domain || 'web';
    domainSolves[domain] = (domainSolves[domain] || 0) + 1;
    events.push({ ts, delta: points });
    if (s.isFirstBlood) firstBloods.push({
      challengeId: s.challengeId, challengeTitle: s.challengeTitle || s.challengeId,
      domain, difficulty: s.difficulty || 'easy', teamId: id, teamName: team.name || '',
      bonus: Number(s.firstBloodBonus || 0), awardedPoints: points, solvedAt: ts,
    });
  }
  for (const doc of hints.docs) {
    const h = doc.data();
    events.push({ ts: serializeTimestamp(h.unlockedAt) || Date.now(), delta: -Number(h.cost || 0) });
  }
  events.sort((a, b) => a.ts - b.ts);
  const points = [{ ts: events[0]?.ts || Date.now(), score: 0 }];
  let score = 0;
  for (const e of events) { score = Math.max(0, score + e.delta); points.push({ ts: e.ts, score }); }
  return updateProjection({ domainSolves, firstBloods, points }, id, team);
}
export function buildStandings(rows, now = Date.now()) {
  const ordered = sortScoreboardEntries(rows);
  const rankings = ordered.map(({ points, firstBloods, schemaVersion, ...row }, i) => ({ ...row, rank: i + 1 }));
  const visible = new Map(rankings.map(row => [row.id, row]));
  const firstBloods = rows.flatMap(row => row.firstBloods || [])
    .map(fb => ({ ...fb, teamName: visible.get(fb.teamId)?.name || fb.teamName }))
    .sort((a, b) => b.solvedAt - a.solvedAt);
  const timeline = ordered.slice(0, 10).map((row, i) => ({
    teamId: row.id, name: row.name, rank: i + 1, score: row.score, points: row.points,
  }));
  return { rankings, firstBloods, timeline, generatedAt: now };
}
async function loadRows(db) {
  const [teams, boards] = await Promise.all([db.collection('teams').get(), db.collection('scoreboard').get()]);
  const saved = new Map(boards.docs.map(doc => [doc.id, doc.data()]));
  const visibleTeams = teams.docs.filter(doc => !doc.data().banned && !doc.data().isAdminTeam);
  const rows = [];
  // Bound migration concurrency for legacy events with many teams.
  for (let start = 0; start < visibleTeams.length; start += 8) {
    rows.push(...await Promise.all(visibleTeams.slice(start, start + 8).map(async doc => {
      const team = doc.data(), previous = saved.get(doc.id);
      if (previous?.schemaVersion === VERSION) return updateProjection(previous, doc.id, team);
      return db.runTransaction(async tx => {
        const fresh = await tx.get(doc.ref);
        if (!fresh.exists || fresh.data().banned || fresh.data().isAdminTeam) return null;
        const row = await readTeamProjection(tx, db, doc.id, fresh.data());
        const next = updateProjection(row, doc.id, fresh.data());
        tx.set(db.collection('scoreboard').doc(doc.id), next);
        return next;
      });
    })));
  }
  return rows.filter(Boolean);
}
export function getLiveStandings(db) {
  return cached(db, 'live', async () => buildStandings(await loadRows(db)));
}
export async function captureFrozenStandings(tx, db) {
  // One consistent transaction: concurrent awards/adjustments retry the snapshot.
  const [teams, boards] = await Promise.all([tx.get(db.collection('teams')), tx.get(db.collection('scoreboard'))]);
  const saved = new Map(boards.docs.map(doc => [doc.id, doc.data()]));
  const rows = [];
  for (const doc of teams.docs) {
    if (doc.data().banned || doc.data().isAdminTeam) continue;
    const previous = saved.get(doc.id);
    const row = previous?.schemaVersion === VERSION ? previous : await readTeamProjection(tx, db, doc.id, doc.data());
    rows.push(updateProjection(row, doc.id, doc.data()));
  }
  const frozenAt = Date.now();
  // ASCII chunks preserve non-BMP team names even at a document boundary.
  const encoded = Buffer.from(JSON.stringify({ ...buildStandings(rows, frozenAt), frozenAt }), 'utf8').toString('base64');
  const id = randomUUID(), ref = db.collection('ctfScoreboardSnapshots').doc(id);
  const parts = Math.ceil(encoded.length / 20000);
  if (parts > 450) throw Object.assign(new Error('Scoreboard snapshot is too large.'), { status: 413 });
  tx.set(ref, { parts, frozenAt, encoding: 'base64' });
  for (let i = 0; i < parts; i++) tx.set(ref.collection('parts').doc(String(i)), { index: i, content: encoded.slice(i * 20000, (i + 1) * 20000) });
  return id;
}
export async function getPublicScoreboard(db) {
  const result = await cached(db, 'public', async () => {
    const snap = await db.collection('ctfConfig').doc('event').get();
    const config = normalizeEventConfig(snap.exists ? snap.data() : null);
    let data;
    if (config.scoreboardFrozen && !config.scoreboardSnapshotId) {
      // Frozen before snapshots existed: keep the previous (live) behaviour instead of
      // failing the scoreboard and /api/status. Unfreeze and refreeze in Admin to pin it.
      console.warn('[scoreboard] Frozen without a snapshot; serving live standings. Refreeze in Admin.');
      data = await getLiveStandings(db);
    } else if (config.scoreboardFrozen) {
      const ref = db.collection('ctfScoreboardSnapshots').doc(config.scoreboardSnapshotId);
      const meta = await ref.get();
      if (!meta.exists) throw new Error('Frozen scoreboard snapshot unavailable.');
      const parts = await ref.collection('parts').get();
      if (parts.size !== meta.data().parts) throw new Error('Frozen scoreboard snapshot is incomplete.');
      const encoded = parts.docs.map(doc => doc.data()).sort((a, b) => a.index - b.index).map(part => part.content).join('');
      data = JSON.parse(meta.data().encoding === 'base64' ? Buffer.from(encoded, 'base64').toString('utf8') : encoded);
    } else data = await getLiveStandings(db);
    return { config, data };
  });
  return { ok: true, configured: true, ...result.data, frozen: result.config.scoreboardFrozen, event: computeEventClock(result.config) };
}
