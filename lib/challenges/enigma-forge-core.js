/**
 * CyberFest 2027 CTF — Challenge 15: Enigma Forge (Core Engine)
 *
 * Pure Cryptography / Mechanical Cipher Wheels / Malus Polarization / Plugboard Logic /
 * Polyphonic Harmonic Synthesis / 2-Round Feistel Oracle / Modular Epicyclic Gears.
 * 100% deterministic per teamId via HMAC-SHA256(FLAG_PEPPER).
 *
 * Nodes:
 *   1. ingress   — Dual-Rotor Concentric Brass Cipher Disk (even/odd independent rotor crib cracking)
 *   2. polarizer — Malus's Law Optical Polarization Plate (I = cos^2(theta - alpha), hidden angle)
 *   3. plugboard — 8-Socket Enigma Steckerbrett Patch-Cable Switchboard (coupled involution oracle)
 *   4. chord     — Polyphonic Acoustic Harmonic Chord Bench (16 kHz .wav + 10 tuning forks)
 *   5. forge     — Unlabeled 2-Round 32-Bit Balanced Feistel Keyblock (forge_key.blk + live oracle)
 *   6. gears     — Coupled 3-Wheel Epicyclic Planetary Gear Vault (zero timer, unimodular Z/12Z)
 */
import crypto from 'node:crypto';

export const CHALLENGE_SLUG = 'enigma-forge';
export const FLAG_BODY_PREFIX = 'enigma_forge';

function getFlagPepper() {
  return process.env.FLAG_PEPPER || 'cyberfest-2027-dev-pepper-change-me';
}

const SAFE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ'; // 23 unambiguous uppercase letters (no I/L/O)
const SAFE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const ALPHA26 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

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

function randomCodeFrom(rng, alphabet, len) {
  let out = '';
  for (let i = 0; i < len; i++) {
    out += alphabet[rng.nextU32() % alphabet.length];
  }
  return out;
}

export function renderTextBitmap(text, width, height, scaleX = 2, scaleY = 2, charGap = 4) {
  const grid = new Uint8Array(width * height);
  const chars = String(text).toUpperCase().split('');
  const charW = 5 * scaleX;
  const charH = 7 * scaleY;
  const totalW = chars.length * charW + Math.max(0, chars.length - 1) * charGap;
  const startX = Math.floor((width - totalW) / 2);
  const startY = Math.floor((height - charH) / 2);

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

// ============================================================================
// NODE 1 HELPER: Dual-Rotor Concentric Brass Cipher Disk
//   Even character indices use Rotor A (wiringA shifted by shiftA)
//   Odd  character indices use Rotor B (wiringB shifted by shiftB)
//   Encrypt: plain char idx p -> cipher char = wiring[(p + shift) % 26]
//   Decrypt: cipher char c -> idx q = wiring.indexOf(c) -> plain = ALPHA26[(q - shift + 26) % 26]
// ============================================================================
export function encryptDualRotor(plain, wiringA, shiftA, wiringB, shiftB) {
  let out = '';
  for (let i = 0; i < plain.length; i++) {
    const p = ALPHA26.indexOf(plain[i]);
    if (p < 0) { out += plain[i]; continue; }
    if (i % 2 === 0) out += wiringA[(p + shiftA) % 26];
    else out += wiringB[(p + shiftB) % 26];
  }
  return out;
}

export function decryptDualRotor(cipher, wiringA, shiftA, wiringB, shiftB) {
  let out = '';
  for (let i = 0; i < cipher.length; i++) {
    const wiring = i % 2 === 0 ? wiringA : wiringB;
    const shift = i % 2 === 0 ? shiftA : shiftB;
    const q = wiring.indexOf(cipher[i]);
    if (q < 0) { out += cipher[i]; continue; }
    out += ALPHA26[(q - shift + 26) % 26];
  }
  return out;
}

// ============================================================================
// NODE 3 HELPER: 8-Socket Enigma Steckerbrett Patch-Cable Involution Evaluator
// ============================================================================
export function evaluatePlugboardPairs(secretPairs, submittedPairs) {
  if (!Array.isArray(submittedPairs) || submittedPairs.length !== 4) {
    return { valid: false, matched: 0, reason: 'Connect all 8 sockets into 4 disjoint patch cables.' };
  }
  const seen = new Set();
  const normSub = new Set();
  for (const pair of submittedPairs) {
    if (!Array.isArray(pair) || pair.length !== 2) {
      return { valid: false, matched: 0, reason: 'Invalid cable format.' };
    }
    const a = Number(pair[0]);
    const b = Number(pair[1]);
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || a > 7 || b < 0 || b > 7 || a === b) {
      return { valid: false, matched: 0, reason: 'Socket indices must be distinct integers 0..7.' };
    }
    if (seen.has(a) || seen.has(b)) {
      return { valid: false, matched: 0, reason: 'Each socket can hold at most one cable.' };
    }
    seen.add(a);
    seen.add(b);
    normSub.add(a < b ? `${a}-${b}` : `${b}-${a}`);
  }
  const secretSet = new Set(secretPairs.map(([a, b]) => (a < b ? `${a}-${b}` : `${b}-${a}`)));
  let matched = 0;
  for (const k of normSub) {
    if (secretSet.has(k)) matched++;
  }
  return { valid: true, matched, solved: matched === 4 };
}

