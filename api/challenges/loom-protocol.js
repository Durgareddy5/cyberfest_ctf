/**
 * CyberFest 2027 CTF — Challenge 13: Loom Protocol (Opaque 6-Node Stateless API)
 *
 * Opaque semantic nodes:
 *   ingress -> moire -> headers -> waveform -> wireframe -> cryptex
 *
 * Anti-AI Zero-Leakage Protocol:
 *   - No plaintext codes, harmonic frequencies, or cryptex target positions leaked in GET payloads.
 *   - Live edge policy sandbox (?node=headers&action=probe) and config serializer (?node=wireframe&action=serialize).
 *   - Zero timers; final verification checks all 5 non-ASCII cryptex ring positions.
 */
import crypto from 'node:crypto';
import { requirePlayerOrAdmin, handleApiError } from '../../lib/auth.js';
import {
  normalizeEventConfig,
  computeEventClock,
  generateDynamicTeamFlag,
} from '../../lib/scoring.js';
import { issueStageToken, requireStageClearance } from '../../lib/stage-tokens.js';
import {
  CHALLENGE_SLUG,
  FLAG_BODY_PREFIX,
  POLICY_OPTIONS,
  getLoomProtocolTeamSecrets,
  verifyConduitSwitchboard,
  buildScanimationPlate,
  evaluatePolicyProbe,
  buildLissajousReference,
  buildEdgeConfigBin,
  serializeConfigStream,
  buildCryptexRingsPayload,
} from '../../lib/challenges/loom-protocol-core.js';
import { json, errorResponse, readJsonBody, handleOptions } from '../../lib/http.js';

const NODE_TO_STAGE = {
  ingress: 1,
  moire: 2,
  headers: 3,
  waveform: 4,
  wireframe: 5,
  cryptex: 6,
};

const STAGE_TO_NODE = {
  1: 'ingress',
  2: 'moire',
  3: 'headers',
  4: 'waveform',
  5: 'wireframe',
  6: 'cryptex',
};

export function OPTIONS() {
  return handleOptions();
}

function resolveNode(url) {
  const n = (url.searchParams.get('node') || '').trim().toLowerCase();
  if (n && NODE_TO_STAGE[n]) return { stage: NODE_TO_STAGE[n], node: n };
  const s = Number(url.searchParams.get('stage') || 1);
  if (STAGE_TO_NODE[s]) return { stage: s, node: STAGE_TO_NODE[s] };
  return { stage: 0, node: n || 'unknown' };
}

async function ensureLiveOrAdmin(db, user) {
  if (user.isAdmin) return;
  const cfgSnap = await db.collection('ctfConfig').doc('event').get();
  const event = computeEventClock(normalizeEventConfig(cfgSnap.exists ? cfgSnap.data() : null));
  if (!event.canPlay) {
    throw Object.assign(new Error('The CTF Arena is not currently live.'), {
      status: 403,
      code: 'EVENT_NOT_LIVE',
    });
  }
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a || ''), 'utf8');
  const bb = Buffer.from(String(b || ''), 'utf8');
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

async function loadNodeHints(db, teamId, stage, node) {
  try {
    const chalSnap = await db.collection('ctfChallenges').doc(CHALLENGE_SLUG).get();
    if (!chalSnap.exists) return [];
    const allHints = Array.isArray(chalSnap.data().hints) ? chalSnap.data().hints : [];
    const matched = allHints.filter((h) => (h.node && h.node === node) || Number(h.stage) === stage);
    return Promise.all(
      matched.map(async (h) => {
        const unlockSnap = await db
          .collection('ctfHintUnlocks')
          .doc(`${teamId}_${CHALLENGE_SLUG}_${h.id}`)
          .get();
        return {
          id: h.id,
          label: h.label || 'Node Hint',
          cost: Number(h.cost || 0),
          unlocked: unlockSnap.exists,
          content: unlockSnap.exists ? unlockSnap.data().content || '' : null,
        };
      })
    );
  } catch {
    return [];
  }
}

