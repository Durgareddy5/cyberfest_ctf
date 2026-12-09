/**
 * CyberFest 2027 CTF — Challenge 11: Parallax Vault (Core Engine)
 *
 * Pure Logic / Perceptual Forensics / DSP / Visual Cryptography Engine.
 * 100% deterministic per teamId via HMAC-SHA256(FLAG_PEPPER).
 *
 * Nodes:
 *   1. ingress   — 3D Anamorphic Point-Cloud Constellation (zero plaintext on wire)
 *   2. kinetic   — 60 FPS Kinetic Motion-in-Noise Stroboscope (opaque masked bitmap)
 *   3. optics    — 7x7 Dual-Laser Mirror Optics Bench (D4 dihedral symmetries + ray tracer)
 *   4. signal    — Stereo Web-Audio Phase-Cancellation (L-R) + Bandpass Morse Beacon (.wav)
 *   5. probe     — Undocumented 4-Byte CBC Bit-Permutation Hardware Transducer + specimen.bin
 *   6. lightbox  — Naor-Shamir (3, 3) Visual Cryptography Lightbox (3 square 80x80 noise plates)
 */
import crypto from 'node:crypto';

export const CHALLENGE_SLUG = 'parallax-vault';
export const FLAG_BODY_PREFIX = 'parallax_vault';

function getFlagPepper() {
  return process.env.FLAG_PEPPER || 'cyberfest-2027-dev-pepper-change-me';
}

// Unambiguous 31-character alphabet (no 0/O or 1/I/L visual confusion)
const SAFE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

// Crisp 5x7 bitmap font for every character in SAFE_ALPHABET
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

