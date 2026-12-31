// End-to-end API tests against local Firebase Emulators (never touches live production).
// Start emulators with `npm run emulator` (Firestore 127.0.0.1:8180, Auth 127.0.0.1:9199), then run `npm run test:api`.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

const PROJECT = 'demo-cyberfest-2027';
Object.assign(process.env, {
  FIRESTORE_EMULATOR_HOST: '127.0.0.1:8180',
  FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9199',
  GCLOUD_PROJECT: PROJECT,
  ADMIN_EMAILS: 'organiser@example.com',
  FLAG_PEPPER: 'test-pepper-123',
});
for (const k of ['FIREBASE_SERVICE_ACCOUNT', 'FIREBASE_SERVICE_ACCOUNT_FILE', 'FIREBASE_PROJECT_ID', 'FIREBASE_CLIENT_EMAIL', 'FIREBASE_PRIVATE_KEY']) {
  delete process.env[k];
}

const sha256 = (v) => createHash('sha256').update(v.trim().toLowerCase()).digest('hex');

const { getAdminAuth, getDb } = await import('../lib/firebase-admin.js');
const teamMe = await import('../lib/handlers/team/me.js');
const teamChallenges = await import('../lib/handlers/team/challenges.js');
const teamSubmit = await import('../lib/handlers/team/submit.js');
const teamHint = await import('../lib/handlers/team/hint.js');
const teamState = await import('../lib/handlers/team/state.js');
const scoreboardApi = await import('../api/scoreboard.js');
const adminEvent = await import('../lib/handlers/admin/event.js');
const adminTeams = await import('../lib/handlers/admin/teams.js');
const adminChallenges = await import('../lib/handlers/admin/challenges.js');
const { invalidateScoreboard } = await import('../lib/scoreboard.js');

const auth = getAdminAuth();
const db = getDb();

// Reset emulators
await fetch(`http://127.0.0.1:8180/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
await fetch(`http://127.0.0.1:9199/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });

const tokens = new Map();
async function token(name) {
  if (tokens.has(name)) return tokens.get(name);
  const email = `${name}@example.com`;
  const user = await auth.createUser({ email, emailVerified: true, displayName: name });
  const custom = await auth.createCustomToken(user.uid);
  const resp = await fetch('http://127.0.0.1:9199/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=test', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token: custom, returnSecureToken: true }),
  });
  const { idToken } = await resp.json();
  const entry = { idToken, uid: user.uid, email };
  tokens.set(name, entry);
  return entry;
}

