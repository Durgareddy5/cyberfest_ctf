/**
 * Local Firebase Emulator Seed Script (STRICTLY EMULATOR-ONLY — demo-cyberfest-2027).
 * Uses exact cyberfest.in emulator ports (Firestore 8180, Auth 9199) and exact schema
 * (`teamMembers/{sha256(email)}`, `registrations/{leaderUid}`, `teams`, `scoreboard`).
 */
import { createHash } from 'node:crypto';
import fsSync from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

for (const file of ['.env.local', '.env']) {
  const fp = path.join(ROOT_DIR, file);
  if (fsSync.existsSync(fp)) process.loadEnvFile(fp);
}

// Hard-bind strictly to local demo-* emulators (never live production!)
const PROJECT = 'demo-cyberfest-2027';
Object.assign(process.env, {
  FIRESTORE_EMULATOR_HOST: '127.0.0.1:8180',
  FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9199',
  GCLOUD_PROJECT: PROJECT,
});

const sha256 = (val) => createHash('sha256').update(val.trim().toLowerCase()).digest('hex');

const { getAdminAuth, getDb, FieldValue } = await import('../lib/firebase-admin.js');
const { hashFlag, DEFAULT_EVENT_CONFIG } = await import('../lib/scoring.js');
const { getAdminEmailSet } = await import('../lib/auth.js');

const auth = getAdminAuth();
const db = getDb();

async function ensureAuthUser({ uid, email, displayName }) {
  try {
    return await auth.getUserByEmail(email);
  } catch {
    return await auth.createUser({
      uid,
      email,
      displayName,
      emailVerified: true,
    });
  }
}

const adminEmails = [...getAdminEmailSet()];
const primaryAdminEmail = adminEmails[0] || 'admin@cbit.ac.in';

const [adminUser, p1, p2, p3] = await Promise.all([
  ensureAuthUser({ uid: 'emu-admin-01', email: primaryAdminEmail, displayName: 'DDC Admin' }),
  ensureAuthUser({ uid: 'emu-player-cbit', email: 'player1@cbit.ac.in', displayName: 'Arjun (CBIT)' }),
  ensureAuthUser({ uid: 'emu-player-iitb', email: 'player2@iitb.ac.in', displayName: 'Meera (IITB)' }),
  ensureAuthUser({ uid: 'emu-player-iiith', email: 'player3@iiith.ac.in', displayName: 'Rohan (IIITH)' }),
]);

// 1. Seed `registrations/{leaderUid}` matching exact cyberfest.in fields
await db.collection('registrations').doc(p1.uid).set({
  amount: 1000,
  createdAt: FieldValue.serverTimestamp(),
  leaderUid: p1.uid,
  memberEmails: ['player1@cbit.ac.in', 'teammate2@cbit.ac.in'],
  members: [
    { name: 'Arjun', email: 'player1@cbit.ac.in', institution: 'CBIT Hyderabad', department: 'CSE', degree: 'B.E.', degreeOther: '', phone: '9876543210', year: '3' },
    { name: 'Sneha', email: 'teammate2@cbit.ac.in', institution: 'CBIT Hyderabad', department: 'CSE', degree: 'B.E.', degreeOther: '', phone: '9876543211', year: '3' },
  ],
  reference: 'CF27-EMU0000000000001',
  status: 'confirmed',
  teamName: 'ZeroDay_Falcon',
  teamSize: 2,
  track: 'ctf',
});

await db.collection('registrations').doc(p2.uid).set({
  amount: 500,
  createdAt: FieldValue.serverTimestamp(),
  leaderUid: p2.uid,
  memberEmails: ['player2@iitb.ac.in'],
  members: [
    { name: 'Meera', email: 'player2@iitb.ac.in', institution: 'IIT Bombay', department: 'CSE', degree: 'B.Tech', degreeOther: '', phone: '9876543212', year: '4' },
  ],
  reference: 'CF27-EMU0000000000002',
  status: 'confirmed',
  teamName: 'IITB_NullSet',
  teamSize: 1,
  track: 'ctf',
});

// Intentionally leave p3 unsynced in `teams` so you can test Admin "Sync from registrations"
await db.collection('registrations').doc(p3.uid).set({
  amount: 500,
  createdAt: FieldValue.serverTimestamp(),
  leaderUid: p3.uid,
  memberEmails: ['player3@iiith.ac.in'],
  members: [
    { name: 'Rohan', email: 'player3@iiith.ac.in', institution: 'IIIT Hyderabad', department: 'CSE', degree: 'B.Tech', degreeOther: '', phone: '9876543213', year: '3' },
  ],
  reference: 'CF27-EMU0000000000003',
  status: 'confirmed',
  teamName: 'IIITH_PwnStars',
  teamSize: 1,
  track: 'ctf',
});

// 2. Seed `teamMembers/{sha256(email)}` matching exact cyberfest.in api/_team.js key!
for (const [email, regId] of [
  ['player1@cbit.ac.in', p1.uid],
  ['teammate2@cbit.ac.in', p1.uid],
  ['player2@iitb.ac.in', p2.uid],
  ['player3@iiith.ac.in', p3.uid],
]) {
  await db.collection('teamMembers').doc(sha256(email)).set({
    owner: regId,
    registrationId: regId,
    status: 'registered',
    track: 'ctf',
  });
}

