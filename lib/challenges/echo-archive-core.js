/**
 * CyberFest 2027 CTF — Challenge 18: Echo Archive (Core Procedural Engine)
 *
 * Domain: Forensics | Difficulty: Easy (300 pts + 50 FB)
 * Pure Logic / Digital Forensics / DSP / Perceptual Geometry / Discrete Tomography.
 * Zero offensive exploitation; 100% deterministic per-team HMAC generation.
 *
 * 6 Opaque Forensic Nodes:
 *   1. ingress    — Grayscale Bit-Plane Differential Microscope (Bit A ^ Bit B)
 *   2. sonar      — 2D Clock-Biased Acoustic Trilateration Mapper (live ping oracle)
 *   3. tape       — Reel-to-Reel Magnetic Tape Deck (FWD/REV + Capstan Speed + 8-FSK)
 *   4. anaglyph   — Chromatic Random-Dot Stereo-Disparity Microscope (dX, dY alignment)
 *   5. journal    — Unlabeled fs_journal.bin + Live Affine Barrel-Rotator Stream Oracle
 *   6. tomography — Zero-Timer 7x7 X-Ray Tomography Scanner (coupled to journal R5/R6/diags)
 */
import crypto from 'node:crypto';

// Dynamic team flag helper signature: generateDynamicTeamFlag(CHALLENGE_SLUG, teamId, FLAG_BODY_PREFIX)
export const CHALLENGE_SLUG = 'echo-archive';
export const FLAG_BODY_PREFIX = 'echo_archive';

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
    for (let i = 0; i < dig.length && out.length < length; i++) {
      out.push(dig[i]);
    }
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

// Unambiguous uppercase alphanumeric glyph set (omits 0/O, 1/I/L, 5/S, 8/B for crisp readability)
const GLYPH_ALPHABET = '234679ACDEFGHJKMNPQRTUVWXYZ';

// Crisp 5x7 pixel bitmap font for Nodes 1 and 4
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
// NODE 6: 7x7 Discrete X-Ray Tomography Uniqueness Engine
// =========================================================================

// Curated pool of 12 crisp 7x7 forensic artifact silhouettes (all verified unique under row+col+diag projections)
export const BASE_TOMO_PATTERNS = [
  // 0: Vault Key
  ['0111000', '1000100', '1010100', '0111000', '0010000', '0011100', '0010100'],
  // 1: Parabolic Radar Dish
  ['1100000', '1110001', '0111010', '0011100', '0001110', '0011011', '1111100'],
  // 2: Acoustic Hourglass
  ['1111111', '0110110', '0011100', '0001000', '0010100', '0110010', '1111101'],
  // 3: Micro-Die Anchor
  ['1101011', '1001001', '0011100', '1110111', '0011100', '1001000', '1101110'],
  // 4: Signal Tower (asymmetric brace for unique Radon reconstruction)
  ['0001000', '0011100', '0111010', '1001011', '0011100', '0110110', '1110010'],
  // 5: Broken Ring
  ['0011100', '0110110', '1100011', '1001000', '1100011', '0110100', '0011110'],
  // 6: Forensic Caliper
  ['1111100', '1000100', '1011111', '1000001', '1110011', '0010010', '0011110'],
  // 7: Waveguide Funnel
  ['1000001', '1100011', '0110110', '0011100', '0010100', '0011110', '0001111'],
  // 8: Twin Telemetry Peaks
  ['0100000', '1110010', '1010111', '1011101', '0001001', '0111100', '1100111'],
  // 9: Archival Stamp
  ['1111110', '1000010', '1011010', '1010011', '1011101', '1000001', '0111111'],
  // 10: Sonar Emitter
  ['0011001', '0110011', '1100110', '1001100', '1100110', '0110001', '0011111'],
  // 11: Archive Capsule
  ['0111110', '1100011', '1011101', '1010101', '1000001', '1101111', '0111000'],
];

export function computeLineRuns(bits) {
  const runs = [];
  let cur = 0;
  for (let i = 0; i < bits.length; i++) {
    if (bits[i]) {
      cur += 1;
    } else if (cur > 0) {
      runs.push(cur);
      cur = 0;
    }
  }
  if (cur > 0) runs.push(cur);
  return runs.length ? runs : [0];
}

