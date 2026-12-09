/**
 * CyberFest 2027 CTF — Challenge 12: Helios Archive (Opaque 6-Node Stateless API)
 *
 * Opaque semantic nodes:
 *   ingress -> chromatic -> orbit -> waterfall -> dossier -> sculpture
 *
 * Anti-AI Zero-Leakage Protocol:
 *   - No plaintext secrets leaked in GET payloads.
 *   - Live telemetry bus encoder probe (?node=dossier&action=encode).
 *   - Zero timers; final verification checks both shadow seal & dual-spotlight calibration.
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
  getHeliosArchiveTeamSecrets,
  buildPeriscopePayload,
  buildSpectralPlate,
  buildOrbitalPayload,
  buildSpectrogramWav,
  buildTelemetryDump,
  encodeTelemetryPacket,
  buildDichroicSculpture,
} from '../../lib/challenges/helios-archive-core.js';
import { json, errorResponse, readJsonBody, handleOptions } from '../../lib/http.js';

const NODE_TO_STAGE = {
  ingress: 1,
  chromatic: 2,
  orbit: 3,
  waterfall: 4,
  dossier: 5,
  sculpture: 6,
};

const STAGE_TO_NODE = {
  1: 'ingress',
  2: 'chromatic',
  3: 'orbit',
  4: 'waterfall',
  5: 'dossier',
  6: 'sculpture',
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
      const wavBuf = buildSpectrogramWav(team.id);
      return new Response(wavBuf, {
        status: 200,
        headers: {
          'Content-Type': 'audio/wav',
          'Content-Disposition': 'attachment; filename="beacon_waterfall.wav"',
          'Cache-Control': 'no-store',
        },
      });
    }

    if (stage === 5 && download === 'tlm') {
      const tlmBuf = buildTelemetryDump(team.id);
      return new Response(tlmBuf, {
        status: 200,
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': 'attachment; filename="helios_pass.tlm"',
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
      title: 'Helios Archive',
      domain: 'OSINT',
      difficulty: 'MEDIUM',
      node,
      teamName: team.name,
      teamScore: team.score,
      solved: solveSnap.exists,
      hints,
    };

    if (stage === 1) {
      return json({
        ...base,
        nodeTitle: 'Coastal Periscope Triangulation',
        ...buildPeriscopePayload(team.id),
      });
    }

    if (stage === 2) {
      return json({
        ...base,
        nodeTitle: 'Multi-Band Spectral Table',
        ...buildSpectralPlate(team.id),
      });
    }

    if (stage === 3) {
      return json({
        ...base,
        nodeTitle: 'Orbital Ground-Track Conjunction',
        ...buildOrbitalPayload(team.id),
      });
    }

    if (stage === 4) {
      return json({
        ...base,
        nodeTitle: 'RF Waterfall Spectrogram',
        audioUrl: `/api/challenges/${CHALLENGE_SLUG}?node=waterfall&download=wav`,
      });
    }

    if (stage === 5) {
      return json({
        ...base,
        nodeTitle: 'Unmarked Telemetry Bus',
        downloadUrl: `/api/challenges/${CHALLENGE_SLUG}?node=dossier&download=tlm`,
      });
    }

    return json({
      ...base,
      nodeTitle: 'Dichroic Shadow Gallery',
      ...buildDichroicSculpture(team.id),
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

    const sec = getHeliosArchiveTeamSecrets(team.id);

    // Stage 1: Verify Tri-Periscope Bearing Intersection Marker Code
    if (stage === 1) {
      const code = String(body.code || body.answer || '').trim().toUpperCase();
      if (!safeEqual(code, sec.bearingCode)) {
        return json({
          ok: true,
          verified: false,
          message: 'Triangulation marker mismatch. Center all three coastal periscopes onto their lighthouse spires and read the beacon where the three bearing rays converge.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 1);
      return json({
        ok: true,
        verified: true,
        nextNode: 'chromatic',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/chromatic`,
        bearingCode: sec.bearingCode,
        message: `Maritime sector triangulated (${sec.bearingCode}). Multi-Band Spectral Table unlocked.`,
      });
    }

    // Stage 2: Verify Spectral Filter Table Callsign
    if (stage === 2) {
      const code = String(body.code || body.answer || '').trim().toUpperCase();
      if (!safeEqual(code, sec.spectralCode)) {
        return json({
          ok: true,
          verified: false,
          message: 'Spectral callsign mismatch. Mix opposing RGB channel weights to cancel the shared camouflage layers.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 2);
      return json({
        ok: true,
        verified: true,
        nextNode: 'orbit',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/orbit`,
        spectralCode: sec.spectralCode,
        message: `Spectral band isolated (${sec.spectralCode}). Orbital Ground-Track Conjunction unlocked.`,
      });
    }

    // Stage 3: Verify Dual-LEO Conjunction Station Relay Code
    if (stage === 3) {
      const code = String(body.code || body.answer || '').trim().toUpperCase();
      if (!safeEqual(code, sec.orbitCode)) {
        return json({
          ok: true,
          verified: false,
          message: 'Orbital relay mismatch. Scrub MET until both satellite footprints cover the same ground station simultaneously, then inspect its aperture.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 3);
      return json({
        ok: true,
        verified: true,
        nextNode: 'waterfall',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/waterfall`,
        orbitCode: sec.orbitCode,
        message: `Dual-pass relay authenticated (${sec.orbitCode}). RF Waterfall Spectrogram unlocked.`,
      });
    }

    // Stage 4: Verify RF Waterfall Spectrogram Callsign
    if (stage === 4) {
      const code = String(body.code || body.answer || '').trim().toUpperCase();
      if (!safeEqual(code, sec.waterfallCode)) {
        return json({
          ok: true,
          verified: false,
          message: 'RF waterfall callsign mismatch. Sweep the spectrogram sub-band window and adjust the noise floor until the painted transmission clears.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 4);
      return json({
        ok: true,
        verified: true,
        nextNode: 'dossier',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/dossier`,
        waterfallCode: sec.waterfallCode,
        message: `RF transmission decoded (${sec.waterfallCode}). Unmarked Telemetry Bus unlocked.`,
      });
    }

    // Stage 5A: Live Satellite Telemetry Bus Encoder Probe (16 bytes hex -> 32-byte framed packet)
    if (stage === 5 && action === 'encode') {
      const hex = String(body.inputHex || '').replace(/[^0-9a-fA-F]/g, '').toLowerCase();
      if (!hex || hex.length < 2 || hex.length > 32 || hex.length % 2 !== 0) {
        return errorResponse('Provide 1 to 16 bytes (2 to 32 hex chars).', 400, 'INVALID_BUS_LEN');
      }
      const rawBuf = Buffer.from(hex, 'hex');
      const pkt = encodeTelemetryPacket(rawBuf, sec.busKeyStream, 0x0000);
      return json({
        ok: true,
        inputHex: rawBuf.toString('hex'),
        frameHex: pkt.toString('hex'),
      });
    }

    // Stage 5B: Verify Dossier Key decrypted from helios_pass.tlm
    if (stage === 5) {
      const key = String(body.dossierKey || body.answer || '').trim().toLowerCase().replace(/^0x/, '');
      if (!safeEqual(key, sec.dossierKey)) {
        return json({
          ok: true,
          verified: false,
          message: 'Dossier key mismatch. Probe the bus encoder to reverse its framing and payload encoding, then decode helios_pass.tlm.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 5);
      return json({
        ok: true,
        verified: true,
        nextNode: 'sculpture',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/sculpture`,
        dossierKey: sec.dossierKey,
        message: `Telemetry dossier verified (${sec.dossierKey}). Keep the LAMPA & LAMPB coordinates — Dichroic Shadow Gallery unlocked.`,
      });
    }

    // Stage 6: Verify Dual-Spotlight Dichroic Shadow Sculpture Seal + Lamp Angles
    if (stage === 6) {
      const seal = String(body.vaultSeal || body.answer || '').trim().toUpperCase();
      const azA = ((Math.round(Number(body.azA)) % 360) + 360) % 360;
      const elA = Math.round(Number(body.elA));
      const azB = ((Math.round(Number(body.azB)) % 360) + 360) % 360;
      const elB = Math.round(Number(body.elB));

      const sc = sec.sculpture;
      const angDiff = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
      const aligned =
        angDiff(azA, sc.targetAzA) <= 2 &&
        Math.abs(elA - sc.targetElA) <= 2 &&
        angDiff(azB, sc.targetAzB) <= 2 &&
        Math.abs(elB - sc.targetElB) <= 2;

      if (!aligned || !safeEqual(seal, sec.vaultSeal)) {
        return json({
          ok: true,
          verified: false,
          message: aligned
            ? 'Spotlight angles calibrated, but the 4-character shadow seal does not match. Read Wall α (2 chars) followed by Wall β (2 chars).'
            : 'Spotlight calibration or shadow seal mismatch. Aim both lamps to their telemetry azimuth/elevation coordinates until both projection walls resolve cleanly.',
        });
      }

      const flag = generateDynamicTeamFlag(CHALLENGE_SLUG, team.id, FLAG_BODY_PREFIX);
      return json({
        ok: true,
        verified: true,
        flag,
        message: 'Dual-spotlight shadow seal authenticated. Helios Archive opened — unique team flag released.',
      });
    }

    return errorResponse('Unsupported node.', 400, 'UNKNOWN_NODE');
  } catch (err) {
    return handleApiError(err);
  }
}
