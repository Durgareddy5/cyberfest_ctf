/**
 * CyberFest 2027 CTF — Challenge 20: Astrolabe Kernel (Grand Finale 6-Node Stateless API)
 *
 * Opaque semantic nodes:
 *   ingress -> mmu -> rtty -> slit -> firmware -> astrolabe
 *
 * Anti-AI Zero-Leakage Protocol:
 *   - No cache target sets, RTTY params/text, Fresnel phase params/code, 2x2 Hill matrix keys,
 *     or Astrolabe target ring rotations are ever leaked on GET payloads.
 *   - Live 2-Way LRU cache probe oracle (?node=ingress&action=probe).
 *   - Live 2x2 Hill Matrix + Barrel-Rotator coprocessor oracle (?node=firmware&action=encode).
 *   - Zero timers; final verification checks the 3 concentric Celestial Astrolabe ring alignments.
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
  getAstrolabeKernelTeamSecrets,
  simulateCacheProbe,
  evaluateMmuConfig,
  buildRttyWav,
  buildFresnelHologram,
  buildFirmwareBin,
  encodeFirmwareBlob,
  buildAstrolabePublicSpec,
} from '../../lib/challenges/astrolabe-kernel-core.js';
import { json, errorResponse, readJsonBody, handleOptions } from '../../lib/http.js';

const NODE_TO_STAGE = {
  ingress: 1,
  mmu: 2,
  rtty: 3,
  slit: 4,
  firmware: 5,
  astrolabe: 6,
};

const STAGE_TO_NODE = {
  1: 'ingress',
  2: 'mmu',
  3: 'rtty',
  4: 'slit',
  5: 'firmware',
  6: 'astrolabe',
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

    if (stage === 3 && (download === 'wav' || download === 'kernel_rtty.wav')) {
      const { wavBuffer } = buildRttyWav(team.id);
      return new Response(wavBuffer, {
        status: 200,
        headers: {
          'Content-Type': 'audio/wav',
          'Content-Disposition': 'attachment; filename="kernel_rtty.wav"',
          'Cache-Control': 'no-store',
        },
      });
    }

    if (stage === 5 && (download === 'bin' || download === 'fw' || download === 'astrolabe_fw.bin')) {
      const bin = buildFirmwareBin(team.id);
      return new Response(bin, {
        status: 200,
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': 'attachment; filename="astrolabe_fw.bin"',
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
      title: 'Astrolabe Kernel',
      domain: 'PWN',
      difficulty: 'HARD',
      node,
      teamName: team.name,
      teamScore: Number(team.score || 0),
      solved: solveSnap.exists,
      hints,
    };

    if (stage === 1) {
      return json({
        ...base,
        nodeTitle: '2-Way LRU Cache Latency Probe Bench',
        numSets: 8,
        numWays: 2,
        numPhases: 4,
        probeEndpoint: `/api/challenges/${CHALLENGE_SLUG}?node=ingress&action=probe`,
      });
    }

    if (stage === 2) {
      const { node2 } = getAstrolabeKernelTeamSecrets(team.id);
      return json({
        ...base,
        nodeTitle: '2-Level Virtual Memory MMU Patchboard',
        vectors: node2.vectors,
      });
    }

    if (stage === 3) {
      const wav = buildRttyWav(team.id);
      return json({
        ...base,
        nodeTitle: 'Asynchronous BFSK RTTY Demodulator',
        sampleRate: wav.sampleRate,
        durationSec: wav.durationSec,
        wavB64: wav.wavBuffer.toString('base64'),
        audioUrl: `/api/challenges/${CHALLENGE_SLUG}?node=rtty&download=wav`,
      });
    }

    if (stage === 4) {
      return json({
        ...base,
        nodeTitle: '2D Digital Fresnel Hologram Interferometer',
        ...buildFresnelHologram(team.id),
      });
    }

    if (stage === 5) {
      const bin = buildFirmwareBin(team.id);
      return json({
        ...base,
        nodeTitle: 'Astrolabe Micro-Firmware Coprocessor Oracle',
        firmwareBytes: bin.length,
        firmwarePreviewHex: bin.subarray(0, 24).toString('hex'),
        downloadUrl: `/api/challenges/${CHALLENGE_SLUG}?node=firmware&download=bin`,
        oracleEndpoint: `/api/challenges/${CHALLENGE_SLUG}?node=firmware&action=encode`,
      });
    }

    // Stage 6: Celestial Astrolabe Planisphere (no target positions leaked — ephemeris came from astrolabe_fw.bin!)
    return json({
      ...base,
      nodeTitle: 'Celestial Astrolabe Planisphere Vault',
      spec: buildAstrolabePublicSpec(team.id),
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

    const secrets = getAstrolabeKernelTeamSecrets(team.id);

    // --- Node 1: 2-Way LRU Cache Latency Probe Bench ---
    if (node === 'ingress') {
      if (action === 'probe') {
        const res = simulateCacheProbe(team.id, body.phase, body.primedSets);
        if (!res) return errorResponse('Invalid cache phase index (0–3).', 400, 'INVALID_PHASE');
        return json({ ok: true, probe: res });
      }

      const footprint = String(body.footprint || '')
        .trim()
        .replace(/[^0-7]/g, '');
      if (!footprint || !safeEqual(footprint, secrets.node1.cacheFootprint)) {
        return json({
          ok: true,
          verified: false,
          message: 'Cache footprint mismatch. For each phase Φ0–Φ3, prime all 8 sets and record [Single-Miss Set, Double-Miss Set] (8 digits total).',
        });
      }
      return json({
        ok: true,
        verified: true,
        message: 'Enclave L1 cache footprint confirmed. Virtual-memory MMU patchboard unlocked.',
        nextNode: 'mmu',
        passToken: issueStageToken(CHALLENGE_SLUG, team.id, 1),
        nextUrl: '/c/astrolabe-kernel/mmu.html',
        cacheFootprint: footprint,
      });
    }

    // --- Node 2: 2-Level Virtual Memory MMU Patchboard ---
    if (node === 'mmu') {
      const ev = evaluateMmuConfig(body.pd, body.ptFrames, secrets.node2.vectors);
      if (!ev.allPassed) {
        const msg = ev.wxViolation
          ? 'Hardware W^X violation detected! No present Page Table Entry may enable both Write (W) and Exec (X).'
          : `${ev.passedCount}/${secrets.node2.vectors.length} MMU translation vectors passed. Verify PDE/PTE indices, PFNs, and R/W/X permissions.`;
        return json({ ok: true, verified: false, message: msg, evaluation: ev });
      }
      return json({
        ok: true,
        verified: true,
        message: 'All 6 virtual-memory MMU hardware vectors & W^X invariants verified. RTTY receiver unlocked.',
        nextNode: 'rtty',
        passToken: issueStageToken(CHALLENGE_SLUG, team.id, 2),
        nextUrl: '/c/astrolabe-kernel/rtty.html',
      });
    }

    // --- Node 3: Asynchronous 8N1 BFSK RTTY Demodulator ---
    if (node === 'rtty') {
      const code = String(body.code || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '');
      if (!code || !safeEqual(code, secrets.node3.rttyCode)) {
        return json({
          ok: true,
          verified: false,
          message: 'RTTY kernel passkey mismatch. Lock Center Frequency, Shift (170/425/850 Hz), Polarity, and Baud Rate (50/75/100) until clean 6-char ASCII appears.',
        });
      }
      return json({
        ok: true,
        verified: true,
        message: 'RTTY teletype passkey authenticated. Digital Fresnel interferometer unlocked.',
        nextNode: 'slit',
        passToken: issueStageToken(CHALLENGE_SLUG, team.id, 3),
        nextUrl: '/c/astrolabe-kernel/slit.html',
        rttyCode: code,
      });
    }

    // --- Node 4: 2D Digital Fresnel Hologram ---
    if (node === 'slit') {
      const code = String(body.code || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '');
      if (!code || !safeEqual(code, secrets.node4.holoCode)) {
        return json({
          ok: true,
          verified: false,
          message: 'Hologram focus code mismatch. Tune Horizontal Focus Zx, Vertical Focus Zy, and Oblique Astigmatism Axy until the 2D diffraction fringes snap into 4 sharp characters.',
        });
      }
      return json({
        ok: true,
        verified: true,
        message: 'Fresnel diffraction plate refocused. Micro-firmware coprocessor oracle unlocked.',
        nextNode: 'firmware',
        passToken: issueStageToken(CHALLENGE_SLUG, team.id, 4),
        nextUrl: '/c/astrolabe-kernel/firmware.html',
        holoCode: code,
      });
    }

    // --- Node 5: Unlabeled astrolabe_fw.bin + Live 2x2 Hill Matrix Oracle ---
    if (node === 'firmware') {
      if (action === 'encode') {
        const rawHex = String(body.hex || '')
          .trim()
          .replace(/\s+/g, '')
          .replace(/^0x/i, '');
        if (!rawHex || rawHex.length % 4 !== 0 || !/^[0-9a-fA-F]+$/.test(rawHex)) {
          return errorResponse('Provide an even number of bytes (2–32 bytes, multiple of 4 hex chars) for the 16-bit coprocessor.', 400, 'INVALID_HEX');
        }
        const inBuf = Buffer.from(rawHex, 'hex');
        if (inBuf.length < 2 || inBuf.length > 32) {
          return errorResponse('Oracle payload must be 2–32 bytes (even length).', 400, 'INVALID_LENGTH');
        }
        const encoded = encodeFirmwareBlob(inBuf, secrets.node5);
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
      if (!seal || !safeEqual(seal, secrets.node5.fwSeal)) {
        return json({
          ok: true,
          verified: false,
          message: 'Firmware seal mismatch. Recover the 2x2 matrix mod 256, counter drift, and output bit rotations to decrypt astrolabe_fw.bin and keep its ephemeris lines.',
        });
      }
      return json({
        ok: true,
        verified: true,
        message: 'Micro-firmware seal authenticated. Celestial Astrolabe Planisphere Vault unlocked.',
        nextNode: 'astrolabe',
        passToken: issueStageToken(CHALLENGE_SLUG, team.id, 5),
        nextUrl: '/c/astrolabe-kernel/astrolabe.html',
        fwSeal: seal,
      });
    }

    // --- Node 6: Zero-Timer Celestial Astrolabe Planisphere Vault ---
    if (node === 'astrolabe') {
      const posOuter = ((Number(body.posOuter) % 24) + 24) % 24;
      const posMid = ((Number(body.posMid) % 24) + 24) % 24;
      const posInner = ((Number(body.posInner) % 24) + 24) % 24;

      const okOuter = posOuter === secrets.node6.targetOuter;
      const okMid = posMid === secrets.node6.targetMid;
      const okInner = posInner === secrets.node6.targetInner;

      if (!okOuter || !okMid || !okInner) {
        const aligned = (okOuter ? 1 : 0) + (okMid ? 1 : 0) + (okInner ? 1 : 0);
        return json({
          ok: true,
          verified: false,
          aligned,
          message: `Celestial conjunction incomplete (${aligned}/3 rings locked). Align Zenith Glyph, Mid Aperture under Outer Star, and Alidade Needle per astrolabe_fw.bin.`,
        });
      }

      const flag = generateDynamicTeamFlag(CHALLENGE_SLUG, team.id, FLAG_BODY_PREFIX);
      return json({
        ok: true,
        verified: true,
        flag,
        message: 'Celestial Astrolabe Planisphere locked in exact conjunction! Grand Finale Astrolabe Kernel flag released.',
      });
    }

    return errorResponse('Unknown mission endpoint.', 404, 'UNKNOWN_NODE');
  } catch (err) {
    return handleApiError(err);
  }
}
