# Challenge 17 — Automaton Vault (Official Author Writeup)

- **Domain:** Reverse Engineering (Reversible Margolus Block Automaton, Stack VM Synthesis, ITU-T DTMF Forensics, Dihedral Tile Geometry, Accumulator-XOR ROM, GF(2) Lights-Out Automaton)
- **Difficulty:** Easy (`300 pts` + `50` First Blood)
- **Slug:** `automaton-vault`
- **Flag Format:** `DDC{automaton_vault_<12-hex>}` (unique per team)

---

## Walkthrough

### 1. Margolus Lattice Rewind (`/c/automaton-vault`)
- Test the three reversible 2×2 Margolus block rules (`CW`, `CCW`, `PARITY`) while scrubbing the Reverse Steps slider (`0..24`) until all pixels snap back into 4 legible characters (`latticeCode`).

### 2. Stack-Machine Tape Assembler (`/c/automaton-vault/stack`)
- Assemble a 5-opcode sequence (`DUP`, `ADD`, `SUB`, `MUL3`, `XOR_C`, `SWAP`) transforming `[s0, s1]` into the single target uint16 value `[targetTop]`.

### 3. DTMF Keypad Intercept (`/c/automaton-vault/dtmf`)
- Analyze the 6 tone bursts in `keypad_intercept.wav` across the ITU-T Q.23 Row (`697, 770, 852, 941 Hz`) × Column (`1209, 1336, 1477 Hz`) matrix to recover the 6-digit PIN.

### 4. Dihedral Quadrant Plaque (`/c/automaton-vault/mirror`)
- Swap, rotate (`90°`), and flip (`H`) the four `32 × 32` quadrants until the outer border and top-left anchor square align cleanly, then read the 4 characters (`plaqueCode`).

### 5. Unmarked VM ROM Oracle (`/c/automaton-vault/bytecode`)
- Probing `000000` yields `stepConst = (C[1] - C[0]) mod 256`.
- Probing `01, 02, 04, 08, 10, 20, 40, 80` determines every bit of `xorKey` from the sign of `(C(2^b) - C(0)) mod 256`, and `seedByte = (C(0) - xorKey) mod 256`.
- Decoding `vm_rom.bin` yields `ROM_KEY` and `ROW0..ROW4`.

### 6. Lights-Out Automaton Matrix (`/c/automaton-vault/matrix`)
- Toggle cells on the 5×5 coupled Lights-Out matrix (`+` neighborhood over `GF(2)`) until all 5 rows match `ROW0..ROW4` → releases `DDC{automaton_vault_<12-hex>}`.
