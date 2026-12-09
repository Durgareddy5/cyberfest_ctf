/**
 * CyberFest 2027 CTF — Challenge 07: Ring0 Atlas (Binary/Systems Architecture · Hard · 800 pts)
 *
 * Pure Low-Level Systems, OS Kernel & Binary Architecture Engineering:
 *   Node 1 (ingress):  System V AMD64 ABI Struct Alignment & Padding-Byte Stripping
 *   Node 2 (paging):   Authentic 64KB x86-64 4-Level Page Table Walk (CR3 -> PML4 -> PDPT -> PD -> PT)
 *   Node 3 (elf64):    Authentic System V ELF64 Object — Symbol Table & R_X86_64_64 Relocation Resolution
 *   Node 4 (stackvm):  Formal 16-Bit Register-Stack Micro-Op Chain Synthesis (Length-6 State Search)
 *   Node 5 (arena):    Deterministic First-Fit Boundary-Tag Coalescing Heap Allocator Simulation
 *   Node 6 (kernel):   Cross-Node HMAC-SHA256 Ring-0 Kernel Attestation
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
 * NODE 1: System V AMD64 ABI Struct Layout & Padding-Byte Stripping
 * ========================================================================== */
function buildAbiStructPuzzle(prng) {
  const catalog = [
    { name: 'flags', cType: 'uint8_t', size: 1, align: 1 },
    { name: 'ring_id', cType: 'uint16_t', size: 2, align: 2 },
    { name: 'cr_mask', cType: 'uint32_t', size: 4, align: 4 },
    { name: 'base_ptr', cType: 'uint64_t', size: 8, align: 8 },
    { name: 'tag_str', cType: 'char[3]', size: 3, align: 1 },
    { name: 'irq_vec', cType: 'uint16_t', size: 2, align: 2 },
    { name: 'epoch_lo', cType: 'uint32_t', size: 4, align: 4 },
    { name: 'guard_byte', cType: 'uint8_t', size: 1, align: 1 },
  ];

  // Guarantee non-trivial padding by shuffling fields
  const fields = prng.shuffle(catalog);
  let offset = 0;
  let maxAlign = 1;
  const layout = [];
  for (const f of fields) {
    maxAlign = Math.max(maxAlign, f.align);
    offset = Math.ceil(offset / f.align) * f.align;
    layout.push({ ...f, offset });
    offset += f.size;
  }
  const structSize = Math.ceil(offset / maxAlign) * maxAlign;

  // Populate raw buffer: canary noise in padding bytes, active field bytes in field spans
  const rawBuf = prng.nextBytes(structSize);
  const activeChunks = [];
  for (const f of layout) {
    const slice = rawBuf.subarray(f.offset, f.offset + f.size);
    activeChunks.push(slice);
  }
  const activeShaPrefix = crypto
    .createHash('sha256')
    .update(Buffer.concat(activeChunks))
    .digest('hex')
    .slice(0, 12);

  return {
    fields: fields.map(({ name, cType }) => ({ name, cType })),
    structSize,
    rawStructHex: rawBuf.toString('hex'),
    activeShaPrefix,
  };
}

/* ============================================================================
 * NODE 2: Authentic 64KB x86-64 4-Level Page Table Walk (phys_mem.bin)
 * ========================================================================== */
