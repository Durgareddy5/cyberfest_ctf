/**
 * CyberFest 2027 CTF — Challenge 10: Wasm Labyrinth (Opaque 6-Node Stateless API)
 *
 * Opaque semantic nodes:
 *   ingress -> automaton -> wasm -> huffman -> ast -> engine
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
  getWasmLabTeamSecrets,
  buildLicenseDfa,
  buildVerifierWasm,
  buildPackedHuffmanStream,
} from '../../lib/challenges/wasm-labyrinth-core.js';
import { json, errorResponse, readJsonBody, handleOptions } from '../../lib/http.js';

const CHALLENGE_SLUG = 'wasm-labyrinth';
const FLAG_BODY_PREFIX = 'wasm_labyrinth';

const NODE_TO_STAGE = {
  ingress: 1,
  automaton: 2,
  wasm: 3,
  huffman: 4,
  ast: 5,
  engine: 6,
};

const STAGE_TO_NODE = {
  1: 'ingress',
  2: 'automaton',
  3: 'wasm',
  4: 'huffman',
  5: 'ast',
  6: 'engine',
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

    const sec = getWasmLabTeamSecrets(team.id);

    // Binary / Artifact Downloads
    if (stage === 2 && download === 'dfa') {
      const dfa = buildLicenseDfa(team.id);
      return new Response(JSON.stringify(dfa, null, 2), {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': 'attachment; filename="license_dfa.json"',
          'Cache-Control': 'no-store',
        },
      });
    }

    if (stage === 3 && download === 'wasm') {
      const wasmBuf = buildVerifierWasm(team.id);
      return new Response(wasmBuf, {
        status: 200,
        headers: {
          'Content-Type': 'application/wasm',
          'Content-Disposition': 'attachment; filename="verifier.wasm"',
          'Cache-Control': 'no-store',
        },
      });
    }

    if (stage === 4 && download === 'bin') {
      const packed = buildPackedHuffmanStream(team.id);
      return new Response(packed, {
        status: 200,
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': 'attachment; filename="packed_stream.bin"',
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
      title: 'Wasm Labyrinth',
      domain: 'REV',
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
        nodeTitle: 'Reversible Cellular Automaton',
        ruleNum: sec.cellular.ruleNum,
        steps: sec.cellular.steps,
        row5Hex: sec.cellular.row5Hex,
        row6Hex: sec.cellular.row6Hex,
      });
    }

    if (stage === 2) {
      const dfa = buildLicenseDfa(team.id);
      return json({
        ...base,
        nodeTitle: 'Weighted DFA License Verifier',
        keyLength: dfa.keyLength,
        startState: dfa.startState,
        acceptState: dfa.acceptState,
        targetWeight: dfa.targetWeight,
        downloadUrl: `/api/challenges/${CHALLENGE_SLUG}?node=automaton&download=dfa`,
      });
    }

    if (stage === 3) {
      return json({
        ...base,
        nodeTitle: 'WebAssembly Binary Verifier',
        exportSignature: 'verify(a: i32, b: i32) -> i32',
        downloadUrl: `/api/challenges/${CHALLENGE_SLUG}?node=wasm&download=wasm`,
      });
    }

    if (stage === 4) {
      return json({
        ...base,
        nodeTitle: 'Canonical Huffman Stream',
        downloadUrl: `/api/challenges/${CHALLENGE_SLUG}?node=huffman&download=bin`,
      });
    }

    if (stage === 5) {
      return json({
        ...base,
        nodeTitle: 'MBA Expression Deobfuscation',
        modulus: sec.mba.modulus,
        equations: sec.mba.equations,
      });
    }

    return json({
      ...base,
      nodeTitle: 'Runtime Engine Seal',
      engineFormula:
        'key = SHA256("WASM:" + moduleId + ":" + vmSaltHex + ":" + licenseKey)\nmsg = wasmKeyHex + "|" + huffmanSecret + "|" + mbaSolutionHash\nengineMac = HMAC_SHA256(key, msg)',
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
    const body = await readJsonBody(request);

    if (!stage) return errorResponse('Unknown mission endpoint.', 404, 'UNKNOWN_NODE');
    requireStageClearance(request, CHALLENGE_SLUG, team.id, stage, body);

    const sec = getWasmLabTeamSecrets(team.id);

    // Stage 1: Verify reversed Cellular Automaton row0 & row1
    if (stage === 1) {
      const r0 = String(body.row0Hex || '').trim().toLowerCase().replace(/^0x/, '').padStart(4, '0');
      const r1 = String(body.row1Hex || '').trim().toLowerCase().replace(/^0x/, '').padStart(4, '0');
      if (!safeEqual(r0, sec.cellular.row0Hex) || !safeEqual(r1, sec.cellular.row1Hex)) {
        return json({
          ok: true,
          verified: false,
          message: 'Seed rows mismatch. Invert prev[i] = next[i] ^ ruleBit(cur[(i+1)&15], cur[i], cur[(i+15)&15]) backward 5 generations from (row5, row6).',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 1);
      return json({
        ok: true,
        verified: true,
        nextNode: 'automaton',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/automaton`,
        moduleId: sec.moduleId,
        vmSaltHex: sec.vmSaltHex,
        message: `Automaton reversed! Module ${sec.moduleId} · VM Salt 0x${sec.vmSaltHex}.`,
      });
    }

    // Stage 2: Verify 10-char DFA licenseKey
    if (stage === 2) {
      const key = String(body.licenseKey || body.answer || '').trim().toUpperCase();
      if (!safeEqual(key, sec.licenseKey)) {
        return json({
          ok: true,
          verified: false,
          message: 'License key mismatch. Find the unique length-10 path from S00 to S41 whose transition weights sum exactly to targetWeight.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 2);
      return json({
        ok: true,
        verified: true,
        nextNode: 'wasm',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/wasm`,
        licenseKey: sec.licenseKey,
        message: `DFA license key accepted (${sec.licenseKey}). WebAssembly module unlocked.`,
      });
    }

    // Stage 3: Verify WebAssembly 64-bit key (aHex || bHex)
    if (stage === 3) {
      const wk = String(body.wasmKeyHex || body.answer || '').trim().toLowerCase().replace(/^0x/, '');
      if (!safeEqual(wk, sec.wasmKeyHex)) {
        return json({
          ok: true,
          verified: false,
          message: 'WASM key mismatch. Disassemble verifier.wasm, invert the 4 ARX rounds backward from targetA & targetB, and verify locally via verify(a, b) == 1.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 3);
      return json({
        ok: true,
        verified: true,
        nextNode: 'huffman',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/huffman`,
        wasmKeyHex: sec.wasmKeyHex,
        message: `WebAssembly key inverted (${sec.wasmKeyHex}). Huffman stream unlocked.`,
      });
    }

    // Stage 4: Verify Canonical Huffman + delta huffmanSecret
    if (stage === 4) {
      const hs = String(body.huffmanSecret || body.answer || '').trim().toLowerCase().replace(/^0x/, '');
      if (!safeEqual(hs, sec.huffmanSecret)) {
        return json({
          ok: true,
          verified: false,
          message: 'Huffman secret mismatch. Reconstruct canonical codes from the CHUF table, decode MSB-first bitstream, and undo byte-delta seeded with vmSaltHex[0..1].',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 4);
      return json({
        ok: true,
        verified: true,
        nextNode: 'ast',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/ast`,
        huffmanSecret: sec.huffmanSecret,
        message: `Compressed stream decoded (${sec.huffmanSecret}). MBA AST lab unlocked.`,
      });
    }

    // Stage 5: Verify MBA deobfuscation solution hash
    if (stage === 5) {
      const mh = String(body.mbaSolutionHash || body.answer || '').trim().toLowerCase().replace(/^0x/, '');
      if (!safeEqual(mh, sec.mba.mbaSolutionHash)) {
        return json({
          ok: true,
          verified: false,
          message: 'MBA solution hash mismatch. Collapse the MBA identities into a 4x4 linear system mod 2^32, solve for uint32 (x0..x3), and compute SHA256(x0Hex:x1Hex:x2Hex:x3Hex)[:16].',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 5);
      return json({
        ok: true,
        verified: true,
        nextNode: 'engine',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/engine`,
        mbaSolutionHash: sec.mba.mbaSolutionHash,
        message: `MBA system solved (${sec.mba.mbaSolutionHash}). Runtime Engine Seal unlocked.`,
      });
    }

    // Stage 6: Final Cross-Node Runtime Engine Seal -> Unique Dynamic Flag
    if (stage === 6) {
      const mac = String(body.engineMac || '').trim().toLowerCase();
      if (!/^[0-9a-f]{64}$/.test(mac)) {
        return errorResponse('engineMac must be a 64-character hex HMAC-SHA256 digest.', 400, 'INVALID_ENGINE_MAC');
      }
      if (!safeEqual(mac, sec.finalEngineMac)) {
        return json({
          ok: true,
          verified: false,
          message: 'Runtime Engine seal rejected. Check moduleId, vmSaltHex, licenseKey, wasmKeyHex, huffmanSecret, and mbaSolutionHash.',
        });
      }
      const flag = generateDynamicTeamFlag(CHALLENGE_SLUG, team.id, FLAG_BODY_PREFIX);
      return json({
        ok: true,
        verified: true,
        flag,
        message: 'Runtime Engine authenticated. Unique team flag released.',
      });
    }

    return errorResponse('Unsupported node.', 400, 'UNKNOWN_NODE');
  } catch (err) {
    return handleApiError(err);
  }
}
