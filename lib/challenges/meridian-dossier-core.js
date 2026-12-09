/**
 * CyberFest 2027 CTF — Challenge 05: Meridian Dossier (OSINT · Easy · 300 pts)
 *
 * Pure Open-Source Intelligence, Navigation Math, Physics & Protocol Decoding:
 *   Node 1 (ingress):  Naval RDF Compass Bearing Triangulation (Magnetic Declination -> True Azimuth)
 *   Node 2 (solar):    Solar Shadow Chronolocation & Celestial Geolocation (EoT + Declination)
 *   Node 3 (tdoa):     Hyperbolic RF TDOA Multilateration + Rogue Spoofed Tower Identification
 *   Node 4 (ctlog):    Multi-Hop CT-Log / SPKI / WHOIS / Passive-DNS / ASN Entity Graph Pivoting
 *   Node 5 (ais):      Authentic NMEA-0183 (!AIVDM) 6-Bit AIS Type 1 & Type 8 Bitstream Decoding
 *   Node 6 (dossier):  Cross-Node HMAC-SHA256 Intelligence Dossier Verification
 *
 * 100% deterministic & stateless per teamId via HMAC-SHA256(FLAG_PEPPER).
 */
import crypto from 'node:crypto';

export const C_KM_PER_US = 0.299792458; // Speed of light in km / microsecond

class DeterministicPrng {
  constructor(seedHex) {
    this.seed = Buffer.from(seedHex, 'hex');
    this.counter = 0;
    this.pool = Buffer.alloc(0);
    this.offset = 0;
  }

  nextBytes(n) {
    const out = Buffer.alloc(n);
    let pos = 0;
    while (pos < n) {
      if (this.offset >= this.pool.length) {
        const ctr = Buffer.alloc(4);
        ctr.writeUInt32BE(this.counter++, 0);
        this.pool = crypto.createHmac('sha256', this.seed).update(ctr).digest();
        this.offset = 0;
      }
      const take = Math.min(n - pos, this.pool.length - this.offset);
      this.pool.copy(out, pos, this.offset, this.offset + take);
      pos += take;
      this.offset += take;
    }
    return out;
  }

  nextUInt32() {
    return this.nextBytes(4).readUInt32BE(0);
  }

  nextInt(min, maxInclusive) {
    return min + (this.nextUInt32() % (maxInclusive - min + 1));
  }

  shuffle(arr) {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = this.nextUInt32() % (i + 1);
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }
}

/* ============================================================================
 * NODE 1: Naval RDF Triangulation (Magnetic Bearing + Declination -> True Azimuth)
 * ========================================================================== */
function buildRdfPuzzle(prng) {
  const targetX = prng.nextInt(300, 700);
  const targetY = prng.nextInt(300, 700);

  const stationsRaw = [
    { id: 'STN-ALPHA', x: prng.nextInt(80, 170), y: prng.nextInt(90, 190), decl: +(prng.nextInt(-65, 65) / 10).toFixed(1) },
    { id: 'STN-BRAVO', x: prng.nextInt(820, 920), y: prng.nextInt(100, 210), decl: +(prng.nextInt(-65, 65) / 10).toFixed(1) },
    { id: 'STN-CHARLIE', x: prng.nextInt(260, 740), y: prng.nextInt(840, 930), decl: +(prng.nextInt(-65, 65) / 10).toFixed(1) },
  ];

  const stations = stationsRaw.map((s) => {
    // True bearing clockwise from North (+Y): atan2(dx, dy)
    const trueBearing = ((Math.atan2(targetX - s.x, targetY - s.y) * 180) / Math.PI + 360) % 360;
    // Standard rule: True = Magnetic + Declination (East positive, West negative)
    const magBearing = (trueBearing - s.decl + 360) % 360;
    return {
      id: s.id,
      x: s.x,
      y: s.y,
      magneticBearingDeg: +magBearing.toFixed(2),
      declinationDeg: s.decl,
    };
  });

  return {
    gridMax: 1000,
    targetX,
    targetY,
    stations,
  };
}

/* ============================================================================
 * NODE 2: Solar Shadow Chronolocation & Celestial Geolocation
 * ========================================================================== */
