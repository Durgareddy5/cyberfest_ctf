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

async function deleteMatching(db, collection, field, teamId) {
  let deleted = 0;
  for (;;) {
    const snap = await db.collection(collection).where(field, '==', teamId).limit(400).get();
    if (snap.empty) return deleted;
    const batch = db.batch();
    snap.docs.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
    deleted += snap.size;
  }
}

/**
 * Permanently removes a team and everything the CTF stored for it.
 * Never touches cyberfest.in's own `registrations` / `teamMembers`, and keeps `ctfAuditLogs`.
 */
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

    // Logs go first and the team doc last, so a failed removal can simply be retried.
    const [submissions, alerts] = await Promise.all([
      deleteMatching(db, 'ctfSubmissions', 'teamId', teamId),
      deleteMatching(db, 'ctfAntiCheatAlerts', 'suspectTeamId', teamId),
    ]);

    const removed = await db.runTransaction(async (tx) => {
      const [freshTeam, solvesSnap, hintsSnap, bloodSnap] = await Promise.all([
        tx.get(teamRef),
        tx.get(db.collection('ctfSolves').where('teamId', '==', teamId)),
        tx.get(db.collection('ctfHintUnlocks').where('teamId', '==', teamId)),
        tx.get(db.collection('ctfChallenges').where('firstBloodTeamId', '==', teamId)),
      ]);

      // Admin play-test solves were never added to the public solve counts
      const isAdminTeam = Boolean(freshTeam.data()?.isAdminTeam);
      const countedIds = isAdminTeam
        ? []
        : [...new Set(solvesSnap.docs.filter((d) => !d.data().isAdminTeam).map((d) => d.data().challengeId))];
      const countedSnaps = await Promise.all(
        countedIds.map((id) => tx.get(db.collection('ctfChallenges').doc(id)))
      );

      const challengeUpdates = new Map();
      for (const c of countedSnaps) {
        if (!c.exists) continue;
        challengeUpdates.set(c.id, {
          ref: c.ref,
          data: { solveCount: Math.max(0, Number(c.data().solveCount || 0) - 1) },
        });
      }
      for (const c of bloodSnap.docs) {
        const entry = challengeUpdates.get(c.id) || { ref: c.ref, data: {} };
        Object.assign(entry.data, {
          firstBloodTeamId: null,
          firstBloodTeamName: null,
          firstBloodAt: null,
        });
        challengeUpdates.set(c.id, entry);
      }

      challengeUpdates.forEach(({ ref, data }) => tx.update(ref, data));
      solvesSnap.docs.forEach((d) => tx.delete(d.ref));
      hintsSnap.docs.forEach((d) => tx.delete(d.ref));
      tx.delete(db.collection('scoreboard').doc(teamId));
      tx.delete(teamRef);

      return { solves: solvesSnap.size, hintUnlocks: hintsSnap.size };
    });

    invalidateScoreboard(db);

    const summary = { ...removed, submissions, alerts };
    await logAdminAction(db, admin, 'teams.delete', { teamId, teamName: snap.data().name, removed: summary });

    return json({ ok: true, deletedId: teamId, removed: summary });
  } catch (err) {
    return handleApiError(err);
  }
}
