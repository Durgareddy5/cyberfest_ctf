/**
 * CyberFest 2027 CTF — Idempotent Firestore Difficulty Tier Migration
 *   Old -> New (word labels only; points & timings unchanged):
 *     hard (300 pts)      -> easy   (300 pts)
 *     very_hard (500 pts) -> medium (500 pts)
 *     intense (800 pts)   -> hard   (800 pts)
 *
 * Safe to run multiple times (idempotent via basePoints / key checks).
 * Usage:
 *   node tools/migrate-tiers.mjs              (live Firestore via .env)
 *   node tools/migrate-tiers.mjs --emulators  (local emulator 127.0.0.1:8180)
 */
import fsSync from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

for (const file of ['.env.local', '.env']) {
  const fp = path.join(ROOT_DIR, file);
  if (fsSync.existsSync(fp)) process.loadEnvFile(fp);
}

const args = process.argv.slice(2);
const USE_EMU = args.includes('--emulators') || args.includes('--emu');
if (USE_EMU) {
  process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8180';
  process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9199';
  process.env.GCLOUD_PROJECT = 'demo-cyberfest-2027';
}

const { getDb, FieldValue } = await import('../lib/firebase-admin.js');
const { normalizeEventConfig } = await import('../lib/scoring.js');

const db = getDb();

function mapLegacyDifficulty(diff, basePoints) {
  const d = String(diff || '').trim().toLowerCase();
  if (d === 'very_hard') return 'medium';
  if (d === 'intense') return 'hard';
  if (d === 'hard' && Number(basePoints || 0) < 600) return 'easy';
  return d || 'easy';
}

console.log(
  `\n  🔄 Migrating Firestore difficulty tiers -> ${
    USE_EMU ? 'LOCAL EMULATOR (demo-cyberfest-2027)' : `LIVE FIRESTORE (${process.env.FIREBASE_PROJECT_ID})`
  }\n`
);

// 1. Migrate ctfConfig/event scoring keys -> { easy, medium, hard }
const evRef = db.collection('ctfConfig').doc('event');
const evSnap = await evRef.get();
if (evSnap.exists) {
  const raw = evSnap.data() || {};
  const norm = normalizeEventConfig(raw);
  const rawSc = raw.scoring || {};
  const needsUpdate = !rawSc.easy || !rawSc.medium || 'very_hard' in rawSc || 'intense' in rawSc;
  if (needsUpdate) {
    await evRef.update({
      scoring: norm.scoring,
      updatedAt: FieldValue.serverTimestamp(),
    });
    console.log('  ✓ ctfConfig/event scoring migrated -> { easy, medium, hard }');
  } else {
    console.log('  · ctfConfig/event already migrated');
  }
} else {
  console.log('  · ctfConfig/event does not exist yet (defaults already use easy/medium/hard)');
}

// 2. Migrate ctfChallenges docs
const chalSnap = await db.collection('ctfChallenges').get();
let chalMigrated = 0;
for (const doc of chalSnap.docs) {
  const data = doc.data() || {};
  const nextDiff = mapLegacyDifficulty(data.difficulty, data.basePoints);
  if (nextDiff !== data.difficulty) {
    await doc.ref.update({
      difficulty: nextDiff,
      updatedAt: FieldValue.serverTimestamp(),
    });
    chalMigrated += 1;
    console.log(`  ✓ ctfChallenges/${doc.id}: ${data.difficulty} -> ${nextDiff}`);
  }
}
console.log(`  ✓ ctfChallenges checked: ${chalSnap.size} total, ${chalMigrated} updated`);

// 3. Migrate ctfSolves docs
const solvesSnap = await db.collection('ctfSolves').get();
let solvesMigrated = 0;
for (const doc of solvesSnap.docs) {
  const data = doc.data() || {};
  const nextDiff = mapLegacyDifficulty(data.difficulty, data.basePoints);
  if (nextDiff !== data.difficulty) {
    await doc.ref.update({ difficulty: nextDiff });
    solvesMigrated += 1;
  }
}
console.log(`  ✓ ctfSolves checked: ${solvesSnap.size} total, ${solvesMigrated} updated\n`);
