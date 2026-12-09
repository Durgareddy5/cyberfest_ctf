# Challenge 03 — Chronos Foundry (Organizer Reference)

- **Domain:** Reverse Engineering (`rev`)
- **Difficulty:** HARD (`800 pts + 150 FB`)
- **Flag Mode:** Per-`(challengeId, teamId)` dynamic HMAC (`DDC{chronos_foundry_<12-hex>}`)
- **Architecture:** 6 dedicated modular pages under `c/chronos-foundry/` gated by team-bound HMAC pass tokens (`lib/stage-tokens.js`).

## Node Architecture Overview
1. **Photolithography Reticle (`/c/chronos-foundry`)** — Interactive 4×4 wafer reticle over $\mathbb{Z}_3$ with a team-specific stencil (`cross`, `diag`, or `knight`). Solving the linear system $Ax \equiv -g_0 \pmod 3$ unlocks `dieSerial` and `busMaskHex`.
2. **Combinational Gate Netlist (`/c/chronos-foundry/gates`)** — 32-bit bijective 4-round Feistel network compiled into raw boolean logic gates (`AND`, `OR`, `XOR`, `NAND`, `NOR`, `XNOR`) plus 14 unreachable decoy gates. Reversing via Z3/SMT or structural Feistel inversion yields the unique 32-bit `gateKeyHex`.
3. **Chronos-16 BootROM (`/c/chronos-foundry/firmware`)** — Authentic `CR16` binary ROM with bus-masked `.rodata`, 8 documented opcodes, and 4 undocumented opcodes (`0x11..0x14`) inspectable via the live silicon probe. Backward inversion from `R0..R3 = 0` yields the 64-bit `bootPasscodeHex`.
4. **Power Trace CPA Lab (`/c/chronos-foundry/trace`)** — Authentic 48-trace × 120-sample `int16LE` side-channel capture (`power_traces.bin`) leaking `HW(AES_SBOX[pt[b] ^ k[b]])` at team-specific clock cycles. Pearson CPA recovers the 8-byte `aesSubkeyHex`.
5. **Galois S-Box Co-Processor (`/c/chronos-foundry/sbox`)** — 24 evaluations of a degree-6 polynomial over $GF(2^8) = \mathbb{F}_2[x]/(P(x))$ with an unknown degree-8 irreducible polynomial $P(x)$ and 4 corrupted fault points. RANSAC/Berlekamp-Welch interpolation across the 30 irreducible polynomials recovers `polyHex` and the 4-point evaluation `polyDigest`.
6. **Silicon Die Attestation (`/c/chronos-foundry/die`)** — Cross-node raw-key SHA-256 + HMAC-SHA256 certificate combining artifacts from every preceding node to release the team's unique dynamic flag.