export function buildPagingMemory(teamId) {
  const sec = getRing0TeamSecrets(teamId);
  const prng = new DeterministicPrng(
    crypto.createHash('sha256').update(`${sec.seedHex}:paging`).digest('hex')
  );

  const MEM_SIZE = 65536; // 16 x 4096B physical pages
  const mem = Buffer.alloc(MEM_SIZE, 0x00);

  // Fill page 0 and unused pages with realistic non-zero kernel noise
  prng.nextBytes(MEM_SIZE).copy(mem, 0);

  const { pml4Page, pdptPage, pdPage, ptPage, dataPage, pml4Idx, pdptIdx, pdIdx, ptIdx, pageOff } =
    sec.paging;

  // Zero out the 4 page table pages before populating entries + decoys
  for (const pg of [pml4Page, pdptPage, pdPage, ptPage]) {
    mem.fill(0, pg * 4096, (pg + 1) * 4096);
  }

  const writePte = (pageNum, idx, targetPhysAddr, flags) => {
    const val = (BigInt(targetPhysAddr) & 0x000ffffffffff000n) | BigInt(flags);
    mem.writeBigUInt64LE(val, pageNum * 4096 + idx * 8);
  };

  // Insert 20 decoy entries per page table (either Present=0 or pointing to wrong pages)
  const usedPages = new Set([pml4Page, pdptPage, pdPage, ptPage, dataPage]);
  const decoyPages = Array.from({ length: 15 }, (_, i) => i + 1).filter((p) => !usedPages.has(p));

  const addDecoys = (tablePage, realIdx) => {
    for (let k = 0; k < 24; k++) {
      const idx = prng.nextInt(0, 511);
      if (idx === realIdx) continue;
      const dp = decoyPages[prng.nextUInt32() % decoyPages.length];
      // Mix Present=0 (0x006) and decoy Present=1 (0x007)
      writePte(tablePage, idx, dp * 4096, k % 2 === 0 ? 0x006 : 0x007);
    }
  };

  addDecoys(pml4Page, pml4Idx);
  addDecoys(pdptPage, pdptIdx);
  addDecoys(pdPage, pdIdx);
  addDecoys(ptPage, ptIdx);

  // Write the 4 authentic x86-64 Page Table Entries (Present=1 | RW=2 | User=4 = 0x007)
  writePte(pml4Page, pml4Idx, pdptPage * 4096, 0x007);
  writePte(pdptPage, pdptIdx, pdPage * 4096, 0x007);
  writePte(pdPage, pdIdx, ptPage * 4096, 0x007);
  writePte(ptPage, ptIdx, dataPage * 4096, 0x007);

  // Place the 8-byte secret physical word at the resolved physical address!
  const physAddr = dataPage * 4096 + pageOff;
  Buffer.from(sec.physWordHex, 'hex').copy(mem, physAddr);

  return mem;
}

/* ============================================================================
 * NODE 3: Authentic System V ELF64 Object (atlas_mod.elf)
 * ========================================================================== */
