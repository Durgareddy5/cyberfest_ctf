/**
 * CyberFest 2027 CTF — Challenge 07: Ring0 Atlas (Opaque 6-Node Stateless API)
 *
 * Opaque semantic nodes:
 *   ingress -> paging -> elf64 -> stackvm -> arena -> kernel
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
  getRing0TeamSecrets,
  buildPagingMemory,
  buildElf64Module,
  runStackVmChain,
  buildArenaTrace,
} from '../../lib/challenges/ring0-atlas-core.js';
import { json, errorResponse, readJsonBody, handleOptions } from '../../lib/http.js';

const CHALLENGE_SLUG = 'ring0-atlas';
const FLAG_BODY_PREFIX = 'ring0_atlas';

const NODE_TO_STAGE = {
  ingress: 1,
  paging: 2,
  elf64: 3,
  stackvm: 4,
  arena: 5,
  kernel: 6,
};

const STAGE_TO_NODE = {
  1: 'ingress',
  2: 'paging',
  3: 'elf64',
  4: 'stackvm',
  5: 'arena',
  6: 'kernel',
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

    const sec = getRing0TeamSecrets(team.id);

    // Binary / Artifact Downloads
    if (stage === 2 && download === 'mem') {
      const memBuf = buildPagingMemory(team.id);
      return new Response(memBuf, {
        status: 200,
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': 'attachment; filename="phys_mem.bin"',
          'Cache-Control': 'no-store',
        },
      });
    }

    if (stage === 3 && download === 'elf') {
      const elfBuf = buildElf64Module(team.id);
      return new Response(elfBuf, {
        status: 200,
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': 'attachment; filename="atlas_mod.elf"',
          'Cache-Control': 'no-store',
        },
      });
    }

    if (stage === 5 && download === 'ops') {
      const trace = buildArenaTrace(team.id);
      return new Response(
        JSON.stringify({ arenaSize: trace.arenaSize, ops: trace.ops }, null, 2),
        {
          status: 200,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Content-Disposition': 'attachment; filename="arena_ops.json"',
            'Cache-Control': 'no-store',
          },
        }
      );
    }

    const [hints, solveSnap] = await Promise.all([
      loadNodeHints(db, team.id, stage, node),
      db.collection('ctfSolves').doc(`${team.id}_${CHALLENGE_SLUG}`).get(),
    ]);

    const base = {
      ok: true,
      slug: CHALLENGE_SLUG,
      title: 'Ring0 Atlas',
      domain: 'PWN',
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
        nodeTitle: 'AMD64 ABI Struct Alignment',
        fields: sec.abi.fields,
        rawStructHex: sec.abi.rawStructHex,
      });
    }

    if (stage === 2) {
      return json({
        ...base,
        nodeTitle: 'x86-64 Page Table Walk',
        cr3PhysicalHex: sec.cr3PhysicalHex,
        targetVaddrHex: sec.targetVaddrHex,
        memSizeBytes: 65536,
        downloadUrl: `/api/challenges/${CHALLENGE_SLUG}?node=paging&download=mem`,
      });
    }

    if (stage === 3) {
      return json({
        ...base,
        nodeTitle: 'ELF64 Relocation Audit',
        targetSymbol: 'atlas_seed_table',
        downloadUrl: `/api/challenges/${CHALLENGE_SLUG}?node=elf64&download=elf`,
      });
    }

    if (stage === 4) {
      return json({
        ...base,
        nodeTitle: 'Stack-VM Micro-Op Chain',
        chainLength: sec.stackVm.chainLength,
        initRegsHex: sec.stackVm.initRegs.map((r) => r.toString(16).padStart(4, '0')),
        targetRegsHex: sec.stackVm.targetRegs.map((r) => r.toString(16).padStart(4, '0')),
        consts: sec.stackVm.consts,
        gadgets: sec.stackVm.gadgets,
      });
    }

    if (stage === 5) {
      return json({
        ...base,
        nodeTitle: 'Coalescing Heap Arena',
        arenaSize: 4096,
        totalOps: 75,
        downloadUrl: `/api/challenges/${CHALLENGE_SLUG}?node=arena&download=ops`,
      });
    }

    return json({
      ...base,
      nodeTitle: 'Ring-0 Kernel Attestation',
      kernelFormula:
        'key = SHA256("RING0:" + cr3PhysicalHex + ":" + physAddrHex + ":" + physWordHex)\nmsg = elfResolvedHash + "|" + vmCheckpointHex + "|" + arenaLayoutHash\nkernelDigest = HMAC_SHA256(key, msg)',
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

    const sec = getRing0TeamSecrets(team.id);

    // Stage 1: Verify AMD64 ABI structSize & activeBytesSha256Prefix
    if (stage === 1) {
      const sz = Number(body.structSize);
      const sha = String(body.activeShaPrefix || '').trim().toLowerCase().replace(/^0x/, '');
      if (sz !== sec.abi.structSize || !safeEqual(sha, sec.abi.activeShaPrefix)) {
        return json({
          ok: true,
          verified: false,
          message: 'ABI struct mismatch. Align each field to its natural boundary, strip all padding bytes (including trailing padding), and hash only the active field bytes.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 1);
      return json({
        ok: true,
        verified: true,
        nextNode: 'paging',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/paging`,
        cr3PhysicalHex: sec.cr3PhysicalHex,
        targetVaddrHex: sec.targetVaddrHex,
        message: `ABI layout verified (sizeof=${sec.abi.structSize}). CR3=0x${sec.cr3PhysicalHex} · VA=0x${sec.targetVaddrHex}.`,
      });
    }

    // Stage 2: Verify x86-64 4-level page-table walk physAddrHex & physWordHex
    if (stage === 2) {
      const pAddr = String(body.physAddrHex || '').trim().toLowerCase().replace(/^0x/, '').padStart(8, '0');
      const pWord = String(body.physWordHex || '').trim().toLowerCase().replace(/^0x/, '');
      if (!safeEqual(pAddr, sec.physAddrHex) || !safeEqual(pWord, sec.physWordHex)) {
        return json({
          ok: true,
          verified: false,
          message: 'Page walk mismatch. Split VA into [47:39] PML4, [38:30] PDPT, [29:21] PD, [20:12] PT, [11:0] offset, check Present bit 0, and read 8 raw bytes at PhysAddr.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 2);
      return json({
        ok: true,
        verified: true,
        nextNode: 'elf64',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/elf64`,
        physAddrHex: sec.physAddrHex,
        physWordHex: sec.physWordHex,
        message: `MMU translation verified (0x${sec.physAddrHex} -> ${sec.physWordHex}). ELF64 module unlocked.`,
      });
    }

    // Stage 3: Verify ELF64 resolved symbol & relocation hash
    if (stage === 3) {
      const h = String(body.elfResolvedHash || body.answer || '').trim().toLowerCase().replace(/^0x/, '');
      if (!safeEqual(h, sec.elfResolvedHash)) {
        return json({
          ok: true,
          verified: false,
          message: 'ELF64 resolution mismatch. Apply all R_X86_64_64 relocations from .rela.rodata onto .rodata, XOR every uint64LE in atlas_seed_table (32B) with .note.cf27, and compute SHA256[:16].',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 3);
      return json({
        ok: true,
        verified: true,
        nextNode: 'stackvm',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/stackvm`,
        elfResolvedHash: sec.elfResolvedHash,
        message: `ELF64 relocations verified (${sec.elfResolvedHash}). Stack-VM chamber unlocked.`,
      });
    }

    // Stage 4: Verify any valid length-6 micro-op chain reaching exact targetRegs
    if (stage === 4) {
      const rawChain = Array.isArray(body.chain)
        ? body.chain.map((x) => String(x).trim().toUpperCase())
        : String(body.chain || '')
            .split(/[\s,\->]+/)
            .filter(Boolean)
            .map((x) => x.trim().toUpperCase());
      const validIds = new Set(['G0', 'G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7']);
      if (rawChain.length !== 6 || !rawChain.every((g) => validIds.has(g))) {
        return json({ ok: true, verified: false, message: 'Chain must consist of exactly 6 micro-ops from G0..G7.' });
      }
      const outRegs = runStackVmChain(sec.stackVm.initRegs, rawChain, sec.stackVm.consts);
      const ok = outRegs.every((v, i) => v === sec.stackVm.targetRegs[i]);
      if (!ok) {
        return json({
          ok: true,
          verified: false,
          message: `Chain produced (${outRegs.map((r) => '0x' + r.toString(16).padStart(4, '0')).join(', ')}), target mismatch.`,
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 4);
      return json({
        ok: true,
        verified: true,
        nextNode: 'arena',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/arena`,
        vmCheckpointHex: sec.vmCheckpointHex,
        message: `Micro-op chain reached exact target registers! Checkpoint ${sec.vmCheckpointHex} issued.`,
      });
    }

    // Stage 5: Verify boundary-tag coalescing heap arena simulation
    if (stage === 5) {
      const fc = Number(body.freeCount);
      const lf = Number(body.largestFreeSize);
      const ah = String(body.arenaLayoutHash || '').trim().toLowerCase().replace(/^0x/, '');
      if (
        fc !== sec.arenaSummary.freeCount ||
        lf !== sec.arenaSummary.largestFreeSize ||
        !safeEqual(ah, sec.arenaSummary.arenaLayoutHash)
      ) {
        return json({
          ok: true,
          verified: false,
          message: 'Heap arena layout mismatch. Enforce 16-byte alignment align16(8 + size), first-fit splitting (>= 16B remainder), and immediate bi-directional coalescing on FREE.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 5);
      return json({
        ok: true,
        verified: true,
        nextNode: 'kernel',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/kernel`,
        arenaLayoutHash: sec.arenaSummary.arenaLayoutHash,
        message: `Heap arena state verified (${sec.arenaSummary.arenaLayoutHash}). Ring-0 Attestation unlocked.`,
      });
    }

    // Stage 6: Final Cross-Node Ring-0 Kernel Attestation -> Unique Dynamic Flag
    if (stage === 6) {
      const kd = String(body.kernelDigest || '').trim().toLowerCase();
      if (!/^[0-9a-f]{64}$/.test(kd)) {
        return errorResponse('kernelDigest must be a 64-character hex HMAC-SHA256 digest.', 400, 'INVALID_KERNEL_DIGEST');
      }
      if (!safeEqual(kd, sec.finalKernelDigest)) {
        return json({
          ok: true,
          verified: false,
          message: 'Ring-0 attestation rejected. Verify cr3PhysicalHex (8 hex), physAddrHex (8 hex), physWordHex (16 hex), elfResolvedHash, vmCheckpointHex, and arenaLayoutHash.',
        });
      }
      const flag = generateDynamicTeamFlag(CHALLENGE_SLUG, team.id, FLAG_BODY_PREFIX);
      return json({
        ok: true,
        verified: true,
        flag,
        message: 'Ring-0 Kernel Attestation verified. Unique team flag released.',
      });
    }

    return errorResponse('Unsupported node.', 400, 'UNKNOWN_NODE');
  } catch (err) {
    return handleApiError(err);
  }
}
