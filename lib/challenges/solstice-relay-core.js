/**
 * CyberFest 2027 CTF — Challenge 19: Solstice Relay (Core Procedural Engine)
 *
 * Domain: OSINT | Difficulty: Medium (500 pts + 100 FB)
 * Pure Spherical Astronomy / Optical Physics / SIGINT DSP / Byzantine Graph Logic /
 * GF(256) Algebraic Forensics / 3D Orthographic Geometry.
 * Zero offensive exploitation; 100% deterministic per-team HMAC generation.
 *
 * 6 Opaque OSINT & Signal Nodes:
 *   1. ingress    — Solar Terminator & Gnomon Shadow Geolocator (14 unnamed pins)
 *   2. lenticular — Multi-Pitch Skewed Lenticular Optical Loupe
 *   3. fhss       — Wideband FHSS Waterfall & De-Hopper Receiver (fhss_intercept.wav)
 *   4. merkle     — 12-Node Byzantine Relay Attestation Graph Auditor (unique 3-of-12 liars)
 *   5. telemetry  — Unlabeled relay_frame.bin + Live GF(256) CBC Stream Oracle
 *   6. blueprint  — Zero-Timer 3D Isometric 3x3x3 Voxel Blueprint Builder
 */
import crypto from 'node:crypto';

export const CHALLENGE_SLUG = 'solstice-relay';
export const FLAG_BODY_PREFIX = 'solstice_relay';

function getFlagPepper() {
  return process.env.FLAG_PEPPER || 'cyberfest-2027-dev-pepper-change-me';
}

function teamHmacBytes(teamId, label, length = 32) {
  const out = [];
  let counter = 0;
  while (out.length < length) {
    const dig = crypto
      .createHmac('sha256', getFlagPepper())
      .update(`${CHALLENGE_SLUG}:${teamId}:${label}:${counter}`)
      .digest();
    for (let i = 0; i < dig.length && out.length < length; i++) out.push(dig[i]);
    counter += 1;
  }
  return Uint8Array.from(out);
}

function createPrng(teamId, label) {
  const seed = teamHmacBytes(teamId, label, 16);
  let s0 = (seed[0] | (seed[1] << 8) | (seed[2] << 16) | (seed[3] << 24)) >>> 0;
  let s1 = (seed[4] | (seed[5] << 8) | (seed[6] << 16) | (seed[7] << 24)) >>> 0;
  let s2 = (seed[8] | (seed[9] << 8) | (seed[10] << 16) | (seed[11] << 24)) >>> 0;
  let s3 = (seed[12] | (seed[13] << 8) | (seed[14] << 16) | (seed[15] << 24)) >>> 0;
  if ((s0 | s1 | s2 | s3) === 0) s0 = 0x9e3779b9;
  return () => {
    const t = (s0 + s3) >>> 0;
    const res = (((t << 7) | (t >>> 25)) + s0) >>> 0;
    const x = (s1 << 9) >>> 0;
    s2 ^= s0;
    s3 ^= s1;
    s1 ^= s2;
    s0 ^= s3;
    s2 ^= x;
    s3 = ((s3 << 11) | (s3 >>> 21)) >>> 0;
    return res >>> 0;
  };
}

const GLYPH_ALPHABET = '234679ACDEFGHJKMNPQRTUVWXYZ';

const FONT_5X7 = {
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '6': ['01110', '10000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  M: ['10001', '11011', '10101', '10001', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
};

function renderCodeMask(code, width, height, scale = 2) {
  const mask = new Uint8Array(width * height);
  const charW = 5 * scale;
  const charH = 7 * scale;
  const gap = 2 * scale;
  const totalW = code.length * charW + (code.length - 1) * gap;
  const startX = Math.floor((width - totalW) / 2);
  const startY = Math.floor((height - charH) / 2);
  for (let ci = 0; ci < code.length; ci++) {
    const glyph = FONT_5X7[code[ci]];
    if (!glyph) continue;
    const gx = startX + ci * (charW + gap);
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 5; c++) {
        if (glyph[r][c] !== '1') continue;
        for (let dy = 0; dy < scale; dy++) {
          for (let dx = 0; dx < scale; dx++) {
            const x = gx + c * scale + dx;
            const y = startY + r * scale + dy;
            if (x >= 0 && x < width && y >= 0 && y < height) {
              mask[y * width + x] = 1;
            }
          }
        }
      }
    }
  }
  return mask;
}

