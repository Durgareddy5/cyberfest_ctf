/**
 * CyberFest 2027 CTF — Challenge 14: Silicon Bus (Opaque 6-Node Stateless API)
 *
 * Opaque semantic nodes:
 *   ingress -> gates -> thermal -> registers -> jtag -> pcb
 *
 * Anti-AI Zero-Leakage Protocol:
 *   - No plaintext codes, switch solutions, pipeline orders, or netlists leaked on GET payloads.
 *   - Live JTAG boundary-scan scrambler probe (?node=jtag&action=scan).
 *   - Zero timers; final verification runs authoritative 2-layer PCB DRC.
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
  getSiliconBusTeamSecrets,
  buildLogicAnalyzerCapture,
  evaluateGateCircuit,
  buildThermalDiePayload,
  runMicroPipeline,
  buildBootFuseRom,
  scrambleJtagStream,
  verifyPcbRouting,
} from '../../lib/challenges/silicon-bus-core.js';
import { json, errorResponse, readJsonBody, handleOptions } from '../../lib/http.js';

const NODE_TO_STAGE = {
  ingress: 1,
  gates: 2,
  thermal: 3,
  registers: 4,
  jtag: 5,
  pcb: 6,
};

const STAGE_TO_NODE = {
  1: 'ingress',
  2: 'gates',
  3: 'thermal',
  4: 'registers',
  5: 'jtag',
  6: 'pcb',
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

    if (stage === 5 && download === 'rom') {
      const romBuf = buildBootFuseRom(team.id);
      return new Response(romBuf, {
        status: 200,
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': 'attachment; filename="boot_fuse.rom"',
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
      title: 'Silicon Bus',
      domain: 'PWN',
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
        nodeTitle: 'Logic Analyzer Bus Capture',
        ...buildLogicAnalyzerCapture(team.id),
      });
    }

    if (stage === 2) {
      const sec = getSiliconBusTeamSecrets(team.id);
      return json({
        ...base,
        nodeTitle: 'Silicon Gate Breadboard',
        circuit: sec.breadboard.circuit,
      });
    }

    if (stage === 3) {
      return json({
        ...base,
        nodeTitle: 'Infrared Die Microscope',
        ...buildThermalDiePayload(team.id),
      });
    }

    if (stage === 4) {
      const sec = getSiliconBusTeamSecrets(team.id);
      return json({
        ...base,
        nodeTitle: 'Micro-ALU Pipeline Debugger',
        initRegs: sec.microAlu.initRegs,
        targetRegs: sec.microAlu.targetRegs,
        ops: sec.microAlu.ops,
      });
    }

    if (stage === 5) {
      return json({
        ...base,
        nodeTitle: 'JTAG Boundary-Scan Port',
        downloadUrl: `/api/challenges/${CHALLENGE_SLUG}?node=jtag&download=rom`,
      });
    }

    // Stage 6: 2-Layer PCB Via Jumper Board (do NOT leak target netlist — player got it from boot_fuse.rom!)
    const sec = getSiliconBusTeamSecrets(team.id);
    return json({
      ...base,
      nodeTitle: 'Dual-Layer PCB Jumper Board',
      rows: sec.pcb.rows,
      cols: sec.pcb.cols,
      sources: sec.pcb.sources,
      targets: sec.pcb.targets,
      vias: sec.pcb.vias,
      keepouts: sec.pcb.keepouts,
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

    const sec = getSiliconBusTeamSecrets(team.id);

    // Stage 1: Verify Logic Analyzer Bus Code
    if (stage === 1) {
      const code = String(body.code || body.answer || '').trim().toUpperCase();
      if (!safeEqual(code, sec.busCode)) {
        return json({
          ok: true,
          verified: false,
          message: 'Bus capture mismatch. Configure Clock Edge, CS Polarity, Lane Order, and Frame Offset until the LED diagnostic matrix resolves cleanly.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 1);
      return json({
        ok: true,
        verified: true,
        nextNode: 'gates',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/gates`,
        busCode: sec.busCode,
        message: `Synchronous bus decoded (${sec.busCode}). Silicon Gate Breadboard unlocked.`,
      });
    }

    // Stage 2: Verify 6-Switch Combinational Silicon Gate Breadboard
    if (stage === 2) {
      const switchBits = Number(body.switchBits);
      if (!Number.isInteger(switchBits) || switchBits < 0 || switchBits > 63) {
        return errorResponse('Invalid 6-bit DIP switch mask.', 400, 'INVALID_SWITCHES');
      }
      const evalRes = evaluateGateCircuit(sec.breadboard.circuit, switchBits);
      if (!evalRes.allHigh) {
        return json({
          ok: true,
          verified: false,
          message: 'Output rail fault. All four output LEDs (OUT0–OUT3) must simultaneously read HIGH (1).',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 2);
      return json({
        ok: true,
        verified: true,
        nextNode: 'thermal',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/thermal`,
        gateTag: sec.gateTag,
        message: `Silicon logic latched (${sec.gateTag}). Infrared Die Microscope unlocked.`,
      });
    }

    // Stage 3: Verify Infrared Die Microscope 4-char code
    if (stage === 3) {
      const code = String(body.code || body.answer || '').trim().toUpperCase();
      if (!safeEqual(code, sec.dieCode)) {
        return json({
          ok: true,
          verified: false,
          message: 'Thermal die signature mismatch. Energize each power rail, sweep the IR probe over the die, and order the 4 glowing glyphs by their pin-dot indicators (1 to 4).',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 3);
      return json({
        ok: true,
        verified: true,
        nextNode: 'registers',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/registers`,
        dieCode: sec.dieCode,
        message: `Die thermal signature confirmed (${sec.dieCode}). Micro-ALU Pipeline Debugger unlocked.`,
      });
    }

    // Stage 4: Verify 4-Register Bare-Metal Micro-ALU Pipeline Order
    if (stage === 4) {
      const order = Array.isArray(body.order) ? body.order.map(Number) : [];
      const sorted = order.slice().sort((a, b) => a - b);
      if (order.length !== 6 || !sorted.every((v, i) => v === i)) {
        return errorResponse('Order must be a permutation of [0, 1, 2, 3, 4, 5].', 400, 'INVALID_ORDER');
      }
      const finalRegs = runMicroPipeline(sec.microAlu.initRegs, sec.microAlu.ops, order);
      const matched = finalRegs.every((v, i) => v === sec.microAlu.targetRegs[i]);
      if (!matched) {
        return json({
          ok: true,
          verified: false,
          message: 'Final register bank mismatch. Reorder the six microcode instructions until [R0..R3] halt on the exact target hex values.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 4);
      return json({
        ok: true,
        verified: true,
        nextNode: 'jtag',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/jtag`,
        aluTag: sec.aluTag,
        message: `Micro-ALU pipeline locked (${sec.aluTag}). JTAG Boundary-Scan Port unlocked.`,
      });
    }

    // Stage 5A: Live JTAG Boundary-Scan Scrambler Probe (1..16 bytes hex)
    if (stage === 5 && action === 'scan') {
      const hex = String(body.inputHex || '').replace(/[^0-9a-fA-F]/g, '').toLowerCase();
      if (!hex || hex.length < 2 || hex.length > 32 || hex.length % 2 !== 0) {
        return errorResponse('Provide 1 to 16 bytes (2 to 32 hex chars).', 400, 'INVALID_SCAN_LEN');
      }
      const inBuf = Buffer.from(hex, 'hex');
      const outBuf = scrambleJtagStream(inBuf, sec.jtagParams);
      return json({
        ok: true,
        inputHex: inBuf.toString('hex'),
        outputHex: outBuf.toString('hex'),
      });
    }

    // Stage 5B: Verify JTAG Fuse Token decrypted from boot_fuse.rom
    if (stage === 5) {
      const tok = String(body.fuseToken || body.answer || '').trim().toLowerCase().replace(/^0x/, '');
      if (!safeEqual(tok, sec.fuseToken)) {
        return json({
          ok: true,
          verified: false,
          message: 'Fuse token mismatch. Probe the JTAG boundary-scan chain to characterize its byte scrambler, then decode boot_fuse.rom.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 5);
      return json({
        ok: true,
        verified: true,
        nextNode: 'pcb',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/pcb`,
        fuseToken: sec.fuseToken,
        message: `Boot fuse ROM verified (${sec.fuseToken}). Keep the 4-net PCB pinout — Dual-Layer PCB Jumper Board unlocked.`,
      });
    }

    // Stage 6: Verify 2-Layer Interactive PCB Via Jumper Board DRC
    if (stage === 6) {
      const drc = verifyPcbRouting(sec.pcb, body.traces);
      if (!drc.passed) {
        return json({
          ok: true,
          verified: false,
          message: `DRC FAILED: ${drc.reason}`,
        });
      }
      const flag = generateDynamicTeamFlag(CHALLENGE_SLUG, team.id, FLAG_BODY_PREFIX);
      return json({
        ok: true,
        verified: true,
        flag,
        message: 'Electrical DRC passed (0 shorts, 4/4 nets verified). Silicon Bus opened — unique team flag released.',
      });
    }

    return errorResponse('Unsupported node.', 400, 'UNKNOWN_NODE');
  } catch (err) {
    return handleApiError(err);
  }
}
