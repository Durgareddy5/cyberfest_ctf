import { FieldValue } from '../../firebase-admin.js';
import { requireTeamPlayer, handleApiError } from '../../auth.js';
import {
  normalizeEventConfig,
  computeEventClock,
  getChallengeTierDefaults,
  validateFlagFormat,
  hashFlag,
  verifyFlagHash,
  verifyDynamicTeamFlag,
  detectStolenTeamFlag,
} from '../../scoring.js';
import { checkSubmissionRateLimit } from '../../rate-limit.js';
import { readTeamProjection, updateProjection, invalidateScoreboard } from '../../scoreboard.js';
import { json, errorResponse, readJsonBody, getClientIp, handleOptions } from '../../http.js';

export function OPTIONS() {
  return handleOptions();
}

export async function POST(request) {
  try {
    const { user, team, db } = await requireTeamPlayer(request);
    const body = await readJsonBody(request);
    const challengeId = String(body.challengeId || '').trim();
    const submittedFlag = String(body.flag || '').trim();

    if (!challengeId) {
      return errorResponse('Missing challengeId.', 400, 'MISSING_CHALLENGE');
    }
    if (!submittedFlag) {
      return errorResponse('Please enter a flag.', 400, 'MISSING_FLAG');
    }
    if (!validateFlagFormat(submittedFlag)) {
      return errorResponse('Invalid flag format. Flags must match DDC{...}.', 400, 'INVALID_FLAG_FORMAT');
    }

    // 1. Authoritative server clock check (Admins can test in Player Room anytime)
    const cfgSnap = await db.collection('ctfConfig').doc('event').get();
    const eventConfig = normalizeEventConfig(cfgSnap.exists ? cfgSnap.data() : null);
    const event = computeEventClock(eventConfig);
    if (!event.canPlay && !user.isAdmin) {
      return errorResponse(
        event.effectiveStatus === 'paused'
          ? 'Submissions are paused by CTF Administration.'
          : event.effectiveStatus === 'ended'
          ? 'The CTF has ended. Submissions are closed.'
          : 'The CTF has not started yet.',
        403,
        'EVENT_NOT_LIVE'
      );
    }

    // 2. Sliding-window rate limit
    const rate = await checkSubmissionRateLimit(db, team.id, challengeId);
    if (!rate.allowed) {
      return errorResponse(
        `${rate.reason} Retry in ${rate.retryAfterSec}s.`,
        429,
        'RATE_LIMITED',
        { retryAfterSec: rate.retryAfterSec }
      );
    }

    // 3. Verify challenge & secret exist
    const [chalSnap, secretSnap] = await Promise.all([
      db.collection('ctfChallenges').doc(challengeId).get(),
      db.collection('ctfSecrets').doc(challengeId).get(),
    ]);

    if (!chalSnap.exists || !chalSnap.data().isActive) {
      return errorResponse('Challenge not found or inactive.', 404, 'CHALLENGE_NOT_FOUND');
    }
    if (!secretSnap.exists) {
      return errorResponse('Challenge flag validator is not configured yet.', 503, 'FLAG_NOT_CONFIGURED');
    }

    const secret = secretSnap.data();
    const flagMode = secret.flagMode === 'dynamic_team' ? 'dynamic_team' : 'static';
    let isCorrect = false;
    let stolenFrom = null;

    if (flagMode === 'dynamic_team') {
      const bodyPrefix = secret.flagBodyPrefix || challengeId;
      isCorrect = verifyDynamicTeamFlag(submittedFlag, challengeId, team.id, bodyPrefix);
      if (!isCorrect) {
        const allTeamsSnap = await db.collection('teams').get();
        const allTeams = allTeamsSnap.docs.map((d) => ({ id: d.id, name: d.data().name || d.id }));
        stolenFrom = detectStolenTeamFlag(submittedFlag, challengeId, team.id, bodyPrefix, allTeams);
      }
    } else {
      if (!secret.flagHash) {
        return errorResponse('Challenge flag validator is not configured yet.', 503, 'FLAG_NOT_CONFIGURED');
      }
      isCorrect = verifyFlagHash(submittedFlag, secret.flagHash, Boolean(secret.caseInsensitive));
    }

    const submittedHash = hashFlag(submittedFlag, Boolean(secret.caseInsensitive));
    const clientIp = getClientIp(request);

    // 4. Audit log EVERY submission attempt (anti-cheat & forensics)
    await db.collection('ctfSubmissions').add({
      teamId: team.id,
      teamName: team.name,
      challengeId,
      challengeTitle: chalSnap.data().title || challengeId,
      uid: user.uid,
      email: user.email,
      playerName: user.name,
      submittedHash,
      isCorrect,
      flagTheftDetected: Boolean(stolenFrom),
      ip: clientIp,
      createdAt: FieldValue.serverTimestamp(),
    });

    // 4b. If another team's unique dynamic flag was submitted, record a CRITICAL FLAG_THEFT alert silently
    if (stolenFrom) {
      await db.collection('ctfAntiCheatAlerts').add({
        type: 'FLAG_THEFT',
        severity: 'critical',
        challengeId,
        challengeTitle: chalSnap.data().title || challengeId,
        suspectTeamId: team.id,
        suspectTeamName: team.name,
        suspectEmail: user.email,
        victimTeamId: stolenFrom.victimTeamId,
        victimTeamName: stolenFrom.victimTeamName,
        ip: clientIp,
        message: `CRITICAL FLAG THEFT: "${team.name}" (${user.email}) submitted "${stolenFrom.victimTeamName}"'s unique dynamic flag on "${chalSnap.data().title || challengeId}"!`,
        createdAt: FieldValue.serverTimestamp(),
      });
    }

    if (!isCorrect) {
      return json(
        {
          ok: true,
          correct: false,
          message: 'Incorrect flag. Keep digging.',
        },
        200
      );
    }

    // 5. Atomic Firestore Transaction: prevent double solve + atomic First Blood + score update
    const solveDocId = `${team.id}_${challengeId}`;
    const solveRef = db.collection('ctfSolves').doc(solveDocId);
    const chalRef = db.collection('ctfChallenges').doc(challengeId);
    const teamRef = db.collection('teams').doc(team.id);
    const scoreboardRef = db.collection('scoreboard').doc(team.id);

    const txResult = await db.runTransaction(async (tx) => {
      const [existingSolve, freshChal, freshTeam, freshConfig] = await Promise.all([
        tx.get(solveRef),
        tx.get(chalRef),
        tx.get(teamRef),
        tx.get(db.collection('ctfConfig').doc('event')),
      ]);

      if (existingSolve.exists) {
        return { alreadySolved: true };
      }
      if (!freshChal.exists || !freshChal.data().isActive) {
        throw Object.assign(new Error('Challenge is no longer active.'), { status: 404, code: 'CHALLENGE_NOT_FOUND' });
      }
      if (!freshTeam.exists || freshTeam.data().banned) {
        throw Object.assign(new Error('Team is disqualified or missing.'), { status: 403, code: 'TEAM_BANNED' });
      }

      const cData = freshChal.data();
      const tData = freshTeam.data();
      const currentConfig = normalizeEventConfig(freshConfig.exists ? freshConfig.data() : null);
      if (!user.isAdmin && !computeEventClock(currentConfig).canPlay) {
        throw Object.assign(new Error('Submissions are closed or paused.'), { status: 403, code: 'EVENT_NOT_LIVE' });
      }
      const defaults = getChallengeTierDefaults(cData.difficulty, currentConfig);

      const isAdminTestTeam = Boolean(tData.isAdminTeam);
      const basePoints = Number(cData.basePoints ?? defaults.basePoints);
      const firstBloodBonus = Number(cData.firstBloodBonus ?? defaults.firstBloodBonus);
      const prevSolveCount = Number(cData.solveCount || 0);
      // Admin play-test teams never steal First Blood or inflate public student solve counts!
      const isFirstBlood = !isAdminTestTeam && prevSolveCount === 0 && !cData.firstBloodTeamId;
      const awardedBonus = isFirstBlood ? firstBloodBonus : 0;
      const awardedPoints = basePoints + awardedBonus;

      const newScore = Math.max(0, Number(tData.score || 0) + awardedPoints);
      const newSolveCount = Number(tData.solveCount || 0) + 1;
      const nowServerTs = FieldValue.serverTimestamp();
      const projection = !isAdminTestTeam ? await readTeamProjection(tx, db, team.id, tData) : null;
      const solvedAt = Date.now();

      tx.set(solveRef, {
        teamId: team.id,
        teamName: tData.name || team.name,
        challengeId,
        challengeTitle: cData.title || challengeId,
        domain: cData.domain || 'web',
        difficulty: cData.difficulty || 'easy',
        solvedByUid: user.uid,
        solvedByEmail: user.email,
        solvedByName: user.name,
        basePoints,
        firstBloodBonus: awardedBonus,
        awardedPoints,
        isFirstBlood,
        isAdminTeam: isAdminTestTeam,
        solvedAt: nowServerTs,
      });

      if (!isAdminTestTeam) {
        const chalUpdate = {
          solveCount: prevSolveCount + 1,
        };
        if (isFirstBlood) {
          chalUpdate.firstBloodTeamId = team.id;
          chalUpdate.firstBloodTeamName = tData.name || team.name;
          chalUpdate.firstBloodAt = nowServerTs;
        }
        tx.update(chalRef, chalUpdate);
      }

      tx.update(teamRef, {
        score: newScore,
        solveCount: newSolveCount,
        lastSolveAt: nowServerTs,
        progressVersion: FieldValue.increment(1),
      });

      if (!isAdminTestTeam) {
        tx.set(
          scoreboardRef,
          updateProjection(projection, team.id, {
            ...tData, score: newScore, solveCount: newSolveCount, lastSolveAt: solvedAt,
          }, { solve: {
            challengeId, challengeTitle: cData.title || challengeId, domain: cData.domain || 'web',
            difficulty: cData.difficulty || 'easy', isFirstBlood, bonus: awardedBonus,
            awardedPoints, solvedAt,
          } }, solvedAt)
        );
      }

      if (isFirstBlood) {
        tx.set(db.collection('ctfAnnouncements').doc(`first-blood-${challengeId}`), {
          title: `FIRST BLOOD · ${cData.title || challengeId}`,
          message: `${tData.name || team.name} drew First Blood on "${cData.title || challengeId}" (+${awardedPoints} pts incl. +${awardedBonus} bonus)!`,
          severity: 'first_blood', pinned: false, createdBy: 'SYSTEM', createdAt: nowServerTs,
        });
      }

      return {
        alreadySolved: false,
        isFirstBlood,
        basePoints,
        firstBloodBonus: awardedBonus,
        awardedPoints,
        newScore,
        newSolveCount,
        challengeTitle: cData.title || challengeId,
        teamName: tData.name || team.name,
      };
    });

    invalidateScoreboard(db);

    if (txResult.alreadySolved) {
      return json({
        ok: true,
        correct: true,
        alreadySolved: true,
        message: 'Your team has already captured this flag.',
      });
    }

    return json({
      ok: true,
      correct: true,
      alreadySolved: false,
      isFirstBlood: txResult.isFirstBlood,
      basePoints: txResult.basePoints,
      firstBloodBonus: txResult.firstBloodBonus,
      awardedPoints: txResult.awardedPoints,
      newScore: txResult.newScore,
      newSolveCount: txResult.newSolveCount,
      message: txResult.isFirstBlood
        ? `FIRST BLOOD! Flag captured (+${txResult.awardedPoints} pts).`
        : `Flag captured! (+${txResult.awardedPoints} pts).`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