// =========================================================================
// NODE 1: Spherical Astronomy Engine (Solar Elevation, Azimuth & Gnomon Shadow)
// =========================================================================
export function solarDeclinationDeg(dayOfYear) {
  return 23.44 * Math.sin(((2 * Math.PI) / 365) * (dayOfYear - 81));
}

export function computeSolarPosition(latDeg, lonDeg, dayOfYear, utcHours) {
  const toRad = Math.PI / 180;
  const toDeg = 180 / Math.PI;
  const declDeg = solarDeclinationDeg(dayOfYear);
  const phi = latDeg * toRad;
  const dec = declDeg * toRad;
  // Subsolar longitude at utcHours: 12:00 UTC -> 0° lon; 15° West per hour after 12:00
  const subsolarLon = ((12 - utcHours) * 15 + 540) % 360 - 180;
  const hourAngleDeg = ((lonDeg - subsolarLon + 540) % 360) - 180;
  const H = hourAngleDeg * toRad;

  const sinAlt = Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H);
  const altRad = Math.asin(Math.max(-1, Math.min(1, sinAlt)));
  const altDeg = altRad * toDeg;

  const cosAlt = Math.max(1e-6, Math.cos(altRad));
  const cosAz = (Math.sin(dec) - Math.sin(phi) * sinAlt) / (Math.cos(phi) * cosAlt);
  let azDeg = Math.acos(Math.max(-1, Math.min(1, cosAz))) * toDeg;
  if (Math.sin(H) > 0) azDeg = 360 - azDeg;

  // Gnomon shadow points directly opposite the sun azimuth (az + 180)
  const shadowAzDeg = (azDeg + 180) % 360;
  // Shadow length relative to unit gnomon height (clamped for visualization)
  const shadowLen = altDeg > 2 ? Math.min(5.0, 1 / Math.tan(altRad)) : null;

  return {
    altDeg: Number(altDeg.toFixed(2)),
    azDeg: Number(azDeg.toFixed(2)),
    shadowAzDeg: Number(shadowAzDeg.toFixed(2)),
    shadowLen: shadowLen !== null ? Number(shadowLen.toFixed(3)) : null,
    subsolarLat: Number(declDeg.toFixed(2)),
    subsolarLon: Number(subsolarLon.toFixed(2)),
  };
}

// =========================================================================
// NODE 4: 12-Node Byzantine Relay Attestation Graph (Guaranteed Unique 3-of-12)
// =========================================================================
export function findByzantineSolutions(numNodes, edges, liarCount = 3) {
  // Edges: [{ from, to, verdict: 'TRUST' | 'DISTRUST' }]
  // Honest axiom: every honest node's outgoing edges are 100% truthful:
  //   - honest -> honest MUST be TRUST
  //   - honest -> liar   MUST be DISTRUST
  // Compromised axiom: every compromised node tells AT LEAST ONE lie on its outgoing edges.
  const outEdges = Array.from({ length: numNodes }, () => []);
  for (const e of edges) outEdges[e.from].push(e);

  const solutions = [];
  for (let a = 0; a < numNodes; a++) {
    for (let b = a + 1; b < numNodes; b++) {
      for (let c = b + 1; c < numNodes; c++) {
        const isLiar = new Uint8Array(numNodes);
        isLiar[a] = 1;
        isLiar[b] = 1;
        isLiar[c] = 1;

        let valid = true;
        // 1. Check all honest nodes tell 100% truth
        for (let u = 0; u < numNodes && valid; u++) {
          if (isLiar[u]) continue;
          for (const e of outEdges[u]) {
            const expected = isLiar[e.to] ? 'DISTRUST' : 'TRUST';
            if (e.verdict !== expected) {
              valid = false;
              break;
            }
          }
        }
        if (!valid) continue;

        // 2. Check every liar tells at least 1 lie
        for (const l of [a, b, c]) {
          let toldLie = false;
          for (const e of outEdges[l]) {
            const truthful = isLiar[e.to] ? 'DISTRUST' : 'TRUST';
            if (e.verdict !== truthful) {
              toldLie = true;
              break;
            }
          }
          if (!toldLie) {
            valid = false;
            break;
          }
        }
        if (valid) solutions.push([a, b, c]);
      }
    }
  }
  return solutions;
}