export function buildElf64Module(teamId) {
  const sec = getRing0TeamSecrets(teamId);
  const prng = new DeterministicPrng(
    crypto.createHash('sha256').update(`${sec.seedHex}:elf`).digest('hex')
  );

  // 1. Section name string table (.shstrtab)
  const shNames = ['', '.shstrtab', '.strtab', '.symtab', '.rodata', '.rela.rodata', '.note.cf27'];
  const shNameOffsets = {};
  const shStrParts = [];
  let shCur = 0;
  for (const name of shNames) {
    shNameOffsets[name] = shCur;
    const b = Buffer.from(`${name}\0`, 'ascii');
    shStrParts.push(b);
    shCur += b.length;
  }
  const shstrtab = Buffer.concat(shStrParts);

  // 2. Symbol string table (.strtab) + Symbol table (.symtab)
  const symSpecs = [
    { name: '', bind: 0, type: 0, shndx: 0, val: 0n, size: 0n }, // STN_UNDEF
    { name: 'atlas_seed_table', bind: 1, type: 1, shndx: 4, val: BigInt(sec.elf.tableOff), size: 32n },
    { name: 'ring0_anchor_a', bind: 1, type: 1, shndx: 4, val: sec.elf.symVals[0], size: 8n },
    { name: 'ring0_anchor_b', bind: 1, type: 1, shndx: 4, val: sec.elf.symVals[1], size: 8n },
    { name: 'ring0_anchor_c', bind: 1, type: 1, shndx: 4, val: sec.elf.symVals[2], size: 8n },
    { name: 'decoy_stub_0', bind: 1, type: 2, shndx: 4, val: 0x10n, size: 8n },
    { name: 'decoy_stub_1', bind: 1, type: 1, shndx: 4, val: 0x90n, size: 16n },
  ];

  const strParts = [];
  let strCur = 0;
  const symBufs = [];
  for (const s of symSpecs) {
    const nameOff = strCur;
    const nb = Buffer.from(`${s.name}\0`, 'ascii');
    strParts.push(nb);
    strCur += nb.length;

    const ent = Buffer.alloc(24);
    ent.writeUInt32LE(nameOff, 0);
    ent[4] = ((s.bind & 0xf) << 4) | (s.type & 0xf);
    ent[5] = 0;
    ent.writeUInt16LE(s.shndx, 6);
    ent.writeBigUInt64LE(s.val, 8);
    ent.writeBigUInt64LE(s.size, 16);
    symBufs.push(ent);
  }
  const strtab = Buffer.concat(strParts);
  const symtab = Buffer.concat(symBufs);

  // 3. .rodata (128 bytes): contains pre-relocation bytes, with slot 0 fixed and slots 1..3 overwritten by R_X86_64_64!
  const rodata = prng.nextBytes(128);
  rodata.writeBigUInt64LE(sec.elf.slot0Val, sec.elf.tableOff);
  // Pre-relocation placeholders for slots 1..3 (will be overwritten by .rela.rodata!)
  rodata.writeBigUInt64LE(0n, sec.elf.tableOff + 8);
  rodata.writeBigUInt64LE(0n, sec.elf.tableOff + 16);
  rodata.writeBigUInt64LE(0n, sec.elf.tableOff + 24);

  // 4. .rela.rodata: 3 real R_X86_64_64 (type=1) relocations targeting tableOff+8, +16, +24
  const relaBufs = [];
  for (let i = 0; i < 3; i++) {
    const ent = Buffer.alloc(24);
    const symIdx = BigInt(2 + i); // ring0_anchor_a, b, c
    ent.writeBigUInt64LE(BigInt(sec.elf.tableOff + (i + 1) * 8), 0); // r_offset
    ent.writeBigUInt64LE((symIdx << 32n) | 1n, 8);                   // r_info (R_X86_64_64 = 1)
    ent.writeBigInt64LE(sec.elf.addends[i], 16);                     // r_addend
    relaBufs.push(ent);
  }
  const relaRodata = Buffer.concat(relaBufs);

  // 5. .note.cf27: 8-byte XOR mask
  const noteSec = Buffer.from(sec.elf.noteMaskHex, 'hex');

  // Pack ELF64 binary with 8-byte alignment for sections
  const align8 = (n) => Math.ceil(n / 8) * 8;
  const secDataList = [
    { name: '.shstrtab', type: 3, flags: 0n, link: 0, info: 0, entsize: 0n, buf: shstrtab },
    { name: '.strtab', type: 3, flags: 0n, link: 0, info: 0, entsize: 0n, buf: strtab },
    { name: '.symtab', type: 2, flags: 0n, link: 2, info: 1, entsize: 24n, buf: symtab },
    { name: '.rodata', type: 1, flags: 2n, link: 0, info: 0, entsize: 0n, buf: rodata },
    { name: '.rela.rodata', type: 4, flags: 0x40n, link: 3, info: 4, entsize: 24n, buf: relaRodata },
    { name: '.note.cf27', type: 7, flags: 0n, link: 0, info: 0, entsize: 0n, buf: noteSec },
  ];

  let curOff = 64; // After 64-byte Elf64_Ehdr
  const secOffsets = [];
  for (const s of secDataList) {
    curOff = align8(curOff);
    secOffsets.push(curOff);
    curOff += s.buf.length;
  }
  const shoff = align8(curOff);
  const totalSize = shoff + 7 * 64;
  const elf = Buffer.alloc(totalSize, 0x00);

  // Write Elf64_Ehdr (64 bytes)
  elf.set([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1, 0], 0); // \x7fELF, 64-bit, LE, ver=1, SysV
  elf.writeUInt16LE(1, 16);   // e_type = ET_REL
  elf.writeUInt16LE(62, 18);  // e_machine = EM_X86_64
  elf.writeUInt32LE(1, 20);   // e_version
  elf.writeBigUInt64LE(0n, 24);
  elf.writeBigUInt64LE(0n, 32);
  elf.writeBigUInt64LE(BigInt(shoff), 40); // e_shoff
  elf.writeUInt32LE(0, 48);
  elf.writeUInt16LE(64, 52);  // e_ehsize
  elf.writeUInt16LE(0, 54);
  elf.writeUInt16LE(0, 56);
  elf.writeUInt16LE(64, 58);  // e_shentsize
  elf.writeUInt16LE(7, 60);   // e_shnum
  elf.writeUInt16LE(1, 62);   // e_shstrndx (.shstrtab)

  // Copy section payloads
  secDataList.forEach((s, i) => s.buf.copy(elf, secOffsets[i]));

  // Write Section Header Table (7 x 64B, entry 0 is SHT_NULL all-zeros)
  secDataList.forEach((s, i) => {
    const shPos = shoff + (i + 1) * 64;
    elf.writeUInt32LE(shNameOffsets[s.name], shPos + 0);
    elf.writeUInt32LE(s.type, shPos + 4);
    elf.writeBigUInt64LE(s.flags, shPos + 8);
    elf.writeBigUInt64LE(0n, shPos + 16);
    elf.writeBigUInt64LE(BigInt(secOffsets[i]), shPos + 24);
    elf.writeBigUInt64LE(BigInt(s.buf.length), shPos + 32);
    elf.writeUInt32LE(s.link, shPos + 40);
    elf.writeUInt32LE(s.info, shPos + 44);
    elf.writeBigUInt64LE(8n, shPos + 48);
    elf.writeBigUInt64LE(s.entsize, shPos + 56);
  });

  return elf;
}

