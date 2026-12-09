/**
 * CyberFest 2027 CTF — Challenge 19: Solstice Relay (Opaque 6-Node Stateless API)
 *
 * Opaque semantic nodes:
 *   ingress -> lenticular -> fhss -> merkle -> telemetry -> blueprint
 *
 * Anti-AI Zero-Leakage Protocol:
 *   - No target relay ID, lenticular pitch/phase/skew/code, FHSS hop ch0/stride/pulses,
 *     Byzantine liar indices, GF(256) CBC codec keys, or 3D Top XY / layer mass budgets
 *     are ever leaked on GET payloads.
 *   - Live GF(256) CBC telemetry frame encoder oracle (?node=telemetry&action=encode).
 *   - Zero timers; final verification checks the 3D 3x3x3 voxel build against Front XZ,
 *     Right YZ, Top XY (from relay_frame.bin), and Z0/Z1/Z2 layer mass budgets.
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
  getSolsticeRelayTeamSecrets,
  buildLenticularPlate,
  buildFhssWav,
  buildByzantinePublicGraph,
  buildTelemetryBin,
  encodeTelemetryFrame,
  buildBlueprintPublicSpec,
  verifyBlueprintSubmission,
} from '../../lib/challenges/solstice-relay-core.js';
import { json, errorResponse, readJsonBody, handleOptions } from '../../lib/http.js';

const NODE_TO_STAGE = {
  ingress: 1,
  lenticular: 2,
  fhss: 3,
  merkle: 4,
  telemetry: 5,
  blueprint: 6,
};

const STAGE_TO_NODE = {
  1: 'ingress',
  2: 'lenticular',
  3: 'fhss',
  4: 'merkle',
  5: 'telemetry',
  6: 'blueprint',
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
    const download = (url.searchParams.get('download') || '').trim().toLowerCase();

    if (!stage) return errorResponse('Unknown mission endpoint.', 404, 'UNKNOWN_NODE');
    requireStageClearance(request, CHALLENGE_SLUG, team.id, stage);

    if (stage === 3 && (download === 'wav' || download === 'fhss_intercept.wav')) {
      const { wavBuffer } = buildFhssWav(team.id);
      return new Response(wavBuffer, {
        status: 200,
        headers: {
          'Content-Type': 'audio/wav',
          'Content-Disposition': 'attachment; filename="fhss_intercept.wav"',
          'Cache-Control': 'no-store',
        },
      });
    }

    if (stage === 5 && (download === 'bin' || download === 'frame' || download === 'relay_frame.bin')) {
      const bin = buildTelemetryBin(team.id);
      return new Response(bin, {
        status: 200,
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': 'attachment; filename="relay_frame.bin"',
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
      title: 'Solstice Relay',
      domain: 'OSINT',
      difficulty: 'MEDIUM',
      node,
      teamName: team.name,
      teamScore: Number(team.score || 0),
      solved: solveSnap.exists,
      hints,
    };

    if (stage === 1) {
      const { node1 } = getSolsticeRelayTeamSecrets(team.id);
      // Do NOT leak targetPinId! Send only the 14 unnamed pins, dayOfYear, and 3 gnomon shadow observations.
      return json({
        ...base,
        nodeTitle: 'Solar Terminator & Gnomon Geolocator',
        dayOfYear: node1.dayOfYear,
        pins: node1.pins,
        observations: node1.solarObservations,
      });
    }

    if (stage === 2) {
      return json({
        ...base,
        nodeTitle: 'Lenticular Optical Loupe',
        ...buildLenticularPlate(team.id),
      });
    }

    if (stage === 3) {
      const wav = buildFhssWav(team.id);
      return json({
        ...base,
        nodeTitle: 'Wideband FHSS De-Hopper Receiver',
        sampleRate: wav.sampleRate,
        numSlots: wav.numSlots,
        slotDurSec: wav.slotDurSec,
        baseFreqHz: wav.baseFreqHz,
        stepFreqHz: wav.stepFreqHz,
        wavB64: wav.wavBuffer.toString('base64'),
        audioUrl: `/api/challenges/${CHALLENGE_SLUG}?node=fhss&download=wav`,
      });
    }

    if (stage === 4) {
      return json({
        ...base,
        nodeTitle: 'Byzantine Relay Trust-Graph Auditor',
        ...buildByzantinePublicGraph(team.id),
      });
    }

    if (stage === 5) {
      const bin = buildTelemetryBin(team.id);
      return json({
        ...base,
        nodeTitle: 'Orbital Telemetry Frame Oracle',
        frameBytes: bin.length,
        framePreviewHex: bin.subarray(0, 24).toString('hex'),
        downloadUrl: `/api/challenges/${CHALLENGE_SLUG}?node=telemetry&download=bin`,
        oracleEndpoint: `/api/challenges/${CHALLENGE_SLUG}?node=telemetry&action=encode`,
      });
    }

    // Stage 6: 3D Isometric 3x3x3 Voxel Blueprint Builder (Top XY & Z-layer counts withheld for Node 5 coupling!)
    return json({
      ...base,
      nodeTitle: '3D Isometric Core Blueprint Vault',
      spec: buildBlueprintPublicSpec(team.id),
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
    const { stage, node } = resolveNode(url);
    const action = (url.searchParams.get('action') || '').trim().toLowerCase();

    if (!stage) return errorResponse('Unknown mission endpoint.', 404, 'UNKNOWN_NODE');
    const body = await readJsonBody(request);
    requireStageClearance(request, CHALLENGE_SLUG, team.id, stage, body);

    const secrets = getSolsticeRelayTeamSecrets(team.id);

    // --- Node 1: Solar Terminator & Gnomon Shadow Geolocator ---
    if (node === 'ingress') {
      const pinId = String(body.pinId || '')
        .trim()
        .toUpperCase();
      if (!pinId || !safeEqual(pinId, secrets.node1.targetPinId)) {
        return json({
          ok: true,
          verified: false,
          message: 'Relay geolocation mismatch. Match all three gnomon shadow dials (bearing + length) and daytime terminator visibility against the intercepted UTC times.',
        });
      }
      return json({
        ok: true,
        verified: true,
        message: `Ground relay ${pinId} geolocated. Lenticular optics bench unlocked.`,
        nextNode: 'lenticular',
        passToken: issueStageToken(CHALLENGE_SLUG, team.id, 1),
        nextUrl: '/c/solstice-relay/lenticular.html',
        pinId,
      });
    }

    // --- Node 2: Skewed Multi-Pitch Lenticular Optical Loupe ---
    if (node === 'lenticular') {
      const code = String(body.code || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '');
      if (!code || !safeEqual(code, secrets.node2.lentCode)) {
        return json({
          ok: true,
          verified: false,
          message: 'Lenticular code mismatch. Tune Lens Pitch, Viewing Phase, and Rib Skew until the shredded vertical strips snap into 4 sharp characters.',
        });
      }
      return json({
        ok: true,
        verified: true,
        message: 'Lenticular security badge decoded. Wideband FHSS receiver unlocked.',
        nextNode: 'fhss',
        passToken: issueStageToken(CHALLENGE_SLUG, team.id, 2),
        nextUrl: '/c/solstice-relay/fhss.html',
        lentCode: code,
      });
    }

    // --- Node 3: Wideband FHSS De-Hopper Receiver ---
    if (node === 'fhss') {
      const code = String(body.code || '')
        .trim()
        .replace(/[^1-4]/g, '');
      if (!code || !safeEqual(code, secrets.node3.fhssCode)) {
        return json({
          ok: true,
          verified: false,
          message: 'FHSS pulse code mismatch. Lock Initial Channel CH0 and Hop Stride ΔCH onto the 8 pulsed carriers (ignoring steady jammer bars) and count pulses (1–4) per slot.',
        });
      }
      return json({
        ok: true,
        verified: true,
        message: 'FHSS hopping channel demodulated. Byzantine relay trust graph unlocked.',
        nextNode: 'merkle',
        passToken: issueStageToken(CHALLENGE_SLUG, team.id, 3),
        nextUrl: '/c/solstice-relay/merkle.html',
        fhssCode: code,
      });
    }

    // --- Node 4: 12-Node Byzantine Relay Attestation Graph ---
    if (node === 'merkle') {
      const rawIds = Array.isArray(body.suspects)
        ? body.suspects
        : String(body.suspects || '')
            .split(/[\s,;]+/)
            .filter(Boolean);
      const norm = Array.from(new Set(rawIds.map((s) => String(s).trim().toUpperCase()))).sort();
      const target = secrets.node4.liarIds.slice().sort();
      if (norm.length !== 3 || norm.join(',') !== target.join(',')) {
        return json({
          ok: true,
          verified: false,
          message: 'Compromised relay set mismatch. Isolate the unique 3 relays whose removal leaves 9 mutually consistent honest nodes with zero axiom contradictions.',
        });
      }
      return json({
        ok: true,
        verified: true,
        message: `Compromised relays quarantined (${target.join(', ')}). Orbital telemetry oracle unlocked.`,
        nextNode: 'telemetry',
        passToken: issueStageToken(CHALLENGE_SLUG, team.id, 4),
        nextUrl: '/c/solstice-relay/telemetry.html',
        liarSummary: target.join(', '),
      });
    }

    // --- Node 5: Unlabeled relay_frame.bin + Live GF(256) CBC Oracle ---
    if (node === 'telemetry') {
      if (action === 'encode') {
        const rawHex = String(body.hex || '')
          .trim()
          .replace(/\s+/g, '')
          .replace(/^0x/i, '');
        if (!rawHex || rawHex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(rawHex)) {
          return errorResponse('Provide an even-length hexadecimal byte sequence (1–32 bytes).', 400, 'INVALID_HEX');
        }
        const inBuf = Buffer.from(rawHex, 'hex');
        if (inBuf.length < 1 || inBuf.length > 32) {
          return errorResponse('Oracle probe payload must be between 1 and 32 bytes.', 400, 'INVALID_LENGTH');
        }
        const encoded = encodeTelemetryFrame(inBuf, secrets.node5);
        return json({
          ok: true,
          inputHex: inBuf.toString('hex'),
          outputHex: encoded.toString('hex'),
          byteCount: encoded.length,
        });
      }

      const seal = String(body.seal || '')
        .trim()
        .toUpperCase();
      if (!seal || !safeEqual(seal, secrets.node5.telemetrySeal)) {
        return json({
          ok: true,
          verified: false,
          message: 'Telemetry seal mismatch. Characterize the live finite-field CBC encoder to decrypt relay_frame.bin and retain its 3D blueprint lines.',
        });
      }
      return json({
        ok: true,
        verified: true,
        message: 'Telemetry frame seal confirmed. 3D Isometric Core Blueprint Vault unlocked.',
        nextNode: 'blueprint',
        passToken: issueStageToken(CHALLENGE_SLUG, team.id, 5),
        nextUrl: '/c/solstice-relay/blueprint.html',
        telemetrySeal: seal,
      });
    }

    // --- Node 6: Zero-Timer 3D Isometric 3x3x3 Voxel Blueprint Builder ---
    if (node === 'blueprint') {
      const check = verifyBlueprintSubmission(team.id, body.voxels);
      if (!check.ok) {
        return json({
          ok: true,
          verified: false,
          message: check.reason,
        });
      }

      const flag = generateDynamicTeamFlag(CHALLENGE_SLUG, team.id, FLAG_BODY_PREFIX);
      return json({
        ok: true,
        verified: true,
        flag,
        message: '3D orthographic satellite core verified across all 3 planes and layer mass budgets! Dynamic flag released.',
      });
    }

    return errorResponse('Unknown mission endpoint.', 404, 'UNKNOWN_NODE');
  } catch (err) {
    return handleApiError(err);
  }
}