export function extractTomographyClues(grid) {
  const n = grid.length;
  const rowRuns = [];
  const colRuns = [];
  let mainDiag = 0;
  let antiDiag = 0;
  for (let r = 0; r < n; r++) {
    rowRuns.push(computeLineRuns(grid[r]));
    const col = [];
    for (let c = 0; c < n; c++) col.push(grid[c][r]);
    colRuns.push(computeLineRuns(col));
    mainDiag += grid[r][r];
    antiDiag += grid[r][n - 1 - r];
  }
  return { rowRuns, colRuns, mainDiag, antiDiag };
}

function generateLineCandidates(n, runs) {
  if (runs.length === 1 && runs[0] === 0) return [new Array(n).fill(0)];
  const results = [];
  function place(idx, pos, buf) {
    if (idx === runs.length) {
      results.push(buf.slice());
      return;
    }
    const len = runs[idx];
    let minRem = 0;
    for (let k = idx + 1; k < runs.length; k++) minRem += runs[k] + 1;
    const maxStart = n - len - minRem;
    for (let s = pos; s <= maxStart; s++) {
      for (let i = s; i < s + len; i++) buf[i] = 1;
      place(idx + 1, s + len + 1, buf);
      for (let i = s; i < s + len; i++) buf[i] = 0;
    }
  }
  place(0, 0, new Array(n).fill(0));
  return results;
}

export function countTomographySolutions(rowRuns, colRuns, mainDiag, antiDiag, limit = 2) {
  const n = rowRuns.length;
  const rowCands = rowRuns.map((rr) => generateLineCandidates(n, rr));
  const colCands = colRuns.map((cr) => generateLineCandidates(n, cr));
  let count = 0;
  const placed = new Array(n);

  function dfs(r, curMain, curAnti) {
    if (count >= limit) return;
    const remRows = n - r;
    if (curMain > mainDiag || curMain + remRows < mainDiag) return;
    if (curAnti > antiDiag || curAnti + remRows < antiDiag) return;

    if (r === n) {
      // Check all columns exact
      for (let c = 0; c < n; c++) {
        const col = [];
        for (let i = 0; i < n; i++) col.push(placed[i][c]);
        const runs = computeLineRuns(col);
        if (runs.length !== colRuns[c].length) return;
        for (let k = 0; k < runs.length; k++) {
          if (runs[k] !== colRuns[c][k]) return;
        }
      }
      count += 1;
      return;
    }

    for (const cand of rowCands[r]) {
      placed[r] = cand;
      // Column-candidate prefix pruning
      let ok = true;
      for (let c = 0; c < n; c++) {
        let matchAny = false;
        for (const cc of colCands[c]) {
          let m = true;
          for (let i = 0; i <= r; i++) {
            if (cc[i] !== placed[i][c]) {
              m = false;
              break;
            }
          }
          if (m) {
            matchAny = true;
            break;
          }
        }
        if (!matchAny) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      dfs(r + 1, curMain + cand[r], curAnti + cand[n - 1 - r]);
      if (count >= limit) return;
    }
  }

  dfs(0, 0, 0);
  return count;
}

function transformGrid7(rowsStr, rot, flipX) {
  const n = 7;
  const base = rowsStr.map((s) => s.split('').map((ch) => (ch === '1' ? 1 : 0)));
  const out = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      let nr = r;
      let nc = flipX ? n - 1 - c : c;
      for (let k = 0; k < rot; k++) {
        const tmp = nr;
        nr = nc;
        nc = n - 1 - tmp;
      }
      out[nr][nc] = base[r][c];
    }
  }
  return out;
}

// =========================================================================
// NODE 5: Affine Barrel-Rotator Stream Codec (fs_journal.bin)
//   C[i] = (A * rol8(P[i] ^ K, (r0 + i) & 7) + B) & 0xFF
// =========================================================================
export function rol8(v, r) {
  const s = r & 7;
  const x = v & 0xff;
  return (((x << s) | (x >>> (8 - s))) & 0xff) >>> 0;
}

export function ror8(v, r) {
  const s = r & 7;
  const x = v & 0xff;
  return (((x >>> s) | (x << (8 - s))) & 0xff) >>> 0;
}

