/**
 * CyberFest 2027 CTF — Challenge 01: Merkle Clock (Opaque Multi-Node Stateless API)
 *
 * Opaque semantic routes (no stage counts exposed to players!):
 *   ingress -> lattice -> carrier -> vm -> stream -> vault
 *
 * Each node requires the team-bound HMAC pass token from the preceding node
 * and exposes ONLY the paid hint(s) belonging to that specific node.
 */
import crypto from 'node:crypto';
import { requireTeamPlayer, handleApiError } from '../../lib/auth.js';
import {
  normalizeEventConfig,
  computeEventClock,
  generateDynamicTeamFlag,
} from '../../lib/scoring.js';
import {
  issueStageToken,
  requireStageClearance,
} from '../../lib/stage-tokens.js';
import {
  PRIME_P,
  getTeamSecrets,
  probeStage1Automaton,
  buildStage2PointCloud,
  buildStage3Wav,
  buildStage4VmBundle,
  buildStage5BinaryDump,
} from '../../lib/challenges/merkle-clock-core.js';
import { json, errorResponse, readJsonBody, handleOptions } from '../../lib/http.js';

const CHALLENGE_SLUG = 'merkle-clock';
const FLAG_BODY_PREFIX = 'merkle_clock';

const NODE_TO_STAGE = {
  ingress: 1,
  lattice: 2,
  carrier: 3,
  vm: 4,
  stream: 5,
  vault: 6,
};

const STAGE_TO_NODE = {
  1: 'ingress',
  2: 'lattice',
  3: 'carrier',
  4: 'vm',
  5: 'stream',
  6: 'vault',
};

export function OPTIONS() {
  return handleOptions();
}