async function call(mod, method, path, who, body) {
  const headers = {};
  if (who) headers.authorization = 'Bearer ' + (await token(who)).idToken;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await mod[method](
    new Request('http://localhost' + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  );
  return { status: res.status, body: await res.json() };
}

let passed = 0;
let failed = 0;
async function check(title, fn) {
  try {
    await fn();
    passed += 1;
    console.log('  ✓', title);
  } catch (err) {
    failed += 1;
    console.error('  ✗', title, '\n   ', err.message);
  }
}

console.log('CyberFest 2027 CTF API Tests');

await check('signed-out calls to team and admin endpoints are rejected (401)', async () => {
  assert.equal((await call(teamMe, 'GET', '/api/team/me')).status, 401);
  assert.equal((await call(teamState, 'GET', '/api/team/state')).status, 401);
  assert.equal((await call(adminEvent, 'GET', '/api/admin/event')).status, 401);
});

await check('non-admin player cannot access admin API (403)', async () => {
  assert.equal((await call(adminEvent, 'GET', '/api/admin/event', 'alice')).status, 403);
});

await check('cyberfest.in teamMembers/{sha256(email)} binds non-leader teammate to CTF team', async () => {
  const alice = await token('alice');
  await db.collection('registrations').doc(alice.uid).set({
    leaderUid: alice.uid,
    teamName: 'Byte Busters',
    track: 'ctf',
    status: 'confirmed',
    memberEmails: ['alice@example.com', 'bob@example.com'],
    members: [{ name: 'Alice', email: 'alice@example.com', institution: 'CBIT' }, { name: 'Bob', email: 'bob@example.com', institution: 'CBIT' }],
  });
  await db.collection('teamMembers').doc(sha256('bob@example.com')).set({
    owner: alice.uid,
    registrationId: alice.uid,
    status: 'registered',
    track: 'ctf',
  });

  const me = await call(teamMe, 'GET', '/api/team/me', 'bob');
  assert.equal(me.status, 200);
  assert.equal(me.body.team.name, 'Byte Busters');
});

await check('admin creates challenge with hashed flag & costed hint, and starts event', async () => {
  const create = await call(adminChallenges, 'POST', '/api/admin/challenges', 'organiser', {
    title: 'Kernel Escape',
    slug: 'kernel-escape',
    domain: 'pwn',
    difficulty: 'hard',
    flag: 'DDC{kernel_owned_2027}',
    hints: [{ id: 'h1', label: 'Slab Hint', cost: 80, content: 'Spray msg_msg.' }],
  });
  assert.equal(create.status, 201);

  // Before start -> arena is locked for players
  const locked = await call(teamChallenges, 'GET', '/api/team/challenges', 'bob');
  assert.equal(locked.body.locked, true);

  const started = await call(adminEvent, 'POST', '/api/admin/event', 'organiser', { action: 'start', durationMinutes: 1050 });
  assert.equal(started.status, 200);
  assert.equal(started.body.event.effectiveStatus, 'live');
});

await check('wrong flag rejected, hint deducts score immediately, correct flag grants First Blood', async () => {
  const wrong = await call(teamSubmit, 'POST', '/api/team/submit', 'bob', {
    challengeId: 'kernel-escape',
    flag: 'DDC{nope}',
  });
  assert.equal(wrong.body.correct, false);

  const ok = await call(teamSubmit, 'POST', '/api/team/submit', 'bob', {
    challengeId: 'kernel-escape',
    flag: 'DDC{kernel_owned_2027}',
  });
  assert.equal(ok.body.correct, true);
  assert.equal(ok.body.isFirstBlood, true);
  assert.equal(ok.body.awardedPoints, 950); // 800 + 150 FB

  const hint = await call(teamHint, 'POST', '/api/team/hint', 'bob', {
    challengeId: 'kernel-escape',
    hintId: 'h1',
  });
  assert.equal(hint.body.cost, 80);
  assert.equal(hint.body.newScore, 870);
  assert.equal(hint.body.content, 'Spray msg_msg.');

  const sb = await call(scoreboardApi, 'GET', '/api/scoreboard');
  assert.equal(sb.body.rankings[0].name, 'Byte Busters');
  assert.equal(sb.body.rankings[0].score, 870);
});

await check('combined arena agrees with legacy views and reuses unchanged team progress', async () => {
  const combined = await call(teamState, 'GET', '/api/team/state', 'bob');
  assert.equal(combined.status, 200);
  const me = await call(teamMe, 'GET', '/api/team/me', 'bob');
  const challenges = await call(teamChallenges, 'GET', '/api/team/challenges', 'bob');
  assert.deepEqual(combined.body.me.solvedIds, me.body.solvedIds);
  assert.equal(combined.body.me.team.score, me.body.team.score);
  assert.deepEqual(combined.body.arena.challenges, challenges.body.challenges);
  const original = db.collection;
  let reads = 0;
  db.collection = function(name) {
    if (name === 'ctfSolves' || name === 'ctfHintUnlocks') reads++;
    return original.call(this, name);
  };
  try {
    assert.equal((await call(teamState, 'GET', '/api/team/state', 'bob')).status, 200);
    assert.equal(reads, 0);
  } finally { db.collection = original; }
  const response = await teamState.GET(new Request('http://localhost/api/team/state', { headers: { authorization: 'Bearer ' + (await token('bob')).idToken } }));
  assert.match(response.headers.get('cache-control'), /no-store/);
  const publicResponse = await scoreboardApi.GET();
  assert.match(publicResponse.headers.get('vercel-cdn-cache-control'), /s-maxage=1/);
});

await check('admin hint edit preserves stable IDs and stage/node routing', async () => {
  const ref = db.collection('ctfChallenges').doc('kernel-escape');
  await ref.update({ hints: [{ id: 'h1', order: 1, label: 'Slab Hint', cost: 80, stage: 2, node: 'lattice' }] });
  const listing = await call(adminChallenges, 'GET', '/api/admin/challenges', 'organiser');
  const hint = listing.body.challenges.find(c => c.id === 'kernel-escape').hints[0];
  assert.equal(hint.stage, 2);
  assert.equal(hint.node, 'lattice');
  await call(adminChallenges, 'PATCH', '/api/admin/challenges', 'organiser', { id: 'kernel-escape', hints: [{ ...hint, label: 'Edited hint' }] });
  const saved = (await ref.get()).data().hints[0];
  assert.equal(saved.id, 'h1');
  assert.equal(saved.stage, 2);
  assert.equal(saved.node, 'lattice');
});

await check('warm scoreboard requests do not reread solve/hint collections', async () => {
  await call(scoreboardApi, 'GET', '/api/scoreboard');
  const original = db.collection;
  let ledgerReads = 0;
  db.collection = function (name) {
    if (name === 'ctfSolves' || name === 'ctfHintUnlocks') ledgerReads++;
    return original.call(this, name);
  };
  try {
    const res = await call(scoreboardApi, 'GET', '/api/scoreboard');
    assert.equal(res.status, 200);
    assert.equal(res.body.rankings[0].firstBloodCount, 1);
    assert.equal(res.body.rankings[0].hintSpend, 80);
    assert.equal(res.body.timeline[0].points.at(-1).score, res.body.rankings[0].score);
    assert.equal(ledgerReads, 0, 'scoreboard still reads historical collections');
  } finally { db.collection = original; }
});

await check('legacy scoreboard rows upgrade without losing score, first blood or history', async () => {
  const alice = await token('alice');
  const ref = db.collection('scoreboard').doc(alice.uid);
  await ref.set({ name: 'Byte Busters', score: 870, solveCount: 1 });
  invalidateScoreboard(db);
  const board = await call(scoreboardApi, 'GET', '/api/scoreboard');
  assert.equal(board.status, 200);
  assert.equal(board.body.rankings[0].score, 870);
  assert.equal(board.body.rankings[0].firstBloodCount, 1);
  assert.equal(board.body.rankings[0].domainSolves.pwn, 1);
  assert.equal(board.body.timeline[0].points.at(-1).score, 870);
  assert.equal((await ref.get()).data().schemaVersion, 1);
});

await check('free hints refresh progress immediately and cached hints stay within their team', async () => {
  const listing = await call(adminChallenges, 'GET', '/api/admin/challenges', 'organiser');
  const challenge = listing.body.challenges.find(c => c.id === 'kernel-escape');
  await call(adminChallenges, 'PATCH', '/api/admin/challenges', 'organiser', { id: challenge.id, hints: [...challenge.hints, { id: 'free', label: 'Clarification', cost: 0, content: 'Public clarification.' }] });
  await call(teamState, 'GET', '/api/team/state', 'bob');
  const hint = await call(teamHint, 'POST', '/api/team/hint', 'bob', { challengeId: challenge.id, hintId: 'free' });
  assert.equal(hint.status, 200);
  const updated = await call(teamState, 'GET', '/api/team/state', 'bob');
  assert.ok(updated.body.me.unlockedHints.some(h => h.hintId === 'free'));
  const other = await call(adminTeams, 'POST', '/api/admin/teams', 'organiser', { action: 'create', name: 'Other Team', memberEmails: ['charlie@example.com'] });
  assert.equal(other.status, 201);
  const separate = await call(teamState, 'GET', '/api/team/state', 'charlie');
  assert.equal(separate.status, 200);
  assert.equal(separate.body.me.unlockedHints.length, 0);
  assert.notEqual(separate.body.me.team.id, updated.body.me.team.id);
  // Remove only this fixture team so existing scoreboard/ban assertions remain exact.
  await call(adminTeams, 'DELETE', '/api/admin/teams', 'organiser', { teamId: other.body.id });
});

await check('invalid event numbers and manual scores are rejected without changing state', async () => {
  const before = await call(adminEvent, 'GET', '/api/admin/event', 'organiser');
  const bad = await call(adminEvent, 'POST', '/api/admin/event', 'organiser', { action: 'update_config', durationMinutes: 'invalid' });
  assert.equal(bad.status, 400);
  const after = await call(adminEvent, 'GET', '/api/admin/event', 'organiser');
  assert.equal(after.body.event.durationMinutes, before.body.event.durationMinutes);
  const alice = await token('alice');
  assert.equal((await call(adminTeams, 'PATCH', '/api/admin/teams', 'organiser', { teamId: alice.uid, scoreDelta: 'invalid' })).status, 400);
  assert.equal((await db.collection('teams').doc(alice.uid).get()).data().score, 870);
});

await check('pause locks the arena, submissions and hints; resume restores play', async () => {
  assert.equal((await call(adminEvent, 'POST', '/api/admin/event', 'organiser', { action: 'pause' })).status, 200);
  assert.equal((await call(teamState, 'GET', '/api/team/state', 'bob')).body.arena.locked, true);
  assert.equal((await call(teamSubmit, 'POST', '/api/team/submit', 'bob', { challengeId: 'kernel-escape', flag: 'DDC{kernel_owned_2027}' })).status, 403);
  assert.equal((await call(teamHint, 'POST', '/api/team/hint', 'bob', { challengeId: 'kernel-escape', hintId: 'h1' })).status, 403);
  assert.equal((await call(adminEvent, 'POST', '/api/admin/event', 'organiser', { action: 'resume' })).status, 200);
  assert.equal((await call(teamState, 'GET', '/api/team/state', 'bob')).body.arena.locked, false);
});

await check('freeze holds public scores and history until explicitly unfrozen', async () => {
  const alice = await token('alice');
  await call(adminEvent, 'POST', '/api/admin/event', 'organiser', { action: 'update_config', scoreboardFrozen: true });
  const before = await call(scoreboardApi, 'GET', '/api/scoreboard');
  await call(adminTeams, 'PATCH', '/api/admin/teams', 'organiser', { teamId: alice.uid, scoreDelta: 25 });
  const frozen = await call(scoreboardApi, 'GET', '/api/scoreboard');
  assert.equal(frozen.body.frozen, true);
  assert.deepEqual(frozen.body.rankings, before.body.rankings);
  assert.deepEqual(frozen.body.timeline, before.body.timeline);
  await call(adminEvent, 'POST', '/api/admin/event', 'organiser', { action: 'update_config', scoreboardFrozen: false });
  const after = await call(scoreboardApi, 'GET', '/api/scoreboard');
  assert.equal(after.body.rankings[0].score, before.body.rankings[0].score + 25);
});

await check('concurrent duplicate solves and hint unlocks award or charge exactly once', async () => {
  const alice = await token('alice');
  const created = await call(adminChallenges, 'POST', '/api/admin/challenges', 'organiser', {
    title: 'Race Condition', slug: 'race-condition', domain: 'web', difficulty: 'easy',
    flag: 'DDC{only_once}', hints: [{ id: 'r1', label: 'Race Hint', cost: 10, content: 'Lock it.' }],
  });
  assert.equal(created.status, 201);
  const teamRef = db.collection('teams').doc(alice.uid);
  const start = (await teamRef.get()).data();

  const hints = await Promise.all(Array.from({ length: 5 }, () =>
    call(teamHint, 'POST', '/api/team/hint', 'bob', { challengeId: 'race-condition', hintId: 'r1' })));
  assert.equal(hints.filter(r => r.status === 200 && !r.body.alreadyUnlocked).length, 1);
  const unlocks = await db.collection('ctfHintUnlocks').where('teamId', '==', alice.uid).where('challengeId', '==', 'race-condition').get();
  assert.equal(unlocks.size, 1);

  const solves = await Promise.all(Array.from({ length: 5 }, () =>
    call(teamSubmit, 'POST', '/api/team/submit', 'bob', { challengeId: 'race-condition', flag: 'DDC{only_once}' })));
  const awarded = solves.filter(r => r.status === 200 && r.body.correct && !r.body.alreadySolved);
  assert.equal(awarded.length, 1);
  const end = (await teamRef.get()).data();
  assert.equal(end.solveCount, start.solveCount + 1);
  assert.equal(end.score, start.score - 10 + awarded[0].body.awardedPoints);
  const sb = await call(scoreboardApi, 'GET', '/api/scoreboard');
  assert.equal(sb.body.rankings.find(r => r.id === alice.uid).score, end.score);
});

await check('a scoreboard frozen before snapshots existed still serves standings', async () => {
  await db.collection('ctfConfig').doc('event').set({ scoreboardFrozen: true, scoreboardSnapshotId: null }, { merge: true });
  invalidateScoreboard(db);
  const sb = await call(scoreboardApi, 'GET', '/api/scoreboard');
  assert.equal(sb.status, 200);
  assert.equal(sb.body.frozen, true);
  assert.ok(sb.body.rankings.length > 0);
  await call(adminEvent, 'POST', '/api/admin/event', 'organiser', { action: 'update_config', scoreboardFrozen: false });
});

await check('admin ban removes team from scoreboard & blocks submissions', async () => {
  // Clean up even when the preceding freeze regression fails on the baseline.
  await call(adminEvent, 'POST', '/api/admin/event', 'organiser', { action: 'update_config', scoreboardFrozen: false });
  const alice = await token('alice');
  const banned = await call(adminTeams, 'PATCH', '/api/admin/teams', 'organiser', {
    teamId: alice.uid,
    banned: true,
    banReason: 'Flag sharing',
  });
  assert.equal(banned.status, 200);

  const sb = await call(scoreboardApi, 'GET', '/api/scoreboard');
  assert.equal(sb.body.rankings.length, 0);

  const blocked = await call(teamSubmit, 'POST', '/api/team/submit', 'bob', {
    challengeId: 'kernel-escape',
    flag: 'DDC{kernel_owned_2027}',
  });
  assert.equal(blocked.status, 403);
  assert.equal((await call(teamState, 'GET', '/api/team/state', 'bob')).status, 403);
});

await check('admin remove erases all CTF data for a team but keeps other teams and the registration', async () => {
  const alice = await token('alice');
  const add = (col, data) => db.collection(col).add(data);
  await add('ctfAntiCheatAlerts', { suspectTeamId: alice.uid, victimTeamId: 'other' });
  await add('ctfAntiCheatAlerts', { suspectTeamId: 'other', victimTeamId: alice.uid });
  await db.collection('teams').doc('other').set({ name: 'Other', memberEmails: [], score: 800, solveCount: 1 });
  await db.collection('ctfSolves').doc('other_kernel-escape').set({ teamId: 'other', challengeId: 'kernel-escape' });
  await db.collection('ctfChallenges').doc('kernel-escape').update({ solveCount: 2 });

  const path = `/api/admin/teams?id=${alice.uid}`;
  assert.equal((await call(adminTeams, 'DELETE', path, 'bob')).status, 403);
  const count = async (col) => (await db.collection(col).where('teamId', '==', alice.uid).get()).size;
  const expected = {
    solves: await count('ctfSolves'),
    hintUnlocks: await count('ctfHintUnlocks'),
    submissions: await count('ctfSubmissions'),
    alerts: 1,
  };
  assert.ok(expected.solves && expected.hintUnlocks && expected.submissions);
  const res = await call(adminTeams, 'DELETE', path, 'organiser');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.removed, expected);

  for (const col of ['ctfSolves', 'ctfHintUnlocks', 'ctfSubmissions']) {
    assert.equal((await db.collection(col).where('teamId', '==', alice.uid).get()).size, 0, col);
  }
  assert.equal((await db.collection('teams').doc(alice.uid).get()).exists, false);
  assert.equal((await db.collection('scoreboard').doc(alice.uid).get()).exists, false);

  const chal = (await db.collection('ctfChallenges').doc('kernel-escape').get()).data();
  assert.equal(chal.solveCount, 1);
  assert.equal(chal.firstBloodTeamId, null);

  assert.equal((await db.collection('teams').doc('other').get()).exists, true);
  assert.equal((await db.collection('ctfSolves').doc('other_kernel-escape').get()).exists, true);
  assert.equal((await db.collection('ctfAntiCheatAlerts').where('suspectTeamId', '==', 'other').get()).size, 1);
  assert.equal((await db.collection('registrations').doc(alice.uid).get()).exists, true);
  assert.equal((await call(adminTeams, 'DELETE', path, 'organiser')).status, 404);
});

await check('removing an admin play-test team leaves public solve counts alone', async () => {
  await db.collection('teams').doc('admin_x').set({ name: 'X', isAdminTeam: true });
  await db.collection('ctfSolves').doc('admin_x_kernel-escape').set({
    teamId: 'admin_x', challengeId: 'kernel-escape', isAdminTeam: true,
  });
  const res = await call(adminTeams, 'DELETE', '/api/admin/teams?id=admin_x', 'organiser');
  assert.equal(res.body.removed.solves, 1);
  assert.equal((await db.collection('ctfChallenges').doc('kernel-escape').get()).data().solveCount, 1);
});

await check('a removed team that is still registered rejoins fresh with 0 points', async () => {
  const me = await call(teamMe, 'GET', '/api/team/me', 'bob');
  assert.equal(me.body.team.name, 'Byte Busters');
  assert.equal(me.body.team.score, 0);
  assert.equal(me.body.team.banned, false);
});

console.log(`\n${passed} checks passed, ${failed} failed.`);
process.exit(failed ? 1 : 0);