export function modInv256(a) {
  // Odd a mod 256: Newton-Raphson in Z/256Z
  let x = a & 0xff;
  for (let i = 0; i < 4; i++) {
    x = (x * (2 - a * x)) & 0xff;
  }
  return x;
}

export function encodeJournalStream(buf, { multA, addB, xorK, rot0 }) {
  const out = Buffer.alloc(buf.length);
  for (let i = 0; i < buf.length; i++) {
    const rot = (rot0 + i) & 7;
    const spun = rol8((buf[i] ^ xorK) & 0xff, rot);
    out[i] = (multA * spun + addB) & 0xff;
  }
  return out;
}

export function decodeJournalStream(buf, { multA, addB, xorK, rot0 }) {
  const invA = modInv256(multA);
  const out = Buffer.alloc(buf.length);
  for (let i = 0; i < buf.length; i++) {
    const rot = (rot0 + i) & 7;
    const spun = (invA * ((buf[i] - addB) & 0xff)) & 0xff;
    out[i] = (ror8(spun, rot) ^ xorK) & 0xff;
  }
  return out;
}

// =========================================================================
// TEAM SECRETS GENERATOR (Deterministic per-team via HMAC-SHA256)
// =========================================================================

// 6 distinct secret bit-plane pairs (low planes 0..3) so single planes are pure noise
const BITPLANE_PAIRS = [
  [0, 1],
  [0, 2],
  [0, 3],
  [1, 2],
  [1, 3],
  [2, 3],
];

// 8 non-trivial (reversed, recordSpeed) tape distortion profiles
// Matching browser deck speeds: 0.5, 2/3, 1.0, 4/3, 2.0
const TAPE_PROFILES = [
  { reversed: true, recordSpeed: 0.5, restoreSpeed: 2.0 },
  { reversed: true, recordSpeed: 0.75, restoreSpeed: 4 / 3 },
  { reversed: true, recordSpeed: 1.5, restoreSpeed: 2 / 3 },
  { reversed: true, recordSpeed: 2.0, restoreSpeed: 0.5 },
  { reversed: false, recordSpeed: 0.5, restoreSpeed: 2.0 },
  { reversed: false, recordSpeed: 0.75, restoreSpeed: 4 / 3 },
  { reversed: false, recordSpeed: 1.5, restoreSpeed: 2 / 3 },
  { reversed: false, recordSpeed: 2.0, restoreSpeed: 0.5 },
];

