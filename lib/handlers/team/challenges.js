import { getDb } from '../../firebase-admin.js';
import { getActiveChallenges, getTeamProgress } from '../../arena-data.js';
import { verifyUser, resolvePlayerTeam, handleApiError } from '../../auth.js';
import { normalizeEventConfig, computeEventClock, getChallengeTierDefaults } from '../../scoring.js';
import { json, handleOptions, serializeTimestamp } from '../../http.js';

export function OPTIONS() {
  return handleOptions();
}

export async function GET(request) {
  try {
    const user = await verifyUser(request);
    const db = getDb();
    const team = await resolvePlayerTeam(db, user);

    if (!team && !user.isAdmin) {
      throw Object.assign(
        new Error('Your Google account is not linked to an onboarded CTF team.'),
        { status: 403, code: 'TEAM_NOT_FOUND' }
      );
    }

    if (team?.banned && !user.isAdmin) {
      throw Object.assign(
        new Error(team.banReason || 'Your team has been disqualified.'),
        { status: 403, code: 'TEAM_BANNED' }
      );
    }

    const cfgSnap = await db.collection('ctfConfig').doc('event').get();
    const eventConfig = normalizeEventConfig(cfgSnap.exists ? cfgSnap.data() : null);
    const event = computeEventClock(eventConfig);

    // Block challenge details before start or while paused (Admins can preview anytime)
    if (!user.isAdmin && (event.effectiveStatus === 'pre_event' || event.effectiveStatus === 'paused')) {
      return json({
        ok: true,
        locked: true,
        lockReason:
          event.effectiveStatus === 'pre_event'
            ? 'The CyberFest 2027 CTF Arena has not started yet. Stand by for Admin launch.'
            : 'The competition is currently paused by CTF Administration.',
        event,
        challenges: [],
      });
    }

    const [chalSnap, [solvesSnap, hintsSnap]] = await Promise.all([
      getActiveChallenges(db),
      team ? getTeamProgress(db, team) : [{ docs: [] }, { docs: [] }],
    ]);

    return json(serializeChallenges(chalSnap, solvesSnap, hintsSnap, eventConfig, event));
  } catch (err) {
    return handleApiError(err);
  }
}

export function serializeChallenges(chalSnap, solvesSnap, hintsSnap, eventConfig, event) {
    const solvedMap = new Map();
    for (const doc of solvesSnap.docs) {
      const s = doc.data();
      solvedMap.set(s.challengeId, {
        awardedPoints: Number(s.awardedPoints || 0),
        isFirstBlood: Boolean(s.isFirstBlood),
        solvedByName: s.solvedByName || s.solvedByEmail || '',
        solvedAt: serializeTimestamp(s.solvedAt),
      });
    }

    const hintUnlockMap = new Map(); // `${challengeId}:${hintId}` -> { content, cost, unlockedAt }
    const challengeHintSpend = new Map();
    for (const doc of hintsSnap.docs) {
      const h = doc.data();
      const key = `${h.challengeId}:${h.hintId}`;
      hintUnlockMap.set(key, {
        content: h.content || '',
        cost: Number(h.cost || 0),
        unlockedAt: serializeTimestamp(h.unlockedAt),
      });
      challengeHintSpend.set(
        h.challengeId,
        (challengeHintSpend.get(h.challengeId) || 0) + Number(h.cost || 0)
      );
    }

    const challenges = chalSnap.docs
      .map((doc) => {
        const c = doc.data();
        const defaults = getChallengeTierDefaults(c.difficulty, eventConfig);
        const basePoints = Number(c.basePoints ?? defaults.basePoints);
        const firstBloodBonus = Number(c.firstBloodBonus ?? defaults.firstBloodBonus);
        const hintsSpent = challengeHintSpend.get(doc.id) || 0;
        const solveMeta = solvedMap.get(doc.id) || null;

        const hints = (Array.isArray(c.hints) ? c.hints : [])
          .map((h, i) => {
            const hintId = h.id || `h${i + 1}`;
            const unlock = hintUnlockMap.get(`${doc.id}:${hintId}`);
            return {
              id: hintId,
              order: Number(h.order ?? i + 1),
              stage: h.stage !== undefined ? h.stage : null,
              node: h.node || null,
              label: h.label || `Hint ${i + 1}`,
              cost: Number(h.cost || 0),
              unlocked: Boolean(unlock),
              content: unlock ? unlock.content : null,
            };
          })
          .sort((a, b) => a.order - b.order);

        return {
          id: doc.id,
          slug: c.slug || doc.id,
          title: c.title || 'Untitled Challenge',
          domain: c.domain || 'web',
          difficulty: c.difficulty || 'easy',
          estimatedMinutes: Number(c.estimatedMinutes ?? defaults.estimatedMinutes),
          basePoints,
          firstBloodBonus,
          hintsSpent,
          effectivePoints: Math.max(0, basePoints - hintsSpent),
          description: c.description || '',
          author: c.author || 'Digital Defence Club',
          tags: Array.isArray(c.tags) ? c.tags : [],
          attachments: Array.isArray(c.attachments) ? c.attachments : [],
          connectionInfo: c.connectionInfo || '',
          hints,
          solveCount: Number(c.solveCount || 0),
          firstBloodTeamId: c.firstBloodTeamId || null,
          firstBloodTeamName: c.firstBloodTeamName || null,
          firstBloodAt: serializeTimestamp(c.firstBloodAt),
          order: Number(c.order ?? 999),
          solved: Boolean(solveMeta),
          solveMeta,
        };
      })
      .sort((a, b) => a.order - b.order || a.basePoints - b.basePoints);

    return {
      ok: true,
      locked: false,
      event,
      challenges,
    };
}
