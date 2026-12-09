# Challenge 16 — Aether Mesh (Official Author Writeup)

- **Domain:** Network / RF Physical-Layer (16-QAM IQ Demodulation, Phased-Array Beamforming, SLA Shortest-Path Routing, Blink-Comparator Forensics, Quadratic Bit-Reversed Tunnel, Concentric Waveguide Labyrinth)
- **Difficulty:** Hard (`800 pts` + `150` First Blood)
- **Slug:** `aether-mesh`
- **Flag Format:** `DDC{aether_mesh_<12-hex>}` (unique per team)

---

## Walkthrough

### 1. 16-QAM Constellation Lock (`/c/aether-mesh`)
- Compensate the DC I/Q offsets to center the 16 clusters on the origin and rotate Carrier Phase until all 16 clusters align with the 4×4 decision lattice AND the decoded burst begins with preamble `A5`. The trailing 6 hex characters are `qamCode`.

### 2. Phased-Array Wave Tank (`/c/aether-mesh/beamform`)
- Steer the 5-element inter-element phase delay `Δφ` until the constructive interference main lobe sweeps directly onto the passive transponder bearing (`Δφ ≈ 180° · sin(θ)`), unlocking the transponder squawk aperture displaying `beamCode`.

### 3. Backbone SLA Path Router (`/c/aether-mesh/routing`)
- Filter out all links with capacity `< 40 Gbps`, then select the unique minimum-latency simple path from `SRC` to `DST` on the 10-node mesh backbone.

### 4. Dual-Frame Blink Comparator (`/c/aether-mesh/blink`)
- Nudge Frame B's integer alignment `(dx, dy)` until the static background starfield freezes identically across Frame A & Frame B, leaving only the 4-character `blinkCode` flashing cleanly.

### 5. Unmarked Wire Tunnel Port (`/c/aether-mesh/tunnel`)
- Probing `00000000` yields `m0..m3` where `k0 = m0`, `k1 = (m1 - m0) mod 256`, and `k2 = ((m2 - m1) - (m1 - m0)) mod 256` define `mask[i] = (k0 + i*k1 + (i*(i-1)/2)*k2) mod 256`.
- Probing `01020408` XOR `[m0..m3]` produces `80402010`, proving `bitReverse8(P[i]) ^ mask[i]`.
- Decapsulating `mesh_tunnel.pkt` recovers `TUNNEL_KEY` and `CORE_TARGET=T<k>`.

### 6. Concentric Waveguide Core (`/c/aether-mesh/aperture`)
- Rotate concentric waveguide rings `R0` through `R3` to route the RF pulse cleanly from the outer Ingress Port around every crimson hazard chamber straight into `CORE_TARGET` → releases `DDC{aether_mesh_<12-hex>}`.
