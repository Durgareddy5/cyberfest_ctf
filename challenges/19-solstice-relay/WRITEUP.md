# Challenge 19 — Solstice Relay (Organizer Writeup & Reference Solver)

- **Slug:** `solstice-relay`
- **Domain:** OSINT
- **Difficulty:** Medium (`500 pts + 100 First Blood`)
- **Flag Mode:** Dynamic per-team HMAC (`DDC{solstice_relay_<12-hex>}`)
- **Core Engine:** `lib/challenges/solstice-relay-core.js`
- **API Route:** `api/challenges/solstice-relay.js`

---

## Architecture Overview (6 Modular Anti-AI Nodes)

1. **`ingress` (`/c/solstice-relay/index.html`) — Solar Terminator & Gnomon Shadow Geolocator**
   - 14 unnamed procedural relay buoys (`RLY-01`..`RLY-14`) are plotted across an interactive equirectangular world map with a live spherical-astronomy Day/Night solar terminator.
   - Three intercepted gnomon shadow dials (bearing + normalized shadow length at 3 UTC timestamps on a given day of year) uniquely pinpoint one relay buoy via $\sin\alpha = \sin\phi\sin\delta + \cos\phi\cos\delta\cos H$.
2. **`lenticular` (`/c/solstice-relay/lenticular.html`) — Skewed Multi-Pitch Lenticular Optical Loupe**
   - A `60 × 28` logical code is horizontally interlaced across a secret lens pitch `P ∈ {3, 4, 5, 6}`, viewing phase `φ ∈ 0..P-1`, and 4-row flatbed scanner rib skew `S ∈ {-2..+2}` alongside `P-1` noisy decoy channels.
   - Tuning `(P, φ, S)` in the interactive optical loupe isolates the clean 4-character alphanumeric code.
3. **`fhss` (`/c/solstice-relay/fhss.html`) — Wideband FHSS De-Hopper Receiver**
   - `fhss_intercept.wav` (12 kHz PCM mono, 8 slots × 280 ms across 16 channels `450..2550 Hz`) embeds 1 true hopping carrier (`ch(t) = (ch0 + t*stride) mod 16`, odd `stride`) modulated with `1..4` sharp OOK pulses per slot amid 4 continuous unmodulated jammer bars per slot.
   - Tuning `(CH0, ΔCH)` locks onto all 8 pulsed channels and reveals the 8-digit (`1–4`) pulse sequence on the de-hopped baseband oscilloscope.
4. **`merkle` (`/c/solstice-relay/merkle.html`) — 12-Node Byzantine Relay Attestation Graph**
   - 12 relay stations (`R01..R12`) emit directed `TRUST` and `DISTRUST` audit edges. Honest nodes (9) always tell the exact truth; compromised nodes (3) each tell at least one lie.
   - Guaranteed mathematically to possess **1 unique 3-node compromised set out of 220 triples**.
5. **`telemetry` (`/c/solstice-relay/telemetry.html`) — GF(256) CBC Telemetry Frame Oracle**
   - `relay_frame.bin` is encrypted via `C[i] = gfMul(P[i] ^ prev, M) ^ ((K0 + i * stepK) & 0xFF)` in $\mathrm{GF}(2^8) \pmod{0x11B}$ with `prev = iv` for `i = 0` and `prev = C[i-1]` for `i > 0`.
   - Two chosen-plaintext queries (`000000` and `01`) uniquely recover `M = C(01)[0] ^ C(00)[0]`, `mask[1] = C[1] ^ gfMul(C[0], M)`, `mask[2] = C[2] ^ gfMul(C[1], M)`, `stepK = (mask[2] - mask[1]) & 0xFF`, `K0 = (mask[1] - stepK) & 0xFF`, and `iv = gfMul(C[0] ^ K0, gfInv(M))`.
   - Decrypting `relay_frame.bin` reveals `TELEMETRY_SEAL` (`SOL-XXXX-XXXX`), `TOP_XY_Y0..Y2`, and `LAYER_MASS_Z0..Z2`.
6. **`blueprint` (`/c/solstice-relay/blueprint.html`) — Zero-Timer 3D Isometric 3×3×3 Voxel Blueprint Builder**
   - Players build a 3×3×3 satellite core across layers `Z0, Z1, Z2` (with live rotatable 3D isometric preview) matching visible `Front XZ` and `Right YZ` shadows plus the offline `Top XY` shadow and exact `(Z0, Z1, Z2)` layer mass budgets from `relay_frame.bin`, releasing `DDC{solstice_relay_<12-hex>}`.
