/**
 * CyberFest 2027 CTF — Challenge 03: Chronos Foundry (Reverse Engineering · Hard · 800 pts)
 *
 * Pure Hardware & Binary Reverse Engineering:
 *   Node 1 (ingress):  4x4 Ternary (Z_3) Photolithography Phase-Mask Calibration
 *   Node 2 (gates):    32-bit Reversible Combinational Boolean Netlist (Z3 / Feistel DAG Reversal)
 *   Node 3 (firmware): Custom Chronos-16 RISC BootROM Binary + 4 Undocumented Opcodes
 *   Node 4 (trace):    Binary Side-Channel Correlation Power Analysis (CPA) over AES S-Box
 *   Node 5 (sbox):     Unknown Irreducible Polynomial GF(2^8) Fault-Tolerant Polynomial Recovery
 *   Node 6 (die):      Cross-Node HMAC-SHA256 Silicon Die Attestation
 *
 * 100% deterministic & stateless per teamId via HMAC-SHA256(FLAG_PEPPER).
 */
import crypto from 'node:crypto';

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
 * STANDARD AES S-BOX & POPCOUNT (Used by Node 4 CPA)
 * ========================================================================== */
export const AES_SBOX = [
  0x63,0x7c,0x77,0x7b,0xf2,0x6b,0x6f,0xc5,0x30,0x01,0x67,0x2b,0xfe,0xd7,0xab,0x76,
  0xca,0x82,0xc9,0x7d,0xfa,0x59,0x47,0xf0,0xad,0xd4,0xa2,0xaf,0x9c,0xa4,0x72,0xc0,
  0xb7,0xfd,0x93,0x26,0x36,0x3f,0xf7,0xcc,0x34,0xa5,0xe5,0xf1,0x71,0xd8,0x31,0x15,
  0x04,0xc7,0x23,0xc3,0x18,0x96,0x05,0x9a,0x07,0x12,0x80,0xe2,0xeb,0x27,0xb2,0x75,
  0x09,0x83,0x2c,0x1a,0x1b,0x6e,0x5a,0xa0,0x52,0x3b,0xd6,0xb3,0x29,0xe3,0x2f,0x84,
  0x53,0xd1,0x00,0xed,0x20,0xfc,0xb1,0x5b,0x6a,0xcb,0xbe,0x39,0x4a,0x4c,0x58,0xcf,
  0xd0,0xef,0xaa,0xfb,0x43,0x4d,0x33,0x85,0x45,0xf9,0x02,0x7f,0x50,0x3c,0x9f,0xa8,
  0x51,0xa3,0x40,0x8f,0x92,0x9d,0x38,0xf5,0xbc,0xb6,0xda,0x21,0x10,0xff,0xf3,0xd2,
  0xcd,0x0c,0x13,0xec,0x5f,0x97,0x44,0x17,0xc4,0xa7,0x7e,0x3d,0x64,0x5d,0x19,0x73,
  0x60,0x81,0x4f,0xdc,0x22,0x2a,0x90,0x88,0x46,0xee,0xb8,0x14,0xde,0x5e,0x0b,0xdb,
  0xe0,0x32,0x3a,0x0a,0x49,0x06,0x24,0x5c,0xc2,0xd3,0xac,0x62,0x91,0x95,0xe4,0x79,
  0xe7,0xc8,0x37,0x6d,0x8d,0xd5,0x4e,0xa9,0x6c,0x56,0xf4,0xea,0x65,0x7a,0xae,0x08,
  0xba,0x78,0x25,0x2e,0x1c,0xa6,0xb4,0xc6,0xe8,0xdd,0x74,0x1f,0x4b,0xbd,0x8b,0x8a,
  0x70,0x3e,0xb5,0x66,0x48,0x03,0xf6,0x0e,0x61,0x35,0x57,0xb9,0x86,0xc1,0x1d,0x9e,
  0xe1,0xf8,0x98,0x11,0x69,0xd9,0x8e,0x94,0x9b,0x1e,0x87,0xe9,0xce,0x55,0x28,0xdf,
  0x8c,0xa1,0x89,0x0d,0xbf,0xe6,0x42,0x68,0x41,0x99,0x2d,0x0f,0xb0,0x54,0xbb,0x16,
];

