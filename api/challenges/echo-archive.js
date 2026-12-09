/**
 * CyberFest 2027 CTF — Challenge 18: Echo Archive (Opaque 6-Node Stateless API)
 *
 * Opaque semantic nodes:
 *   ingress -> sonar -> tape -> anaglyph -> journal -> tomography
 *
 * Anti-AI Zero-Leakage Protocol:
 *   - No plaintext codes, bit-plane indices, beacon coordinates, turnaround biases,
 *     tape direction/speed/digits, stereo shifts, codec keys, or tomography voxel grids
 *     are ever returned on GET payloads.
 *   - Live sonar ping oracle (?node=sonar&action=ping).
 *   - Live journal stream codec oracle (?node=journal&action=encode).
 *   - Zero timers; final verification checks the reconstructed 7x7 X-ray voxel cross-section.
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
  getEchoArchiveTeamSecrets,
  buildBitplanePlate,
  evaluateSonarPing,
  buildMagneticTapeWav,
  buildStereoPlates,
  buildJournalBin,
  encodeJournalStream,
  buildTomographyPublicSpec,
  verifyTomographySubmission,
} from '../../lib/challenges/echo-archive-core.js';
import { json, errorResponse, readJsonBody, handleOptions } from '../../lib/http.js';

const NODE_TO_STAGE = {
  ingress: 1,
  sonar: 2,
  tape: 3,
  anaglyph: 4,
  journal: 5,
  tomography: 6,
};

const STAGE_TO_NODE = {
  1: 'ingress',
  2: 'sonar',
  3: 'tape',
  4: 'anaglyph',
  5: 'journal',
  6: 'tomography',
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

    if (stage === 3 && (download === 'wav' || download === 'echo_tape.wav')) {
      const { wavBuffer } = buildMagneticTapeWav(team.id);
      return new Response(wavBuffer, {
        status: 200,
        headers: {
          'Content-Type': 'audio/wav',
          'Content-Disposition': 'attachment; filename="echo_tape.wav"',
          'Cache-Control': 'no-store',
        },
      });
    }

    if (stage === 5 && (download === 'bin' || download === 'journal' || download === 'fs_journal.bin')) {
      const bin = buildJournalBin(team.id);
      return new Response(bin, {
        status: 200,
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': 'attachment; filename="fs_journal.bin"',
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
      title: 'Echo Archive',
      domain: 'FORENSICS',
      difficulty: 'EASY',
      node,
      teamName: team.name,
      teamScore: Number(team.score || 0),
      solved: solveSnap.exists,
      hints,
    };

    if (stage === 1) {
      return json({
        ...base,
        nodeTitle: 'Bit-Plane Forensic Microscope',
        ...buildBitplanePlate(team.id),
      });
    }

    if (stage === 2) {
      const { node2 } = getEchoArchiveTeamSecrets(team.id);
      return json({
        ...base,
        nodeTitle: 'Clock-Biased Acoustic Trilateration',
        gridSize: node2.gridSize,
        channelLabels: ['ALPHA', 'BETA', 'GAMMA'],
        pingEndpoint: `/api/challenges/${CHALLENGE_SLUG}?node=sonar&action=ping`,
      });
    }

    if (stage === 3) {
      const { sampleRate, durationSec, wavBuffer } = buildMagneticTapeWav(team.id);
      return json({
        ...base,
        nodeTitle: 'Reel-to-Reel Magnetic Tape Deck',
        sampleRate,
        durationSec,
        wavB64: wavBuffer.toString('base64'),
        audioUrl: `/api/challenges/${CHALLENGE_SLUG}?node=tape&download=wav`,
        syncRangeHz: [400, 1600],
        fskTracksHz: [500, 650, 800, 950, 1100, 1250, 1400, 1550],
      });
    }

    if (stage === 4) {
      return json({
        ...base,
        nodeTitle: 'Chromatic Stereo-Disparity Microscope',
        ...buildStereoPlates(team.id),
      });
    }

    if (stage === 5) {
      const bin = buildJournalBin(team.id);
      return json({
        ...base,
        nodeTitle: 'Forensic Disk Journal Oracle',
        journalBytes: bin.length,
        journalPreviewHex: bin.subarray(0, 24).toString('hex'),
        downloadUrl: `/api/challenges/${CHALLENGE_SLUG}?node=journal&download=bin`,
        oracleEndpoint: `/api/challenges/${CHALLENGE_SLUG}?node=journal&action=encode`,
      });
    }

    // Stage 6: 7x7 X-Ray Tomography Cross-Section Vault (R5, R6 & Diags withheld for Node 5 coupling)
    return json({
      ...base,
      nodeTitle: 'X-Ray Tomography Cross-Section Vault',
      spec: buildTomographyPublicSpec(team.id),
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

    const secrets = getEchoArchiveTeamSecrets(team.id);

    // --- Node 1: Bit-Plane Differential Microscope ---
    if (node === 'ingress') {
      const code = String(body.code || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '');
      if (!code || !safeEqual(code, secrets.node1.planeCode)) {
        return json({
          ok: true,
          verified: false,
          message: 'Microscope token mismatch. Isolate the differential bit-plane pair where the random carrier cancels out.',
        });
      }
      return json({
        ok: true,
        verified: true,
        message: 'Differential bit-plane token confirmed. Acoustic chamber access granted.',
        nextNode: 'sonar',
        passToken: issueStageToken(CHALLENGE_SLUG, team.id, 1),
        nextUrl: '/c/echo-archive/sonar.html',
        planeCode: code,
      });
    }

    // --- Node 2: Clock-Biased Acoustic Trilateration ---
    if (node === 'sonar') {
      if (action === 'ping') {
        const res = evaluateSonarPing(team.id, body.x, body.y);
        if (!res) {
          return errorResponse('Ping coordinates out of 16x16 chamber bounds.', 400, 'INVALID_COORDS');
        }
        return json({ ok: true, ping: res });
      }

      const pins = Array.isArray(body.pins) ? body.pins : [];
      if (pins.length !== 3) {
        return json({
          ok: true,
          verified: false,
          message: 'Place all three acoustic beacon pins (ALPHA, BETA, GAMMA) before verifying.',
        });
      }
      let matched = 0;
      for (let k = 0; k < 3; k++) {
        const p = pins[k] || {};
        if (Number(p.x) === secrets.node2.beacons[k].x && Number(p.y) === secrets.node2.beacons[k].y) {
          matched += 1;
        }
      }
      if (matched < 3) {
        return json({
          ok: true,
          verified: false,
          matched,
          message: `${matched}/3 beacons localized. Adjust each channel turnaround delay slider until all echo rings snap onto one exact lattice vertex.`,
        });
      }
      const coordSummary = secrets.node2.beacons.map((b) => `${b.label[0]}(${b.x},${b.y})`).join(' ');
      return json({
        ok: true,
        verified: true,
        message: 'All three sub-floor beacons localized. Reel-to-reel tape archive unlocked.',
        nextNode: 'tape',
        passToken: issueStageToken(CHALLENGE_SLUG, team.id, 2),
        nextUrl: '/c/echo-archive/tape.html',
        coordSummary,
      });
    }

    // --- Node 3: Reel-to-Reel Magnetic Tape Deck ---
    if (node === 'tape') {
      const pin = String(body.pin || '')
        .trim()
        .replace(/[^0-7]/g, '');
      if (!pin || !safeEqual(pin, secrets.node3.tapePin)) {
        return json({
          ok: true,
          verified: false,
          message: 'Tape sequence mismatch. Align direction and capstan speed so the sync chirp rises 400→1600 Hz and tones sit squarely on tracks 0–7.',
        });
      }
      return json({
        ok: true,
        verified: true,
        message: 'Magnetic tape FSK telemetry verified. Stereo-disparity lab unlocked.',
        nextNode: 'anaglyph',
        passToken: issueStageToken(CHALLENGE_SLUG, team.id, 3),
        nextUrl: '/c/echo-archive/anaglyph.html',
        tapePin: pin,
      });
    }

    // --- Node 4: Chromatic Stereo-Disparity Microscope ---
    if (node === 'anaglyph') {
      const code = String(body.code || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '');
      if (!code || !safeEqual(code, secrets.node4.stereoCode)) {
        return json({
          ok: true,
          verified: false,
          message: 'Stereo code mismatch. Shift ΔX and ΔY in XOR Difference mode until the static background drops to solid black.',
        });
      }
      return json({
        ok: true,
        verified: true,
        message: 'Stereo-disparity plate registered. Disk journal oracle unlocked.',
        nextNode: 'journal',
        passToken: issueStageToken(CHALLENGE_SLUG, team.id, 4),
        nextUrl: '/c/echo-archive/journal.html',
        stereoCode: code,
      });
    }

    // --- Node 5: Unlabeled fs_journal.bin + Live Stream Codec Oracle ---
    if (node === 'journal') {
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
        const encoded = encodeJournalStream(inBuf, secrets.node5);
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
      if (!seal || !safeEqual(seal, secrets.node5.journalSeal)) {
        return json({
          ok: true,
          verified: false,
          message: 'Journal seal mismatch. Probe the encoder to invert fs_journal.bin and keep the offline tomography lines.',
        });
      }
      return json({
        ok: true,
        verified: true,
        message: 'Disk journal seal confirmed. X-ray tomography vault initialized.',
        nextNode: 'tomography',
        passToken: issueStageToken(CHALLENGE_SLUG, team.id, 5),
        nextUrl: '/c/echo-archive/tomography.html',
        journalSeal: seal,
      });
    }

    // --- Node 6: Zero-Timer 7x7 X-Ray Tomography Voxel Scanner ---
    if (node === 'tomography') {
      const check = verifyTomographySubmission(team.id, body.grid);
      if (!check.ok) {
        return json({
          ok: true,
          verified: false,
          matchedCells: check.matchedCells,
          message: `Cross-section mismatch (${check.matchedCells}/49 voxels aligned). Verify Rows 5–6 and both diagonal totals from fs_journal.bin.`,
        });
      }

      const flag = generateDynamicTeamFlag(CHALLENGE_SLUG, team.id, FLAG_BODY_PREFIX);

      return json({
        ok: true,
        verified: true,
        flag,
        message: 'X-Ray tomography cross-section reconstructed! Dynamic Echo Archive flag unlocked.',
      });
    }

    return errorResponse('Unknown mission endpoint.', 404, 'UNKNOWN_NODE');
  } catch (err) {
    return handleApiError(err);
  }
}
