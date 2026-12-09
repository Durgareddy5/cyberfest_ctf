/**
 * CyberFest 2027 CTF — Challenge 17: Automaton Vault (Core Engine)
 *
 * Pure Reverse Engineering / Reversible Block Automata / Stack VM / DTMF Telecom /
 * Dihedral Symmetry / Accumulator-XOR ROM / GF(2) Lights-Out Automaton.
 * 100% deterministic per teamId via HMAC-SHA256(FLAG_PEPPER).
 *
 * Nodes:
 *   1. ingress  — Reversible 2D Margolus Block-Automaton Time Scrubber (56x28 bit lattice)
 *   2. stack    — Interactive 5-Slot Reverse-Polish Stack-Machine Tape Assembler
 *   3. dtmf     — ITU-T Q.23 Dual-Tone Multi-Frequency Keypad Intercept (16 kHz .wav)
 *   4. mirror   — 2x2 Dihedral Quadrant-Symmetry Plaque Unscrambler (64x64 fractured bitmap)
 *   5. bytecode — Unlabeled Running-Accumulator XOR ROM (vm_rom.bin + live byte scrambler oracle)
 *   6. matrix   — 5x5 Coupled Lights-Out GF(2) Automaton Vault (zero timer, exact click replay)
 */
import crypto from 'node:crypto';

export const CHALLENGE_SLUG = 'automaton-vault';
export const FLAG_BODY_PREFIX = 'automaton_vault';

function getFlagPepper() {
  return process.env.FLAG_PEPPER || 'cyberfest-2027-dev-pepper-change-me';
}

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

// ============================================================================
// NODE 1 HELPER: Reversible 2D Margolus Block-Automaton (56x28 bit lattice)
// Rules (each strictly bijective on every 2x2 block):
//   rule 0 ('CW'):  forward rotates 2x2 block 90 deg CW;  inverse rotates 90 deg CCW
//   rule 1 ('CCW'): forward rotates 2x2 block 90 deg CCW; inverse rotates 90 deg CW
//   rule 2 ('SWP'): forward rotates 90 deg CW if popcount is odd, CCW if even!
// Tick t uses offset (t & 1) -> exact reverse walks t = steps-1 down to 0!
// ============================================================================
export function margolusStep(grid, W, H, rule, offset, inverse = false) {
  const out = new Uint8Array(grid.length);
  for (let y = 0; y < H; y += 2) {
    for (let x = 0; x < W; x += 2) {
      const r0 = (y + offset) % H;
      const r1 = (y + offset + 1) % H;
      const c0 = (x + offset) % W;
      const c1 = (x + offset + 1) % W;

      const tl = grid[r0 * W + c0];
      const tr = grid[r0 * W + c1];
      const br = grid[r1 * W + c1];
      const bl = grid[r1 * W + c0];

      let dirCW;
      if (rule === 0) dirCW = !inverse;
      else if (rule === 1) dirCW = inverse;
      else {
        const pop = tl + tr + br + bl;
        const odd = (pop & 1) === 1;
        dirCW = odd ? !inverse : inverse;
      }

      if (dirCW) {
        out[r0 * W + c0] = bl;
        out[r0 * W + c1] = tl;
        out[r1 * W + c1] = tr;
        out[r1 * W + c0] = br;
      } else {
        out[r0 * W + c0] = tr;
        out[r0 * W + c1] = br;
        out[r1 * W + c1] = bl;
        out[r1 * W + c0] = tl;
      }
    }
  }
  return out;
}

export function evolveMargolusForward(grid, W, H, rule, steps) {
  let cur = new Uint8Array(grid);
  for (let t = 0; t < steps; t++) {
    cur = margolusStep(cur, W, H, rule, t & 1, false);
  }
  return cur;
}

export function evolveMargolusReverse(grid, W, H, rule, steps, parityStart) {
  // parityStart is the offset parity of the FIRST reverse step (i.e. (totalSteps - 1) & 1)
  let cur = new Uint8Array(grid);
  for (let k = 0; k < steps; k++) {
    cur = margolusStep(cur, W, H, rule, (parityStart + k) & 1, true);
  }
  return cur;
}

