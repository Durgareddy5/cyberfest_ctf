/**
 * CyberFest 2027 CTF — Challenge 12: Helios Archive (Core Engine)
 *
 * Pure OSINT / Geospatial / Spectral / Orbital / RF Spectrogram / 3D Optics Engine.
 * 100% deterministic per teamId via HMAC-SHA256(FLAG_PEPPER).
 *
 * Nodes:
 *   1. ingress   — Tri-Periscope Coastal Bearing Triangulation (3 interactive horizons + tactical chart)
 *   2. chromatic — Multi-Band Satellite Spectral Filter Table (RGB linear-combination camouflage)
 *   3. orbit     — Dual-LEO Satellite Ground-Track & Footprint Conjunction (orbital pass + aperture)
 *   4. waterfall — RF Spectrogram Waterfall Paint (synthesized 16 kHz .wav with painted RF callsign)
 *   5. dossier   — Undocumented Satellite Telemetry Bus (helios_pass.tlm + live 16B->32B bus encoder)
 *   6. sculpture — Dual-Spotlight Dichroic 3D Shadow Sculpture Vault (zero timer, 2 orthogonal/independent walls)
 */
import crypto from 'node:crypto';

export const CHALLENGE_SLUG = 'helios-archive';
export const FLAG_BODY_PREFIX = 'helios_archive';

function getFlagPepper() {
  return process.env.FLAG_PEPPER || 'cyberfest-2027-dev-pepper-change-me';
}

// Unambiguous 31-character alphabet (no 0/O or 1/I/L confusion)
const SAFE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

const FONT_5X7 = {
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
};

function deriveSeed(teamId, label) {
  return crypto
    .createHmac('sha256', getFlagPepper())
    .update(`CYBERFEST2027|${CHALLENGE_SLUG}|${String(teamId)}|${label}`)
    .digest();
}

function makeRng(teamId, label) {
  let state = deriveSeed(teamId, label);
  let offset = 0;
  function nextU32() {
    if (offset + 4 > state.length) {
      state = crypto.createHash('sha256').update(state).digest();
      offset = 0;
    }
    const v = state.readUInt32BE(offset);
    offset += 4;
    return v;
  }
  function nextFloat() {
    return nextU32() / 0x100000000;
  }
  function nextInt(min, max) {
    return min + (nextU32() % (max - min + 1));
  }
  function pick(arr) {
    return arr[nextU32() % arr.length];
  }
  function shuffle(arr) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = nextU32() % (i + 1);
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }
  return { nextU32, nextFloat, nextInt, pick, shuffle };
}

function randomSafeCode(rng, len) {
  let out = '';
  for (let i = 0; i < len; i++) {
    out += SAFE_ALPHABET[rng.nextU32() % SAFE_ALPHABET.length];
  }
  return out;
}

export function renderTextBitmap(text, width, height, scaleX = 2, scaleY = 2, charGap = 4, offsetX = 0, offsetY = 0) {
  const grid = new Uint8Array(width * height);
  const chars = String(text).toUpperCase().split('');
  const charW = 5 * scaleX;
  const charH = 7 * scaleY;
  const totalW = chars.length * charW + Math.max(0, chars.length - 1) * charGap;
  const startX = Math.floor((width - totalW) / 2) + offsetX;
  const startY = Math.floor((height - charH) / 2) + offsetY;

  chars.forEach((ch, idx) => {
    const glyph = FONT_5X7[ch];
    if (!glyph) return;
    const gx0 = startX + idx * (charW + charGap);
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 5; c++) {
        if (glyph[r][c] !== '1') continue;
        for (let sy = 0; sy < scaleY; sy++) {
          for (let sx = 0; sx < scaleX; sx++) {
            const px = gx0 + c * scaleX + sx;
            const py = startY + r * scaleY + sy;
            if (px >= 0 && px < width && py >= 0 && py < height) {
              grid[py * width + px] = 1;
            }
          }
        }
      }
    }
  });
  return grid;
}