const MORSE_MAP = {
  '2': '..---',
  '3': '...--',
  '4': '....-',
  '5': '.....',
  '6': '-....',
  '7': '--...',
  '8': '---..',
  '9': '----.',
  A: '.-',
  B: '-...',
  C: '-.-.',
  D: '-..',
  E: '.',
  F: '..-.',
  G: '--.',
  H: '....',
  J: '.---',
  K: '-.-',
  M: '--',
  N: '-.',
  P: '.--.',
  Q: '--.-',
  R: '.-.',
  S: '...',
  T: '-',
  U: '..-',
  V: '...-',
  W: '.--',
  X: '-..-',
  Y: '-.--',
  Z: '--..',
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

function rotl8(v, r) {
  const s = r & 7;
  return (((v << s) | (v >>> (8 - s))) & 0xff) >>> 0;
}

function rotr8(v, r) {
  const s = r & 7;
  return (((v >>> s) | (v << (8 - s))) & 0xff) >>> 0;
}

/**
 * Render an uppercase string onto a binary bitmap (Uint8Array of 0/1, width * height)
 */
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
  const byteLen = Math.ceil(grid.length / 8);
  const buf = Buffer.alloc(byteLen);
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

// ============================================================================
// NODE 3: 7x7 Dual-Laser Mirror Optics Bench (Curated Topologies + D4 Symmetry)
// Directions: 0 = Right (+c), 1 = Down (+r), 2 = Left (-c), 3 = Up (-r)
// Mirror states: 0 = '/' , 1 = '\' , 2 = transparent glass (passes straight)
// ============================================================================
const DR = [0, 1, 0, -1];
const DC = [1, 0, -1, 0];

// Reflection tables: '/' reflects Right<->Up (0<->3), Down<->Left (1<->2)
//                    '\' reflects Right<->Down (0<->1), Left<->Up (2<->3)
const REFLECT_SLASH = [3, 2, 1, 0];
const REFLECT_BACKSLASH = [1, 0, 3, 2];

// 6 guaranteed-solvable 7x7 dual-beam optical topologies (each expanded by 8 D4 symmetries x 2 color swaps = 96 distinct puzzles)
// Every topology uses 7 rotatable mounts (some shared or acting as pass-through glass decoys) + 4 obsidian baffles.
// Beam A & Beam B both bounce >= 3 times and weave around baffles without collision.
const OPTICS_TEMPLATES = [
  {
    // Beam A: (0,0)R -> (0,2)'\' -> (4,2)'/' -> (4,0)'\' -> (6,0)'/' -> (6,5) target
    // Wait: let's verify every path cleanly!
    // Beam A: enters (0,0) dir 0 (R) -> hits (0,2) '\' (D) -> hits (4,2) '\' (R) -> hits (4,5) '/' (U) -> hits (2,5) '\' (L? wait '/' goes R, '\' from U(3) goes L(2)) -> hits (2,1) -> wait let's trace exact coordinates!
    // Let's double check REFLECT:
    // dir 0 (R): '/' -> 3 (U), '\' -> 1 (D)
    // dir 1 (D): '/' -> 2 (L), '\' -> 0 (R)
    // dir 2 (L): '/' -> 1 (D), '\' -> 3 (U)
    // dir 3 (U): '/' -> 0 (R), '\' -> 2 (L)
    beamA: { r: 1, c: 0, dir: 0 },
    targetA: { r: 6, c: 5 },
    beamB: { r: 0, c: 6, dir: 1 },
    targetB: { r: 4, c: 0 },
    // B: (0,4)D -> (3,4)'/'(L) -> passes (3,2) glass -> hits (3,1)'/'(D)... wait let's make B hit (3,0) cleanly:
    // B: (0,4)D -> (2,4)'/'(L) -> (2,1)'\'(U? wait L + '\' = U(3)) -> (0,1)'/'(R)...
    // Easier: B: (0,4)D -> (3,4)'/'(L) -> (3,1)'\'(U) -> (0,1)... no, let's route B cleanly:
    // B: (0,5)D -> (3,5)'/'(L) -> (3,2)glass -> (3,0) targetB! (only 1 bounce - we want >= 3 bounces!)
    // Let's trace a crisp 3-bounce B:
    // B: (0,6)D -> (2,6)'/'(L) -> (2,3)'\'(U? no '/' goes D(1)) -> (4,3)'/'(L) -> (4,0) targetB!
    // Check crossings:
    // A cells: (1,0),(1,1),(1,2)[m0=\], (2,2),(3,2),(4,2),(5,2)[m1=\], (5,3),(5,4),(5,5)[m2=\], (6,5)[T_A]
    // B cells: (0,6),(1,6),(2,6)[m3=/], (2,5),(2,4),(2,3)[m4=/], (3,3),(4,3)[m5=/], (4,2)[glass m6! shared corridor with A!], (4,1),(4,0)[T_B]
    // OH!! (4,2) is a mount placed right at the intersection of A (going D) and B (going L) — it MUST be set to transparent glass (2)!
    // Plus add 1 extra decoy mount at (2,4) set to glass (2), or (5,4) glass!
    mounts: [
      { r: 1, c: 2, sol: 1 }, // '\'
      { r: 5, c: 2, sol: 1 }, // '\'
      { r: 5, c: 5, sol: 1 }, // '\'
      { r: 2, c: 6, sol: 0 }, // '/'
      { r: 2, c: 3, sol: 0 }, // '/'
      { r: 4, c: 3, sol: 0 }, // '/'
      { r: 4, c: 2, sol: 2 }, // glass (intersection!)
    ],
    baffles: [
      { r: 1, c: 4 },
      { r: 3, c: 5 },
      { r: 6, c: 2 },
      { r: 0, c: 1 },
    ],
  },
  {
    // Template 2:
    // A: (0,1)D -> (2,1)'\'(R) -> (2,5)'\'(D) -> (5,5)'/'(L) -> (5,0) targetA (3 bounces)
    // B: (6,2)U -> (4,2)'/'(R) -> (4,4)'/'(U) -> (1,4)'\'(L) -> (1,0) targetB (3 bounces)
    // Intersection of A and B:
    // A: (0,1),(1,1),(2,1)[m0=\], (2,2),(2,3),(2,4)[X!],(2,5)[m1=\], (3,5),(4,5),(5,5)[m2=/], (5,4),(5,3),(5,2)[X2!],(5,1),(5,0)[T_A]
    // B: (6,2),(5,2)[X2!],(4,2)[m3=/], (4,3),(4,4)[m4=/], (3,4),(2,4)[X!],(1,4)[m5=\], (1,3),(1,2),(1,1)[X3!],(1,0)[T_B]
    // DOUBLE INTERSECTION! Put glass mount at (2,4) AND let (5,2) & (1,1) be clean empty air!
    beamA: { r: 0, c: 1, dir: 1 },
    targetA: { r: 5, c: 0 },
    beamB: { r: 6, c: 2, dir: 3 },
    targetB: { r: 1, c: 0 },
    mounts: [
      { r: 2, c: 1, sol: 1 },
      { r: 2, c: 5, sol: 1 },
      { r: 5, c: 5, sol: 0 },
      { r: 4, c: 2, sol: 0 },
      { r: 4, c: 4, sol: 0 },
      { r: 1, c: 4, sol: 1 },
      { r: 2, c: 4, sol: 2 }, // glass intersection
    ],
    baffles: [
      { r: 3, c: 1 },
      { r: 0, c: 4 },
      { r: 6, c: 5 },
      { r: 3, c: 3 },
    ],
  },
  {
    // Template 3:
    // A: (3,0)R -> (3,3)'/'(U) -> (1,3)'/'(R) -> (1,6)'\'(D) -> (6,6) targetA (3 bounces)
    // B: (6,4)U -> (4,4)'\'(L) -> (4,1)'\'(U) -> (2,1)'/'(R) -> (2,5)'\'(D)... let's end B at (2,6) -> no, (1,6) is m2!
    // Let's end B at (0,5): (6,4)U -> (4,4)'\'(L) -> (4,1)'\'(U) -> (2,1)'/'(R) -> (2,5)'/'(U) -> (0,5) targetB (4 bounces!)
    // Check overlap:
    // A: (3,0),(3,1),(3,2),(3,3)[m0=/], (2,3)[X!],(1,3)[m1=/], (1,4),(1,5),(1,6)[m2=\], (2,6)..(6,6)[T_A]
    // B: (6,4),(5,4),(4,4)[m3=\], (4,3),(4,2),(4,1)[m4=\], (3,1)[X2],(2,1)[m5=/], (2,2),(2,3)[X!],(2,4),(2,5)[m6=/], (1,5)[X3],(0,5)[T_B]
    // All 7 mounts are active mirrors (0..6)! Even richer!
    beamA: { r: 3, c: 0, dir: 0 },
    targetA: { r: 6, c: 6 },
    beamB: { r: 6, c: 4, dir: 3 },
    targetB: { r: 0, c: 5 },
    mounts: [
      { r: 3, c: 3, sol: 0 },
      { r: 1, c: 3, sol: 0 },
      { r: 1, c: 6, sol: 1 },
      { r: 4, c: 4, sol: 1 },
      { r: 4, c: 1, sol: 1 },
      { r: 2, c: 1, sol: 0 },
      { r: 2, c: 5, sol: 0 },
    ],
    baffles: [
      { r: 5, c: 2 },
      { r: 0, c: 2 },
      { r: 3, c: 5 },
      { r: 5, c: 5 },
    ],
  },
  {
    // Template 4:
    // A: (0,2)D -> (4,2)'\'(R) -> (4,5)'/'(U) -> (1,5)'\'(L) -> (1,0) targetA (3 bounces)
    // B: (5,6)L -> (5,3)'\'(U) -> (2,3)'/'(R) -> (2,6)... wait let's route B to (6,1):
    // B: (5,6)L -> (5,3)'\'(U) -> (2,3)'\'(L) -> (2,1)'/'(D) -> (6,1) targetB (3 bounces)
    // Check overlaps:
    // A: (0,2)..(4,2)[m0=\], (4,3),(4,4),(4,5)[m1=/], (3,5),(2,5),(1,5)[m2=\], (1,4),(1,3),(1,2),(1,1),(1,0)[T_A]
    // B: (5,6),(5,5),(5,4),(5,3)[m3=\], (4,3)[X],(3,3),(2,3)[m4=\], (2,2)[X],(2,1)[m5=/], (3,1),(4,1),(5,1),(6,1)[T_B]
    // Put glass mount at (2,2) intersection!
    beamA: { r: 0, c: 2, dir: 1 },
    targetA: { r: 1, c: 0 },
    beamB: { r: 5, c: 6, dir: 2 },
    targetB: { r: 6, c: 1 },
    mounts: [
      { r: 4, c: 2, sol: 1 },
      { r: 4, c: 5, sol: 0 },
      { r: 1, c: 5, sol: 1 },
      { r: 5, c: 3, sol: 1 },
      { r: 2, c: 3, sol: 1 },
      { r: 2, c: 1, sol: 0 },
      { r: 2, c: 2, sol: 2 },
    ],
    baffles: [
      { r: 0, c: 5 },
      { r: 6, c: 4 },
      { r: 3, c: 0 },
      { r: 3, c: 4 },
    ],
  },
  {
    // Template 5:
    // A: (6,1)U -> (3,1)'/'(R) -> (3,4)'\'(D) -> (5,4)'\'(R) -> (5,6) targetA (3 bounces)
    // B: (0,3)D -> (1,3)'/'(L) -> (1,0)... wait let's give B 4 bounces!
    // B: (0,5)D -> (1,5)'/'(L) -> (1,2)'/'(D) -> (4,2)'\'(R) -> (4,6) targetB (3 bounces)
    // Check overlaps:
    // A: (6,1),(5,1),(4,1),(3,1)[m0=/], (3,2)[X],(3,3),(3,4)[m1=\], (4,4)[X],(5,4)[m2=\], (5,5),(5,6)[T_A]
    // B: (0,5),(1,5)[m3=/], (1,4),(1,3),(1,2)[m4=/], (2,2),(3,2)[X],(4,2)[m5=\], (4,3),(4,4)[X],(4,5),(4,6)[T_B]
    // Put glass mount at (3,2) intersection!
    beamA: { r: 6, c: 1, dir: 3 },
    targetA: { r: 5, c: 6 },
    beamB: { r: 0, c: 5, dir: 1 },
    targetB: { r: 4, c: 6 },
    mounts: [
      { r: 3, c: 1, sol: 0 },
      { r: 3, c: 4, sol: 1 },
      { r: 5, c: 4, sol: 1 },
      { r: 1, c: 5, sol: 0 },
      { r: 1, c: 2, sol: 0 },
      { r: 4, c: 2, sol: 1 },
      { r: 3, c: 2, sol: 2 },
    ],
    baffles: [
      { r: 0, c: 1 },
      { r: 2, c: 4 },
      { r: 6, c: 4 },
      { r: 2, c: 0 },
    ],
  },
  {
    // Template 6:
    // A: (2,6)L -> (2,4)'/'(D) -> (5,4)'/'(L) -> (5,1)'\'(U) -> (0,1) targetA (3 bounces)
    // B: (4,0)R -> (4,3)'/'(U) -> (1,3)'/'(R) -> (1,5)'\'(D) -> (6,5) targetB (3 bounces)
    // Check overlaps:
    // A: (2,6),(2,5)[X],(2,4)[m0=/], (3,4),(4,4),(5,4)[m1=/], (5,3),(5,2),(5,1)[m2=\], (4,1)[X],(3,1),(2,1),(1,1),(0,1)[T_A]
    // B: (4,0),(4,1)[X],(4,2),(4,3)[m3=/], (3,3),(2,3),(1,3)[m4=/], (1,4),(1,5)[m5=\], (2,5)[X],(3,5),(4,5),(5,5),(6,5)[T_B]
    // Put glass mount at (4,1) intersection!
    beamA: { r: 2, c: 6, dir: 2 },
    targetA: { r: 0, c: 1 },
    beamB: { r: 4, c: 0, dir: 0 },
    targetB: { r: 6, c: 5 },
    mounts: [
      { r: 2, c: 4, sol: 0 },
      { r: 5, c: 4, sol: 0 },
      { r: 5, c: 1, sol: 1 },
      { r: 4, c: 3, sol: 0 },
      { r: 1, c: 3, sol: 0 },
      { r: 1, c: 5, sol: 1 },
      { r: 4, c: 1, sol: 2 },
    ],
    baffles: [
      { r: 0, c: 4 },
      { r: 3, c: 2 },
      { r: 6, c: 2 },
      { r: 3, c: 6 },
    ],
  },
];

function transformCoord(r, c, rot90, flipX) {
  let nr = r;
  let nc = c;
  if (flipX) nc = 6 - nc;
  for (let i = 0; i < rot90; i++) {
    const tr = nc;
    const tc = 6 - nr;
    nr = tr;
    nc = tc;
  }
  return { r: nr, c: nc };
}

function transformDir(dir, rot90, flipX) {
  let d = dir;
  if (flipX) {
    if (d === 0) d = 2;
    else if (d === 2) d = 0;
  }
  d = (d + rot90) % 4;
  return d;
}

function transformMirrorSol(sol, rot90, flipX) {
  if (sol === 2) return 2;
  let s = sol;
  if (flipX) s = 1 - s;
  if (rot90 % 2 === 1) s = 1 - s;
  return s;
}

export function traceSingleBeam(gridSize, start, target, mounts, mirrorStates, baffles) {
  const baffleSet = new Set(baffles.map((b) => `${b.r},${b.c}`));
  const mountMap = new Map();
  mounts.forEach((m, i) => {
    mountMap.set(`${m.r},${m.c}`, Number(mirrorStates[i] ?? 2));
  });

  let r = start.r;
  let c = start.c;
  let dir = start.dir;
  const path = [{ r, c, dir }];
  const seen = new Set();
  let bounces = 0;
  let hitTarget = false;
  let hitBaffle = false;

  for (let step = 0; step < 64; step++) {
    const stateKey = `${r},${c},${dir}`;
    if (seen.has(stateKey)) break;
    seen.add(stateKey);

    if (baffleSet.has(`${r},${c}`)) {
      hitBaffle = true;
      break;
    }

    if (r === target.r && c === target.c && step > 0) {
      hitTarget = true;
      break;
    }

    const mState = mountMap.get(`${r},${c}`);
    if (mState === 0) {
      dir = REFLECT_SLASH[dir];
      bounces++;
    } else if (mState === 1) {
      dir = REFLECT_BACKSLASH[dir];
      bounces++;
    }

    const nr = r + DR[dir];
    const nc = c + DC[dir];
    if (nr < 0 || nr >= gridSize || nc < 0 || nc >= gridSize) break;
    r = nr;
    c = nc;
    path.push({ r, c, dir });
  }

  return { hitTarget, hitBaffle, bounces, path };
}

export function verifyOpticsBench(puzzle, mirrorStates) {
  if (!Array.isArray(mirrorStates) || mirrorStates.length !== puzzle.mounts.length) {
    return { solved: false, reason: 'Invalid mount array length.' };
  }
  const clean = mirrorStates.map((v) => {
    const n = Number(v);
    return n === 0 || n === 1 || n === 2 ? n : -1;
  });
  if (clean.some((v) => v < 0)) {
    return { solved: false, reason: 'Each mount state must be 0 (/), 1 (\\), or 2 (glass).' };
  }
  const resA = traceSingleBeam(7, puzzle.beamA, puzzle.targetA, puzzle.mounts, clean, puzzle.baffles);
  const resB = traceSingleBeam(7, puzzle.beamB, puzzle.targetB, puzzle.mounts, clean, puzzle.baffles);
  const solved = resA.hitTarget && resB.hitTarget && !resA.hitBaffle && !resB.hitBaffle && resA.bounces >= 2 && resB.bounces >= 2;
  return { solved, resA, resB };
}

export function buildOpticsBench(teamId) {
  const rng = makeRng(teamId, 'node3-optics');
  const tpl = OPTICS_TEMPLATES[rng.nextU32() % OPTICS_TEMPLATES.length];
  const rot90 = rng.nextInt(0, 3);
  const flipX = rng.nextInt(0, 1) === 1;
  const swapColors = rng.nextInt(0, 1) === 1;

  const rawBeamA = {
    ...transformCoord(tpl.beamA.r, tpl.beamA.c, rot90, flipX),
    dir: transformDir(tpl.beamA.dir, rot90, flipX),
  };
  const rawTargetA = transformCoord(tpl.targetA.r, tpl.targetA.c, rot90, flipX);
  const rawBeamB = {
    ...transformCoord(tpl.beamB.r, tpl.beamB.c, rot90, flipX),
    dir: transformDir(tpl.beamB.dir, rot90, flipX),
  };
  const rawTargetB = transformCoord(tpl.targetB.r, tpl.targetB.c, rot90, flipX);

  const mounts = tpl.mounts.map((m) => ({
    ...transformCoord(m.r, m.c, rot90, flipX),
    sol: transformMirrorSol(m.sol, rot90, flipX),
  }));
  const baffles = tpl.baffles.map((b) => transformCoord(b.r, b.c, rot90, flipX));

  const solutionStates = mounts.map((m) => m.sol);
  // Scramble initial mount states so every mount starts displaced from its solution
  const initialStates = mounts.map((m) => (m.sol + rng.nextInt(1, 2)) % 3);

  const puzzle = {
    gridSize: 7,
    beamA: swapColors ? rawBeamB : rawBeamA,
    targetA: swapColors ? rawTargetB : rawTargetA,
    beamB: swapColors ? rawBeamA : rawBeamB,
    targetB: swapColors ? rawTargetA : rawTargetB,
    mounts: mounts.map(({ r, c }) => ({ r, c })),
    baffles,
    initialStates,
  };

  return { puzzle, solutionStates };
}

// ============================================================================
// NODE 5: Undocumented 4-Byte CBC Bit-Permutation Hardware Transducer
// ============================================================================
export function transduceStream(plainBuf, params) {
  const padLen = (4 - (plainBuf.length % 4)) % 4;
  const padded = padLen ? Buffer.concat([plainBuf, Buffer.alloc(padLen, 0x20)]) : Buffer.from(plainBuf);
  const out = Buffer.alloc(padded.length);
  let prev = Buffer.from([0, 0, 0, 0]);

  for (let off = 0; off < padded.length; off += 4) {
    const x = [
      padded[off] ^ prev[0],
      padded[off + 1] ^ prev[1],
      padded[off + 2] ^ prev[2],
      padded[off + 3] ^ prev[3],
    ];
    const y = Buffer.alloc(4);
    for (let i = 0; i < 4; i++) {
      y[i] = rotl8(x[params.perm[i]], params.rots[i]) ^ params.xorKey[i];
    }
    y.copy(out, off);
    prev = y;
  }
  return out;
}

export function invertTransduceStream(cipherBuf, params) {
  if (cipherBuf.length % 4 !== 0) {
    throw new Error('Cipher length must be a multiple of 4 bytes.');
  }
  const out = Buffer.alloc(cipherBuf.length);
  let prev = Buffer.from([0, 0, 0, 0]);

  for (let off = 0; off < cipherBuf.length; off += 4) {
    const c = cipherBuf.subarray(off, off + 4);
    const x = [0, 0, 0, 0];
    for (let i = 0; i < 4; i++) {
      const u = rotr8(c[i] ^ params.xorKey[i], params.rots[i]);
      x[params.perm[i]] = u;
    }
    for (let i = 0; i < 4; i++) {
      out[off + i] = x[i] ^ prev[i];
    }
    prev = Buffer.from(c);
  }
  return out;
}

// ============================================================================
// MASTER TEAM SECRETS GENERATOR
// ============================================================================
export function getParallaxVaultTeamSecrets(teamId) {
  const rng = makeRng(teamId, 'master-secrets');

  // Node 1: 3D Anamorphic Constellation
  const constellationCode = randomSafeCode(rng, 4);
  const targetYawDeg = rng.pick([
    rng.nextInt(32, 148),
    rng.nextInt(212, 328),
  ]);
  const targetPitchDeg = rng.pick([
    rng.nextInt(-52, -24),
    rng.nextInt(24, 52),
  ]);
  const initYawDeg = (targetYawDeg + rng.nextInt(95, 165)) % 360;
  const initPitchDeg = targetPitchDeg > 0 ? rng.nextInt(-36, -12) : rng.nextInt(12, 36);

  // Node 2: Kinetic Motion-in-Noise Stroboscope
  const kineticCode = randomSafeCode(rng, 4);
  const kineticOffsetX = rng.nextInt(-8, 8);
  const kineticOffsetY = rng.nextInt(-5, 5);
  const kineticMaskSeedHex = deriveSeed(teamId, 'kinetic-mask-seed').subarray(0, 8).toString('hex');

  // Node 3: Optics Bench
  const optics = buildOpticsBench(teamId);
  const opticsRelayTag = `OPT-${deriveSeed(teamId, 'optics-tag').subarray(0, 3).toString('hex').toUpperCase()}`;

  // Node 4: Stereo Phase-Cancellation Signal
  const signalCode = randomSafeCode(rng, 4);
  const carrierOptions = [680, 740, 800, 860, 920, 980, 1040, 1100, 1160, 1220, 1280];
  const carrierHz = rng.pick(carrierOptions);
  const decoyOptions = [420, 510, 1460, 1620];
  const decoyHz = rng.pick(decoyOptions);

  // Node 5: Hardware Transducer + specimen.bin
  const specimenKey = deriveSeed(teamId, 'specimen-key').subarray(0, 4).toString('hex');
  // Non-identity permutation of [0, 1, 2, 3]
  const nonIdPerms = [
    [1, 2, 3, 0],
    [2, 3, 0, 1],
    [3, 0, 1, 2],
    [1, 0, 3, 2],
    [2, 0, 3, 1],
    [3, 1, 0, 2],
    [2, 1, 3, 0],
    [1, 3, 0, 2],
    [3, 2, 1, 0],
  ];
  const perm = rng.pick(nonIdPerms);
  const rotPool = [1, 2, 3, 5, 6, 7];
  const rots = [
    rng.pick(rotPool),
    rng.pick(rotPool),
    rng.pick(rotPool),
    rng.pick(rotPool),
  ];
  const xorKey = [
    rng.nextInt(17, 239),
    rng.nextInt(17, 239),
    rng.nextInt(17, 239),
    rng.nextInt(17, 239),
  ];
  const transducerParams = { perm, rots, xorKey };

  // Node 6: Naor-Shamir (3, 3) Visual Cryptography Lightbox
  const lightboxGlyph = randomSafeCode(rng, 4);
  const targetRot1 = rng.pick([90, 180, 270]);
  const offsetChoices = [-11, -10, -9, -8, -7, -6, -5, 5, 6, 7, 8, 9, 10, 11];
  const targetDx1 = rng.pick(offsetChoices);
  const targetDy1 = rng.pick(offsetChoices);
  const targetDx2 = rng.pick(offsetChoices);
  const targetDy2 = rng.pick(offsetChoices);

  return {
    constellationCode,
    targetYawDeg,
    targetPitchDeg,
    initYawDeg,
    initPitchDeg,
    kineticCode,
    kineticOffsetX,
    kineticOffsetY,
    kineticMaskSeedHex,
    optics,
    opticsRelayTag,
    signalCode,
    carrierHz,
    decoyHz,
    specimenKey,
    transducerParams,
    lightboxGlyph,
    lightbox: {
      size: 80,
      targetRot1,
      targetDx1,
      targetDy1,
      targetDx2,
      targetDy2,
    },
  };
}

// ============================================================================
// NODE 1 ARTIFACT: 3D Anamorphic Point-Cloud Constellation (Zero Plaintext!)
// ============================================================================
export function buildAnamorphicPointCloud(teamId) {
  const sec = getParallaxVaultTeamSecrets(teamId);
  const rng = makeRng(teamId, 'node1-cloud');

  const yaw = (sec.targetYawDeg * Math.PI) / 180;
  const pitch = (sec.targetPitchDeg * Math.PI) / 180;

  // Orthonormal viewing basis at (targetYaw, targetPitch)
  // Camera looks from +forward toward origin, so screen-right = [cos(yaw), 0, -sin(yaw)],
  // screen-up = [-sin(pitch)*sin(yaw), cos(pitch), -sin(pitch)*cos(yaw)]
  const fx = Math.cos(pitch) * Math.sin(yaw);
  const fy = Math.sin(pitch);
  const fz = Math.cos(pitch) * Math.cos(yaw);

  const rx = Math.cos(yaw);
  const ry = 0;
  const rz = -Math.sin(yaw);

  const ux = -Math.sin(pitch) * Math.sin(yaw);
  const uy = Math.cos(pitch);
  const uz = -Math.sin(pitch) * Math.cos(yaw);

  const chars = sec.constellationCode.split('');
  const totalCols = 4 * 5 + 3 * 2; // 26 columns
  const totalRows = 7;

  const points = [];
  chars.forEach((ch, ci) => {
    const glyph = FONT_5X7[ch];
    if (!glyph) return;
    const colBase = ci * 7;
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 5; c++) {
        if (glyph[r][c] !== '1') continue;
        // 3 depth-extruded stars per glyph pixel for dense unmistakable readability when aligned
        for (let k = 0; k < 3; k++) {
          const x2d = (((colBase + c) / (totalCols - 1)) - 0.5) * 2.15 + (rng.nextFloat() - 0.5) * 0.022;
          const y2d = (0.5 - (r / (totalRows - 1))) * 0.72 + (rng.nextFloat() - 0.5) * 0.022;
          const depth = (rng.nextFloat() - 0.5) * 3.1;
          const px = rx * x2d + ux * y2d + fx * depth;
          const py = ry * x2d + uy * y2d + fy * depth;
          const pz = rz * x2d + uz * y2d + fz * depth;
          points.push([
            Math.round(px * 1000) / 1000,
            Math.round(py * 1000) / 1000,
            Math.round(pz * 1000) / 1000,
          ]);
        }
      }
    }
  });

  // Add subtle corner registration bracket (4 tiny dots above top-left of char 0) so front vs mirrored back is obvious
  for (let i = 0; i < 4; i++) {
    const x2d = -1.16 + i * 0.06;
    const y2d = 0.49;
    const depth = (rng.nextFloat() - 0.5) * 2.4;
    points.push([
      Math.round((rx * x2d + ux * y2d + fx * depth) * 1000) / 1000,
      Math.round((ry * x2d + uy * y2d + fy * depth) * 1000) / 1000,
      Math.round((rz * x2d + uz * y2d + fz * depth) * 1000) / 1000,
    ]);
  }

  // Add 48 sparse ambient starfield points on outer shell
  for (let i = 0; i < 48; i++) {
    const theta = rng.nextFloat() * Math.PI * 2;
    const phi = Math.acos(2 * rng.nextFloat() - 1);
    const rad = 1.25 + rng.nextFloat() * 0.75;
    points.push([
      Math.round(rad * Math.sin(phi) * Math.cos(theta) * 1000) / 1000,
      Math.round(rad * Math.cos(phi) * 1000) / 1000,
      Math.round(rad * Math.sin(phi) * Math.sin(theta) * 1000) / 1000,
    ]);
  }

  return {
    points: rng.shuffle(points),
    initYawDeg: sec.initYawDeg,
    initPitchDeg: sec.initPitchDeg,
  };
}

