/**
 * CyberFest 2027 CTF — Challenge 20: Astrolabe Kernel (Grand Finale Core Engine)
 *
 * Domain: Pwn (Hardware & Kernel Architecture) | Difficulty: Hard (800 pts + 150 FB)
 * Pure Computer Architecture / MMU Hardware / RTTY DSP / 2D Fresnel FFT Optics /
 * Matrix-Affine Cryptanalysis / Celestial Planisphere Geometry.
 * Zero offensive exploitation; 100% deterministic per-team HMAC generation.
 *
 * 6 Opaque Capstone Nodes:
 *   1. ingress   — 8-Set 2-Way LRU Cache Latency Probe Bench (live server Prime+Probe oracle)
 *   2. mmu       — 2-Level Virtual-Memory MMU Page-Table Patchboard (VA -> PD -> PT -> PA + W^X)
 *   3. rtty      — Asynchronous 8N1 BFSK Radio Teletype Demodulator (kernel_rtty.wav)
 *   4. slit      — 2D Digital Fresnel Hologram & Astigmatic FFT Optical Refocuser
 *   5. firmware  — Unlabeled astrolabe_fw.bin + Live 2x2 Hill Matrix (mod 256) + Rot Oracle
 *   6. astrolabe — Zero-Timer Celestial Astrolabe Planisphere & Star-Conjunction Vault
 */
import crypto from 'node:crypto';

export const CHALLENGE_SLUG = 'astrolabe-kernel';
export const FLAG_BODY_PREFIX = 'astrolabe_kernel';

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
            if (x >= 0 && x < width && y >= 0 && y < height) mask[y * width + x] = 1;
          }
        }
      }
    }
  }
  return mask;
}

// =========================================================================
// NODE 4: Exact Radix-2 1D & 2D FFT for Digital Fresnel Hologram (64 x 32)
// =========================================================================
export function fft1d(re, im, inverse = false) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >>> 1;
    for (; j & bit; bit >>>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i]; re[i] = re[j]; re[j] = t;
      t = im[i]; im[i] = im[j]; im[j] = t;
    }
  }
  const sign = inverse ? 1 : -1;
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (sign * 2 * Math.PI) / len;
    const wLenRe = Math.cos(ang);
    const wLenIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      const half = len >>> 1;
      for (let j = 0; j < half; j++) {
        const uRe = re[i + j];
        const uIm = im[i + j];
        const vRe = re[i + j + half] * wRe - im[i + j + half] * wIm;
        const vIm = re[i + j + half] * wIm + im[i + j + half] * wRe;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + half] = uRe - vRe;
        im[i + j + half] = uIm - vIm;
        const nWRe = wRe * wLenRe - wIm * wLenIm;
        wIm = wRe * wLenIm + wIm * wLenRe;
        wRe = nWRe;
      }
    }
  }
  if (inverse) {
    for (let i = 0; i < n; i++) {
      re[i] /= n;
      im[i] /= n;
    }
  }
}

export function fft2d(re, im, W, H, inverse = false) {
  const rowRe = new Float64Array(W);
  const rowIm = new Float64Array(W);
  for (let y = 0; y < H; y++) {
    const off = y * W;
    for (let x = 0; x < W; x++) { rowRe[x] = re[off + x]; rowIm[x] = im[off + x]; }
    fft1d(rowRe, rowIm, inverse);
    for (let x = 0; x < W; x++) { re[off + x] = rowRe[x]; im[off + x] = rowIm[x]; }
  }
  const colRe = new Float64Array(H);
  const colIm = new Float64Array(H);
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) { colRe[y] = re[y * W + x]; colIm[y] = im[y * W + x]; }
    fft1d(colRe, colIm, inverse);
    for (let y = 0; y < H; y++) { re[y * W + x] = colRe[y]; im[y * W + x] = colIm[y]; }
  }
}

export function applyFresnelPhase(re, im, W, H, zx, zy, axy) {
  // Multiply 2D Fourier spectrum by exp(i * phase(kx, ky))
  for (let y = 0; y < H; y++) {
    const ky = y <= H / 2 ? y : y - H;
    const ny = ky / (H / 2);
    for (let x = 0; x < W; x++) {
      const kx = x <= W / 2 ? x : x - W;
      const nx = kx / (W / 2);
      const phi = zx * 3.1 * nx * nx + zy * 3.1 * ny * ny + axy * 3.4 * nx * ny;
      const c = Math.cos(phi);
      const s = Math.sin(phi);
      const idx = y * W + x;
      const r = re[idx];
      const m = im[idx];
      re[idx] = r * c - m * s;
      im[idx] = r * s + m * c;
    }
  }
}