export function packBits(grid) {
  const buf = Buffer.alloc(Math.ceil(grid.length / 8));
  for (let i = 0; i < grid.length; i++) {
    if (grid[i]) buf[i >> 3] |= 1 << (7 - (i & 7));
  }
  return buf;
}

export function unpackBits(buf, bitLen) {
  const grid = new Uint8Array(bitLen);
  for (let i = 0; i < bitLen; i++) {
    grid[i] = (buf[i >> 3] >>> (7 - (i & 7))) & 1;
  }
  return grid;
}

function swapNibbles(b) {
  return (((b & 0x0f) << 4) | ((b & 0xf0) >>> 4)) & 0xff;
}

export function crc16Ccitt(buf) {
  let crc = 0xffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i] << 8;
    for (let b = 0; b < 8; b++) {
      if (crc & 0x8000) crc = ((crc << 1) ^ 0x1021) & 0xffff;
      else crc = (crc << 1) & 0xffff;
    }
  }
  return crc & 0xffff;
}

// ============================================================================
// NODE 3 HELPER: Shared Orbital Trajectory Formula (exact match with client!)
// ============================================================================
export function evaluateSatellitePos(sat, metMinutes) {
  // World chart coordinates: lon in [-180..180], lat in [-72..72]
  const frac = metMinutes / 90;
  let lon = sat.lon0 + sat.lonRate * metMinutes;
  while (lon > 180) lon -= 360;
  while (lon < -180) lon += 360;
  const lat = sat.incDeg * Math.sin(2 * Math.PI * (sat.cycles * frac + sat.phase));
  return { lon, lat };
}

export function angularChartDist(p1, p2) {
  let dLon = Math.abs(p1.lon - p2.lon);
  if (dLon > 180) dLon = 360 - dLon;
  const dLat = p1.lat - p2.lat;
  return Math.hypot(dLon, dLat);
}

// ============================================================================
// NODE 5 HELPER: Undocumented 32-Byte Satellite Telemetry Bus Encoder/Decoder
// Frame layout (32 bytes):
//   [0..3]   Magic 'HLS2' (0x48, 0x4c, 0x53, 0x32)
//   [4..5]   uint16BE recordTag
//   [6..21]  16-byte payload encoded as E[i] = (swapNibbles(P[i]) + keyStream[i]) & 0xFF
//   [22..29] 8-byte orbital telemetry sync/frame footer
//   [30..31] uint16BE CRC-16/CCITT over [0..29]
// ============================================================================
export function encodeTelemetryPacket(plain16, keyStream16, recordTag = 0) {
  const padded = Buffer.alloc(16, 0x20);
  const src = Buffer.isBuffer(plain16) ? plain16 : Buffer.from(plain16);
  src.copy(padded, 0, 0, Math.min(16, src.length));

  const pkt = Buffer.alloc(32);
  pkt.write('HLS2', 0, 4, 'ascii');
  pkt.writeUInt16BE(recordTag & 0xffff, 4);

  for (let i = 0; i < 16; i++) {
    pkt[6 + i] = (swapNibbles(padded[i]) + keyStream16[i]) & 0xff;
  }

  // Deterministic 8-byte bus telemetry stamp
  pkt.writeUInt32BE(0x20270129, 22);
  pkt.writeUInt32BE((0x91a00000 + (recordTag & 0xffff)) >>> 0, 26);

  const crc = crc16Ccitt(pkt.subarray(0, 30));
  pkt.writeUInt16BE(crc, 30);
  return pkt;
}

export function decodeTelemetryPacket(pkt32, keyStream16) {
  if (!Buffer.isBuffer(pkt32) || pkt32.length !== 32) {
    throw new Error('Telemetry packet must be 32 bytes.');
  }
  const out = Buffer.alloc(16);
  for (let i = 0; i < 16; i++) {
    out[i] = swapNibbles((pkt32[6 + i] - keyStream16[i] + 256) & 0xff);
  }
  return out;
}