function popcount8(x) {
  let c = 0;
  let v = x & 0xff;
  while (v) {
    c += v & 1;
    v >>>= 1;
  }
  return c;
}

/* ============================================================================
 * ALL 30 IRREDUCIBLE DEGREE-8 POLYNOMIALS OVER GF(2) (Used by Node 5)
 * ========================================================================== */
export const IRREDUCIBLE_DEG8 = [
  0x11b, 0x11d, 0x12b, 0x12d, 0x139, 0x13f, 0x14d, 0x15f, 0x163, 0x165,
  0x169, 0x171, 0x177, 0x17b, 0x187, 0x18b, 0x18d, 0x19f, 0x1a3, 0x1a9,
  0x1b1, 0x1bd, 0x1c3, 0x1cf, 0x1d7, 0x1dd, 0x1e7, 0x1f3, 0x1f5, 0x1f9,
];

export function gfMul(a, b, poly) {
  let res = 0;
  let x = a & 0xff;
  let y = b & 0xff;
  for (let i = 0; i < 8; i++) {
    if (y & 1) res ^= x;
    const hi = x & 0x80;
    x = (x << 1) & 0xff;
    if (hi) x ^= poly & 0xff;
    y >>>= 1;
  }
  return res;
}

export function gfEvalPoly(coeffs, x, poly) {
  let acc = 0;
  for (let i = coeffs.length - 1; i >= 0; i--) {
    acc = gfMul(acc, x, poly) ^ coeffs[i];
  }
  return acc;
}

/* ============================================================================
 * NODE 1: 4x4 Ternary (Z_3) Photolithography Phase-Mask Calibration
 * ========================================================================== */
const STENCILS = {
  cross: [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]],
  diag: [[0, 0], [-1, -1], [-1, 1], [1, -1], [1, 1]],
  knight: [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1]],
};

export function applyReticleClicks(initialGrid, clickCounts, stencilName) {
  const size = 4;
  const offsets = STENCILS[stencilName] || STENCILS.cross;
  const grid = [...initialGrid];
  for (let i = 0; i < 16; i++) {
    const c = ((Number(clickCounts[i]) % 3) + 3) % 3;
    if (c === 0) continue;
    const r = Math.floor(i / size);
    const col = i % size;
    for (const [dr, dc] of offsets) {
      const nr = r + dr;
      const nc = col + dc;
      if (nr >= 0 && nr < size && nc >= 0 && nc < size) {
        const idx = nr * size + nc;
        grid[idx] = (grid[idx] + c) % 3;
      }
    }
  }
  return grid;
}

function buildReticlePuzzle(prng) {
  const stencilNames = ['cross', 'diag', 'knight'];
  const stencilName = stencilNames[prng.nextUInt32() % stencilNames.length];
  const solutionClicks = Array.from({ length: 16 }, () => prng.nextUInt32() % 3);
  // Guarantee non-trivial click vector (at least 6 non-zero entries)
  let nz = solutionClicks.filter((x) => x > 0).length;
  for (let i = 0; nz < 6 && i < 16; i++) {
    if (solutionClicks[i] === 0) {
      solutionClicks[i] = 1 + (prng.nextUInt32() % 2);
      nz++;
    }
  }
  // Construct initial grid as negative of applying solutionClicks so applying solutionClicks reaches all 0
  const invClicks = solutionClicks.map((c) => (3 - c) % 3);
  const initialGrid = applyReticleClicks(new Array(16).fill(0), invClicks, stencilName);

  return {
    size: 4,
    stencilName,
    stencilOffsets: STENCILS[stencilName],
    initialGrid,
    solutionClicks,
  };
}

export function verifyReticle(puzzle, clickCounts) {
  if (!Array.isArray(clickCounts) || clickCounts.length !== 16) {
    return { ok: false, reason: 'Expected 16 click-count entries (0, 1, or 2).' };
  }
  const norm = clickCounts.map((v) => {
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0 || n > 2) return -1;
    return n;
  });
  if (norm.includes(-1)) {
    return { ok: false, reason: 'Click counts must be integers in {0, 1, 2}.' };
  }
  const result = applyReticleClicks(puzzle.initialGrid, norm, puzzle.stencilName);
  if (!result.every((v) => v === 0)) {
    const remaining = result.filter((v) => v !== 0).length;
    return { ok: false, reason: `Phase lock incomplete: ${remaining} die sector(s) remain misaligned.` };
  }
  return { ok: true };
}

