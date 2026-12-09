/**
 * CyberFest 2027 CTF — Challenge 10: Wasm Labyrinth (Reverse Engineering · Medium · 500 pts)
 *
 * Pure Bytecode, Automaton, Compression & Deobfuscation Reverse Engineering:
 *   Node 1 (ingress):   Reversible Second-Order 16-Bit Cellular Automaton Backward Stepping
 *   Node 2 (automaton): Weighted 42-State DFA License-Key Reversal
 *   Node 3 (wasm):      Authentic Executable WebAssembly (.wasm) Binary Disassembly & Inversion
 *   Node 4 (huffman):   Custom Canonical Huffman + Byte-Delta Compressed Stream Reversal
 *   Node 5 (ast):       Mixed Boolean-Arithmetic (MBA) Expression Deobfuscation mod 2^32
 *   Node 6 (engine):    Cross-Node HMAC-SHA256 Runtime Engine Verification Seal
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
 * NODE 1: Reversible Second-Order 16-Bit Cellular Automaton
 *
 * Evolution (periodic wrap mod 16):
 *   next[i] = prev[i] ^ ruleBit(cur[(i-1)&15], cur[i], cur[(i+1)&15])
 * Strictly reversible backward:
 *   prev[i] = next[i] ^ ruleBit(cur[(i-1)&15], cur[i], cur[(i+1)&15])
 * ========================================================================== */
export function caApplyRule(curRow, ruleNum) {
  let out = 0;
  for (let i = 0; i < 16; i++) {
    const left = (curRow >>> ((i + 1) & 15)) & 1;
    const mid = (curRow >>> i) & 1;
    const right = (curRow >>> ((i + 15) & 15)) & 1;
    const idx = (left << 2) | (mid << 1) | right;
    const bit = (ruleNum >>> idx) & 1;
    out |= bit << i;
  }
  return out & 0xffff;
}

export function caForward(row0, row1, ruleNum, steps = 5) {
  const rows = [row0 & 0xffff, row1 & 0xffff];
  for (let s = 0; s < steps; s++) {
    const prev = rows[rows.length - 2];
    const cur = rows[rows.length - 1];
    rows.push((prev ^ caApplyRule(cur, ruleNum)) & 0xffff);
  }
  return rows;
}

function buildCellularPuzzle(prng) {
  const rulePool = [30, 90, 110, 105, 150, 73, 182];
  const ruleNum = rulePool[prng.nextUInt32() % rulePool.length];
  const row0 = prng.nextUInt32() & 0xffff;
  const row1 = prng.nextUInt32() & 0xffff;
  const rows = caForward(row0, row1, ruleNum, 5); // rows[0..6]
  return {
    ruleNum,
    steps: 5,
    row0Hex: row0.toString(16).padStart(4, '0'),
    row1Hex: row1.toString(16).padStart(4, '0'),
    row5Hex: rows[5].toString(16).padStart(4, '0'),
    row6Hex: rows[6].toString(16).padStart(4, '0'),
  };
}

/* ============================================================================
 * NODE 2: Weighted 42-State DFA License-Key Reversal
 *
 * Alphabet: 'A'..'H' (8 symbols), exact length 10, start 'S00', accept 'S41'.
 * Guaranteed unique valid path of length 10 reaching S41 with exact weight sum!
 * ========================================================================== */
