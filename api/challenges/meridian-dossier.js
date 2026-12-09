/**
 * CyberFest 2027 CTF — Challenge 05: Meridian Dossier (Opaque 6-Node Stateless API)
 *
 * Opaque semantic nodes:
 *   ingress -> solar -> tdoa -> ctlog -> ais -> dossier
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
  C_KM_PER_US,
  getMeridianTeamSecrets,
  buildIntelCorpus,
  buildAisStream,
} from '../../lib/challenges/meridian-dossier-core.js';
import { json, errorResponse, readJsonBody, handleOptions } from '../../lib/http.js';

const CHALLENGE_SLUG = 'meridian-dossier';
const FLAG_BODY_PREFIX = 'meridian_dossier';

const NODE_TO_STAGE = {
  ingress: 1,
  solar: 2,
  tdoa: 3,
  ctlog: 4,
  ais: 5,
  dossier: 6,
};

const STAGE_TO_NODE = {
  1: 'ingress',
  2: 'solar',
  3: 'tdoa',
  4: 'ctlog',
  5: 'ais',
  6: 'dossier',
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

    const sec = getMeridianTeamSecrets(team.id);

    // Artifact Downloads
    if (stage === 4 && download === 'json') {
      const corpus = buildIntelCorpus(team.id);
      return new Response(JSON.stringify(corpus, null, 2), {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': 'attachment; filename="intel_corpus.json"',
          'Cache-Control': 'no-store',
        },
      });
    }

    if (stage === 5 && download === 'nmea') {
      const lines = buildAisStream(team.id);
      return new Response(lines.join('\n') + '\n', {
        status: 200,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Content-Disposition': 'attachment; filename="maritime_ais.nmea"',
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
      title: 'Meridian Dossier',
      domain: 'OSINT',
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
        nodeTitle: 'Naval RDF Triangulation',
        gridMax: sec.rdf.gridMax,
        stations: sec.rdf.stations,
      });
    }

    if (stage === 2) {
      return json({
        ...base,
        nodeTitle: 'Solar Shadow Chronolocation',
        interceptDate: sec.interceptDate,
        telemetry: {
          mastHeightM: sec.solar.mastHeightM,
          shadowLengthM: sec.solar.shadowLengthM,
          shadowDirection: sec.solar.shadowDirection,
          solarNoonUtc: sec.solar.solarNoonUtc,
          solarDeclinationDeg: sec.solar.solarDeclinationDeg,
          equationOfTimeMin: sec.solar.equationOfTimeMin,
        },
      });
    }

    if (stage === 3) {
      return json({
        ...base,
        nodeTitle: 'RF TDOA Multilateration',
        speedOfLightKmPerUs: C_KM_PER_US,
        towers: sec.tdoa.towers,
      });
    }

    if (stage === 4) {
      return json({
        ...base,
        nodeTitle: 'CT-Log & WHOIS Entity Pivot',
        downloadUrl: `/api/challenges/${CHALLENGE_SLUG}?node=ctlog&download=json`,
      });
    }

    if (stage === 5) {
      const lines = buildAisStream(team.id);
      return json({
        ...base,
        nodeTitle: 'Maritime AIS Bitstream',
        totalSentences: lines.length,
        previewLines: lines.slice(0, 14),
        downloadUrl: `/api/challenges/${CHALLENGE_SLUG}?node=ais&download=nmea`,
      });
    }

    return json({
      ...base,
      nodeTitle: 'Intelligence Dossier Seal',
      dossierFormula:
        'key = SHA256("MERIDIAN:" + vesselMmsi + ":" + gridCell + ":" + rogueTower)\nmsg = originIp + "|" + originAsn + "|" + voyageCode + "|" + radioHex\ndossierMac = HMAC_SHA256(key, msg)',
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

    const sec = getMeridianTeamSecrets(team.id);

    // Stage 1: Verify RDF triangulation coordinates (within 4 nm)
    if (stage === 1) {
      const x = Number(body.x);
      const y = Number(body.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        return errorResponse('Provide numeric x and y nautical coordinates.', 400, 'INVALID_COORDS');
      }
      const errNm = Math.hypot(x - sec.rdf.targetX, y - sec.rdf.targetY);
      if (errNm > 4.0) {
        return json({
          ok: true,
          verified: false,
          message: `Bearing fix off by ${errNm.toFixed(1)} nm. Apply True = Magnetic + Declination (clockwise from +Y North) before intersecting the 3 rays.`,
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 1);
      return json({
        ok: true,
        verified: true,
        nextNode: 'solar',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/solar`,
        vesselMmsi: sec.vesselMmsi,
        interceptDate: sec.interceptDate,
        message: `Target fix locked (${sec.rdf.targetX}, ${sec.rdf.targetY})! Vessel MMSI ${sec.vesselMmsi} identified (${sec.interceptDate}).`,
      });
    }

    // Stage 2: Verify Solar Chronolocation (lat, lon within +/- 0.08 deg)
    if (stage === 2) {
      const lat = Number(body.lat);
      const lon = Number(body.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        return errorResponse('Provide numeric lat and lon degrees.', 400, 'INVALID_SOLAR_COORDS');
      }
      if (Math.abs(lat - sec.solar.lat) > 0.08 || Math.abs(lon - sec.solar.lon) > 0.08) {
        return json({
          ok: true,
          verified: false,
          message: 'Celestial fix mismatch. Check zenith angle z = 90 - atan(H/L), lat = delta + z (North shadow), and UTC solar noon with EoT.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 2);
      return json({
        ok: true,
        verified: true,
        nextNode: 'tdoa',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/tdoa`,
        lat: sec.solar.lat,
        lon: sec.solar.lon,
        gridCell: sec.solar.gridCell,
        message: `Solar fix confirmed (${sec.solar.lat}°N, ${sec.solar.lon}°E · Grid ${sec.solar.gridCell}). RF TDOA array unlocked.`,
      });
    }

    // Stage 3: Verify RF TDOA rogueTower + emitter (emX, emY) within 1.5 km
    if (stage === 3) {
      const rogueTower = String(body.rogueTower || '').trim().toUpperCase();
      const emX = Number(body.emX);
      const emY = Number(body.emY);
      if (!Number.isFinite(emX) || !Number.isFinite(emY)) {
        return errorResponse('Provide numeric emX and emY in km.', 400, 'INVALID_TDOA');
      }
      const distErr = Math.hypot(emX - sec.tdoa.emX, emY - sec.tdoa.emY);
      if (rogueTower !== sec.tdoa.rogueTower || distErr > 1.5) {
        return json({
          ok: true,
          verified: false,
          message: 'TDOA localization mismatch. Test each 4-tower subset to isolate the single spoofed tower and solve the consistent hyperbolas.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 3);
      return json({
        ok: true,
        verified: true,
        nextNode: 'ctlog',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/ctlog`,
        rogueTower: sec.tdoa.rogueTower,
        emX: sec.tdoa.emX,
        emY: sec.tdoa.emY,
        message: `Rogue tower ${sec.tdoa.rogueTower} isolated & emitter pinned at (${sec.tdoa.emX}, ${sec.tdoa.emY}) km. Intel corpus unlocked.`,
      });
    }

    // Stage 4: Verify CT-Log / WHOIS / DNS originIp & originAsn
    if (stage === 4) {
      const originIp = String(body.originIp || '').trim();
      const originAsn = Number(String(body.originAsn || '').replace(/^as/i, '').trim());
      if (!safeEqual(originIp, sec.originIp) || originAsn !== sec.originAsn) {
        return json({
          ok: true,
          verified: false,
          message: 'Infrastructure pivot mismatch. Trace TXT(mmsi) -> CT shared SPKI -> WHOIS registrantHandle + gridCell -> A record -> ASN.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 4);
      return json({
        ok: true,
        verified: true,
        nextNode: 'ais',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/ais`,
        originIp: sec.originIp,
        originAsn: sec.originAsn,
        message: `Origin infrastructure linked (${sec.originIp} · AS${sec.originAsn}). Maritime AIS feed unlocked.`,
      });
    }

    // Stage 5: Verify AIS Type 8 voyageCode & Type 1 radioHex
    if (stage === 5) {
      const voyageCode = String(body.voyageCode || '').trim().toUpperCase();
      const radioHex = String(body.radioHex || '').trim().toLowerCase().replace(/^0x/, '');
      if (!safeEqual(voyageCode, sec.voyageCode) || !safeEqual(radioHex, sec.radioHex)) {
        return json({
          ok: true,
          verified: false,
          message: 'AIS decode mismatch. Verify NMEA XOR checksums, reject spoofed positions far from your solar fix, and decode Type 1 radioStatus (19b) + Type 8 ASCII text.',
        });
      }
      const passToken = issueStageToken(CHALLENGE_SLUG, team.id, 5);
      return json({
        ok: true,
        verified: true,
        nextNode: 'dossier',
        passToken,
        nextUrl: `/c/${CHALLENGE_SLUG}/dossier`,
        voyageCode: sec.voyageCode,
        radioHex: sec.radioHex,
        message: `AIS bitstream authenticated (${sec.voyageCode} · 0x${sec.radioHex}). Final Dossier Seal unlocked.`,
      });
    }

    // Stage 6: Final Cross-Node Dossier HMAC -> Unique Dynamic Flag
    if (stage === 6) {
      const mac = String(body.dossierMac || '').trim().toLowerCase();
      if (!/^[0-9a-f]{64}$/.test(mac)) {
        return errorResponse('dossierMac must be a 64-character hex HMAC-SHA256 digest.', 400, 'INVALID_DOSSIER_MAC');
      }
      if (!safeEqual(mac, sec.finalDossierMac)) {
        return json({
          ok: true,
          verified: false,
          message: 'Dossier signature rejected. Verify vesselMmsi, gridCell, rogueTower, originIp, originAsn (digits only), voyageCode, and radioHex.',
        });
      }
      const flag = generateDynamicTeamFlag(CHALLENGE_SLUG, team.id, FLAG_BODY_PREFIX);
      return json({
        ok: true,
        verified: true,
        flag,
        message: 'Meridian Dossier sealed. Unique team flag released.',
      });
    }

    return errorResponse('Unsupported node.', 400, 'UNKNOWN_NODE');
  } catch (err) {
    return handleApiError(err);
  }
}