export async function GET(request) {
  try {
    const { user, team, db } = await requirePlayerOrAdmin(request);
    await ensureLiveOrAdmin(db, user);

    const url = new URL(request.url);
    const { stage, node } = resolveNode(url);
    const download = url.searchParams.get('download') || '';

    if (!stage) return errorResponse('Unknown mission endpoint.', 404, 'UNKNOWN_NODE');
    requireStageClearance(request, CHALLENGE_SLUG, team.id, stage);

    if (stage === 5 && download === 'cfg') {
      const cfgBuf = buildEdgeConfigBin(team.id);
      return new Response(cfgBuf, {
        status: 200,
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': 'attachment; filename="loom_edge.cfg"',
          'Cache-Control': 'no-store',
        },
      });
    }

    const [hints, solveSnap] = await Promise.all([
      loadNodeHints(db, team.id, stage, node),
      db.collection('ctfSolves').doc(`${team.id}_${CHALLENGE_SLUG}`).get(),
    ]);

    const base = {
      ok: true,
      slug: CHALLENGE_SLUG,
      title: 'Loom Protocol',
      domain: 'WEB',
      difficulty: 'EASY',
      node,
      teamName: team.name,
      teamScore: team.score,
      solved: solveSnap.exists,
      hints,
    };

    if (stage === 1) {
      const sec = getLoomProtocolTeamSecrets(team.id);
      return json({
        ...base,
        nodeTitle: 'Fiber Conduit Switchboard',
        switchboard: sec.conduit.puzzle,
      });
    }

    if (stage === 2) {
      return json({
        ...base,
        nodeTitle: 'Barrier-Grid Scanimation Plate',
        ...buildScanimationPlate(team.id),
      });
    }

    if (stage === 3) {
      return json({
        ...base,
        nodeTitle: 'Zero-Trust Edge Policy Sandbox',
        options: POLICY_OPTIONS,
      });
    }

    if (stage === 4) {
      return json({
        ...base,
        nodeTitle: 'Lissajous Phase-Lock Scope',
        ...buildLissajousReference(team.id),
      });
    }

    if (stage === 5) {
      return json({
        ...base,
        nodeTitle: 'Unmarked Config Serializer',
        downloadUrl: `/api/challenges/${CHALLENGE_SLUG}?node=wireframe&download=cfg`,
      });
    }

    return json({
      ...base,
      nodeTitle: 'Mechanical Symbol Cryptex',
      ...buildCryptexRingsPayload(team.id),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request) {
  try {
    const { user, team, db } = await requirePlayerOrAdmin(request);
    await ensureLiveOrAdmin(db, user);

    const url = new URL(request.url);
    const { stage } = resolveNode(url);
    const action = (url.searchParams.get('action') || '').trim().toLowerCase();
    const body = await readJsonBody(request);

    if (!stage) return errorResponse('Unknown mission endpoint.', 404, 'UNKNOWN_NODE');
    requireStageClearance(request, CHALLENGE_SLUG, team.id, stage, body);

    const sec = getLoomProtocolTeamSecrets(team.id);

    // Stage 1: Verify 5x5 Fiber-Optic Conduit Switchboard
    if (stage === 1) {
      const result = verifyConduitSwitchboard(sec.conduit.puzzle, body.rotations);
      if (!result.solved) {
        return json({
          ok: true,
          verified: false,
          message: !result.reachedOut
            ? 'Circuit incomplete. Route fiber flow continuously from IN to OUT.'
            : result.repeatersHit < 3
              ? 'All 3 checksum repeaters must be energized along the path.'
              : 'Signal leak detected. Eliminate any open branch or short into a firewall block.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 1);
      return json({
        ok: true,
        verified: true,
        nextNode: 'moire',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/moire`,
        conduitTag: sec.conduitTag,
        message: `Fiber circuit energized cleanly (${sec.conduitTag}). Scanimation Plate unlocked.`,
      });
    }

    // Stage 2: Verify Barrier-Grid Scanimation 4-char code
    if (stage === 2) {
      const code = String(body.code || body.answer || '').trim().toUpperCase();
      if (!safeEqual(code, sec.slitCode)) {
        return json({
          ok: true,
          verified: false,
          message: 'Scanimation code mismatch. Tune the barrier pitch and slide the slit grating until decoy stripes disappear behind the bars.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 2);
      return json({
        ok: true,
        verified: true,
        nextNode: 'headers',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/headers`,
        slitCode: sec.slitCode,
        message: `Interlaced frame isolated (${sec.slitCode}). Edge Policy Sandbox unlocked.`,
      });
    }

    // Stage 3A: Live Policy Sandbox Probe (coupled pairs + trace Hamming delta)
    if (stage === 3 && action === 'probe') {
      const evalRes = evaluatePolicyProbe(sec.policy, {
        tier: String(body.tier || ''),
        region: String(body.region || ''),
        proto: String(body.proto || ''),
        cache: String(body.cache || ''),
        traceMask: Number(body.traceMask ?? 0) & 0x0f,
      });
      return json({
        ok: true,
        routeStatus: evalRes.routeStatus,
        wireStatus: evalRes.wireStatus,
        traceStatus: evalRes.traceStatus,
        allMatch: evalRes.allMatch,
        ...(evalRes.allMatch ? { policyToken: sec.policyToken } : {}),
      });
    }

    // Stage 3B: Verify Edge Policy Handshake
    if (stage === 3) {
      const evalRes = evaluatePolicyProbe(sec.policy, {
        tier: String(body.tier || ''),
        region: String(body.region || ''),
        proto: String(body.proto || ''),
        cache: String(body.cache || ''),
        traceMask: Number(body.traceMask ?? 0) & 0x0f,
      });
      if (!evalRes.allMatch) {
        return json({
          ok: true,
          verified: false,
          message: 'Policy handshake rejected. Isolate all three subsystems via the sandbox probe until every LED reports 200 OK.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 3);
      return json({
        ok: true,
        verified: true,
        nextNode: 'waveform',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/waveform`,
        policyToken: sec.policyToken,
        message: `Edge policy authenticated (${sec.policyToken}). Lissajous Phase-Lock Scope unlocked.`,
      });
    }

    // Stage 4: Verify Dual-Oscillator Lissajous Harmonic Ratio & Phase
    if (stage === 4) {
      const fX = Math.round(Number(body.fX));
      const fY = Math.round(Number(body.fY));
      const phaseDeg = ((Math.round(Number(body.phaseDeg)) % 360) + 360) % 360;
      const target = sec.lissajous;
      const match = fX === target.fX && fY === target.fY && Math.abs(phaseDeg - target.phaseDeg) <= 2;
      if (!match) {
        return json({
          ok: true,
          verified: false,
          message: 'Phase-lock rejected. Align both the harmonic ribbon geometry AND the moving start-phase bead with the amber reference trace.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 4);
      return json({
        ok: true,
        verified: true,
        nextNode: 'wireframe',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/wireframe`,
        lissajousTag: sec.lissajousTag,
        message: `Harmonic lock achieved (${sec.lissajousTag}). Config Serializer Bay unlocked.`,
      });
    }

    // Stage 5A: Live Unmarked Config Serializer Port (2..16 bytes, even length)
    if (stage === 5 && action === 'serialize') {
      const hex = String(body.inputHex || '').replace(/[^0-9a-fA-F]/g, '').toLowerCase();
      if (!hex || hex.length < 4 || hex.length > 32 || hex.length % 4 !== 0) {
        return errorResponse('Provide 2 to 16 bytes (4, 8, 12, ... 32 hex chars).', 400, 'INVALID_CFG_LEN');
      }
      const inBuf = Buffer.from(hex, 'hex');
      const outBuf = serializeConfigStream(inBuf, sec.affineParams);
      return json({
        ok: true,
        inputHex: inBuf.toString('hex'),
        outputHex: outBuf.toString('hex'),
      });
    }

    // Stage 5B: Verify Config Token decrypted from loom_edge.cfg
    if (stage === 5) {
      const tok = String(body.configToken || body.answer || '').trim().toLowerCase().replace(/^0x/, '');
      if (!safeEqual(tok, sec.configToken)) {
        return json({
          ok: true,
          verified: false,
          message: 'Config token mismatch. Probe the serializer port with 2-byte words to deduce its transform, then invert loom_edge.cfg.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 5);
      return json({
        ok: true,
        verified: true,
        nextNode: 'cryptex',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/cryptex`,
        configToken: sec.configToken,
        message: `Edge config verified (${sec.configToken}). Retain your CRYPTEX_STEPS — Mechanical Symbol Cryptex unlocked.`,
      });
    }

    // Stage 6: Verify 5-Ring Non-ASCII Mechanical Cryptex Detent Positions
    if (stage === 6) {
      const positions = Array.isArray(body.positions) ? body.positions : [];
      if (positions.length !== 5) {
        return errorResponse('Provide all 5 cryptex ring positions.', 400, 'INVALID_CRYPTEX');
      }
      const norm = positions.map((p) => ((Math.round(Number(p)) % 8) + 8) % 8);
      let lockedCount = 0;
      for (let i = 0; i < 5; i++) {
        if (norm[i] === sec.rings[i].targetPos) lockedCount++;
      }
      if (lockedCount < 5) {
        return json({
          ok: true,
          verified: false,
          lockedCount,
          message: `Mechanical tumbler jammed (${lockedCount}/5 pins engaged). Locate each ring's engraved diamond notch and step by the signed CRYPTEX_STEPS offset.`,
        });
      }
      const flag = generateDynamicTeamFlag(CHALLENGE_SLUG, team.id, FLAG_BODY_PREFIX);
      return json({
        ok: true,
        verified: true,
        lockedCount: 5,
        flag,
        message: 'All 5 brass escapement pins released. Loom Protocol opened — unique team flag released.',
      });
    }

    return errorResponse('Unsupported node.', 400, 'UNKNOWN_NODE');
  } catch (err) {
    return handleApiError(err);
  }
}