// =========================================================================
// NODE 2: 2-Level Virtual Memory MMU Evaluator (VA: 3-bit PDE | 3-bit PTE | 6-bit Off)
// =========================================================================
export function evaluateMmuConfig(pd, ptFrames, vectors) {
  // pd: array[8] of { present: bool, ptFrame: 0..3 }
  // ptFrames: array[4] of array[8] of { present: bool, writable: bool, exec: bool, pfn: 0..7 }
  // Global security invariant: STRICT W^X on every present PTE across all 4 PT frames!
  let wxViolation = false;
  for (let f = 0; f < 4; f++) {
    for (let i = 0; i < 8; i++) {
      const e = ptFrames?.[f]?.[i];
      if (e && e.present && e.writable && e.exec) {
        wxViolation = true;
      }
    }
  }

  const results = vectors.map((vec) => {
    const pdeIdx = (vec.va >>> 9) & 7;
    const pteIdx = (vec.va >>> 6) & 7;
    const off = vec.va & 0x3f;

    const pde = pd?.[pdeIdx];
    if (!pde || !pde.present || pde.ptFrame < 0 || pde.ptFrame > 3) {
      const ok = vec.expectStatus === 'PAGE_FAULT';
      return { ...vec, status: 'PAGE_FAULT', pa: null, pass: ok && !wxViolation };
    }

    const pte = ptFrames?.[pde.ptFrame]?.[pteIdx];
    if (!pte || !pte.present || pte.pfn < 0 || pte.pfn > 7) {
      const ok = vec.expectStatus === 'PAGE_FAULT';
      return { ...vec, status: 'PAGE_FAULT', pa: null, pass: ok && !wxViolation };
    }

    if (vec.access === 'W' && !pte.writable) {
      const ok = vec.expectStatus === 'PERM_DENIED';
      return { ...vec, status: 'PERM_DENIED', pa: null, pass: ok && !wxViolation };
    }
    if (vec.access === 'X' && !pte.exec) {
      const ok = vec.expectStatus === 'PERM_DENIED';
      return { ...vec, status: 'PERM_DENIED', pa: null, pass: ok && !wxViolation };
    }

    const pa = ((pte.pfn & 7) << 6) | off;
    const ok = vec.expectStatus === 'ALLOW' && pa === vec.expectPa;
    return { ...vec, status: 'ALLOW', pa, pass: ok && !wxViolation };
  });

  return {
    wxViolation,
    allPassed: !wxViolation && results.every((r) => r.pass),
    passedCount: results.filter((r) => r.pass).length,
    results,
  };
}

// =========================================================================
// NODE 5: 2x2 Matrix-Affine Hill Cipher over Z/256Z + Counter Drift + Bit Rotation
//   u = (m00*x + m01*y + c0 + blk*d0) & 0xFF
//   v = (m10*x + m11*y + c1 + blk*d1) & 0xFF
//   out = [rol8(u, rU), rol8(v, rV)]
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
  let x = a & 0xff;
  for (let i = 0; i < 4; i++) x = (x * (2 - a * x)) & 0xff;
  return x & 0xff;
}

export function encodeFirmwareBlob(buf, key) {
  const paddedLen = buf.length % 2 === 0 ? buf.length : buf.length + 1;
  const out = Buffer.alloc(paddedLen);
  for (let b = 0; b < paddedLen / 2; b++) {
    const x = buf[b * 2] ?? 0x20;
    const y = buf[b * 2 + 1] ?? 0x20;
    const u = (key.m00 * x + key.m01 * y + key.c0 + b * key.d0) & 0xff;
    const v = (key.m10 * x + key.m11 * y + key.c1 + b * key.d1) & 0xff;
    out[b * 2] = rol8(u, key.rU);
    out[b * 2 + 1] = rol8(v, key.rV);
  }
  return out;
}

export function decodeFirmwareBlob(buf, key) {
  const det = (key.m00 * key.m11 - key.m01 * key.m10) & 0xff;
  const invDet = modInv256(det);
  const out = Buffer.alloc(buf.length);
  for (let b = 0; b < Math.floor(buf.length / 2); b++) {
    const u = (ror8(buf[b * 2], key.rU) - key.c0 - b * key.d0) & 0xff;
    const v = (ror8(buf[b * 2 + 1], key.rV) - key.c1 - b * key.d1) & 0xff;
    out[b * 2] = (invDet * ((key.m11 * u - key.m01 * v) & 0xff)) & 0xff;
    out[b * 2 + 1] = (invDet * (((-key.m10) * u + key.m00 * v) & 0xff)) & 0xff;
  }
  return out;
}

