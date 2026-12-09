# Challenge 07 — Ring0 Atlas (Organizer Reference)

- **Domain:** Binary / Systems Architecture (`pwn`)
- **Difficulty:** HARD (`800 pts + 150 FB`)
- **Flag Mode:** Per-`(challengeId, teamId)` dynamic HMAC (`DDC{ring0_atlas_<12-hex>}`)
- **Architecture:** 6 dedicated modular pages under `c/ring0-atlas/` gated by team-bound HMAC pass tokens (`lib/stage-tokens.js`).

## Node Architecture Overview
1. **AMD64 ABI Struct Alignment (`/c/ring0-atlas`)** — 8 shuffled C fields under System V AMD64 natural alignment rules with canary noise in padding bytes. Computing `sizeof(struct)` and stripping padding bytes yields `cr3PhysicalHex` and `targetVaddrHex`.
2. **x86-64 Page Table Walk (`/c/ring0-atlas/paging`)** — Authentic 64 KB physical memory image (`phys_mem.bin`) containing 4-level x86-64 page tables (`PML4 -> PDPT -> PD -> PT`). Walking `CR3` for `VA` recovers `physAddrHex` and the 8-byte `physWordHex`.
3. **ELF64 Relocation Audit (`/c/ring0-atlas/elf64`)** — Authentic System V ELF64 relocatable object (`atlas_mod.elf`) with `.symtab`, `.rodata`, `.rela.rodata` (`R_X86_64_64`), and `.note.cf27`. Resolving relocations and XORing `atlas_seed_table` with `.note.cf27` yields `elfResolvedHash`.
4. **Stack-VM Micro-Op Chain (`/c/ring0-atlas/stackvm`)** — Length-6 state-space synthesis over 8 micro-op gadgets (`G0..G7`) on 16-bit registers `(R0, R1, R2)` unlocks `vmCheckpointHex`.
5. **Coalescing Heap Arena (`/c/ring0-atlas/arena`)** — 75-op first-fit boundary-tag allocator trace (`arena_ops.json`) with 16-byte alignment, splitting, and immediate bi-directional coalescing yields `freeCount`, `largestFreeSize`, and `arenaLayoutHash`.
6. **Ring-0 Kernel Attestation (`/c/ring0-atlas/kernel`)** — Cross-node raw-key SHA-256 + HMAC-SHA256 attestation releases the team's unique dynamic flag.