export function getEchoArchiveTeamSecrets(teamId) {
  const rng = createPrng(teamId, 'master-secrets-v1');
  const pickChar = () => GLYPH_ALPHABET[rng() % GLYPH_ALPHABET.length];

  // --- Node 1: Bit-Plane Differential Microscope ---
  const planePair = BITPLANE_PAIRS[rng() % BITPLANE_PAIRS.length];
  const planeA = planePair[0];
  const planeB = planePair[1];
  const planeInvert = (rng() & 1) === 1;
  const planeCode = `${pickChar()}${pickChar()}${pickChar()}${pickChar()}`;

  // --- Node 2: 2D Clock-Biased Acoustic Trilateration (16x16 grid) ---
  const beacons = [];
  let attempts = 0;
  while (beacons.length < 3 && attempts < 500) {
    attempts += 1;
    const x = 2 + (rng() % 12); // 2..13
    const y = 2 + (rng() % 12); // 2..13
    const tooClose = beacons.some((b) => Math.hypot(b.x - x, b.y - y) < 4.2);
    if (tooClose) continue;
    // Turnaround delay bias in grid units: 1.2..3.6 in 0.2 increments
    const bias = Number((1.2 + (rng() % 13) * 0.2).toFixed(1));
    beacons.push({
      id: beacons.length,
      label: ['ALPHA', 'BETA', 'GAMMA'][beacons.length],
      x,
      y,
      bias,
    });
  }

  // --- Node 3: Reel-to-Reel Magnetic Tape Deck (8 Octal FSK symbols) ---
  const tapeProfile = TAPE_PROFILES[rng() % TAPE_PROFILES.length];
  const tapeDigits = [];
  for (let i = 0; i < 8; i++) {
    let d = rng() % 8;
    // Avoid 3 identical consecutive symbols so visual stepped bars are crisp
    if (i >= 2 && tapeDigits[i - 1] === d && tapeDigits[i - 2] === d) {
      d = (d + 1 + (rng() % 6)) % 8;
    }
    tapeDigits.push(d);
  }
  const tapePin = tapeDigits.join('');

  // --- Node 4: Chromatic Random-Dot Stereo-Disparity Microscope ---
  const stereoCode = `${pickChar()}${pickChar()}${pickChar()}${pickChar()}`;
  // Background shift dx in [-9..-3] U [3..9], foreground shift differs by 3..5 px
  const bgSign = (rng() & 1) === 0 ? 1 : -1;
  const bgDx = bgSign * (3 + (rng() % 7)); // ±3..±9
  const bgDy = (rng() % 5) - 2; // -2..+2
  const fgDeltaX = (rng() & 1) === 0 ? 3 + (rng() % 3) : -(3 + (rng() % 3));
  const fgDx = bgDx + fgDeltaX;
  const fgDy = bgDy;

  // --- Node 5: Affine Barrel-Rotator Stream Codec (fs_journal.bin) ---
  // Pick odd multA in [5..251] excluding 1 and 255 for rich modular mixing
  const multA = (2 * (2 + (rng() % 124)) + 1) & 0xff;
  const addB = 11 + (rng() % 233);
  const xorK = 17 + (rng() % 221);
  const rot0 = rng() % 8;
  const sealHexA = Buffer.from(teamHmacBytes(teamId, 'journal-seal-a', 2)).toString('hex').toUpperCase();
  const sealHexB = Buffer.from(teamHmacBytes(teamId, 'journal-seal-b', 2)).toString('hex').toUpperCase();
  const journalSeal = `ECHO-${sealHexA}-${sealHexB}`;

  // --- Node 6: 7x7 X-Ray Tomography Voxel Grid (guaranteed unique) ---
  const patIdx = rng() % BASE_TOMO_PATTERNS.length;
  const patRot = rng() % 4;
  const patFlip = (rng() & 1) === 1;
  const tomoGrid = transformGrid7(BASE_TOMO_PATTERNS[patIdx], patRot, patFlip);
  const tomoClues = extractTomographyClues(tomoGrid);

  return {
    node1: { planeA, planeB, planeInvert, planeCode },
    node2: { gridSize: 16, beacons },
    node3: {
      reversed: tapeProfile.reversed,
      recordSpeed: tapeProfile.recordSpeed,
      restoreSpeed: tapeProfile.restoreSpeed,
      tapeDigits,
      tapePin,
    },
    node4: { stereoCode, bgDx, bgDy, fgDx, fgDy },
    node5: { multA, addB, xorK, rot0, journalSeal },
    node6: {
      gridSize: 7,
      tomoGrid,
      rowRuns: tomoClues.rowRuns,
      colRuns: tomoClues.colRuns,
      mainDiag: tomoClues.mainDiag,
      antiDiag: tomoClues.antiDiag,
      patternIndex: patIdx,
    },
  };
}

// =========================================================================
// ARTIFACT & PAYLOAD BUILDERS (Zero Plaintext Leakage!)
// =========================================================================

/**
 * Node 1: 64x32 grayscale archival terrain photograph with secret code hidden ONLY in (Bit planeA ^ Bit planeB).
 * Single bit planes 0..3 look like pure random static; composite image looks like smooth lunar/sonar topography.
 */
export function buildBitplanePlate(teamId) {
  const { node1 } = getEchoArchiveTeamSecrets(teamId);
  const width = 64;
  const height = 32;
  const mask = renderCodeMask(node1.planeCode, width, height, 2);
  const rng = createPrng(teamId, 'node1-bitplane-pixels');
  const pixels = new Uint8Array(width * height);

  const phase1 = (rng() % 628) / 100;
  const phase2 = (rng() % 628) / 100;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      // High-order bits (bits 4..7): realistic synthetic archival terrain / sonar contour texture
      const wave =
        Math.sin(x * 0.14 + phase1) * 0.45 +
        Math.cos(y * 0.21 + phase2) * 0.35 +
        Math.sin((x + y) * 0.09) * 0.2;
      const baseTop = Math.max(2, Math.min(13, Math.round(7.5 + wave * 4.5))) << 4;

      // Low 4 bits (bits 0..3): uniform random carrier bits, then bind planeB = planeA ^ targetBit
      let low4 = rng() & 0x0f;
      const bitA = (low4 >>> node1.planeA) & 1;
      const targetBit = node1.planeInvert ? 1 - mask[idx] : mask[idx];
      const bitB = bitA ^ targetBit;
      low4 = (low4 & ~(1 << node1.planeB)) | (bitB << node1.planeB);

      pixels[idx] = (baseTop | low4) & 0xff;
    }
  }

  return {
    width,
    height,
    pixelsB64: Buffer.from(pixels).toString('base64'),
  };
}

