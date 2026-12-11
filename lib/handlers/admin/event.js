import { getDb, FieldValue } from '../../firebase-admin.js';
import { requireAdmin, handleApiError } from '../../auth.js';
import { normalizeEventConfig, computeEventClock } from '../../scoring.js';
import { logAdminAction } from '../../audit.js';
import { captureFrozenStandings, invalidateScoreboard } from '../../scoreboard.js';
import { json, errorResponse, readJsonBody, handleOptions } from '../../http.js';

export function OPTIONS() {
  return handleOptions();
}

export async function GET(request) {
  try {
    await requireAdmin(request);
    const db = getDb();
    const snap = await db.collection('ctfConfig').doc('event').get();
    const config = normalizeEventConfig(snap.exists ? snap.data() : null);
    return json({ ok: true, event: computeEventClock(config) });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request) {
  try {
    const admin = await requireAdmin(request);
    const body = await readJsonBody(request);
    const action = String(body.action || 'update_config').trim();
    const db = getDb();
    const ref = db.collection('ctfConfig').doc('event');
    const result = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const current = normalizeEventConfig(snap.exists ? snap.data() : null);
      const nowMs = Date.now();

      let next = { ...current };

      if (action === 'start') {
        const durationMin = Math.max(5, Number(body.durationMinutes || current.durationMinutes || 1050));
        next.status = 'live';
        next.durationMinutes = durationMin;
        next.startTimeMs = nowMs;
        next.endTimeMs = nowMs + durationMin * 60 * 1000;
        next.pausedAtMs = null;
        next.totalPausedMs = 0;
      } else if (action === 'pause') {
        if (current.status !== 'live') {
          return errorResponse('Can only pause a live event.', 400, 'INVALID_STATE');
        }
        next.status = 'paused';
        next.pausedAtMs = nowMs;
      } else if (action === 'resume') {
        if (current.status !== 'paused') {
          return errorResponse('Can only resume a paused event.', 400, 'INVALID_STATE');
        }
        const pausedDelta = current.pausedAtMs ? Math.max(0, nowMs - current.pausedAtMs) : 0;
        next.status = 'live';
        next.totalPausedMs = Number(current.totalPausedMs || 0) + pausedDelta;
        next.endTimeMs = (current.endTimeMs || nowMs + current.durationMinutes * 60 * 1000) + pausedDelta;
        next.pausedAtMs = null;
      } else if (action === 'end') {
        next.status = 'ended';
        next.endTimeMs = nowMs;
        next.pausedAtMs = null;
      } else if (action === 'reset_pre_event') {
        next.status = 'pre_event';
        next.startTimeMs = null;
        next.endTimeMs = null;
        next.pausedAtMs = null;
        next.totalPausedMs = 0;
      } else if (action === 'extend') {
        const addMinutes = Number(body.addMinutes || 0);
        if (!addMinutes || Math.abs(addMinutes) > 1440) {
          return errorResponse('addMinutes must be non-zero (within ±1440 min).', 400, 'INVALID_DURATION');
        }
        const baseEnd = current.endTimeMs || nowMs;
        next.endTimeMs = Math.max(nowMs + 60_000, baseEnd + addMinutes * 60 * 1000);
        next.durationMinutes = Math.max(5, Number(current.durationMinutes || 1050) + addMinutes);
      } else if (action === 'update_config') {
        if (body.eventName) next.eventName = String(body.eventName).trim();
        if (body.durationMinutes !== undefined) {
          next.durationMinutes = Math.max(5, Number(body.durationMinutes));
        }
        if (body.scheduledStartMs !== undefined) {
          next.scheduledStartMs = Number(body.scheduledStartMs);
        }
        if (body.scheduledEndMs !== undefined) {
          next.scheduledEndMs = Number(body.scheduledEndMs);
        }
        if (body.scoreboardFrozen !== undefined) {
          next.scoreboardFrozen = Boolean(body.scoreboardFrozen);
        }
        if (body.scoring && typeof body.scoring === 'object') {
          next.scoring = {
            easy: {
              basePoints: Math.max(0, Number(body.scoring.easy?.basePoints ?? current.scoring.easy.basePoints)),
              firstBloodBonus: Math.max(0, Number(body.scoring.easy?.firstBloodBonus ?? current.scoring.easy.firstBloodBonus)),
            },
            medium: {
              basePoints: Math.max(0, Number(body.scoring.medium?.basePoints ?? current.scoring.medium.basePoints)),
              firstBloodBonus: Math.max(0, Number(body.scoring.medium?.firstBloodBonus ?? current.scoring.medium.firstBloodBonus)),
            },
            hard: {
              basePoints: Math.max(0, Number(body.scoring.hard?.basePoints ?? current.scoring.hard.basePoints)),
              firstBloodBonus: Math.max(0, Number(body.scoring.hard?.firstBloodBonus ?? current.scoring.hard.firstBloodBonus)),
            },
          };
        }
      } else {
        return errorResponse(`Unknown action: ${action}`, 400, 'UNKNOWN_ACTION');
      }

      const numericValues = [next.durationMinutes, next.scheduledStartMs, next.scheduledEndMs,
        ...Object.values(next.scoring).flatMap(tier => [tier.basePoints, tier.firstBloodBonus])];
      if (numericValues.some(value => value !== null && !Number.isFinite(value))) {
        return errorResponse('Clock and scoring values must be finite numbers.', 400, 'INVALID_CONFIG');
      }
      if (next.scoreboardFrozen && (!current.scoreboardFrozen || !current.scoreboardSnapshotId)) {
        next.scoreboardSnapshotId = await captureFrozenStandings(tx, db);
      } else if (!next.scoreboardFrozen) {
        next.scoreboardSnapshotId = null;
      }

      tx.set(ref,
        {
          ...next,
          updatedBy: admin.email,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      return next;
    });
    if (result instanceof Response) return result;
    const next = result;
    invalidateScoreboard(db);

    await logAdminAction(db, admin, `event.${action}`, {
      status: next.status,
      durationMinutes: next.durationMinutes,
      scoreboardFrozen: next.scoreboardFrozen,
    });

    return json({ ok: true, event: computeEventClock(next) });
  } catch (err) {
    return handleApiError(err);
  }
}