export function buildLicenseDfa(teamId) {
  const sec = getWasmLabTeamSecrets(teamId);
  const prng = new DeterministicPrng(
    crypto.createHash('sha256').update(`${sec.seedHex}:dfa`).digest('hex')
  );

  const ALPHA = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  const NUM_STATES = 42;
  const startState = 'S00';
  const acceptState = 'S41';

  // Pick 9 distinct intermediate states along the unique accepting path (step 0..9 -> S41)
  const midPool = prng.shuffle(Array.from({ length: 40 }, (_, i) => i + 1));
  const pathStates = [0, ...midPool.slice(0, 9), 41];
  const trapStates = midPool.slice(9); // 31 decoy states (never transition to S41 on step 9!)

  const transitions = {};
  for (let s = 0; s < NUM_STATES; s++) transitions[`S${String(s).padStart(2, '0')}`] = {};

  // Wire authentic accepting path with known weights
  let targetWeight = 0;
  for (let step = 0; step < 10; step++) {
    const u = `S${String(pathStates[step]).padStart(2, '0')}`;
    const v = `S${String(pathStates[step + 1]).padStart(2, '0')}`;
    const sym = sec.licenseKey[step];
    const w = prng.nextInt(17, 89);
    targetWeight += w;
    transitions[u][sym] = { to: v, weight: w };
  }

  // Wire realistic dense decoy transitions (ensure NO decoy edge enters any later pathState or S41 prematurely,
  // guaranteeing the 10-step accepting path is 100% unique!)
  const decoyPool = trapStates.map((n) => `S${String(n).padStart(2, '0')}`);
  for (let s = 0; s < NUM_STATES; s++) {
    const u = `S${String(s).padStart(2, '0')}`;
    for (const sym of ALPHA) {
      if (transitions[u][sym]) continue;
      // Add decoy transitions into trap states (plus occasional decoy paths to S41 with WRONG weight via a distinct trap!)
      const to = decoyPool[prng.nextUInt32() % decoyPool.length];
      transitions[u][sym] = { to, weight: prng.nextInt(10, 95) };
    }
  }

  // Add 3 sneaky decoy transitions into S41 from trap states with huge mismatched weights (+5000)
  for (let k = 0; k < 3; k++) {
    const u = decoyPool[k];
    transitions[u][ALPHA[k]] = { to: acceptState, weight: 4000 + k * 77 };
  }

  return {
    alphabet: ALPHA,
    keyLength: 10,
    startState,
    acceptState,
    targetWeight,
    transitions,
  };
}

/* ============================================================================
 * NODE 3: Authentic Executable WebAssembly (.wasm) Binary Synthesizer
 *
 * Exports: verify(a: i32, b: i32) -> i32 (returns 1 iff (a, b) is exact key!)
 * ========================================================================== */
function uleb128(val) {
  const out = [];
  let v = val >>> 0;
  do {
    let b = v & 0x7f;
    v >>>= 7;
    if (v !== 0) b |= 0x80;
    out.push(b);
  } while (v !== 0);
  return Buffer.from(out);
}

function sleb128(val) {
  const out = [];
  let v = val | 0; // signed 32-bit
  let more = true;
  while (more) {
    let b = v & 0x7f;
    v >>= 7;
    if ((v === 0 && (b & 0x40) === 0) || (v === -1 && (b & 0x40) !== 0)) {
      more = false;
    } else {
      b |= 0x80;
    }
    out.push(b);
  }
  return Buffer.from(out);
}

function wasmSection(id, contentBuf) {
  return Buffer.concat([Buffer.from([id]), uleb128(contentBuf.length), contentBuf]);
}

function rotl32(v, s) {
  const n = s & 31;
  return (((v << n) | (v >>> (32 - n))) >>> 0);
}