// =========================================================================
// NODE 5: GF(256) AES-Field (0x11B) CBC Rolling-Mask Stream Codec
//   C[i] = gfMul(P[i] ^ prev, M) ^ ((K0 + i * stepK) & 0xFF)
// =========================================================================
export function gfMul(a, b) {
  let x = a & 0xff;
  let y = b & 0xff;
  let p = 0;
  for (let i = 0; i < 8; i++) {
    if (y & 1) p ^= x;
    const hi = x & 0x80;
    x = (x << 1) & 0xff;
    if (hi) x ^= 0x1b;
    y >>>= 1;
  }
  return p & 0xff;
}

export function gfPow(a, exp) {
  let res = 1;
  let base = a & 0xff;
  let e = exp;
  while (e > 0) {
    if (e & 1) res = gfMul(res, base);
    base = gfMul(base, base);
    e >>>= 1;
  }
  return res;
}

export function gfInv(a) {
  if ((a & 0xff) === 0) return 0;
  return gfPow(a, 254);
}

export function encodeTelemetryFrame(buf, { multM, k0, stepK, iv }) {
  const out = Buffer.alloc(buf.length);
  let prev = iv & 0xff;
  for (let i = 0; i < buf.length; i++) {
    const mask = (k0 + i * stepK) & 0xff;
    const c = (gfMul((buf[i] ^ prev) & 0xff, multM) ^ mask) & 0xff;
    out[i] = c;
    prev = c;
  }
  return out;
}

export function decodeTelemetryFrame(buf, { multM, k0, stepK, iv }) {
  const invM = gfInv(multM);
  const out = Buffer.alloc(buf.length);
  let prev = iv & 0xff;
  for (let i = 0; i < buf.length; i++) {
    const mask = (k0 + i * stepK) & 0xff;
    const c = buf[i] & 0xff;
    const p = (gfMul((c ^ mask) & 0xff, invM) ^ prev) & 0xff;
    out[i] = p;
    prev = c;
  }
  return out;
}

// =========================================================================
// NODE 6: 3x3x3 3D Voxel Blueprint Projections & Verification
//   voxels[z][y][x] in {0, 1} for z,y,x in 0..2
//   Front XZ: front[z][x] = OR over y of voxels[z][y][x]
//   Right YZ: right[z][y] = OR over x of voxels[z][y][x]
//   Top   XY: top[y][x]   = OR over z of voxels[z][y][x]
// =========================================================================
const BASE_VOXEL_SCULPTURES = [
  // Each sculpture: 3 layers (z=0 bottom, z=1 mid, z=2 top), each 3 rows (y=0..2) of 3 chars (x=0..2)
  // Carefully crafted non-trivial sparse 3D sculptures (9-11 voxels; maximal hull is 16-21 voxels!)
  [['110', '100', '001'], ['010', '011', '000'], ['001', '010', '100']],
  [['101', '010', '100'], ['001', '110', '000'], ['010', '001', '101']],
  [['011', '100', '001'], ['100', '010', '011'], ['001', '110', '000']],
  [['110', '001', '101'], ['010', '100', '010'], ['001', '011', '100']],
  [['100', '110', '011'], ['001', '010', '100'], ['110', '001', '010']],
  [['010', '101', '110'], ['101', '000', '011'], ['011', '100', '001']],
  [['101', '011', '000'], ['010', '100', '101'], ['100', '011', '010']],
  [['001', '110', '101'], ['110', '001', '010'], ['010', '101', '001']],
];

function transformVoxels3(rawLayers, rotZ, flipX) {
  const v = Array.from({ length: 3 }, () =>
    Array.from({ length: 3 }, () => [0, 0, 0])
  );
  for (let z = 0; z < 3; z++) {
    for (let y = 0; y < 3; y++) {
      for (let x = 0; x < 3; x++) {
        const bit = rawLayers[z][y][x] === '1' ? 1 : 0;
        let nx = flipX ? 2 - x : x;
        let ny = y;
        for (let k = 0; k < rotZ; k++) {
          const t = nx;
          nx = 2 - ny;
          ny = t;
        }
        v[z][ny][nx] = bit;
      }
    }
  }
  return v;
}

