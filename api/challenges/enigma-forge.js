/**
 * CyberFest 2027 CTF — Challenge 15: Enigma Forge (Opaque 6-Node Stateless API)
 *
 * Opaque semantic nodes:
 *   ingress -> polarizer -> plugboard -> chord -> forge -> gears
 *
 * Anti-AI Zero-Leakage Protocol:
 *   - No plaintext codes, polarization targets, plugboard pairs, chord forks, or gear targets leaked on GET payloads.
 *   - Live plugboard tester (?node=plugboard&action=test) and 2-round Feistel oracle (?node=forge&action=eval).
 *   - Zero timers; final verification checks coupled epicyclic planetary gear alignment mod 12.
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
  FORK_FREQS,
  getEnigmaForgeTeamSecrets,
  buildPolarizationPlate,
  evaluatePlugboardPairs,
  buildVaultChordWav,
  buildForgeKeyBlock,
  feistelEncryptStream,
  evaluateGearVault,
} from '../../lib/challenges/enigma-forge-core.js';
import { json, errorResponse, readJsonBody, handleOptions } from '../../lib/http.js';

const NODE_TO_STAGE = {
  ingress: 1,
  polarizer: 2,
  plugboard: 3,
  chord: 4,
  forge: 5,
  gears: 6,
};

const STAGE_TO_NODE = {
  1: 'ingress',
  2: 'polarizer',
  3: 'plugboard',
  4: 'chord',
  5: 'forge',
  6: 'gears',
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

    if (stage === 4 && download === 'wav') {
      const wavBuf = buildVaultChordWav(team.id);
      return new Response(wavBuf, {
        status: 200,
        headers: {
          'Content-Type': 'audio/wav',
          'Content-Disposition': 'attachment; filename="vault_chord.wav"',
          'Cache-Control': 'no-store',
        },
      });
    }

    if (stage === 5 && download === 'blk') {
      const blkBuf = buildForgeKeyBlock(team.id);
      return new Response(blkBuf, {
        status: 200,
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': 'attachment; filename="forge_key.blk"',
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
      title: 'Enigma Forge',
      domain: 'CRYPTO',
      difficulty: 'EASY',
      node,
      teamName: team.name,
      teamScore: team.score,
      solved: solveSnap.exists,
      hints,
    };

    if (stage === 1) {
      const sec = getEnigmaForgeTeamSecrets(team.id);
      return json({
        ...base,
        nodeTitle: 'Concentric Brass Cipher Disk',
        wiringA: sec.wiringA,
        wiringB: sec.wiringB,
        cipherText: sec.cipherText,
      });
    }

    if (stage === 2) {
      return json({
        ...base,
        nodeTitle: 'Malus Optical Polarizer',
        ...buildPolarizationPlate(team.id),
      });
    }

    if (stage === 3) {
      return json({
        ...base,
        nodeTitle: 'Steckerbrett Patch Switchboard',
        socketLabels: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'],
      });
    }

    if (stage === 4) {
      return json({
        ...base,
        nodeTitle: 'Crystal Harmonic Chord Bench',
        forkFreqs: FORK_FREQS,
        audioUrl: `/api/challenges/${CHALLENGE_SLUG}?node=chord&download=wav`,
      });
    }

    if (stage === 5) {
      return json({
        ...base,
        nodeTitle: 'Unmarked Forge Block Oracle',
        downloadUrl: `/api/challenges/${CHALLENGE_SLUG}?node=forge&download=blk`,
      });
    }

    // Stage 6: Coupled Epicyclic Planetary Gear Vault (do NOT leak targetPos — player got it from forge_key.blk!)
    const sec = getEnigmaForgeTeamSecrets(team.id);
    return json({
      ...base,
      nodeTitle: 'Epicyclic Planetary Gear Vault',
      initPos: sec.gears.initPos,
      cranks: sec.gears.cranks,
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

    const sec = getEnigmaForgeTeamSecrets(team.id);

    // Stage 1: Verify Concentric Brass Cipher Disk 4-char rotorCode (or full FORGE+code)
    if (stage === 1) {
      const raw = String(body.code || body.answer || '').trim().toUpperCase().replace(/[^A-Z]/g, '');
      const ok = safeEqual(raw, sec.rotorCode) || safeEqual(raw, sec.fullPlain);
      if (!ok) {
        return json({
          ok: true,
          verified: false,
          message: 'Rotor alignment mismatch. Rotate Rotor A (even slots) and Rotor B (odd slots) until the five-letter prefix snaps into crisp English followed by the 4-letter suffix.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 1);
      return json({
        ok: true,
        verified: true,
        nextNode: 'polarizer',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/polarizer`,
        rotorCode: sec.rotorCode,
        message: `Dual-rotor disk decoded (${sec.rotorCode}). Malus Optical Polarizer unlocked.`,
      });
    }

    // Stage 2: Verify Malus Optical Polarizer 4-char code
    if (stage === 2) {
      const code = String(body.code || body.answer || '').trim().toUpperCase();
      if (!safeEqual(code, sec.polarCode)) {
        return json({
          ok: true,
          verified: false,
          message: 'Polarization code mismatch. Rotate the circular analyzer lens until the background extinguishes to pure black and the bracketed glyph shines at maximum contrast.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 2);
      return json({
        ok: true,
        verified: true,
        nextNode: 'plugboard',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/plugboard`,
        polarCode: sec.polarCode,
        message: `Polarization axis isolated (${sec.polarCode}). Steckerbrett Patch Switchboard unlocked.`,
      });
    }

    // Stage 3A: Live Steckerbrett Continuity Pulse (returns only matched count 0..4)
    if (stage === 3 && action === 'test') {
      const res = evaluatePlugboardPairs(sec.secretPairs, body.pairs);
      if (!res.valid) return errorResponse(res.reason, 400, 'INVALID_PLUGBOARD');
      return json({
        ok: true,
        matched: res.matched,
        total: 4,
        solved: res.solved,
      });
    }

    // Stage 3B: Verify Plugboard Patch Configuration
    if (stage === 3) {
      const res = evaluatePlugboardPairs(sec.secretPairs, body.pairs);
      if (!res.valid) return errorResponse(res.reason, 400, 'INVALID_PLUGBOARD');
      if (!res.solved) {
        return json({
          ok: true,
          verified: false,
          matched: res.matched,
          message: `Steckerbrett lock failed (${res.matched}/4 exact pairs matched). Use controlled 2-cable swaps with the Continuity Pulse to deduce all four pairs.`,
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 3);
      return json({
        ok: true,
        verified: true,
        nextNode: 'chord',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/chord`,
        plugboardTag: sec.plugboardTag,
        message: `Steckerbrett wired (${sec.plugboardTag}). Crystal Harmonic Chord Bench unlocked.`,
      });
    }

    // Stage 4: Verify 4 Crystal Tuning Forks Matching the Polyphonic Vault Chord
    if (stage === 4) {
      const forks = Array.isArray(body.forks)
        ? [...new Set(body.forks.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 9))].sort((a, b) => a - b)
        : [];
      if (forks.length !== 4) {
        return json({
          ok: true,
          verified: false,
          message: 'Select exactly 4 crystal tuning forks matching the amber spectral peaks.',
        });
      }
      const match = forks.every((v, i) => v === sec.chordForks[i]);
      if (!match) {
        return json({
          ok: true,
          verified: false,
          message: 'Harmonic dissonance detected. Align all four cyan tuning-fork peaks onto the four amber peaks of the vault chord.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 4);
      return json({
        ok: true,
        verified: true,
        nextNode: 'forge',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/forge`,
        chordTag: sec.chordTag,
        message: `Harmonic chord matched (${sec.chordTag}). Unmarked Forge Block Oracle unlocked.`,
      });
    }

    // Stage 5A: Live Unmarked 4-Byte Feistel Oracle (4..16 bytes hex)
    if (stage === 5 && action === 'eval') {
      const hex = String(body.inputHex || '').replace(/[^0-9a-fA-F]/g, '').toLowerCase();
      if (!hex || hex.length < 8 || hex.length > 32 || hex.length % 8 !== 0) {
        return errorResponse('Provide 4, 8, 12, or 16 bytes (8, 16, 24, or 32 hex chars).', 400, 'INVALID_FORGE_LEN');
      }
      const inBuf = Buffer.from(hex, 'hex');
      const outBuf = feistelEncryptStream(inBuf, sec.feistelParams);
      return json({
        ok: true,
        inputHex: inBuf.toString('hex'),
        outputHex: outBuf.toString('hex'),
      });
    }

    // Stage 5B: Verify Forge Key decrypted from forge_key.blk
    if (stage === 5) {
      const key = String(body.forgeKey || body.answer || '').trim().toLowerCase().replace(/^0x/, '');
      if (!safeEqual(key, sec.forgeKey)) {
        return json({
          ok: true,
          verified: false,
          message: 'Forge key mismatch. Probe the 4-byte block oracle to characterize its round structure and keys, then invert forge_key.blk.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 5);
      return json({
        ok: true,
        verified: true,
        nextNode: 'gears',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/gears`,
        forgeKey: sec.forgeKey,
        message: `Forge keyblock authenticated (${sec.forgeKey}). Retain GEAR_TARGET — Epicyclic Planetary Gear Vault unlocked.`,
      });
    }

    // Stage 6: Verify Coupled 3-Wheel Epicyclic Planetary Gear Vault
    if (stage === 6) {
      const cranks = Array.isArray(body.crankCounts) ? body.crankCounts : [];
      if (cranks.length !== 3) {
        return errorResponse('Provide crank turn counts [c1, c2, c3].', 400, 'INVALID_CRANKS');
      }
      const evalRes = evaluateGearVault(sec.gears, cranks);
      if (!evalRes.aligned) {
        return json({
          ok: true,
          verified: false,
          currentPos: evalRes.pos,
          message: `Gear teeth misaligned (currently A:${evalRes.pos[0]}, B:${evalRes.pos[1]}, C:${evalRes.pos[2]}). Turn the three coupled cranks until all three pointers rest on GEAR_TARGET.`,
        });
      }
      const flag = generateDynamicTeamFlag(CHALLENGE_SLUG, team.id, FLAG_BODY_PREFIX);
      return json({
        ok: true,
        verified: true,
        flag,
        message: 'Planetary gear detent engaged. Enigma Forge opened — unique team flag released.',
      });
    }

    return errorResponse('Unsupported node.', 400, 'UNKNOWN_NODE');
  } catch (err) {
    return handleApiError(err);
  }
}
