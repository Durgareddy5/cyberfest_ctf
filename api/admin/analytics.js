import { getDb } from '../../lib/firebase-admin.js';
import { requireAdmin, handleApiError } from '../../lib/auth.js';
import { json, handleOptions, serializeTimestamp } from '../../lib/http.js';

export function OPTIONS() {
  return handleOptions();
}

export async function GET(request) {
  try {
    await requireAdmin(request);
    const db = getDb();

    const [teamsSnap, chalSnap, solvesSnap, subsSnap, auditSnap] = await Promise.all([
      db.collection('teams').get(),
      db.collection('ctfChallenges').get(),
      db.collection('ctfSolves').get(),
      db.collection('ctfSubmissions').orderBy('createdAt', 'desc').limit(80).get().catch(() => ({ docs: [] })),
      db.collection('ctfAuditLogs').orderBy('createdAt', 'desc').limit(40).get().catch(() => ({ docs: [] })),
    ]);

    const submissions = subsSnap.docs.map((doc) => {
      const s = doc.data();
      return {
        id: doc.id,
        teamId: s.teamId || '',
        teamName: s.teamName || '',
        challengeId: s.challengeId || '',
        challengeTitle: s.challengeTitle || s.challengeId || '',
        email: s.email || '',
        playerName: s.playerName || '',
        isCorrect: Boolean(s.isCorrect),
        ip: s.ip || '',
        submittedHash: (s.submittedHash || '').slice(0, 12),
        createdAt: serializeTimestamp(s.createdAt),
      };
    });

    // Simple anti-cheat heuristic: detect identical wrong flag hashes submitted by different teams
    const wrongHashTeams = new Map();
    for (const s of submissions) {
      if (s.isCorrect || !s.submittedHash) continue;
      const key = `${s.challengeId}:${s.submittedHash}`;
      if (!wrongHashTeams.has(key)) wrongHashTeams.set(key, new Set());
      wrongHashTeams.get(key).add(s.teamName || s.teamId);
    }

    const alerts = [];
    for (const [key, teamSet] of wrongHashTeams.entries()) {
      if (teamSet.size >= 2) {
        const [challengeId] = key.split(':');
        alerts.push({
          type: 'SHARED_WRONG_FLAG',
          severity: 'warning',
          message: `Identical wrong flag submitted on "${challengeId}" by multiple teams: ${[...teamSet].join(', ')}`,
        });
      }
    }

    const auditLogs = auditSnap.docs.map((doc) => {
      const a = doc.data();
      return {
        id: doc.id,
        action: a.action || '',
        adminEmail: a.adminEmail || '',
        details: a.details || {},
        createdAt: serializeTimestamp(a.createdAt),
      };
    });

    const challengeStats = chalSnap.docs.map((doc) => {
      const c = doc.data();
      return {
        id: doc.id,
        title: c.title || doc.id,
        domain: c.domain || 'web',
        difficulty: c.difficulty || 'hard',
        isActive: Boolean(c.isActive),
        solveCount: Number(c.solveCount || 0),
        firstBloodTeamName: c.firstBloodTeamName || null,
      };
    });

    const totalTeams = teamsSnap.size;
    const bannedTeams = teamsSnap.docs.filter((d) => d.data().banned).length;

    return json({
      ok: true,
      metrics: {
        totalTeams,
        activeTeams: totalTeams - bannedTeams,
        bannedTeams,
        totalChallenges: chalSnap.size,
        activeChallenges: chalSnap.docs.filter((d) => d.data().isActive).length,
        totalSolves: solvesSnap.size,
        recentSubmissionsCount: submissions.length,
        accuracyPct: submissions.length
          ? Math.round((submissions.filter((s) => s.isCorrect).length / submissions.length) * 100)
          : 0,
      },
      challengeStats,
      submissions,
      alerts,
      auditLogs,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