// 3. Seed `teams` & `scoreboard` for first 2 teams
await db.collection('teams').doc(p1.uid).set({
  name: 'ZeroDay_Falcon',
  institution: 'CBIT Hyderabad',
  memberEmails: ['player1@cbit.ac.in', 'teammate2@cbit.ac.in'],
  score: 0,
  solveCount: 0,
  hintSpend: 0,
  lastSolveAt: null,
  banned: false,
  registrationId: p1.uid,
  createdAt: FieldValue.serverTimestamp(),
});
await db.collection('scoreboard').doc(p1.uid).set({
  name: 'ZeroDay_Falcon',
  score: 0,
  solveCount: 0,
  lastSolveAt: null,
});

await db.collection('teams').doc(p2.uid).set({
  name: 'IITB_NullSet',
  institution: 'IIT Bombay',
  memberEmails: ['player2@iitb.ac.in'],
  score: 0,
  solveCount: 0,
  hintSpend: 0,
  lastSolveAt: null,
  banned: false,
  registrationId: p2.uid,
  createdAt: FieldValue.serverTimestamp(),
});
await db.collection('scoreboard').doc(p2.uid).set({
  name: 'IITB_NullSet',
  score: 0,
  solveCount: 0,
  lastSolveAt: null,
});

// 4. Seed Live Event Clock
const nowMs = Date.now();
await db.collection('ctfConfig').doc('event').set({
  ...DEFAULT_EVENT_CONFIG,
  status: 'live',
  startTimeMs: nowMs,
  endTimeMs: nowMs + 1050 * 60 * 1000,
  updatedBy: adminUser.email,
  updatedAt: FieldValue.serverTimestamp(),
});

// 5. Seed 2 Local Test Challenges + Secrets
const testChallenges = [
  {
    id: 'emu-web-sanity',
    title: 'Emulator Sanity: Ghost Proxy',
    domain: 'web',
    difficulty: 'hard',
    estimatedMinutes: 30,
    basePoints: 300,
    firstBloodBonus: 50,
    description: 'Local emulator test challenge.\n\nSubmit **`DDC{emu_web_verified}`** to test atomic scoring, First Blood bonus, and live scoreboard updates.',
    connectionInfo: 'http://127.0.0.1:8081',
    tags: ['Emulator', 'HTTP/2', 'Web'],
    flag: 'DDC{emu_web_verified}',
    hints: [
      { id: 'h1', order: 1, label: 'Hint 1 · Test Penalty', cost: 40, content: 'Confirms immediate -40 pt hint penalty in teams.hintSpend!' },
    ],
  },
  {
    id: 'emu-pwn-ring0',
    title: 'Emulator Sanity: Ring0 Allocator',
    domain: 'pwn',
    difficulty: 'intense',
    estimatedMinutes: 90,
    basePoints: 800,
    firstBloodBonus: 150,
    description: 'Local emulator Intense-tier test challenge.\n\nSubmit **`DDC{emu_ring0_first_blood}`** to test Intense scoring (+800 pts +150 First Blood).',
    connectionInfo: 'nc 127.0.0.1 9999',
    tags: ['Emulator', 'Kernel', 'Pwn'],
    flag: 'DDC{emu_ring0_first_blood}',
    hints: [
      { id: 'h1', order: 1, label: 'Hint 1 · Slab Layout', cost: 80, content: 'Spray msg_msg structs before triggering the UAF.' },
    ],
  },
];

for (const [idx, c] of testChallenges.entries()) {
  const publicHints = c.hints.map(({ id, order, label, cost }) => ({ id, order, label, cost }));
  const hintsContent = Object.fromEntries(c.hints.map((h) => [h.id, h.content]));

  await db.collection('ctfChallenges').doc(c.id).set({
    slug: c.id,
    title: c.title,
    domain: c.domain,
    difficulty: c.difficulty,
    estimatedMinutes: c.estimatedMinutes,
    basePoints: c.basePoints,
    firstBloodBonus: c.firstBloodBonus,
    description: c.description,
    author: 'DDC Emulator Seed',
    tags: c.tags,
    attachments: [],
    connectionInfo: c.connectionInfo,
    hints: publicHints,
    isActive: true,
    solveCount: 0,
    firstBloodTeamId: null,
    firstBloodTeamName: null,
    firstBloodAt: null,
    order: idx + 1,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  await db.collection('ctfSecrets').doc(c.id).set({
    flagHash: hashFlag(c.flag, false),
    caseInsensitive: false,
    hintsContent,
    updatedBy: adminUser.email,
    updatedAt: FieldValue.serverTimestamp(),
  });
}

await db.collection('ctfAnnouncements').doc('emu-welcome-ann').set({
  title: 'LOCAL EMULATOR READY',
  message: 'Auth (9199) & Firestore (8180) Emulators seeded! Log in as player1@cbit.ac.in or admin.',
  severity: 'info',
  pinned: true,
  createdBy: adminUser.email,
  createdAt: FieldValue.serverTimestamp(),
});

console.log('  ✅ Local Emulators seeded cleanly!');
console.log(`     Admin email:  ${primaryAdminEmail}`);
console.log('     Players:      player1@cbit.ac.in, player2@iitb.ac.in, player3@iiith.ac.in');
console.log('     Test Flags:   DDC{emu_web_verified}  |  DDC{emu_ring0_first_blood}');
