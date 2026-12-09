/**
 * CyberFest 2027 CTF — Challenge 09: DNS Labyrinth (Opaque 6-Node Stateless API)
 *
 * Opaque semantic nodes:
 *   ingress -> wire -> tls -> subnet -> dnssec -> resolver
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
  getDnsLabTeamSecrets,
  buildDnsWireCapture,
  buildTlsCapture,
} from '../../lib/challenges/dns-labyrinth-core.js';
import { json, errorResponse, readJsonBody, handleOptions } from '../../lib/http.js';

const CHALLENGE_SLUG = 'dns-labyrinth';
const FLAG_BODY_PREFIX = 'dns_labyrinth';

const NODE_TO_STAGE = {
  ingress: 1,
  wire: 2,
  tls: 3,
  subnet: 4,
  dnssec: 5,
  resolver: 6,
};

const STAGE_TO_NODE = {
  1: 'ingress',
  2: 'wire',
  3: 'tls',
  4: 'subnet',
  5: 'dnssec',
  6: 'resolver',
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

    const sec = getDnsLabTeamSecrets(team.id);

    // Binary Downloads
    if (stage === 2 && download === 'bin') {
      const buf = buildDnsWireCapture(team.id);
      return new Response(buf, {
        status: 200,
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': 'attachment; filename="dns_capture.bin"',
          'Cache-Control': 'no-store',
        },
      });
    }

    if (stage === 3 && download === 'tls') {
      const buf = buildTlsCapture(team.id);
      return new Response(buf, {
        status: 200,
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': 'attachment; filename="tls_handshake.bin"',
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
      title: 'DNS Labyrinth',
      domain: 'NETWORK',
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
        nodeTitle: 'CIDR Longest-Prefix Match',
        routes: sec.lpm.routes,
        probes: sec.lpm.probes,
        hopOptions: sec.lpm.hopOptions,
      });
    }

    if (stage === 2) {
      return json({
        ...base,
        nodeTitle: 'RFC 1035 DNS Wire Capture',
        zoneApex: sec.zoneApex,
        downloadUrl: `/api/challenges/${CHALLENGE_SLUG}?node=wire&download=bin`,
      });
    }

    if (stage === 3) {
      return json({
        ...base,
        nodeTitle: 'TLS 1.3 ClientHello Parser',
        targetSni: `edge.${sec.zoneApex}`,
        requiredVersionHex: '0x0304',
        requiredCipherHex: '0x1302',
        downloadUrl: `/api/challenges/${CHALLENGE_SLUG}?node=tls&download=tls`,
      });
    }

    if (stage === 4) {
      return json({
        ...base,
        nodeTitle: 'VLSM & IPv6 EUI-64',
        parentCidr: sec.subnet.parentCidr,
        requirements: sec.subnet.requirements,
        macAddress: sec.subnet.macAddress,
      });
    }

    if (stage === 5) {
      return json({
        ...base,
        nodeTitle: 'RFC 4034 DNSSEC Validation',
        ownerName: sec.dnssec.ownerName,
        publishedDsHintPrefix: sec.dnssec.publishedDsHintPrefix,
        rrset: sec.dnssec.rrset,
      });
    }

    return json({
      ...base,
      nodeTitle: 'Root Resolver Trust Anchor',
      resolverFormula:
        'key = SHA256("DNSLAB:" + zoneApex + ":" + dnsWireToken + ":" + clientRandomPrefix)\nmsg = x25519KeyPrefix + "|" + deptDCidr + "|" + eui64Hex + "|" + keyTag + "|" + dsDigestPrefix\nresolverMac = HMAC_SHA256(key, msg)',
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

    const sec = getDnsLabTeamSecrets(team.id);

    // Stage 1: Verify 6 LPM next-hop selections
    if (stage === 1) {
      const picks = Array.isArray(body.nextHops)
        ? body.nextHops.map((x) => String(x).trim().toUpperCase())
        : [];
      const ok =
        picks.length === sec.lpm.expectedHops.length &&
        picks.every((h, i) => h === sec.lpm.expectedHops[i]);
      if (!ok) {
        return json({
          ok: true,
          verified: false,
          message: 'Routing table mismatch. Always pick the matching CIDR prefix with the LARGEST mask length (/28 beats /26 beats /25...).',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 1);
      return json({
        ok: true,
        verified: true,
        nextNode: 'wire',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/wire`,
        zoneApex: sec.zoneApex,
        dnsTxMaskHex: sec.dnsTxMaskHex,
        message: `LPM table locked! Zone apex ${sec.zoneApex} · DNS TxID mask 0x${sec.dnsTxMaskHex}.`,
      });
    }

    // Stage 2: Verify RFC 1035 DNS wire token
    if (stage === 2) {
      const tok = String(body.dnsWireToken || body.answer || '').trim().toLowerCase().replace(/^0x/, '');
      if (!safeEqual(tok, sec.dnsWireToken)) {
        return json({
          ok: true,
          verified: false,
          message: 'DNS wire token mismatch. Filter to TXT responses (QR=1, RCODE=0) under your zoneApex, order by (txid ^ dnsTxMask) in 0..4, and concatenate the 5 shard values.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 2);
      return json({
        ok: true,
        verified: true,
        nextNode: 'tls',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/tls`,
        dnsWireToken: sec.dnsWireToken,
        message: `DNS wire capture decoded (${sec.dnsWireToken}). TLS 1.3 capture unlocked.`,
      });
    }

    // Stage 3: Verify TLS 1.3 ClientHello random & X25519 key_share prefixes
    if (stage === 3) {
      const cr = String(body.clientRandomPrefix || '').trim().toLowerCase().replace(/^0x/, '');
      const xk = String(body.x25519KeyPrefix || '').trim().toLowerCase().replace(/^0x/, '');
      if (!safeEqual(cr, sec.clientRandomPrefix) || !safeEqual(xk, sec.x25519KeyPrefix)) {
        return json({
          ok: true,
          verified: false,
          message: 'TLS ClientHello mismatch. Match SNI == edge.<zoneApex>, supported_versions containing 0x0304, and cipher_suites containing 0x1302.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 3);
      return json({
        ok: true,
        verified: true,
        nextNode: 'subnet',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/subnet`,
        clientRandomPrefix: sec.clientRandomPrefix,
        x25519KeyPrefix: sec.x25519KeyPrefix,
        message: 'TLS 1.3 handshake verified. VLSM & IPv6 station unlocked.',
      });
    }

    // Stage 4: Verify VLSM Dept-D CIDR & RFC 4291 EUI-64
    if (stage === 4) {
      const cidr = String(body.deptDCidr || '').trim();
      const eui = String(body.eui64Hex || '').trim().toLowerCase().replace(/[:\-]/g, '').replace(/^0x/, '');
      if (!safeEqual(cidr, sec.subnet.deptDCidr) || !safeEqual(eui, sec.subnet.eui64Hex)) {
        return json({
          ok: true,
          verified: false,
          message: 'Addressing mismatch. Sort departments largest-first for contiguous VLSM allocation, and insert fffe + flip bit 0x02 of MAC byte 0 for Modified EUI-64.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 4);
      return json({
        ok: true,
        verified: true,
        nextNode: 'dnssec',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/dnssec`,
        deptDCidr: sec.subnet.deptDCidr,
        eui64Hex: sec.subnet.eui64Hex,
        message: `VLSM (${sec.subnet.deptDCidr}) & EUI-64 verified. DNSSEC vault unlocked.`,
      });
    }

    // Stage 5: Verify RFC 4034 DNSSEC KeyTag & DS SHA-256 prefix
    if (stage === 5) {
      const kt = Number(body.keyTag);
      const ds = String(body.dsDigestPrefix || '').trim().toLowerCase().replace(/^0x/, '');
      if (kt !== sec.dnssec.activeKeyTag || !safeEqual(ds, sec.dnssec.activeDsPrefix16)) {
        return json({
          ok: true,
          verified: false,
          message: 'DNSSEC verification mismatch. Check RFC 4034 Appendix B KeyTag over RDATA and SHA256(wireOwnerName || RDATA) on the active KSK (flags=257).',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 5);
      return json({
        ok: true,
        verified: true,
        nextNode: 'resolver',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/resolver`,
        keyTag: sec.dnssec.activeKeyTag,
        dsDigestPrefix: sec.dnssec.activeDsPrefix16,
        message: `DNSSEC KSK verified (KeyTag ${sec.dnssec.activeKeyTag}). Root Trust Anchor unlocked.`,
      });
    }

    // Stage 6: Final Cross-Node Root Resolver Attestation -> Unique Dynamic Flag
    if (stage === 6) {
      const mac = String(body.resolverMac || '').trim().toLowerCase();
      if (!/^[0-9a-f]{64}$/.test(mac)) {
        return errorResponse('resolverMac must be a 64-character hex HMAC-SHA256 digest.', 400, 'INVALID_RESOLVER_MAC');
      }
      if (!safeEqual(mac, sec.finalResolverMac)) {
        return json({
          ok: true,
          verified: false,
          message: 'Root resolver attestation rejected. Verify zoneApex, dnsWireToken, clientRandomPrefix, x25519KeyPrefix, deptDCidr, eui64Hex, keyTag, and dsDigestPrefix.',
        });
      }
      const flag = generateDynamicTeamFlag(CHALLENGE_SLUG, team.id, FLAG_BODY_PREFIX);
      return json({
        ok: true,
        verified: true,
        flag,
        message: 'Root Resolver Trust Anchor verified. Unique team flag released.',
      });
    }

    return errorResponse('Unsupported node.', 400, 'UNKNOWN_NODE');
  } catch (err) {
    return handleApiError(err);
  }
}
