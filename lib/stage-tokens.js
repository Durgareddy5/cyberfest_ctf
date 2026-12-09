/**
 * CyberFest 2027 CTF — Stateless Team-Bound Stage Pass Token Engine.
 *
 * Prevents URL-skipping & cross-team pass sharing across the 6 sequential pages:
 *   T_k = HMAC_SHA256(FLAG_PEPPER, "cf27:stage:v1:<slug>:<teamId>:<stage>")
 *
 * A team cannot open Stage (k+1) unless they present their own valid T_k earned
 * by solving Stage k on their own team-unique instance.
 */
import crypto from 'node:crypto';

export function issueStageToken(slug, teamId, completedStage) {
  const pepper = process.env.FLAG_PEPPER || 'cyberfest-2027-dev-pepper-change-me';
  return crypto
    .createHmac('sha256', pepper)
    .update(`cf27:stage:v1:${String(slug).trim()}:${String(teamId).trim()}:${Number(completedStage)}`)
    .digest('hex')
    .slice(0, 40);
}

export function verifyStageToken(token, slug, teamId, requiredCompletedStage) {
  if (requiredCompletedStage <= 0) return true;
  if (typeof token !== 'string' || !token.trim()) return false;
  const expected = issueStageToken(slug, teamId, requiredCompletedStage);
  const a = Buffer.from(token.trim().toLowerCase(), 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function extractStageToken(request, body = null) {
  const headerToken = request.headers.get('x-stage-token') || request.headers.get('X-Stage-Token');
  if (headerToken) return headerToken.trim();
  const url = new URL(request.url);
  const qToken = url.searchParams.get('token');
  if (qToken) return qToken.trim();
  if (body && typeof body.stageToken === 'string') return body.stageToken.trim();
  return '';
}

export function requireStageClearance(request, slug, teamId, targetStage, body = null) {
  const stage = Number(targetStage);
  if (!Number.isInteger(stage) || stage < 1 || stage > 6) {
    throw Object.assign(new Error('Invalid stage number (must be 1..6).'), {
      status: 400,
      code: 'INVALID_STAGE',
    });
  }
  if (stage === 1) return true;

  const token = extractStageToken(request, body);
  const requiredPrev = stage - 1;
  if (!verifyStageToken(token, slug, teamId, requiredPrev)) {
    throw Object.assign(
      new Error(`Stage ${stage} is cryptographically locked. Complete Stage ${requiredPrev} with your team first.`),
      { status: 403, code: 'STAGE_LOCKED', requiredStage: requiredPrev }
    );
  }
  return true;
}