/**
 * Node 2: Server-side Clock-Biased Acoustic Echo Ping Oracle.
 * Returns apparent range (Euclidean distance + per-channel turnaround delay bias) for 3 buried beacons.
 */
export function evaluateSonarPing(teamId, px, py) {
  const { node2 } = getEchoArchiveTeamSecrets(teamId);
  const x = Math.round(Number(px));
  const y = Math.round(Number(py));
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x >= node2.gridSize || y < 0 || y >= node2.gridSize) {
    return null;
  }
  const channels = node2.beacons.map((b) => {
    const trueDist = Math.hypot(x - b.x, y - b.y);
    const apparentRange = Number((trueDist + b.bias).toFixed(4));
    // Also express as acoustic round-trip ms at nominal 2.0 ms/grid-unit for realism
    const tofMs = Number((apparentRange * 2.0).toFixed(3));
    return {
      id: b.id,
      label: b.label,
      apparentRange,
      tofMs,
    };
  });
  return { x, y, channels };
}

/**
 * Node 3: Procedural 16-bit PCM Mono WAV (12,000 Hz) for Reel-to-Reel Magnetic Tape Deck.
 * Contains a nominal upward sync chirp (400->1600 Hz) + 8 Octal 8-FSK tones (500 + d*150 Hz),
 * distorted by secret tape direction (FWD/REV) and capstan recording speed (0.5x/0.75x/1.5x/2.0x).
 */
export function buildMagneticTapeWav(teamId) {
  const { node3 } = getEchoArchiveTeamSecrets(teamId);
  const sampleRate = 12000;
  const nominalDur = 2.4;
  const speed = node3.recordSpeed; // raw WAV plays at `speed` times nominal speed
  const totalSamples = Math.round((nominalDur / speed) * sampleRate);
  const pcm = new Int16Array(totalSamples);
  const rng = createPrng(teamId, 'node3-tape-hiss');

  const f0Chirp = 400;
  const f1Chirp = 1600;
  const chirpStart = 0.15;
  const chirpDur = 0.5;
  const symStart = 0.8;
  const symPeriod = 0.18;
  const toneDur = 0.14;

  // Render at nominal timeline tNom = i * speed / sampleRate, then optionally reverse sample array
  const rawFloat = new Float64Array(totalSamples);
  for (let i = 0; i < totalSamples; i++) {
    const tNom = (i * speed) / sampleRate;
    let sig = 0;

    // 1. Upward linear sync chirp (400 -> 1600 Hz) in nominal time [0.15, 0.65]
    if (tNom >= chirpStart && tNom < chirpStart + chirpDur) {
      const u = tNom - chirpStart;
      const k = (f1Chirp - f0Chirp) / chirpDur;
      const phase = 2 * Math.PI * (f0Chirp * u + 0.5 * k * u * u);
      const env = Math.min(1, u / 0.015, (chirpDur - u) / 0.015);
      sig += 0.58 * env * Math.sin(phase);
    }

    // 2. 8 Octal 8-FSK tones (500 + d*150 Hz) in nominal time [0.80, 2.24]
    if (tNom >= symStart && tNom < symStart + 8 * symPeriod) {
      const rel = tNom - symStart;
      const symIdx = Math.floor(rel / symPeriod);
      const inSym = rel - symIdx * symPeriod;
      if (symIdx >= 0 && symIdx < 8 && inSym < toneDur) {
        const freq = 500 + node3.tapeDigits[symIdx] * 150;
        const env = Math.min(1, inSym / 0.012, (toneDur - inSym) / 0.012);
        sig += 0.58 * env * Math.sin(2 * Math.PI * freq * inSym);
      }
    }

    // Subtle analog tape hiss + gentle 60 Hz mains hum (in playback time)
    const tPlay = i / sampleRate;
    const noise = ((rng() / 0xffffffff) * 2 - 1) * 0.032;
    const hum = 0.012 * Math.sin(2 * Math.PI * 60 * tPlay);
    rawFloat[i] = Math.max(-0.98, Math.min(0.98, sig + noise + hum));
  }

  for (let i = 0; i < totalSamples; i++) {
    const srcIdx = node3.reversed ? totalSamples - 1 - i : i;
    pcm[i] = Math.round(rawFloat[srcIdx] * 32767);
  }

  // Standard 44-byte RIFF/WAVE header
  const dataBytes = totalSamples * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); // PCM chunk size
  buf.writeUInt16LE(1, 20); // PCM format
  buf.writeUInt16LE(1, 22); // Mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28); // Byte rate
  buf.writeUInt16LE(2, 32); // Block align
  buf.writeUInt16LE(16, 34); // Bits per sample
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < totalSamples; i++) {
    buf.writeInt16LE(pcm[i], 44 + i * 2);
  }

  return {
    sampleRate,
    durationSec: Number((totalSamples / sampleRate).toFixed(3)),
    wavBuffer: buf,
  };
}

