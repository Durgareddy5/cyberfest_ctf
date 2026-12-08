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

    const [teamsSnap, chalSnap, solvesSnap, subsSnap, auditSnap, acSnap] = await Promise.all([
      db.collection('teams').get(),
      db.collection('ctfChallenges').get(),
      db.collection('ctfSolves').get(),
      db.collection('ctfSubmissions').orderBy('createdAt', 'desc').limit(120).get().catch(() => ({ docs: [] })),
      db.collection('ctfAuditLogs').orderBy('createdAt', 'desc').limit(40).get().catch(() => ({ docs: [] })),
      db.collection('ctfAntiCheatAlerts').orderBy('createdAt', 'desc').limit(40).get().catch(() => ({ docs: [] })),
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
        flagTheftDetected: Boolean(s.flagTheftDetected),
        ip: s.ip || '',
        submittedHash: (s.submittedHash || '').slice(0, 12),
        createdAt: serializeTimestamp(s.createdAt),
      };
    });

    const alerts = [];

    // 1. Persisted CRITICAL FLAG_THEFT alerts (cross-team dynamic flag copying!)
    for (const doc of acSnap.docs) {
      const a = doc.data();
      alerts.push({
        id: doc.id,
        type: a.type || 'FLAG_THEFT',
        severity: a.severity || 'critical',
        message: a.message || 'Suspicious flag activity detected.',
        createdAt: serializeTimestamp(a.createdAt),
      });
    }

    // 2. Identical wrong flag hashes submitted by multiple teams
    const wrongHashTeams = new Map();
    // 3. Same-IP submissions across multiple distinct teams (ignoring localhost/unknown)
    const ipTeams = new Map();
    const IGNORE_IPS = new Set(['', 'unknown', '127.0.0.1', '::1', '::ffff:127.0.0.1']);

    for (const s of submissions) {
      if (s.ip && !IGNORE_IPS.has(s.ip)) {
        if (!ipTeams.has(s.ip)) ipTeams.set(s.ip, new Set());
        ipTeams.get(s.ip).add(s.teamName || s.teamId);
      }
      if (!s.isCorrect && s.submittedHash) {
        const key = `${s.challengeId}:${s.submittedHash}`;
        if (!wrongHashTeams.has(key)) wrongHashTeams.set(key, new Set());
        wrongHashTeams.get(key).add(s.teamName || s.teamId);
      }
    }

    for (const [ip, teamSet] of ipTeams.entries()) {
      if (teamSet.size >= 2) {
        alerts.push({
          type: 'SAME_IP_OVERLAP',
          severity: 'warning',
          message: `SAME-IP OVERLAP: Multiple teams submitted flags from IP ${ip}: ${[...teamSet].join(', ')}`,
        });
      }
    }

    for (const [key, teamSet] of wrongHashTeams.entries()) {
      if (teamSet.size >= 2) {
        const [challengeId] = key.split(':');
        alerts.push({
          type: 'SHARED_WRONG_FLAG',
          severity: 'warning',
          message: `SHARED WRONG FLAG: Identical wrong flag submitted on "${challengeId}" by: ${[...teamSet].join(', ')}`,
        });
      }
    }

    // 4. Rapid consecutive solves on Very Hard / Intense challenges (<20s apart across different teams)
    const solvesByChal = new Map();
    for (const doc of solvesSnap.docs) {
      const sv = doc.data();
      if (sv.difficulty !== 'very_hard' && sv.difficulty !== 'intense') continue;
      if (!solvesByChal.has(sv.challengeId)) solvesByChal.set(sv.challengeId, []);
      solvesByChal.get(sv.challengeId).push({
        teamName: sv.teamName || sv.teamId,
        challengeTitle: sv.challengeTitle || sv.challengeId,
        solvedAt: serializeTimestamp(sv.solvedAt) || 0,
      });
    }
    for (const [, list] of solvesByChal.entries()) {
      list.sort((a, b) => a.solvedAt - b.solvedAt);
      for (let i = 1; i < list.length; i++) {
        const gapSec = Math.round((list[i].solvedAt - list[i - 1].solvedAt) / 1000);
        if (gapSec >= 0 && gapSec <= 20) {
          alerts.push({
            type: 'RAPID_SOLVE_BURST',
            severity: 'warning',
            message: `RAPID SOLVE (${gapSec}s apart) on "${list[i].challengeTitle}": ${list[i - 1].teamName} → ${list[i].teamName}`,
          });
        }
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
