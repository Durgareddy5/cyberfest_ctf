# Challenge 14 — Silicon Bus (Official Author Writeup)

- **Domain:** Pwn / Bare-Metal Systems (Logic Analyzer DSP, Combinational Logic, IR Die Forensics, Micro-ALU Architecture, JTAG Stream RE, 2-Layer PCB Routing)
- **Difficulty:** Medium (`500 pts` + `100` First Blood)
- **Slug:** `silicon-bus`
- **Flag Format:** `DDC{silicon_bus_<12-hex>}` (unique per team)

---

## Walkthrough

### 1. Logic Analyzer Bus Capture (`/c/silicon-bus`)
- Inspect the 4-channel oscilloscope (`CLK`, `CS`, `D1`, `D0`) and configure `Clock Edge`, `CS Polarity`, `Lane Order`, and `Frame Bit-Slip` until the live `28 × 7` diagnostic LED matrix resolves into 4 sharp characters.

### 2. Silicon Gate Breadboard (`/c/silicon-bus/gates`)
- Every Layer-2 output gate is a `NOR` gate requiring both Layer-1 inputs to be `0`.
- Satisfying all six Layer-1 gates simultaneously (`G0..G4` XOR/XNOR chain + `G5` polarity anchor) yields the unique 6-bit DIP switch vector that lights `OUT0–OUT3` HIGH.

### 3. Infrared Die Microscope (`/c/silicon-bus/thermal`)
- Toggle each of the four power rails (`VDD_0..VDD_3`) one at a time and sweep the circular infrared probe across the cold silicon die to locate each glowing hot-spot character and its `1..4` pin-dot position order.

### 4. Micro-ALU Pipeline Debugger (`/c/silicon-bus/registers`)
- Reorder the 6 non-commutative 8-bit microcode instructions (`ADD`, `SUB`, `XOR`, `ROTL`) so stepping from `initRegs` halts on the exact `targetRegs` bank.

### 5. JTAG Boundary-Scan Port (`/c/silicon-bus/jtag`)
- Probing `0000` yields `C0 = R ^ iv` and `C1 = R ^ C0`, immediately exposing `R = C0 ^ C1` and `iv = C0 ^ R`.
- Probing `01` and `02` reveals the unique bit-rotation `rot` and `addKey = rotr8(R, rot)` of `C[i] = rotl8((P[i] + addKey) & 0xFF, rot) ^ C[i-1]`.
- Inverting `boot_fuse.rom` recovers `FUSE_TOKEN` and the 4-net PCB pinout (`NET_A..NET_D`).

### 6. Dual-Layer PCB Jumper Board (`/c/silicon-bus/pcb`)
- Route all 4 crossing copper traces (`NET_A..NET_D`) from Top Copper source pins (`P1..P4`) to Top Copper target pads (`T1..T4`), transitioning to Bottom Copper (`L1`) at through-hole vias (`col 1` / `col 5`) so crossing nets pass cleanly underneath without shorting or entering SMD keep-out zones.
- Passing electrical DRC releases `DDC{silicon_bus_<12-hex>}`.
