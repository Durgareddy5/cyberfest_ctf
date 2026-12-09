# Challenge 01 · Merkle Clock (6-Stage Hardened Architecture)

- **Domain:** Cryptography / Protocol Engineering (`crypto`)
- **Difficulty:** Hard (target ≥ 40–50 min)
- **Points:** `300 pts` (+`50` First Blood bonus)
- **Route:** `/c/merkle-clock/1` → `/c/merkle-clock/6`
- **Flag Mode:** `dynamic_team` (`DDC{merkle_clock_<12-hex-hmac>}`)

## 6-Page Human-First Progression
1. **Page 1 (`/c/merkle-clock/1`) — Silent Transducer:** Undocumented 4-symbol Mealy automaton; team actively probes sequences to discover the 6-symbol lock sequence and `stage1Key`, earning Pass Token `T1`.
2. **Page 2 (`/c/merkle-clock/2`) — Optical Phase Lattice:** 3D-scrambled dot-matrix point cloud; team aligns Azimuth/Elevation/Depth-Focus on a live HTML5 Canvas to visually read their 6-char hex `stage2Glyph`, earning `T2`.
3. **Page 3 (`/c/merkle-clock/3`) — Sub-Carrier Audio Lab:** Procedural 16 kHz mono `.wav` with loud 440/1180 Hz decoys hiding a 4200/5100 Hz BFSK bitstream (`0xAB` preamble + 32-bit `stage3Key` + XOR check), earning `T3`.
4. **Page 4 (`/c/merkle-clock/4`) — Undocumented Codec VM:** 128-byte custom bytecode `codec.vm` + opaque `vm_runner.mjs` hiding team-specific frame magic, non-standard CRC-32 polynomial, Galois LFSR tap mask, and sequence XOR mask, earning `T4`.
5. **Page 5 (`/c/merkle-clock/5`) — Raw Telemetry Stream Slicer:** ~1.15 MB unaligned binary dump with random noise + decoy frames; team extracts the 12 valid custom-CRC frames, de-whitens with the Stage 3/4 Galois LFSR, and commits `SHA256(b0:...:b11)`, earning `T5`.
6. **Page 6 (`/c/merkle-clock/6`) — Consensus Vault:** Solves the 12-equation (2 Byzantine faults) linear system over $\mathbb{F}_{2^{61}-1}$ and computes the cross-stage SHA-256 Merkle root salted with `stage1Key` and `stage2Glyph` to unlock the team's unique dynamic flag.
