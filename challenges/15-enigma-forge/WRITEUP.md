# Challenge 15 — Enigma Forge (Official Author Writeup)

- **Domain:** Cryptography (Dual-Rotor Disk, Malus Polarization, Steckerbrett Involution, Polyphonic Harmonics, 2-Round Feistel, Modular Epicyclic Gears)
- **Difficulty:** Easy (`300 pts` + `50` First Blood)
- **Slug:** `enigma-forge`
- **Flag Format:** `DDC{enigma_forge_<12-hex>}` (unique per team)

---

## Walkthrough

### 1. Concentric Brass Cipher Disk (`/c/enigma-forge`)
- Rotate Rotor A (even slots) independently until slots `0, 2, 4` read `F, R, E`, then rotate Rotor B (odd slots) until slots `1, 3` complete `FORGE`. The remaining 4 letters are `rotorCode`.

### 2. Malus Optical Polarizer (`/c/enigma-forge/polarizer`)
- Rotate the analyzer wheel `θ ∈ [0°..179°]` until the orthogonal background drops to `cos²(90°) = 0` (pitch black) and the bracketed 4-character target reaches `100%` contrast.

### 3. Steckerbrett Patch Switchboard (`/c/enigma-forge/plugboard`)
- Use controlled 2-cable endpoint swaps with the live `MATCHED: k/4` Continuity Pulse until all 4 disjoint patch pairs lock (`4/4`).

### 4. Crystal Harmonic Chord Bench (`/c/enigma-forge/chord`)
- Play `vault_chord.wav` and inspect its amber FFT spectrum; engage the 4 crystal tuning forks (`F0..F9`) whose cyan frequency lines match the 4 amber peaks.

### 5. Unmarked Forge Block Oracle (`/c/enigma-forge/forge`)
- Querying `00000000` returns `(L2, R2) = (K1, (K1 + K2) mod 65536)` directly!
- Inverting the 2-round Feistel (`R1=L2`, `L1=R2^((R1+K2)&0xFFFF)`, `R0=L1`, `L0=R1^((R0+K1)&0xFFFF)`) over `forge_key.blk` yields `FORGE_KEY` and `GEAR_TARGET=A:tA,B:tB,C:tC`.

### 6. Epicyclic Planetary Gear Vault (`/c/enigma-forge/gears`)
- Observe each crank's coupled tooth deltas on Gears A, B, and C, then solve the `3 × 3` unimodular system (`det = ±1`) over `Z / 12 Z` to align all 3 brass gears simultaneously onto `GEAR_TARGET` → releases `DDC{enigma_forge_<12-hex>}`.
