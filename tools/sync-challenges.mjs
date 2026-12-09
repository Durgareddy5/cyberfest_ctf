/**
 * CyberFest 2027 CTF — Challenge Sync Pipeline (`npm run sync:challenges`).
 *
 * Scans `challenges/<dir>/challenge.json`, publishes distributable `dist/` artifacts
 * into `downloads/<slug>/` with computed SHA-256 checksums, and upserts:
 *  - Public metadata -> `ctfChallenges/{slug}` (preserves existing live solveCount/firstBlood)
 *  - Server-only secrets -> `ctfSecrets/{slug}` (dynamic HMAC prefix OR static flagHash + hintsContent)
 *
 * Flags:
 *  --emulators   Sync into local demo-cyberfest-2027 emulator (127.0.0.1:8180)
 *  --dry-run     Validate & stage downloads without writing to Firestore
 *  --only <slug> Sync a single challenge slug
 */
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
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
const DRY_RUN = args.includes('--dry-run');
const onlyIdx = args.indexOf('--only');
const ONLY_SLUG = onlyIdx >= 0 ? args[onlyIdx + 1] : null;

if (USE_EMU) {
  process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8180';
  process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9199';
  process.env.GCLOUD_PROJECT = 'demo-cyberfest-2027';
}

const { getDb, FieldValue } = await import('../lib/firebase-admin.js');
const { DOMAIN_MAP, DIFFICULTIES, hashFlag, validateFlagFormat } = await import('../lib/scoring.js');

const CHALLENGES_DIR = path.join(ROOT_DIR, 'challenges');
const DOWNLOADS_DIR = path.join(ROOT_DIR, 'downloads');