function buildSolarPuzzle(prng) {
  // Indian Ocean coordinates (Northern Hemisphere, Eastern Hemisphere)
  const lat = +(prng.nextInt(700, 1950) / 100).toFixed(2); // 7.00 .. 19.50 N
  const lon = +(prng.nextInt(6400, 9100) / 100).toFixed(2); // 64.00 .. 91.00 E

  // Mid-January solar parameters (subsolar point in Southern Hemisphere => shadow at noon points DUE NORTH)
  const solarDeclinationDeg = +(-20.4 + prng.nextInt(-40, 40) / 100).toFixed(2);
  const equationOfTimeMin = +(-10.5 + prng.nextInt(-150, 150) / 100).toFixed(2);
  const mastHeightM = +(prng.nextInt(140, 240) / 10).toFixed(2);

  // Apparent Solar Time = UTC + lon*4min + EoT  =>  At solar noon (12:00 = 720 min):
  // UTC_noon_min = 720 - 4*lon - EoT
  const utcNoonTotalSec = Math.round((720 - 4 * lon - equationOfTimeMin) * 60);
  const hh = Math.floor(utcNoonTotalSec / 3600);
  const mm = Math.floor((utcNoonTotalSec % 3600) / 60);
  const ss = utcNoonTotalSec % 60;
  const solarNoonUtc = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;

  // Zenith distance z = lat - delta (observer is North of subsolar point -> shadow points North)
  const zenithDeg = lat - solarDeclinationDeg;
  const altitudeDeg = 90 - zenithDeg;
  const shadowLengthM = +(mastHeightM / Math.tan((altitudeDeg * Math.PI) / 180)).toFixed(3);

  const gridCell = `ML${String(Math.floor(lon - 50)).padStart(2, '0')}${String.fromCharCode(65 + (Math.floor(lat) % 24))}`;

  return {
    lat,
    lon,
    solarDeclinationDeg,
    equationOfTimeMin,
    mastHeightM,
    shadowLengthM,
    shadowDirection: 'NORTH',
    solarNoonUtc,
    gridCell,
  };
}

/* ============================================================================
 * NODE 3: Hyperbolic RF TDOA Multilateration + Rogue Spoofed Tower
 * ========================================================================== */
function buildTdoaPuzzle(prng) {
  const emX = prng.nextInt(55, 145);
  const emY = prng.nextInt(55, 145);
  const t0Us = 14200 + prng.nextInt(0, 5000);

  const coords = [
    [prng.nextInt(8, 28), prng.nextInt(10, 35)],
    [prng.nextInt(172, 194), prng.nextInt(12, 38)],
    [prng.nextInt(170, 192), prng.nextInt(165, 192)],
    [prng.nextInt(10, 32), prng.nextInt(165, 192)],
    [prng.nextInt(85, 115), prng.nextInt(6, 22)],
  ];
  const rogueIdx = prng.nextUInt32() % 5;
  const rogueTower = `RX${rogueIdx}`;

  const towers = coords.map(([x, y], i) => {
    const distKm = Math.hypot(emX - x, emY - y);
    const trueT = t0Us + distKm / C_KM_PER_US;
    const spoofedT = i === rogueIdx ? trueT + 54.75 : trueT;
    return {
      id: `RX${i}`,
      x_km: x,
      y_km: y,
      arrival_us: +spoofedT.toFixed(3),
    };
  });

  return {
    emX,
    emY,
    rogueTower,
    towers,
  };
}

/* ============================================================================
 * NODE 4: Multi-Hop CT-Log / SPKI / WHOIS / Passive-DNS / ASN Corpus
 * ========================================================================== */