function resolveStageParam(url) {
  const nodeParam = (url.searchParams.get('node') || '').trim().toLowerCase();
  if (nodeParam && NODE_TO_STAGE[nodeParam]) {
    return { stage: NODE_TO_STAGE[nodeParam], node: nodeParam };
  }
  const stageParam = Number(url.searchParams.get('stage') || 1);
  if (STAGE_TO_NODE[stageParam]) {
    return { stage: stageParam, node: STAGE_TO_NODE[stageParam] };
  }
  return { stage: 0, node: nodeParam || 'unknown' };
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

function safeEqualStr(a, b) {
  const ba = Buffer.from(String(a || ''), 'utf8');
  const bb = Buffer.from(String(b || ''), 'utf8');
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

/**
 * Loads ONLY the hints attached to this specific node/stage, annotated with unlock status.
 */
async function loadNodeHints(db, teamId, stage, node) {
  try {
    const chalSnap = await db.collection('ctfChallenges').doc(CHALLENGE_SLUG).get();
    if (!chalSnap.exists) return [];
    const allHints = Array.isArray(chalSnap.data().hints) ? chalSnap.data().hints : [];
    const matched = allHints.filter(
      (h) => (h.node && h.node === node) || Number(h.stage) === stage
    );
    if (!matched.length) return [];

    const results = await Promise.all(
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
    return results;
  } catch {
    return [];
  }
}

export async function GET(request) {
  try {
    const { user, team, db } = await requireTeamPlayer(request);
    await ensureLiveOrAdmin(db, user);

    const url = new URL(request.url);
    const { stage, node } = resolveStageParam(url);
    const download = url.searchParams.get('download') || '';

    if (!stage) {
      return errorResponse('Unknown mission endpoint.', 404, 'UNKNOWN_NODE');
    }

    requireStageClearance(request, CHALLENGE_SLUG, team.id, stage);

    // Binary downloads short-circuit before JSON metadata
    if (stage === 3 && download === 'wav') {
      const wavBuf = buildStage3Wav(team.id);
      return new Response(wavBuf, {
        status: 200,
        headers: {
          'Content-Type': 'audio/wav',
          'Content-Disposition': `attachment; filename="beacon_capture_${team.id.slice(0, 6)}.wav"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    if (stage === 4 && (download === 'vm' || download === 'runner')) {
      const bundle = buildStage4VmBundle(team.id);
      if (download === 'vm') {
        return new Response(bundle.vmBytes, {
          status: 200,
          headers: {
            'Content-Type': 'application/octet-stream',
            'Content-Disposition': 'attachment; filename="codec.vm"',
            'Cache-Control': 'no-store',
          },
        });
      }
      return new Response(bundle.runnerSource, {
        status: 200,
        headers: {
          'Content-Type': 'text/javascript; charset=utf-8',
          'Content-Disposition': 'attachment; filename="vm_runner.mjs"',
          'Cache-Control': 'no-store',
        },
      });
    }

    if (stage === 5 && download === 'bin') {
      const binBuf = buildStage5BinaryDump(team.id);
      return new Response(binBuf, {
        status: 200,
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': 'attachment; filename="telemetry_dump.bin"',
          'Cache-Control': 'no-store',
        },
      });
    }

    const [nodeHints, solveSnap] = await Promise.all([
      loadNodeHints(db, team.id, stage, node),
      db.collection('ctfSolves').doc(`${team.id}_${CHALLENGE_SLUG}`).get(),
    ]);

    const baseMeta = {
      ok: true,
      slug: CHALLENGE_SLUG,
      title: 'Merkle Clock',
      domain: 'CRYPTO',
      difficulty: 'EASY',
      node,
      teamName: team.name,
      teamScore: team.score,
      solved: solveSnap.exists,
      hints: nodeHints,
    };

    if (stage === 1) {
      return json({
        ...baseMeta,
        nodeTitle: 'Silent Transducer',
        widget: 'probe_automaton',
        briefing:
          'An undocumented 4-symbol telemetry transducer guards this node. Send pulse strings (`0`–`3`) to the live console, analyze how resonance and state hashes react, and identify the exact 6-symbol lock sequence that reaches `100%` resonance.',
        note: 'Retain the 4-hex key emitted upon lock.',
      });
    }

    if (stage === 2) {
      return json({
        ...baseMeta,
        nodeTitle: 'Optical Phase Lattice',
        widget: 'optical_phase',
        briefing:
          'A scrambled 3D projection cloud hides a 6-character hexadecimal calibration glyph. Manually tune Azimuth, Elevation, and Depth-Focus until the scattered points snap into a readable glyph, then verify it below.',
        note: 'Retain the verified 6-character glyph.',
        pointCloud: buildStage2PointCloud(team.id),
      });
    }

    if (stage === 3) {
      return json({
        ...baseMeta,
        nodeTitle: 'Sub-Carrier Audio Lab',
        widget: 'audio_dsp',
        briefing:
          'A noisy acoustic capture (`16 kHz`, mono 16-bit PCM) contains loud low-frequency decoys masking a quiet upper-band FSK burst preceded by a 1-byte sync preamble (`0xAB`) and terminated by an XOR check byte. Download the audio capture, demodulate the hidden channel, and submit the 8-hex-char payload key.',
        note: 'Retain the decoded 8-hex key.',
        downloadUrl: `/api/challenges/${CHALLENGE_SLUG}?node=carrier&download=wav`,
      });
    }

    if (stage === 4) {
      const bundle = buildStage4VmBundle(team.id);
      return json({
        ...baseMeta,
        nodeTitle: 'Undocumented Codec VM',
        widget: 'bytecode_vm',
        briefing:
          'Download `codec.vm` (128 bytes of raw bytecode) and `vm_runner.mjs`. Reverse-engineer the instructions to uncover the hidden frame magic, non-standard CRC-32 polynomial, LFSR tap mask, and sequence XOR mask. Run the VM on the 16-byte calibration probe below using the upper 16 bits of your acoustic key as `r0`, then submit the resulting digest (`R4`) and polynomial (`R2`).',
        probeHex: bundle.probeHex,
        vmHexPreview: bundle.vmBytes.toString('hex'),
        downloads: [
          { name: 'codec.vm (128 B)', url: `/api/challenges/${CHALLENGE_SLUG}?node=vm&download=vm` },
          { name: 'vm_runner.mjs', url: `/api/challenges/${CHALLENGE_SLUG}?node=vm&download=runner` },
        ],
      });
    }

    if (stage === 5) {
      return json({
        ...baseMeta,
        nodeTitle: 'Raw Telemetry Stream',
        widget: 'binary_slicer',
        briefing:
          'Download `telemetry_dump.bin` (~1.15 MB of unaligned noise, decoys, and 16 embedded 72-byte frames). Scan for your discovered magic header, filter to the 12 frames passing your custom CRC-32 over bytes `[0..67]`, unmask `frameId` (`0..11`) at `[6..7]` using `R5`, and de-whiten each 56-byte payload `[8..63]` with the Galois LFSR seeded per frame by `(r0 XOR (frameId * 0x0101))`.',
        note: 'Each de-whitened 56-byte payload encodes 6 UInt64BE coefficients + 1 UInt64BE RHS (`b`). Submit `SHA256(b0:b1:...:b11)` in decimal sorted by `frameId 0..11`.',
        downloadUrl: `/api/challenges/${CHALLENGE_SLUG}?node=stream&download=bin`,
      });
    }

    return json({
      ...baseMeta,
      nodeTitle: 'Consensus Vault',
      widget: 'final_vault',
      prime: PRIME_P.toString(10),
      briefing:
        'Of your 12 de-whitened linear equations over the Mersenne prime field `p = 2^61 - 1`, exactly **2 frames carry Byzantine RHS drift** while 10 agree on a unique 6-element secret vector `s[0..5]`. Recover `s[0..5]`, isolate the 2 faulty `frameId`s, and compute the SHA-256 Merkle root salted with your transducer key (`s1`) and optical glyph (`s2`).',
      merkleFormula:
        'Leaf[i] = SHA256("CF27:" + s1_lower + ":" + s2_upper + ":" + i + ":" + decimal(s[i]))  |  Parent = SHA256("CF27:NODE:" || Left32 || Right32) (duplicate odd last node)',
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request) {
  try {
    const { user, team, db } = await requireTeamPlayer(request);
    await ensureLiveOrAdmin(db, user);

    const url = new URL(request.url);
    const { stage } = resolveStageParam(url);
    const action = url.searchParams.get('action') || 'verify';
    const body = await readJsonBody(request);

    if (!stage) {
      return errorResponse('Unknown mission endpoint.', 404, 'UNKNOWN_NODE');
    }

    requireStageClearance(request, CHALLENGE_SLUG, team.id, stage, body);
    const sec = getTeamSecrets(team.id);

    if (stage === 1 && action === 'probe') {
      const res = probeStage1Automaton(team.id, body.sequence);
      return json({ ok: true, ...res });
    }

    if (stage === 1) {
      const seq = String(body.answer || body.syncSequence || '').trim();
      if (!safeEqualStr(seq, sec.syncSeq)) {
        return json({ ok: true, verified: false, message: 'Incorrect lock sequence. Keep probing the transducer.' });
      }
      const nextToken = issueStageToken(CHALLENGE_SLUG, team.id, 1);
      return json({
        ok: true,
        verified: true,
        nextNode: 'lattice',
        passToken: nextToken,
        stage1Key: sec.stage1Key,
        nextUrl: `/c/${CHALLENGE_SLUG}/lattice`,
        message: `Transducer synchronized (key: ${sec.stage1Key}). Optical lattice node unlocked.`,
      });
    }

    if (stage === 2) {
      const glyph = String(body.answer || body.glyph || '').trim().toUpperCase();
      if (!safeEqualStr(glyph, sec.stage2Glyph)) {
        return json({ ok: true, verified: false, message: 'Optical glyph mismatch. Re-align the 3D phase controls.' });
      }
      const nextToken = issueStageToken(CHALLENGE_SLUG, team.id, 2);
      return json({
        ok: true,
        verified: true,
        nextNode: 'carrier',
        passToken: nextToken,
        stage2Glyph: sec.stage2Glyph,
        nextUrl: `/c/${CHALLENGE_SLUG}/carrier`,
        message: `Calibration glyph verified (${sec.stage2Glyph}). Acoustic sub-carrier node unlocked.`,
      });
    }

    if (stage === 3) {
      const key = String(body.answer || body.dspKey || '').trim().toLowerCase().replace(/^0x/, '');
      if (!safeEqualStr(key, sec.stage3Key)) {
        return json({ ok: true, verified: false, message: 'Decoded acoustic key mismatch. Verify preamble 0xAB and upper carrier band.' });
      }
      const nextToken = issueStageToken(CHALLENGE_SLUG, team.id, 3);
      return json({
        ok: true,
        verified: true,
        nextNode: 'vm',
        passToken: nextToken,
        stage3Key: sec.stage3Key,
        nextUrl: `/c/${CHALLENGE_SLUG}/vm`,
        message: 'Acoustic key verified. Codec VM node unlocked.',
      });
    }

    if (stage === 4) {
      const digest = String(body.answer || body.calibrationDigest || '').trim().toLowerCase().replace(/^0x/, '');
      const polyHex = String(body.crcPoly || '').trim().toLowerCase().replace(/^0x/, '');
      const expectedPoly = sec.crcPoly.toString(16).padStart(8, '0');

      if (!safeEqualStr(digest, sec.stage4Digest) || (polyHex && !safeEqualStr(polyHex, expectedPoly))) {
        return json({
          ok: true,
          verified: false,
          message: 'Calibration digest or CRC polynomial mismatch. Check r0 and VM execution.',
        });
      }
      const nextToken = issueStageToken(CHALLENGE_SLUG, team.id, 4);
      return json({
        ok: true,
        verified: true,
        nextNode: 'stream',
        passToken: nextToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/stream`,
        message: 'Codec verified. Raw telemetry stream node unlocked.',
      });
    }

    if (stage === 5) {
      const proof = String(body.answer || body.extractionProof || '').trim().toLowerCase();
      if (!safeEqualStr(proof, sec.stage5Proof)) {
        return json({
          ok: true,
          verified: false,
          message: 'Extraction SHA-256 mismatch. Verify custom CRC filtering, per-frame LFSR seed, and sorting by frameId 0..11.',
        });
      }
      const nextToken = issueStageToken(CHALLENGE_SLUG, team.id, 5);
      return json({
        ok: true,
        verified: true,
        nextNode: 'vault',
        passToken: nextToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/vault`,
        message: 'Telemetry stream verified. Consensus vault unlocked.',
      });
    }

    if (stage === 6) {
      const { stateVector, faultyFrameIds, merkleRoot } = body || {};
      if (!Array.isArray(stateVector) || stateVector.length !== 6) {
        return errorResponse('stateVector must contain 6 decimal strings.', 400, 'INVALID_VECTOR');
      }
      if (!Array.isArray(faultyFrameIds) || faultyFrameIds.length !== 2) {
        return errorResponse('faultyFrameIds must contain 2 integers.', 400, 'INVALID_FAULTS');
      }
      if (typeof merkleRoot !== 'string' || !/^[0-9a-fA-F]{64}$/.test(merkleRoot.trim())) {
        return errorResponse('merkleRoot must be a 64-char hex SHA-256 string.', 400, 'INVALID_MERKLE');
      }

      const expectedVec = sec.stateVector.map((x) => x.toString(10));
      const normVec = stateVector.map((x) => String(x).trim());
      const normFaults = faultyFrameIds.map((x) => Number(x)).sort((a, b) => a - b);

      const vecOk = normVec.every((v, i) => v === expectedVec[i]);
      const faultsOk =
        normFaults[0] === sec.faultyFrameIds[0] && normFaults[1] === sec.faultyFrameIds[1];
      const rootOk = safeEqualStr(merkleRoot.trim().toLowerCase(), sec.merkleRoot);

      if (!vecOk || !faultsOk || !rootOk) {
        return json({
          ok: true,
          verified: false,
          diagnostics: { vecOk, faultsOk, rootOk },
          message: 'Consensus verification failed. Review diagnostics and confirm your Merkle leaf salt.',
        });
      }

      const flag = generateDynamicTeamFlag(CHALLENGE_SLUG, team.id, FLAG_BODY_PREFIX);
      return json({
        ok: true,
        verified: true,
        flag,
        message: 'Consensus verified. Unique team flag released.',
      });
    }

    return errorResponse('Unsupported mission node.', 400, 'UNKNOWN_NODE');
  } catch (err) {
    return handleApiError(err);
  }
}
