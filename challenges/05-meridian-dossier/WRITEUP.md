# Challenge 05 — Meridian Dossier (Organizer Reference)

- **Domain:** OSINT (`osint`)
- **Difficulty:** EASY (`300 pts + 50 FB`)
- **Flag Mode:** Per-`(challengeId, teamId)` dynamic HMAC (`DDC{meridian_dossier_<12-hex>}`)
- **Architecture:** 6 dedicated modular pages under `c/meridian-dossier/` gated by team-bound HMAC pass tokens (`lib/stage-tokens.js`).

## Node Architecture Overview
1. **Naval RDF Triangulation (`/c/meridian-dossier`)** — 3 coastal RDF stations with magnetic bearings + magnetic declinations. Intersecting true azimuth rays reveals `(targetX, targetY)`, unlocking `vesselMmsi` and `interceptDate`.
2. **Solar Shadow Chronolocation (`/c/meridian-dossier/solar`)** — Mast height, noon shadow length, North shadow direction, UTC solar noon, solar declination, and Equation of Time yield exact `(lat, lon)` and `gridCell`.
3. **RF TDOA Multilateration (`/c/meridian-dossier/tdoa`)** — 5 VHF receiver arrival timestamps (4 honest, 1 spoofed by `+54.75 μs`). Hyperbolic multilateration isolates `rogueTower` and emitter `(emX, emY)`.
4. **CT-Log & WHOIS Entity Pivot (`/c/meridian-dossier/ctlog`)** — 4-hop infrastructure pivot (`passiveDnsTxt -> ctLogs SPKI -> whoisRecords registrantHandle + gridCell -> passiveDnsA + asnTable`) yields `originIp` and `originAsn`.
5. **Maritime AIS Bitstream (`/c/meridian-dossier/ais`)** — 65 authentic `!AIVDM` NMEA-0183 sentences (valid + corrupted checksums + spoofed positions). Decoding ITU-R M.1371 Type 1 & Type 8 payloads extracts `radioHex` and `voyageCode`.
6. **Intelligence Dossier Seal (`/c/meridian-dossier/dossier`)** — Cross-node raw-key SHA-256 + HMAC-SHA256 signature releases the team's unique dynamic flag.