// ============================================================================
// NODE 2 HELPER: 5-Slot Reverse-Polish Stack-Machine VM (uint16 arithmetic)
// Available opcodes:
//   'DUP'  : push top
//   'ADD'  : pop b, a -> push (a + b) & 0xFFFF
//   'SUB'  : pop b, a -> push (a - b) & 0xFFFF
//   'MUL3' : top = (top * 3) & 0xFFFF
//   'XOR_C': top = (top ^ constVal) & 0xFFFF
//   'SWAP' : swap top two items
// ============================================================================
export function runStackTape(initStack, constVal, tape) {
  const st = initStack.slice();
  const trace = [st.slice()];
  for (const op of tape) {
    if (op === 'DUP') {
      if (st.length < 1) return { ok: false, error: 'Stack underflow on DUP', stack: st, trace };
      st.push(st[st.length - 1]);
    } else if (op === 'ADD') {
      if (st.length < 2) return { ok: false, error: 'Stack underflow on ADD', stack: st, trace };
      const b = st.pop(), a = st.pop();
      st.push((a + b) & 0xffff);
    } else if (op === 'SUB') {
      if (st.length < 2) return { ok: false, error: 'Stack underflow on SUB', stack: st, trace };
      const b = st.pop(), a = st.pop();
      st.push((a - b + 65536) & 0xffff);
    } else if (op === 'MUL3') {
      if (st.length < 1) return { ok: false, error: 'Stack underflow on MUL3', stack: st, trace };
      st[st.length - 1] = (st[st.length - 1] * 3) & 0xffff;
    } else if (op === 'XOR_C') {
      if (st.length < 1) return { ok: false, error: 'Stack underflow on XOR_C', stack: st, trace };
      st[st.length - 1] = (st[st.length - 1] ^ constVal) & 0xffff;
    } else if (op === 'SWAP') {
      if (st.length < 2) return { ok: false, error: 'Stack underflow on SWAP', stack: st, trace };
      const n = st.length;
      [st[n - 1], st[n - 2]] = [st[n - 2], st[n - 1]];
    } else {
      return { ok: false, error: `Unknown opcode ${op}`, stack: st, trace };
    }
    trace.push(st.slice());
  }
  return { ok: true, stack: st, trace };
}

// ============================================================================
// NODE 3 CONSTANTS: Authentic ITU-T Q.23 DTMF Dual-Tone Frequency Matrix
// ============================================================================
export const DTMF_ROWS = [697, 770, 852, 941];
export const DTMF_COLS = [1209, 1336, 1477];
export const DTMF_KEYS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['*', '0', '#'],
];

export function dtmfFreqsForKey(ch) {
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 3; c++) {
      if (DTMF_KEYS[r][c] === ch) return [DTMF_ROWS[r], DTMF_COLS[c]];
    }
  }
  return [697, 1209];
}

// ============================================================================
// NODE 5 HELPER: Running-Accumulator XOR ROM Scrambler
//   acc_0 = seedByte
//   C[i]  = ((P[i] ^ xorKey) + acc_i) & 0xFF
//   acc_{i+1} = (acc_i + P[i] + stepConst) & 0xFF
// ============================================================================
export function scrambleRomStream(plainBuf, params) {
  const out = Buffer.alloc(plainBuf.length);
  let acc = params.seedByte & 0xff;
  for (let i = 0; i < plainBuf.length; i++) {
    const p = plainBuf[i];
    out[i] = ((p ^ params.xorKey) + acc) & 0xff;
    acc = (acc + p + params.stepConst) & 0xff;
  }
  return out;
}

export function unscrambleRomStream(cipherBuf, params) {
  const out = Buffer.alloc(cipherBuf.length);
  let acc = params.seedByte & 0xff;
  for (let i = 0; i < cipherBuf.length; i++) {
    const p = (((cipherBuf[i] - acc + 256) & 0xff) ^ params.xorKey) & 0xff;
    out[i] = p;
    acc = (acc + p + params.stepConst) & 0xff;
  }
  return out;
}

// ============================================================================
// NODE 6 HELPER: 5x5 Coupled Lights-Out GF(2) Automaton Vault
// Clicking cell (r, c) toggles (r, c) and orthogonal neighbors (r+-1, c), (r, c+-1).
// ============================================================================
export function applyLightsOutClick(board25, r, c) {
  const next = board25.slice();
  const dirs = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]];
  for (const [dr, dc] of dirs) {
    const nr = r + dr, nc = c + dc;
    if (nr >= 0 && nr < 5 && nc >= 0 && nc < 5) {
      next[nr * 5 + nc] ^= 1;
    }
  }
  return next;
}

