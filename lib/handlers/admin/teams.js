import { getDb, FieldValue } from '../../firebase-admin.js';
import { requireAdmin, materializeTeamFromRegistration, handleApiError } from '../../auth.js';
import { sortScoreboardEntries } from '../../scoring.js';
import { logAdminAction } from '../../audit.js';
import { readTeamProjection, updateProjection, invalidateScoreboard } from '../../scoreboard.js';
import { json, errorResponse, readJsonBody, handleOptions, serializeTimestamp } from '../../http.js';

export function OPTIONS() {
  return handleOptions();
}

function normalizeEmails(input) {
  if (Array.isArray(input)) {
    return [...new Set(input.map((e) => String(e || '').trim().toLowerCase()).filter(Boolean))];
  }
  if (typeof input === 'string') {
    return [
      ...new Set(
        input
          .split(/[\n,;]+/)
          .map((e) => e.trim().toLowerCase())
          .filter(Boolean)
      ),
    ];
  }
  return [];
}

export async function GET(request) {
  try {
    await requireAdmin(request);
    const db = getDb();

    const [teamsSnap, regSnap] = await Promise.all([
      db.collection('teams').get(),
      db.collection('registrations').where('track', '==', 'ctf').get().catch(() => ({ docs: [] })),
    ]);

    const teams = teamsSnap.docs.map((doc) => {
      const d = doc.data();
      return {
        id: doc.id,
        name: d.name || 'Unnamed Team',
        institution: d.institution || '',
        memberEmails: normalizeEmails(d.memberEmails),
        members: Array.isArray(d.members) ? d.members : [],
        score: Number(d.score || 0),
        solveCount: Number(d.solveCount || 0),
        hintSpend: Number(d.hintSpend || 0),
        lastSolveAt: serializeTimestamp(d.lastSolveAt),
        banned: Boolean(d.banned),
        banReason: d.banReason || '',
        registrationId: d.registrationId || doc.id,
        reference: d.reference || '',
        registrationStatus: d.registrationStatus || '',
        createdAt: serializeTimestamp(d.createdAt),
      };
    });

    const sorted = sortScoreboardEntries(teams);
    const existingIds = new Set(teams.map((t) => t.id));
    const unsyncedRegistrations = regSnap.docs.filter((d) => !existingIds.has(d.id)).length;

    return json({
      ok: true,
      teams: sorted,
      summary: {
        totalTeams: teams.length,
        activeTeams: teams.filter((t) => !t.banned).length,
        bannedTeams: teams.filter((t) => t.banned).length,
        ctfRegistrationsTotal: regSnap.docs.length,
        unsyncedRegistrations,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request) {
  try {
    const admin = await requireAdmin(request);
    const body = await readJsonBody(request);
    const action = String(body.action || 'create').trim();
    const db = getDb();

    if (action === 'sync_registrations') {
      const regSnap = await db.collection('registrations').where('track', '==', 'ctf').get();
      let syncedCount = 0;
      let skippedCount = 0;

      for (const doc of regSnap.docs) {
        const existing = await db.collection('teams').doc(doc.id).get();
        if (existing.exists) {
          skippedCount += 1;
          continue;
        }
        const team = await materializeTeamFromRegistration(db, doc.id, doc.data());
        if (team) syncedCount += 1;
        else skippedCount += 1;
      }

      await logAdminAction(db, admin, 'teams.sync_registrations', {
        syncedCount,
        skippedCount,
        scanned: regSnap.size,
      });

      return json({
        ok: true,
        syncedCount,
        skippedCount,
        scanned: regSnap.size,
      });
    }

    // Manual team onboarding
    const name = String(body.name || '').trim();
    const institution = String(body.institution || '').trim();
    const memberEmails = normalizeEmails(body.memberEmails);

    if (!name) {
      return errorResponse('Team name is required.', 400, 'MISSING_NAME');
    }
    if (memberEmails.length === 0) {
      return errorResponse('At least one member Google email is required.', 400, 'MISSING_EMAILS');
    }

    const docRef = db.collection('teams').doc();
    const payload = {
      name,
      institution,
      memberEmails,
      members: memberEmails.map((email) => ({ email, name: email.split('@')[0], institution })),
      score: 0,
      solveCount: 0,
      hintSpend: 0,
      lastSolveAt: null,
      banned: false,
      banReason: '',
      registrationId: docRef.id,
      createdAt: FieldValue.serverTimestamp(),
    };

    await docRef.set(payload);
    await db.collection('scoreboard').doc(docRef.id).set({
      name,
      score: 0,
      solveCount: 0,
      lastSolveAt: null,
    });

    await logAdminAction(db, admin, 'teams.create', { teamId: docRef.id, name, memberEmails });

    return json({ ok: true, id: docRef.id, team: { id: docRef.id, ...payload, createdAt: Date.now() } }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request) {
  try {
    const admin = await requireAdmin(request);
    const body = await readJsonBody(request);
    const teamId = String(body.teamId || body.id || '').trim();

    if (!teamId) {
      return errorResponse('teamId is required.', 400, 'MISSING_TEAM_ID');
    }

    const db = getDb();
    const teamRef = db.collection('teams').doc(teamId);
    const result = await db.runTransaction(async (tx) => {
      const snap = await tx.get(teamRef);
      if (!snap.exists) {
        return errorResponse('Team not found.', 404, 'TEAM_NOT_FOUND');
      }

      const prev = snap.data();
      const updates = {};

      if (body.name !== undefined) updates.name = String(body.name).trim() || prev.name;
      if (body.institution !== undefined) updates.institution = String(body.institution).trim();
      if (body.memberEmails !== undefined) {
        updates.memberEmails = normalizeEmails(body.memberEmails);
      }

      // Ban / Unban (Disqualify)
      if (body.banned !== undefined) {
        updates.banned = Boolean(body.banned);
        updates.banReason = updates.banned ? String(body.banReason || 'Disqualified by CTF Admin').trim() : '';
      }

      // Manual score adjustment
      let nextScore = Number(prev.score || 0);
      if (body.scoreDelta !== undefined && Number(body.scoreDelta) !== 0) {
        nextScore = Math.max(0, nextScore + Number(body.scoreDelta));
        updates.score = nextScore;
      } else if (body.score !== undefined) {
        nextScore = Math.max(0, Number(body.score));
        updates.score = nextScore;
      }

      // Keep the team and its public projection atomic with solves and hints.
      if (!Number.isFinite(nextScore)) return errorResponse('Score must be a finite number.', 400, 'INVALID_SCORE');
      const previousProjection = !prev.isAdminTeam ? await readTeamProjection(tx, db, teamId, prev) : null;
      tx.update(teamRef, updates);
      const isNowBanned = updates.banned !== undefined ? updates.banned : Boolean(prev.banned);
      const sbRef = db.collection('scoreboard').doc(teamId);
      if (isNowBanned || prev.isAdminTeam) {
        tx.delete(sbRef);
      } else {
        tx.set(sbRef, updateProjection(previousProjection, teamId, { ...prev, ...updates, score: nextScore }));
      }
      return { updates, previousName: prev.name };
    });
    if (result instanceof Response) return result;
    const { updates, previousName } = result;
    invalidateScoreboard(db);

    await logAdminAction(db, admin, 'teams.update', {
      teamId,
      teamName: updates.name || previousName,
      changes: updates,
      reason: body.reason || body.banReason || '',
    });

    return json({ ok: true, id: teamId, updates });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(request) {
  try {
    const admin = await requireAdmin(request);
    const url = new URL(request.url);
    const body = await readJsonBody(request).catch(() => ({}));
    const teamId = String(url.searchParams.get('id') || body.teamId || body.id || '').trim();

    if (!teamId) {
      return errorResponse('teamId is required.', 400, 'MISSING_TEAM_ID');
    }

    const db = getDb();
    const teamRef = db.collection('teams').doc(teamId);
    const snap = await teamRef.get();
    if (!snap.exists) {
      return errorResponse('Team not found.', 404, 'TEAM_NOT_FOUND');
    }

    await Promise.all([teamRef.delete(), db.collection('scoreboard').doc(teamId).delete().catch(() => {})]);
    invalidateScoreboard(db);
    await logAdminAction(db, admin, 'teams.delete', { teamId, teamName: snap.data().name });

    return json({ ok: true, deletedId: teamId });
  } catch (err) {
    return handleApiError(err);
  }
}