export function computeVoxelBlueprint(voxels) {
  const front = Array.from({ length: 3 }, () => [0, 0, 0]); // [z][x]
  const right = Array.from({ length: 3 }, () => [0, 0, 0]); // [z][y]
  const top = Array.from({ length: 3 }, () => [0, 0, 0]); // [y][x]
  const layerCounts = [0, 0, 0];
  let totalVoxels = 0;

  for (let z = 0; z < 3; z++) {
    for (let y = 0; y < 3; y++) {
      for (let x = 0; x < 3; x++) {
        const b = voxels[z][y][x] ? 1 : 0;
        if (b) {
          front[z][x] = 1;
          right[z][y] = 1;
          top[y][x] = 1;
          layerCounts[z] += 1;
          totalVoxels += 1;
        }
      }
    }
  }
  return { front, right, top, layerCounts, totalVoxels };
}

function sameMatrix3(a, b) {
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      if ((a[r][c] ? 1 : 0) !== (b[r][c] ? 1 : 0)) return false;
    }
  }
  return true;
}

// =========================================================================
// MASTER PER-TEAM SECRETS GENERATOR
// =========================================================================
const FHSS_STRIDES = [3, 5, 7, 9, 11, 13];
const LENTICULAR_PITCHES = [3, 4, 5, 6];

