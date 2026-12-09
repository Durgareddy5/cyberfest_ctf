/**
 * CyberFest 2027 CTF — Challenge 17: Automaton Vault (Opaque 6-Node Stateless API)
 *
 * Opaque semantic nodes:
 *   ingress -> stack -> dtmf -> mirror -> bytecode -> matrix
 *
 * Anti-AI Zero-Leakage Protocol:
 *   - No plaintext codes, Margolus rules/steps, DTMF PINs, or Lights-Out targets leaked on GET payloads.
 *   - Live VM ROM byte scrambler oracle (?node=bytecode&action=scramble).
 *   - Zero timers; final verification replays clicks on the 5x5 GF(2) Lights-Out matrix.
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
  getAutomatonVaultTeamSecrets,
  buildMargolusLattice,
  runStackTape,
  buildDtmfWav,
  buildFracturedPlaque,
  buildVmRomBin,
  scrambleRomStream,
  replayLightsOutClicks,
} from '../../lib/challenges/automaton-vault-core.js';
import { json, errorResponse, readJsonBody, handleOptions } from '../../lib/http.js';

const NODE_TO_STAGE = {
  ingress: 1,
  stack: 2,
  dtmf: 3,
  mirror: 4,
  bytecode: 5,
  matrix: 6,
};

const STAGE_TO_NODE = {
  1: 'ingress',
  2: 'stack',
  3: 'dtmf',
  4: 'mirror',
  5: 'bytecode',
  6: 'matrix',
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

    if (stage === 3 && download === 'wav') {
      const wavBuf = buildDtmfWav(team.id);
      return new Response(wavBuf, {
        status: 200,
        headers: {
          'Content-Type': 'audio/wav',
          'Content-Disposition': 'attachment; filename="keypad_intercept.wav"',
          'Cache-Control': 'no-store',
        },
      });
    }

    if (stage === 5 && download === 'rom') {
      const romBuf = buildVmRomBin(team.id);
      return new Response(romBuf, {
        status: 200,
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': 'attachment; filename="vm_rom.bin"',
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
      title: 'Automaton Vault',
      domain: 'REV',
      difficulty: 'EASY',
      node,
      teamName: team.name,
      teamScore: team.score,
      solved: solveSnap.exists,
      hints,
    };

    if (stage === 1) {
      return json({
        ...base,
        nodeTitle: 'Margolus Lattice Rewind',
        ...buildMargolusLattice(team.id),
      });
    }

    if (stage === 2) {
      const sec = getAutomatonVaultTeamSecrets(team.id);
      return json({
        ...base,
        nodeTitle: 'Stack-Machine Tape Assembler',
        initStack: sec.stackVm.initStack,
        constVal: sec.stackVm.constVal,
        targetTop: sec.stackVm.targetTop,
        tapeLen: sec.stackVm.tapeLen,
      });
    }

    if (stage === 3) {
      return json({
        ...base,
        nodeTitle: 'DTMF Keypad Intercept',
        audioUrl: `/api/challenges/${CHALLENGE_SLUG}?node=dtmf&download=wav`,
      });
    }

    if (stage === 4) {
      return json({
        ...base,
        nodeTitle: 'Dihedral Quadrant Plaque',
        ...buildFracturedPlaque(team.id),
      });
    }

    if (stage === 5) {
      return json({
        ...base,
        nodeTitle: 'Unmarked VM ROM Oracle',
        downloadUrl: `/api/challenges/${CHALLENGE_SLUG}?node=bytecode&download=rom`,
      });
    }

    // Stage 6: 5x5 Coupled Lights-Out GF(2) Automaton Vault (do NOT leak targetBoard — player got it from vm_rom.bin!)
    const sec = getAutomatonVaultTeamSecrets(team.id);
    return json({
      ...base,
      nodeTitle: 'Lights-Out Automaton Matrix',
      initBoard: sec.lightsOut.initBoard,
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

    const sec = getAutomatonVaultTeamSecrets(team.id);

    // Stage 1: Verify Margolus Lattice 4-char code
    if (stage === 1) {
      const code = String(body.code || body.answer || '').trim().toUpperCase();
      if (!safeEqual(code, sec.latticeCode)) {
        return json({
          ok: true,
          verified: false,
          message: 'Lattice code mismatch. Switch between the three Margolus rules and rewind generations until the scattered pixels coalesce into 4 sharp characters.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 1);
      return json({
        ok: true,
        verified: true,
        nextNode: 'stack',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/stack`,
        latticeCode: sec.latticeCode,
        message: `Lattice rewound cleanly (${sec.latticeCode}). Stack-Machine Tape Assembler unlocked.`,
      });
    }

    // Stage 2: Verify 5-Opcode Reverse-Polish Stack Tape
    if (stage === 2) {
      const tape = Array.isArray(body.tape) ? body.tape.map(String) : [];
      if (tape.length !== sec.stackVm.tapeLen) {
        return errorResponse(`Tape must contain exactly ${sec.stackVm.tapeLen} opcodes.`, 400, 'INVALID_TAPE_LEN');
      }
      const run = runStackTape(sec.stackVm.initStack, sec.stackVm.constVal, tape);
      if (!run.ok || run.stack.length !== 1 || run.stack[0] !== sec.stackVm.targetTop) {
        return json({
          ok: true,
          verified: false,
          message: !run.ok
            ? `VM Fault: ${run.error}`
            : `Halted with stack [${run.stack.join(', ')}] — require single target value ${sec.stackVm.targetTop} (depth 1).`,
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 2);
      return json({
        ok: true,
        verified: true,
        nextNode: 'dtmf',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/dtmf`,
        stackTag: sec.stackTag,
        message: `Stack tape verified (${sec.stackTag}). DTMF Keypad Intercept unlocked.`,
      });
    }

    // Stage 3: Verify 6-Digit DTMF Keypad PIN
    if (stage === 3) {
      const pin = String(body.pin || body.answer || '').replace(/[^0-9*#]/g, '');
      if (!safeEqual(pin, sec.dtmfPin)) {
        return json({
          ok: true,
          verified: false,
          message: 'Keypad PIN mismatch. Step through all six intercepted DTMF bursts and match each active Row × Column tone pair on the telecom matrix.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 3);
      return json({
        ok: true,
        verified: true,
        nextNode: 'mirror',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/mirror`,
        dtmfPin: sec.dtmfPin,
        message: `DTMF keypad sequence accepted (${sec.dtmfPin}). Dihedral Quadrant Plaque unlocked.`,
      });
    }

    // Stage 4: Verify 2x2 Dihedral Quadrant Plaque 4-char code
    if (stage === 4) {
      const code = String(body.code || body.answer || '').trim().toUpperCase();
      if (!safeEqual(code, sec.plaqueCode)) {
        return json({
          ok: true,
          verified: false,
          message: 'Plaque code mismatch. Reassemble all four quadrants with the solid border and top-left anchor pip aligned, then read left-to-right, top-to-bottom.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 4);
      return json({
        ok: true,
        verified: true,
        nextNode: 'bytecode',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/bytecode`,
        plaqueCode: sec.plaqueCode,
        message: `Plaque symmetries restored (${sec.plaqueCode}). Unmarked VM ROM Oracle unlocked.`,
      });
    }

    // Stage 5A: Live VM ROM Scrambler Probe (1..16 bytes hex)
    if (stage === 5 && action === 'scramble') {
      const hex = String(body.inputHex || '').replace(/[^0-9a-fA-F]/g, '').toLowerCase();
      if (!hex || hex.length < 2 || hex.length > 32 || hex.length % 2 !== 0) {
        return errorResponse('Provide 1 to 16 bytes (2 to 32 hex chars).', 400, 'INVALID_ROM_LEN');
      }
      const inBuf = Buffer.from(hex, 'hex');
      const outBuf = scrambleRomStream(inBuf, sec.romParams);
      return json({
        ok: true,
        inputHex: inBuf.toString('hex'),
        outputHex: outBuf.toString('hex'),
      });
    }

    // Stage 5B: Verify ROM Key decrypted from vm_rom.bin
    if (stage === 5) {
      const key = String(body.romKey || body.answer || '').trim().toLowerCase().replace(/^0x/, '');
      if (!safeEqual(key, sec.romKey)) {
        return json({
          ok: true,
          verified: false,
          message: 'ROM key mismatch. Probe the scrambler with zero and single-bit test bytes to recover xorKey, seedByte, and stepConst, then decode vm_rom.bin.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 5);
      return json({
        ok: true,
        verified: true,
        nextNode: 'matrix',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/matrix`,
        romKey: sec.romKey,
        message: `VM ROM decoded (${sec.romKey}). Retain ROW0..ROW4 — Lights-Out Automaton Matrix unlocked.`,
      });
    }

    // Stage 6: Verify 5x5 Coupled Lights-Out GF(2) Automaton Vault
    if (stage === 6) {
      const clicks = Array.isArray(body.clicks) ? body.clicks : [];
      const finalBoard = replayLightsOutClicks(sec.lightsOut.initBoard, clicks);
      const match = finalBoard.every((v, i) => v === sec.lightsOut.targetBoard[i]);
      if (!match) {
        return json({
          ok: true,
          verified: false,
          message: 'Automaton state mismatch. Toggle coupled cells until all 5 rows match ROW0..ROW4 recovered from vm_rom.bin.',
        });
      }
      const flag = generateDynamicTeamFlag(CHALLENGE_SLUG, team.id, FLAG_BODY_PREFIX);
      return json({
        ok: true,
        verified: true,
        flag,
        message: 'GF(2) Automaton Matrix converged. Automaton Vault opened — unique team flag released.',
      });
    }

    return errorResponse('Unsupported node.', 400, 'UNKNOWN_NODE');
  } catch (err) {
    return handleApiError(err);
  }
}