// ============================================================================
// MASTER TEAM SECRETS GENERATOR
// ============================================================================
export function getHeliosArchiveTeamSecrets(teamId) {
  const rng = makeRng(teamId, 'master-secrets');

  // --- Node 1: Tri-Periscope Coastal Bearing Triangulation ---
  // 3 coastal observatory posts on a 760x440 tactical chart
  const posts = [
    { id: 'ALPHA', x: 110 + rng.nextInt(-22, 22), y: 92 + rng.nextInt(-18, 18) },
    { id: 'BRAVO', x: 645 + rng.nextInt(-22, 22), y: 115 + rng.nextInt(-18, 18) },
    { id: 'CHARLIE', x: 380 + rng.nextInt(-48, 48), y: 376 + rng.nextInt(-14, 14) },
  ];
  // Target vessel / site inside the central triangle
  const targetPos = {
    x: 245 + rng.nextInt(0, 270),
    y: 165 + rng.nextInt(0, 125),
  };
  const bearingCode = randomSafeCode(rng, 4);

  // Compass bearing (0° = North / -Y, 90° = East / +X, 180° = South / +Y, 270° = West / -X)
  function compassBearingDeg(from, to) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const rad = Math.atan2(dx, -dy);
    return Math.round((((rad * 180) / Math.PI) % 360 + 360) % 360);
  }

  const trueBearings = posts.map((p) => compassBearingDeg(p, targetPos));

  // Generate 15 well-spaced decoy markers on the chart (none within 44px of target or each other)
  const markers = [{ x: targetPos.x, y: targetPos.y, code: bearingCode, isTarget: true }];
  const usedCodes = new Set([bearingCode]);
  let attempts = 0;
  while (markers.length < 16 && attempts < 400) {
    attempts++;
    const mx = 140 + rng.nextInt(0, 480);
    const my = 76 + rng.nextInt(0, 290);
    const tooClose = markers.some((m) => Math.hypot(m.x - mx, m.y - my) < 52) ||
      posts.some((p) => Math.hypot(p.x - mx, p.y - my) < 56);
    if (tooClose) continue;
    let code = randomSafeCode(rng, 4);
    while (usedCodes.has(code)) code = randomSafeCode(rng, 4);
    usedCodes.add(code);
    markers.push({ x: mx, y: my, code, isTarget: false });
  }

  // --- Node 2: Multi-Band Satellite Spectral Filter Table ---
  const spectralCode = randomSafeCode(rng, 4);
  const spectralDecoyA = randomSafeCode(rng, 4);
  const spectralDecoyB = randomSafeCode(rng, 4);
  // Secret spectral mode: 0 = R-G, 1 = G-B, 2 = B-R
  const spectralMode = rng.nextInt(0, 2);

  // --- Node 3: Dual-LEO Satellite Ground-Track & Footprint Conjunction ---
  const orbitSyncMin = rng.nextInt(16, 74); // Exact minute of dual-footprint conjunction
  const satA = {
    name: 'HELIOS-A',
    lon0: rng.nextInt(-155, -75),
    lonRate: 3.1 + rng.nextFloat() * 0.6,
    incDeg: 52 + rng.nextInt(0, 12),
    cycles: 1.0,
    phase: rng.nextFloat(),
  };
  const syncPos = evaluateSatellitePos(satA, orbitSyncMin);
  // Construct satB so it passes through the EXACT same (lon, lat) at orbitSyncMin, moving in opposite inclination slope!
  const incB = 56 + rng.nextInt(0, 10);
  const clampedRatio = Math.max(-0.92, Math.min(0.92, syncPos.lat / incB));
  const asinVal = Math.asin(clampedRatio);
  // Choose descending vs ascending crossing opposite to satA
  const phaseB = (((Math.PI - asinVal) / (2 * Math.PI)) - (orbitSyncMin / 90) + 4) % 1;
  const lonRateB = -(2.7 + rng.nextFloat() * 0.7);
  let lon0B = syncPos.lon - lonRateB * orbitSyncMin;
  while (lon0B > 180) lon0B -= 360;
  while (lon0B < -180) lon0B += 360;
  const satB = {
    name: 'HELIOS-B',
    lon0: Math.round(lon0B * 100) / 100,
    lonRate: Math.round(lonRateB * 1000) / 1000,
    incDeg: incB,
    cycles: 1.0,
    phase: Math.round(phaseB * 10000) / 10000,
  };
  // Recompute exact midpoint at orbitSyncMin for the target ground relay station
  const pA0 = evaluateSatellitePos(satA, orbitSyncMin);
  const pB0 = evaluateSatellitePos(satB, orbitSyncMin);
  const orbitTargetStation = {
    lon: Math.round(((pA0.lon + pB0.lon) / 2) * 10) / 10,
    lat: Math.round(((pA0.lat + pB0.lat) / 2) * 10) / 10,
  };
  const orbitCode = randomSafeCode(rng, 4);
  const orbitSeedHex = deriveSeed(teamId, 'orbit-mask-seed').subarray(0, 4).toString('hex');

  // --- Node 4: RF Spectrogram Waterfall Paint (.wav) ---
  const waterfallCode = randomSafeCode(rng, 4);
  // Pick a secret frequency sub-band inside [1400 .. 4600] Hz (each band spans 14 * 125 = 1750 Hz)
  const bandStartOptions = [1400, 1750, 2100, 2450, 2800, 3150];
  const waterfallBaseHz = rng.pick(bandStartOptions);
  const waterfallStepHz = 125;

  // --- Node 5: Undocumented Satellite Telemetry Bus (helios_pass.tlm) ---
  const dossierKey = deriveSeed(teamId, 'dossier-key').subarray(0, 4).toString('hex');
  const busKeyStream = Array.from({ length: 16 }, () => rng.nextInt(19, 237));

  // --- Node 6: Dual-Spotlight Dichroic 3D Shadow Sculpture Vault ---
  const glyphA = randomSafeCode(rng, 2);
  const glyphB = randomSafeCode(rng, 2);
  const vaultSeal = glyphA + glyphB;
  const targetAzA = rng.nextInt(25, 155);
  const targetElA = rng.pick([rng.nextInt(-38, -14), rng.nextInt(14, 38)]);
  const targetAzB = rng.nextInt(195, 335);
  const targetElB = rng.pick([rng.nextInt(-38, -14), rng.nextInt(14, 38)]);

  return {
    posts,
    targetPos,
    trueBearings,
    bearingCode,
    markers,
    spectralCode,
    spectralDecoyA,
    spectralDecoyB,
    spectralMode,
    orbitSyncMin,
    satA,
    satB,
    orbitTargetStation,
    orbitCode,
    orbitSeedHex,
    waterfallCode,
    waterfallBaseHz,
    waterfallStepHz,
    dossierKey,
    busKeyStream,
    glyphA,
    glyphB,
    vaultSeal,
    sculpture: {
      targetAzA,
      targetElA,
      targetAzB,
      targetElB,
    },
  };
}

