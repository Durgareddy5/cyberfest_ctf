# Challenge 09 — DNS Labyrinth (Organizer Reference)

- **Domain:** Network Security (`network`)
- **Difficulty:** EASY (`300 pts + 50 FB`)
- **Flag Mode:** Per-`(challengeId, teamId)` dynamic HMAC (`DDC{dns_labyrinth_<12-hex>}`)
- **Architecture:** 6 dedicated modular pages under `c/dns-labyrinth/` gated by team-bound HMAC pass tokens (`lib/stage-tokens.js`).

## Node Architecture Overview
1. **CIDR Longest-Prefix Match (`/c/dns-labyrinth`)** — 10 overlapping IPv4 CIDR routes and 6 destination probes. Classifying each probe by LPM unlocks `zoneApex` and `dnsTxMaskHex`.
2. **RFC 1035 DNS Wire Capture (`/c/dns-labyrinth/wire`)** — 18 length-prefixed binary DNS packets using `0xC0` name compression pointers. Reordering valid `TXT` answers by `(txid ^ dnsTxMask)` recovers `dnsWireToken`.
3. **TLS 1.3 ClientHello Parser (`/c/dns-labyrinth/tls`)** — 8 binary RFC 8446 TLS ClientHello records. Filtering by SNI, `supported_versions` (`0x0304`), and cipher `0x1302` extracts `clientRandomPrefix` and `x25519KeyPrefix`.
4. **VLSM & IPv6 EUI-64 (`/c/dns-labyrinth/subnet`)** — Largest-first contiguous VLSM allocation over a `/22` block plus RFC 4291 Modified EUI-64 interface ID synthesis yields `deptDCidr` and `eui64Hex`.
5. **RFC 4034 DNSSEC Validation (`/c/dns-labyrinth/dnssec`)** — Computing Appendix B KeyTag & §5.1.4 SHA-256 DS digest on the DNSKEY RRset identifies `keyTag` and `dsDigestPrefix`.
6. **Root Resolver Trust Anchor (`/c/dns-labyrinth/resolver`)** — Cross-node raw-key SHA-256 + HMAC-SHA256 releases the team's unique dynamic flag.
