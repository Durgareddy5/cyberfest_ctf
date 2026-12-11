/**
 * Firebase Auth verification, ADMIN_EMAILS guard, and shared cyberfest.in team resolution.
 *
 * Existing shared Firestore collections supported:
 *  - `teams`: { name, memberEmails[], score, solveCount, hintSpend, lastSolveAt, banned, createdAt }
 *  - `teamMembers`: { owner, registrationId, status, track }
 *  - `registrations`: { leaderUid, memberEmails[], members[], teamName, teamSize, track, status, reference, ... }
 *  - `scoreboard`: { name, score, solveCount, lastSolveAt }
 */
import { createHash } from 'node:crypto';
import { getAdminAuth, getDb, FieldValue } from './firebase-admin.js';
import { errorResponse, serializeTimestamp } from './http.js';

const sha256 = (value) => createHash('sha256').update(value).digest('hex');

export function getAdminEmailSet() {
  const raw = process.env.ADMIN_EMAILS || '';
  return new Set(
    raw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
}

export function isAdminEmail(email) {
  if (!email) return false;
  return getAdminEmailSet().has(String(email).trim().toLowerCase());
}

export function extractBearerToken(request) {
  const header = request.headers.get('authorization') || request.headers.get('Authorization') || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

export async function verifyUser(request) {
  const token = extractBearerToken(request);
  if (!token) {
    throw Object.assign(new Error('Authentication required. Please sign in with Google.'), {
      status: 401,
      code: 'UNAUTHENTICATED',
    });
  }

  try {
    const auth = getAdminAuth();
    const decoded = await auth.verifyIdToken(token);
    if (!decoded.email || decoded.email_verified !== true) {
      throw Object.assign(new Error('Verified Google email required.'), {
        status: 401,
        code: 'UNVERIFIED_EMAIL',
      });
    }
    const email = decoded.email.trim().toLowerCase();
    return {
      uid: decoded.uid,
      email,
      rawEmail: decoded.email || '',
      name: decoded.name || email.split('@')[0] || 'Operator',
      picture: decoded.picture || null,
      isAdmin: isAdminEmail(email),
    };
  } catch (err) {
    if (err?.code === 'FIREBASE_NOT_CONFIGURED' || err?.code === 'UNVERIFIED_EMAIL') throw err;
    throw Object.assign(new Error('Invalid or expired session token. Please sign in again.'), {
      status: 401,
      code: 'INVALID_TOKEN',
    });
  }
}

export async function requireAdmin(request) {
  const user = await verifyUser(request);
  if (!user.isAdmin) {
    throw Object.assign(new Error('Admin clearance required.'), {
      status: 403,
      code: 'FORBIDDEN_ADMIN',
    });
  }
  return user;
}

function normalizeEmailList(list) {
  if (!Array.isArray(list)) return [];
  return [...new Set(list.map((e) => String(e || '').trim().toLowerCase()).filter(Boolean))];
}

function formatTeamDoc(id, data) {
  return {
    id,
    name: data.name || data.teamName || 'Unnamed Team',
    memberEmails: normalizeEmailList(data.memberEmails),
    members: Array.isArray(data.members) ? data.members : [],
    institution: data.institution || '',
    score: Number(data.score || 0),
    progressVersion: Number(data.progressVersion || 0),
    solveCount: Number(data.solveCount || 0),
    hintSpend: Number(data.hintSpend || 0),
    lastSolveAt: serializeTimestamp(data.lastSolveAt),
    banned: Boolean(data.banned),
    banReason: data.banReason || '',
    registrationId: data.registrationId || id,
    reference: data.reference || '',
    createdAt: serializeTimestamp(data.createdAt),
  };
}

/**
 * Resolves an authenticated player to their CTF team in the shared cyberfest.in Firestore DB.
 * Resolution priority:
 *  1) `teams` where `memberEmails` contains player email (exact or lowercase)
 *  2) `teamMembers` where `owner == uid` and `track == 'ctf'` -> links to `teams/{registrationId}` or `registrations/{registrationId}`
 *  3) `registrations` where `track == 'ctf'` and (`memberEmails` contains email OR `leaderUid == uid`)
 *     -> auto-materializes a `teams/{regId}` + `scoreboard/{regId}` document if valid & not rejected.
 */
export async function resolvePlayerTeam(db, user) {
  const emailLower = user.email;
  const emailVariants = [...new Set([emailLower, user.rawEmail].filter(Boolean))];

  // 1. Direct lookup in `teams` collection by memberEmails
  for (const em of emailVariants) {
    const snap = await db.collection('teams').where('memberEmails', 'array-contains', em).limit(1).get();
    if (!snap.empty) {
      const doc = snap.docs[0];
      return formatTeamDoc(doc.id, doc.data());
    }
  }

  // 2. Direct O(1) lookup via `teamMembers/{sha256(email)}` (exact cyberfest.in schema!)
  let matchedRegId = null;
  const emailMemberDoc = await db.collection('teamMembers').doc(sha256(emailLower)).get();
  if (emailMemberDoc.exists) {
    const d = emailMemberDoc.data();
    if (
      String(d.track || '').toLowerCase() === 'ctf' &&
      d.status === 'registered' &&
      d.registrationId
    ) {
      matchedRegId = d.registrationId;
    }
  }

  // Fallback lookup in `teamMembers` by `owner == uid`
  if (!matchedRegId) {
    const tmSnap = await db.collection('teamMembers').where('owner', '==', user.uid).limit(5).get();
    for (const doc of tmSnap.docs) {
      const d = doc.data();
      if (String(d.track || '').toLowerCase() === 'ctf' && d.registrationId) {
        matchedRegId = d.registrationId;
        break;
      }
    }
  }

  if (matchedRegId) {
    const teamRef = db.collection('teams').doc(matchedRegId);
    const teamSnap = await teamRef.get();
    if (teamSnap.exists) {
      const data = teamSnap.data();
      // Ensure this player's email is listed on the team for fast future lookup
      const emails = normalizeEmailList([...(data.memberEmails || []), emailLower]);
      if (!normalizeEmailList(data.memberEmails).includes(emailLower)) {
        await teamRef.update({ memberEmails: emails });
      }
      return formatTeamDoc(teamSnap.id, { ...data, memberEmails: emails });
    }

    const regSnap = await db.collection('registrations').doc(matchedRegId).get();
    if (regSnap.exists) {
      const mat = await materializeTeamFromRegistration(db, regSnap.id, regSnap.data(), emailLower);
      if (mat) return mat;
    }
  }

  // 3. Fallback: scan player's `registrations` where track == 'ctf'
  for (const em of emailVariants) {
    const regSnap = await db
      .collection('registrations')
      .where('memberEmails', 'array-contains', em)
      .limit(5)
      .get();
    const ctfReg = regSnap.docs.find((d) => String(d.data().track || '').toLowerCase() === 'ctf');
    if (ctfReg) {
      const mat = await materializeTeamFromRegistration(db, ctfReg.id, ctfReg.data(), emailLower);
      if (mat) return mat;
    }
  }

  // 4. Fallback: leaderUid match on `registrations`
  const leaderSnap = await db
    .collection('registrations')
    .where('leaderUid', '==', user.uid)
    .limit(5)
    .get();
  const leaderCtfReg = leaderSnap.docs.find((d) => String(d.data().track || '').toLowerCase() === 'ctf');
  if (leaderCtfReg) {
    const mat = await materializeTeamFromRegistration(db, leaderCtfReg.id, leaderCtfReg.data(), emailLower);
    if (mat) return mat;
  }

  // 5. Authorized Admin entering Player Room: auto-provision a dedicated Admin play-test team
  //    (plays identically to a normal player: hints, flag capture, score — excluded from public scoreboard & First Blood!)
  if (user.isAdmin) {
    return await ensureAdminPlayerTeam(db, user);
  }

  return null;
}

export async function ensureAdminPlayerTeam(db, user) {
  const teamId = `admin_${user.uid}`;
  const ref = db.collection('teams').doc(teamId);
  const snap = await ref.get();
  if (snap.exists) {
    return { ...formatTeamDoc(snap.id, snap.data()), isAdminTeam: true };
  }
  const payload = {
    name: `${user.name || 'Admin'} (DDC Player)`,
    institution: 'Digital Defence Club · CBIT',
    memberEmails: [user.email],
    members: [{ name: user.name || 'Admin', email: user.email, institution: 'DDC CBIT' }],
    score: 0,
    solveCount: 0,
    hintSpend: 0,
    lastSolveAt: null,
    banned: false,
    isAdminTeam: true,
    registrationId: teamId,
    createdAt: FieldValue.serverTimestamp(),
  };
  await ref.set(payload, { merge: true });
  return { ...formatTeamDoc(teamId, { ...payload, createdAt: Date.now() }), isAdminTeam: true };
}

const REJECTED_STATUSES = new Set(['rejected', 'cancelled', 'disqualified', 'refunded']);

export async function materializeTeamFromRegistration(db, regId, regData, fallbackEmail = '') {
  const status = String(regData.status || '').toLowerCase();
  if (REJECTED_STATUSES.has(status)) {
    return null;
  }

  const teamRef = db.collection('teams').doc(regId);
  const existing = await teamRef.get();
  if (existing.exists) {
    return formatTeamDoc(existing.id, existing.data());
  }

  const membersArr = Array.isArray(regData.members) ? regData.members : [];
  const extractedEmails = membersArr.map((m) => m?.email).filter(Boolean);
  const memberEmails = normalizeEmailList([
    ...(regData.memberEmails || []),
    ...extractedEmails,
    fallbackEmail,
  ]);
  const institution =
    membersArr.find((m) => m?.institution)?.institution || regData.institution || '';

  const teamPayload = {
    name: regData.teamName || `Team-${regId.slice(0, 6)}`,
    memberEmails,
    members: membersArr.map((m) => ({
      name: m?.name || '',
      email: String(m?.email || '').trim().toLowerCase(),
      institution: m?.institution || '',
      department: m?.department || '',
      year: m?.year || '',
    })),
    institution,
    score: 0,
    solveCount: 0,
    hintSpend: 0,
    lastSolveAt: null,
    banned: false,
    registrationId: regId,
    reference: regData.reference || '',
    registrationStatus: regData.status || 'registered',
    createdAt: FieldValue.serverTimestamp(),
  };

  await teamRef.set(teamPayload, { merge: true });
  await db
    .collection('scoreboard')
    .doc(regId)
    .set(
      {
        name: teamPayload.name,
        score: 0,
        solveCount: 0,
        lastSolveAt: null,
      },
      { merge: true }
    );

  return formatTeamDoc(regId, { ...teamPayload, createdAt: Date.now() });
}

export async function requireTeamPlayer(request) {
  const user = await verifyUser(request);
  const db = getDb();
  const team = await resolvePlayerTeam(db, user);

  if (!team) {
    throw Object.assign(
      new Error(
        'Your Google account is not linked to an onboarded CyberFest CTF team. Contact the DDC desk or Admin if you registered on cyberfest.in.'
      ),
      { status: 403, code: 'TEAM_NOT_FOUND' }
    );
  }

  if (team.banned) {
    throw Object.assign(
      new Error(
        team.banReason
          ? `Your team has been disqualified: ${team.banReason}`
          : 'Your team has been disqualified by CTF Administration.'
      ),
      { status: 403, code: 'TEAM_BANNED' }
    );
  }

  return { user, team, db };
}

export async function requirePlayerOrAdmin(request) {
  return await requireTeamPlayer(request);
}

export function handleApiError(err) {
  const status = Number(err?.status || 500);
  const code = err?.code || (status === 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR');
  const message =
    status === 500 && process.env.NODE_ENV === 'production'
      ? 'An internal server error occurred.'
      : err?.message || 'Unexpected error';
  return errorResponse(message, status, code);
}