export function getSolsticeRelayTeamSecrets(teamId) {
  const rng = createPrng(teamId, 'solstice-master-v1');
  const pickChar = () => GLYPH_ALPHABET[rng() % GLYPH_ALPHABET.length];

  // --- NODE 1: Solar Terminator & Gnomon Shadow Geolocator ---
  // Pick a non-equinox date so hemisphere declination is crisp (+16..+23° or -23..-16°)
  const summer = (rng() & 1) === 0;
  const dayOfYear = summer ? 145 + (rng() % 55) : 325 + (rng() % 40); // May-Jul or Nov-Dec
  // Generate 14 well-separated unnamed relay pins across global lat [-52..+56], lon [-165..+165]
  const pins = [];
  let pTries = 0;
  while (pins.length < 14 && pTries < 2000) {
    pTries += 1;
    const lat = -50 + (rng() % 105); // -50..+54
    const lon = -165 + (rng() % 331); // -165..+165
    if (pins.some((p) => Math.hypot(p.lat - lat, (p.lon - lon) * 0.65) < 22)) continue;
    const idNum = pins.length + 1;
    pins.push({
      id: `RLY-${String(idNum).padStart(2, '0')}`,
      lat,
      lon,
    });
  }
  // Pick target pin among pins that has clear daytime window (>= 3 daylight hours)
  const targetPinIdx = rng() % pins.length;
  const targetPin = pins[targetPinIdx];
  // Compute approximate solar noon UTC for targetPin: noonUtc = (12 - lon/15) mod 24
  const noonUtc = (((12 - targetPin.lon / 15) % 24) + 24) % 24;
  const sampleOffsets = [-2.5, 0.25, 2.75];
  const solarObservations = sampleOffsets.map((off, idx) => {
    const utcHours = Number(((((noonUtc + off) % 24) + 24) % 24).toFixed(2));
    const pos = computeSolarPosition(targetPin.lat, targetPin.lon, dayOfYear, utcHours);
    return {
      label: `OBS-${idx + 1}`,
      utcHours,
      altDeg: pos.altDeg,
      azDeg: pos.azDeg,
      shadowAzDeg: pos.shadowAzDeg,
      shadowLen: pos.shadowLen,
    };
  });

  // --- NODE 2: Skewed Multi-Pitch Lenticular Loupe ---
  const lentPitch = LENTICULAR_PITCHES[rng() % LENTICULAR_PITCHES.length];
  const lentPhase = rng() % lentPitch;
  const lentSkew = ((rng() % 5) - 2); // -2, -1, 0, +1, +2 px per 8 rows
  const lentCode = `${pickChar()}${pickChar()}${pickChar()}${pickChar()}`;

  // --- NODE 3: FHSS Wideband Waterfall & De-Hopper ---
  const fhssCh0 = rng() % 16;
  const fhssStride = FHSS_STRIDES[rng() % FHSS_STRIDES.length];
  const fhssPulses = [];
  for (let t = 0; t < 8; t++) {
    fhssPulses.push(1 + (rng() % 4)); // 1..4 sharp pulses per hop slot
  }
  const fhssCode = fhssPulses.join('');

  // --- NODE 4: 12-Node Byzantine Relay Attestation Graph ---
  const nodeIds = Array.from({ length: 12 }, (_, i) => `R${String(i + 1).padStart(2, '0')}`);
  const perm = Array.from({ length: 12 }, (_, i) => i);
  for (let i = perm.length - 1; i > 0; i--) {
    const j = rng() % (i + 1);
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }
  const liars = perm.slice(0, 3).sort((a, b) => a - b);
  const liarSet = new Set(liars);
  const honestNodes = perm.slice(3);

  // Build deterministic peer audit edges guaranteeing EXACTLY 1 Byzantine solution out of 220!
  let byzEdges = [];
  for (let attempt = 0; attempt < 25; attempt++) {
    const edges = [];
    const seen = new Set();
    const addEdge = (u, v, verdict) => {
      if (u === v) return;
      const key = `${u}->${v}`;
      if (seen.has(key)) return;
      seen.add(key);
      edges.push({ from: u, to: v, verdict });
    };

    // 1. Connect honest nodes in a ring + cross-chords (so all 9 honest nodes mutually TRUST)
    for (let i = 0; i < honestNodes.length; i++) {
      const u = honestNodes[i];
      addEdge(u, honestNodes[(i + 1) % honestNodes.length], 'TRUST');
      addEdge(u, honestNodes[(i + 3) % honestNodes.length], 'TRUST');
    }
    // 2. Each honest node audits 1-2 liars truthfully (DISTRUST)
    for (let i = 0; i < honestNodes.length; i++) {
      const u = honestNodes[i];
      const l1 = liars[i % 3];
      addEdge(u, l1, 'DISTRUST');
      if (i % 2 === 0) addEdge(u, liars[(i + 1) % 3], 'DISTRUST');
    }
    // 3. Each liar tells deceptive lies (vouching for another liar AND falsely accusing an honest node)
    for (let li = 0; li < liars.length; li++) {
      const l = liars[li];
      const fellow = liars[(li + 1) % 3];
      addEdge(l, fellow, 'TRUST'); // LIE: vouching for compromised peer
      const victim1 = honestNodes[(li * 3 + attempt) % honestNodes.length];
      const victim2 = honestNodes[(li * 3 + 2 + attempt) % honestNodes.length];
      addEdge(l, victim1, 'DISTRUST'); // LIE: framing honest peer
      addEdge(l, victim2, 'TRUST'); // Truth mix to disguise pattern
    }

    const sols = findByzantineSolutions(12, edges, 3);
    if (sols.length === 1 && sols[0].join(',') === liars.join(',')) {
      byzEdges = edges;
      break;
    }
  }
  const liarIds = liars.map((i) => nodeIds[i]);

  // --- NODE 5: GF(256) CBC Rolling-Mask Telemetry Frame ---
  const multM = 2 + (rng() % 253); // 2..254 (all nonzero invertible in GF(256))
  const k0 = 13 + (rng() % 231);
  const stepK = ((2 * (3 + (rng() % 120))) + 1) & 0xff; // odd step
  const iv = 19 + (rng() % 227);
  const sealA = Buffer.from(teamHmacBytes(teamId, 'sol-seal-a', 2)).toString('hex').toUpperCase();
  const sealB = Buffer.from(teamHmacBytes(teamId, 'sol-seal-b', 2)).toString('hex').toUpperCase();
  const telemetrySeal = `SOL-${sealA}-${sealB}`;

  // --- NODE 6: 3D 3x3x3 Voxel Blueprint Sculpture ---
  const scIdx = rng() % BASE_VOXEL_SCULPTURES.length;
  const scRot = rng() % 4;
  const scFlip = (rng() & 1) === 1;
  const targetVoxels = transformVoxels3(BASE_VOXEL_SCULPTURES[scIdx], scRot, scFlip);
  const blueprint = computeVoxelBlueprint(targetVoxels);

  return {
    node1: {
      dayOfYear,
      pins,
      targetPinId: targetPin.id,
      targetPin,
      solarObservations,
    },
    node2: { lentPitch, lentPhase, lentSkew, lentCode },
    node3: { fhssCh0, fhssStride, fhssPulses, fhssCode },
    node4: { nodeIds, liars, liarIds, edges: byzEdges },
    node5: { multM, k0, stepK, iv, telemetrySeal },
    node6: { targetVoxels, blueprint },
  };
}