// ============================================================================
// NODE 2 ARTIFACT: Kinetic Motion-in-Noise Stroboscope Bitmap (Zero Plaintext!)
// ============================================================================
export function buildKineticNoisePayload(teamId) {
  const sec = getParallaxVaultTeamSecrets(teamId);
  const width = 104;
  const height = 40;
  const bitmap = renderTextBitmap(sec.kineticCode, width, height, 2, 2, 6, sec.kineticOffsetX, sec.kineticOffsetY);
  const packed = packBits(bitmap);

  // Light stream-XOR obfuscation with seed so raw base64 is non-obvious on the wire
  let s = parseInt(sec.kineticMaskSeedHex.slice(0, 8), 16) >>> 0;
  const masked = Buffer.alloc(packed.length);
  for (let i = 0; i < packed.length; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    masked[i] = packed[i] ^ ((s >>> 24) & 0xff);
  }

  return {
    width,
    height,
    seedHex: sec.kineticMaskSeedHex.slice(0, 8),
    maskedBitsB64: masked.toString('base64'),
  };
}

// ============================================================================
// NODE 4 ARTIFACT: Stereo 16-bit PCM WAV with Common-Mode Jamming + Differential Morse
// ============================================================================
export function buildStereoPhaseWav(teamId) {
  const sec = getParallaxVaultTeamSecrets(teamId);
  const rng = makeRng(teamId, 'node4-audio');

  const sampleRate = 16000;
  const dotSamples = Math.round(sampleRate * 0.095); // 95 ms dot
  const dashSamples = dotSamples * 3;               // 285 ms dash
  const intraGap = dotSamples;                      // 95 ms
  const letterGap = Math.round(sampleRate * 0.34);  // 340 ms between letters
  const leadSamples = Math.round(sampleRate * 0.45);
  const trailSamples = Math.round(sampleRate * 0.55);
  const rampSamples = Math.round(sampleRate * 0.008); // 8 ms raised cosine ramp

  // Build Morse envelope schedule
  const segments = [];
  let cursor = leadSamples;
  const chars = sec.signalCode.split('');
  chars.forEach((ch, ci) => {
    const code = MORSE_MAP[ch] || '';
    for (let si = 0; si < code.length; si++) {
      const dur = code[si] === '-' ? dashSamples : dotSamples;
      segments.push({ start: cursor, end: cursor + dur });
      cursor += dur + (si < code.length - 1 ? intraGap : 0);
    }
    if (ci < chars.length - 1) cursor += letterGap;
  });
  const totalSamples = cursor + trailSamples;

  const envelope = new Float32Array(totalSamples);
  for (const seg of segments) {
    for (let n = seg.start; n < seg.end && n < totalSamples; n++) {
      let gain = 1.0;
      const distStart = n - seg.start;
      const distEnd = seg.end - 1 - n;
      if (distStart < rampSamples) {
        gain = 0.5 * (1 - Math.cos((Math.PI * distStart) / rampSamples));
      } else if (distEnd < rampSamples) {
        gain = 0.5 * (1 - Math.cos((Math.PI * distEnd) / rampSamples));
      }
      envelope[n] = gain;
    }
  }

  // Generate stereo 16-bit PCM WAV buffer
  const dataBytes = totalSamples * 4; // 2 channels * 2 bytes/sample
  const wav = Buffer.alloc(44 + dataBytes);
  wav.write('RIFF', 0, 4, 'ascii');
  wav.writeUInt32LE(36 + dataBytes, 4);
  wav.write('WAVE', 8, 4, 'ascii');
  wav.write('fmt ', 12, 4, 'ascii');
  wav.writeUInt32LE(16, 16); // PCM chunk size
  wav.writeUInt16LE(1, 20);  // PCM format
  wav.writeUInt16LE(2, 22);  // Stereo (2 channels)
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * 4, 28); // ByteRate
  wav.writeUInt16LE(4, 32);  // BlockAlign
  wav.writeUInt16LE(16, 34); // BitsPerSample
  wav.write('data', 36, 4, 'ascii');
  wav.writeUInt32LE(dataBytes, 40);

  const twoPi = Math.PI * 2;
  const carrierW = (twoPi * sec.carrierHz) / sampleRate;
  const decoyW = (twoPi * sec.decoyHz) / sampleRate;
  const decoy2W = (twoPi * (sec.decoyHz * 1.47)) / sampleRate;

  // Simple low-pass smoothed broadband jammer (common-mode identical on L and R!)
  let lp = 0;
  let off = 44;
  for (let n = 0; n < totalSamples; n++) {
    const white = rng.nextFloat() * 2 - 1;
    lp = lp * 0.55 + white * 0.45;
    const decoy =
      0.24 * Math.sin(decoyW * n) +
      0.14 * Math.sin(decoy2W * n + 0.7) * (0.6 + 0.4 * Math.sin((twoPi * 3.2 * n) / sampleRate));
    const jam = 0.34 * lp + decoy; // Loud common-mode interference identical on L & R

    const sig = 0.28 * envelope[n] * Math.sin(carrierW * n); // Differential Morse beacon (+ on L, - on R)

    const left = Math.max(-0.98, Math.min(0.98, jam + sig));
    const right = Math.max(-0.98, Math.min(0.98, jam - sig));

    wav.writeInt16LE(Math.round(left * 32767), off);
    wav.writeInt16LE(Math.round(right * 32767), off + 2);
    off += 4;
  }

  return wav;
}

