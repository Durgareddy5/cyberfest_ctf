/**
 * CyberFest 2027 CTF — Challenge 16: Aether Mesh (Opaque 6-Node Stateless API)
 *
 * Opaque semantic nodes:
 *   ingress -> beamform -> routing -> blink -> tunnel -> aperture
 *
 * Anti-AI Zero-Leakage Protocol:
 *   - No plaintext codes, QAM symbols, blink shifts, or core waveguide targets leaked on GET payloads.
 *   - Live wire-tunnel encapsulator probe (?node=tunnel&action=encap).
 *   - Zero timers; final verification traces the 4-ring concentric waveguide labyrinth.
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
  getAetherMeshTeamSecrets,
  buildQamSamples,
  buildBeamformPayload,
  verifyMeshRoute,
  buildBlinkFrames,
  buildTunnelPacketBin,
  encapsulateTunnelStream,
  traceWaveguideLabyrinth,
} from '../../lib/challenges/aether-mesh-core.js';
import { json, errorResponse, readJsonBody, handleOptions } from '../../lib/http.js';

const NODE_TO_STAGE = {
  ingress: 1,
  beamform: 2,
  routing: 3,
  blink: 4,
  tunnel: 5,
  aperture: 6,
};

const STAGE_TO_NODE = {
  1: 'ingress',
  2: 'beamform',
  3: 'routing',
  4: 'blink',
  5: 'tunnel',
  6: 'aperture',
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

    if (stage === 5 && download === 'pkt') {
      const pktBuf = buildTunnelPacketBin(team.id);
      return new Response(pktBuf, {
        status: 200,
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': 'attachment; filename="mesh_tunnel.pkt"',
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
      title: 'Aether Mesh',
      domain: 'NETWORK',
      difficulty: 'HARD',
      node,
      teamName: team.name,
      teamScore: team.score,
      solved: solveSnap.exists,
      hints,
    };

    if (stage === 1) {
      return json({
        ...base,
        nodeTitle: '16-QAM Constellation Lock',
        ...buildQamSamples(team.id),
      });
    }

    if (stage === 2) {
      return json({
        ...base,
        nodeTitle: 'Phased-Array Wave Tank',
        ...buildBeamformPayload(team.id),
      });
    }

    if (stage === 3) {
      const sec = getAetherMeshTeamSecrets(team.id);
      return json({
        ...base,
        nodeTitle: 'Backbone SLA Path Router',
        nodes: sec.mesh.nodes,
        edges: sec.mesh.edges,
        minBw: sec.mesh.minBw,
      });
    }

    if (stage === 4) {
      return json({
        ...base,
        nodeTitle: 'Dual-Frame Blink Comparator',
        ...buildBlinkFrames(team.id),
      });
    }

    if (stage === 5) {
      return json({
        ...base,
        nodeTitle: 'Unmarked Wire Tunnel Port',
        downloadUrl: `/api/challenges/${CHALLENGE_SLUG}?node=tunnel&download=pkt`,
      });
    }

    // Stage 6: 4-Ring Nested Concentric Waveguide Labyrinth (do NOT leak targetTerminalId — player got it from mesh_tunnel.pkt!)
    const sec = getAetherMeshTeamSecrets(team.id);
    const wg = sec.waveguide;
    return json({
      ...base,
      nodeTitle: 'Concentric Waveguide Core',
      ingressSector: wg.ingressSector,
      terminals: wg.terminals,
      rings: wg.rings.map((r) => ({
        index: r.index,
        sectors: r.sectors,
        initAngle: r.initAngle,
      })),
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

    const sec = getAetherMeshTeamSecrets(team.id);

    // Stage 1: Verify 16-QAM 6-hex payload (accepts either 6-hex payload or full 8-hex A5+payload)
    if (stage === 1) {
      const clean = String(body.code || body.answer || '').trim().toUpperCase().replace(/^0X/, '').replace(/[^0-9A-F]/g, '');
      const ok = safeEqual(clean, sec.qamCode) || safeEqual(clean, sec.qamFullHex);
      if (!ok) {
        return json({
          ok: true,
          verified: false,
          message: 'QAM burst mismatch. Center the DC offsets and spin carrier phase until all 16 clusters lock inside the lattice AND the preamble reads A5.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 1);
      return json({
        ok: true,
        verified: true,
        nextNode: 'beamform',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/beamform`,
        qamCode: sec.qamCode,
        message: `16-QAM carrier locked (${sec.qamCode}). Phased-Array Wave Tank unlocked.`,
      });
    }

    // Stage 2: Verify Phased-Array Transponder 4-char code
    if (stage === 2) {
      const code = String(body.code || body.answer || '').trim().toUpperCase();
      if (!safeEqual(code, sec.beamCode)) {
        return json({
          ok: true,
          verified: false,
          message: 'Transponder squawk mismatch. Steer the inter-element phase delay until the constructive beam lobe illuminates the passive transponder at peak SNR.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 2);
      return json({
        ok: true,
        verified: true,
        nextNode: 'routing',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/routing`,
        beamCode: sec.beamCode,
        message: `Phased-array transponder locked (${sec.beamCode}). Backbone SLA Path Router unlocked.`,
      });
    }

    // Stage 3: Verify Weighted Mesh SLA Path
    if (stage === 3) {
      const res = verifyMeshRoute(sec.mesh, body.edgeIds);
      if (!res.valid) {
        return json({
          ok: true,
          verified: false,
          message: res.reason,
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 3);
      return json({
        ok: true,
        verified: true,
        nextNode: 'blink',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/blink`,
        meshTag: sec.meshTag,
        message: `Optimal SLA route verified (${res.totalLat} ms, ${res.minEdgeBw} Gbps). Dual-Frame Blink Comparator unlocked.`,
      });
    }

    // Stage 4: Verify Dual-Frame Blink Comparator 4-char code
    if (stage === 4) {
      const code = String(body.code || body.answer || '').trim().toUpperCase();
      if (!safeEqual(code, sec.blinkCode)) {
        return json({
          ok: true,
          verified: false,
          message: 'Comparator code mismatch. Nudge Frame B until the starfield background freezes completely still, leaving only the 4 blinking characters.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 4);
      return json({
        ok: true,
        verified: true,
        nextNode: 'tunnel',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/tunnel`,
        blinkCode: sec.blinkCode,
        message: `Optical blink delta extracted (${sec.blinkCode}). Unmarked Wire Tunnel Port unlocked.`,
      });
    }

    // Stage 5A: Live Unmarked Wire Tunnel Encapsulator Probe (1..16 bytes hex)
    if (stage === 5 && action === 'encap') {
      const hex = String(body.inputHex || '').replace(/[^0-9a-fA-F]/g, '').toLowerCase();
      if (!hex || hex.length < 2 || hex.length > 32 || hex.length % 2 !== 0) {
        return errorResponse('Provide 1 to 16 bytes (2 to 32 hex chars).', 400, 'INVALID_TUNNEL_LEN');
      }
      const inBuf = Buffer.from(hex, 'hex');
      const outBuf = encapsulateTunnelStream(inBuf, sec.tunnelParams);
      return json({
        ok: true,
        inputHex: inBuf.toString('hex'),
        outputHex: outBuf.toString('hex'),
      });
    }

    // Stage 5B: Verify Wire Tunnel Key decrypted from mesh_tunnel.pkt
    if (stage === 5) {
      const key = String(body.tunnelKey || body.answer || '').trim().toLowerCase().replace(/^0x/, '');
      if (!safeEqual(key, sec.tunnelKey)) {
        return json({
          ok: true,
          verified: false,
          message: 'Tunnel key mismatch. Probe the encapsulator with zero and single-bit vectors to characterize its keystream recurrence and bit transform, then decode mesh_tunnel.pkt.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 5);
      return json({
        ok: true,
        verified: true,
        nextNode: 'aperture',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/aperture`,
        tunnelKey: sec.tunnelKey,
        message: `Tunnel capture decoded (${sec.tunnelKey}). Retain CORE_TARGET — Concentric Waveguide Core unlocked.`,
      });
    }

    // Stage 6: Verify 4-Ring Nested Concentric Waveguide Labyrinth
    if (stage === 6) {
      const angles = Array.isArray(body.ringAngles) ? body.ringAngles : [];
      if (angles.length !== 4) {
        return errorResponse('Provide all 4 concentric ring angles.', 400, 'INVALID_ANGLES');
      }
      const trace = traceWaveguideLabyrinth(sec.waveguide, angles);
      if (!trace.solved) {
        return json({
          ok: true,
          verified: false,
          hitTrap: trace.hitTrap,
          hitTerminals: trace.hitTerminals,
          message: trace.hitTrap
            ? 'Waveguide shorted into a crimson hazard chamber! Rotate the rings to isolate a trap-free path.'
            : 'Core terminal mismatch. Route the continuous RF waveguide cleanly into the exact CORE_TARGET terminal recovered from mesh_tunnel.pkt.',
        });
      }
      const flag = generateDynamicTeamFlag(CHALLENGE_SLUG, team.id, FLAG_BODY_PREFIX);
      return json({
        ok: true,
        verified: true,
        flag,
        message: `Waveguide coupled to ${sec.waveguide.targetTerminalId} with zero leakage. Aether Mesh opened — unique team flag released.`,
      });
    }

    return errorResponse('Unsupported node.', 400, 'UNKNOWN_NODE');
  } catch (err) {
    return handleApiError(err);
  }
}
