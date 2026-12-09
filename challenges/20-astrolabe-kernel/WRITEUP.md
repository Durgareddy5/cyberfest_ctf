# Challenge 20 — Astrolabe Kernel (Grand Finale Organizer Writeup)

- **Slug:** `astrolabe-kernel`
- **Domain:** Pwn (Hardware & Kernel Architecture)
- **Difficulty:** Hard (`800 pts + 150 First Blood`)
- **Flag Mode:** Dynamic per-team HMAC (`DDC{astrolabe_kernel_<12-hex>}`)
- **Core Engine:** `lib/challenges/astrolabe-kernel-core.js`
- **API Route:** `api/challenges/astrolabe-kernel.js`

---

## Architecture Overview (6 Capstone Anti-AI Nodes)

1. **`ingress` (`/c/astrolabe-kernel/index.html`) — 8-Set 2-Way LRU Cache Latency Probe Bench**
   - Players prime all 8 sets of an 8-set, 2-way LRU L1 cache and trigger 4 enclave micro-phases (`Φ0..Φ3`) via live server oracle (`POST ?node=ingress&action=probe`).
   - In each phase, exactly 1 set suffers a single-way LRU eviction (~50 cycles on Way 0, ~4 cycles on Way 1) and 1 set suffers a double-way eviction (~50 cycles on both ways). Concatenating `[singleSet, doubleSet]` across `Φ0..Φ3` produces the 8-digit octal cache footprint.
2. **`mmu` (`/c/astrolabe-kernel/mmu.html`) — 2-Level Virtual-Memory MMU Patchboard**
   - 12-bit virtual addresses (`3-bit PDE | 3-bit PTE | 6-bit Offset`) are translated through 8 Page Directory Entries and 4 Page Table Frames (`8` PTEs each) under a strict global `W^X` hardware invariant.
   - Players wire PDEs, PTEs, PFNs, and `P/W/X` flags to satisfy all 6 kernel test vectors (including shared-PDE ring buffer, NX stack guard, RO text W^X trap, and unmapped guard page).
3. **`rtty` (`/c/astrolabe-kernel/rtty.html`) — Asynchronous 8N1 BFSK Radio Teletype Demodulator**
   - `kernel_rtty.wav` (12 kHz PCM mono) carries 6 uppercase ASCII characters framed in 8N2 (`1 START + 8 LSB-first + 2 STOP`) over continuous-phase BFSK with secret Center (`1000/1200/1450/1700 Hz`), Shift (`170/425/850 Hz`), Polarity (`NORM/INV`), and Baud Rate (`50/75/100`).
4. **`slit` (`/c/astrolabe-kernel/slit.html`) — 2D Digital Fresnel Hologram Interferometer**
   - A `64 × 32` glyph mask is propagated via 2D radix-2 FFT through an astigmatic quadratic phase kernel $\exp(i(3.1 Z_x n_x^2 + 3.1 Z_y n_y^2 + 3.4 A_{xy} n_x n_y))$.
   - Tuning `(Zx, Zy, Axy)` applies the conjugate phase kernel at 60 FPS in browser JS to collapse the diffraction fringes back into 4 razor-sharp characters.
5. **`firmware` (`/c/astrolabe-kernel/firmware.html`) — 2×2 Hill Matrix Mod 256 + Bit-Barrel Coprocessor Oracle**
   - Each 2-byte block `(x, y)` at block `b` computes `u = (m00*x + m01*y + c0 + b*d0) mod 256`, `v = (m10*x + m11*y + c1 + b*d1) mod 256`, returning `[rol8(u, rU), rol8(v, rV)]`.
   - Probing `0000`, `0100`, `0200`, `0300`, `0001`, and `00000000` identifies the unique rotations `(rU, rV)` restoring constant first differences mod 256, recovers the invertible 2×2 matrix `M`, constants `(c0, c1)`, and counter drifts `(d0, d1)`, and decrypts `astrolabe_fw.bin` to reveal `FIRMWARE_SEAL` plus the Celestial Astrolabe Ephemeris.
6. **`astrolabe` (`/c/astrolabe-kernel/astrolabe.html`) — Zero-Timer Celestial Astrolabe Planisphere Vault**
   - Three concentric 24-tick rings (Outer Rete with 8 glyphs + 3 stars, Middle Tympanum with 3 apertures, Inner Alidade with golden sighting needle) must be aligned to the exact celestial conjunction specified in `astrolabe_fw.bin`, releasing the Grand Finale dynamic flag `DDC{astrolabe_kernel_<12-hex>}`.
