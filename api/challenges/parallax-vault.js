/**
 * CyberFest 2027 CTF — Challenge 11: Parallax Vault (Opaque 6-Node Stateless API)
 *
 * Opaque semantic nodes:
 *   ingress -> kinetic -> optics -> signal -> probe -> lightbox
 *
 * Anti-AI Zero-Leakage Protocol:
 *   - No plaintext glyph/code ever sent in GET JSON payloads.
 *   - Live hardware transducer probe (?node=probe&action=test) accepts 4..16 bytes hex.
 *   - Zero timers; final verification checks both visual glyph AND optical plate alignment.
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
  getParallaxVaultTeamSecrets,
  buildAnamorphicPointCloud,
  buildKineticNoisePayload,
  verifyOpticsBench,
  buildStereoPhaseWav,
  buildSpecimenBin,
  transduceStream,
  buildNaorShamirPlates,
} from '../../lib/challenges/parallax-vault-core.js';
import { json, errorResponse, readJsonBody, handleOptions } from '../../lib/http.js';

const NODE_TO_STAGE = {
  ingress: 1,
  kinetic: 2,
  optics: 3,
  signal: 4,
  probe: 5,
  lightbox: 6,
};

const STAGE_TO_NODE = {
  1: 'ingress',
  2: 'kinetic',
  3: 'optics',
  4: 'signal',
  5: 'probe',
  6: 'lightbox',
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

    // Binary Downloads
    if (stage === 4 && download === 'wav') {
      const wavBuf = buildStereoPhaseWav(team.id);
      return new Response(wavBuf, {
        status: 200,
        headers: {
          'Content-Type': 'audio/wav',
          'Content-Disposition': 'attachment; filename="carrier_capture.wav"',
          'Cache-Control': 'no-store',
        },
      });
    }

    if (stage === 5 && download === 'bin') {
      const binBuf = buildSpecimenBin(team.id);
      return new Response(binBuf, {
        status: 200,
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': 'attachment; filename="specimen.bin"',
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
      title: 'Parallax Vault',
      domain: 'FORENSICS',
      difficulty: 'HARD',
      node,
      teamName: team.name,
      teamScore: team.score,
      solved: solveSnap.exists,
      hints,
    };

    if (stage === 1) {
      const cloud = buildAnamorphicPointCloud(team.id);
      return json({
        ...base,
        nodeTitle: 'Anamorphic Starfield',
        points: cloud.points,
        initYawDeg: cloud.initYawDeg,
        initPitchDeg: cloud.initPitchDeg,
      });
    }

    if (stage === 2) {
      const kinetic = buildKineticNoisePayload(team.id);
      return json({
        ...base,
        nodeTitle: 'Kinetic Strobe Field',
        width: kinetic.width,
        height: kinetic.height,
        seedHex: kinetic.seedHex,
        maskedBitsB64: kinetic.maskedBitsB64,
      });
    }

    if (stage === 3) {
      const sec = getParallaxVaultTeamSecrets(team.id);
      return json({
        ...base,
        nodeTitle: 'Dual-Beam Optics Bench',
        bench: sec.optics.puzzle,
      });
    }

    if (stage === 4) {
      return json({
        ...base,
        nodeTitle: 'Phase-Locked Audio Deck',
        audioUrl: `/api/challenges/${CHALLENGE_SLUG}?node=signal&download=wav`,
      });
    }

    if (stage === 5) {
      return json({
        ...base,
        nodeTitle: 'Unmarked Hardware Transducer',
        downloadUrl: `/api/challenges/${CHALLENGE_SLUG}?node=probe&download=bin`,
      });
    }

    // Stage 6: Naor-Shamir (3, 3) Visual Cryptography Lightbox
    const plates = buildNaorShamirPlates(team.id);
    return json({
      ...base,
      nodeTitle: 'Tri-Plate Optical Lightbox',
      size: plates.size,
      plateAlphaB64: plates.plateAlphaB64,
      plateBetaB64: plates.plateBetaB64,
      plateGammaB64: plates.plateGammaB64,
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

    const sec = getParallaxVaultTeamSecrets(team.id);

    // Stage 1: Verify 3D Anamorphic Constellation 4-char code
    if (stage === 1) {
      const code = String(body.code || body.answer || '').trim().toUpperCase();
      if (!safeEqual(code, sec.constellationCode)) {
        return json({
          ok: true,
          verified: false,
          message: 'Parallax signature mismatch. Orbit the starfield until the scattered depth nodes lock into legibility.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 1);
      return json({
        ok: true,
        verified: true,
        nextNode: 'kinetic',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/kinetic`,
        constellationCode: sec.constellationCode,
        message: `Viewing axis locked (${sec.constellationCode}). Kinetic Strobe Field unlocked.`,
      });
    }

    // Stage 2: Verify 60 FPS Kinetic Motion-in-Noise 4-char code
    if (stage === 2) {
      const code = String(body.code || body.answer || '').trim().toUpperCase();
      if (!safeEqual(code, sec.kineticCode)) {
        return json({
          ok: true,
          verified: false,
          message: 'Strobe code mismatch. Adjust the differential drift velocity until the figure separates from the background noise.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 2);
      return json({
        ok: true,
        verified: true,
        nextNode: 'optics',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/optics`,
        kineticCode: sec.kineticCode,
        message: `Kinetic figure isolated (${sec.kineticCode}). Dual-Beam Optics Bench unlocked.`,
      });
    }

    // Stage 3: Verify 7x7 Dual-Laser Mirror Optics Bench
    if (stage === 3) {
      const result = verifyOpticsBench(sec.optics.puzzle, body.mirrorStates);
      if (!result.solved) {
        return json({
          ok: true,
          verified: false,
          message: 'Optical lock failed. Route both Ice and Amber beams cleanly into their matching receivers without striking any baffle.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 3);
      return json({
        ok: true,
        verified: true,
        nextNode: 'signal',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/signal`,
        opticsRelayTag: sec.opticsRelayTag,
        message: `Dual-beam cavity locked (${sec.opticsRelayTag}). Phase-Locked Audio Deck unlocked.`,
      });
    }

    // Stage 4: Verify Stereo Phase-Cancellation Morse Beacon code
    if (stage === 4) {
      const code = String(body.code || body.answer || '').trim().toUpperCase();
      if (!safeEqual(code, sec.signalCode)) {
        return json({
          ok: true,
          verified: false,
          message: 'Carrier beacon mismatch. Check your stereo phase matrix and narrow the bandpass filter onto the isolated carrier.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 4);
      return json({
        ok: true,
        verified: true,
        nextNode: 'probe',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/probe`,
        signalCode: sec.signalCode,
        message: `Differential beacon decoded (${sec.signalCode}). Hardware Transducer Bay unlocked.`,
      });
    }

    // Stage 5A: Live Hardware Transducer Diagnostic Probe (4..16 bytes hex)
    if (stage === 5 && action === 'test') {
      const hex = String(body.inputHex || '').replace(/[^0-9a-fA-F]/g, '').toLowerCase();
      if (!hex || hex.length < 8 || hex.length > 32 || hex.length % 8 !== 0) {
        return errorResponse('Probe requires 4, 8, 12, or 16 bytes (8, 16, 24, or 32 hex chars).', 400, 'INVALID_PROBE_LEN');
      }
      const inBuf = Buffer.from(hex, 'hex');
      const outBuf = transduceStream(inBuf, sec.transducerParams);
      return json({
        ok: true,
        inputHex: inBuf.toString('hex'),
        outputHex: outBuf.toString('hex'),
      });
    }

    // Stage 5B: Verify Specimen Key decrypted from specimen.bin
    if (stage === 5) {
      const key = String(body.specimenKey || body.answer || '').trim().toLowerCase().replace(/^0x/, '');
      if (!safeEqual(key, sec.specimenKey)) {
        return json({
          ok: true,
          verified: false,
          message: 'Specimen key mismatch. Probe the transducer to characterize its block transform, then invert specimen.bin.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 5);
      return json({
        ok: true,
        verified: true,
        nextNode: 'lightbox',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/lightbox`,
        specimenKey: sec.specimenKey,
        message: `Specimen record authenticated (${sec.specimenKey}). Retain the plate calibration values — Tri-Plate Optical Lightbox unlocked.`,
      });
    }

    // Stage 6: Verify Naor-Shamir (3, 3) Optical Lightbox glyph + plate alignment
    if (stage === 6) {
      const glyph = String(body.glyphCode || body.answer || '').trim().toUpperCase();
      const rot1 = ((Number(body.rot1) % 360) + 360) % 360;
      const dx1 = Number(body.dx1);
      const dy1 = Number(body.dy1);
      const dx2 = Number(body.dx2);
      const dy2 = Number(body.dy2);

      const lb = sec.lightbox;
      const aligned =
        rot1 === lb.targetRot1 &&
        dx1 === lb.targetDx1 &&
        dy1 === lb.targetDy1 &&
        dx2 === lb.targetDx2 &&
        dy2 === lb.targetDy2;

      if (!aligned || !safeEqual(glyph, sec.lightboxGlyph)) {
        return json({
          ok: true,
          verified: false,
          message: aligned
            ? 'Plate alignment verified, but the superimposed optical glyph does not match. Inspect the lightbox readout carefully.'
            : 'Optical plate registration or glyph mismatch. Align Plates α and β to their calibrated rotation and shifts until the snow cancels into clear glyphs.',
        });
      }

      const flag = generateDynamicTeamFlag(CHALLENGE_SLUG, team.id, FLAG_BODY_PREFIX);
      return json({
        ok: true,
        verified: true,
        flag,
        message: 'Tri-Plate superposition verified. Parallax Vault opened — unique team flag released.',
      });
    }

    return errorResponse('Unsupported node.', 400, 'UNKNOWN_NODE');
  } catch (err) {
    return handleApiError(err);
  }
}