// ============================================================================
// NODE 5 ARTIFACT: Unlabeled specimen.bin (CBC Transduced Plaintext Record)
// ============================================================================
export function buildSpecimenPlaintext(teamId) {
  const sec = getParallaxVaultTeamSecrets(teamId);
  const lb = sec.lightbox;
  const lines = [
    'PARALLAX-VAULT // CALIBRATION RECORD',
    `SPECIMEN_KEY=${sec.specimenKey}`,
    `PLATE_ALPHA_ROT=${lb.targetRot1}`,
    `PLATE_ALPHA_SHIFT=${lb.targetDx1},${lb.targetDy1}`,
    `PLATE_BETA_SHIFT=${lb.targetDx2},${lb.targetDy2}`,
    'END_CALIBRATION',
  ].join('\n') + '\n';

  // Pad cleanly with trailing newlines/spaces to exact multiple of 4 bytes (192 bytes)
  const raw = Buffer.from(lines, 'utf8');
  const targetLen = Math.max(192, Math.ceil(raw.length / 4) * 4);
  const padded = Buffer.alloc(targetLen, 0x20);
  raw.copy(padded, 0);
  padded[targetLen - 1] = 0x0a;
  return padded;
}

export function buildSpecimenBin(teamId) {
  const sec = getParallaxVaultTeamSecrets(teamId);
  const plain = buildSpecimenPlaintext(teamId);
  return transduceStream(plain, sec.transducerParams);
}

