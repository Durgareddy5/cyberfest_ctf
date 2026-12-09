# Challenge 11 — Parallax Vault (Official Author Writeup)

- **Domain:** Forensics (Perceptual, Optical, Acoustic DSP, Hardware Probing, Visual Cryptography)
- **Difficulty:** Hard (`800 pts` + `150` First Blood)
- **Slug:** `parallax-vault`
- **Flag Format:** `DDC{parallax_vault_<12-hex>}` (unique per team)

---

## Overview

Parallax Vault is engineered under CyberFest 2027's **Zero-Spec, Human-First Anti-AI Architecture**. None of the pages expose format cheat-sheets or JSON export shortcuts, and none of the GET endpoints leak plaintext secrets. Every node requires live perceptual, spatial, acoustic, or empirical deduction.

---

## Walkthrough

### 1. Anamorphic Starfield (`/c/parallax-vault`)
- The server projects a 4-character alphanumeric code onto a team-specific camera plane `(targetYawDeg, targetPitchDeg)` and extrudes each pixel along the viewing ray by a large random depth `d ∈ [-1.55, +1.55]`.
- Dragging the 3D orthographic starfield smoothly in yaw & pitch aligns the line of sight with the extrusion axis, collapsing the depth scatter to zero parallax so all 4 characters snap into focus.
- A 4-dot registration bar above the top-left of the first character distinguishes the front view from the 180° mirrored back view.

### 2. Kinetic Strobe Field (`/c/parallax-vault/kinetic`)
- Every single frame is mathematically 50/50 Bernoulli white noise — a static screenshot carries zero recoverable visual signal.
- Inside the hidden glyph silhouette, an independent random noise texture drifts smoothly in the opposite direction to the background texture.
- Adjusting the differential drift slider and observing the live 60 FPS canvas separates the 4-character kinetic figure instantaneously via human motion perception.

### 3. Dual-Beam Optics Bench (`/c/parallax-vault/optics`)
- A 7×7 optical cavity contains two laser emitters (Ice `λ1` and Amber `λ2`), two matching receivers, 4 opaque obsidian baffles, and 7 clickable mounts cycling through `/`, `\`, and transparent glass.
- Tracing backward from each receiver toward its emitter identifies the exact mirror orientations (and any shared intersection mount that must remain transparent glass).

### 4. Phase-Locked Audio Deck (`/c/parallax-vault/signal`)
- `carrier_capture.wav` is a stereo 16 kHz PCM capture containing loud common-mode broadband noise + an in-phase decoy tone identical on `L` and `R`, plus a hidden Morse beacon modulated as `+S` on `L` and `-S` on `R`.
- Engaging the `L − R` phase-difference matrix cancels 100% of the common-mode jamming, immediately revealing a single sharp spectral peak on the live FFT.
- Tuning the bandpass filter onto that carrier frequency renders crisp Morse pulses both audibly and visually on the scrolling envelope trace.

### 5. Unmarked Hardware Transducer (`/c/parallax-vault/probe`)
- The page provides an unlabeled 192-byte `specimen.bin` and a live diagnostic probe accepting 4–16 byte hex inputs.
- Empirical probing reveals:
  1. `00000000` → returns `xorKey = [k0, k1, k2, k3]`.
  2. `01000000`, `00010000`, `00000100`, `00000001` XORed with `xorKey` → each produces a single lit bit, directly exposing the 4-byte permutation `perm` and per-lane bit rotations `rots = [r0, r1, r2, r3]`.
  3. `0000000000000000` → block 1 differs from block 0, and `00000000 || xorKey` returns `xorKey` in block 1, proving standard CBC XOR-chaining (`in_k = plain_k ^ cipher_{k-1}`, `IV = 00000000`).
- Inverting `specimen.bin` reveals clean ASCII:
  - `SPECIMEN_KEY=<8-hex>` (unlocks the next node)
  - `PLATE_ALPHA_ROT=<90|180|270>`
  - `PLATE_ALPHA_SHIFT=<dx1>,<dy1>`
  - `PLATE_BETA_SHIFT=<dx2>,<dy2>`

### 6. Tri-Plate Optical Lightbox (`/c/parallax-vault/lightbox`)
- Implements a true **Naor-Shamir $(3, 3)$ Visual Cryptography** superposition across three `80 × 80` square noise plates (`Plate α`, `Plate β`, and anchored `Plate γ`).
- Any single plate or pair of plates is information-theoretically 50/50 random noise.
- Applying the exact `PLATE_ALPHA_ROT`, `PLATE_ALPHA_SHIFT`, and `PLATE_BETA_SHIFT` values recovered from `specimen.bin` on the interactive Lightbox aligns all three plates so their noise XOR-cancels into 4 bright glowing glyphs.
- Submitting the visual glyph together with the calibrated alignment verifies the vault and releases the team-unique dynamic flag `DDC{parallax_vault_<12-hex>}`.