/* ============================================================================
 * NODE 2: 32-Bit Reversible Combinational Boolean Netlist (4-Round Feistel DAG)
 * ========================================================================== */
function buildGateNetlist(prng) {
  // 4-round 32-bit Feistel network compiled into pure 1-bit boolean gates.
  // Bijective => strictly unique 32-bit preimage gateKey for targetOut!
  const gates = [];
  let wireSeq = 0;
  const nextWire = () => `w_${String(++wireSeq).padStart(3, '0')}`;

  // Input wires: in_0..in_31 (LSB = in_0, MSB = in_31)
  let L = Array.from({ length: 16 }, (_, i) => `in_${i}`);
  let R = Array.from({ length: 16 }, (_, i) => `in_${16 + i}`);

  const roundKeys = Array.from({ length: 4 }, () => prng.nextUInt32() & 0xffff);
  const rotShifts = [3, 5, 7, 11];
  const nonLinOps = ['AND', 'OR', 'NAND', 'NOR'];

  for (let r = 0; r < 4; r++) {
    const rk = roundKeys[r];
    const s1 = rotShifts[r];
    const s2 = (s1 + 4) % 16;
    const s3 = (s1 + 9) % 16;
    const newR = [];

    for (let i = 0; i < 16; i++) {
      const a = R[(i + s1) % 16];
      const b = R[(i + s2) % 16];
      const c = R[(i + s3) % 16];
      const op = nonLinOps[(r + i) % nonLinOps.length];

      // t1 = op(a, b)
      const t1 = nextWire();
      gates.push({ out: t1, op, in: [a, b] });

      // t2 = XOR(t1, c) or XNOR(t1, c) depending on round key bit!
      const kBit = (rk >>> i) & 1;
      const t2 = nextWire();
      gates.push({ out: t2, op: kBit ? 'XNOR' : 'XOR', in: [t1, c] });

      // newR[i] = XOR(L[i], t2)
      const nr = nextWire();
      gates.push({ out: nr, op: 'XOR', in: [L[i], t2] });
      newR.push(nr);
    }

    L = R;
    R = newR;
  }

  // Inject 14 dead-logic decoy gates fed from real intermediate wires (ignored by outputs)
  const existingWires = gates.map((g) => g.out);
  for (let d = 0; d < 14; d++) {
    const u = existingWires[prng.nextUInt32() % existingWires.length];
    const v = existingWires[prng.nextUInt32() % existingWires.length];
    const op = nonLinOps[d % nonLinOps.length];
    gates.push({ out: nextWire(), op, in: [u, v] });
  }

  // Final output mapping buffers: out_0..out_15 = L, out_16..out_31 = R
  // (Use XOR with constant-0 identity or BUF; we expose explicit outputPins array cleanly)
  const outputWires = [...L, ...R];

  // Pick team's unique 32-bit secret gateKey and evaluate targetOut
  const gateKeyNum = prng.nextUInt32() >>> 0;
  const targetOutNum = evaluateNetlist({ gates, outputWires }, gateKeyNum);

  return {
    inputCount: 32,
    outputCount: 32,
    gates,
    outputWires,
    gateKeyHex: gateKeyNum.toString(16).padStart(8, '0'),
    targetOutHex: targetOutNum.toString(16).padStart(8, '0'),
  };
}

export function evaluateNetlist(netlist, inputUint32) {
  const vals = Object.create(null);
  const inp = inputUint32 >>> 0;
  for (let i = 0; i < 32; i++) {
    vals[`in_${i}`] = (inp >>> i) & 1;
  }
  for (const g of netlist.gates) {
    const a = vals[g.in[0]] & 1;
    const b = g.in.length > 1 ? vals[g.in[1]] & 1 : 0;
    let out = 0;
    switch (g.op) {
      case 'AND': out = a & b; break;
      case 'OR': out = a | b; break;
      case 'XOR': out = a ^ b; break;
      case 'NAND': out = (a & b) ^ 1; break;
      case 'NOR': out = (a | b) ^ 1; break;
      case 'XNOR': out = (a ^ b) ^ 1; break;
      case 'NOT': out = a ^ 1; break;
      default: out = 0;
    }
    vals[g.out] = out;
  }
  let res = 0;
  for (let i = 0; i < 32; i++) {
    if (vals[netlist.outputWires[i]] & 1) {
      res = (res | (1 << i)) >>> 0;
    }
  }
  return res >>> 0;
}