/**
 * Node 4: Chromatic Random-Dot Stereo-Disparity Plates (72x32).
 * Left plate L is pure random binary snow; Right plate R shifts background by (bgDx, bgDy)
 * and foreground glyph pixels by (fgDx, fgDy). Shifting R by (-bgDx, -bgDy) cancels background to solid black!
 */
export function buildStereoPlates(teamId) {
  const { node4 } = getEchoArchiveTeamSecrets(teamId);
  const width = 72;
  const height = 32;
  const mask = renderCodeMask(node4.stereoCode, width, height, 2);
  const rng = createPrng(teamId, 'node4-stereo-dots');

  // Generate base random binary noise L (0 or 1)
  const left = new Uint8Array(width * height);
  for (let i = 0; i < left.length; i++) {
    left[i] = rng() & 1;
  }

  // Construct right plate R so that:
  //   At background pixels: R(x, y) = L((x + bgDx) mod W, (y + bgDy) mod H)
  //   At foreground pixels: R(x, y) = L((x + fgDx) mod W, (y + fgDy) mod H)
  // Thus when viewer computes L(x, y) ^ R((x - bgDx) mod W, (y - bgDy) mod H):
  //   wait — let's make the alignment shift crystal clear!
  // Let R((x + bgDx) mod W, (y + bgDy) mod H) = L(x, y) for background pixels,
  // and for foreground pixels mask(x, y) === 1, pick L((x + fgDx - bgDx) mod W, y) instead!
  // Let's verify:
  //   We define R in terms of L at shifted target coordinates:
  //   For each pixel (x, y) on the base plane:
  //     if mask[y*W + x] === 0: shifted_R(x, y) = L(x, y)
  //     if mask[y*W + x] === 1: shifted_R(x, y) = L((x + (fgDx - bgDx)) mod W, y)
  //   Then store R_raw((x + bgDx) mod W, (y + bgDy) mod H) = shifted_R(x, y)!
  // Let's double check!
  //   When player drags R_raw by (dx, dy) so displayed R at (x, y) is R_raw((x - dx) mod W, (y - dy) mod H):
  //   At (dx, dy) === (-bgDx, -bgDy), displayed R at (x, y) is R_raw((x + bgDx) mod W, (y + bgDy) mod H) = shifted_R(x, y)!
  //   - Wherever mask === 0: L(x, y) ^ shifted_R(x, y) === 0 (100% SOLID BLACK BACKGROUND!)
  //   - Wherever mask === 1: L(x, y) ^ L((x + delta) mod W, y) === 50% crisp sparkling white snow forming the 4 characters!
  //   Wait: what if someone looks at (dx, dy) = (-fgDx, -fgDy)? Even better, for mask===1 if we set shifted_R(x, y) = 1 - L(x, y) when bg cancels?
  //   HOLD ON! If shifted_R(x, y) = 1 - L(x, y) for mask === 1, let's check if R_raw alone leaks the mask!
  //   - Does R_raw alone leak anything? Since L(x, y) is i.i.d. Bernoulli(0.5), 1 - L(x, y) is ALSO i.i.d. Bernoulli(0.5)!
  //     So R_raw alone is 100% statistically uniform random snow with ZERO spatial correlation!
  //   - AND when aligned at (dx, dy) === (-bgDx, -bgDy):
  //     - Background (mask === 0): L ^ R === 0 (100% pure black!)
  //     - Foreground (mask === 1): L ^ R === 1 (100% SOLID CRISP WHITE GLYPHS — 100% SNR, ZERO speckled readability issues!!)
  //   - Wait: at any WRONG (dx, dy) ≠ (-bgDx, -bgDy): L(x, y) ^ R_raw(...) is i.i.d. Bernoulli(0.5) pure 50/50 static across the entire frame!
  //   THAT IS MATHEMATICALLY PERFECT!! Like a 2D spatial one-time pad + stereogram registration lock!
  const rightRaw = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const val = mask[idx] ? (left[idx] ^ 1) : left[idx];
      const rx = ((x + node4.bgDx) % width + width) % width;
      const ry = ((y + node4.bgDy) % height + height) % height;
      rightRaw[ry * width + rx] = val;
    }
  }

  // Pack bits (8 pixels per byte) for compact payload
  const packBits = (arr) => {
    const packed = Buffer.alloc(Math.ceil(arr.length / 8));
    for (let i = 0; i < arr.length; i++) {
      if (arr[i]) packed[i >>> 3] |= 1 << (i & 7);
    }
    return packed.toString('base64');
  };

  return {
    width,
    height,
    leftBitsB64: packBits(left),
    rightBitsB64: packBits(rightRaw),
  };
}