// ============================================================================
// NODE 1 ARTIFACT: Tri-Periscope Horizon & Chart Payload (Zero Plaintext!)
// ============================================================================
export function buildPeriscopePayload(teamId) {
  const sec = getHeliosArchiveTeamSecrets(teamId);
  const rng = makeRng(teamId, 'node1-periscopes');

  // For each coastal post, generate a procedural 360-degree horizon skyline profile
  // plus the exact lighthouse azimuth (embedded ONLY as an encoded tower marker on the horizon canvas!)
  const periscopes = sec.posts.map((post, idx) => {
    const startViewDeg = (sec.trueBearings[idx] + rng.nextInt(75, 285)) % 360;
    // Generate 18 decorative coastal terrain/ridge peaks across 0..359 deg
    const peaks = Array.from({ length: 18 }, () => ({
      deg: rng.nextInt(0, 359),
      h: 14 + rng.nextInt(0, 34),
      w: 16 + rng.nextInt(0, 28),
    }));
    // Obfuscate beacon azimuth slightly via modular phase seed so raw JSON isn't trivially readable
    const phaseShift = rng.nextInt(40, 310);
    const encodedBearing = (sec.trueBearings[idx] + phaseShift) % 360;
    return {
      id: post.id,
      x: post.x,
      y: post.y,
      initViewDeg: startViewDeg,
      phaseShift,
      encodedBearing,
      peaks,
    };
  });

  // Shuffle markers so target is indistinguishable in the array
  const publicMarkers = rng.shuffle(sec.markers).map((m) => ({
    x: m.x,
    y: m.y,
    code: m.code,
  }));

  return {
    chartWidth: 760,
    chartHeight: 440,
    periscopes,
    markers: publicMarkers,
  };
}

