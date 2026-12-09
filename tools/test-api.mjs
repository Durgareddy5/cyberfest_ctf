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
const scoreboardApi = await import('../api/scoreboard.js');
const adminEvent = await import('../lib/handlers/admin/event.js');
const adminTeams = await import('../lib/handlers/admin/teams.js');
const adminChallenges = await import('../lib/handlers/admin/challenges.js');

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
async function check(title, fn) {
  await fn();
  passed += 1;
  console.log('  ✓', title);
}

console.log('CyberFest 2027 CTF API Tests');

await check('signed-out calls to team and admin endpoints are rejected (401)', async () => {
  assert.equal((await call(teamMe, 'GET', '/api/team/me')).status, 401);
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

await check('admin ban removes team from scoreboard & blocks submissions', async () => {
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
});

console.log(`\n${passed} checks passed.`);
process.exit(0);
