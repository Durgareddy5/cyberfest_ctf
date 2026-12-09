# Challenge 12 — Helios Archive (Official Author Writeup)

- **Domain:** OSINT (Geospatial Triangulation, Multi-Band Spectral Imaging, Orbital Mechanics, RF Waterfall Forensics, Telemetry Bus RE, 3D Shadow Optics)
- **Difficulty:** Medium (`500 pts` + `100` First Blood)
- **Slug:** `helios-archive`
- **Flag Format:** `DDC{helios_archive_<12-hex>}` (unique per team)

---

## Walkthrough

### 1. Coastal Periscope Triangulation (`/c/helios-archive`)
- Three coastal observatory posts (`ALPHA`, `BRAVO`, `CHARLIE`) each have a live 360° horizon periscope canvas.
- Dragging each periscope horizon until its blinking lighthouse beacon aligns with the central reticle projects the corresponding compass ray across the tactical maritime chart.
- All three rays converge onto a single unique 4-character beacon marker.

### 2. Multi-Band Spectral Table (`/c/helios-archive/chromatic`)
- The raw RGB satellite plate embeds heavy decoy typography identically across a pair of spectral channels while modulating the true 4-character callsign differentially across that pair (`+Δ` vs `-Δ`).
- Setting opposing channel mixer gains (`R − G`, `G − B`, or `B − R`) optically cancels 100% of the shared decoy layers and background grid, leaving the clean target callsign.

### 3. Orbital Ground-Track Conjunction (`/c/helios-archive/orbit`)
- `HELIOS-A` and `HELIOS-B` traverse opposing sinusoidal LEO ground tracks over `MET = 0..90 min`.
- Scrubbing MET reveals a single ground relay station simultaneously inside both satellite footprints (`RLY-XX`). Clicking that station while dual-locked unlocks its optical aperture displaying the 4-character relay code.

### 4. RF Waterfall Spectrogram (`/c/helios-archive/waterfall`)
- `beacon_waterfall.wav` paints a 4-character bitmap directly onto 7 discrete tone rows inside a team-specific RF sub-band (`1400..4800 Hz`).
- Sweeping the live STFT spectrogram sub-band tuner and adjusting the noise floor illuminates the 4 painted characters cleanly.

### 5. Unmarked Telemetry Bus (`/c/helios-archive/dossier`)
- `helios_pass.tlm` holds 5 framed 32-byte `HLS2` packets (`160` bytes).
- Probing the live bus encoder with `00 × 16` reveals `keyStream[0..15]` at bytes `[6..21]`. Probing `01 × 16` and `10 × 16` reveals `E[i] = (swapNibbles(P[i]) + keyStream[i]) mod 256`.
- Inverting all 5 packets reveals `KEY=<8-hex>`, `LAMPA=<azA>,<elA>`, and `LAMPB=<azB>,<elB>`.

### 6. Dichroic Shadow Gallery (`/c/helios-archive/sculpture`)
- Two interleaved dichroic prism sets float in a 3D chamber: Amber dichroic shards block Ice Spotlight α to cast 2 shadow characters on Wall α at `(azA, elA)`; Cyan dichroic shards block Solar Gold Spotlight β to cast 2 shadow characters on Wall β at `(azB, elB)`.
- Dialing both lamps to `LAMPA` and `LAMPB` resolves both walls cleanly; submitting the combined 4-character seal with calibrated lamp angles releases `DDC{helios_archive_<12-hex>}`.
