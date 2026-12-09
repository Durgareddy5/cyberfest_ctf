# Challenge 06 — Prism Gateway (Organizer Reference)

- **Domain:** Web Security (`web`)
- **Difficulty:** MEDIUM (`500 pts + 100 FB`)
- **Flag Mode:** Per-`(challengeId, teamId)` dynamic HMAC (`DDC{prism_gateway_<12-hex>}`)
- **Architecture:** 6 dedicated modular pages under `c/prism-gateway/` gated by team-bound HMAC pass tokens (`lib/stage-tokens.js`).

## Node Architecture Overview
1. **Edge Middleware Pipeline (`/c/prism-gateway`)** — 7 middleware stages (`MW0..MW6`) applying unsigned 32-bit transforms to a trace seed. Finding the exact permutation reaching `targetStateHex` unlocks `edgeTenant` and `headerSalt`.
2. **HTTP/2 HPACK Stream (`/c/prism-gateway/hpack`)** — Authentic RFC 7540/7541 binary HTTP/2 capture with dynamic-table indexing (`index 62+`) across interleaved decoy & target streams. Unmasking `x-shard-0..3` with `headerSalt` yields `hpackToken`.
3. **WebAuthn CBOR Attestation (`/c/prism-gateway/cbor`)** — Authentic RFC 8949 binary CBOR batch of 12 WebAuthn records (11 failing `rpIdHash`, flags `0x45`, or HMAC signature). Decoding the single authentic record's `credId` & `COSE_Key` (`-2`) yields `credIdHex` and `coseXPrefix`.
4. **Zero-Trust Policy Audit (`/c/prism-gateway/rbac`)** — Transitive role-inheritance closure with Deny-Overrides-Allow + attribute guards (`tenant`, `mfa`, `clearance`, `expiresEpoch`) across 24 principals yields the 3 allowed principals and `policyAuditHash`.
5. **CSP Nonce State Recovery (`/c/prism-gateway/prng`)** — 52-bit truncated LCG (`A = 25214903917`, `C = 11`, `shift = 20`) exposing 4 live CSP header samples (`seq 0..3`). Recovering the hidden 20-bit suffix predicts `nonce4 + nonce5` (`predictedNonces`).
6. **Canonical Edge Signature (`/c/prism-gateway/edge`)** — Cross-node raw-key SHA-256 + HMAC-SHA256 signature releases the team's unique dynamic flag.