// ============================================================================
// NODE 4 CONSTANTS: 10 Non-Harmonic Crystal Tuning Fork Frequencies (Hz)
// ============================================================================
export const FORK_FREQS = [320, 410, 500, 590, 680, 770, 860, 950, 1040, 1130];

// ============================================================================
// NODE 5 HELPER: 2-Round Balanced 32-Bit Feistel Block Cipher
//   Split 4-byte block into big-endian uint16 (L0, R0):
//     L1 = R0,  R1 = L0 ^ ((R0 + K1) & 0xFFFF)
//     L2 = R1,  R2 = L1 ^ ((R1 + K2) & 0xFFFF)
// ============================================================================
export function feistelEncryptStream(plainBuf, params) {
  const padLen = (4 - (plainBuf.length % 4)) % 4;
  const padded = padLen ? Buffer.concat([plainBuf, Buffer.alloc(padLen, 0x20)]) : Buffer.from(plainBuf);
  const out = Buffer.alloc(padded.length);
  for (let off = 0; off < padded.length; off += 4) {
    const l0 = padded.readUInt16BE(off);
    const r0 = padded.readUInt16BE(off + 2);
    const l1 = r0;
    const r1 = (l0 ^ ((r0 + params.k1) & 0xffff)) & 0xffff;
    const l2 = r1;
    const r2 = (l1 ^ ((r1 + params.k2) & 0xffff)) & 0xffff;
    out.writeUInt16BE(l2, off);
    out.writeUInt16BE(r2, off + 2);
  }
  return out;
}

export function feistelDecryptStream(cipherBuf, params) {
  if (cipherBuf.length % 4 !== 0) throw new Error('Feistel stream must be a multiple of 4 bytes.');
  const out = Buffer.alloc(cipherBuf.length);
  for (let off = 0; off < cipherBuf.length; off += 4) {
    const l2 = cipherBuf.readUInt16BE(off);
    const r2 = cipherBuf.readUInt16BE(off + 2);
    const r1 = l2;
    const l1 = (r2 ^ ((r1 + params.k2) & 0xffff)) & 0xffff;
    const r0 = l1;
    const l0 = (r1 ^ ((r0 + params.k1) & 0xffff)) & 0xffff;
    out.writeUInt16BE(l0, off);
    out.writeUInt16BE(r0, off + 2);
  }
  return out;
}

// ============================================================================
// NODE 6 CONSTANTS: Unimodular (det = +/-1) 3x3 Coupled Gear Matrices over Z/12Z
// Each entry cranks[k] = [dA, dB, dC] applied to Gears A, B, C mod 12
// ============================================================================
const GEAR_MATRICES = [
  // Mat 0: det = +1
  [[1, 1, 0], [0, 1, 1], [1, 2, 2]],
  // Mat 1: det = +1
  [[1, 1, 1], [0, 1, 1], [1, 0, 1]],
  // Mat 2: det = -1
  [[2, 1, 0], [1, 1, 1], [0, 1, 1]],
  // Mat 3: det = +1
  [[1, 2, 1], [0, 1, 2], [1, 1, 0]],
];

