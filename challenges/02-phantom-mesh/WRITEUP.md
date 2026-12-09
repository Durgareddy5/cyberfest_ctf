# Challenge 02 · Phantom Mesh — Organizer Overview

- **Domain:** Network Security (`network`)
- **Difficulty:** Medium (target ≥ 60–75 min)
- **Points:** `500 pts` (+`100` First Blood bonus)
- **Flag Mode:** `dynamic_team` (`DDC{phantom_mesh_<12-hex-hmac>}`)

## Underlying Security & Engineering Mechanism
Phantom Mesh chains six independent network-engineering layers across separate modular pages: dual-signal optical crossbar spatial routing, differential inter-packet timing side-channel extraction on a target VLAN, binary libpcap Ethernet/IPv4/UDP forensics (with TTL-spoofed decoy filtering and out-of-order reassembly), affine linear-recurrence stream cryptanalysis over $\mathbb{F}_{2^{32}-5}$, hop-constrained BGP policy shortest-path dynamic programming, and a cross-node HMAC-SHA256 handshake releasing a per-team dynamic flag.