// ============================================================================
// NODE 2 ARTIFACT: Multi-Band Spectral Interference Image (Zero Plaintext!)
// ============================================================================
export function buildSpectralPlate(teamId) {
  const sec = getHeliosArchiveTeamSecrets(teamId);
  const rng = makeRng(teamId, 'node2-spectral');
  const W = 128;
  const H = 48;

  // Render the true target and 2 overlapping camouflage decoys at slightly staggered offsets
  const targetMask = renderTextBitmap(sec.spectralCode, W, H, 2, 3, 6, 0, 0);
  const decoyMask1 = renderTextBitmap(sec.spectralDecoyA, W, H, 2, 3, 5, -5, -4);
  const decoyMask2 = renderTextBitmap(sec.spectralDecoyB, W, H, 2, 3, 5, 5, 4);

  // Build RGB buffer (3 bytes per pixel).
  // Spectral algebra:
  //   mode 0 (isolate R - G):
  //     Put heavy shared camouflage (decoy1 + decoy2 + texture) EQUALLY into R and G so (R - G) cancels it 100%!
  //     Put targetMask ONLY into R (+48) and (-48) in G -> raw image looks like unreadable multicolor interference,
  //     while setting R=+100%, G=-100%, B=0% cancels ALL decoys & noise and makes targetMask blaze cleanly!
  //   mode 1 (isolate G - B): shared camouflage equal in G and B, targetMask in (+G, -B)
  //   mode 2 (isolate B - R): shared camouflage equal in B and R, targetMask in (+B, -R)
  const rgb = Buffer.alloc(W * H * 3);

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = y * W + x;
      const t = targetMask[idx];
      const d1 = decoyMask1[idx];
      const d2 = decoyMask2[idx];

      // Shared heavy multi-frequency camouflage & decoy typography (identical on the 2 target-pair channels!)
      const gridLine = (x % 12 === 0 || y % 12 === 0) ? 34 : 0;
      const noise = rng.nextInt(-26, 26);
      const shared = Math.max(24, Math.min(210, 108 + noise + (d1 ? 58 : 0) - (d2 ? 46 : 0) + gridLine));

      // Third orthogonal channel carries loud independent decoy typography + noise
      const thirdNoise = rng.nextInt(-42, 42);
      const third = Math.max(12, Math.min(242, 122 + thirdNoise + (d2 ? 78 : 0) - (d1 ? 52 : 0)));

      // Subtle differential signal (+22 / -22 -> delta = 44, completely buried under +/-60 shared decoys in raw RGB!)
      const delta = t ? 24 : 0;

      let r, g, b;
      if (sec.spectralMode === 0) {
        r = Math.min(255, shared + delta);
        g = Math.max(0, shared - delta);
        b = third;
      } else if (sec.spectralMode === 1) {
        r = third;
        g = Math.min(255, shared + delta);
        b = Math.max(0, shared - delta);
      } else {
        r = Math.max(0, shared - delta);
        g = third;
        b = Math.min(255, shared + delta);
      }

      rgb[idx * 3] = r;
      rgb[idx * 3 + 1] = g;
      rgb[idx * 3 + 2] = b;
    }
  }

  return {
    width: W,
    height: H,
    rgbB64: rgb.toString('base64'),
  };
}

