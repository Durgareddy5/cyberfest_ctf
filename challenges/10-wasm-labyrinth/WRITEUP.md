# Challenge 10 — Wasm Labyrinth (Organizer Reference)

- **Domain:** Reverse Engineering (`rev`)
- **Difficulty:** MEDIUM (`500 pts + 100 FB`)
- **Flag Mode:** Per-`(challengeId, teamId)` dynamic HMAC (`DDC{wasm_labyrinth_<12-hex>}`)
- **Architecture:** 6 dedicated modular pages under `c/wasm-labyrinth/` gated by team-bound HMAC pass tokens (`lib/stage-tokens.js`).

## Node Architecture Overview
1. **Reversible Cellular Automaton (`/c/wasm-labyrinth`)** — Second-order 16-bit cellular automaton evolved 5 generations forward. Stepping backward recovers `(row0Hex, row1Hex)`, unlocking `moduleId` and `vmSaltHex`.
2. **Weighted DFA License Verifier (`/c/wasm-labyrinth/automaton`)** — 42-state weighted DFA over `A..H` with a unique length-10 accepting path matching `targetWeight`, yielding `licenseKey`.
3. **WebAssembly Binary Verifier (`/c/wasm-labyrinth/wasm`)** — Genuine executable WebAssembly MVP `.wasm` binary exporting `verify(a: i32, b: i32) -> i32`. Disassembling and inverting the 4 ARX rounds recovers `wasmKeyHex`.
4. **Canonical Huffman Stream (`/c/wasm-labyrinth/huffman`)** — Custom `CHUF` canonical Huffman + byte-delta compressed stream seeded with `vmSaltHex[0..1]`, decoding to JSON containing `huffmanSecret`.
5. **MBA Expression Deobfuscation (`/c/wasm-labyrinth/ast`)** — 4 Mixed Boolean-Arithmetic equations mod $2^{32}$ collapsing to a unimodular 4×4 linear system yields `mbaSolutionHash`.
6. **Runtime Engine Seal (`/c/wasm-labyrinth/engine`)** — Cross-node raw-key SHA-256 + HMAC-SHA256 releases the team's unique dynamic flag.