export function buildVerifierWasm(teamId) {
  const sec = getWasmLabTeamSecrets(teamId);
  const { rounds, initA, initB } = sec.wasm;

  // Simulate forward to compute exact targetA, targetB
  let a = initA >>> 0;
  let b = initB >>> 0;
  for (const r of rounds) {
    a = ((a ^ r.xorA) + r.addA) >>> 0;
    a = rotl32(a, r.rotA);
    b = (b ^ a) >>> 0;
    b = Math.imul(b, r.mulB) >>> 0;
    b = (b + r.addB) >>> 0;
    a = (a ^ rotl32(b, r.rotB)) >>> 0;
  }
  const targetA = a >>> 0;
  const targetB = b >>> 0;

  // Emit real WebAssembly MVP bytecode for verify(param 0 = a, param 1 = b) -> i32
  const op = [];
  const emit = (...bytes) => op.push(...bytes);
  const emitI32Const = (u32) => {
    op.push(0x41, ...sleb128(u32 | 0));
  };

  for (const r of rounds) {
    // a = rotl((a ^ xorA) + addA, rotA)
    emit(0x20, 0x00); emitI32Const(r.xorA); emit(0x73); // i32.xor
    emitI32Const(r.addA); emit(0x6a);                   // i32.add
    emitI32Const(r.rotA); emit(0x77);                   // i32.rotl
    emit(0x21, 0x00);                                   // local.set 0

    // b = ((b ^ a) * mulB) + addB
    emit(0x20, 0x01, 0x20, 0x00, 0x73);                 // b ^ a
    emitI32Const(r.mulB); emit(0x6c);                   // i32.mul
    emitI32Const(r.addB); emit(0x6a);                   // i32.add
    emit(0x21, 0x01);                                   // local.set 1

    // a = a ^ rotl(b, rotB)
    emit(0x20, 0x00);
    emit(0x20, 0x01); emitI32Const(r.rotB); emit(0x77); // rotl(b, rotB)
    emit(0x73);                                         // i32.xor
    emit(0x21, 0x00);                                   // local.set 0
  }

  // Return (a == targetA) & (b == targetB)
  emit(0x20, 0x00); emitI32Const(targetA); emit(0x46);  // i32.eq
  emit(0x20, 0x01); emitI32Const(targetB); emit(0x46);  // i32.eq
  emit(0x71);                                           // i32.and
  emit(0x0b);                                           // end

  const funcBody = Buffer.concat([Buffer.from([0x00]), Buffer.from(op)]); // 0 extra local decls
  const codeSec = wasmSection(10, Buffer.concat([Buffer.from([0x01]), uleb128(funcBody.length), funcBody]));

  // Section 1: Type [(i32, i32) -> (i32)]
  const typeSec = wasmSection(1, Buffer.from([0x01, 0x60, 0x02, 0x7f, 0x7f, 0x01, 0x7f]));
  // Section 3: Function [type 0]
  const funcSec = wasmSection(3, Buffer.from([0x01, 0x00]));
  // Section 7: Export ["verify" -> func 0]
  const expName = Buffer.from('verify', 'ascii');
  const exportSec = wasmSection(
    7,
    Buffer.concat([Buffer.from([0x01]), uleb128(expName.length), expName, Buffer.from([0x00, 0x00])])
  );

  const header = Buffer.from([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);
  return Buffer.concat([header, typeSec, funcSec, exportSec, codeSec]);
}

/* ============================================================================
 * NODE 4: Custom Canonical Huffman + Byte-Delta Compressed Stream (packed_stream.bin)
 *
 * Format:
 *   [0..3]  ASCII "CHUF"
 *   [4..5]  uint16BE symbolCount
 *   [6..]   symbolCount x [uint8 sym, uint8 bitLen]
 *   [next 4B] uint32BE origLen
 *   [rest]  MSB-first Canonical Huffman bitstream (padded with 0 bits at end)
 * Post-Huffman decode:
 *   Bytes are byte-delta encoded seeded with seedByte = parseInt(vmSaltHex.slice(0,2), 16):
 *   plain[i] = (prev + delta[i]) & 0xFF, starting with prev = seedByte!
 * ========================================================================== */
function buildHuffmanLengths(freqMap) {
  const nodes = [...freqMap.entries()].map(([sym, freq]) => ({ sym, freq, left: null, right: null }));
  if (nodes.length === 1) return new Map([[nodes[0].sym, 1]]);
  while (nodes.length > 1) {
    nodes.sort((a, b) => a.freq - b.freq || (a.sym ?? 999) - (b.sym ?? 999));
    const left = nodes.shift();
    const right = nodes.shift();
    nodes.push({ sym: null, freq: left.freq + right.freq, left, right });
  }
  const lens = new Map();
  const walk = (n, d) => {
    if (n.sym !== null) { lens.set(n.sym, d); return; }
    walk(n.left, d + 1);
    walk(n.right, d + 1);
  };
  walk(nodes[0], 0);
  return lens;
}

export function assignCanonicalCodes(entries) {
  // entries: [{ sym, len }] -> sorted by (len asc, sym asc)
  const sorted = [...entries].sort((a, b) => a.len - b.len || a.sym - b.sym);
  const codeMap = new Map();
  let code = 0;
  let prevLen = 0;
  for (const { sym, len } of sorted) {
    code <<= len - prevLen;
    codeMap.set(sym, { code, len, bits: code.toString(2).padStart(len, '0') });
    code++;
    prevLen = len;
  }
  return codeMap;
}

export function buildPackedHuffmanStream(teamId) {
  const sec = getWasmLabTeamSecrets(teamId);
  const plainText = JSON.stringify(
    {
      moduleId: sec.moduleId,
      codec: 'canonical-huffman-delta-v1',
      status: 'DECOMPRESSED_OK',
      huffmanSecret: sec.huffmanSecret,
      telemetryPadding: 'CYBERFEST2027_REV_STREAM_INTEGRITY_VERIFIED',
    },
    null,
    2
  );
  const plainBuf = Buffer.from(plainText, 'utf8');

  // Byte-delta encode seeded with first byte of vmSaltHex
  const seedByte = parseInt(sec.vmSaltHex.slice(0, 2), 16) & 0xff;
  const deltaBuf = Buffer.alloc(plainBuf.length);
  let prev = seedByte;
  for (let i = 0; i < plainBuf.length; i++) {
    deltaBuf[i] = (plainBuf[i] - prev + 256) & 0xff;
    prev = plainBuf[i];
  }

  // Build frequency table & Canonical Huffman codes
  const freq = new Map();
  for (const b of deltaBuf) freq.set(b, (freq.get(b) || 0) + 1);
  const lenMap = buildHuffmanLengths(freq);
  const tableEntries = [...lenMap.entries()]
    .map(([sym, len]) => ({ sym, len }))
    .sort((a, b) => a.len - b.len || a.sym - b.sym);
  const codeMap = assignCanonicalCodes(tableEntries);

  // Encode bitstream MSB-first
  const bitChunks = [];
  for (const b of deltaBuf) bitChunks.push(codeMap.get(b).bits);
  const allBits = bitChunks.join('');
  const byteLen = Math.ceil(allBits.length / 8);
  const bitBuf = Buffer.alloc(byteLen, 0x00);
  for (let i = 0; i < allBits.length; i++) {
    if (allBits[i] === '1') {
      bitBuf[i >> 3] |= 1 << (7 - (i & 7));
    }
  }

  const hdr = Buffer.alloc(6);
  hdr.write('CHUF', 0, 'ascii');
  hdr.writeUInt16BE(tableEntries.length, 4);
  const tblBuf = Buffer.alloc(tableEntries.length * 2);
  tableEntries.forEach((e, i) => {
    tblBuf[i * 2] = e.sym;
    tblBuf[i * 2 + 1] = e.len;
  });
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(deltaBuf.length, 0);

  return Buffer.concat([hdr, tblBuf, lenBuf, bitBuf]);
}

/* ============================================================================
 * NODE 5: Mixed Boolean-Arithmetic (MBA) Obfuscated System mod 2^32
 *
 * Uses provable 32-bit MBA identities:
 *   add(u, v) = (u ^ v) + 2*(u & v) == u + v (mod 2^32)
 *   add2(u,v) = (u | v) + (u & v)   == u + v (mod 2^32)
 *   sub(u, v) = (u ^ v) - 2*((~u) & v) == u - v (mod 2^32)
 * Matrix M is unimodular (det = +/- 1 mod 2^32) so unique solution exists mod 2^32!
 * ========================================================================== */
function buildMbaPuzzle(prng) {
  const xs = Array.from({ length: 4 }, () => prng.nextUInt32() >>> 0);
  // Build lower-triangular * upper-triangular unit-diagonal matrix => det = 1 (odd -> invertible mod 2^32!)
  const L = [
    [1, 0, 0, 0],
    [prng.nextInt(1, 5), 1, 0, 0],
    [prng.nextInt(1, 4), prng.nextInt(1, 5), 1, 0],
    [prng.nextInt(1, 3), prng.nextInt(1, 4), prng.nextInt(1, 5), 1],
  ];
  const U = [
    [1, prng.nextInt(1, 5), prng.nextInt(1, 4), prng.nextInt(1, 3)],
    [0, 1, prng.nextInt(1, 5), prng.nextInt(1, 4)],
    [0, 0, 1, prng.nextInt(1, 5)],
    [0, 0, 0, 1],
  ];
  const M = [0, 1, 2, 3].map((i) =>
    [0, 1, 2, 3].map((j) => {
      let s = 0;
      for (let k = 0; k < 4; k++) s += L[i][k] * U[k][j];
      return s;
    })
  );

  const rhs = M.map((row) => {
    let acc = 0n;
    for (let j = 0; j < 4; j++) acc = (acc + BigInt(row[j]) * BigInt(xs[j])) & 0xffffffffn;
    return Number(acc) >>> 0;
  });

  // Render each equation as an obfuscated MBA C-style expression over uint32 (x0..x3)
  const equations = M.map((row, idx) => {
    const terms = row.map((c, j) => `(${c} * x${j})`);
    // Wrap pairs in real MBA addition identities!
    const t01 = `((${terms[0]} ^ ${terms[1]}) + 2 * (${terms[0]} & ${terms[1]}))`;
    const t23 = `((${terms[2]} | ${terms[3]}) + (${terms[2]} & ${terms[3]}))`;
    const full =
      idx % 2 === 0
        ? `((${t01} ^ ${t23}) + 2 * (${t01} & ${t23}))`
        : `((${t01} | ${t23}) + (${t01} & ${t23}))`;
    return {
      id: `EQ_${idx}`,
      expr: `${full} == 0x${rhs[idx].toString(16).padStart(8, '0')}  (mod 2^32)`,
      rhsHex: rhs[idx].toString(16).padStart(8, '0'),
    };
  });

  const xHexList = xs.map((v) => v.toString(16).padStart(8, '0'));
  const mbaSolutionHash = crypto.createHash('sha256').update(xHexList.join(':')).digest('hex').slice(0, 16);

  return {
    modulus: '2^32',
    solutionHex: xHexList,
    mbaSolutionHash,
    equations,
  };
}

/* ============================================================================
 * MASTER PER-TEAM DERIVATION
 * ========================================================================== */
export function getWasmLabTeamSecrets(teamId) {
  const pepper = process.env.FLAG_PEPPER || 'cyberfest-2027-dev-pepper-change-me';
  const seedHex = crypto
    .createHmac('sha256', pepper)
    .update(`wasm-labyrinth:v1:${String(teamId).trim()}`)
    .digest('hex');

  const prng = new DeterministicPrng(seedHex);

  // Node 1: Cellular automaton + derived moduleId & vmSaltHex
  const cellular = buildCellularPuzzle(prng);
  const moduleId = `WASM-${prng.nextBytes(2).toString('hex').toUpperCase()}`;
  const vmSaltHex = prng.nextBytes(4).toString('hex');

  // Node 2: 10-char DFA licenseKey over A..H
  const dfaAlpha = 'ABCDEFGH';
  const licenseKey = Array.from({ length: 10 }, () => dfaAlpha[prng.nextUInt32() % 8]).join('');

  // Node 3: Executable .wasm 4-round ARX key (initA, initB)
  const initA = prng.nextUInt32() >>> 0;
  const initB = prng.nextUInt32() >>> 0;
  const wasmKeyHex = initA.toString(16).padStart(8, '0') + initB.toString(16).padStart(8, '0');
  const rounds = Array.from({ length: 4 }, () => ({
    xorA: prng.nextUInt32() >>> 0,
    addA: prng.nextUInt32() >>> 0,
    rotA: prng.nextInt(3, 19),
    mulB: (prng.nextUInt32() | 1) >>> 0,
    addB: prng.nextUInt32() >>> 0,
    rotB: prng.nextInt(3, 19),
  }));

  // Node 4: Canonical Huffman + delta secret
  const huffmanSecret = prng.nextBytes(8).toString('hex');

  // Node 5: MBA deobfuscation system
  const mba = buildMbaPuzzle(prng);

  // Node 6: Cross-Node Runtime Engine HMAC-SHA256
  const engKey = crypto
    .createHash('sha256')
    .update(`WASM:${moduleId}:${vmSaltHex}:${licenseKey}`)
    .digest();
  const engMsg = `${wasmKeyHex}|${huffmanSecret}|${mba.mbaSolutionHash}`;
  const finalEngineMac = crypto.createHmac('sha256', engKey).update(engMsg).digest('hex');

  return {
    seedHex,
    cellular,
    moduleId,
    vmSaltHex,
    licenseKey,
    wasm: { initA, initB, rounds },
    wasmKeyHex,
    huffmanSecret,
    mba,
    finalEngineMac,
  };
}