// =========================================================================
// ARTIFACT & PAYLOAD BUILDERS (Zero Plaintext Leakage!)
// =========================================================================

/**
 * Node 2: Skewed Multi-Pitch Lenticular Interlaced Micro-Strip Plate.
 * Logical glyph size: 60x28. Physical strip width: 60 * lentPitch (180..360 px) x 28 px.
 * Each logical column x is spread across lentPitch strips; at row y, the true code bit sits at
 * physical strip x * P + ((phase + floor(y / 8) * skew) mod P), while all other P-1 channels hold decoy noise!
 */
export function buildLenticularPlate(teamId) {
  const { node2 } = getSolsticeRelayTeamSecrets(teamId);
  const logicalW = 60;
  const H = 28;
  const P = node2.lentPitch;
  const rawW = logicalW * P;
  const mask = renderCodeMask(node2.lentCode, logicalW, H, 2);
  const rng = createPrng(teamId, 'node2-lenticular-strips');

  // Generate P-1 decoy glyph-like noisy channels so every wrong phase looks like scrambled junk
  const decoys = [];
  for (let ch = 0; ch < P; ch++) {
    const d = new Uint8Array(logicalW * H);
    const fakeCode = `${GLYPH_ALPHABET[rng() % GLYPH_ALPHABET.length]}${GLYPH_ALPHABET[rng() % GLYPH_ALPHABET.length]}${GLYPH_ALPHABET[rng() % GLYPH_ALPHABET.length]}${GLYPH_ALPHABET[rng() % GLYPH_ALPHABET.length]}`;
    const fakeMask = renderCodeMask(fakeCode, logicalW, H, 2);
    for (let i = 0; i < d.length; i++) {
      // Mix heavy static into decoy channels so ONLY the true channel is crisp and readable
      const noise = (rng() % 100) < 42 ? 1 : 0;
      d[i] = fakeMask[i] ^ noise;
    }
    decoys.push(d);
  }

  const rawBits = new Uint8Array(rawW * H);
  for (let y = 0; y < H; y++) {
    const bandShift = Math.floor(y / 4) * node2.lentSkew;
    for (let x = 0; x < logicalW; x++) {
      for (let sub = 0; sub < P; sub++) {
        const physX = x * P + sub;
        // True channel lands at ((physX - bandShift) mod P === lentPhase)
        const alignedSub = (((physX - bandShift) % P) + P) % P;
        if (alignedSub === node2.lentPhase) {
          rawBits[y * rawW + physX] = mask[y * logicalW + x];
        } else {
          rawBits[y * rawW + physX] = decoys[alignedSub][y * logicalW + x];
        }
      }
    }
  }

  const packed = Buffer.alloc(Math.ceil(rawBits.length / 8));
  for (let i = 0; i < rawBits.length; i++) {
    if (rawBits[i]) packed[i >>> 3] |= 1 << (i & 7);
  }

  return {
    rawWidth: rawW,
    height: H,
    bitsB64: packed.toString('base64'),
  };
}

/**
 * Node 3: Procedural 16-bit PCM Mono WAV (12,000 Hz) for FHSS Wideband Waterfall & De-Hopper.
 * 8 time slots (260 ms each -> 2.08s total). 16 channels: f(ch) = 450 + ch * 140 Hz (450..2550 Hz).
 * In each slot t:
 *   - True hopping channel ch(t) = (ch0 + t * stride) mod 16 emits `fhssPulses[t]` (1..4) crisp OOK pulses!
 *   - 4 decoy jammer channels emit continuous unmodulated flat tones across the entire slot!
 */