// =========================================================================
// MASTER PER-TEAM SECRETS GENERATOR
// =========================================================================
const RTTY_CENTERS = [1000, 1200, 1450, 1700];
const RTTY_SHIFTS = [170, 425, 850];
const RTTY_BAUDS = [50, 75, 100];

const OUTER_GLYPHS = ['SOL', 'VEGA', 'LYRA', 'DRACO', 'CYGNUS', 'ORION', 'SIRIUS', 'ALTAIR'];

export function getAstrolabeKernelTeamSecrets(teamId) {
  const rng = createPrng(teamId, 'astrolabe-master-v1');
  const pickChar = () => GLYPH_ALPHABET[rng() % GLYPH_ALPHABET.length];

  // --- NODE 1: 8-Set 2-Way LRU Cache Latency Probe (4 micro-phases Phi0..Phi3) ---
  const phases = [];
  let cacheFootprint = '';
  for (let p = 0; p < 4; p++) {
    const singleSet = rng() % 8;
    let doubleSet = rng() % 8;
    if (doubleSet === singleSet) doubleSet = (doubleSet + 1 + (rng() % 6)) % 8;
    phases.push({ phase: p, singleSet, doubleSet });
    cacheFootprint += `${singleSet}${doubleSet}`;
  }

  // --- NODE 2: 2-Level Virtual Memory MMU Patchboard ---
  // Pick 3 distinct PDEs: pdeShared (2 VAs sharing 1 PT frame), pdeCode (code page: R+X, W denied!), pdeData (RW page, X denied!)
  const pdePool = [0, 1, 2, 3, 4, 5, 6, 7];
  for (let i = pdePool.length - 1; i > 0; i--) {
    const j = rng() % (i + 1);
    [pdePool[i], pdePool[j]] = [pdePool[j], pdePool[i]];
  }
  const pdeShared = pdePool[0];
  const pdeCode = pdePool[1];
  const pdeUnmapped = pdePool[2];

  const pteA = rng() % 8;
  const pteB = (pteA + 1 + (rng() % 6)) % 8;
  const pteCode = rng() % 8;
  const pteFault = rng() % 8;

  const pfnPool = [0, 1, 2, 3, 4, 5, 6, 7];
  for (let i = pfnPool.length - 1; i > 0; i--) {
    const j = rng() % (i + 1);
    [pfnPool[i], pfnPool[j]] = [pfnPool[j], pfnPool[i]];
  }
  const pfnA = pfnPool[0];
  const pfnB = pfnPool[1];
  const pfnCode = pfnPool[2];

  const offA = 4 + (rng() % 56);
  const offB = 4 + (rng() % 56);
  const offC = 4 + (rng() % 56);
  const offD = 4 + (rng() % 56);

  const mkVa = (pde, pte, off) => ((pde & 7) << 9) | ((pte & 7) << 6) | (off & 0x3f);
  const mkPa = (pfn, off) => ((pfn & 7) << 6) | (off & 0x3f);

  const mmuVectors = [
    {
      id: 'V0',
      label: 'Kernel Stack Write',
      va: mkVa(pdeShared, pteA, offA),
      access: 'W',
      expectStatus: 'ALLOW',
      expectPa: mkPa(pfnA, offA),
    },
    {
      id: 'V1',
      label: 'Stack NX Guard (Exec Trap)',
      va: mkVa(pdeShared, pteA, offA),
      access: 'X',
      expectStatus: 'PERM_DENIED',
      expectPa: null,
    },
    {
      id: 'V2',
      label: 'Shared Ring-Buf Read',
      va: mkVa(pdeShared, pteB, offB),
      access: 'R',
      expectStatus: 'ALLOW',
      expectPa: mkPa(pfnB, offB),
    },
    {
      id: 'V3',
      label: 'Kernel Text Exec',
      va: mkVa(pdeCode, pteCode, offC),
      access: 'X',
      expectStatus: 'ALLOW',
      expectPa: mkPa(pfnCode, offC),
    },
    {
      id: 'V4',
      label: 'Text W^X Trap (Write Denied)',
      va: mkVa(pdeCode, pteCode, offC),
      access: 'W',
      expectStatus: 'PERM_DENIED',
      expectPa: null,
    },
    {
      id: 'V5',
      label: 'Guard Unmapped Page',
      va: mkVa(pdeUnmapped, pteFault, offD),
      access: 'R',
      expectStatus: 'PAGE_FAULT',
      expectPa: null,
    },
  ];

  // --- NODE 3: Asynchronous 8N1 BFSK RTTY Teletype ---
  const rttyCenter = RTTY_CENTERS[rng() % RTTY_CENTERS.length];
  const rttyShift = RTTY_SHIFTS[rng() % RTTY_SHIFTS.length];
  const rttyBaud = RTTY_BAUDS[rng() % RTTY_BAUDS.length];
  const rttyInvert = (rng() & 1) === 1;
  const rttyCode = `${pickChar()}${pickChar()}${pickChar()}${pickChar()}${pickChar()}${pickChar()}`;

  // --- NODE 4: 2D Digital Fresnel Hologram ---
  // Pick non-zero defocus & astigmatism parameters so raw hologram is swirling diffraction fringes
  const pickNonZero = (minAbs, maxAbs) => {
    const mag = minAbs + (rng() % (maxAbs - minAbs + 1));
    return (rng() & 1) === 0 ? mag : -mag;
  };
  const holoZx = pickNonZero(4, 10);
  const holoZy = pickNonZero(4, 10);
  const holoAxy = pickNonZero(2, 6);
  const holoCode = `${pickChar()}${pickChar()}${pickChar()}${pickChar()}`;

  // --- NODE 5: 2x2 Matrix-Affine Hill Cipher (mod 256) + Counter Drift + Bit Rotation ---
  // Guarantee odd determinant: pick odd m00, odd m11, even m01, arbitrary m10 -> det = odd*odd - even*any = ODD!
  const m00 = (2 * (2 + (rng() % 120)) + 1) & 0xff;
  const m11 = (2 * (2 + (rng() % 120)) + 1) & 0xff;
  const m01 = (2 * (2 + (rng() % 120))) & 0xff;
  const m10 = 3 + (rng() % 245);
  const c0 = 11 + (rng() % 233);
  const c1 = 17 + (rng() % 227);
  const d0 = (2 * (1 + (rng() % 120)) + 1) & 0xff;
  const d1 = (2 * (1 + (rng() % 120)) + 1) & 0xff;
  const rU = 1 + (rng() % 7); // non-zero rotation 1..7
  const rV = 1 + (rng() % 7);
  const fwHexA = Buffer.from(teamHmacBytes(teamId, 'fw-seal-a', 2)).toString('hex').toUpperCase();
  const fwHexB = Buffer.from(teamHmacBytes(teamId, 'fw-seal-b', 2)).toString('hex').toUpperCase();
  const fwSeal = `AST-${fwHexA}-${fwHexB}`;

  // --- NODE 6: Celestial Astrolabe Planisphere (3 independent 24-tick rings) ---
  // Fixed markers on each ring (at ring rotation = 0):
  //   Outer ring: 8 named rim glyphs spaced every 3 ticks (0,3,6,9,12,15,18,21) + 3 stars S1,S2,S3
  //   Mid ring: 3 apertures A1,A2,A3 at distinct ticks
  //   Inner ring: 1 primary needle at tick 0 (and tail at tick 12)
  const outerGlyphTicks = OUTER_GLYPHS.map((name, i) => ({ name, localTick: i * 3 }));
  const outerStars = [
    { name: 'STAR-1', localTick: (1 + (rng() % 6)) % 24 },
    { name: 'STAR-2', localTick: (9 + (rng() % 6)) % 24 },
    { name: 'STAR-3', localTick: (17 + (rng() % 6)) % 24 },
  ];
  const midApertures = [
    { name: 'AP-A', localTick: (rng() % 7) },
    { name: 'AP-B', localTick: (8 + (rng() % 7)) % 24 },
    { name: 'AP-C', localTick: (16 + (rng() % 7)) % 24 },
  ];

  // Secret target rotations (each in 0..23):
  //   When ring is at rotation `pos`, a marker at `localTick` appears at world azimuth `(localTick + pos) mod 24`
  //   (tick 0 = 12 o'clock Zenith!).
  const zenithGlyphIdx = rng() % OUTER_GLYPHS.length;
  const zenithGlyph = outerGlyphTicks[zenithGlyphIdx];
  const targetOuter = (24 - zenithGlyph.localTick) % 24; // puts zenithGlyph at world tick 0!

  const conjStar = outerStars[rng() % outerStars.length];
  const conjAp = midApertures[rng() % midApertures.length];
  const conjWorldTick = (conjStar.localTick + targetOuter) % 24;
  const targetMid = (conjWorldTick - conjAp.localTick + 24) % 24; // puts conjAp directly under conjStar!

  // Pick a different Mid aperture for the Inner Alidade Primary Needle (localTick = 0)
  const sightAp = midApertures[(midApertures.indexOf(conjAp) + 1) % midApertures.length];
  const targetInner = (sightAp.localTick + targetMid) % 24; // primary needle points directly through sightAp!
  const alignSumMod24 = (targetOuter + targetMid + targetInner) % 24;

  return {
    node1: { phases, cacheFootprint },
    node2: { vectors: mmuVectors },
    node3: { rttyCenter, rttyShift, rttyBaud, rttyInvert, rttyCode },
    node4: { holoZx, holoZy, holoAxy, holoCode },
    node5: { m00, m01, m10, m11, c0, c1, d0, d1, rU, rV, fwSeal },
    node6: {
      outerGlyphTicks,
      outerStars,
      midApertures,
      zenithGlyphName: zenithGlyph.name,
      conjStarName: conjStar.name,
      conjApName: conjAp.name,
      sightApName: sightAp.name,
      targetOuter,
      targetMid,
      targetInner,
      alignSumMod24,
    },
  };
}

