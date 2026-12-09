/**
 * CyberFest 2027 CTF — Challenge 04: BlackBox Telemetry (Opaque 6-Node Stateless API)
 *
 * Opaque semantic nodes:
 *   ingress -> image -> disk -> journal -> memory -> seal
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
  RAM_BASE_VADDR,
  getBlackboxTeamSecrets,
  verifySectorOrder,
  buildForensicPng,
  buildMicroFsDisk,
  buildWalJournal,
  buildRamDump,
} from '../../lib/challenges/blackbox-telemetry-core.js';
import { json, errorResponse, readJsonBody, handleOptions } from '../../lib/http.js';

const CHALLENGE_SLUG = 'blackbox-telemetry';
const FLAG_BODY_PREFIX = 'blackbox_telemetry';

const NODE_TO_STAGE = {
  ingress: 1,
  image: 2,
  disk: 3,
  journal: 4,
  memory: 5,
  seal: 6,
};

const STAGE_TO_NODE = {
  1: 'ingress',
  2: 'image',
  3: 'disk',
  4: 'journal',
  5: 'memory',
  6: 'seal',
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

    const sec = getBlackboxTeamSecrets(team.id);

    // Binary / Forensic Artifact Downloads
    if (stage === 2 && download === 'png') {
      const pngBuf = buildForensicPng(team.id);
      return new Response(pngBuf, {
        status: 200,
        headers: {
          'Content-Type': 'image/png',
          'Content-Disposition': 'attachment; filename="optical_frame.png"',
          'Cache-Control': 'no-store',
        },
      });
    }

    if (stage === 3 && download === 'img') {
      const imgBuf = buildMicroFsDisk(team.id);
      return new Response(imgBuf, {
        status: 200,
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': 'attachment; filename="blackbox_fs.img"',
          'Cache-Control': 'no-store',
        },
      });
    }

    if (stage === 4 && download === 'jsonl') {
      const wal = buildWalJournal(team.id);
      return new Response(wal.jsonl, {
        status: 200,
        headers: {
          'Content-Type': 'application/x-ndjson; charset=utf-8',
          'Content-Disposition': 'attachment; filename="flight_wal.jsonl"',
          'Cache-Control': 'no-store',
        },
      });
    }

    if (stage === 5 && download === 'dmp') {
      const ramBuf = buildRamDump(team.id);
      return new Response(ramBuf, {
        status: 200,
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': 'attachment; filename="flight_ram.dmp"',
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
      title: 'BlackBox Telemetry',
      domain: 'FORENSICS',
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
        nodeTitle: 'Flash Sector Chain',
        sectors: sec.flash.sectors,
      });
    }

    if (stage === 2) {
      return json({
        ...base,
        nodeTitle: 'Optical Frame Forensics',
        dimensions: '128 x 128 RGB',
        downloadUrl: `/api/challenges/${CHALLENGE_SLUG}?node=image&download=png`,
      });
    }

    if (stage === 3) {
      return json({
        ...base,
        nodeTitle: 'MicroFS Disk Carving',
        diskSizeBytes: 65536,
        sectorSize: 512,
        totalSectors: 128,
        downloadUrl: `/api/challenges/${CHALLENGE_SLUG}?node=disk&download=img`,
      });
    }

    if (stage === 4) {
      const wal = buildWalJournal(team.id);
      return json({
        ...base,
        nodeTitle: 'Write-Ahead Log Audit',
        totalEntries: wal.entries.length,
        previewEntries: wal.entries.slice(0, 18),
        downloadUrl: `/api/challenges/${CHALLENGE_SLUG}?node=journal&download=jsonl`,
      });
    }

    if (stage === 5) {
      return json({
        ...base,
        nodeTitle: 'Volatile RAM Heap Dump',
        ramSizeBytes: 32768,
        baseVaddrHex: `0x${RAM_BASE_VADDR.toString(16)}`,
        downloadUrl: `/api/challenges/${CHALLENGE_SLUG}?node=memory&download=dmp`,
      });
    }

    return json({
      ...base,
      nodeTitle: 'Chain-of-Custody Evidence Seal',
      sealFormula:
        'key = SHA256("BLACKBOX:" + flightId + ":" + imageXorKeyHex + ":" + frameToken)\nmsg = diskSecret + "|" + walKey + "|" + tamperedSeqs.join(",") + "|" + chainTipMac + "|" + ramEvidenceHash\nseal = HMAC_SHA256(key, msg)',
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

    const sec = getBlackboxTeamSecrets(team.id);

    // Stage 1: Verify ordered 6-sector flash chain
    if (stage === 1) {
      const check = verifySectorOrder(sec.flash, body.sectorOrder);
      if (!check.ok) {
        return json({ ok: true, verified: false, message: check.reason });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 1);
      return json({
        ok: true,
        verified: true,
        nextNode: 'image',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/image`,
        flightId: sec.flightId,
        imageXorKeyHex: sec.imageXorKeyHex,
        message: `Flash chain reconstructed! Flight ${sec.flightId} · Optical XOR key 0x${sec.imageXorKeyHex}.`,
      });
    }

    // Stage 2: Verify PNG Blue-LSB frameToken
    if (stage === 2) {
      const tok = String(body.frameToken || body.answer || '').trim().toLowerCase().replace(/^0x/, '');
      if (!safeEqual(tok, sec.frameToken)) {
        return json({
          ok: true,
          verified: false,
          message: 'Frame token mismatch. Unmask ancillary chunk bBxK with imageXorKey, extract 64 Blue-channel LSBs at those pixel coordinates, and verify sync 0x5AA5 + CRC-16.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 2);
      return json({
        ok: true,
        verified: true,
        nextNode: 'disk',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/disk`,
        frameToken: sec.frameToken,
        message: `Optical bit-plane verified (${sec.frameToken}). MicroFS disk partition unlocked.`,
      });
    }

    // Stage 3: Verify carved deleted-file diskSecret
    if (stage === 3) {
      const secret = String(body.diskSecret || body.answer || '').trim().toLowerCase().replace(/^0x/, '');
      if (!safeEqual(secret, sec.diskSecret)) {
        return json({
          ok: true,
          verified: false,
          message: 'Disk secret mismatch. Inspect the 0xE5 deleted directory entry, carve all FRG1 fragments from unallocated clusters, reassemble, and zlib-decompress.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 3);
      return json({
        ok: true,
        verified: true,
        nextNode: 'journal',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/journal`,
        diskSecret: sec.diskSecret,
        message: `Deleted vault carved (${sec.diskSecret}). Retain walKey from the JSON and proceed to WAL Audit.`,
      });
    }

    // Stage 4: Verify 4 tampered WAL sequence numbers + authentic chainTipMac
    if (stage === 4) {
      const rawSeqs = Array.isArray(body.tamperedSeqs)
        ? body.tamperedSeqs.map((x) => Number(x))
        : String(body.tamperedSeqs || '')
            .split(/[\s,]+/)
            .filter(Boolean)
            .map((x) => Number(x));
      const sortedSeqs = [...rawSeqs].sort((a, b) => a - b);
      const tipMac = String(body.chainTipMac || '').trim().toLowerCase().replace(/^0x/, '');

      const seqsOk =
        sortedSeqs.length === sec.tamperedSeqs.length &&
        sortedSeqs.every((v, i) => v === sec.tamperedSeqs[i]);
      const macOk = safeEqual(tipMac, sec.chainTipMac);

      if (!seqsOk || !macOk) {
        return json({
          ok: true,
          verified: false,
          message: 'WAL audit mismatch. Verify each record HMAC-SHA256 using walKey carved from the deleted vault and identify all 4 tampered sequence numbers + authentic chain tip MAC.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 4);
      return json({
        ok: true,
        verified: true,
        nextNode: 'memory',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/memory`,
        tamperedSeqs: sec.tamperedSeqs,
        chainTipMac: sec.chainTipMac,
        message: `WAL anomalies isolated (${sec.tamperedSeqs.join(', ')}). Volatile RAM dump unlocked.`,
      });
    }

    // Stage 5: Verify RAM heap pointer-walk evidence hash
    if (stage === 5) {
      const h = String(body.ramEvidenceHash || body.answer || '').trim().toLowerCase().replace(/^0x/, '');
      if (!safeEqual(h, sec.ramEvidenceHash)) {
        return json({
          ok: true,
          verified: false,
          message: 'RAM evidence hash mismatch. Locate the valid CRC-32 head FlightNode (vaddrPrev == 0, flags & 1), walk all 12 vaddrNext pointers, unmask (keyShard ^ xorPad) as uint32LE, and take SHA-256[:16].',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 5);
      return json({
        ok: true,
        verified: true,
        nextNode: 'seal',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/seal`,
        ramEvidenceHash: sec.ramEvidenceHash,
        message: `Volatile RAM chain verified (${sec.ramEvidenceHash}). Evidence Seal chamber unlocked.`,
      });
    }

    // Stage 6: Final Cross-Node Chain-of-Custody Seal -> Unique Dynamic Flag
    if (stage === 6) {
      const seal = String(body.seal || '').trim().toLowerCase();
      if (!/^[0-9a-f]{64}$/.test(seal)) {
        return errorResponse('seal must be a 64-character hex HMAC-SHA256 digest.', 400, 'INVALID_SEAL');
      }
      if (!safeEqual(seal, sec.finalSeal)) {
        return json({
          ok: true,
          verified: false,
          message: 'Evidence seal rejected. Double-check flightId, imageXorKeyHex, frameToken, diskSecret, walKey, tamperedSeqs, chainTipMac, and ramEvidenceHash.',
        });
      }
      const flag = generateDynamicTeamFlag(CHALLENGE_SLUG, team.id, FLAG_BODY_PREFIX);
      return json({
        ok: true,
        verified: true,
        flag,
        message: 'Chain-of-custody verified. Unique team flag released.',
      });
    }

    return errorResponse('Unsupported node.', 400, 'UNKNOWN_NODE');
  } catch (err) {
    return handleApiError(err);
  }
}