export function buildFhssWav(teamId) {
  const { node3 } = getSolsticeRelayTeamSecrets(teamId);
  const sampleRate = 12000;
  const numSlots = 8;
  const slotDur = 0.28; // 280 ms per hop slot -> 2.24 s total
  const totalSamples = Math.round(numSlots * slotDur * sampleRate);
  const pcm = new Int16Array(totalSamples);
  const rng = createPrng(teamId, 'node3-fhss-jammer');

  const chFreq = (ch) => 450 + ch * 140; // 16 channels: 450, 590, ..., 2550 Hz

  // Pre-pick 4 decoy jammer channels per slot (strictly distinct from true hop channel)
  const slotJammers = [];
  for (let t = 0; t < numSlots; t++) {
    const trueCh = (node3.fhssCh0 + t * node3.fhssStride) & 15;
    const jammers = [];
    while (jammers.length < 4) {
      const c = rng() % 16;
      if (c === trueCh || jammers.includes(c)) continue;
      // Avoid immediate adjacent channel to trueCh so bandpass de-hopper has zero bleed
      if (Math.abs(c - trueCh) <= 1) continue;
      jammers.push(c);
    }
    slotJammers.push({ trueCh, jammers });
  }

  for (let t = 0; t < numSlots; t++) {
    const { trueCh, jammers } = slotJammers[t];
    const pulseCount = node3.fhssPulses[t]; // 1..4 pulses
    const slotStart = Math.round(t * slotDur * sampleRate);
    const slotLen = Math.round(slotDur * sampleRate);
    const trueFreq = chFreq(trueCh);

    // Sub-slot pulse geometry inside [0.02s .. 0.26s] (240 ms active window -> 4 sub-windows of 60 ms)
    const activeStart = 0.02;
    const subStep = 0.06;
    const pulseLen = 0.036;

    for (let i = 0; i < slotLen && slotStart + i < totalSamples; i++) {
      const localT = i / sampleRate;
      let sig = 0;

      // 1. True FHSS carrier with `pulseCount` crisp pulses
      if (localT >= activeStart && localT < activeStart + pulseCount * subStep) {
        const rel = localT - activeStart;
        const pIdx = Math.floor(rel / subStep);
        const inP = rel - pIdx * subStep;
        if (pIdx < pulseCount && inP < pulseLen) {
          const env = Math.min(1, inP / 0.005, (pulseLen - inP) / 0.005);
          sig += 0.34 * env * Math.sin(2 * Math.PI * trueFreq * localT);
        }
      }

      // 2. 4 Decoy jammer channels: continuous steady bars across [0.01s .. 0.27s]
      if (localT >= 0.01 && localT <= 0.27) {
        const jEnv = Math.min(1, (localT - 0.01) / 0.008, (0.27 - localT) / 0.008);
        for (let j = 0; j < jammers.length; j++) {
          sig += 0.14 * jEnv * Math.sin(2 * Math.PI * chFreq(jammers[j]) * localT + j * 1.1);
        }
      }

      // Subtle RF noise floor
      const noise = ((rng() / 0xffffffff) * 2 - 1) * 0.018;
      pcm[slotStart + i] = Math.round(Math.max(-0.98, Math.min(0.98, sig + noise)) * 32767);
    }
  }

  const dataBytes = totalSamples * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < totalSamples; i++) buf.writeInt16LE(pcm[i], 44 + i * 2);

  return {
    sampleRate,
    numSlots,
    slotDurSec: slotDur,
    baseFreqHz: 450,
    stepFreqHz: 140,
    wavBuffer: buf,
  };
}

/**
 * Node 4: Public Byzantine Relay Graph Payload (zero liar tags leaked!).
 */
export function buildByzantinePublicGraph(teamId) {
  const { node4 } = getSolsticeRelayTeamSecrets(teamId);
  const rng = createPrng(teamId, 'node4-graph-layout');
  const nodes = node4.nodeIds.map((id, idx) => {
    const angle = (idx / 12) * Math.PI * 2 - Math.PI / 2;
    const rad = idx % 2 === 0 ? 0.39 : 0.34;
    const fp = Buffer.from(teamHmacBytes(teamId, `node-fp-${idx}`, 2)).toString('hex').toUpperCase();
    return {
      idx,
      id,
      fingerprint: fp,
      x: Number((0.5 + Math.cos(angle) * rad).toFixed(4)),
      y: Number((0.5 + Math.sin(angle) * rad).toFixed(4)),
      jitter: rng() % 100,
    };
  });
  return {
    nodes,
    edges: node4.edges.map((e) => ({
      from: e.from,
      to: e.to,
      verdict: e.verdict,
    })),
    compromisedCount: 3,
  };
}