// =========================================================================
// ARTIFACT & ORACLE BUILDERS (Zero Plaintext Leakage!)
// =========================================================================

/**
 * Node 1: Stateless 8-Set 2-Way LRU Cache Prime+Trigger+Probe Hardware Simulator.
 */
export function simulateCacheProbe(teamId, phaseIdx, primedSets) {
  const { node1 } = getAstrolabeKernelTeamSecrets(teamId);
  const p = Number(phaseIdx);
  if (!Number.isInteger(p) || p < 0 || p > 3) return null;
  const ph = node1.phases[p];
  const primed = new Set(Array.isArray(primedSets) ? primedSets.map(Number) : []);
  const rng = createPrng(teamId, `cache-jitter-${p}-${primed.size}`);

  const sets = [];
  for (let s = 0; s < 8; s++) {
    const isPrimed = primed.has(s);
    let w0Miss = !isPrimed;
    let w1Miss = !isPrimed;
    if (isPrimed) {
      if (s === ph.singleSet) {
        // Enclave loaded 1 line into this set -> evicts LRU Way 0 ONLY!
        w0Miss = true;
        w1Miss = false;
      } else if (s === ph.doubleSet) {
        // Enclave loaded 2 distinct lines into this set -> evicts BOTH Way 0 & Way 1!
        w0Miss = true;
        w1Miss = true;
      }
    }
    const cyc = (miss) => (miss ? 46 + (rng() % 11) : 3 + (rng() % 3));
    sets.push({
      set: s,
      primed: isPrimed,
      way0Cycles: cyc(w0Miss),
      way1Cycles: cyc(w1Miss),
    });
  }
  return { phase: p, sets };
}