/* ============================================================================
 * NODE 4: Formal 16-Bit Register-Stack Micro-Op Chain Synthesis (Length 6)
 * ========================================================================== */
function rol16(v, s) {
  const n = s & 15;
  const x = v & 0xffff;
  return ((x << n) | (x >>> (16 - n))) & 0xffff;
}

export function stepStackVm(regs, gadgetId, consts) {
  let [r0, r1, r2] = regs.map((x) => x & 0xffff);
  switch (gadgetId) {
    case 'G0': r0 = (r0 ^ r1) & 0xffff; break;
    case 'G1': r1 = (r1 + consts.k1) & 0xffff; break;
    case 'G2': [r0, r2] = [r2, r0]; break;
    case 'G3': r2 = rol16(r2, 5); break;
    case 'G4': r0 = (r0 + r2) & 0xffff; break;
    case 'G5': r1 = (r1 ^ consts.k2) & 0xffff; break;
    case 'G6': r2 = (r2 ^ r0) & 0xffff; break;
    case 'G7': r0 = Math.imul(r0, consts.k3 | 1) & 0xffff; break;
    default: throw new Error(`Unknown micro-op ${gadgetId}`);
  }
  return [r0, r1, r2];
}

export function runStackVmChain(initRegs, chain, consts) {
  let cur = [...initRegs];
  for (const g of chain) {
    cur = stepStackVm(cur, g, consts);
  }
  return cur;
}

function buildStackVmPuzzle(prng) {
  const initRegs = [prng.nextUInt32() & 0xffff, prng.nextUInt32() & 0xffff, prng.nextUInt32() & 0xffff];
  const consts = {
    k1: prng.nextInt(0x1001, 0xefff),
    k2: prng.nextInt(0x1001, 0xefff),
    k3: (prng.nextInt(0x0103, 0x3fff) | 1),
  };
  const allG = ['G0', 'G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7'];
  const solutionChain = Array.from({ length: 6 }, () => allG[prng.nextUInt32() % 8]);
  const targetRegs = runStackVmChain(initRegs, solutionChain, consts);
  return {
    chainLength: 6,
    initRegs,
    targetRegs,
    consts,
    solutionChain,
    gadgets: [
      { id: 'G0', desc: 'R0 = R0 ^ R1' },
      { id: 'G1', desc: `R1 = (R1 + 0x${consts.k1.toString(16).padStart(4, '0')}) & 0xFFFF` },
      { id: 'G2', desc: 'SWAP(R0, R2)' },
      { id: 'G3', desc: 'R2 = ROL16(R2, 5)' },
      { id: 'G4', desc: 'R0 = (R0 + R2) & 0xFFFF' },
      { id: 'G5', desc: `R1 = R1 ^ 0x${consts.k2.toString(16).padStart(4, '0')}` },
      { id: 'G6', desc: 'R2 = R2 ^ R0' },
      { id: 'G7', desc: `R0 = (R0 * 0x${(consts.k3 | 1).toString(16).padStart(4, '0')}) & 0xFFFF` },
    ],
  };
}

/* ============================================================================
 * NODE 5: Deterministic Boundary-Tag Coalescing Heap Allocator Simulator
 * ========================================================================== */