export function buildIntelCorpus(teamId) {
  const sec = getMeridianTeamSecrets(teamId);
  const prng = new DeterministicPrng(
    crypto.createHash('sha256').update(`${sec.seedHex}:intel`).digest('hex')
  );

  const tlds = ['maritime.example', 'ocean-net.example', 'pelagic-ops.example', 'navgrid.example', 'bluewater.example'];
  const randHex = (n) => prng.nextBytes(n).toString('hex');

  // Target 4-hop chain:
  // 1) passiveDnsTxt: mmsi=<vesselMmsi> -> telemDomain
  // 2) ctLogs: telemDomain shares spkiSha256 with shellDomain
  // 3) whoisRecords: shellDomain -> registrantHandle -> also owns hiddenDomain tagged with gridCell
  // 4) passiveDnsA + asnTable: hiddenDomain -> originIp + originAsn
  const telemDomain = `sat-${randHex(2)}.${tlds[0]}`;
  const sharedSpki = randHex(16);
  const shellDomain = `holdings-${randHex(2)}.${tlds[1]}`;
  const regHandle = `NIC-${prng.nextInt(10000, 99999)}-IN`;
  const hiddenDomain = `relay-${randHex(2)}.${tlds[2]}`;

  const passiveDnsTxt = [
    { domain: telemDomain, txt: `v=cf27 mmsi=${sec.vesselMmsi} role=beacon` },
  ];
  const ctLogs = [
    { logId: `CT-${randHex(3)}`, cn: telemDomain, san: [telemDomain], spkiSha256: sharedSpki, issuer: 'Meridian Marine CA' },
    { logId: `CT-${randHex(3)}`, cn: shellDomain, san: [shellDomain, `api.${shellDomain}`], spkiSha256: sharedSpki, issuer: 'Meridian Marine CA' },
  ];
  const whoisRecords = [
    { domain: shellDomain, registrantHandle: regHandle, org: 'Deccan Maritime Logistics Ltd', gridTag: 'ML00X' },
    { domain: hiddenDomain, registrantHandle: regHandle, org: 'Deccan Maritime Logistics Ltd', gridTag: sec.solar.gridCell },
    // Decoy domain owned by same handle but WRONG gridTag!
    { domain: `backup-${randHex(2)}.${tlds[3]}`, registrantHandle: regHandle, org: 'Deccan Maritime Logistics Ltd', gridTag: 'ZZ99Z' },
  ];
  const passiveDnsA = [
    { domain: hiddenDomain, ip: sec.originIp, ttl: 300 },
    { domain: shellDomain, ip: `198.51.100.${prng.nextInt(2, 240)}`, ttl: 600 },
    { domain: telemDomain, ip: `203.0.113.${prng.nextInt(2, 240)}`, ttl: 300 },
  ];
  const asnTable = [
    { prefix: sec.originPrefix, asn: sec.originAsn, holder: 'PELAGIC-BACKBONE-IN' },
    { prefix: '198.51.100.0/24', asn: 64590, holder: 'DECOY-CDN-EDGE' },
    { prefix: '203.0.113.0/24', asn: 64591, holder: 'MARITIME-SAT-GATEWAY' },
  ];

  // Populate 32 realistic decoy entities across all tables
  for (let i = 0; i < 32; i++) {
    const dom = `node-${randHex(2)}.${tlds[i % tlds.length]}`;
    const spki = randHex(16);
    const handle = `NIC-${prng.nextInt(10000, 99999)}-IN`;
    const fakeMmsi = String(419000000 + prng.nextInt(100000, 899999));
    const oct3 = prng.nextInt(10, 220);
    const fakeIp = `100.64.${oct3}.${prng.nextInt(2, 250)}`;
    const fakeAsn = 64600 + (i % 18);

    passiveDnsTxt.push({ domain: dom, txt: `v=cf27 mmsi=${fakeMmsi} role=beacon` });
    ctLogs.push({ logId: `CT-${randHex(3)}`, cn: dom, san: [dom], spkiSha256: spki, issuer: 'Oceanic Trust CA' });
    whoisRecords.push({
      domain: dom,
      registrantHandle: handle,
      org: i % 3 === 0 ? 'Deccan Maritime Logistics Ltd' : `Pelagic Vessel Corp #${i}`,
      gridTag: i % 5 === 0 ? sec.solar.gridCell : `ML${String(10 + i).padStart(2, '0')}K`,
    });
    passiveDnsA.push({ domain: dom, ip: fakeIp, ttl: 300 });
    if (i < 12) {
      asnTable.push({ prefix: `100.64.${oct3}.0/24`, asn: fakeAsn, holder: `CARRIER-NET-${i}` });
    }
  }

  return {
    passiveDnsTxt: prng.shuffle(passiveDnsTxt),
    ctLogs: prng.shuffle(ctLogs),
    whoisRecords: prng.shuffle(whoisRecords),
    passiveDnsA: prng.shuffle(passiveDnsA),
    asnTable: prng.shuffle(asnTable),
  };
}

/* ============================================================================
 * NODE 5: Authentic NMEA-0183 (!AIVDM) 6-Bit AIS Type 1 & Type 8 Stream
 * ========================================================================== */
function bitsToAisArmor(bitStr) {
  let pad = (6 - (bitStr.length % 6)) % 6;
  const full = bitStr + '0'.repeat(pad);
  let out = '';
  for (let i = 0; i < full.length; i += 6) {
    const v = parseInt(full.slice(i, i + 6), 2);
    let ch = v + 48;
    if (ch > 87) ch += 8;
    out += String.fromCharCode(ch);
  }
  return { payload: out, fillBits: pad };
}

function nmeaChecksum(bodyWithoutBangOrStar) {
  let cs = 0;
  for (let i = 0; i < bodyWithoutBangOrStar.length; i++) {
    cs ^= bodyWithoutBangOrStar.charCodeAt(i);
  }
  return cs.toString(16).toUpperCase().padStart(2, '0');
}