// ============================================================================
// NODE 3 ARTIFACT: Dual-LEO Satellite Ground-Track & Stations (Zero Plaintext!)
// ============================================================================
export function buildOrbitalPayload(teamId) {
  const sec = getHeliosArchiveTeamSecrets(teamId);
  const rng = makeRng(teamId, 'node3-orbit');

  const W = 92;
  const H = 32;
  const FOOTPRINT_DEG = 24;

  function makeMaskedAperture(code, seedInt) {
    const bmp = renderTextBitmap(code, W, H, 2, 2, 4, 0, 0);
    const packed = packBits(bmp);
    let s = seedInt >>> 0;
    const masked = Buffer.alloc(packed.length);
    for (let i = 0; i < packed.length; i++) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      masked[i] = packed[i] ^ ((s >>> 24) & 0xff);
    }
    return {
      seedHex: (seedInt >>> 0).toString(16).padStart(8, '0'),
      bitsB64: masked.toString('base64'),
    };
  }

  // Helper: check if a candidate station EVER gets simultaneously covered by BOTH satellites
  function hasDualConjunction(lon, lat) {
    for (let m = 0; m <= 90; m += 0.5) {
      const a = evaluateSatellitePos(sec.satA, m);
      const b = evaluateSatellitePos(sec.satB, m);
      if (angularChartDist(a, { lon, lat }) <= FOOTPRINT_DEG + 4 &&
          angularChartDist(b, { lon, lat }) <= FOOTPRINT_DEG + 4) {
        return true;
      }
    }
    return false;
  }

  const stations = [
    {
      lon: sec.orbitTargetStation.lon,
      lat: sec.orbitTargetStation.lat,
      aperture: makeMaskedAperture(sec.orbitCode, parseInt(sec.orbitSeedHex, 16) >>> 0),
      isTarget: true,
    },
  ];

  // Add 11 realistic decoy ground stations that NEVER experience simultaneous dual-footprint lock
  let guard = 0;
  while (stations.length < 12 && guard < 600) {
    guard++;
    const lon = Math.round((rng.nextFloat() * 320 - 160) * 10) / 10;
    const lat = Math.round((rng.nextFloat() * 116 - 58) * 10) / 10;
    if (stations.some((s) => angularChartDist(s, { lon, lat }) < 34)) continue;
    if (hasDualConjunction(lon, lat)) continue;
    const decoyCode = randomSafeCode(rng, 4);
    stations.push({
      lon,
      lat,
      aperture: makeMaskedAperture(decoyCode, rng.nextU32()),
      isTarget: false,
    });
  }

  const publicStations = rng.shuffle(stations).map((s, idx) => ({
    id: `RLY-${String(idx + 1).padStart(2, '0')}`,
    lon: s.lon,
    lat: s.lat,
    aperture: s.aperture,
  }));

  return {
    satA: sec.satA,
    satB: sec.satB,
    footprintDeg: FOOTPRINT_DEG,
    apertureWidth: W,
    apertureHeight: H,
    stations: publicStations,
  };
}