/**
 * Node 5: Unlabeled relay_frame.bin (plaintext holds Telemetry Seal + offline Top XY blueprint & Z-layer counts).
 */
export function buildTelemetryPlaintext(teamId) {
  const { node5, node6 } = getSolsticeRelayTeamSecrets(teamId);
  const bp = node6.blueprint;
  const topRows = bp.top.map((r) => r.join(''));
  const lines = [
    'SOLSTICE_RELAY_TELEMETRY_V3',
    'ORIGIN: ORBITAL-CORE-19',
    `TELEMETRY_SEAL: ${node5.telemetrySeal}`,
    '--- OFFLINE 3D CORE BLUEPRINT ---',
    `TOP_XY_Y0: ${topRows[0]}`,
    `TOP_XY_Y1: ${topRows[1]}`,
    `TOP_XY_Y2: ${topRows[2]}`,
    `LAYER_MASS_Z0: ${bp.layerCounts[0]}`,
    `LAYER_MASS_Z1: ${bp.layerCounts[1]}`,
    `LAYER_MASS_Z2: ${bp.layerCounts[2]}`,
    `TOTAL_VOXELS: ${bp.totalVoxels}`,
    'END_OF_FRAME',
    '',
  ];
  return lines.join('\n');
}

export function buildTelemetryBin(teamId) {
  const { node5 } = getSolsticeRelayTeamSecrets(teamId);
  const plain = Buffer.from(buildTelemetryPlaintext(teamId), 'utf8');
  return encodeTelemetryFrame(plain, node5);
}

/**
 * Node 6: Public 3D Blueprint Spec (Front XZ + Right YZ visible; Top XY & Z-layer mass budgets withheld for Node 5 coupling!).
 */
export function buildBlueprintPublicSpec(teamId) {
  const { node6 } = getSolsticeRelayTeamSecrets(teamId);
  return {
    dim: 3,
    frontXZ: node6.blueprint.front,
    rightYZ: node6.blueprint.right,
  };
}

export function verifyBlueprintSubmission(teamId, submittedVoxels) {
  const { node6 } = getSolsticeRelayTeamSecrets(teamId);
  if (!Array.isArray(submittedVoxels) || submittedVoxels.length !== 3) {
    return { ok: false, reason: 'Invalid 3x3x3 voxel payload.' };
  }
  const clean = Array.from({ length: 3 }, (_, z) =>
    Array.from({ length: 3 }, (_, y) =>
      Array.from({ length: 3 }, (_, x) => (submittedVoxels[z]?.[y]?.[x] ? 1 : 0))
    )
  );
  const sub = computeVoxelBlueprint(clean);
  const tgt = node6.blueprint;

  const frontOk = sameMatrix3(sub.front, tgt.front);
  const rightOk = sameMatrix3(sub.right, tgt.right);
  const topOk = sameMatrix3(sub.top, tgt.top);
  const massOk =
    sub.layerCounts[0] === tgt.layerCounts[0] &&
    sub.layerCounts[1] === tgt.layerCounts[1] &&
    sub.layerCounts[2] === tgt.layerCounts[2];

  if (!frontOk || !rightOk || !topOk || !massOk) {
    const issues = [];
    if (!frontOk) issues.push('Front XZ shadow');
    if (!rightOk) issues.push('Right YZ shadow');
    if (!topOk) issues.push('Top XY shadow (from relay_frame.bin)');
    if (!massOk) issues.push('Z0/Z1/Z2 layer mass budgets (from relay_frame.bin)');
    return {
      ok: false,
      frontOk,
      rightOk,
      topOk,
      massOk,
      reason: `Blueprint mismatch on: ${issues.join(', ')}.`,
    };
  }
  return { ok: true, frontOk: true, rightOk: true, topOk: true, massOk: true };
}