function makeAivdmSentence(bitStr, corruptChecksum = false) {
  const { payload, fillBits } = bitsToAisArmor(bitStr);
  const body = `AIVDM,1,1,,A,${payload},${fillBits}`;
  let cs = nmeaChecksum(body);
  if (corruptChecksum) {
    const bad = (parseInt(cs, 16) ^ 0x3a) & 0xff;
    cs = bad.toString(16).toUpperCase().padStart(2, '0');
  }
  return `!${body}*${cs}`;
}

function toBinUnsigned(val, bits) {
  return (val >>> 0).toString(2).padStart(bits, '0').slice(-bits);
}

function toBinSigned(val, bits) {
  const mask = (1n << BigInt(bits)) - 1n;
  const v = BigInt(Math.round(val)) & mask;
  return v.toString(2).padStart(bits, '0');
}

function encodeAis6BitAscii(str) {
  let bits = '';
  for (const ch of str.toUpperCase()) {
    const code = ch.charCodeAt(0);
    const v = code >= 64 ? code - 64 : code;
    bits += toBinUnsigned(v & 0x3f, 6);
  }
  return bits;
}

function buildAisType1Bits({ mmsi, sog10, lonDeg, latDeg, cog10, radioStatus }) {
  const lonVal = Math.round(lonDeg * 600000);
  const latVal = Math.round(latDeg * 600000);
  return (
    toBinUnsigned(1, 6) +           // [0..5]   Message Type 1
    toBinUnsigned(0, 2) +           // [6..7]   Repeat Indicator
    toBinUnsigned(mmsi, 30) +       // [8..37]  MMSI
    toBinUnsigned(0, 4) +           // [38..41] Nav Status (Under way)
    toBinSigned(0, 8) +             // [42..49] Rate of Turn
    toBinUnsigned(sog10, 10) +      // [50..59] SOG (0.1 kt)
    '1' +                           // [60]     Position Accuracy
    toBinSigned(lonVal, 28) +       // [61..88] Longitude (1/10000 min)
    toBinSigned(latVal, 27) +       // [89..115] Latitude (1/10000 min)
    toBinUnsigned(cog10, 12) +      // [116..127] COG (0.1 deg)
    toBinUnsigned(Math.floor(cog10 / 10) % 360, 9) + // [128..136] True Heading
    toBinUnsigned(32, 6) +          // [137..142] Timestamp sec
    toBinUnsigned(0, 2) +           // [143..144] Maneuver
    toBinUnsigned(0, 3) +           // [145..147] Spare
    '1' +                           // [148]    RAIM
    toBinUnsigned(radioStatus, 19)  // [149..167] Radio Status (19 bits)
  );
}

function buildAisType8Bits({ mmsi, text }) {
  // Type 8 Binary Broadcast: [0..5]=8 | [6..7]=0 | [8..37]=MMSI | [38..39]=0 | [40..49]=DAC(366) | [50..55]=FI(1) | [56..]=6-bit ASCII text
  return (
    toBinUnsigned(8, 6) +
    toBinUnsigned(0, 2) +
    toBinUnsigned(mmsi, 30) +
    toBinUnsigned(0, 2) +
    toBinUnsigned(366, 10) +
    toBinUnsigned(1, 6) +
    encodeAis6BitAscii(text)
  );
}

