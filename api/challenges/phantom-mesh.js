/**
 * CyberFest 2027 CTF — Challenge 02: Phantom Mesh (Opaque 6-Node Stateless API)
 *
 * Opaque semantic nodes:
 *   ingress -> timing -> pcap -> cipher -> topology -> core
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
  REC_PRIME,
  getPhantomTeamSecrets,
  verifySwitchboard,
  buildTimingCapture,
  buildBackbonePcap,
} from '../../lib/challenges/phantom-mesh-core.js';
import { json, errorResponse, readJsonBody, handleOptions } from '../../lib/http.js';

const CHALLENGE_SLUG = 'phantom-mesh';
const FLAG_BODY_PREFIX = 'phantom_mesh';

const NODE_TO_STAGE = {
  ingress: 1,
  timing: 2,
  pcap: 3,
  cipher: 4,
  topology: 5,
  core: 6,
};

const STAGE_TO_NODE = {
  1: 'ingress',
  2: 'timing',
  3: 'pcap',
  4: 'cipher',
  5: 'topology',
  6: 'core',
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

    const sec = getPhantomTeamSecrets(team.id);

    // Binary/file downloads
    if (stage === 2 && download === 'csv') {
      const rows = buildTimingCapture(team.id);
      const csv = ['seq,ts_us,vlan,src,len', ...rows.map((r) => `${r.seq},${r.ts_us},${r.vlan},${r.src},${r.len}`)].join('\n');
      return new Response(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="jitter_capture.csv"',
          'Cache-Control': 'no-store',
        },
      });
    }

    if (stage === 3 && download === 'pcap') {
      const pcapBuf = buildBackbonePcap(team.id);
      return new Response(pcapBuf, {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.tcpdump.pcap',
          'Content-Disposition': 'attachment; filename="backbone_capture.pcap"',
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
      title: 'Phantom Mesh',
      domain: 'NETWORK',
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
        nodeTitle: 'Optical Crossbar Matrix',
        puzzle: {
          size: sec.switchboard.size,
          sourceA: sec.switchboard.sourceA,
          sinkA: sec.switchboard.sinkA,
          sourceB: sec.switchboard.sourceB,
          sinkB: sec.switchboard.sinkB,
          checkpoints: sec.switchboard.checkpoints,
          tiles: sec.switchboard.tiles,
        },
      });
    }

    if (stage === 2) {
      const rows = buildTimingCapture(team.id);
      return json({
        ...base,
        nodeTitle: 'Jitter Timing Channel',
        samplePreview: rows.slice(0, 24),
        totalPackets: rows.length,
        downloadUrl: `/api/challenges/${CHALLENGE_SLUG}?node=timing&download=csv`,
      });
    }

    if (stage === 3) {
      return json({
        ...base,
        nodeTitle: 'Backbone Capture',
        downloadUrl: `/api/challenges/${CHALLENGE_SLUG}?node=pcap&download=pcap`,
      });
    }

    if (stage === 4) {
      return json({
        ...base,
        nodeTitle: 'Stream Keystream Oracle',
        modulus: REC_PRIME.toString(10),
        oracleWindowWords: 12,
      });
    }

    if (stage === 5) {
      return json({
        ...base,
        nodeTitle: 'BGP Policy Constraints',
        policy: {
          src: 'R00',
          dst: 'R13',
          maxHops: sec.graph.maxHops,
          minBandwidthMbps: sec.graph.minBandwidth,
          blacklistedAsns: sec.graph.blacklistedAsns,
        },
      });
    }

    return json({
      ...base,
      nodeTitle: 'Mesh Core Handshake',
      handshakeFormula:
        'key = SHA256("PHANTOM:" + vlanId + ":" + udpPort + ":" + sessionNonce + ":" + blobIv)\nmsg = c1 + "," + c2 + "," + c3 + "," + c4 + "," + d + "|" + pathNodes.join("->") + "|" + totalLatency\nhandshake = HMAC_SHA256(key, msg)',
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
    const action = url.searchParams.get('action') || 'verify';
    const body = await readJsonBody(request);

    if (!stage) return errorResponse('Unknown mission endpoint.', 404, 'UNKNOWN_NODE');
    requireStageClearance(request, CHALLENGE_SLUG, team.id, stage, body);

    const sec = getPhantomTeamSecrets(team.id);

    // Stage 1: Verify 6x6 switchboard routing
    if (stage === 1) {
      const check = verifySwitchboard(sec.switchboard, body.rotations);
      if (!check.ok) {
        return json({ ok: true, verified: false, message: check.reason });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 1);
      return json({
        ok: true,
        verified: true,
        nextNode: 'timing',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/timing`,
        ingressVlan: sec.ingressVlan,
        covertUdpPort: sec.covertUdpPort,
        message: `Crossbar locked! Assigned telemetry VLAN ${sec.ingressVlan} & UDP port ${sec.covertUdpPort}.`,
      });
    }

    // Stage 2: Verify timing covert channel sessionNonce
    if (stage === 2) {
      const nonce = String(body.answer || body.sessionNonce || '').trim().toLowerCase().replace(/^0x/, '');
      if (!safeEqual(nonce, sec.sessionNonce)) {
        return json({
          ok: true,
          verified: false,
          message: 'Session nonce mismatch. Filter strictly to your assigned VLAN and analyze differential inter-arrival times.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 2);
      return json({
        ok: true,
        verified: true,
        nextNode: 'pcap',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/pcap`,
        sessionNonce: sec.sessionNonce,
        message: `Timing beacon locked (${sec.sessionNonce}). Backbone capture unlocked.`,
      });
    }

    // Stage 3: Verify reassembled encrypted mesh blob SHA256 + blobIv
    if (stage === 3) {
      const sha = String(body.blobSha256 || '').trim().toLowerCase();
      const iv = String(body.blobIv || '').trim().toLowerCase().replace(/^0x/, '');
      if (!safeEqual(sha, sec.meshBlobSha256) || !safeEqual(iv, sec.blobIv)) {
        return json({
          ok: true,
          verified: false,
          message: 'Blob hash or IV mismatch. Check UDP destination port, magic 0x504D, spoofed TTL filtering, and sequence ordering.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 3);
      return json({
        ok: true,
        verified: true,
        nextNode: 'cipher',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/cipher`,
        blobIv: sec.blobIv,
        message: 'Reassembled encrypted mesh blob verified. Keystream oracle unlocked.',
      });
    }

    // Stage 4a: Chosen-plaintext keystream oracle (words 0..11 only!)
    if (stage === 4 && action === 'oracle') {
      const wordIndex = Number(body.wordIndex);
      const plainHex = String(body.plaintextHex || '00000000').trim().toLowerCase().replace(/^0x/, '');
      if (!Number.isInteger(wordIndex) || wordIndex < 0 || wordIndex > 11) {
        return errorResponse('Oracle window only exposes wordIndex 0..11.', 400, 'ORACLE_BOUNDS');
      }
      if (!/^[0-9a-f]{8}$/.test(plainHex)) {
        return errorResponse('plaintextHex must be exactly 8 hex characters (4 bytes).', 400, 'INVALID_PLAINTEXT');
      }
      const pt = parseInt(plainHex, 16) >>> 0;
      const ks = Number(sec.oracleKsWords[wordIndex]) >>> 0;
      const ct = (pt ^ ks) >>> 0;
      return json({
        ok: true,
        wordIndex,
        plaintextHex: plainHex,
        ciphertextHex: ct.toString(16).padStart(8, '0'),
      });
    }

    // Stage 4b: Verify decrypted mesh_blob verifyTag!
    if (stage === 4) {
      const tag = String(body.answer || body.verifyTag || '').trim().toUpperCase();
      if (!safeEqual(tag, sec.cipherVerifyTag)) {
        return json({
          ok: true,
          verified: false,
          message: 'Verify tag mismatch. Recover the affine linear recurrence mod (2^32 - 5) from words 0..11 and decrypt mesh_blob starting at word 12.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 4);
      return json({
        ok: true,
        verified: true,
        nextNode: 'topology',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/topology`,
        cipherVerifyTag: sec.cipherVerifyTag,
        message: `Keystream broken & mesh decrypted (${sec.cipherVerifyTag}). BGP Policy node unlocked.`,
      });
    }

    // Stage 5: Verify hop-constrained minimum-latency BGP route
    if (stage === 5) {
      const rawPath = Array.isArray(body.pathNodes)
        ? body.pathNodes.map((x) => String(x).trim().toUpperCase())
        : String(body.pathNodes || '')
            .split(/[\s,\->]+/)
            .map((x) => x.trim().toUpperCase())
            .filter(Boolean);
      const totalLatency = Number(body.totalLatency);

      const expectedPath = sec.routingSolution.pathNodes;
      const pathOk =
        rawPath.length === expectedPath.length &&
        rawPath.every((n, i) => n === expectedPath[i]);
      const latOk = totalLatency === sec.routingSolution.totalLatency;

      if (!pathOk || !latOk) {
        return json({
          ok: true,
          verified: false,
          message: 'Optimal route mismatch. Enforce all 3 BGP constraints simultaneously (maxHops, minBandwidth, blacklisted ASNs).',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 5);
      return json({
        ok: true,
        verified: true,
        nextNode: 'core',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/core`,
        pathString: expectedPath.join('->'),
        totalLatency: sec.routingSolution.totalLatency,
        message: `Optimal BGP route verified (${expectedPath.join('->')} · ${sec.routingSolution.totalLatency} ms). Mesh Core unlocked.`,
      });
    }

    // Stage 6: Final Cross-Node Handshake -> Unique Dynamic Flag!
    if (stage === 6) {
      const hs = String(body.handshake || '').trim().toLowerCase();
      if (!/^[0-9a-f]{64}$/.test(hs)) {
        return errorResponse('handshake must be a 64-character hex HMAC-SHA256 digest.', 400, 'INVALID_HANDSHAKE');
      }
      if (!safeEqual(hs, sec.finalHandshake)) {
        return json({
          ok: true,
          verified: false,
          message: 'Mesh Core handshake rejected. Verify VLAN, UDP port, sessionNonce, blobIv, recurrence coefficients, and optimal route.',
        });
      }
      const flag = generateDynamicTeamFlag(CHALLENGE_SLUG, team.id, FLAG_BODY_PREFIX);
      return json({
        ok: true,
        verified: true,
        flag,
        message: 'Mesh Core synchronized. Unique team flag released.',
      });
    }

    return errorResponse('Unsupported node.', 400, 'UNKNOWN_NODE');
  } catch (err) {
    return handleApiError(err);
  }
}