export function simulateHeapArena(ops, arenaSize = 4096) {
  // Blocks list: [{ offset, size, free, id }]
  const blocks = [{ offset: 0, size: arenaSize, free: true, id: null }];
  const align16 = (n) => Math.ceil(n / 16) * 16;

  for (const op of ops) {
    if (op.type === 'ALLOC') {
      const need = align16(8 + op.size);
      const idx = blocks.findIndex((b) => b.free && b.size >= need);
      if (idx < 0) continue; // safety guard
      const blk = blocks[idx];
      if (blk.size - need >= 16) {
        const rem = { offset: blk.offset + need, size: blk.size - need, free: true, id: null };
        blocks.splice(idx, 1, { offset: blk.offset, size: need, free: false, id: op.id }, rem);
      } else {
        blk.free = false;
        blk.id = op.id;
      }
    } else if (op.type === 'FREE') {
      let idx = blocks.findIndex((b) => !b.free && b.id === op.id);
      if (idx < 0) continue;
      blocks[idx].free = true;
      blocks[idx].id = null;
      // Merge with next if free
      if (idx + 1 < blocks.length && blocks[idx + 1].free) {
        blocks[idx].size += blocks[idx + 1].size;
        blocks.splice(idx + 1, 1);
      }
      // Merge with prev if free
      if (idx - 1 >= 0 && blocks[idx - 1].free) {
        blocks[idx - 1].size += blocks[idx].size;
        blocks.splice(idx, 1);
      }
    }
  }

  const freeBlocks = blocks.filter((b) => b.free);
  const freeCount = freeBlocks.length;
  const largestFreeSize = freeBlocks.reduce((m, b) => Math.max(m, b.size), 0);
  const descriptor = blocks.map((b) => `${b.offset}:${b.size}:${b.free ? 'F' : 'A'}`).join(',');
  const arenaLayoutHash = crypto.createHash('sha256').update(descriptor).digest('hex').slice(0, 16);

  return { blocks, freeCount, largestFreeSize, descriptor, arenaLayoutHash };
}

export function buildArenaTrace(teamId) {
  const sec = getRing0TeamSecrets(teamId);
  const prng = new DeterministicPrng(
    crypto.createHash('sha256').update(`${sec.seedHex}:arena`).digest('hex')
  );

  const ops = [];
  const liveIds = [];
  let nextId = 1;

  // Generate 75 realistic interleaved ALLOC/FREE ops producing splitting & bi-directional coalescing
  for (let step = 0; step < 75; step++) {
    const shouldFree = liveIds.length >= 6 && (liveIds.length >= 16 || prng.nextUInt32() % 100 < 44);
    if (shouldFree) {
      const pick = prng.nextUInt32() % liveIds.length;
      const [id] = liveIds.splice(pick, 1);
      ops.push({ step, type: 'FREE', id });
    } else {
      const id = `B${String(nextId++).padStart(2, '0')}`;
      const size = prng.nextInt(12, 210);
      liveIds.push(id);
      ops.push({ step, type: 'ALLOC', id, size });
    }
  }

  const result = simulateHeapArena(ops, 4096);
  return { arenaSize: 4096, ops, result };
}

/* ============================================================================
 * MASTER PER-TEAM DERIVATION
 * ========================================================================== */
