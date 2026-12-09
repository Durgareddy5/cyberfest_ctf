/**
 * CyberFest 2027 CTF — Challenge 01: Merkle Clock (6-Stage Hardened Human-First Core)
 *
 * Pure Logic, Visual Geometry, Audio DSP, Custom Bytecode VM, Binary Slicing,
 * Modular Linear Algebra (F_{2^61-1}), & Byzantine Consensus.
 *
 * 100% deterministic & stateless per teamId via HMAC-SHA256(FLAG_PEPPER).
 */
import crypto from 'node:crypto';

export const PRIME_P = (1n << 61n) - 1n; // 2305843009213693951n
export const VECTOR_DIM = 6;
export const VALID_FRAME_COUNT = 12;
export const CORRUPT_CRC_COUNT = 4;
export const BYZANTINE_FAULT_COUNT = 2;
export const FRAME_SIZE = 72;

// Non-standard reflected 32-bit CRC polynomials (never standard IEEE 0xEDB88320!)
const CUSTOM_CRC_POLYS = [
  0x82f63b78, // CRC-32C (Castagnoli)
  0xeb31d82e, // CRC-32K (Koopman)
  0x992c1a4c, // CRC-32K2
  0xd5828281, // CRC-32Q reflected
];

// Primitive 16-bit Galois LFSR masks
const LFSR_MASKS = [0xb400, 0xd008, 0xa010, 0xc804];