async function sha256File(filePath) {
  const buf = await fs.readFile(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

async function discoverChallenges() {
  if (!fsSync.existsSync(CHALLENGES_DIR)) return [];
  const entries = await fs.readdir(CHALLENGES_DIR, { withFileTypes: true });
  const list = [];
  for (const ent of entries) {
    if (!ent.isDirectory()) continue;
    const manifestPath = path.join(CHALLENGES_DIR, ent.name, 'challenge.json');
    if (!fsSync.existsSync(manifestPath)) continue;
    const raw = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
    if (ONLY_SLUG && raw.slug !== ONLY_SLUG) continue;
    list.push({ dir: path.join(CHALLENGES_DIR, ent.name), dirName: ent.name, manifest: raw });
  }
  return list.sort((a, b) => Number(a.manifest.order ?? 999) - Number(b.manifest.order ?? 999));
}

const items = await discoverChallenges();
if (!items.length) {
  console.log('No challenges found in challenges/*/challenge.json.');
  process.exit(0);
}

const db = DRY_RUN ? null : getDb();

console.log(
  `\n  🔄 Syncing ${items.length} challenge(s) -> ${
    DRY_RUN ? 'DRY RUN (no DB writes)' : USE_EMU ? 'LOCAL EMULATOR (demo-cyberfest-2027)' : `LIVE FIRESTORE (${process.env.FIREBASE_PROJECT_ID})`
  }\n`
);

for (const { dir, manifest } of items) {
  const slug = String(manifest.slug || '').trim();
  if (!slug) throw new Error(`Missing slug in ${dir}/challenge.json`);
  if (!DOMAIN_MAP[manifest.domain]) throw new Error(`Invalid domain "${manifest.domain}" in ${slug}`);
  if (!DIFFICULTIES[manifest.difficulty]) throw new Error(`Invalid difficulty "${manifest.difficulty}" in ${slug}`);

  const portalDir = path.join(ROOT_DIR, 'c', slug);
  if (fsSync.existsSync(portalDir) && String(manifest.connectionInfo || '').trim() !== `/c/${slug}`) {
    throw new Error(
      `Modular portal directory c/${slug}/ exists, so ${slug}/challenge.json MUST set "connectionInfo": "/c/${slug}"`
    );
  }

  const tier = DIFFICULTIES[manifest.difficulty];
  const flagMode = manifest.flagMode === 'dynamic_team' ? 'dynamic_team' : 'static';

  if (flagMode === 'static' && !validateFlagFormat(manifest.flag)) {
    throw new Error(`Invalid static flag format in ${slug} (must match DDC{...})`);
  }

  // Stage distributable files from challenges/<dir>/dist/* -> downloads/<slug>/*
  const stagedAttachments = [];
  const distDir = path.join(dir, 'dist');
  const requestedFiles = Array.isArray(manifest.distFiles) ? manifest.distFiles : [];
  if (requestedFiles.length && fsSync.existsSync(distDir)) {
    const targetDir = path.join(DOWNLOADS_DIR, slug);
    await fs.mkdir(targetDir, { recursive: true });
    for (const fileName of requestedFiles) {
      const src = path.join(distDir, fileName);
      if (!fsSync.existsSync(src)) {
        throw new Error(`Missing dist file ${src} declared in ${slug}/challenge.json`);
      }
      const dest = path.join(targetDir, fileName);
      await fs.copyFile(src, dest);
      const digest = await sha256File(dest);
      stagedAttachments.push({
        name: fileName,
        url: `/downloads/${slug}/${fileName}`,
        sha256: digest,
      });
    }
  }

  const publicHints = [];
  const hintsContent = {};
  (Array.isArray(manifest.hints) ? manifest.hints : []).forEach((h, idx) => {
    const id = String(h.id || `h${idx + 1}`);
    publicHints.push({
      id,
      order: Number(h.order ?? idx + 1),
      stage: h.stage !== undefined ? Number(h.stage) : null,
      node: h.node ? String(h.node) : null,
      label: String(h.label || `Hint ${idx + 1}`),
      cost: Math.max(0, Number(h.cost || 0)),
    });
    hintsContent[id] = String(h.content || '');
  });

  const publicDoc = {
    slug,
    title: String(manifest.title),
    domain: manifest.domain,
    difficulty: manifest.difficulty,
    estimatedMinutes: Number(manifest.estimatedMinutes ?? tier.estimatedMinutes),
    basePoints: Number(manifest.basePoints ?? tier.defaultPoints),
    firstBloodBonus: Number(manifest.firstBloodBonus ?? tier.defaultFirstBloodBonus),
    description: String(manifest.description || ''),
    author: String(manifest.author || 'Digital Defence Club'),
    tags: Array.isArray(manifest.tags) ? manifest.tags : [],
    attachments: stagedAttachments,
    connectionInfo: String(manifest.connectionInfo || ''),
    hints: publicHints,
    flagMode,
    isActive: manifest.isActive !== undefined ? Boolean(manifest.isActive) : true,
    order: Number(manifest.order ?? 100),
    updatedAt: DRY_RUN ? Date.now() : FieldValue.serverTimestamp(),
  };

  const secretDoc =
    flagMode === 'dynamic_team'
      ? {
          flagMode: 'dynamic_team',
          flagBodyPrefix: String(manifest.flagBodyPrefix || slug.replace(/-/g, '_')),
          hintsContent,
          updatedAt: DRY_RUN ? Date.now() : FieldValue.serverTimestamp(),
        }
      : {
          flagMode: 'static',
          flagHash: hashFlag(manifest.flag, Boolean(manifest.caseInsensitive)),
          caseInsensitive: Boolean(manifest.caseInsensitive),
          hintsContent,
          updatedAt: DRY_RUN ? Date.now() : FieldValue.serverTimestamp(),
        };

  if (!DRY_RUN) {
    const chalRef = db.collection('ctfChallenges').doc(slug);
    const existing = await chalRef.get();
    if (!existing.exists) {
      publicDoc.solveCount = 0;
      publicDoc.firstBloodTeamId = null;
      publicDoc.firstBloodTeamName = null;
      publicDoc.firstBloodAt = null;
      publicDoc.createdAt = FieldValue.serverTimestamp();
    }
    await Promise.all([
      chalRef.set(publicDoc, { merge: true }),
      db.collection('ctfSecrets').doc(slug).set(secretDoc, { merge: true }),
    ]);
  }

  console.log(
    `  ✓ [${String(publicDoc.order).padStart(2, '0')}] ${slug} (${publicDoc.domain.toUpperCase()} · ${publicDoc.difficulty.toUpperCase()} · ${flagMode} · ${stagedAttachments.length} attachment(s))`
  );
}

console.log('\n  Done.\n');