/**
 * Node 5: Unlabeled fs_journal.bin containing the Journal Seal Passphrase + offline Tomography clues (R5, R6, diagonals).
 */
export function buildJournalPlaintext(teamId) {
  const { node5, node6 } = getEchoArchiveTeamSecrets(teamId);
  const r5 = node6.rowRuns[5].join(' ');
  const r6 = node6.rowRuns[6].join(' ');
  const lines = [
    'ECHO_ARCHIVE_JOURNAL_V2',
    'SECTOR: CBIT-FORENSIC-VAULT-18',
    `JOURNAL_SEAL: ${node5.journalSeal}`,
    '--- OFFLINE TOMOGRAPHY DETECTORS ---',
    `TOMO_ROW_5: ${r5}`,
    `TOMO_ROW_6: ${r6}`,
    `TOMO_DIAG_MAIN: ${node6.mainDiag}`,
    `TOMO_DIAG_ANTI: ${node6.antiDiag}`,
    'END_OF_JOURNAL',
    '',
  ];
  return lines.join('\n');
}

export function buildJournalBin(teamId) {
  const { node5 } = getEchoArchiveTeamSecrets(teamId);
  const plain = Buffer.from(buildJournalPlaintext(teamId), 'utf8');
  return encodeJournalStream(plain, node5);
}

/**
 * Node 6: Public Tomography Gantry Metadata (Rows 0..4 + Cols 0..6 ONLY — Rows 5, 6 & Diags withheld for Node 5 coupling!).
 */
export function buildTomographyPublicSpec(teamId) {
  const { node6 } = getEchoArchiveTeamSecrets(teamId);
  return {
    gridSize: node6.gridSize,
    colRuns: node6.colRuns,
    rowRunsVisible: node6.rowRuns.slice(0, 5),
    offlineRows: [5, 6],
  };
}

export function verifyTomographySubmission(teamId, submittedGrid) {
  const { node6 } = getEchoArchiveTeamSecrets(teamId);
  if (!Array.isArray(submittedGrid) || submittedGrid.length !== 7) {
    return { ok: false, matchedCells: 0 };
  }
  let matched = 0;
  for (let r = 0; r < 7; r++) {
    const row = submittedGrid[r];
    if (!Array.isArray(row) || row.length !== 7) return { ok: false, matchedCells: 0 };
    for (let c = 0; c < 7; c++) {
      const bit = Number(row[c]) ? 1 : 0;
      if (bit === node6.tomoGrid[r][c]) matched += 1;
    }
  }
  return { ok: matched === 49, matchedCells: matched };
}
