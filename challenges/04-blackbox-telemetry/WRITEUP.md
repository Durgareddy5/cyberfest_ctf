# Challenge 04 — BlackBox Telemetry (Organizer Reference)

- **Domain:** Digital Forensics (`forensics`)
- **Difficulty:** MEDIUM (`500 pts + 100 FB`)
- **Flag Mode:** Per-`(challengeId, teamId)` dynamic HMAC (`DDC{blackbox_telemetry_<12-hex>}`)
- **Architecture:** 6 dedicated modular pages under `c/blackbox-telemetry/` gated by team-bound HMAC pass tokens (`lib/stage-tokens.js`).

## Node Architecture Overview
1. **Flash Sector Chain (`/c/blackbox-telemetry`)** — 8 raw 16-byte NAND sectors (6 authentic linked by `prevCrc8` + CRC-8 poly `0x07`, 2 corrupted/orphaned ghost sectors). Reconstructing the 6-sector sequence unlocks `flightId` and `imageXorKeyHex`.
2. **Optical Frame Forensics (`/c/blackbox-telemetry/image`)** — Authentic `128×128` RGB PNG with custom XOR-masked `bBxK` coordinate chunk + 64-bit Blue-channel LSB steganography (`0x5AA5` + 4B `frameToken` + CRC-16-CCITT).
3. **MicroFS Disk Carving (`/c/blackbox-telemetry/disk`)** — Raw 64 KB `MicroFS-512` disk image with a `0xE5` deleted directory entry (`?vault.zlib`) whose `FRG1` fragments sit in unallocated clusters. Carving & `zlib` decompression reveals `diskSecret` and `walKey`.
4. **Write-Ahead Log Audit (`/c/blackbox-telemetry/journal`)** — 160-record HMAC-SHA256 chained JSONL ledger containing 4 tampered records. Verifying with `walKey` isolates `tamperedSeqs` and `chainTipMac`.
5. **Volatile RAM Heap Dump (`/c/blackbox-telemetry/memory`)** — 32 KB little-endian RAM dump (base `0x20000000`) containing 12 doubly-linked `FlightNode` structs (`0x464E4F44`, CRC-32) mixed with 8 decoy structs. Pointer-walking and unmasking `(keyShard ^ xorPad)` yields `ramEvidenceHash`.
6. **Chain-of-Custody Evidence Seal (`/c/blackbox-telemetry/seal`)** — Cross-node raw-key SHA-256 + HMAC-SHA256 seal combining every recovered forensic artifact to release the team's unique dynamic flag.