// Clean 5x7 dot-matrix bitmap font for 0-9 and A-F (used for Stage 2 3D point cloud)
const FONT_5X7 = {
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11100', '10010', '10001', '10001', '10001', '10010', '11100'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
};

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

  nextFloat() {
    return this.nextUInt32() / 0x100000000;
  }

  nextFieldElement() {
    const raw = this.nextBytes(8).readBigUInt64BE(0) & ((1n << 61n) - 1n);
    if (raw === 0n || raw >= PRIME_P) return (raw % (PRIME_P - 1n)) + 1n;
    return raw;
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

export function modP(x) {
  const r = x % PRIME_P;
  return r < 0n ? r + PRIME_P : r;
}

export function customCrc32(buf, poly) {
  let crc = 0xffffffff;
  const p = poly >>> 0;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let k = 0; k < 8; k++) {
      crc = crc & 1 ? (crc >>> 1) ^ p : crc >>> 1;
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function lfsrKeystream(seed16, tapMask, length) {
  let state = (seed16 & 0xffff) || 0xace1;
  const out = Buffer.alloc(length);
  for (let i = 0; i < length; i++) {
    let byteVal = 0;
    for (let b = 0; b < 8; b++) {
      const lsb = state & 1;
      byteVal = (byteVal << 1) | lsb;
      state >>>= 1;
      if (lsb) state ^= tapMask;
    }
    out[i] = byteVal & 0xff;
  }
  return out;
}

export function xorBuf(a, b) {
  const out = Buffer.alloc(a.length);
  for (let i = 0; i < a.length; i++) out[i] = a[i] ^ b[i % b.length];
  return out;
}

/**
 * Derives all 6 stages' deterministic secret parameters for a given teamId.
 */
export function getTeamSecrets(teamId) {
  const pepper = process.env.FLAG_PEPPER || 'cyberfest-2027-dev-pepper-change-me';
  const seedHex = crypto
    .createHmac('sha256', pepper)
    .update(`merkle-clock-6stage:v2:${String(teamId).trim()}`)
    .digest('hex');

  const prng = new DeterministicPrng(seedHex);

  // Stage 1: 6-symbol hidden automaton sync sequence over {'0','1','2','3'} + 4-hex stage1Key
  const syncSeq = Array.from({ length: 6 }, () => String(prng.nextUInt32() % 4)).join('');
  const stage1Key = prng.nextBytes(2).toString('hex'); // 4 lowercase hex chars

  // Stage 2: 6-char uppercase hex optical glyph + hidden alignment angles
  const hexChars = '0123456789ABCDEF';
  const stage2Glyph = Array.from({ length: 6 }, () => hexChars[prng.nextUInt32() % 16]).join('');
  const stage2Target = {
    azimuthDeg: 25 + (prng.nextUInt32() % 310), // 25..334 deg
    elevationDeg: -38 + (prng.nextUInt32() % 77), // -38..+38 deg
    depthFocus: 20 + (prng.nextUInt32() % 61), // 20..80 (percentage)
  };

  // Stage 3: 32-bit DSP BFSK key (8 lowercase hex chars) -> upper 16 bits seed LFSR!
  const stage3KeyBuf = prng.nextBytes(4);
  const stage3Key = stage3KeyBuf.toString('hex');
  const lfsrSeed16 = stage3KeyBuf.readUInt16BE(0) || 0x1337;

  // Stage 4: Undocumented custom bytecode protocol constants
  const frameMagic = Buffer.from([
    0x43, // 'C'
    0x46, // 'F'
    0x80 | (prng.nextUInt32() % 0x7f),
    0x20 | (prng.nextUInt32() % 0x5f),
  ]);
  const crcPoly = CUSTOM_CRC_POLYS[prng.nextUInt32() % CUSTOM_CRC_POLYS.length];
  const lfsrTap = LFSR_MASKS[prng.nextUInt32() % LFSR_MASKS.length];
  const seqXorConst = prng.nextUInt32() & 0xffff;
  const stage4Probe = prng.nextBytes(16);

  // Stage 4 calibration digest = customCrc32(xor(probe, lfsr(lfsrSeed16, lfsrTap, 16)), crcPoly)
  const probeWhitened = xorBuf(stage4Probe, lfsrKeystream(lfsrSeed16, lfsrTap, 16));
  const stage4Digest = customCrc32(probeWhitened, crcPoly).toString(16).padStart(8, '0');

  // Stage 5 & 6: Secret 6-element vector over F_{2^61-1} + 2 Byzantine-faulty frame IDs
  const stateVector = Array.from({ length: VECTOR_DIM }, () => prng.nextFieldElement());
  const shuffledIds = prng.shuffle(Array.from({ length: VALID_FRAME_COUNT }, (_, i) => i));
  const faultyFrameIds = shuffledIds.slice(0, BYZANTINE_FAULT_COUNT).sort((a, b) => a - b);
  const faultySet = new Set(faultyFrameIds);

  const validFramesData = [];
  for (let frameId = 0; frameId < VALID_FRAME_COUNT; frameId++) {
    const coeffs = Array.from({ length: VECTOR_DIM }, () => prng.nextFieldElement());
    let rhs = 0n;
    for (let j = 0; j < VECTOR_DIM; j++) {
      rhs = modP(rhs + modP(coeffs[j] * stateVector[j]));
    }
    if (faultySet.has(frameId)) {
      rhs = modP(rhs + prng.nextFieldElement());
    }
    validFramesData.push({ frameId, coeffs, rhs });
  }

  // Stage 5 extraction proof: SHA256 of sorted 12 de-whitened RHS decimals
  const stage5Proof = crypto
    .createHash('sha256')
    .update(validFramesData.map((f) => f.rhs.toString(10)).join(':'))
    .digest('hex');

  // Stage 6 cross-stage salted Merkle root (binds Stage 1 + Stage 2 + Stage 6 stateVector!)
  const merkleRoot = computeSaltedMerkleRoot(stateVector, stage1Key, stage2Glyph);

  return {
    seedHex,
    syncSeq,
    stage1Key,
    stage2Glyph,
    stage2Target,
    stage3Key,
    stage3KeyBuf,
    lfsrSeed16,
    frameMagic,
    crcPoly,
    lfsrTap,
    seqXorConst,
    stage4Probe,
    stage4Digest,
    stateVector,
    faultyFrameIds,
    validFramesData,
    stage5Proof,
    merkleRoot,
  };
}

export function computeSaltedMerkleRoot(stateVector, stage1Key, stage2Glyph) {
  const s1 = String(stage1Key).trim().toLowerCase();
  const s2 = String(stage2Glyph).trim().toUpperCase();
  let level = stateVector.map((val, idx) =>
    crypto
      .createHash('sha256')
      .update(`CF27:${s1}:${s2}:${idx}:${BigInt(val).toString(10)}`)
      .digest()
  );

  while (level.length > 1) {
    const next = [];
    for (let i = 0; i < level.length; i += 2) {
      const left = level[i];
      const right = i + 1 < level.length ? level[i + 1] : level[i];
      next.push(
        crypto
          .createHash('sha256')
          .update(Buffer.concat([Buffer.from('CF27:NODE:', 'ascii'), left, right]))
          .digest()
      );
    }
    level = next;
  }
  return level[0].toString('hex');
}

/* ============================================================================
 * STAGE 1: Black-Box Mealy Automaton Probe
 * ========================================================================== */
export function probeStage1Automaton(teamId, rawInput) {
  const sec = getTeamSecrets(teamId);
  const input = String(rawInput || '').trim();
  if (!/^[0-3]{1,12}$/.test(input)) {
    return {
      accepted: false,
      error: 'Transducer only accepts pulse symbols 0, 1, 2, or 3 (length 1..12).',
    };
  }

  let matched = 0;
  let collapsed = false;
  for (let i = 0; i < input.length; i++) {
    if (!collapsed && i < sec.syncSeq.length && input[i] === sec.syncSeq[i]) {
      matched += 1;
    } else {
      collapsed = true;
    }
  }

  const resonance = collapsed
    ? Math.max(0, Math.min(9, (input.charCodeAt(input.length - 1) * 7 + matched) % 9))
    : Math.round((matched / sec.syncSeq.length) * 100);

  const stateHash = crypto
    .createHash('sha256')
    .update(`${sec.seedHex}:probe:${input}:${matched}:${collapsed}`)
    .digest('hex')
    .slice(0, 12);

  const lockedIn = !collapsed && matched === sec.syncSeq.length;

  return {
    accepted: true,
    length: input.length,
    resonance,
    stateHash,
    status: lockedIn
      ? 'LOCK_ACQUIRED'
      : collapsed
      ? 'PHASE_COLLAPSE'
      : 'HARMONIC_CLIMB',
    stage1Key: lockedIn ? sec.stage1Key : null,
  };
}

/* ============================================================================
 * STAGE 2: Interactive 3D-to-2D Optical Phase-Alignment Point Cloud
 * ========================================================================== */
export function buildStage2PointCloud(teamId) {
  const sec = getTeamSecrets(teamId);
  const prng = new DeterministicPrng(
    crypto.createHash('sha256').update(`${sec.seedHex}:stage2`).digest('hex')
  );

  // Build 2D canonical target points for the 6-char hex glyph
  const canonical = [];
  const charSpacing = 6.6;
  const totalW = 6 * charSpacing - 1.6;
  const ox = -totalW / 2;
  const oy = -3.0;

  for (let ci = 0; ci < 6; ci++) {
    const bmp = FONT_5X7[sec.stage2Glyph[ci]];
    for (let row = 0; row < 7; row++) {
      for (let col = 0; col < 5; col++) {
        if (bmp[row][col] === '1') {
          const x = ox + ci * charSpacing + col;
          const y = oy + row;
          const z = (prng.nextFloat() - 0.5) * 34; // Spread across depth Z
          canonical.push([x, y, z, 1]);
        }
      }
    }
  }

  // Add subtle background dust points so raw cloud looks abstract until focused
  for (let d = 0; d < 75; d++) {
    canonical.push([
      (prng.nextFloat() - 0.5) * 44,
      (prng.nextFloat() - 0.5) * 26,
      (prng.nextFloat() - 0.5) * 44,
      0,
    ]);
  }

  // Apply inverse of the team's hidden alignment angles so ONLY matching sliders re-align it!
  const az = (-sec.stage2Target.azimuthDeg * Math.PI) / 180;
  const el = (-sec.stage2Target.elevationDeg * Math.PI) / 180;
  const focusShear = (sec.stage2Target.depthFocus - 50) * 0.04;

  const cosY = Math.cos(az);
  const sinY = Math.sin(az);
  const cosX = Math.cos(el);
  const sinX = Math.sin(el);

  const scrambled = prng.shuffle(canonical).map(([cx, cy, cz]) => {
    // Undo depth shear first
    const sx = cx - cz * focusShear;
    const sy = cy - cz * focusShear * 0.45;
    const sz = cz;
    // Rotate X inverse
    const y1 = sy * cosX - sz * sinX;
    const z1 = sy * sinX + sz * cosX;
    // Rotate Y inverse
    const x2 = sx * cosY + z1 * sinY;
    const z2 = -sx * sinY + z1 * cosY;
    return [
      Math.round(x2 * 100) / 100,
      Math.round(y1 * 100) / 100,
      Math.round(z2 * 100) / 100,
    ];
  });

  return {
    pointCount: scrambled.length,
    points: scrambled,
  };
}

/* ============================================================================
 * STAGE 3: Procedural 16-bit PCM .wav Audio BFSK Signal (Zero Dependencies)
 * ========================================================================== */
export function buildStage3Wav(teamId) {
  const sec = getTeamSecrets(teamId);
  const prng = new DeterministicPrng(
    crypto.createHash('sha256').update(`${sec.seedHex}:stage3wav`).digest('hex')
  );

  const sampleRate = 16000;
  const bitSamples = 640; // 40 ms per bit
  const leadSamples = 4800; // 0.3 s lead noise
  const tailSamples = 4800; // 0.3 s tail noise

  // Bitstream: [0xAB preamble (8b)] + [stage3KeyBuf (32b)] + [XOR checksum byte (8b)] = 48 bits
  const payloadBytes = Buffer.alloc(6);
  payloadBytes[0] = 0xab; // 10101011 sync preamble
  sec.stage3KeyBuf.copy(payloadBytes, 1);
  payloadBytes[5] =
    payloadBytes[1] ^ payloadBytes[2] ^ payloadBytes[3] ^ payloadBytes[4] ^ 0x55;

  const bits = [];
  for (let bi = 0; bi < payloadBytes.length; bi++) {
    for (let k = 7; k >= 0; k--) {
      bits.push((payloadBytes[bi] >> k) & 1);
    }
  }

  const totalSamples = leadSamples + bits.length * bitSamples + tailSamples;
  const pcm = Buffer.alloc(totalSamples * 2);

  const f0 = 4200; // Bit '0' carrier
  const f1 = 5100; // Bit '1' carrier
  let fskPhase = 0;

  for (let n = 0; n < totalSamples; n++) {
    const t = n / sampleRate;
    // Loud low-frequency decoys + subtle white noise
    const decoy1 = 0.28 * Math.sin(2 * Math.PI * 440 * t);
    const decoy2 = 0.22 * Math.sin(2 * Math.PI * 1180 * t);
    const noise = (prng.nextFloat() * 2 - 1) * 0.06;

    let fsk = 0;
    const dataIdx = n - leadSamples;
    if (dataIdx >= 0 && dataIdx < bits.length * bitSamples) {
      const bitIdx = Math.floor(dataIdx / bitSamples);
      const posInBit = dataIdx % bitSamples;
      const freq = bits[bitIdx] ? f1 : f0;
      fskPhase += (2 * Math.PI * freq) / sampleRate;
      // Smooth Hann-like edge ramp to keep spectrum sharp
      const env =
        posInBit < 32
          ? posInBit / 32
          : posInBit > bitSamples - 32
          ? (bitSamples - posInBit) / 32
          : 1;
      fsk = 0.26 * env * Math.sin(fskPhase);
    }

    const mixed = Math.max(-0.98, Math.min(0.98, decoy1 + decoy2 + noise + fsk));
    pcm.writeInt16LE(Math.round(mixed * 32767), n * 2);
  }

  // Standard 44-byte RIFF/WAVE header
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // PCM format
  header.writeUInt16LE(1, 22); // Mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28); // Byte rate
  header.writeUInt16LE(2, 32); // Block align
  header.writeUInt16LE(16, 34); // Bits per sample
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(pcm.length, 40);

  return Buffer.concat([header, pcm]);
}

/* ============================================================================
 * STAGE 4: Undocumented Custom Bytecode VM (`codec.vm` + opaque runner)
 *
 * Bytecode packs the team's undocumented Stage 5 protocol constants inside
 * custom VM instructions (zero plain-text comments):
 *   0x11 <r> <imm32> : LOAD32  R[r] = imm32  (XOR-encoded in bytecode with 0x5A3C19E7)
 *   0x24 <r> <imm32> : XOR32   R[r] ^= imm32
 *   0x37 <r> <s1>    : SHL16   R[r] = ((R[r] << s1) | (R[r] >>> (32 - s1))) >>> 0
 *   0x4A             : WHITEN  in-place Galois LFSR(seed=R0, tap=R1) over input buffer
 *   0x5E             : CRC32   R4 = customCrc32(inputBuf, poly=R2)
 *   0xFF             : HALT    return { digest: R4, magic: R3, poly: R2, tap: R1, seqXor: R5 }
 * ========================================================================== */
const VM_CONST_MASK = 0x5a3c19e7;

export function buildStage4VmBundle(teamId) {
  const sec = getTeamSecrets(teamId);
  const magicU32 = sec.frameMagic.readUInt32BE(0);

  const ops = [];
  const pushLoadXor = (reg, targetVal) => {
    const masked = (targetVal ^ VM_CONST_MASK) >>> 0;
    const b1 = Buffer.alloc(6);
    b1[0] = 0x11;
    b1[1] = reg;
    b1.writeUInt32BE(masked, 2);
    ops.push(b1);

    const b2 = Buffer.alloc(6);
    b2[0] = 0x24;
    b2[1] = reg;
    b2.writeUInt32BE(VM_CONST_MASK, 2);
    ops.push(b2);
  };

  // R0 = lfsrSeed16 (injected at runtime from Stage 3 key), R1 = lfsrTap, R2 = crcPoly, R3 = frameMagic, R5 = seqXorConst
  pushLoadXor(1, sec.lfsrTap);
  pushLoadXor(2, sec.crcPoly);
  pushLoadXor(3, magicU32);
  pushLoadXor(5, sec.seqXorConst);
  ops.push(Buffer.from([0x4a])); // WHITEN probe buffer with Galois LFSR(R0, R1)
  ops.push(Buffer.from([0x5e])); // R4 = customCrc32(buf, R2)
  ops.push(Buffer.from([0xff])); // HALT

  const rawCode = Buffer.concat(ops);
  // Pad cleanly to 128 bytes with deterministic junk after HALT
  const prng = new DeterministicPrng(
    crypto.createHash('sha256').update(`${sec.seedHex}:stage4pad`).digest('hex')
  );
  const padded = Buffer.concat([rawCode, prng.nextBytes(Math.max(0, 128 - rawCode.length))]).subarray(0, 128);

  const runnerSource = `// Minimal undocumented bytecode interpreter (zero comments)
export function execVm(code, buf, r0) {
  const R = new Uint32Array(8);
  R[0] = r0 >>> 0;
  const dv = new DataView(code.buffer, code.byteOffset, code.byteLength);
  const out = new Uint8Array(buf);
  let ip = 0;
  while (ip < code.length) {
    const op = code[ip++];
    if (op === 0x11) { const r = code[ip++]; R[r] = dv.getUint32(ip, false); ip += 4; }
    else if (op === 0x24) { const r = code[ip++]; R[r] = (R[r] ^ dv.getUint32(ip, false)) >>> 0; ip += 4; }
    else if (op === 0x4a) {
      let s = (R[0] & 0xffff) || 0xace1, m = R[1] & 0xffff;
      for (let i = 0; i < out.length; i++) {
        let v = 0;
        for (let b = 0; b < 8; b++) { const l = s & 1; v = (v << 1) | l; s >>>= 1; if (l) s ^= m; }
        out[i] ^= v & 0xff;
      }
    } else if (op === 0x5e) {
      let c = 0xffffffff, p = R[2] >>> 0;
      for (let i = 0; i < out.length; i++) {
        c ^= out[i];
        for (let k = 0; k < 8; k++) c = (c & 1) ? ((c >>> 1) ^ p) : (c >>> 1);
      }
      R[4] = (c ^ 0xffffffff) >>> 0;
    } else if (op === 0xff) {
      return { r1: R[1], r2: R[2], r3: R[3], r4: R[4], r5: R[5], out };
    } else throw new Error('BAD_OP_' + op.toString(16));
  }
  return null;
}
`;

  return {
    vmBase64: padded.toString('base64'),
    vmBytes: padded,
    probeHex: sec.stage4Probe.toString('hex'),
    runnerSource,
  };
}

/* ============================================================================
 * STAGE 5: Large (~1.2 MB) Noisy Unaligned Binary Telemetry Stream
 * ========================================================================== */
function encodeHardenedFrame(sec, { frameId, coeffs, rhs, corruptCrc = false }) {
  const buf = Buffer.alloc(FRAME_SIZE);
  sec.frameMagic.copy(buf, 0);
  buf[4] = 0x02;
  buf[5] = 0x00;
  buf.writeUInt16BE((frameId ^ sec.seqXorConst) & 0xffff, 6);

  // Build 56-byte raw payload (6x UInt64BE coeffs + 1x UInt64BE rhs), then whiten via Stage 3/4 LFSR!
  const plainPayload = Buffer.alloc(56);
  for (let j = 0; j < VECTOR_DIM; j++) {
    plainPayload.writeBigUInt64BE(modP(coeffs[j]), j * 8);
  }
  plainPayload.writeBigUInt64BE(modP(rhs), 48);

  const keystream = lfsrKeystream((sec.lfsrSeed16 ^ (frameId * 0x0101)) & 0xffff, sec.lfsrTap, 56);
  const whitened = xorBuf(plainPayload, keystream);
  whitened.copy(buf, 8);

  // Reserved tag bytes [64..67]
  buf.writeUInt32BE(0x20270002, 64);

  let crc = customCrc32(buf.subarray(0, 68), sec.crcPoly);
  if (corruptCrc) crc = (crc ^ 0xbad00001) >>> 0;
  buf.writeUInt32BE(crc, 68);
  return buf;
}

export function buildStage5BinaryDump(teamId) {
  const sec = getTeamSecrets(teamId);
  const prng = new DeterministicPrng(
    crypto.createHash('sha256').update(`${sec.seedHex}:stage5bin`).digest('hex')
  );

  // Build 12 real frames + 4 corrupted-CRC frames
  const realFrames = sec.validFramesData.map((f) =>
    encodeHardenedFrame(sec, { frameId: f.frameId, coeffs: f.coeffs, rhs: f.rhs, corruptCrc: false })
  );
  for (let d = 0; d < CORRUPT_CRC_COUNT; d++) {
    realFrames.push(
      encodeHardenedFrame(sec, {
        frameId: VALID_FRAME_COUNT + d,
        coeffs: Array.from({ length: VECTOR_DIM }, () => prng.nextFieldElement()),
        rhs: prng.nextFieldElement(),
        corruptCrc: true,
      })
    );
  }

  // Also sprinkle 240 decoy frames that share magic bytes [0..1] ("CF") or full magic with bad CRC
  const decoyFrames = [];
  for (let i = 0; i < 60; i++) {
    decoyFrames.push(
      encodeHardenedFrame(sec, {
        frameId: 100 + i,
        coeffs: Array.from({ length: VECTOR_DIM }, () => prng.nextFieldElement()),
        rhs: prng.nextFieldElement(),
        corruptCrc: true,
      })
    );
  }

  const allEmbedded = prng.shuffle([...realFrames, ...decoyFrames]);
  const chunks = [];

  // Interleave with random unaligned binary noise (~1.15 MB total)
  for (let i = 0; i < allEmbedded.length; i++) {
    const gapSize = 9000 + (prng.nextUInt32() % 11000); // Irregular unaligned byte offset!
    const noise = prng.nextBytes(gapSize);
    // Prevent accidental random occurrence of the 4-byte magic inside noise
    for (let k = 0; k <= noise.length - 4; k++) {
      if (
        noise[k] === sec.frameMagic[0] &&
        noise[k + 1] === sec.frameMagic[1] &&
        noise[k + 2] === sec.frameMagic[2] &&
        noise[k + 3] === sec.frameMagic[3]
      ) {
        noise[k + 3] ^= 0xff;
      }
    }
    chunks.push(noise, allEmbedded[i]);
  }
  chunks.push(prng.nextBytes(12345));

  return Buffer.concat(chunks);
}