// ============================================================================
// NODE 6 ARTIFACT: Naor-Shamir (3, 3) Visual Cryptography Lightbox (80x80 Square)
// ============================================================================
export function getRotatedPixel(grid, size, rotDeg, x, y) {
  const r = ((rotDeg % 360) + 360) % 360;
  if (r === 0) return grid[y * size + x];
  if (r === 90) return grid[(size - 1 - x) * size + y];
  if (r === 180) return grid[(size - 1 - y) * size + (size - 1 - x)];
  if (r === 270) return grid[x * size + (size - 1 - y)];
  return grid[y * size + x];
}

export function buildNaorShamirPlates(teamId) {
  const sec = getParallaxVaultTeamSecrets(teamId);
  const rng = makeRng(teamId, 'node6-naor-shamir');
  const N = sec.lightbox.size; // 80
  const totalPixels = N * N;

  // Render 4-char lightboxGlyph centered inside [14..65] x [29..50] (52 x 21 px) — guaranteed inside overlap!
  // 4 chars * (5*2=10px) + 3 * 4px gaps = 52px wide; 7*3 = 21px tall
  const secretGrid = renderTextBitmap(sec.lightboxGlyph, N, N, 2, 3, 4, 0, 0);

  // Plate 3 (Gamma — anchored) & Plate 1 (Alpha — raw pre-rotation) are 100% i.i.d. Bernoulli(0.5) random bits
  const plate3 = new Uint8Array(totalPixels);
  const plate1 = new Uint8Array(totalPixels);
  const plate2 = new Uint8Array(totalPixels);

  for (let i = 0; i < totalPixels; i++) {
    plate3[i] = rng.nextU32() & 1;
    plate1[i] = rng.nextU32() & 1;
    plate2[i] = rng.nextU32() & 1;
  }

  const { targetRot1, targetDx1, targetDy1, targetDx2, targetDy2 } = sec.lightbox;

  // For every canvas coordinate (x, y) covered by all 3 plates at target alignment:
  //   plate1_aligned(x, y) ^ plate2_aligned(x, y) ^ plate3(x, y) == secretGrid(x, y)
  // Solve for plate2[sy2 * N + sx2]:
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const sx1 = x - targetDx1;
      const sy1 = y - targetDy1;
      const sx2 = x - targetDx2;
      const sy2 = y - targetDy2;
      if (sx1 >= 0 && sx1 < N && sy1 >= 0 && sy1 < N && sx2 >= 0 && sx2 < N && sy2 >= 0 && sy2 < N) {
        const b1 = getRotatedPixel(plate1, N, targetRot1, sx1, sy1);
        const b3 = plate3[y * N + x];
        plate2[sy2 * N + sx2] = b1 ^ b3 ^ secretGrid[y * N + x];
      }
    }
  }

  return {
    size: N,
    plateAlphaB64: packBits(plate1).toString('base64'),
    plateBetaB64: packBits(plate2).toString('base64'),
    plateGammaB64: packBits(plate3).toString('base64'),
  };
}