export function buildAisStream(teamId) {
  const sec = getMeridianTeamSecrets(teamId);
  const prng = new DeterministicPrng(
    crypto.createHash('sha256').update(`${sec.seedHex}:ais`).digest('hex')
  );

  const mmsiNum = Number(sec.vesselMmsi);
  const sentences = [];

  // 1. Authentic Type 1 Position Report near Node 2 (lat, lon) within +/- 0.25 deg, valid checksum
  sentences.push(
    makeAivdmSentence(
      buildAisType1Bits({
        mmsi: mmsiNum,
        sog10: 142,
        lonDeg: sec.solar.lon + 0.14,
        latDeg: sec.solar.lat - 0.11,
        cog10: 2145,
        radioStatus: sec.aisRadioStatus,
      }),
      false
    )
  );

  // 2. Authentic Type 8 Binary Broadcast carrying voyageCode, valid checksum
  sentences.push(
    makeAivdmSentence(
      buildAisType8Bits({
        mmsi: mmsiNum,
        text: `VOY:${sec.voyageCode}`,
      }),
      false
    )
  );

  // 3. 3 Corrupted-checksum Type 1 & Type 8 decoys for same MMSI near same coords!
  for (let i = 0; i < 2; i++) {
    sentences.push(
      makeAivdmSentence(
        buildAisType1Bits({
          mmsi: mmsiNum,
          sog10: 120 + i * 10,
          lonDeg: sec.solar.lon + 0.05,
          latDeg: sec.solar.lat + 0.05,
          cog10: 1800,
          radioStatus: prng.nextUInt32() & 0x7ffff,
        }),
        true // BAD CHECKSUM!
      )
    );
  }
  sentences.push(
    makeAivdmSentence(
      buildAisType8Bits({
        mmsi: mmsiNum,
        text: `VOY:VR-BAD000`,
      }),
      true // BAD CHECKSUM!
    )
  );

  // 4. 4 Spoofed Type 1 transponders (valid checksum, same MMSI, but impossibly far away > 35 deg!)
  const spoofCoords = [
    [-34.2, -52.8],
    [51.4, -4.2],
    [-12.7, 138.4],
    [35.8, 14.5],
  ];
  for (const [slat, slon] of spoofCoords) {
    sentences.push(
      makeAivdmSentence(
        buildAisType1Bits({
          mmsi: mmsiNum,
          sog10: 185,
          lonDeg: slon,
          latDeg: slat,
          cog10: 900,
          radioStatus: prng.nextUInt32() & 0x7ffff,
        }),
        false
      )
    );
  }

  // 5. 55 normal background commercial vessels in the Indian Ocean
  for (let i = 0; i < 55; i++) {
    const otherMmsi = 419100000 + prng.nextInt(10000, 880000);
    if (otherMmsi === mmsiNum) continue;
    sentences.push(
      makeAivdmSentence(
        buildAisType1Bits({
          mmsi: otherMmsi,
          sog10: prng.nextInt(60, 210),
          lonDeg: 55 + prng.nextInt(0, 4500) / 100,
          latDeg: -5 + prng.nextInt(0, 2800) / 100,
          cog10: prng.nextInt(0, 3599),
          radioStatus: prng.nextUInt32() & 0x7ffff,
        }),
        false
      )
    );
  }

  return prng.shuffle(sentences);
}

/* ============================================================================
 * MASTER PER-TEAM DERIVATION
 * ========================================================================== */
export function getMeridianTeamSecrets(teamId) {
  const pepper = process.env.FLAG_PEPPER || 'cyberfest-2027-dev-pepper-change-me';
  const seedHex = crypto
    .createHmac('sha256', pepper)
    .update(`meridian-dossier:v1:${String(teamId).trim()}`)
    .digest('hex');

  const prng = new DeterministicPrng(seedHex);

  // Node 1: Naval RDF triangulation + derived vesselMmsi & interceptDate
  const rdf = buildRdfPuzzle(prng);
  const vesselMmsi = String(419000000 + prng.nextInt(100000, 899999));
  const interceptDate = `2027-01-${String(prng.nextInt(12, 24)).padStart(2, '0')}`;

  // Node 2: Solar shadow chronolocation
  const solar = buildSolarPuzzle(prng);

  // Node 3: RF TDOA hyperbolic multilateration
  const tdoa = buildTdoaPuzzle(prng);

  // Node 4: CT/WHOIS/DNS origin IP & ASN
  const ipOct2 = prng.nextInt(16, 240);
  const ipOct3 = prng.nextInt(10, 240);
  const ipOct4 = prng.nextInt(11, 244);
  const originIp = `172.${ipOct2}.${ipOct3}.${ipOct4}`;
  const originPrefix = `172.${ipOct2}.${ipOct3}.0/24`;
  const originAsn = 64700 + (prng.nextUInt32() % 200);

  // Node 5: AIS Type 1 radioStatus (19 bits -> 5 hex) + Type 8 voyageCode
  const aisRadioStatus = 0x10000 + (prng.nextUInt32() % 0x6ffff); // guaranteed 5 hex chars (19-bit <= 0x7ffff)
  const radioHex = aisRadioStatus.toString(16).padStart(5, '0');
  const voyageCode = `VR-${prng.nextBytes(3).toString('hex').toUpperCase()}`;

  // Node 6: Cross-Node Intelligence Dossier HMAC-SHA256
  const dosKey = crypto
    .createHash('sha256')
    .update(`MERIDIAN:${vesselMmsi}:${solar.gridCell}:${tdoa.rogueTower}`)
    .digest();
  const dosMsg = `${originIp}|${originAsn}|${voyageCode}|${radioHex}`;
  const finalDossierMac = crypto.createHmac('sha256', dosKey).update(dosMsg).digest('hex');

  return {
    seedHex,
    rdf,
    vesselMmsi,
    interceptDate,
    solar,
    tdoa,
    originIp,
    originPrefix,
    originAsn,
    aisRadioStatus,
    radioHex,
    voyageCode,
    finalDossierMac,
  };
}