/**
 * Node 3: Procedural 16-bit PCM Mono WAV (12,000 Hz) for Asynchronous 8N1 BFSK RTTY.
 * Frame: 250 ms Mark idle lead-in -> 6 ASCII bytes framed as [0 (START), b0..b7 LSB-first, 1, 1 (2 STOP)] -> 250 ms Mark tail.
 */
export function buildRttyWav(teamId) {
  const { node3 } = getAstrolabeKernelTeamSecrets(teamId);
  const sampleRate = 12000;
  const baud = node3.rttyBaud;
  const bitDur = 1 / baud;
  const halfShift = node3.rttyShift / 2;
  const fMark = node3.rttyInvert ? node3.rttyCenter - halfShift : node3.rttyCenter + halfShift;
  const fSpace = node3.rttyInvert ? node3.rttyCenter + halfShift : node3.rttyCenter - halfShift;

  // Build bit stream: 12 Mark idle bits + 6x(1 START + 8 data LSB-first + 2 STOP) + 12 Mark idle bits
  const bits = [];
  for (let i = 0; i < 12; i++) bits.push(1);
  for (let ci = 0; ci < node3.rttyCode.length; ci++) {
    const code = node3.rttyCode.charCodeAt(ci) & 0xff;
    bits.push(0); // START bit (SPACE)
    for (let b = 0; b < 8; b++) bits.push((code >>> b) & 1);
    bits.push(1, 1); // 2 STOP bits (MARK)
  }
  for (let i = 0; i < 12; i++) bits.push(1);

  const totalSamples = Math.round(bits.length * bitDur * sampleRate);
  const pcm = new Int16Array(totalSamples);
  const rng = createPrng(teamId, 'node3-rtty-noise');

  // Continuous-phase FSK (CPFSK) oscillator so transitions have zero click artifacts!
  let phase = 0;
  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const bIdx = Math.min(bits.length - 1, Math.floor(t / bitDur));
    const freq = bits[bIdx] === 1 ? fMark : fSpace;
    phase += (2 * Math.PI * freq) / sampleRate;
    const noise = ((rng() / 0xffffffff) * 2 - 1) * 0.025;
    const val = Math.max(-0.98, Math.min(0.98, 0.62 * Math.sin(phase) + noise));
    pcm[i] = Math.round(val * 32767);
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
    durationSec: Number((totalSamples / sampleRate).toFixed(3)),
    wavBuffer: buf,
  };
}

