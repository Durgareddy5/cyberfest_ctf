/**
 * CyberFest 2027 CTF — Challenge 06: Prism Gateway (Opaque 6-Node Stateless API)
 *
 * Opaque semantic nodes:
 *   ingress -> hpack -> cbor -> rbac -> prng -> edge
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
  LCG_A,
  LCG_C,
  LCG_SHIFT,
  getPrismTeamSecrets,
  runMiddlewarePipeline,
  buildH2HpackCapture,
  buildWebAuthnCbor,
  buildPolicyBundle,
} from '../../lib/challenges/prism-gateway-core.js';
import { json, errorResponse, readJsonBody, handleOptions } from '../../lib/http.js';

const CHALLENGE_SLUG = 'prism-gateway';
const FLAG_BODY_PREFIX = 'prism_gateway';

const NODE_TO_STAGE = {
  ingress: 1,
  hpack: 2,
  cbor: 3,
  rbac: 4,
  prng: 5,
  edge: 6,
};

const STAGE_TO_NODE = {
  1: 'ingress',
  2: 'hpack',
  3: 'cbor',
  4: 'rbac',
  5: 'prng',
  6: 'edge',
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

    const sec = getPrismTeamSecrets(team.id);

    // Binary / Artifact Downloads
    if (stage === 2 && download === 'h2') {
      const h2Buf = buildH2HpackCapture(team.id);
      return new Response(h2Buf, {
        status: 200,
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': 'attachment; filename="h2_capture.bin"',
          'Cache-Control': 'no-store',
        },
      });
    }

    if (stage === 3 && download === 'cbor') {
      const cborBuf = buildWebAuthnCbor(team.id);
      return new Response(cborBuf, {
        status: 200,
        headers: {
          'Content-Type': 'application/cbor',
          'Content-Disposition': 'attachment; filename="webauthn_attest.cbor"',
          'Cache-Control': 'no-store',
        },
      });
    }

    if (stage === 4 && download === 'policy') {
      const bundle = buildPolicyBundle(team.id);
      return new Response(JSON.stringify(bundle, null, 2), {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': 'attachment; filename="policy_bundle.json"',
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
      title: 'Prism Gateway',
      domain: 'WEB',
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
        nodeTitle: 'Edge Middleware Pipeline',
        seedStateHex: sec.middleware.seedStateHex,
        targetStateHex: sec.middleware.targetStateHex,
        modules: sec.middleware.modules,
      });
    }

    if (stage === 2) {
      return json({
        ...base,
        nodeTitle: 'HTTP/2 HPACK Stream',
        downloadUrl: `/api/challenges/${CHALLENGE_SLUG}?node=hpack&download=h2`,
      });
    }

    if (stage === 3) {
      return json({
        ...base,
        nodeTitle: 'WebAuthn CBOR Attestation',
        expectedRpId: 'prism.cyberfest.in',
        downloadUrl: `/api/challenges/${CHALLENGE_SLUG}?node=cbor&download=cbor`,
      });
    }

    if (stage === 4) {
      return json({
        ...base,
        nodeTitle: 'Zero-Trust Policy Audit',
        targetAction: 'vault:sign',
        targetResource: 'RES_17',
        downloadUrl: `/api/challenges/${CHALLENGE_SLUG}?node=rbac&download=policy`,
      });
    }

    if (stage === 5) {
      return json({
        ...base,
        nodeTitle: 'CSP Nonce State Recovery',
        lcgSpec: {
          modulusBits: 52,
          multiplier: LCG_A.toString(10),
          increment: LCG_C.toString(10),
          outputShiftBits: Number(LCG_SHIFT),
          outputWidthBits: 32,
          availableSamples: 4,
        },
      });
    }

    return json({
      ...base,
      nodeTitle: 'Canonical Edge Signature',
      edgeFormula:
        'key = SHA256("PRISM:" + edgeTenant + ":" + headerSalt + ":" + hpackToken)\nmsg = credIdHex + "|" + coseXPrefix + "|" + policyAuditHash + "|" + predictedNonces\nedgeSig = HMAC_SHA256(key, msg)',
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

    const sec = getPrismTeamSecrets(team.id);

    // Stage 1: Verify 7-stage middleware pipeline ordering
    if (stage === 1) {
      const order = Array.isArray(body.order)
        ? body.order.map((x) => String(x).trim().toUpperCase())
        : [];
      if (order.length !== 7 || new Set(order).size !== 7) {
        return json({ ok: true, verified: false, message: 'Pipeline must contain all 7 unique middleware stages (MW0..MW6).' });
      }
      const { finalStateHex } = runMiddlewarePipeline(sec.middleware.seedState, sec.middleware.byId, order);
      if (!safeEqual(finalStateHex, sec.middleware.targetStateHex)) {
        return json({
          ok: true,
          verified: false,
          message: `Pipeline produced 0x${finalStateHex}, expected 0x${sec.middleware.targetStateHex}.`,
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 1);
      return json({
        ok: true,
        verified: true,
        nextNode: 'hpack',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/hpack`,
        edgeTenant: sec.edgeTenant,
        headerSalt: sec.headerSalt,
        message: `Edge pipeline calibrated! Tenant ${sec.edgeTenant} · Header salt ${sec.headerSalt}.`,
      });
    }

    // Stage 2: Verify HTTP/2 HPACK unmasked token
    if (stage === 2) {
      const tok = String(body.hpackToken || body.answer || '').trim().toLowerCase().replace(/^0x/, '');
      if (!safeEqual(tok, sec.hpackToken)) {
        return json({
          ok: true,
          verified: false,
          message: 'HPACK token mismatch. Maintain the RFC 7541 dynamic table across all HEADERS frames, match your x-tenant, concatenate x-shard-0..3, and XOR with headerSalt||headerSalt.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 2);
      return json({
        ok: true,
        verified: true,
        nextNode: 'cbor',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/cbor`,
        hpackToken: sec.hpackToken,
        message: `HTTP/2 HPACK stream verified (${sec.hpackToken}). WebAuthn CBOR vault unlocked.`,
      });
    }

    // Stage 3: Verify WebAuthn CBOR credIdHex & COSE_Key x prefix
    if (stage === 3) {
      const cred = String(body.credIdHex || '').trim().toLowerCase().replace(/^0x/, '');
      const xPre = String(body.coseXPrefix || '').trim().toLowerCase().replace(/^0x/, '');
      if (!safeEqual(cred, sec.credIdHex) || !safeEqual(xPre, sec.coseXPrefix)) {
        return json({
          ok: true,
          verified: false,
          message: 'WebAuthn attestation mismatch. Validate rpIdHash, UP|UV|AT flags (0x45), and HMAC-SHA256(hpackToken, authData||clientDataHash) across all 12 CBOR records.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 3);
      return json({
        ok: true,
        verified: true,
        nextNode: 'rbac',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/rbac`,
        credIdHex: sec.credIdHex,
        coseXPrefix: sec.coseXPrefix,
        message: `COSE attestation verified (${sec.credIdHex}). Zero-Trust Policy Audit unlocked.`,
      });
    }

    // Stage 4: Verify RBAC allowed principals & policyAuditHash
    if (stage === 4) {
      const rawList = Array.isArray(body.allowedPrincipals)
        ? body.allowedPrincipals.map((s) => String(s).trim().toUpperCase())
        : String(body.allowedPrincipals || '')
            .split(/[\s,]+/)
            .filter(Boolean)
            .map((s) => s.trim().toUpperCase());
      const sorted = [...rawList].sort();
      const hash = String(body.policyAuditHash || '').trim().toLowerCase().replace(/^0x/, '');

      const listOk =
        sorted.length === sec.allowedPrincipals.length &&
        sorted.every((p, i) => p === sec.allowedPrincipals[i]);
      const hashOk = safeEqual(hash, sec.policyAuditHash);

      if (!listOk || !hashOk) {
        return json({
          ok: true,
          verified: false,
          message: 'Policy evaluation mismatch. Enforce transitive role inheritance, explicit DENY overriding ALLOW, tenant, MFA, clearance, and expiration epoch.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 4);
      return json({
        ok: true,
        verified: true,
        nextNode: 'prng',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/prng`,
        allowedPrincipals: sec.allowedPrincipals,
        policyAuditHash: sec.policyAuditHash,
        message: `Effective principals verified (${sec.allowedPrincipals.join(', ')}). CSP Nonce Lab unlocked.`,
      });
    }

    // Stage 5a: Live Edge CSP Header Sample Oracle (seq 0..3 only!)
    if (stage === 5 && action === 'sample') {
      const seq = Number(body.seq);
      if (!Number.isInteger(seq) || seq < 0 || seq > 3) {
        return errorResponse('Header capture only exposes seq 0..3.', 400, 'SAMPLE_BOUNDS');
      }
      const nonce = sec.observedNonces[seq];
      return json({
        ok: true,
        seq,
        nonceHex: nonce,
        header: `Content-Security-Policy: default-src 'self'; script-src 'nonce-${nonce}'`,
      });
    }

    // Stage 5b: Verify predicted future CSP nonces (seq 4 || seq 5)
    if (stage === 5) {
      const pred = String(body.predictedNonces || body.answer || '').trim().toLowerCase().replace(/^0x/, '');
      if (!safeEqual(pred, sec.predictedNonces)) {
        return json({
          ok: true,
          verified: false,
          message: 'Predicted nonces mismatch. Recover the hidden 20 low bits of the 52-bit LCG state from samples 0..3 and concatenate nonce4 + nonce5 (16 hex).',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 5);
      return json({
        ok: true,
        verified: true,
        nextNode: 'edge',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/edge`,
        predictedNonces: sec.predictedNonces,
        message: `CSP generator state cracked (${sec.predictedNonces}). Canonical Edge Signature unlocked.`,
      });
    }

    // Stage 6: Final Cross-Node Edge Request Signature -> Unique Dynamic Flag
    if (stage === 6) {
      const sig = String(body.edgeSig || '').trim().toLowerCase();
      if (!/^[0-9a-f]{64}$/.test(sig)) {
        return errorResponse('edgeSig must be a 64-character hex HMAC-SHA256 digest.', 400, 'INVALID_EDGE_SIG');
      }
      if (!safeEqual(sig, sec.finalEdgeSig)) {
        return json({
          ok: true,
          verified: false,
          message: 'Canonical edge signature rejected. Verify edgeTenant, headerSalt, hpackToken, credIdHex, coseXPrefix, policyAuditHash, and predictedNonces.',
        });
      }
      const flag = generateDynamicTeamFlag(CHALLENGE_SLUG, team.id, FLAG_BODY_PREFIX);
      return json({
        ok: true,
        verified: true,
        flag,
        message: 'Prism Gateway authenticated. Unique team flag released.',
      });
    }

    return errorResponse('Unsupported node.', 400, 'UNKNOWN_NODE');
  } catch (err) {
    return handleApiError(err);
  }
}
