# Challenge 13 — Loom Protocol (Official Author Writeup)

- **Domain:** Web / Edge Systems (Conduit Flow Routing, Barrier-Grid Scanimation, Policy Sandbox Logic, Lissajous Phase-Lock, Affine Serialization, Mechanical Cryptex)
- **Difficulty:** Easy (`300 pts` + `50` First Blood)
- **Slug:** `loom-protocol`
- **Flag Format:** `DDC{loom_protocol_<12-hex>}` (unique per team)

---

## Walkthrough

### 1. Fiber Conduit Switchboard (`/c/loom-protocol`)
- Rotate the 5×5 fiber-optic conduit tiles (`90° CW` per click) to form a single unbroken, leak-free path from `IN` through all three checksum repeaters (`R1, R2, R3`) to `OUT`.

### 2. Barrier-Grid Scanimation Plate (`/c/loom-protocol/moire`)
- Adjust the vertical picket-fence grating pitch (`3`, `4`, or `5` px) and slide the slit phase (`0..pitch-1`) so the opaque black bars occlude all decoy interlaced phases and expose the 4 crisp characters.

### 3. Zero-Trust Edge Policy Sandbox (`/c/loom-protocol/headers`)
- Isolate `(Tier, Region)` using the `403 / 307 / 200` pair response, isolate `(Proto, Cache)` similarly, and flip each of the 4 Trace bits individually while watching `DELTA_k` drop to `200 TRACE_OK`.

### 4. Lissajous Phase-Lock Scope (`/c/loom-protocol/waveform`)
- Match the X and Y harmonic oscillators (`fX`, `fY`) and phase angle (`φ`) until the live cyan curve and its traveling phase bead lock identically onto the amber reference trace.

### 5. Unmarked Config Serializer (`/c/loom-protocol/wireframe`)
- Probe `0000` (reads little-endian `addConst`) and `0001` (difference mod `65536` gives `oddMul`).
- Invert `enc = (w * oddMul + addConst) mod 65536` (little-endian output → big-endian input) over `loom_edge.cfg` to recover `CONFIG_TOKEN` and `CRYPTEX_STEPS=R1:±k,...`.

### 6. Mechanical Symbol Cryptex (`/c/loom-protocol/cryptex`)
- Rotate each of the 5 non-ASCII geometric symbol rings to align its engraved brass diamond notch (`◆`) to the center laser hairline, then apply the exact signed step offset (`+k` steps forward, `-k` steps backward) from `CRYPTEX_STEPS`.
- Submitting the aligned 5-ring detent configuration releases `DDC{loom_protocol_<12-hex>}`.