/**
 * Node 4: 2D Digital Fresnel Hologram (64x32 complex spatial field stored as quantized Int16 Re/Im).
 */
export function buildFresnelHologram(teamId) {
  const { node4 } = getAstrolabeKernelTeamSecrets(teamId);
  const W = 64;
  const H = 32;
  const mask = renderCodeMask(node4.holoCode, W, H, 2);
  const re = new Float64Array(W * H);
  const im = new Float64Array(W * H);
  for (let i = 0; i < mask.length; i++) re[i] = mask[i];

  // Forward 2D FFT -> apply secret astigmatic Fresnel phase -> Inverse 2D FFT
  fft2d(re, im, W, H, false);
  applyFresnelPhase(re, im, W, H, node4.holoZx, node4.holoZy, node4.holoAxy);
  fft2d(re, im, W, H, true);

  // Quantize Re and Im into Int16 (-32000..32000) for compact lossless-quality transmission
  let maxAbs = 1e-6;
  for (let i = 0; i < W * H; i++) {
    maxAbs = Math.max(maxAbs, Math.abs(re[i]), Math.abs(im[i]));
  }
  const packed = Buffer.alloc(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    packed.writeInt16LE(Math.round((re[i] / maxAbs) * 30000), i * 4);
    packed.writeInt16LE(Math.round((im[i] / maxAbs) * 30000), i * 4 + 2);
  }

  return {
    width: W,
    height: H,
    complexI16B64: packed.toString('base64'),
  };
}

/**
 * Node 5: Unlabeled astrolabe_fw.bin containing Firmware Seal + Celestial Astrolabe Ephemeris Clues.
 */
export function buildFirmwarePlaintext(teamId) {
  const { node5, node6 } = getAstrolabeKernelTeamSecrets(teamId);
  const lines = [
    'ASTROLABE_KERNEL_FIRMWARE_V4',
    'ARCH: CBIT-CAPSTONE-20',
    `FIRMWARE_SEAL: ${node5.fwSeal}`,
    '--- CELESTIAL CONJUNCTION EPHEMERIS ---',
    `OUTER_ZENITH_GLYPH: ${node6.zenithGlyphName}`,
    `CONJUNCTION_PAIR: ${node6.conjApName} UNDER ${node6.conjStarName}`,
    `ALIDADE_PRIMARY_SIGHT: ${node6.sightApName}`,
    `ALIGNMENT_SUM_MOD24: ${node6.alignSumMod24}`,
    'END_OF_FIRMWARE',
    '',
  ];
  return lines.join('\n');
}

export function buildFirmwareBin(teamId) {
  const { node5 } = getAstrolabeKernelTeamSecrets(teamId);
  const plain = Buffer.from(buildFirmwarePlaintext(teamId), 'utf8');
  return encodeFirmwareBlob(plain, node5);
}

/**
 * Node 6: Public Astrolabe Ring Geometry (zero target positions leaked!).
 */
export function buildAstrolabePublicSpec(teamId) {
  const { node6 } = getAstrolabeKernelTeamSecrets(teamId);
  return {
    ticks: 24,
    outerGlyphTicks: node6.outerGlyphTicks,
    outerStars: node6.outerStars,
    midApertures: node6.midApertures,
  };
}
