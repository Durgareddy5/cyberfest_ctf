# Challenge 08 — Elliptic Oracle (Organizer Reference)

- **Domain:** Cryptography (`crypto`)
- **Difficulty:** HARD (`800 pts + 150 FB`)
- **Flag Mode:** Per-`(challengeId, teamId)` dynamic HMAC (`DDC{elliptic_oracle_<12-hex>}`)
- **Architecture:** 6 dedicated modular pages under `c/elliptic-oracle/` gated by team-bound HMAC pass tokens (`lib/stage-tokens.js`).

## Node Architecture Overview
1. **GF(29) Hill Transducer (`/c/elliptic-oracle`)** — 3×3 Hill matrix cipher over $\mathbb{F}_{29}$ with 3 known `(P, C)` pairs. Inverting $K = CP^{-1} \pmod{29}$ decrypts the 9-char target phrase, unlocking `curveTag` and `ecdsaNonceSalt`.
2. **secp256k1 Affine-Nonce ECDSA (`/c/elliptic-oracle/ecdsa`)** — Two real `secp256k1` signatures with affine nonce relation $k_2 \equiv 3k_1 + b \pmod n$. Eliminating $k_1, k_2$ recovers the full 256-bit private key $d$.
3. **Dual RSA Cryptanalysis (`/c/elliptic-oracle/rsa`)** — Pairwise GCD among 5 RSA-512 moduli factors `targetModulus` (`rsaFactorToken`), while Hastad's $e=3$ CRT + exact integer cube root recovers `rsaBroadcastToken`.
4. **Pohlig-Hellman Subgroup DLP (`/c/elliptic-oracle/dh`)** — Smooth-order ~140-bit Diffie-Hellman group ($p-1$ factors into small primes $< 66,000$). Pohlig-Hellman + BSGS + CRT recovers $a$ and `dhSecretHash = SHA256(hex(B^a mod p))[:16]`.
5. **Byzantine Shamir Threshold (`/c/elliptic-oracle/shamir`)** — `(5, 9)` Shamir secret sharing over $2^{127}-1$ with 2 altered cheater shares. 5-of-9 consensus interpolation identifies `cheaterIds` and `shamirSecretHex`.
6. **Master Oracle Attestation (`/c/elliptic-oracle/cipher`)** — Cross-node raw-key SHA-256 + HMAC-SHA256 releases the team's unique dynamic flag.