/* ============================================================================
 * NODE 3: Custom Chronos-16 RISC BootROM Binary + 4 Undocumented Opcodes
 * ========================================================================== */
function rol16(v, n) {
  const s = n & 15;
  const x = v & 0xffff;
  return ((x << s) | (x >>> (16 - s))) & 0xffff;
}

function nibSwap16(v) {
  const x = v & 0xffff;
  return (((x & 0x0f0f) << 4) | ((x & 0xf0f0) >>> 4)) & 0xffff;
}

function crc32Buf(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (~crc) >>> 0;
}

/**
 * Live silicon probe for the 4 undocumented opcodes (0x11, 0x12, 0x13, 0x14).
 */
export function probeUndocumentedOpcode(opcode, r0, r1, imm16) {
  const a = r0 & 0xffff;
  const b = r1 & 0xffff;
  const imm = imm16 & 0xffff;
  switch (opcode) {
    case 0x11: // ROL16(r0, imm & 15)
      return rol16(a, imm & 15);
    case 0x12: // MUL16(r0, imm | 1)
      return Math.imul(a, imm | 1) & 0xffff;
    case 0x13: // NIBBLE_SWAP(r0)
      return nibSwap16(a);
    case 0x14: // r0 ^ ROL16(r1, 5)
      return (a ^ rol16(b, 5)) & 0xffff;
    default:
      throw Object.assign(new Error('Probe supports undocumented opcodes 0x11, 0x12, 0x13, 0x14 only.'), {
        status: 400,
        code: 'INVALID_PROBE_OPCODE',
      });
  }
}

function encIns(op, rd, rs, imm16 = 0) {
  return (((op & 0xff) << 24) | ((rd & 0xf) << 20) | ((rs & 0xf) << 16) | (imm16 & 0xffff)) >>> 0;
}

export function runChronosRom(romBuf, initR0toR3, busMask) {
  const magic = romBuf.subarray(0, 4).toString('ascii');
  if (magic !== 'CR16') throw new Error('Invalid CR16 ROM magic');
  const codeOff = romBuf.readUInt16LE(6);
  const codeLen = romBuf.readUInt16LE(8);
  const roOff = romBuf.readUInt16LE(10);
  const roLen = romBuf.readUInt16LE(12);
  const mask16 = ((busMask & 0xff) << 8) | (busMask & 0xff);

  const roWords = [];
  for (let i = 0; i < roLen; i += 2) {
    roWords.push(romBuf.readUInt16LE(roOff + i) ^ mask16);
  }

  const regs = new Uint16Array(8);
  for (let i = 0; i < 4; i++) regs[i] = initR0toR3[i] & 0xffff;

  const insCount = codeLen / 4;
  for (let pc = 0; pc < insCount; pc++) {
    const w = romBuf.readUInt32LE(codeOff + pc * 4);
    const op = (w >>> 24) & 0xff;
    const rd = (w >>> 20) & 0xf;
    const rs = (w >>> 16) & 0xf;
    const imm = w & 0xffff;

    if (op === 0xff) break; // HALT
    switch (op) {
      case 0x01: regs[rd] = imm; break;
      case 0x02: regs[rd] = regs[rs]; break;
      case 0x03: regs[rd] = (regs[rd] + regs[rs]) & 0xffff; break;
      case 0x04: regs[rd] = (regs[rd] - regs[rs]) & 0xffff; break;
      case 0x05: regs[rd] = regs[rd] ^ regs[rs]; break;
      case 0x06: regs[rd] = regs[rd] ^ imm; break;
      case 0x07: regs[rd] = roWords[imm] ?? 0; break;
      case 0x08: regs[rd] = (regs[rd] + imm) & 0xffff; break;
      case 0x11: regs[rd] = rol16(regs[rd], imm & 15); break;
      case 0x12: regs[rd] = Math.imul(regs[rd], imm | 1) & 0xffff; break;
      case 0x13: regs[rd] = nibSwap16(regs[rd]); break;
      case 0x14: regs[rd] = regs[rd] ^ rol16(regs[rs], 5); break;
      default: throw new Error(`Unknown CR16 opcode 0x${op.toString(16)}`);
    }
  }
  return Array.from(regs.slice(0, 4));
}

