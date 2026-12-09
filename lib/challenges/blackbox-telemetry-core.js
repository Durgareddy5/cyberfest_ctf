/**
 * CyberFest 2027 CTF — Challenge 04: BlackBox Telemetry (Digital Forensics · Medium · 500 pts)
 *
 * Pure Digital Forensics & Incident Telemetry Pipeline:
 *   Node 1 (ingress):  Flash Sector Chain Reconstruction (CRC-8 Integrity & Linked prevHash)
 *   Node 2 (image):    Authentic PNG Chunk Forensics (bBxK) & Blue-Channel LSB Bit-Plane Extraction
 *   Node 3 (disk):     Raw 64KB MicroFS-512 Disk Image — Deleted File Carving & Zlib Recovery
 *   Node 4 (journal):  HMAC-Chained Write-Ahead Log (WAL) Tamper Detection
 *   Node 5 (memory):   32KB Volatile RAM Dump — Virtual-Address Doubly-Linked Heap Struct Walking
 *   Node 6 (seal):     Cross-Node HMAC-SHA256 Chain-of-Custody Evidence Seal
 *
 * 100% deterministic & stateless per teamId via HMAC-SHA256(FLAG_PEPPER).
 */
import crypto from 'node:crypto';
import zlib from 'node:zlib';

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
 * STANDARD CHECKSUM PRIMITIVES (CRC-8, CRC-16-CCITT, CRC-32)
 * ========================================================================== */
export function crc8(buf) {
  let crc = 0x00;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let b = 0; b < 8; b++) {
      crc = crc & 0x80 ? ((crc << 1) ^ 0x07) & 0xff : (crc << 1) & 0xff;
    }
  }
  return crc & 0xff;
}

export function crc16Ccitt(buf) {
  let crc = 0xffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i] << 8;
    for (let b = 0; b < 8; b++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc & 0xffff;
}

export function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let b = 0; b < 8; b++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (~crc) >>> 0;
}

/* ============================================================================
 * NODE 1: 8 Raw NAND Flash Sectors (6 Linked Valid + 2 Corrupted Ghost Sectors)
 *
 * Sector layout (16 bytes):
 *   [0..1]  Magic 0xBB 0x27
 *   [2]     sectorId (unique byte 0x10..0x17)
 *   [3]     prevCrc8 (0x00 for root sector; previous valid sector's byte[15] otherwise)
 *   [4..14] Telemetry payload bytes (11 bytes)
 *   [15]    sectorCrc8 = crc8(bytes[0..14])
 * ========================================================================== */
function buildFlashSectors(prng) {
  const allIds = prng.shuffle([0x10, 0x11, 0x12, 0x13, 0x14, 0x15, 0x16, 0x17]);
  const validIds = allIds.slice(0, 6);
  const ghostIds = allIds.slice(6, 8);

  const validChain = [];
  let prevCrc = 0x00;
  const usedCrcs = new Set([0x00]);

  for (let idx = 0; idx < 6; idx++) {
    let raw = null;
    let c = 0;
    // Guarantee distinct CRC-8 values along the chain so prevCrc link is 100% unique!
    do {
      raw = Buffer.alloc(16);
      raw[0] = 0xbb;
      raw[1] = 0x27;
      raw[2] = validIds[idx];
      raw[3] = prevCrc;
      prng.nextBytes(11).copy(raw, 4);
      c = crc8(raw.subarray(0, 15));
      raw[15] = c;
    } while (usedCrcs.has(c));

    usedCrcs.add(c);
    prevCrc = c;
    validChain.push({
      sectorId: `0x${validIds[idx].toString(16).padStart(2, '0')}`,
      hex: raw.toString('hex'),
    });
  }

  // Build 2 ghost sectors: one with corrupted CRC-8, one with a broken/forged prevCrc
  const ghosts = [];
  {
    const g1 = Buffer.alloc(16);
    g1[0] = 0xbb;
    g1[1] = 0x27;
    g1[2] = ghostIds[0];
    g1[3] = Buffer.from(validChain[2].hex, 'hex')[15]; // looks linked to slot 2, but CRC-8 is corrupted!
    prng.nextBytes(11).copy(g1, 4);
    g1[15] = (crc8(g1.subarray(0, 15)) ^ 0x55) & 0xff;
    ghosts.push({
      sectorId: `0x${ghostIds[0].toString(16).padStart(2, '0')}`,
      hex: g1.toString('hex'),
    });
  }
  {
    const g2 = Buffer.alloc(16);
    g2[0] = 0xbb;
    g2[1] = 0x27;
    g2[2] = ghostIds[1];
    // Unused prevCrc that matches no valid sector (orphan ghost with valid CRC-8!)
    let orphanPrev = 0xa1;
    while (usedCrcs.has(orphanPrev)) orphanPrev = (orphanPrev + 1) & 0xff;
    g2[3] = orphanPrev;
    prng.nextBytes(11).copy(g2, 4);
    g2[15] = crc8(g2.subarray(0, 15));
    ghosts.push({
      sectorId: `0x${ghostIds[1].toString(16).padStart(2, '0')}`,
      hex: g2.toString('hex'),
    });
  }

  const scrambled = prng.shuffle([...validChain, ...ghosts]);
  return {
    sectors: scrambled,
    expectedOrder: validChain.map((s) => s.sectorId),
  };
}