export function evaluateGearVault(gearSpec, crankCounts) {
  const pos = gearSpec.initPos.slice();
  for (let k = 0; k < 3; k++) {
    const turns = Math.round(Number(crankCounts[k]) || 0);
    for (let g = 0; g < 3; g++) {
      pos[g] = (((pos[g] + turns * gearSpec.cranks[k][g]) % 12) + 12) % 12;
    }
  }
  const aligned = pos.every((v, i) => v === gearSpec.targetPos[i]);
  return { pos, aligned };
}

// ============================================================================
// MASTER TEAM SECRETS GENERATOR
// ============================================================================
export function getEnigmaForgeTeamSecrets(teamId) {
  const rng = makeRng(teamId, 'master-secrets');

  // Node 1: Dual-Rotor Concentric Brass Cipher Disk
  const rotorCode = randomCodeFrom(rng, SAFE_LETTERS, 4);
  const fullPlain = `FORGE${rotorCode}`; // 9 letters: F(0) O(1) R(2) G(3) E(4) + 4-char code
  const wiringA = rng.shuffle(ALPHA26.split('')).join('');
  const wiringB = rng.shuffle(ALPHA26.split('')).join('');
  const shiftA = rng.nextInt(3, 23);
  const shiftB = rng.nextInt(3, 23);
  const cipherText = encryptDualRotor(fullPlain, wiringA, shiftA, wiringB, shiftB);

  // Node 2: Malus's Law Optical Polarization Plate
  const polarCode = randomCodeFrom(rng, SAFE_ALPHABET, 4);
  const polarDecoy = randomCodeFrom(rng, SAFE_ALPHABET, 4);
  const polarAngleDeg = rng.nextInt(15, 165);

  // Node 3: 8-Socket Enigma Steckerbrett Plugboard (4 disjoint pairs)
  const perm8 = rng.shuffle([0, 1, 2, 3, 4, 5, 6, 7]);
  const secretPairs = [
    [perm8[0], perm8[1]].sort((a, b) => a - b),
    [perm8[2], perm8[3]].sort((a, b) => a - b),
    [perm8[4], perm8[5]].sort((a, b) => a - b),
    [perm8[6], perm8[7]].sort((a, b) => a - b),
  ];
  const plugboardTag = `PB-${deriveSeed(teamId, 'plugboard-tag').subarray(0, 3).toString('hex').toUpperCase()}`;

  // Node 4: Polyphonic Acoustic Harmonic Chord Bench (4 distinct forks out of 10)
  const chordForks = rng.shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]).slice(0, 4).sort((a, b) => a - b);
  const chordTag = `CH-${chordForks.join('')}`;

  // Node 5: 2-Round Balanced 32-Bit Feistel Keyblock (forge_key.blk)
  const forgeKey = deriveSeed(teamId, 'forge-key').subarray(0, 4).toString('hex');
  const feistelParams = {
    k1: rng.nextInt(0x1234, 0xeeef),
    k2: rng.nextInt(0x1234, 0xeeef),
  };

  // Node 6: Coupled 3-Wheel Epicyclic Planetary Gear Vault (mod 12)
  const cranks = rng.pick(GEAR_MATRICES);
  const initPos = [rng.nextInt(0, 11), rng.nextInt(0, 11), rng.nextInt(0, 11)];
  // Pick a guaranteed non-zero secret crank solution vector [c1, c2, c3] in [1..11]
  const secretCranks = [rng.nextInt(1, 11), rng.nextInt(1, 11), rng.nextInt(1, 11)];
  const targetPos = [0, 1, 2].map((g) => {
    let v = initPos[g];
    for (let k = 0; k < 3; k++) v += secretCranks[k] * cranks[k][g];
    return ((v % 12) + 12) % 12;
  });

  return {
    rotorCode,
    fullPlain,
    wiringA,
    wiringB,
    shiftA,
    shiftB,
    cipherText,
    polarCode,
    polarDecoy,
    polarAngleDeg,
    secretPairs,
    plugboardTag,
    chordForks,
    chordTag,
    forgeKey,
    feistelParams,
    gears: {
      cranks,
      initPos,
      targetPos,
      secretCranks,
    },
  };
}