export function getRing0TeamSecrets(teamId) {
  const pepper = process.env.FLAG_PEPPER || 'cyberfest-2027-dev-pepper-change-me';
  const seedHex = crypto
    .createHmac('sha256', pepper)
    .update(`ring0-atlas:v1:${String(teamId).trim()}`)
    .digest('hex');

  const prng = new DeterministicPrng(seedHex);

  // Node 1: ABI struct alignment
  const abi = buildAbiStructPuzzle(prng);

  // Node 2: x86-64 4-level paging parameters
  const pageOrder = prng.shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);
  const pml4Page = pageOrder[0];
  const pdptPage = pageOrder[1];
  const pdPage = pageOrder[2];
  const ptPage = pageOrder[3];
  const dataPage = pageOrder[4];
  const pml4Idx = prng.nextInt(1, 240);
  const pdptIdx = prng.nextInt(1, 500);
  const pdIdx = prng.nextInt(1, 500);
  const ptIdx = prng.nextInt(1, 500);
  const pageOff = prng.nextInt(8, 480) * 8; // 8-byte aligned within 4096B page

  const targetVaddrBig =
    (BigInt(pml4Idx) << 39n) |
    (BigInt(pdptIdx) << 30n) |
    (BigInt(pdIdx) << 21n) |
    (BigInt(ptIdx) << 12n) |
    BigInt(pageOff);
  const cr3PhysicalHex = (pml4Page * 4096).toString(16).padStart(8, '0');
  const targetVaddrHex = targetVaddrBig.toString(16).padStart(16, '0');
  const physAddrHex = (dataPage * 4096 + pageOff).toString(16).padStart(8, '0');
  const physWordHex = prng.nextBytes(8).toString('hex');

  // Node 3: ELF64 relocation & note XOR parameters
  const tableOff = 32; // inside 128B .rodata
  const slot0Val = BigInt('0x' + prng.nextBytes(8).toString('hex'));
  const symVals = [
    BigInt('0x' + prng.nextBytes(8).toString('hex')) & 0x0000ffffffffffffn,
    BigInt('0x' + prng.nextBytes(8).toString('hex')) & 0x0000ffffffffffffn,
    BigInt('0x' + prng.nextBytes(8).toString('hex')) & 0x0000ffffffffffffn,
  ];
  const addends = [
    BigInt(prng.nextInt(-4096, 4096)),
    BigInt(prng.nextInt(-4096, 4096)),
    BigInt(prng.nextInt(-4096, 4096)),
  ];
  const noteMaskBuf = prng.nextBytes(8);
  const noteMaskHex = noteMaskBuf.toString('hex');
  const noteMaskBig = noteMaskBuf.readBigUInt64LE(0);

  const mask64 = (1n << 64n) - 1n;
  const resolvedWords = [
    slot0Val ^ noteMaskBig,
    ((symVals[0] + addends[0]) & mask64) ^ noteMaskBig,
    ((symVals[1] + addends[1]) & mask64) ^ noteMaskBig,
    ((symVals[2] + addends[2]) & mask64) ^ noteMaskBig,
  ];
  const resolvedBuf = Buffer.alloc(32);
  resolvedWords.forEach((w, i) => resolvedBuf.writeBigUInt64LE(w, i * 8));
  const elfResolvedHash = crypto.createHash('sha256').update(resolvedBuf).digest('hex').slice(0, 16);

  // Node 4: Stack VM micro-op chain + canonical vmCheckpointHex
  const stackVm = buildStackVmPuzzle(prng);
  const vmCheckpointHex = prng.nextBytes(6).toString('hex');

  // Node 5: Deterministic arena trace summary (computed without recursion)
  const arenaPrng = new DeterministicPrng(
    crypto.createHash('sha256').update(`${seedHex}:arena`).digest('hex')
  );
  const ops = [];
  const liveIds = [];
  let nextId = 1;
  for (let step = 0; step < 75; step++) {
    const shouldFree = liveIds.length >= 6 && (liveIds.length >= 16 || arenaPrng.nextUInt32() % 100 < 44);
    if (shouldFree) {
      const pick = arenaPrng.nextUInt32() % liveIds.length;
      const [id] = liveIds.splice(pick, 1);
      ops.push({ step, type: 'FREE', id });
    } else {
      const id = `B${String(nextId++).padStart(2, '0')}`;
      const size = arenaPrng.nextInt(12, 210);
      liveIds.push(id);
      ops.push({ step, type: 'ALLOC', id, size });
    }
  }
  const arenaSummary = simulateHeapArena(ops, 4096);

  // Node 6: Ring-0 Kernel Attestation HMAC-SHA256
  const kKey = crypto
    .createHash('sha256')
    .update(`RING0:${cr3PhysicalHex}:${physAddrHex}:${physWordHex}`)
    .digest();
  const kMsg = `${elfResolvedHash}|${vmCheckpointHex}|${arenaSummary.arenaLayoutHash}`;
  const finalKernelDigest = crypto.createHmac('sha256', kKey).update(kMsg).digest('hex');

  return {
    seedHex,
    abi,
    paging: { pml4Page, pdptPage, pdPage, ptPage, dataPage, pml4Idx, pdptIdx, pdIdx, ptIdx, pageOff },
    cr3PhysicalHex,
    targetVaddrHex,
    physAddrHex,
    physWordHex,
    elf: { tableOff, slot0Val, symVals, addends, noteMaskHex },
    elfResolvedHash,
    stackVm,
    vmCheckpointHex,
    arenaSummary,
    finalKernelDigest,
  };
}