export function verifySectorOrder(flashData, submittedOrder) {
  if (!Array.isArray(submittedOrder) || submittedOrder.length !== 6) {
    return { ok: false, reason: 'Submit exactly 6 ordered sector IDs (excluding the 2 corrupted/orphaned ghost sectors).' };
  }
  const norm = submittedOrder.map((s) => String(s).trim().toLowerCase());
  const expected = flashData.expectedOrder.map((s) => s.toLowerCase());
  for (let i = 0; i < 6; i++) {
    if (norm[i] !== expected[i]) {
      return {
        ok: false,
        reason: 'Sector chain mismatch. Verify CRC-8 (poly 0x07) over bytes [0..14] and chain byte[3] == previous sector byte[15] starting from 0x00.',
      };
    }
  }
  return { ok: true };
}

/* ============================================================================
 * NODE 2: Authentic PNG Generation (IHDR + Decoy tEXt + Custom bBxK + Blue-LSB)
 * ========================================================================== */
function makePngChunk(typeStr, dataBuf) {
  const typeBuf = Buffer.from(typeStr, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(dataBuf.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, dataBuf])), 0);
  return Buffer.concat([lenBuf, typeBuf, dataBuf, crcBuf]);
}

export function buildForensicPng(teamId) {
  const sec = getBlackboxTeamSecrets(teamId);
  const prng = new DeterministicPrng(
    crypto.createHash('sha256').update(`${sec.seedHex}:png`).digest('hex')
  );

  const width = 128;
  const height = 128;
  const { startRow, colStart, stride } = sec.pngParams;

  // Build 64-bit covert payload: [0x5A, 0xA5] + [4B frameToken] + [2B CRC16-CCITT(bytes[0..5])]
  const frameTokenBuf = Buffer.from(sec.frameToken, 'hex');
  const payload = Buffer.alloc(8);
  payload[0] = 0x5a;
  payload[1] = 0xa5;
  frameTokenBuf.copy(payload, 2);
  payload.writeUInt16BE(crc16Ccitt(payload.subarray(0, 6)), 6);

  const bits = [];
  for (let b = 0; b < 8; b++) {
    for (let k = 7; k >= 0; k--) bits.push((payload[b] >> k) & 1);
  }

  // Map pixel index (y * width + x) -> bit value for the 64 stego coordinates
  const bitAtPixel = new Map();
  for (let i = 0; i < 64; i++) {
    const pxIdx = (startRow * width + colStart + i * stride) % (width * height);
    bitAtPixel.set(pxIdx, bits[i]);
  }

  // Synthesize dark radar/starfield RGB scanlines (filter byte 0 per row)
  const rawScanlines = Buffer.alloc(height * (1 + width * 3));
  const cx = width / 2;
  const cy = height / 2;

  for (let y = 0; y < height; y++) {
    const rowOff = y * (1 + width * 3);
    rawScanlines[rowOff] = 0; // Filter type 0 (None)
    for (let x = 0; x < width; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const ring = Math.abs((dist % 22) - 11) < 1.1 ? 34 : 0;
      const cross = Math.abs(dx) < 1 || Math.abs(dy) < 1 ? 18 : 0;
      const noise = prng.nextUInt32() & 7;

      const r = Math.min(255, 8 + Math.floor(ring * 0.4) + noise);
      const g = Math.min(255, 16 + Math.floor(ring * 0.9) + cross + noise);
      let b = Math.min(255, 24 + ring + cross + noise);

      const pxIdx = y * width + x;
      if (bitAtPixel.has(pxIdx)) {
        b = (b & 0xfe) | bitAtPixel.get(pxIdx);
      } else {
        // Keep background blue LSB pseudo-random so visual LSB dump doesn't trivially reveal pixels
        b = (b & 0xfe) | (prng.nextUInt32() & 1);
      }

      const pOff = rowOff + 1 + x * 3;
      rawScanlines[pOff] = r;
      rawScanlines[pOff + 1] = g;
      rawScanlines[pOff + 2] = b;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  // Custom ancillary chunk 'bBxK' (4 bytes XOR-masked with imageXorKey!):
  // [0] startRow ^ key, [1] colStart ^ key, [2] stride ^ key, [3] checksum ^ key
  const k = sec.imageXorKey;
  const bbxRaw = Buffer.from([startRow, colStart, stride, (startRow ^ colStart ^ stride) & 0xff]);
  const bbxMasked = Buffer.from(bbxRaw.map((v) => v ^ k));

  const decoyText1 = Buffer.from(`FlightSensor\0OPTICAL_CAMERA_NAV_${sec.flightId}`, 'latin1');
  const decoyText2 = Buffer.from(`Comment\0DECOY_TOKEN=deadbeef00000000 (check ancillary chunks)`, 'latin1');

  const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const idatData = zlib.deflateSync(rawScanlines, { level: 6 });

  return Buffer.concat([
    pngSig,
    makePngChunk('IHDR', ihdr),
    makePngChunk('tEXt', decoyText1),
    makePngChunk('bBxK', bbxMasked),
    makePngChunk('tEXt', decoyText2),
    makePngChunk('IDAT', idatData),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/* ============================================================================
 * NODE 3: Raw 64KB MicroFS-512 Disk Image — Deleted File Carving & Zlib
 *
 * Disk Layout (128 sectors x 512 bytes = 65,536 bytes):
 *   Sector 0: Superblock [0..3] "MFS5" | [4..5] secSize(512) | [6..7] totalSec(128) | [8..9] dirSec(1) | [10..11] fatSec(2)
 *   Sector 1: Root Directory (16 entries x 32 bytes):
 *     [0]      status (0x01=ACTIVE, 0xE5=DELETED, 0x00=EMPTY)
 *     [1..15]  filename (15B ASCII null-padded)
 *     [16..17] startCluster (uint16LE)
 *     [18..21] fileSize (uint32LE)
 *     [22..25] crc32 (uint32LE)
 *   Sector 2: Cluster FAT (128 x uint16LE: next cluster, 0xFFFF=EOF, 0x0000=FREE)
 *   Sectors 3..127: Data Clusters
 *     Deleted file clusters carry an 8-byte internal container header:
 *       [0..3] "FRG1" | [4..5] seq (uint16LE 0..3) | [6..7] total (uint16LE 4) | [8..511] payload chunk (504B)
 * ========================================================================== */
export function buildMicroFsDisk(teamId) {
  const sec = getBlackboxTeamSecrets(teamId);
  const prng = new DeterministicPrng(
    crypto.createHash('sha256').update(`${sec.seedHex}:disk`).digest('hex')
  );

  const SEC_SIZE = 512;
  const TOTAL_SECS = 128;
  const img = Buffer.alloc(SEC_SIZE * TOTAL_SECS, 0x00);

  // Fill free space with faint forensic background noise (non-FRG1)
  for (let s = 3; s < TOTAL_SECS; s++) {
    prng.nextBytes(SEC_SIZE).copy(img, s * SEC_SIZE);
    // Guarantee random noise never accidentally begins with "FRG1"
    if (img.subarray(s * SEC_SIZE, s * SEC_SIZE + 4).toString('ascii') === 'FRG1') {
      img[s * SEC_SIZE] = 0x00;
    }
  }

  // Sector 0: Superblock
  img.write('MFS5', 0, 'ascii');
  img.writeUInt16LE(SEC_SIZE, 4);
  img.writeUInt16LE(TOTAL_SECS, 6);
  img.writeUInt16LE(1, 8);
  img.writeUInt16LE(2, 10);
  img.write(sec.flightId, 16, 'ascii');

  const fat = new Uint16Array(TOTAL_SECS);
  fat[0] = 0xffff;
  fat[1] = 0xffff;
  fat[2] = 0xffff;

  const dirEntries = [];
  const usedClusters = new Set([0, 1, 2]);
  const allocCluster = () => {
    let c;
    do {
      c = prng.nextInt(4, 124);
    } while (usedClusters.has(c));
    usedClusters.add(c);
    return c;
  };

  // Write 4 decoy active files
  const decoys = [
    { name: 'telemetry.txt', text: `FLIGHT=${sec.flightId}\nALTITUDE=34200ft\nSTATUS=NOMINAL_BEFORE_ANOMALY\nNOTE=Vault archive was purged prior to impact.\n` },
    { name: 'gps_track.csv', text: `t,lat,lon\n0,17.3917,78.3195\n10,17.3921,78.3204\n20,17.3940,78.3228\n` },
    { name: 'imu_cal.cfg', text: `GYRO_BIAS=0.0014\nACCEL_SCALE=9.80665\nCHECKSUM_OK=1\n` },
    { name: 'readme.log', text: `MicroFS-512 Flight Recorder v2.7 — Unallocated clusters are not zero-wiped upon deletion.\n` },
  ];

  for (const f of decoys) {
    const data = Buffer.from(f.text, 'utf8');
    const c = allocCluster();
    fat[c] = 0xffff;
    img.fill(0, c * SEC_SIZE, (c + 1) * SEC_SIZE);
    data.copy(img, c * SEC_SIZE);
    dirEntries.push({
      status: 0x01,
      name: f.name,
      startCluster: c,
      size: data.length,
      crc: crc32(data),
    });
  }

  // Build deleted evidence archive (JSON padded to >1600B so zlib output spans multiple fragments cleanly, or padded raw zlib)
  const evidenceObj = {
    flightId: sec.flightId,
    classification: 'BLACKBOX_DELETED_VAULT',
    diskSecret: sec.diskSecret,
    walKey: sec.walKey,
    telemetryNotes: Array.from({ length: 42 }, (_, i) =>
      `REC_${String(i).padStart(2, '0')}:${crypto.createHash('sha256').update(`${sec.seedHex}:pad:${i}`).digest('hex')}`
    ),
  };
  const zlibPayload = zlib.deflateSync(Buffer.from(JSON.stringify(evidenceObj, null, 2), 'utf8'), { level: 6 });

  // Split zlibPayload into 4 non-contiguous unallocated clusters (each cluster: 8B header + up to 504B payload)
  const CHUNK_CAP = 504;
  const fragTotal = Math.max(4, Math.ceil(zlibPayload.length / CHUNK_CAP));
  const fragClusters = Array.from({ length: fragTotal }, () => allocCluster());

  for (let seq = 0; seq < fragTotal; seq++) {
    const cl = fragClusters[seq];
    fat[cl] = 0x0000; // Marked FREE / unallocated because file was deleted!
    const slice = zlibPayload.subarray(seq * CHUNK_CAP, Math.min(zlibPayload.length, (seq + 1) * CHUNK_CAP));
    const secBuf = Buffer.alloc(SEC_SIZE, 0x00);
    secBuf.write('FRG1', 0, 'ascii');
    secBuf.writeUInt16LE(seq, 4);
    secBuf.writeUInt16LE(fragTotal, 6);
    slice.copy(secBuf, 8);
    secBuf.copy(img, cl * SEC_SIZE);
  }

  // Deleted root directory entry (status = 0xE5, retains startCluster, exact zlib fileSize, and crc32!)
  dirEntries.push({
    status: 0xe5,
    name: '?vault.zlib',
    startCluster: fragClusters[0],
    size: zlibPayload.length,
    crc: crc32(zlibPayload),
  });

  // Write Sector 1: Root Directory
  const shuffledDir = prng.shuffle(dirEntries);
  shuffledDir.forEach((e, idx) => {
    const off = SEC_SIZE + idx * 32;
    img[off] = e.status;
    img.write(e.name.slice(0, 15), off + 1, 'ascii');
    img.writeUInt16LE(e.startCluster, off + 16);
    img.writeUInt32LE(e.size, off + 18);
    img.writeUInt32LE(e.crc, off + 22);
  });

  // Write Sector 2: FAT
  for (let i = 0; i < TOTAL_SECS; i++) {
    img.writeUInt16LE(fat[i], 2 * SEC_SIZE + i * 2);
  }

  return img;
}

/* ============================================================================
 * NODE 4: Tampered HMAC-Chained Write-Ahead Log (160 JSONL Records, 4 Tampered)
 * ========================================================================== */
export function computeWalMac(walKey, entry) {
  const msg = `${entry.seq}|${entry.ts_ms}|${entry.subsystem}|${entry.event}|${entry.deltaScore}|${entry.prevMac}`;
  return crypto.createHmac('sha256', walKey).update(msg).digest('hex').slice(0, 16);
}

export function buildWalJournal(teamId) {
  const sec = getBlackboxTeamSecrets(teamId);
  const prng = new DeterministicPrng(
    crypto.createHash('sha256').update(`${sec.seedHex}:wal`).digest('hex')
  );

  const subsystems = ['NAV', 'PROP', 'THERM', 'COMMS', 'POWER', 'ATTITUDE'];
  const events = ['SYNC_OK', 'GYRO_DRIFT', 'BUS_PING', 'VALVE_ADJ', 'TELEM_TX', 'HEARTBEAT', 'THERMAL_CHK'];
  const tamperedSet = new Set(sec.tamperedSeqs);

  const entries = [];
  let prevValidMac = '0000000000000000';
  let ts = 1790679000000;

  for (let seq = 1; seq <= 160; seq++) {
    ts += prng.nextInt(150, 900);
    const entry = {
      seq,
      ts_ms: ts,
      subsystem: subsystems[prng.nextUInt32() % subsystems.length],
      event: events[prng.nextUInt32() % events.length],
      deltaScore: prng.nextInt(-15, 40),
      prevMac: prevValidMac,
      mac: '',
    };

    const realMac = computeWalMac(sec.walKey, entry);
    if (tamperedSet.has(seq)) {
      // Attacker forged deltaScore after signing (invalid MAC!) and authentic chain skips over this entry
      entry.deltaScore += 250;
      entry.mac = realMac; // Stale pre-tamper MAC no longer matches forged deltaScore!
    } else {
      entry.mac = realMac;
      prevValidMac = realMac;
    }
    entries.push(entry);
  }

  return {
    entries,
    chainTipMac: prevValidMac,
    jsonl: entries.map((e) => JSON.stringify(e)).join('\n'),
  };
}

/* ============================================================================
 * NODE 5: 32KB Volatile RAM Heap Dump — Virtual-Address Doubly-Linked Structs
 *
 * Base virtual address: 0x20000000 .. 0x20007FFF (32,768 bytes)
 * struct FlightNode (32 bytes, little-endian):
 *   [0..3]   uint32LE magic     = 0x464E4F44 ('FNOD')
 *   [4..7]   uint32LE vaddrNext (0x2000xxxx or 0x00000000 at tail)
 *   [8..11]  uint32LE vaddrPrev (0x2000xxxx or 0x00000000 at head)
 *   [12..15] uint32LE nodeIndex (0..11)
 *   [16..19] uint32LE keyShard
 *   [20..23] uint32LE xorPad
 *   [24..27] uint32LE flags     (bit 0 = VALID, bit 1 = ACTIVE -> 0x03)
 *   [28..31] uint32LE crc32     = crc32(bytes[0..27])
 * ========================================================================== */
export const RAM_BASE_VADDR = 0x20000000;

export function buildRamDump(teamId) {
  const sec = getBlackboxTeamSecrets(teamId);
  const prng = new DeterministicPrng(
    crypto.createHash('sha256').update(`${sec.seedHex}:ram`).digest('hex')
  );

  const RAM_SIZE = 32768;
  const ram = prng.nextBytes(RAM_SIZE);

  // Clear any accidental magic matches in background RAM noise
  for (let i = 0; i <= RAM_SIZE - 4; i += 4) {
    if (ram.readUInt32LE(i) === 0x464e4f44) ram[i] = 0x00;
  }

  // Pick 20 non-overlapping 32-byte aligned slots (12 real linked nodes + 8 orphan decoys)
  const slotPool = [];
  for (let off = 64; off < RAM_SIZE - 64; off += 64) slotPool.push(off);
  const chosenSlots = prng.shuffle(slotPool).slice(0, 20);
  const realSlots = chosenSlots.slice(0, 12);
  const decoySlots = chosenSlots.slice(12, 20);

  const writeNode = (offset, { nextV, prevV, idx, shard, pad, flags, badCrc }) => {
    const buf = Buffer.alloc(32);
    buf.writeUInt32LE(0x464e4f44, 0);
    buf.writeUInt32LE(nextV >>> 0, 4);
    buf.writeUInt32LE(prevV >>> 0, 8);
    buf.writeUInt32LE(idx >>> 0, 12);
    buf.writeUInt32LE(shard >>> 0, 16);
    buf.writeUInt32LE(pad >>> 0, 20);
    buf.writeUInt32LE(flags >>> 0, 24);
    const c = crc32(buf.subarray(0, 28));
    buf.writeUInt32LE((badCrc ? c ^ 0xdeadbeef : c) >>> 0, 28);
    buf.copy(ram, offset);
  };

  // Write the 12 authentic doubly-linked FlightNode structs
  for (let i = 0; i < 12; i++) {
    const nextV = i < 11 ? RAM_BASE_VADDR + realSlots[i + 1] : 0;
    const prevV = i > 0 ? RAM_BASE_VADDR + realSlots[i - 1] : 0;
    const { shard, pad } = sec.ramShards[i];
    writeNode(realSlots[i], {
      nextV,
      prevV,
      idx: i,
      shard,
      pad,
      flags: 0x03,
      badCrc: false,
    });
  }

  // Write 8 decoy structs (broken CRCs, missing VALID bit, or dangling pointers)
  for (let d = 0; d < 8; d++) {
    writeNode(decoySlots[d], {
      nextV: d % 2 === 0 ? 0 : RAM_BASE_VADDR + decoySlots[(d + 1) % 8],
      prevV: 0,
      idx: d,
      shard: prng.nextUInt32(),
      pad: prng.nextUInt32(),
      flags: d % 2 === 0 ? 0x02 : 0x03, // half missing VALID bit 0, half broken CRC!
      badCrc: d % 2 === 1,
    });
  }

  return ram;
}

/* ============================================================================
 * MASTER PER-TEAM DERIVATION
 * ========================================================================== */
export function getBlackboxTeamSecrets(teamId) {
  const pepper = process.env.FLAG_PEPPER || 'cyberfest-2027-dev-pepper-change-me';
  const seedHex = crypto
    .createHmac('sha256', pepper)
    .update(`blackbox-telemetry:v1:${String(teamId).trim()}`)
    .digest('hex');

  const prng = new DeterministicPrng(seedHex);

  // Node 1: Flash sectors + derived flightId & imageXorKey
  const flash = buildFlashSectors(prng);
  const flightTag = prng.nextBytes(2).toString('hex').toUpperCase();
  const flightId = `FLT-${flightTag}`;
  const imageXorKey = 0x21 + (prng.nextUInt32() % 200);
  const imageXorKeyHex = imageXorKey.toString(16).padStart(2, '0');

  // Node 2: PNG stego params & frameToken
  const pngParams = {
    startRow: prng.nextInt(12, 60),
    colStart: prng.nextInt(5, 95),
    stride: prng.nextInt(17, 53),
  };
  const frameToken = prng.nextBytes(4).toString('hex');

  // Node 3: Deleted disk secrets (diskSecret + walKey)
  const diskSecret = prng.nextBytes(6).toString('hex');
  const walKey = prng.nextBytes(4).toString('hex');

  // Node 4: 4 tampered WAL sequence indices (in 10..150) & deterministic chainTipMac
  const seqPool = Array.from({ length: 140 }, (_, i) => i + 10);
  const tamperedSeqs = prng.shuffle(seqPool).slice(0, 4).sort((a, b) => a - b);

  // Compute chainTipMac cleanly without recursion
  const walPrng = new DeterministicPrng(
    crypto.createHash('sha256').update(`${seedHex}:wal`).digest('hex')
  );
  const subsystems = ['NAV', 'PROP', 'THERM', 'COMMS', 'POWER', 'ATTITUDE'];
  const events = ['SYNC_OK', 'GYRO_DRIFT', 'BUS_PING', 'VALVE_ADJ', 'TELEM_TX', 'HEARTBEAT', 'THERMAL_CHK'];
  const tamperedSet = new Set(tamperedSeqs);
  let prevValidMac = '0000000000000000';
  let ts = 1790679000000;
  for (let seq = 1; seq <= 160; seq++) {
    ts += walPrng.nextInt(150, 900);
    const entry = {
      seq,
      ts_ms: ts,
      subsystem: subsystems[walPrng.nextUInt32() % subsystems.length],
      event: events[walPrng.nextUInt32() % events.length],
      deltaScore: walPrng.nextInt(-15, 40),
      prevMac: prevValidMac,
    };
    if (!tamperedSet.has(seq)) {
      prevValidMac = computeWalMac(walKey, entry);
    }
  }
  const chainTipMac = prevValidMac;

  // Node 5: 12 linked RAM shards -> 48-byte unmasked evidence buffer -> first 16 hex of SHA-256
  const ramShards = Array.from({ length: 12 }, () => ({
    shard: prng.nextUInt32(),
    pad: prng.nextUInt32(),
  }));
  const evidenceBuf = Buffer.alloc(48);
  ramShards.forEach(({ shard, pad }, i) => {
    evidenceBuf.writeUInt32LE((shard ^ pad) >>> 0, i * 4);
  });
  const ramEvidenceHash = crypto.createHash('sha256').update(evidenceBuf).digest('hex').slice(0, 16);

  // Node 6: Cross-Node Chain-of-Custody HMAC-SHA256 Seal
  const sealKey = crypto
    .createHash('sha256')
    .update(`BLACKBOX:${flightId}:${imageXorKeyHex}:${frameToken}`)
    .digest();
  const sealMsg = `${diskSecret}|${walKey}|${tamperedSeqs.join(',')}|${chainTipMac}|${ramEvidenceHash}`;
  const finalSeal = crypto.createHmac('sha256', sealKey).update(sealMsg).digest('hex');

  return {
    seedHex,
    flash,
    flightId,
    imageXorKey,
    imageXorKeyHex,
    pngParams,
    frameToken,
    diskSecret,
    walKey,
    tamperedSeqs,
    chainTipMac,
    ramShards,
    ramEvidenceHash,
    finalSeal,
  };
}