export function replayLightsOutClicks(initBoard25, clicks) {
  let cur = initBoard25.slice();
  if (!Array.isArray(clicks)) return cur;
  for (const cl of clicks) {
    const r = Number(cl?.r);
    const c = Number(cl?.c);
    if (Number.isInteger(r) && Number.isInteger(c) && r >= 0 && r < 5 && c >= 0 && c < 5) {
      cur = applyLightsOutClick(cur, r, c);
    }
  }
  return cur;
}

// ============================================================================
// MASTER TEAM SECRETS GENERATOR
// ============================================================================
export function getAutomatonVaultTeamSecrets(teamId) {
  const rng = makeRng(teamId, 'master-secrets');

  // Node 1: Reversible 2D Margolus Block Automaton
  const latticeCode = randomSafeCode(rng, 4);
  const margolusRule = rng.nextInt(0, 2);
  // Use even step counts (10, 12, 14, 16, 18, 20) so parityStart is always 1 (clean unambiguous reverse!)
  const margolusSteps = rng.pick([10, 12, 14, 16, 18, 20]);

  // Node 2: 5-Slot Reverse-Polish Stack-Machine Tape
  const initStack = [rng.nextInt(14, 79), rng.nextInt(11, 63)];
  const constVal = rng.nextInt(0x13, 0x7f);
  // Choose one of 6 rich 5-instruction tapes that leave exact stack depth 1!
  const candidateTapes = [
    ['MUL3', 'ADD', 'DUP', 'XOR_C', 'ADD'],
    ['SWAP', 'SUB', 'MUL3', 'XOR_C', 'MUL3'],
    ['ADD', 'DUP', 'MUL3', 'XOR_C', 'SUB'],
    ['XOR_C', 'ADD', 'MUL3', 'DUP', 'ADD'],
    ['MUL3', 'SWAP', 'SUB', 'XOR_C', 'MUL3'],
    ['ADD', 'XOR_C', 'DUP', 'MUL3', 'ADD'],
  ];
  const secretTape = rng.pick(candidateTapes);
  const stackRun = runStackTape(initStack, constVal, secretTape);
  const targetTop = stackRun.stack[0];
  const stackTag = `VM-${targetTop.toString(16).toUpperCase().padStart(4, '0')}`;

  // Node 3: 6-Digit ITU-T DTMF Keypad PIN
  const pinDigits = '0123456789';
  let dtmfPin = '';
  for (let i = 0; i < 6; i++) dtmfPin += pinDigits[rng.nextU32() % 10];

  // Node 4: 2x2 Dihedral Quadrant-Symmetry Plaque
  const plaqueCode = randomSafeCode(rng, 4);

  // Node 5: Running-Accumulator XOR ROM Scrambler
  const romKey = deriveSeed(teamId, 'rom-key').subarray(0, 4).toString('hex');
  const romParams = {
    seedByte: rng.nextInt(0x15, 0xe8),
    xorKey: rng.nextInt(0x25, 0xda),
    stepConst: rng.nextInt(0x09, 0x6f),
  };

  // Node 6: 5x5 Coupled Lights-Out GF(2) Automaton Vault
  // Target pattern: clean symmetric geometric target (e.g. hollow diamond, X-cross, H-gate, or corner-ring)
  const targetTemplates = [
    [
      0, 0, 1, 0, 0,
      0, 1, 0, 1, 0,
      1, 0, 1, 0, 1,
      0, 1, 0, 1, 0,
      0, 0, 1, 0, 0,
    ],
    [
      1, 0, 0, 0, 1,
      0, 1, 0, 1, 0,
      0, 0, 1, 0, 0,
      0, 1, 0, 1, 0,
      1, 0, 0, 0, 1,
    ],
    [
      1, 1, 0, 1, 1,
      1, 0, 1, 0, 1,
      0, 1, 1, 1, 0,
      1, 0, 1, 0, 1,
      1, 1, 0, 1, 1,
    ],
    [
      0, 1, 1, 1, 0,
      1, 0, 0, 0, 1,
      1, 0, 1, 0, 1,
      1, 0, 0, 0, 1,
      0, 1, 1, 1, 0,
    ],
  ];
  const targetBoard = rng.pick(targetTemplates).slice();
  // Scramble by applying 6 distinct secret Lights-Out clicks backward (GF(2) self-inverse -> guaranteed solvable in 6 clicks!)
  const allCells = rng.shuffle(Array.from({ length: 25 }, (_, i) => ({ r: Math.floor(i / 5), c: i % 5 })));
  const secretClicks = allCells.slice(0, 6);
  const initBoard = replayLightsOutClicks(targetBoard, secretClicks);

  // Format targetBoard as 5 clean 5-bit binary row strings for vm_rom.bin
  const targetRowStrings = [0, 1, 2, 3, 4].map((r) =>
    targetBoard.slice(r * 5, r * 5 + 5).join('')
  );

  return {
    latticeCode,
    margolusRule,
    margolusSteps,
    stackVm: {
      initStack,
      constVal,
      secretTape,
      targetTop,
      tapeLen: 5,
    },
    stackTag,
    dtmfPin,
    plaqueCode,
    romKey,
    romParams,
    lightsOut: {
      initBoard,
      targetBoard,
      targetRowStrings,
      secretClicks,
    },
  };
}