function buildChronosRom(prng, dieSerial, busMask) {
  const passcodeWords = Array.from({ length: 4 }, () => prng.nextUInt32() & 0xffff);
  const bootPasscodeHex = passcodeWords.map((w) => w.toString(16).padStart(4, '0')).join('');

  // Generate 6 invertible rounds of instructions + rodata round keys
  const roPlain = []; // 16-bit unmasked rodata words
  const ins = [];

  for (let round = 0; round < 6; round++) {
    // 4 round keys in rodata
    const rkIdx = [];
    for (let k = 0; k < 4; k++) {
      rkIdx.push(roPlain.length);
      roPlain.push(prng.nextUInt32() & 0xffff);
    }
    const oddMul0 = (prng.nextUInt32() & 0xfffe) | 1;
    const oddMul2 = (prng.nextUInt32() & 0xfffe) | 1;
    const rotA = 1 + (prng.nextUInt32() % 13);
    const rotB = 1 + (prng.nextUInt32() % 13);
    const addC = prng.nextUInt32() & 0xffff;

    // Load round keys into R4..R7 (temporary regs) & apply strictly invertible ops on R0..R3
    ins.push(encIns(0x07, 4, 0, rkIdx[0])); // LDR R4, rk0
    ins.push(encIns(0x05, 0, 4, 0));        // XOR R0, R4
    ins.push(encIns(0x12, 0, 0, oddMul0));  // OP_12 R0, oddMul0 (MUL mod 2^16)
    ins.push(encIns(0x11, 0, 0, rotA));     // OP_11 R0, rotA (ROL16)

    ins.push(encIns(0x07, 5, 0, rkIdx[1])); // LDR R5, rk1
    ins.push(encIns(0x03, 1, 5, 0));        // ADD R1, R5
    ins.push(encIns(0x14, 1, 0, 0));        // OP_14 R1, R0 (R1 ^= ROL16(R0, 5))
    ins.push(encIns(0x13, 1, 0, 0));        // OP_13 R1 (NIB_SWAP)

    ins.push(encIns(0x07, 6, 0, rkIdx[2])); // LDR R6, rk2
    ins.push(encIns(0x05, 2, 6, 0));        // XOR R2, R6
    ins.push(encIns(0x12, 2, 0, oddMul2));  // OP_12 R2, oddMul2
    ins.push(encIns(0x14, 2, 1, 0));        // OP_14 R2, R1

    ins.push(encIns(0x07, 7, 0, rkIdx[3])); // LDR R7, rk3
    ins.push(encIns(0x08, 3, 0, addC));     // ADDI R3, addC
    ins.push(encIns(0x05, 3, 7, 0));        // XOR R3, R7
    ins.push(encIns(0x11, 3, 0, rotB));     // OP_11 R3, rotB
    ins.push(encIns(0x14, 0, 3, 0));        // OP_14 R0, R3 (feedback into R0)
  }

  // Temporarily assemble to compute final R0..R3 on the true bootPasscode
  const buildBin = (instructions, roWords) => {
    const codeBuf = Buffer.alloc(instructions.length * 4);
    instructions.forEach((w, i) => codeBuf.writeUInt32LE(w, i * 4));
    const mask16 = ((busMask & 0xff) << 8) | (busMask & 0xff);
    const roBuf = Buffer.alloc(roWords.length * 2);
    roWords.forEach((w, i) => roBuf.writeUInt16LE((w ^ mask16) & 0xffff, i * 2));

    const header = Buffer.alloc(32);
    header.write('CR16', 0, 'ascii');
    header.writeUInt16LE(0x0102, 4);
    header.writeUInt16LE(32, 6);
    header.writeUInt16LE(codeBuf.length, 8);
    header.writeUInt16LE(32 + codeBuf.length, 10);
    header.writeUInt16LE(roBuf.length, 12);
    header.writeUInt16LE(0, 14);
    const body = Buffer.concat([codeBuf, roBuf]);
    header.writeUInt32LE(crc32Buf(body), 16);
    header.write(dieSerial.slice(0, 11), 20, 'ascii');
    return Buffer.concat([header, body]);
  };

  const preRom = buildBin([...ins, encIns(0xff, 0, 0, 0)], roPlain);
  const expectedFinal = runChronosRom(preRom, passcodeWords, busMask);

  // Append final verification tail: XOR R0..R3 with target words in rodata -> valid passcode leaves R0=R1=R2=R3=0!
  const targetStartIdx = roPlain.length;
  for (let i = 0; i < 4; i++) {
    roPlain.push(expectedFinal[i]);
    ins.push(encIns(0x07, 4 + i, 0, targetStartIdx + i)); // LDR R(4+i), target_i
    ins.push(encIns(0x05, i, 4 + i, 0));                  // XOR R(i), R(4+i)
  }
  ins.push(encIns(0xff, 0, 0, 0)); // HALT

  const romBuf = buildBin(ins, roPlain);

  return {
    bootPasscodeHex,
    passcodeWords,
    romBuf,
    instructionCount: ins.length,
    rodataWordsCount: roPlain.length,
  };
}

