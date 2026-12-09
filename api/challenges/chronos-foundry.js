/**
 * CyberFest 2027 CTF — Challenge 03: Chronos Foundry (Opaque 6-Node Stateless API)
 *
 * Opaque semantic nodes:
 *   ingress -> gates -> firmware -> trace -> sbox -> die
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
  AES_SBOX,
  getChronosTeamSecrets,
  verifyReticle,
  evaluateNetlist,
  probeUndocumentedOpcode,
  buildPowerTraces,
} from '../../lib/challenges/chronos-foundry-core.js';
import { json, errorResponse, readJsonBody, handleOptions } from '../../lib/http.js';

const CHALLENGE_SLUG = 'chronos-foundry';
const FLAG_BODY_PREFIX = 'chronos_foundry';

const NODE_TO_STAGE = {
  ingress: 1,
  gates: 2,
  firmware: 3,
  trace: 4,
  sbox: 5,
  die: 6,
};

const STAGE_TO_NODE = {
  1: 'ingress',
  2: 'gates',
  3: 'firmware',
  4: 'trace',
  5: 'sbox',
  6: 'die',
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

    const sec = getChronosTeamSecrets(team.id);

    // Binary / Artifact Downloads
    if (stage === 2 && download === 'netlist') {
      const payload = JSON.stringify(
        {
          inputCount: sec.netlist.inputCount,
          outputCount: sec.netlist.outputCount,
          targetOutHex: sec.netlist.targetOutHex,
          outputWires: sec.netlist.outputWires,
          gates: sec.netlist.gates,
        },
        null,
        2
      );
      return new Response(payload, {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': 'attachment; filename="chronos_netlist.json"',
          'Cache-Control': 'no-store',
        },
      });
    }

    if (stage === 3 && download === 'rom') {
      return new Response(sec.rom.romBuf, {
        status: 200,
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': 'attachment; filename="chronos_rom.bin"',
          'Cache-Control': 'no-store',
        },
      });
    }

    if (stage === 4 && download === 'traces') {
      const cpa = buildPowerTraces(team.id);
      return new Response(cpa.binary, {
        status: 200,
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': 'attachment; filename="power_traces.bin"',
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
      title: 'Chronos Foundry',
      domain: 'REV',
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
        nodeTitle: 'Photolithography Reticle',
        puzzle: {
          size: sec.reticle.size,
          initialGrid: sec.reticle.initialGrid,
          stencilOffsets: sec.reticle.stencilOffsets,
        },
      });
    }

    if (stage === 2) {
      return json({
        ...base,
        nodeTitle: 'Combinational Gate Netlist',
        gateCount: sec.netlist.gates.length,
        targetOutHex: sec.netlist.targetOutHex,
        downloadUrl: `/api/challenges/${CHALLENGE_SLUG}?node=gates&download=netlist`,
      });
    }

    if (stage === 3) {
      return json({
        ...base,
        nodeTitle: 'Chronos-16 BootROM',
        romSizeBytes: sec.rom.romBuf.length,
        instructionCount: sec.rom.instructionCount,
        rodataWordsCount: sec.rom.rodataWordsCount,
        downloadUrl: `/api/challenges/${CHALLENGE_SLUG}?node=firmware&download=rom`,
      });
    }

    if (stage === 4) {
      const cpa = buildPowerTraces(team.id);
      return json({
        ...base,
        nodeTitle: 'Power Trace CPA Lab',
        numTraces: cpa.numTraces,
        numSamples: cpa.numSamples,
        previewTraces: cpa.previewTraces,
        sbox: AES_SBOX,
        downloadUrl: `/api/challenges/${CHALLENGE_SLUG}?node=trace&download=traces`,
      });
    }

    if (stage === 5) {
      return json({
        ...base,
        nodeTitle: 'Galois S-Box Co-Processor',
        degree: sec.gfPoly.degree,
        faultCount: sec.gfPoly.faultIndices.length,
        samples: sec.gfPoly.samples,
        evalPoints: sec.gfPoly.evalXs,
      });
    }

    return json({
      ...base,
      nodeTitle: 'Silicon Die Attestation',
      attestationFormula:
        'key = SHA256("CHRONOS:" + dieSerial + ":" + busMaskHex + ":" + gateKeyHex)\nmsg = bootPasscodeHex + "|" + aesSubkeyHex + "|" + polyHex + "|" + polyDigestHex\nattestation = HMAC_SHA256(key, msg)',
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

    const sec = getChronosTeamSecrets(team.id);

    // Stage 1: Verify 4x4 Ternary Reticle Clicks
    if (stage === 1) {
      const check = verifyReticle(sec.reticle, body.clickCounts);
      if (!check.ok) {
        return json({ ok: true, verified: false, message: check.reason });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 1);
      return json({
        ok: true,
        verified: true,
        nextNode: 'gates',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/gates`,
        dieSerial: sec.dieSerial,
        busMaskHex: sec.busMaskHex,
        message: `Wafer reticle calibrated! Die ${sec.dieSerial} unlocked (bus mask 0x${sec.busMaskHex}).`,
      });
    }

    // Stage 2a: Interactive Gate Netlist Probe
    if (stage === 2 && action === 'probe') {
      const inpHex = String(body.inputHex || '').trim().toLowerCase().replace(/^0x/, '');
      if (!/^[0-9a-f]{1,8}$/.test(inpHex)) {
        return errorResponse('inputHex must be 1..8 hex digits (uint32).', 400, 'INVALID_INPUT_HEX');
      }
      const inpVal = parseInt(inpHex, 16) >>> 0;
      const outVal = evaluateNetlist(sec.netlist, inpVal);
      return json({
        ok: true,
        inputHex: inpVal.toString(16).padStart(8, '0'),
        outputHex: outVal.toString(16).padStart(8, '0'),
        matchesTarget: outVal.toString(16).padStart(8, '0') === sec.netlist.targetOutHex,
      });
    }

    // Stage 2b: Verify 32-bit Gate Key
    if (stage === 2) {
      const keyHex = String(body.gateKey || body.answer || '').trim().toLowerCase().replace(/^0x/, '');
      if (!safeEqual(keyHex, sec.netlist.gateKeyHex)) {
        return json({
          ok: true,
          verified: false,
          message: 'Gate key mismatch. Reverse the combinational DAG (or solve via SAT/SMT) to find the unique 32-bit preimage.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 2);
      return json({
        ok: true,
        verified: true,
        nextNode: 'firmware',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/firmware`,
        gateKeyHex: sec.netlist.gateKeyHex,
        message: `Combinational gate preimage verified (0x${sec.netlist.gateKeyHex}). BootROM chamber unlocked.`,
      });
    }

    // Stage 3a: Live Silicon Micro-Trace Probe for 4 Undocumented Opcodes
    if (stage === 3 && action === 'probe') {
      const opcode = Number(body.opcode);
      const r0 = parseInt(String(body.r0 || '0').replace(/^0x/i, ''), 16);
      const r1 = parseInt(String(body.r1 || '0').replace(/^0x/i, ''), 16);
      const imm16 = parseInt(String(body.imm16 || '0').replace(/^0x/i, ''), 16);
      if (!Number.isFinite(r0) || !Number.isFinite(r1) || !Number.isFinite(imm16)) {
        return errorResponse('r0, r1, and imm16 must be valid 16-bit hex integers.', 400, 'INVALID_REGS');
      }
      const result = probeUndocumentedOpcode(opcode, r0, r1, imm16);
      return json({
        ok: true,
        opcodeHex: `0x${opcode.toString(16).padStart(2, '0')}`,
        r0In: (r0 & 0xffff).toString(16).padStart(4, '0'),
        r1In: (r1 & 0xffff).toString(16).padStart(4, '0'),
        immIn: (imm16 & 0xffff).toString(16).padStart(4, '0'),
        r0Out: result.toString(16).padStart(4, '0'),
      });
    }

    // Stage 3b: Verify 64-bit BootROM Passcode
    if (stage === 3) {
      const codeHex = String(body.bootPasscode || body.answer || '').trim().toLowerCase().replace(/^0x/, '');
      if (!safeEqual(codeHex, sec.rom.bootPasscodeHex)) {
        return json({
          ok: true,
          verified: false,
          message: 'Boot passcode rejected. Unmask .rodata using your Node 1 busMask, characterize opcodes 0x11..0x14, and invert the ROM backward.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 3);
      return json({
        ok: true,
        verified: true,
        nextNode: 'trace',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/trace`,
        bootPasscodeHex: sec.rom.bootPasscodeHex,
        message: `BootROM signature verified (${sec.rom.bootPasscodeHex}). Power Trace Lab unlocked.`,
      });
    }

    // Stage 4: Verify 8-Byte CPA Recovered Subkey
    if (stage === 4) {
      const subHex = String(body.aesSubkey || body.answer || '').trim().toLowerCase().replace(/^0x/, '');
      if (!safeEqual(subHex, sec.aesSubkeyHex)) {
        return json({
          ok: true,
          verified: false,
          message: 'Subkey mismatch. Correlate Hamming Weight of AES_SBOX[pt[b] ^ k] across all 48 traces and 120 sample points.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 4);
      return json({
        ok: true,
        verified: true,
        nextNode: 'sbox',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/sbox`,
        aesSubkeyHex: sec.aesSubkeyHex,
        message: `Side-channel subkey extracted (${sec.aesSubkeyHex}). Galois Co-Processor unlocked.`,
      });
    }

    // Stage 5: Verify Unknown Irreducible Polynomial + Fault-Free Evaluation Digest
    if (stage === 5) {
      const polyHex = String(body.polyHex || '').trim().toLowerCase().replace(/^0x/, '');
      const digestHex = String(body.polyDigest || '').trim().toLowerCase().replace(/^0x/, '');
      if (!safeEqual(polyHex, sec.gfPoly.polyHex) || !safeEqual(digestHex, sec.gfPoly.polyDigest)) {
        return json({
          ok: true,
          verified: false,
          message: 'Polynomial or evaluation digest mismatch. Test all 30 degree-8 irreducible polynomials over GF(2) and reject the 4 faulty samples.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 5);
      return json({
        ok: true,
        verified: true,
        nextNode: 'die',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/die`,
        polyHex: sec.gfPoly.polyHex,
        polyDigest: sec.gfPoly.polyDigest,
        message: `GF(2^8) polynomial 0x${sec.gfPoly.polyHex} & digest ${sec.gfPoly.polyDigest} verified. Die Attestation unlocked.`,
      });
    }

    // Stage 6: Final Cross-Node Silicon Die Attestation -> Unique Dynamic Flag
    if (stage === 6) {
      const att = String(body.attestation || '').trim().toLowerCase();
      if (!/^[0-9a-f]{64}$/.test(att)) {
        return errorResponse('attestation must be a 64-character hex HMAC-SHA256 digest.', 400, 'INVALID_ATTESTATION');
      }
      if (!safeEqual(att, sec.finalAttestation)) {
        return json({
          ok: true,
          verified: false,
          message: 'Die attestation rejected. Verify dieSerial, busMaskHex, gateKeyHex, bootPasscodeHex, aesSubkeyHex, polyHex, and polyDigestHex.',
        });
      }
      const flag = generateDynamicTeamFlag(CHALLENGE_SLUG, team.id, FLAG_BODY_PREFIX);
      return json({
        ok: true,
        verified: true,
        flag,
        message: 'Silicon die attested. Unique team flag released.',
      });
    }

    return errorResponse('Unsupported node.', 400, 'UNKNOWN_NODE');
  } catch (err) {
    return handleApiError(err);
  }
}