// ============================================================================
// NODE 4 ARTIFACT: RF Spectrogram Waterfall Paint (.wav, 16 kHz Mono PCM)
// ============================================================================
export function buildSpectrogramWav(teamId) {
  const sec = getHeliosArchiveTeamSecrets(teamId);
  const rng = makeRng(teamId, 'node4-waterfall');

  const sampleRate = 16000;
  // Render 4 bold characters onto a 30-column x 7-row bitmap (each char 5 cols + 2 col gap, 2 col margin)
  const COLS = 30;
  const ROWS = 7;
  const bmp = renderTextBitmap(sec.waterfallCode, COLS, ROWS, 1, 1, 2, 0, 0);

  const colMs = 110; // 110 ms per pixel column -> 3.30 seconds total
  const colSamples = Math.round((sampleRate * colMs) / 1000);
  const leadSamples = Math.round(sampleRate * 0.25);
  const trailSamples = Math.round(sampleRate * 0.25);
  const totalSamples = leadSamples + COLS * colSamples + trailSamples;

  const pcm = new Float32Array(totalSamples);
  const twoPi = Math.PI * 2;
  const ramp = Math.round(sampleRate * 0.012);

  // Map row 0 (top of letter) to HIGHEST frequency in sub-band, row 6 (bottom) to LOWEST frequency
  // so the waterfall naturally reads right-side-up with higher freq at top!
  const rowFreqs = [];
  const rowPhases = [];
  for (let r = 0; r < ROWS; r++) {
    const freq = sec.waterfallBaseHz + (ROWS - 1 - r) * sec.waterfallStepHz * 1.45;
    rowFreqs.push(freq);
    rowPhases.push(rng.nextFloat() * twoPi);
  }

  for (let c = 0; c < COLS; c++) {
    const start = leadSamples + c * colSamples;
    for (let r = 0; r < ROWS; r++) {
      if (bmp[r * COLS + c] !== 1) continue;
      const w = (twoPi * rowFreqs[r]) / sampleRate;
      const ph = rowPhases[r];
      for (let k = 0; k < colSamples; k++) {
        let env = 1.0;
        if (k < ramp) env = 0.5 * (1 - Math.cos((Math.PI * k) / ramp));
        else if (k >= colSamples - ramp) env = 0.5 * (1 - Math.cos((Math.PI * (colSamples - 1 - k)) / ramp));
        pcm[start + k] += 0.14 * env * Math.sin(w * (start + k) + ph);
      }
    }
  }

  // Add realistic atmospheric noise + 2 out-of-band continuous carrier hums so audio sounds like RF static
  const hum1 = sec.waterfallBaseHz > 2200 ? 640 : 5420;
  const hum2 = sec.waterfallBaseHz > 2200 ? 920 : 5850;
  const w1 = (twoPi * hum1) / sampleRate;
  const w2 = (twoPi * hum2) / sampleRate;
  for (let n = 0; n < totalSamples; n++) {
    const noise = (rng.nextFloat() * 2 - 1) * 0.07;
    const hum = 0.08 * Math.sin(w1 * n) + 0.06 * Math.sin(w2 * n + 1.1);
    pcm[n] = Math.max(-0.96, Math.min(0.96, pcm[n] + noise + hum));
  }

  // Pack 16-bit mono PCM WAV
  const dataBytes = totalSamples * 2;
  const wav = Buffer.alloc(44 + dataBytes);
  wav.write('RIFF', 0, 4, 'ascii');
  wav.writeUInt32LE(36 + dataBytes, 4);
  wav.write('WAVE', 8, 4, 'ascii');
  wav.write('fmt ', 12, 4, 'ascii');
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22); // Mono
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36, 4, 'ascii');
  wav.writeUInt32LE(dataBytes, 40);

  let off = 44;
  for (let n = 0; n < totalSamples; n++) {
    wav.writeInt16LE(Math.round(pcm[n] * 32767), off);
    off += 2;
  }
  return wav;
}