/* ============================================================================
 * NODE 4: Side-Channel Correlation Power Analysis (CPA) Binary Capture
 * ========================================================================== */
export function buildPowerTraces(teamId) {
  const sec = getPhantomOrChronosSeed(teamId, 'cpa');
  const prng = new DeterministicPrng(sec.subSeed);
  const keyBytes = sec.aesSubkeyBuf;

  const numTraces = 48;
  const numSamples = 120;

  // Choose 8 distinct leakage clock indices in [12..108]
  const pool = [];
  for (let t = 12; t <= 108; t++) pool.push(t);
  const leakTimes = prng.shuffle(pool).slice(0, 8);

  const header = Buffer.alloc(16);
  header.write('CPAT', 0, 'ascii');
  header.writeUInt16LE(numTraces, 4);
  header.writeUInt16LE(8, 6);
  header.writeUInt16LE(numSamples, 8);
  header.writeUInt16LE(0, 10);
  header.writeUInt32LE(1, 12);

  const records = [header];
  const previewTraces = [];

  for (let tr = 0; tr < numTraces; tr++) {
    const pt = prng.nextBytes(8);
    const samplesBuf = Buffer.alloc(numSamples * 2);
    const sampleArr = [];

    for (let t = 0; t < numSamples; t++) {
      // Realistic switching power baseline + clock harmonics + zero-mean electronic noise
      const baseline =
        Math.round(1150 * Math.sin((2 * Math.PI * t) / 17)) +
        Math.round(420 * Math.cos((2 * Math.PI * t) / 7)) +
        (prng.nextInt(-210, 210) + prng.nextInt(-210, 210)) / 2;

      let val = Math.round(baseline);
      // Inject Hamming-Weight S-Box power leakage at each secret byte's clock cycle
      for (let b = 0; b < 8; b++) {
        if (t === leakTimes[b]) {
          const hw = popcount8(AES_SBOX[pt[b] ^ keyBytes[b]]);
          val += 410 * (hw - 4); // Strong clean CPA peak (|r| ~ 0.92)
        }
      }
      val = Math.max(-32000, Math.min(32000, val));
      samplesBuf.writeInt16LE(val, t * 2);
      if (tr < 6) sampleArr.push(val);
    }

    if (tr < 6) {
      previewTraces.push({ index: tr, ptHex: pt.toString('hex'), samples: sampleArr });
    }
    records.push(pt, samplesBuf);
  }

  return {
    binary: Buffer.concat(records),
    numTraces,
    numSamples,
    leakTimes,
    previewTraces,
  };
}

/* ============================================================================
 * NODE 5: Unknown Irreducible Polynomial GF(2^8) Faulty Polynomial Recovery
 * ========================================================================== */