// ============================================================================
// NODE 2 ARTIFACT: Optical Polarization Angle Plate (Zero Plaintext!)
// Sends raw 96x36 waveplate polarization angles [0..179 deg] as base64 bytes.
// ============================================================================
export function buildPolarizationPlate(teamId) {
  const sec = getEnigmaForgeTeamSecrets(teamId);
  const W = 96;
  const H = 36;

  const fgMask = renderTextBitmap(sec.polarCode, W, H, 2, 3, 5);
  const decoyMask = renderTextBitmap(sec.polarDecoy, W, H, 2, 3, 4);

  const fgAng = sec.polarAngleDeg % 180;
  const bgAng = (fgAng + 90) % 180;      // 0% brightness at fgAng!
  const decAng = (fgAng + 45) % 180;     // 50% brightness at fgAng, 100% at decoy angle (initial wheel pos)!

  const angles = Buffer.alloc(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = y * W + x;
      // Add subtle crisp registration corner brackets at fgAng so true angle is unmistakable!
      const isBracket =
        ((x === 5 || x === W - 6) && y >= 5 && y <= H - 6) ||
        ((y === 5 || y === H - 6) && ((x >= 5 && x <= 11) || (x >= W - 12 && x <= W - 6)));
      if (fgMask[idx] || isBracket) {
        angles[idx] = fgAng;
      } else if (decoyMask[idx]) {
        angles[idx] = decAng;
      } else {
        angles[idx] = bgAng;
      }
    }
  }

  return {
    width: W,
    height: H,
    initWheelDeg: decAng, // Starts at decoy angle where target == background == 50% gray!
    anglesB64: angles.toString('base64'),
  };
}

// ============================================================================
// NODE 4 ARTIFACT: Synthesized Polyphonic 4-Note Crystal Chord WAV (16 kHz Mono)
// ============================================================================
export function buildVaultChordWav(teamId) {
  const sec = getEnigmaForgeTeamSecrets(teamId);
  const rng = makeRng(teamId, 'node4-chord');

  const sampleRate = 16000;
  const durationSec = 2.2;
  const totalSamples = Math.round(sampleRate * durationSec);
  const ramp = Math.round(sampleRate * 0.06);
  const twoPi = Math.PI * 2;

  const phases = sec.chordForks.map(() => rng.nextFloat() * twoPi);
  const freqs = sec.chordForks.map((i) => FORK_FREQS[i]);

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
    let env = 1.0;
    if (n < ramp) env = n / ramp;
    else if (n >= totalSamples - ramp) env = (totalSamples - 1 - n) / ramp;

    let sum = 0;
    for (let k = 0; k < freqs.length; k++) {
      sum += 0.21 * Math.sin((twoPi * freqs[k] * n) / sampleRate + phases[k]);
    }
    // Gentle analog tape noise floor
    const noise = (rng.nextFloat() * 2 - 1) * 0.035;
    const val = Math.max(-0.96, Math.min(0.96, sum * env + noise));
    wav.writeInt16LE(Math.round(val * 32767), off);
    off += 2;
  }

  return wav;
}

// ============================================================================
// NODE 5 ARTIFACT: Unlabeled 2-Round Feistel Keyblock (forge_key.blk, 128B)
// ============================================================================
export function buildForgeKeyPlaintext(teamId) {
  const sec = getEnigmaForgeTeamSecrets(teamId);
  const [tA, tB, tC] = sec.gears.targetPos;
  const lines = [
    'ENIGMA-FORGE // KEYBLOCK V4',
    `FORGE_KEY=${sec.forgeKey}`,
    `GEAR_TARGET=A:${tA},B:${tB},C:${tC}`,
    'MODULUS=12',
    'END_KEYBLOCK',
  ].join('\n') + '\n';

  const raw = Buffer.from(lines, 'ascii');
  const len = Math.max(128, Math.ceil(raw.length / 4) * 4);
  const padded = Buffer.alloc(len, 0x20);
  raw.copy(padded, 0);
  padded[len - 1] = 0x0a;
  return padded;
}

export function buildForgeKeyBlock(teamId) {
  const sec = getEnigmaForgeTeamSecrets(teamId);
  return feistelEncryptStream(buildForgeKeyPlaintext(teamId), sec.feistelParams);
}