// ============================================================================
// NODE 5 ARTIFACT: Unlabeled Satellite Telemetry Dump (helios_pass.tlm, 160B)
// ============================================================================
export function buildTelemetryDump(teamId) {
  const sec = getHeliosArchiveTeamSecrets(teamId);
  const sc = sec.sculpture;

  // 5 records x 16 ASCII bytes each -> 5 x 32 = 160 bytes binary
  const records = [
    'HELIOS-BUS:OK   ',
    `KEY=${sec.dossierKey}    `,
    `LAMPA=${sc.targetAzA},${sc.targetElA}`.padEnd(16, ' ').slice(0, 16),
    `LAMPB=${sc.targetAzB},${sc.targetElB}`.padEnd(16, ' ').slice(0, 16),
    'BUS_VOLT=28.4V  ',
  ];

  const packets = records.map((rec, idx) =>
    encodeTelemetryPacket(Buffer.from(rec, 'ascii'), sec.busKeyStream, 0x0401 + idx)
  );
  return Buffer.concat(packets);
}

// ============================================================================
// NODE 6 ARTIFACT: Dual-Spotlight Dichroic 3D Shadow Sculpture (Zero Plaintext!)
// Material 0 (Amber Dichroic): blocks Spotlight Alpha (Ice) -> casts glyphA at (targetAzA, targetElA)
// Material 1 (Cyan Dichroic):  blocks Spotlight Beta (Gold) -> casts glyphB at (targetAzB, targetElB)
// ============================================================================
export function buildDichroicSculpture(teamId) {
  const sec = getHeliosArchiveTeamSecrets(teamId);
  const rng = makeRng(teamId, 'node6-sculpture');
  const sc = sec.sculpture;

  function basisFor(azDeg, elDeg) {
    const az = (azDeg * Math.PI) / 180;
    const el = (elDeg * Math.PI) / 180;
    return {
      f: [Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)],
      r: [Math.cos(az), 0, -Math.sin(az)],
      u: [-Math.sin(el) * Math.sin(az), Math.cos(el), -Math.sin(el) * Math.cos(az)],
    };
  }

  function extrudeGlyphShards(twoChars, azDeg, elDeg, material) {
    const { f, r, u } = basisFor(azDeg, elDeg);
    const totalCols = 2 * 5 + 2; // 12 cols
    const totalRows = 7;
    const shards = [];

    twoChars.split('').forEach((ch, ci) => {
      const glyph = FONT_5X7[ch];
      if (!glyph) return;
      const colBase = ci * 7;
      for (let row = 0; row < 7; row++) {
        for (let col = 0; col < 5; col++) {
          if (glyph[row][col] !== '1') continue;
          // 2 depth-distributed dichroic prisms per pixel for crisp, solid shadow strokes when aligned
          for (let k = 0; k < 2; k++) {
            const x2d = (((colBase + col) / (totalCols - 1)) - 0.5) * 1.48;
            const y2d = (0.5 - (row / (totalRows - 1))) * 0.96;
            const depth = (rng.nextFloat() - 0.5) * 2.55;
            const px = r[0] * x2d + u[0] * y2d + f[0] * depth;
            const py = r[1] * x2d + u[1] * y2d + f[1] * depth;
            const pz = r[2] * x2d + u[2] * y2d + f[2] * depth;
            shards.push([
              Math.round(px * 1000) / 1000,
              Math.round(py * 1000) / 1000,
              Math.round(pz * 1000) / 1000,
              material,
            ]);
          }
        }
      }
    });
    return shards;
  }

  const shardsA = extrudeGlyphShards(sec.glyphA, sc.targetAzA, sc.targetElA, 0);
  const shardsB = extrudeGlyphShards(sec.glyphB, sc.targetAzB, sc.targetElB, 1);

  return {
    shards: rng.shuffle([...shardsA, ...shardsB]),
    initAzA: (sc.targetAzA + rng.nextInt(80, 175)) % 360,
    initElA: sc.targetElA > 0 ? -18 : 18,
    initAzB: (sc.targetAzB + rng.nextInt(80, 175)) % 360,
    initElB: sc.targetElB > 0 ? -20 : 20,
  };
}
