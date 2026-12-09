import { FieldValue } from '../../lib/firebase-admin.js';
import { requireTeamPlayer, handleApiError } from '../../lib/auth.js';
import { normalizeEventConfig, computeEventClock } from '../../lib/scoring.js';
import { json, errorResponse, readJsonBody, handleOptions } from '../../lib/http.js';

export function OPTIONS() {
  return handleOptions();
}

export async function POST(request) {
  try {
    const { user, team, db } = await requireTeamPlayer(request);
    const body = await readJsonBody(request);
    const challengeId = String(body.challengeId || '').trim();
    const hintId = String(body.hintId || '').trim();

    if (!challengeId || !hintId) {
      return errorResponse('challengeId and hintId are required.', 400, 'MISSING_PARAMS');
    }

    const cfgSnap = await db.collection('ctfConfig').doc('event').get();
    const event = computeEventClock(normalizeEventConfig(cfgSnap.exists ? cfgSnap.data() : null));
    if (!event.canPlay && !user.isAdmin) {
      return errorResponse('Hints can only be unlocked while the CTF is live.', 403, 'EVENT_NOT_LIVE');
    }

    const chalRef = db.collection('ctfChallenges').doc(challengeId);
    const secretRef = db.collection('ctfSecrets').doc(challengeId);
    const unlockRef = db.collection('ctfHintUnlocks').doc(`${team.id}_${challengeId}_${hintId}`);
    const teamRef = db.collection('teams').doc(team.id);
    const scoreboardRef = db.collection('scoreboard').doc(team.id);

    const result = await db.runTransaction(async (tx) => {
      const [existingUnlock, chalSnap, secretSnap, teamSnap] = await Promise.all([
        tx.get(unlockRef),
        tx.get(chalRef),
        tx.get(secretRef),
        tx.get(teamRef),
      ]);

      if (!chalSnap.exists || !chalSnap.data().isActive) {
        throw Object.assign(new Error('Challenge not found.'), { status: 404, code: 'CHALLENGE_NOT_FOUND' });
      }
      if (!teamSnap.exists || teamSnap.data().banned) {
        throw Object.assign(new Error('Team is disqualified.'), { status: 403, code: 'TEAM_BANNED' });
      }

      if (existingUnlock.exists) {
        const u = existingUnlock.data();
        return {
          alreadyUnlocked: true,
          content: u.content || '',
          cost: Number(u.cost || 0),
          newScore: Number(teamSnap.data().score || 0),
          newHintSpend: Number(teamSnap.data().hintSpend || 0),
        };
      }

      const cData = chalSnap.data();
      const hints = Array.isArray(cData.hints) ? cData.hints : [];
      const hintMeta = hints.find((h, idx) => (h.id || `h${idx + 1}`) === hintId);
      if (!hintMeta) {
        throw Object.assign(new Error('Hint not found on this challenge.'), { status: 404, code: 'HINT_NOT_FOUND' });
      }

      const secretData = secretSnap.exists ? secretSnap.data() : {};
      const hintsContent = secretData.hintsContent || {};
      const content = hintsContent[hintId] || hintMeta.content || 'No hint text configured.';
      const cost = Math.max(0, Number(hintMeta.cost || 0));

      const tData = teamSnap.data();
      const prevScore = Number(tData.score || 0);
      const prevHintSpend = Number(tData.hintSpend || 0);
      const newHintSpend = prevHintSpend + cost;
      const newScore = Math.max(0, prevScore - cost);

      tx.set(unlockRef, {
        teamId: team.id,
        teamName: tData.name || team.name,
        challengeId,
        hintId,
        cost,
        content,
        unlockedByUid: user.uid,
        unlockedByEmail: user.email,
        unlockedAt: FieldValue.serverTimestamp(),
      });

      tx.update(teamRef, {
        score: newScore,
        hintSpend: newHintSpend,
      });

      if (!tData.isAdminTeam) {
        tx.set(
          scoreboardRef,
          {
            name: tData.name || team.name,
            score: newScore,
            solveCount: Number(tData.solveCount || 0),
          },
          { merge: true }
        );
      }

      return {
        alreadyUnlocked: false,
        content,
        cost,
        newScore,
        newHintSpend,
      };
    });

    return json({
      ok: true,
      ...result,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
