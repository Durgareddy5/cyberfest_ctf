# Challenge 18 — Echo Archive (Organizer Writeup & Reference Solver)

- **Slug:** `echo-archive`
- **Domain:** Forensics
- **Difficulty:** Easy (`300 pts + 50 First Blood`)
- **Flag Mode:** Dynamic per-team HMAC (`DDC{echo_archive_<12-hex>}`)
- **Core Engine:** `lib/challenges/echo-archive-core.js`
- **API Route:** `api/challenges/echo-archive.js`

---

## Architecture Overview (6 Modular Anti-AI Nodes)

1. **`ingress` (`/c/echo-archive/index.html`) — Bit-Plane Forensic Microscope**
   - A 64×32 grayscale archival terrain photograph hides a 4-character alphanumeric token exclusively inside the XOR differential of two secret low bit-planes `(Bit a ⊕ Bit b)` where `0 <= a < b <= 3`.
   - Individual bit-planes `0..3` are uniform i.i.d. random static; only selecting the true pair `(a, b)` cancels the noise carrier (`r ⊕ (r ⊕ glyph) = glyph`).
2. **`sonar` (`/c/echo-archive/sonar.html`) — Clock-Biased Acoustic Trilateration**
   - Three buried transponders (`ALPHA`, `BETA`, `GAMMA`) sit at secret integer coordinates inside a `16×16` grid, each with a hidden constant turnaround delay bias `bias_k ∈ [1.2, 3.6]`.
   - Players ping the stateless server oracle (`POST ?node=sonar&action=ping`) from 3–4 non-collinear grid points, then scrub each channel's Delay Compensation slider until all echo circles converge on one exact integer vertex.
3. **`tape` (`/c/echo-archive/tape.html`) — Reel-to-Reel Magnetic Tape Deck**
   - `echo_tape.wav` (12,000 Hz 16-bit PCM mono) contains an upward linear sync chirp (`400 → 1600 Hz`) followed by 8 discrete 8-FSK octal tones (`500 + d * 150 Hz` for `d ∈ 0..7`), distorted by a secret direction (`FWD`/`REV`) and capstan speed (`0.5×, 0.75×, 1.5×, 2.0×`).
   - Restoring direction and speed locks the chirp onto `400 → 1600 Hz` upward and aligns the 8 bars directly onto tracks `0..7`.
4. **`anaglyph` (`/c/echo-archive/anaglyph.html`) — Chromatic Random-Dot Stereo-Disparity Microscope**
   - Left (`L`) and Right (`R`) 72×32 binary random-dot plates are shifted by a secret 2D parallax vector `(bgDx, bgDy)` with foreground glyph bits inverted relative to the registered background.
   - Shifting `R` by `(-bgDx, -bgDy)` in XOR Difference mode cancels the entire background to solid black and reveals the 4-character code at 100% contrast.
5. **`journal` (`/c/echo-archive/journal.html`) — Forensic Disk Journal Stream Oracle**
   - `fs_journal.bin` is encrypted byte-by-byte via:
     `C[i] = (A * rol8(P[i] ^ K, (r0 + i) & 7) + B) & 0xFF` (odd `A`, secret `B`, `K`, `r0`).
   - **Differential Key Recovery:**
     1. Query `Z = E(00 * 8)` and `D0 = E(01 * 8)`. Compute `Δ0[i] = (D0[i] - Z[i]) & 0xFF`.
     2. Because `rol8(1, s) = 2^s` and `A` is odd, there is a unique index `i* ∈ 0..7` where `Δ0[i*]` is **odd**. At `i*`, the bit-rotation is `0`, so `r0 = (8 - i*) % 8` and `A ≡ ±Δ0[i*] (mod 256)`.
     3. By the complement symmetry `(-A, B - A, K ^ 0xFF) ≡ (A, B, K)`, fix bit 0 of `K` to `0` so `A = Δ0[i*]`.
     4. For bits `b = 1..6`, query `2^b` at index `i*` (`rot = 0`): if `(out[i*] - Z[i*]) & 0xFF === (A * (1 << b)) & 0xFF`, then bit `b` of `K` is `0`; else bit `b` is `1`.
     5. For bit 7 of `K`, query `0x80` at index `j = (i* + 1) % 8` where `rot = 1` so `rol8(0x80, 1) = 0x01`: if `(out[j] - Z[j]) & 0xFF === A`, bit 7 of `K` is `0`; else `1`.
     6. Recover `B = (Z[i*] - A * K) & 0xFF`, invert `fs_journal.bin` using `A^{-1} mod 256` and `ror8`, and read `JOURNAL_SEAL`, `TOMO_ROW_5`, `TOMO_ROW_6`, `TOMO_DIAG_MAIN`, and `TOMO_DIAG_ANTI`.
6. **`tomography` (`/c/echo-archive/tomography.html`) — Zero-Timer 7×7 X-Ray Tomography Vault**
   - Combines visible column runs `C0..C6` and row runs `R0..R4` with the offline `R5`, `R6`, and diagonal sums recovered from `fs_journal.bin`.
   - Every per-team 7×7 voxel silhouette is mathematically verified to have **exactly 1 unique solution**. Reconstructing all 49 voxels unlocks `DDC{echo_archive_<12-hex>}`.