// ============================================================================
// NODE 1 ARTIFACT: Scrambled 56x28 Margolus Bit-Lattice (Zero Plaintext!)
// ============================================================================
export function buildMargolusLattice(teamId) {
  const sec = getAutomatonVaultTeamSecrets(teamId);
  const W = 56;
  const H = 28;
  const plainGrid = renderTextBitmap(sec.latticeCode, W, H, 2, 2, 3);
  const scrambled = evolveMargolusForward(plainGrid, W, H, sec.margolusRule, sec.margolusSteps);
  return {
    width: W,
    height: H,
    bitsB64: packBits(scrambled).toString('base64'),
  };
}

// ============================================================================
// NODE 3 ARTIFACT: Synthesized 6-Digit ITU-T Q.23 DTMF Keypad WAV (16 kHz Mono)
// ============================================================================
export function buildDtmfWav(teamId) {
  const sec = getAutomatonVaultTeamSecrets(teamId);
  const rng = makeRng(teamId, 'node3-dtmf');

  const sampleRate = 16000;
  const toneMs = 260;
  const gapMs = 140;
  const leadMs = 180;
  const toneSamples = Math.round((sampleRate * toneMs) / 1000);
  const gapSamples = Math.round((sampleRate * gapMs) / 1000);
  const leadSamples = Math.round((sampleRate * leadMs) / 1000);
  const ramp = Math.round(sampleRate * 0.01);
  const totalSamples = leadSamples + 6 * (toneSamples + gapSamples) + leadSamples;

  const pcm = new Float32Array(totalSamples);
  const twoPi = Math.PI * 2;

  for (let i = 0; i < 6; i++) {
    const [fRow, fCol] = dtmfFreqsForKey(sec.dtmfPin[i]);
    const start = leadSamples + i * (toneSamples + gapSamples);
    const p1 = rng.nextFloat() * twoPi;
    const p2 = rng.nextFloat() * twoPi;
    for (let k = 0; k < toneSamples; k++) {
      let env = 1.0;
      if (k < ramp) env = k / ramp;
      else if (k >= toneSamples - ramp) env = (toneSamples - 1 - k) / ramp;
      const sig = 0.32 * Math.sin((twoPi * fRow * k) / sampleRate + p1) +
                  0.32 * Math.sin((twoPi * fCol * k) / sampleRate + p2);
      pcm[start + k] = sig * env;
    }
  }

  // Add subtle telephone line noise
  for (let n = 0; n < totalSamples; n++) {
    const noise = (rng.nextFloat() * 2 - 1) * 0.03;
    pcm[n] = Math.max(-0.96, Math.min(0.96, pcm[n] + noise));
  }

  const dataBytes = totalSamples * 2;
  const wav = Buffer.alloc(44 + dataBytes);
  wav.write('RIFF', 0, 4, 'ascii');
  wav.writeUInt32LE(36 + dataBytes, 4);
  wav.write('WAVE', 8, 4, 'ascii');
  wav.write('fmt ', 12, 4, 'ascii');
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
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
// NODE 4 ARTIFACT: 2x2 Dihedral Quadrant-Symmetry Fractured Plaque (Zero Plaintext!)
// Renders 4 characters in 2x2 grid on a 64x64 plate with an asymmetric L-shaped registration border,
// slices into four 32x32 tiles, applies secret D4 dihedral transforms + shuffles tile slots!
// ============================================================================
function transformTile32(src, rot90, flipH) {
  const N = 32;
  const out = new Uint8Array(N * N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      let sx = x;
      let sy = y;
      if (flipH) sx = N - 1 - sx;
      for (let k = 0; k < rot90; k++) {
        const tx = sy;
        const ty = N - 1 - sx;
        sx = tx; sy = ty;
      }
      out[y * N + x] = src[sy * N + sx];
    }
  }
  return out;
}

