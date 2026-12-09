/**
 * CyberFest 2027 CTF — Challenge 08: Elliptic Oracle (Opaque 6-Node Stateless API)
 *
 * Opaque semantic nodes:
 *   ingress -> ecdsa -> rsa -> dh -> shamir -> cipher
 */
import crypto from 'node:crypto';
import { requirePlayerOrAdmin, handleApiError } from '../../lib/auth.js';
import {
  normalizeEventConfig,
  computeEventClock,
  generateDynamicTeamFlag,
} from '../../lib/scoring.js';
import { issueStageToken, requireStageClearance } from '../../lib/stage-tokens.js';
import { getEllipticTeamSecrets } from '../../lib/challenges/elliptic-oracle-core.js';
import { json, errorResponse, readJsonBody, handleOptions } from '../../lib/http.js';

const CHALLENGE_SLUG = 'elliptic-oracle';
const FLAG_BODY_PREFIX = 'elliptic_oracle';

const NODE_TO_STAGE = {
  ingress: 1,
  ecdsa: 2,
  rsa: 3,
  dh: 4,
  shamir: 5,
  cipher: 6,
};

const STAGE_TO_NODE = {
  1: 'ingress',
  2: 'ecdsa',
  3: 'rsa',
  4: 'dh',
  5: 'shamir',
  6: 'cipher',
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

    const sec = getEllipticTeamSecrets(team.id);

    // JSON Artifact Downloads
    if (stage === 2 && download === 'json') {
      const payload = {
        curve: sec.ecdsa.curve,
        pubKey: sec.ecdsa.pubKey,
        nonceRelation: sec.ecdsa.nonceRelation,
        signatures: sec.ecdsa.signatures,
      };
      return new Response(JSON.stringify(payload, null, 2), {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': 'attachment; filename="ecdsa_sigs.json"',
          'Cache-Control': 'no-store',
        },
      });
    }

    if (stage === 3 && download === 'json') {
      const payload = {
        gcdPair: sec.rsa.gcdPair,
        broadcast: sec.rsa.broadcast,
        broadcastPrefixHex: sec.rsa.broadcastPrefixHex,
      };
      return new Response(JSON.stringify(payload, null, 2), {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': 'attachment; filename="rsa_bundle.json"',
          'Cache-Control': 'no-store',
        },
      });
    }

    if (stage === 4 && download === 'json') {
      const payload = {
        pHex: sec.dh.pHex,
        g: sec.dh.gDec,
        pubAHex: sec.dh.pubAHex,
        pubBHex: sec.dh.pubBHex,
      };
      return new Response(JSON.stringify(payload, null, 2), {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': 'attachment; filename="dh_params.json"',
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
      title: 'Elliptic Oracle',
      domain: 'CRYPTO',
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
        nodeTitle: 'GF(29) Hill Transducer',
        alphabet: sec.hill.alphabet,
        modulus: sec.hill.modulus,
        knownPairs: sec.hill.knownPairs,
        targetCipher: sec.hill.targetCipher,
      });
    }

    if (stage === 2) {
      return json({
        ...base,
        nodeTitle: 'secp256k1 Affine-Nonce ECDSA',
        curve: sec.ecdsa.curve,
        pubKey: sec.ecdsa.pubKey,
        nonceRelation: sec.ecdsa.nonceRelation,
        signatures: sec.ecdsa.signatures,
        downloadUrl: `/api/challenges/${CHALLENGE_SLUG}?node=ecdsa&download=json`,
      });
    }

    if (stage === 3) {
      return json({
        ...base,
        nodeTitle: 'Dual RSA Cryptanalysis',
        broadcastPrefixHex: sec.rsa.broadcastPrefixHex,
        downloadUrl: `/api/challenges/${CHALLENGE_SLUG}?node=rsa&download=json`,
      });
    }

    if (stage === 4) {
      return json({
        ...base,
        nodeTitle: 'Pohlig-Hellman Subgroup DLP',
        pHex: sec.dh.pHex,
        g: sec.dh.gDec,
        pubAHex: sec.dh.pubAHex,
        pubBHex: sec.dh.pubBHex,
        downloadUrl: `/api/challenges/${CHALLENGE_SLUG}?node=dh&download=json`,
      });
    }

    if (stage === 5) {
      return json({
        ...base,
        nodeTitle: 'Byzantine Shamir Threshold',
        primeHex: sec.shamir.primeHex,
        threshold: sec.shamir.threshold,
        totalShares: sec.shamir.totalShares,
        cheaterCount: sec.shamir.cheaterCount,
        shares: sec.shamir.shares,
      });
    }

    return json({
      ...base,
      nodeTitle: 'Master Oracle Attestation',
      oracleFormula:
        'key = SHA256("ELLIPTIC:" + curveTag + ":" + privKeyHex.slice(0,16) + ":" + rsaFactorToken + ":" + rsaBroadcastToken)\nmsg = dhSecretHash + "|" + cheaterIds.join(",") + "|" + shamirSecretHex\noracleMac = HMAC_SHA256(key, msg)',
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

    const sec = getEllipticTeamSecrets(team.id);

    // Stage 1: Verify GF(29) Hill decrypted 9-char phrase
    if (stage === 1) {
      const phrase = String(body.phrase || body.answer || '').trim().toUpperCase();
      if (!safeEqual(phrase, sec.hill.targetPlain)) {
        return json({
          ok: true,
          verified: false,
          message: 'Decrypted phrase mismatch. Invert the 3x3 column matrix P over GF(29), recover K = C * P^-1 mod 29, then multiply K^-1 against each 3-char target block.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 1);
      return json({
        ok: true,
        verified: true,
        nextNode: 'ecdsa',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/ecdsa`,
        curveTag: sec.curveTag,
        ecdsaNonceSalt: sec.ecdsaNonceSalt,
        message: `Hill transducer inverted! Curve tag ${sec.curveTag} · ECDSA nonce salt 0x${sec.ecdsaNonceSalt}.`,
      });
    }

    // Stage 2: Verify recovered 256-bit secp256k1 private key d
    if (stage === 2) {
      const priv = String(body.privKeyHex || body.answer || '').trim().toLowerCase().replace(/^0x/, '').padStart(64, '0');
      if (!safeEqual(priv, sec.ecdsa.privKeyHex)) {
        return json({
          ok: true,
          verified: false,
          message: 'Private key mismatch. Eliminate k1 and k2 using k2 = (3*k1 + int(ecdsaNonceSalt, 16)) mod n and solve the linear congruence for d mod n.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 2);
      return json({
        ok: true,
        verified: true,
        nextNode: 'rsa',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/rsa`,
        privKeyPrefix: sec.ecdsa.privKeyHex.slice(0, 16),
        message: `secp256k1 private key recovered (${sec.ecdsa.privKeyHex.slice(0, 16)}...). Dual RSA bundle unlocked.`,
      });
    }

    // Stage 3: Verify Batch-GCD + Hastad e=3 RSA tokens
    if (stage === 3) {
      const fTok = String(body.rsaFactorToken || '').trim().toLowerCase().replace(/^0x/, '');
      const bTok = String(body.rsaBroadcastToken || '').trim().toLowerCase().replace(/^0x/, '');
      if (!safeEqual(fTok, sec.rsa.rsaFactorToken) || !safeEqual(bTok, sec.rsa.rsaBroadcastToken)) {
        return json({
          ok: true,
          verified: false,
          message: 'RSA token mismatch. Factor targetModulus via pairwise gcd() among the 5 moduli, and apply CRT + integer cube root to the 3 e=3 broadcast ciphertexts.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 3);
      return json({
        ok: true,
        verified: true,
        nextNode: 'dh',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/dh`,
        rsaFactorToken: sec.rsa.rsaFactorToken,
        rsaBroadcastToken: sec.rsa.rsaBroadcastToken,
        message: 'Both RSA secrets recovered! Pohlig-Hellman DLP chamber unlocked.',
      });
    }

    // Stage 4: Verify Pohlig-Hellman shared secret hash
    if (stage === 4) {
      const dhHash = String(body.dhSecretHash || body.answer || '').trim().toLowerCase().replace(/^0x/, '');
      if (!safeEqual(dhHash, sec.dh.dhSecretHash)) {
        return json({
          ok: true,
          verified: false,
          message: 'DH shared secret hash mismatch. Factor the smooth group order (p - 1), run Pohlig-Hellman + BSGS + CRT to recover a, compute S = B^a mod p, and hash S.toString(16) (lowercase, no 0x).',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 4);
      return json({
        ok: true,
        verified: true,
        nextNode: 'shamir',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/shamir`,
        dhSecretHash: sec.dh.dhSecretHash,
        message: `Smooth-order DLP broken (${sec.dh.dhSecretHash}). Shamir threshold vault unlocked.`,
      });
    }

    // Stage 5: Verify 2 Byzantine cheater IDs & 128-bit Shamir secret
    if (stage === 5) {
      const rawIds = Array.isArray(body.cheaterIds)
        ? body.cheaterIds.map(Number)
        : String(body.cheaterIds || '')
            .split(/[\s,]+/)
            .filter(Boolean)
            .map(Number);
      const sortedIds = [...rawIds].sort((a, b) => a - b);
      const secretHex = String(body.shamirSecretHex || '').trim().toLowerCase().replace(/^0x/, '').padStart(32, '0');

      const idsOk =
        sortedIds.length === 2 &&
        sortedIds[0] === sec.shamir.cheaterIds[0] &&
        sortedIds[1] === sec.shamir.cheaterIds[1];
      const secOk = safeEqual(secretHex, sec.shamir.shamirSecretHex);

      if (!idsOk || !secOk) {
        return json({
          ok: true,
          verified: false,
          message: 'Shamir recovery mismatch. Search 5-of-9 subsets over GF(2^127 - 1) to find the degree-4 polynomial matching 7/9 shares.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 5);
      return json({
        ok: true,
        verified: true,
        nextNode: 'cipher',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/cipher`,
        cheaterIds: sec.shamir.cheaterIds,
        shamirSecretHex: sec.shamir.shamirSecretHex,
        message: `Cheaters [${sec.shamir.cheaterIds.join(', ')}] isolated & secret recovered. Master Oracle unlocked.`,
      });
    }

    // Stage 6: Final Cross-Node Master Oracle Attestation -> Unique Dynamic Flag
    if (stage === 6) {
      const mac = String(body.oracleMac || '').trim().toLowerCase();
      if (!/^[0-9a-f]{64}$/.test(mac)) {
        return errorResponse('oracleMac must be a 64-character hex HMAC-SHA256 digest.', 400, 'INVALID_ORACLE_MAC');
      }
      if (!safeEqual(mac, sec.finalOracleMac)) {
        return json({
          ok: true,
          verified: false,
          message: 'Master Oracle MAC rejected. Check curveTag, privKeyHex[:16], rsaFactorToken, rsaBroadcastToken, dhSecretHash, cheaterIds, and shamirSecretHex.',
        });
      }
      const flag = generateDynamicTeamFlag(CHALLENGE_SLUG, team.id, FLAG_BODY_PREFIX);
      return json({
        ok: true,
        verified: true,
        flag,
        message: 'Elliptic Oracle mastered. Unique team flag released.',
      });
    }

    return errorResponse('Unsupported node.', 400, 'UNKNOWN_NODE');
  } catch (err) {
    return handleApiError(err);
  }
}
