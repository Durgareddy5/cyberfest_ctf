import { getDb, FieldValue } from '../../firebase-admin.js';
import { requireAdmin, handleApiError } from '../../auth.js';
import {
  DOMAIN_MAP,
  DIFFICULTIES,
  normalizeEventConfig,
  getChallengeTierDefaults,
  validateFlagFormat,
  hashFlag,
} from '../../scoring.js';
import { logAdminAction } from '../../audit.js';
import { invalidateChallengeMetadata } from '../../arena-data.js';
import { json, errorResponse, readJsonBody, handleOptions, serializeTimestamp } from '../../http.js';

export function OPTIONS() {
  return handleOptions();
}

function slugify(str) {
  return String(str || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function splitHints(rawHints) {
  const publicHints = [];
  const hintsContent = {};
  if (!Array.isArray(rawHints)) return { publicHints, hintsContent };

  rawHints.forEach((h, idx) => {
    const id = String(h.id || `h${idx + 1}`).trim();
    const cost = Math.max(0, Number(h.cost || 0));
    const label = String(h.label || `Hint ${idx + 1}`).trim();
    const content = String(h.content || '').trim();
    publicHints.push({ id, order: idx + 1, label, cost,
      stage: h.stage === undefined || h.stage === null ? null : Number(h.stage),
      node: h.node ? String(h.node).trim() : null,
    });
    hintsContent[id] = content;
  });

  return { publicHints, hintsContent };
}

export async function GET(request) {
  try {
    await requireAdmin(request);
    const db = getDb();

    const [chalSnap, secretSnap] = await Promise.all([
      db.collection('ctfChallenges').get(),
      db.collection('ctfSecrets').get(),
    ]);

    const secretMap = new Map();
    for (const doc of secretSnap.docs) {
      secretMap.set(doc.id, doc.data());
    }

    const challenges = chalSnap.docs
      .map((doc) => {
        const c = doc.data();
        const sec = secretMap.get(doc.id) || {};
        const hintsContent = sec.hintsContent || {};
        const hints = (Array.isArray(c.hints) ? c.hints : []).map((h, i) => {
          const hid = h.id || `h${i + 1}`;
          return {
            id: hid,
            order: Number(h.order ?? i + 1),
            stage: h.stage ?? null,
            node: h.node || null,
            label: h.label || `Hint ${i + 1}`,
            cost: Number(h.cost || 0),
            content: hintsContent[hid] || '',
          };
        });

        return {
          id: doc.id,
          slug: c.slug || doc.id,
          title: c.title || '',
          domain: c.domain || 'web',
          difficulty: c.difficulty || 'easy',
          estimatedMinutes: Number(c.estimatedMinutes || 30),
          basePoints: Number(c.basePoints || 300),
          firstBloodBonus: Number(c.firstBloodBonus || 50),
          description: c.description || '',
          author: c.author || 'Digital Defence Club',
          tags: Array.isArray(c.tags) ? c.tags : [],
          attachments: Array.isArray(c.attachments) ? c.attachments : [],
          connectionInfo: c.connectionInfo || '',
          hints,
          isActive: Boolean(c.isActive),
          solveCount: Number(c.solveCount || 0),
          firstBloodTeamName: c.firstBloodTeamName || null,
          order: Number(c.order ?? 999),
          hasFlag: Boolean(sec.flagHash),
          caseInsensitive: Boolean(sec.caseInsensitive),
          updatedAt: serializeTimestamp(c.updatedAt),
        };
      })
      .sort((a, b) => a.order - b.order || a.basePoints - b.basePoints);

    return json({ ok: true, challenges });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request) {
  try {
    const admin = await requireAdmin(request);
    const body = await readJsonBody(request);
    const db = getDb();

    const title = String(body.title || '').trim();
    const domain = String(body.domain || '').trim().toLowerCase();
    const difficulty = String(body.difficulty || 'easy').trim().toLowerCase();
    const flag = String(body.flag || '').trim();

    const flagMode = body.flagMode === 'dynamic_team' ? 'dynamic_team' : 'static';
    const flagBodyPrefix = String(body.flagBodyPrefix || '').trim();

    if (!title) return errorResponse('Challenge title is required.', 400, 'MISSING_TITLE');
    if (!DOMAIN_MAP[domain]) return errorResponse(`Invalid domain: ${domain}`, 400, 'INVALID_DOMAIN');
    if (!DIFFICULTIES[difficulty]) return errorResponse(`Invalid difficulty: ${difficulty}`, 400, 'INVALID_DIFFICULTY');
    if (flagMode === 'static' && !validateFlagFormat(flag)) {
      return errorResponse('Flag is required and must match DDC{...}.', 400, 'INVALID_FLAG_FORMAT');
    }

    const cfgSnap = await db.collection('ctfConfig').doc('event').get();
    const eventConfig = normalizeEventConfig(cfgSnap.exists ? cfgSnap.data() : null);
    const defaults = getChallengeTierDefaults(difficulty, eventConfig);

    const slug = slugify(body.slug || title) || `chal-${Date.now()}`;
    const existing = await db.collection('ctfChallenges').doc(slug).get();
    if (existing.exists) {
      return errorResponse(`A challenge with ID/slug "${slug}" already exists.`, 409, 'DUPLICATE_SLUG');
    }

    const { publicHints, hintsContent } = splitHints(body.hints);
    const caseInsensitive = Boolean(body.caseInsensitive);

    const publicDoc = {
      slug,
      title,
      domain,
      difficulty,
      estimatedMinutes: Number(body.estimatedMinutes ?? defaults.estimatedMinutes),
      basePoints: Math.max(0, Number(body.basePoints ?? defaults.basePoints)),
      firstBloodBonus: Math.max(0, Number(body.firstBloodBonus ?? defaults.firstBloodBonus)),
      description: String(body.description || '').trim(),
      author: String(body.author || 'Digital Defence Club').trim(),
      tags: Array.isArray(body.tags)
        ? body.tags.map((t) => String(t).trim()).filter(Boolean)
        : String(body.tags || '')
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
      attachments: Array.isArray(body.attachments) ? body.attachments : [],
      connectionInfo: String(body.connectionInfo || '').trim(),
      hints: publicHints,
      isActive: body.isActive !== undefined ? Boolean(body.isActive) : true,
      solveCount: 0,
      firstBloodTeamId: null,
      firstBloodTeamName: null,
      firstBloodAt: null,
      order: Number(body.order ?? 100),
      createdBy: admin.email,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    };

    const secretDoc =
      flagMode === 'dynamic_team'
        ? {
            flagMode: 'dynamic_team',
            flagBodyPrefix: flagBodyPrefix || slug.replace(/-/g, '_'),
            hintsContent,
            updatedBy: admin.email,
            updatedAt: FieldValue.serverTimestamp(),
          }
        : {
            flagMode: 'static',
            flagHash: hashFlag(flag, caseInsensitive),
            caseInsensitive,
            hintsContent,
            updatedBy: admin.email,
            updatedAt: FieldValue.serverTimestamp(),
          };

    await Promise.all([
      db.collection('ctfChallenges').doc(slug).set(publicDoc),
      db.collection('ctfSecrets').doc(slug).set(secretDoc),
    ]);

    await logAdminAction(db, admin, 'challenges.create', { id: slug, title, domain, difficulty });
    invalidateChallengeMetadata(db);

    return json({ ok: true, id: slug, challenge: { id: slug, ...publicDoc } }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request) {
  try {
    const admin = await requireAdmin(request);
    const body = await readJsonBody(request);
    const id = String(body.id || '').trim();
    if (!id) return errorResponse('Challenge id is required.', 400, 'MISSING_ID');

    const db = getDb();
    const chalRef = db.collection('ctfChallenges').doc(id);
    const secRef = db.collection('ctfSecrets').doc(id);
    const [chalSnap, secSnap] = await Promise.all([chalRef.get(), secRef.get()]);

    if (!chalSnap.exists) return errorResponse('Challenge not found.', 404, 'CHALLENGE_NOT_FOUND');

    const publicUpdates = { updatedAt: FieldValue.serverTimestamp() };
    const secretUpdates = { updatedAt: FieldValue.serverTimestamp(), updatedBy: admin.email };
    let touchSecret = false;

    if (body.title !== undefined) publicUpdates.title = String(body.title).trim();
    if (body.domain !== undefined) {
      if (!DOMAIN_MAP[body.domain]) return errorResponse('Invalid domain.', 400, 'INVALID_DOMAIN');
      publicUpdates.domain = body.domain;
    }
    if (body.difficulty !== undefined) {
      if (!DIFFICULTIES[body.difficulty]) return errorResponse('Invalid difficulty.', 400, 'INVALID_DIFFICULTY');
      publicUpdates.difficulty = body.difficulty;
    }
    if (body.estimatedMinutes !== undefined) publicUpdates.estimatedMinutes = Number(body.estimatedMinutes);
    if (body.basePoints !== undefined) publicUpdates.basePoints = Math.max(0, Number(body.basePoints));
    if (body.firstBloodBonus !== undefined) publicUpdates.firstBloodBonus = Math.max(0, Number(body.firstBloodBonus));
    if (body.description !== undefined) publicUpdates.description = String(body.description).trim();
    if (body.author !== undefined) publicUpdates.author = String(body.author).trim();
    if (body.connectionInfo !== undefined) publicUpdates.connectionInfo = String(body.connectionInfo).trim();
    if (body.order !== undefined) publicUpdates.order = Number(body.order);
    if (body.isActive !== undefined) publicUpdates.isActive = Boolean(body.isActive);
    if (body.attachments !== undefined && Array.isArray(body.attachments)) {
      publicUpdates.attachments = body.attachments;
    }
    if (body.tags !== undefined) {
      publicUpdates.tags = Array.isArray(body.tags)
        ? body.tags.map((t) => String(t).trim()).filter(Boolean)
        : String(body.tags || '')
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean);
    }

    if (body.hints !== undefined) {
      const { publicHints, hintsContent } = splitHints(body.hints);
      publicUpdates.hints = publicHints;
      secretUpdates.hintsContent = hintsContent;
      touchSecret = true;
    }

    if (body.flag && String(body.flag).trim()) {
      const newFlag = String(body.flag).trim();
      if (!validateFlagFormat(newFlag)) {
        return errorResponse('Flag must match DDC{...}.', 400, 'INVALID_FLAG_FORMAT');
      }
      const ci =
        body.caseInsensitive !== undefined
          ? Boolean(body.caseInsensitive)
          : Boolean(secSnap.exists ? secSnap.data().caseInsensitive : false);
      secretUpdates.flagHash = hashFlag(newFlag, ci);
      secretUpdates.caseInsensitive = ci;
      touchSecret = true;
    }

    const writes = [chalRef.update(publicUpdates)];
    if (touchSecret) writes.push(secRef.set(secretUpdates, { merge: true }));
    await Promise.all(writes);

    await logAdminAction(db, admin, 'challenges.update', { id, fields: Object.keys(publicUpdates) });
    invalidateChallengeMetadata(db);

    return json({ ok: true, id });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(request) {
  try {
    const admin = await requireAdmin(request);
    const url = new URL(request.url);
    const body = await readJsonBody(request).catch(() => ({}));
    const id = String(url.searchParams.get('id') || body.id || '').trim();
    if (!id) return errorResponse('Challenge id is required.', 400, 'MISSING_ID');

    const db = getDb();
    await Promise.all([
      db.collection('ctfChallenges').doc(id).delete(),
      db.collection('ctfSecrets').doc(id).delete().catch(() => {}),
    ]);

    await logAdminAction(db, admin, 'challenges.delete', { id });
    invalidateChallengeMetadata(db);
    return json({ ok: true, deletedId: id });
  } catch (err) {
    return handleApiError(err);
  }
}