export function buildFracturedPlaque(teamId) {
  const sec = getAutomatonVaultTeamSecrets(teamId);
  const rng = makeRng(teamId, 'node4-plaque');
  const S = 64;
  const full = new Uint8Array(S * S);

  // Draw crisp outer frame (2px thick) + inner crosshair ticks so correct tile placement is visually unmistakable!
  for (let i = 2; i < S - 2; i++) {
    full[2 * S + i] = 1; full[3 * S + i] = 1;
    full[(S - 3) * S + i] = 1; full[(S - 4) * S + i] = 1;
    full[i * S + 2] = 1; full[i * S + 3] = 1;
    full[i * S + (S - 3)] = 1; full[i * S + (S - 4)] = 1;
  }
  // Top-left corner square anchor pip (inside Q0) so overall plaque rotation is unique!
  for (let y = 6; y <= 9; y++) for (let x = 6; x <= 9; x++) full[y * S + x] = 1;

  // Draw 4 big bold 3x3 characters: Q0 (top-left), Q1 (top-right), Q2 (bottom-left), Q3 (bottom-right)
  const positions = [
    { ch: sec.plaqueCode[0], ox: 10, oy: 9 },
    { ch: sec.plaqueCode[1], ox: 39, oy: 9 },
    { ch: sec.plaqueCode[2], ox: 10, oy: 36 },
    { ch: sec.plaqueCode[3], ox: 39, oy: 36 },
  ];
  for (const pos of positions) {
    const glyph = FONT_5X7[pos.ch];
    if (!glyph) continue;
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 5; c++) {
        if (glyph[r][c] !== '1') continue;
        for (let dy = 0; dy < 3; dy++) {
          for (let dx = 0; dx < 3; dx++) {
            full[(pos.oy + r * 3 + dy) * S + (pos.ox + c * 3 + dx)] = 1;
          }
        }
      }
    }
  }

  // Slice into 4 tiles (32x32), apply non-identity D4 symmetry to each, and shuffle slot order!
  const rawTiles = [0, 1, 2, 3].map((q) => {
    const qr = Math.floor(q / 2);
    const qc = q % 2;
    const tile = new Uint8Array(32 * 32);
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        tile[y * 32 + x] = full[(qr * 32 + y) * S + (qc * 32 + x)];
      }
    }
    const rot = rng.nextInt(1, 3);
    const flipH = rng.nextInt(0, 1) === 1;
    return {
      tileSize: 32,
      bitsB64: packBits(transformTile32(tile, rot, flipH)).toString('base64'),
    };
  });

  return {
    tileSize: 32,
    tiles: rng.shuffle(rawTiles),
  };
}

// ============================================================================
// NODE 5 ARTIFACT: Unlabeled Accumulator-XOR VM ROM (vm_rom.bin, 144 bytes)
// ============================================================================
export function buildVmRomPlaintext(teamId) {
  const sec = getAutomatonVaultTeamSecrets(teamId);
  const rows = sec.lightsOut.targetRowStrings.map((s, i) => `ROW${i}=${s}`).join('\n');
  const text = [
    'AUTOMATON-VAULT // VM ROM',
    `ROM_KEY=${sec.romKey}`,
    rows,
    'END_VM_ROM',
  ].join('\n') + '\n';

  const raw = Buffer.from(text, 'ascii');
  const len = Math.max(144, raw.length);
  const padded = Buffer.alloc(len, 0x20);
  raw.copy(padded, 0);
  padded[len - 1] = 0x0a;
  return padded;
}

export function buildVmRomBin(teamId) {
  const sec = getAutomatonVaultTeamSecrets(teamId);
  return scrambleRomStream(buildVmRomPlaintext(teamId), sec.romParams);
}