function buildGfPolyChallenge(prng) {
  const poly = IRREDUCIBLE_DEG8[prng.nextUInt32() % IRREDUCIBLE_DEG8.length];
  const polyHex = poly.toString(16).padStart(3, '0');

  // Degree-6 polynomial F(x) = a0 + a1*x + ... + a6*x^6 with a6 != 0
  const coeffs = Array.from({ length: 7 }, () => prng.nextUInt32() & 0xff);
  if (coeffs[6] === 0) coeffs[6] = 1 + (prng.nextUInt32() % 255);

  // Pick 28 distinct non-zero x values: 24 sample points + 4 challenge eval points
  const allX = prng.shuffle(Array.from({ length: 255 }, (_, i) => i + 1));
  const sampleXs = allX.slice(0, 24);
  const evalXs = allX.slice(24, 28);

  // Corrupt exactly 4 sample indices with non-zero cosmic-ray bit flips
  const faultIndices = prng.shuffle(Array.from({ length: 24 }, (_, i) => i)).slice(0, 4).sort((a, b) => a - b);
  const faultSet = new Set(faultIndices);

  const samples = sampleXs.map((x, idx) => {
    let y = gfEvalPoly(coeffs, x, poly);
    if (faultSet.has(idx)) {
      const err = 1 + (prng.nextUInt32() % 255);
      y ^= err;
    }
    return { index: idx, x, y };
  });

  const evalYs = evalXs.map((x) => gfEvalPoly(coeffs, x, poly));
  const polyDigest = Buffer.from(evalYs).toString('hex');

  return {
    poly,
    polyHex,
    degree: 6,
    coeffs,
    faultIndices,
    samples,
    evalXs,
    evalYs,
    polyDigest,
  };
}

/* ============================================================================
 * MASTER PER-TEAM DERIVATION
 * ========================================================================== */
function getPhantomOrChronosSeed(teamId, tag) {
  const pepper = process.env.FLAG_PEPPER || 'cyberfest-2027-dev-pepper-change-me';
  const seedHex = crypto
    .createHmac('sha256', pepper)
    .update(`chronos-foundry:v1:${String(teamId).trim()}`)
    .digest('hex');
  const prng = new DeterministicPrng(seedHex);
  // Advance deterministically for sub-seed derivation
  const dieTag = prng.nextBytes(2).toString('hex').toUpperCase();
  const busMask = 0x11 + (prng.nextUInt32() % 220);
  const aesSubkeyBuf = prng.nextBytes(8);
  const subSeed = crypto.createHash('sha256').update(`${seedHex}:${tag}`).digest('hex');
  return {
    seedHex,
    dieSerial: `CF27-${dieTag}`,
    busMask,
    busMaskHex: busMask.toString(16).padStart(2, '0'),
    aesSubkeyBuf,
    aesSubkeyHex: aesSubkeyBuf.toString('hex'),
    subSeed,
  };
}

export function getChronosTeamSecrets(teamId) {
  const base = getPhantomOrChronosSeed(teamId, 'master');
  const prng = new DeterministicPrng(base.subSeed);

  // Node 1: Ternary 4x4 reticle
  const reticle = buildReticlePuzzle(prng);

  // Node 2: 32-bit combinational gate netlist
  const netlist = buildGateNetlist(prng);

  // Node 3: Custom Chronos-16 RISC BootROM
  const rom = buildChronosRom(prng, base.dieSerial, base.busMask);

  // Node 4: 8-byte AES CPA subkey (already derived cleanly in base)
  const aesSubkeyHex = base.aesSubkeyHex;

  // Node 5: Unknown irreducible polynomial GF(2^8) faulty interpolation
  const gfPoly = buildGfPolyChallenge(prng);

  // Node 6: Cross-Node Silicon Die Attestation
  const attKey = crypto
    .createHash('sha256')
    .update(`CHRONOS:${base.dieSerial}:${base.busMaskHex}:${netlist.gateKeyHex}`)
    .digest();
  const attMsg = `${rom.bootPasscodeHex}|${aesSubkeyHex}|${gfPoly.polyHex}|${gfPoly.polyDigest}`;
  const finalAttestation = crypto.createHmac('sha256', attKey).update(attMsg).digest('hex');

  return {
    dieSerial: base.dieSerial,
    busMask: base.busMask,
    busMaskHex: base.busMaskHex,
    reticle,
    netlist,
    rom,
    aesSubkeyHex,
    gfPoly,
    finalAttestation,
  };
}
