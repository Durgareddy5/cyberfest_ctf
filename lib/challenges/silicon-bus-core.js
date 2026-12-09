/**
 * CyberFest 2027 CTF — Challenge 14: Silicon Bus (Core Engine)
 *
 * Pure Bare-Metal Systems / Digital Hardware / Logic Analyzer / Circuit / Thermal Die /
 * Micro-ALU / JTAG Scrambler / 2-Layer PCB Routing Engine.
 * 100% deterministic per teamId via HMAC-SHA256(FLAG_PEPPER).
 *
 * Nodes:
 *   1. ingress   — 4-Channel Logic Analyzer Bus Timing & LED Matrix Decoder (CLK/CS/D1/D0)
 *   2. gates     — 6-Switch Combinational Silicon Gate Breadboard (guaranteed unique solution)
 *   3. thermal   — Infrared Silicon Die Microscope (4 power rails x 4 movable thermal hot-spots)
 *   4. registers — 4-Register Bare-Metal Micro-ALU Instruction Pipeline Reordering
 *   5. jtag      — Unlabeled JTAG Boot-Fuse ROM (boot_fuse.rom + live CFB-rot-add probe)
 *   6. pcb       — 2-Layer Interactive PCB Via Jumper Board (zero timer, non-planar 4-net DRC)
 */
import crypto from 'node:crypto';

export const CHALLENGE_SLUG = 'silicon-bus';
export const FLAG_BODY_PREFIX = 'silicon_bus';

function getFlagPepper() {
  return process.env.FLAG_PEPPER || 'cyberfest-2027-dev-pepper-change-me';
}

const SAFE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

const FONT_5X7 = {
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
};

function deriveSeed(teamId, label) {
  return crypto
    .createHmac('sha256', getFlagPepper())
    .update(`CYBERFEST2027|${CHALLENGE_SLUG}|${String(teamId)}|${label}`)
    .digest();
}

function makeRng(teamId, label) {
  let state = deriveSeed(teamId, label);
  let offset = 0;
  function nextU32() {
    if (offset + 4 > state.length) {
      state = crypto.createHash('sha256').update(state).digest();
      offset = 0;
    }
    const v = state.readUInt32BE(offset);
    offset += 4;
    return v;
  }
  function nextInt(min, max) {
    return min + (nextU32() % (max - min + 1));
  }
  function pick(arr) {
    return arr[nextU32() % arr.length];
  }
  function shuffle(arr) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = nextU32() % (i + 1);
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }
  return { nextU32, nextInt, pick, shuffle };
}

function randomSafeCode(rng, len) {
  let out = '';
  for (let i = 0; i < len; i++) {
    out += SAFE_ALPHABET[rng.nextU32() % SAFE_ALPHABET.length];
  }
  return out;
}

function rotl8(v, r) {
  const s = r & 7;
  return (((v << s) | (v >>> (8 - s))) & 0xff) >>> 0;
}

function rotr8(v, r) {
  const s = r & 7;
  return (((v >>> s) | (v << (8 - s))) & 0xff) >>> 0;
}

export function renderTextBitmap(text, width, height, scaleX = 1, scaleY = 1, charGap = 2) {
  const grid = new Uint8Array(width * height);
  const chars = String(text).toUpperCase().split('');
  const charW = 5 * scaleX;
  const charH = 7 * scaleY;
  const totalW = chars.length * charW + Math.max(0, chars.length - 1) * charGap;
  const startX = Math.floor((width - totalW) / 2);
  const startY = Math.floor((height - charH) / 2);

  chars.forEach((ch, idx) => {
    const glyph = FONT_5X7[ch];
    if (!glyph) return;
    const gx0 = startX + idx * (charW + charGap);
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 5; c++) {
        if (glyph[r][c] !== '1') continue;
        for (let sy = 0; sy < scaleY; sy++) {
          for (let sx = 0; sx < scaleX; sx++) {
            const px = gx0 + c * scaleX + sx;
            const py = startY + r * scaleY + sy;
            if (px >= 0 && px < width && py >= 0 && py < height) {
              grid[py * width + px] = 1;
            }
          }
        }
      }
    }
  });
  return grid;
}

export function packBits(grid) {
  const buf = Buffer.alloc(Math.ceil(grid.length / 8));
  for (let i = 0; i < grid.length; i++) {
    if (grid[i]) buf[i >> 3] |= 1 << (7 - (i & 7));
  }
  return buf;
}

export function unpackBits(buf, bitLen) {
  const grid = new Uint8Array(bitLen);
  for (let i = 0; i < bitLen; i++) {
    grid[i] = (buf[i >> 3] >>> (7 - (i & 7))) & 1;
  }
  return grid;
}

// ============================================================================
// NODE 2: 6-Switch Combinational Silicon Gate Breadboard (Guaranteed Unique Solution!)
// Evaluates a DAG of 10 standard 2-input silicon gates -> 4 output LEDs (OUT0..OUT3).
// ============================================================================
export function evalGateOp(op, a, b) {
  const x = a ? 1 : 0;
  const y = b ? 1 : 0;
  switch (op) {
    case 'AND': return x & y;
    case 'OR': return x | y;
    case 'XOR': return x ^ y;
    case 'NAND': return (x & y) ^ 1;
    case 'NOR': return (x | y) ^ 1;
    case 'XNOR': return (x ^ y) ^ 1;
    default: return 0;
  }
}

export function evaluateGateCircuit(circuit, switchBits) {
  // Nodes 0..5 are SW0..SW5; nodes 6..15 are gates 0..9
  const vals = new Array(6 + circuit.gates.length).fill(0);
  for (let i = 0; i < 6; i++) vals[i] = (switchBits >>> i) & 1;
  for (let i = 0; i < circuit.gates.length; i++) {
    const gt = circuit.gates[i];
    vals[6 + i] = evalGateOp(gt.op, vals[gt.inA], vals[gt.inB]);
  }
  const outputs = circuit.outputNodes.map((n) => vals[n]);
  return { vals, outputs, allHigh: outputs.every((v) => v === 1) };
}

export function buildGateBreadboard(teamId) {
  const rng = makeRng(teamId, 'node2-gates');
  // Choose a secret 6-bit switch vector S (never 0x00 or 0x3f so non-trivial)
  const targetMask = rng.nextInt(5, 58);
  const s = Array.from({ length: 6 }, (_, i) => (targetMask >>> i) & 1);

  // Permute which logical role maps to which physical switch 0..5 so visual layout varies per team
  const p = rng.shuffle([0, 1, 2, 3, 4, 5]);
  // Logical bits x_k = sw[p[k]] ^ s[p[k]] (we want x0=x1=x2=x3=x4=x5=0)
  // Helper: pick gate op that equals 0 iff x_a == x_b:
  //   If s[a] == s[b]: XOR(sw[a], sw[b]) is 0 iff x_a == x_b
  //   If s[a] != s[b]: XNOR(sw[a], sw[b]) is 0 iff x_a == x_b
  const diffOp = (a, b) => (s[a] === s[b] ? 'XOR' : 'XNOR');
  // Helper: pick gate op that equals 1 iff (sw[a]==s[a] AND sw[b]==s[b]):
  //   s=(1,1)->AND, s=(0,0)->NOR, else we can use XNOR/AND via layer 1!
  // Let's build Layer 1 (6 gates, nodes 6..11) + Layer 2 (4 output gates, nodes 12..15):
  //   g0 (node 6):  diffOp(p0, p1) -> 0 iff x0 == x1
  //   g1 (node 7):  diffOp(p1, p2) -> 0 iff x1 == x2
  //   g2 (node 8):  diffOp(p2, p3) -> 0 iff x2 == x3
  //   g3 (node 9):  diffOp(p3, p4) -> 0 iff x3 == x4
  //   g4 (node 10): diffOp(p4, p5) -> 0 iff x4 == x5
  //   g5 (node 11): parity/anchor gate: equal to 0 iff (sw[p0] == s[p0] AND sw[p3] == s[p3])?
  //     Wait: we only need to distinguish S from ~S!
  //     At S: sw[p0] = s[p0] and sw[p3] = s[p3]. At ~S: BOTH are flipped!
  //     So ANY gate that outputs 1 at (s[p0], s[p3]) and 0 at (~s[p0], ~s[p3]) separates S from ~S!
  //     Check:
  //       (1,1) -> AND(p0, p3) is 1 at (1,1) and 0 at (0,0)!
  //       (0,0) -> NOR(p0, p3) is 1 at (0,0) and 0 at (1,1)!
  //       (1,0) -> OR(p0, p3)? Wait: OR is 1 at (1,0) AND 1 at (0,1)! We need 0 at (0,1)!
  //       Easy! Just compare p0 against another switch whose s matches p0 — by pigeonhole principle,
  //       among 6 bits {s0..s5}, there are ALWAYS at least 3 bits with the same value (either >=3 ones or >=3 zeros)!
  const ones = p.filter((idx) => s[idx] === 1);
  const zeros = p.filter((idx) => s[idx] === 0);
  let anchorA, anchorB, anchorOp;
  if (ones.length >= 2) {
    anchorA = ones[0];
    anchorB = ones[1];
    anchorOp = 'AND'; // 1 at (1,1), 0 at (0,0)!
  } else {
    anchorA = zeros[0];
    anchorB = zeros[1];
    anchorOp = 'NOR'; // 1 at (0,0), 0 at (1,1)!
  }

  // Layer 1 (nodes 6..11):
  //   6:  diff(p0, p1)  [0 at S]
  //   7:  diff(p1, p2)  [0 at S]
  //   8:  diff(p2, p3)  [0 at S]
  //   9:  diff(p3, p4)  [0 at S]
  //   10: diff(p4, p5)  [0 at S]
  //   11: anchorOp(anchorA, anchorB) [1 at S, 0 at ~S]
  // Layer 2 (nodes 12..15 = OUT0..OUT3):
  //   12 (OUT0): NOR(6, 7)   -> 1 iff x0 == x1 == x2
  //   13 (OUT1): NOR(8, 9)   -> 1 iff x2 == x3 == x4
  //   14 (OUT2): NOR(10, 6)  -> 1 iff x4 == x5 AND x0 == x1
  //   15 (OUT3): AND(11, 13)? Wait: let's keep Layer 2 clean (all inputs from Layer 1!)
  //              AND(11, NOR-inverted)? Even cleaner: put g5_neg = NAND(anchorA, anchorB) / OR(anchorA, anchorB) [0 at S, 1 at ~S],
  //              then OUT3 = NOR(10, 11) -> 1 iff x4==x5 AND anchor holds!
  const anchorZeroOp = ones.length >= 2 ? 'NAND' : 'OR'; // 0 at S, 1 at ~S!

  const gates = [
    { id: 'G0', layer: 1, op: diffOp(p[0], p[1]), inA: p[0], inB: p[1] },
    { id: 'G1', layer: 1, op: diffOp(p[1], p[2]), inA: p[1], inB: p[2] },
    { id: 'G2', layer: 1, op: diffOp(p[2], p[3]), inA: p[2], inB: p[3] },
    { id: 'G3', layer: 1, op: diffOp(p[3], p[4]), inA: p[3], inB: p[4] },
    { id: 'G4', layer: 1, op: diffOp(p[4], p[5]), inA: p[4], inB: p[5] },
    { id: 'G5', layer: 1, op: anchorZeroOp, inA: anchorA, inB: anchorB },
    { id: 'G6', layer: 2, op: 'NOR', inA: 6, inB: 7 },
    { id: 'G7', layer: 2, op: 'NOR', inA: 8, inB: 9 },
    { id: 'G8', layer: 2, op: 'NOR', inA: 10, inB: 7 },
    { id: 'G9', layer: 2, op: 'NOR', inA: 11, inB: 9 },
  ];

  const circuit = {
    switchCount: 6,
    gates,
    outputNodes: [12, 13, 14, 15],
  };

  return { circuit, targetMask };
}

// ============================================================================
// NODE 4: 4-Register Bare-Metal Micro-ALU Instruction Pipeline
// 6 non-commutative micro-ops over uint8 registers [R0, R1, R2, R3]
// ============================================================================
export function execMicroOp(regs, op) {
  const r = regs.slice();
  const d = op.dst;
  const s = op.src;
  const imm = op.imm || 0;
  switch (op.kind) {
    case 'ADD_R': r[d] = (r[d] + r[s]) & 0xff; break;
    case 'SUB_R': r[d] = (r[d] - r[s] + 256) & 0xff; break;
    case 'XOR_R': r[d] = (r[d] ^ r[s]) & 0xff; break;
    case 'ROTL':  r[d] = rotl8(r[d], imm); break;
    case 'ADD_I': r[d] = (r[d] + imm) & 0xff; break;
    case 'XOR_I': r[d] = (r[d] ^ imm) & 0xff; break;
  }
  return r;
}

export function runMicroPipeline(initRegs, ops, orderIndices) {
  let regs = initRegs.slice();
  for (const idx of orderIndices) {
    regs = execMicroOp(regs, ops[idx]);
  }
  return regs;
}

// ============================================================================
// NODE 5: Unlabeled JTAG Boot-Fuse Scrambler (CFB + Rot + Add)
//   C[i] = rotl8((P[i] + addKey) & 0xFF, rot) ^ prev,  prev_0 = ivByte, prev_{i+1} = C[i]
// ============================================================================
export function scrambleJtagStream(plainBuf, params) {
  const out = Buffer.alloc(plainBuf.length);
  let prev = params.ivByte & 0xff;
  for (let i = 0; i < plainBuf.length; i++) {
    const c = (rotl8((plainBuf[i] + params.addKey) & 0xff, params.rot) ^ prev) & 0xff;
    out[i] = c;
    prev = c;
  }
  return out;
}

export function unscrambleJtagStream(cipherBuf, params) {
  const out = Buffer.alloc(cipherBuf.length);
  let prev = params.ivByte & 0xff;
  for (let i = 0; i < cipherBuf.length; i++) {
    const c = cipherBuf[i];
    const r = rotr8(c ^ prev, params.rot);
    out[i] = (r - params.addKey + 256) & 0xff;
    prev = c;
  }
  return out;
}

// ============================================================================
// NODE 6: 2-Layer Interactive PCB Via Jumper Board (6 rows x 7 cols, 4 crossing nets)
//   Source pins (TOP L0): P1=(1,0), P2=(2,0), P3=(3,0), P4=(4,0)
//   Target pads (TOP L0): T1=(1,6), T2=(2,6), T3=(3,6), T4=(4,6)
//   Through-hole Vias (L0 <-> L1): col 1 (rows 1..4) and col 5 (rows 1..4)
//   SMD Keep-Out Resistors (blocked on L0 & L1): (0,3) and (5,3)
// ============================================================================
export const PCB_ROWS = 6;
export const PCB_COLS = 7;

// 5 guaranteed-solvable non-planar crossing permutations (each decomposes into 2 monotone pairs: 1 Top, 1 Bottom!)
const PCB_NETLIST_PERMS = [
  [2, 3, 0, 1], // P1->T3, P2->T4 (TOP) | P3->T1, P4->T2 (BOTTOM)
  [1, 3, 0, 2], // P1->T2, P2->T4 (TOP) | P3->T1, P4->T3 (BOTTOM)
  [2, 0, 3, 1], // P1->T3, P3->T4 (TOP) | P2->T1, P4->T2 (BOTTOM)
  [1, 2, 3, 0], // P1->T2, P2->T3, P3->T4 (TOP) | P4->T1 (BOTTOM)
  [3, 0, 1, 2], // P2->T1, P3->T2, P4->T3 (TOP) | P1->T4 (BOTTOM)
];

export function buildPcbBoard(teamId) {
  const rng = makeRng(teamId, 'node6-pcb');
  const perm = rng.pick(PCB_NETLIST_PERMS);
  const vias = [];
  for (let r = 1; r <= 4; r++) {
    vias.push({ r, c: 1 });
    vias.push({ r, c: 5 });
  }
  const keepouts = [
    { r: 0, c: 3 },
    { r: 5, c: 3 },
  ];
  const sources = [0, 1, 2, 3].map((i) => ({ id: `P${i + 1}`, r: i + 1, c: 0 }));
  const targets = [0, 1, 2, 3].map((i) => ({ id: `T${i + 1}`, r: i + 1, c: 6 }));
  const netlist = perm.map((tIdx, sIdx) => ({
    net: `NET_${String.fromCharCode(65 + sIdx)}`,
    from: `P${sIdx + 1}`,
    to: `T${tIdx + 1}`,
    src: { r: sIdx + 1, c: 0 },
    dst: { r: tIdx + 1, c: 6 },
  }));

  return {
    rows: PCB_ROWS,
    cols: PCB_COLS,
    sources,
    targets,
    vias,
    keepouts,
    netlist,
    perm,
  };
}

/**
 * Authoritative 2-Layer PCB Electrical Design Rule Check (DRC).
 * traces: Array of 4 nets; each net is an array of steps [{ r, c, layer }] where layer is 0 (TOP) or 1 (BOTTOM).
 */
export function verifyPcbRouting(board, traces) {
  if (!Array.isArray(traces) || traces.length !== 4) {
    return { passed: false, reason: 'All 4 copper nets (A, B, C, D) must be routed.' };
  }
  const viaSet = new Set(board.vias.map((v) => `${v.r},${v.c}`));
  const keepSet = new Set(board.keepouts.map((k) => `${k.r},${k.c}`));

  // Track occupied (layer, r, c) -> netIndex to detect copper shorts, and via occupancy -> netIndex
  const occupied = new Map();
  const viaOwner = new Map();

  for (let ni = 0; ni < 4; ni++) {
    const path = traces[ni];
    const req = board.netlist[ni];
    if (!Array.isArray(path) || path.length < 2) {
      return { passed: false, reason: `${req.net} (${req.from}→${req.to}) is not connected.` };
    }

    const first = path[0];
    const last = path[path.length - 1];
    if (first.r !== req.src.r || first.c !== req.src.c || Number(first.layer) !== 0) {
      return { passed: false, reason: `${req.net} must start at ${req.from} on Top Copper (L0).` };
    }
    if (last.r !== req.dst.r || last.c !== req.dst.c || Number(last.layer) !== 0) {
      return { passed: false, reason: `${req.net} must terminate at ${req.to} on Top Copper (L0).` };
    }

    for (let si = 0; si < path.length; si++) {
      const step = path[si];
      const r = Number(step.r);
      const c = Number(step.c);
      const layer = Number(step.layer);

      if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || r >= board.rows || c < 0 || c >= board.cols) {
        return { passed: false, reason: `${req.net} stepped out of board bounds.` };
      }
      if (layer !== 0 && layer !== 1) {
        return { passed: false, reason: `${req.net} used invalid copper layer.` };
      }
      if (keepSet.has(`${r},${c}`)) {
        return { passed: false, reason: `${req.net} violated SMD keep-out zone at (${r},${c}).` };
      }
      // Cannot enter another net's source/target pad
      if (c === 0 && r !== req.src.r) {
        return { passed: false, reason: `${req.net} shorted into another source pin on column 0.` };
      }
      if (c === board.cols - 1 && r !== req.dst.r) {
        return { passed: false, reason: `${req.net} shorted into another target pad on column 6.` };
      }

      const cellKey = `${layer}:${r},${c}`;
      if (occupied.has(cellKey) && occupied.get(cellKey) !== ni) {
        return { passed: false, reason: `Copper short on Layer ${layer} at (${r},${c}) between nets.` };
      }
      occupied.set(cellKey, ni);

      if (si > 0) {
        const prev = path[si - 1];
        const dr = Math.abs(r - Number(prev.r));
        const dc = Math.abs(c - Number(prev.c));
        const dl = Math.abs(layer - Number(prev.layer));

        if (dl === 0) {
          if (dr + dc !== 1) {
            return { passed: false, reason: `${req.net} has a non-adjacent break between (${prev.r},${prev.c}) and (${r},${c}).` };
          }
        } else if (dl === 1) {
          if (dr !== 0 || dc !== 0) {
            return { passed: false, reason: `${req.net} changed layers diagonally without a through-hole via.` };
          }
          const vk = `${r},${c}`;
          if (!viaSet.has(vk)) {
            return { passed: false, reason: `${req.net} switched layers at (${r},${c}) which has no via.` };
          }
          if (viaOwner.has(vk) && viaOwner.get(vk) !== ni) {
            return { passed: false, reason: `Via short at (${r},${c}) shared by two different nets.` };
          }
          viaOwner.set(vk, ni);
        }
      }
    }
  }

  return { passed: true, reason: 'DRC CLEAN — 0 SHORTS, 4/4 NETS VERIFIED.' };
}

// ============================================================================
// MASTER TEAM SECRETS GENERATOR
// ============================================================================
export function getSiliconBusTeamSecrets(teamId) {
  const rng = makeRng(teamId, 'master-secrets');

  // Node 1: Logic Analyzer Bus
  const busCode = randomSafeCode(rng, 4);
  const clkEdge = rng.pick(['rising', 'falling']);
  const csPolarity = rng.pick(['low', 'high']);
  const laneOrder = rng.pick(['d1d0', 'd0d1']);
  const bitSlip = rng.nextInt(1, 5); // 1..5 extra idle-active clock ticks before bitmap starts

  // Node 2: 6-Switch Combinational Silicon Gate Breadboard
  const breadboard = buildGateBreadboard(teamId);
  const gateTag = `GATE-${deriveSeed(teamId, 'gate-tag').subarray(0, 3).toString('hex').toUpperCase()}`;

  // Node 3: Silicon Die IR Thermal Microscope (4 rails x 4 secret hot-spot coords)
  const dieCode = randomSafeCode(rng, 4);
  const dieZones = [
    { x: 115 + rng.nextInt(-30, 30), y: 95 + rng.nextInt(-25, 25) },
    { x: 495 + rng.nextInt(-30, 30), y: 95 + rng.nextInt(-25, 25) },
    { x: 125 + rng.nextInt(-30, 30), y: 275 + rng.nextInt(-25, 25) },
    { x: 505 + rng.nextInt(-30, 30), y: 275 + rng.nextInt(-25, 25) },
  ];
  // Shuffle which power rail (0..3) activates which character position (0..3) and zone!
  const railOrder = rng.shuffle([0, 1, 2, 3]);
  const zoneOrder = rng.shuffle([0, 1, 2, 3]);
  const thermalHotspots = [0, 1, 2, 3].map((railIdx) => {
    const charPos = railOrder[railIdx]; // 0..3 -> 1..4 pin dots
    const zone = dieZones[zoneOrder[railIdx]];
    return {
      rail: railIdx,
      charPos,
      char: dieCode[charPos],
      x: zone.x,
      y: zone.y,
      seedHex: deriveSeed(teamId, `thermal-r${railIdx}`).subarray(0, 4).toString('hex'),
    };
  });

  // Node 4: 4-Register Bare-Metal Micro-ALU Pipeline
  const initRegs = [
    rng.nextInt(0x12, 0xe8),
    rng.nextInt(0x12, 0xe8),
    rng.nextInt(0x12, 0xe8),
    rng.nextInt(0x12, 0xe8),
  ];
  const immA = rng.nextInt(0x19, 0x9b);
  const immB = rng.nextInt(0x23, 0xb7);
  const rotAmt = rng.pick([1, 2, 3]);
  const rawOps = [
    { id: 'OP0', label: 'ADD R0, R1', kind: 'ADD_R', dst: 0, src: 1 },
    { id: 'OP1', label: 'XOR R2, R0', kind: 'XOR_R', dst: 2, src: 0 },
    { id: 'OP2', label: `ROTL R1, ${rotAmt}`, kind: 'ROTL', dst: 1, src: 1, imm: rotAmt },
    { id: 'OP3', label: 'SUB R3, R2', kind: 'SUB_R', dst: 3, src: 2 },
    { id: 'OP4', label: `ADD R0, 0x${immA.toString(16).toUpperCase().padStart(2, '0')}`, kind: 'ADD_I', dst: 0, src: 0, imm: immA },
    { id: 'OP5', label: `XOR R1, 0x${immB.toString(16).toUpperCase().padStart(2, '0')}`, kind: 'XOR_I', dst: 1, src: 1, imm: immB },
  ];
  const ops = rng.shuffle(rawOps).map((o, i) => ({ ...o, id: `I${i}` }));
  // Pick a non-identity secret execution permutation
  let secretOrder = rng.shuffle([0, 1, 2, 3, 4, 5]);
  if (secretOrder.every((v, i) => v === i)) {
    [secretOrder[0], secretOrder[1]] = [secretOrder[1], secretOrder[0]];
  }
  const targetRegs = runMicroPipeline(initRegs, ops, secretOrder);
  const aluTag = `ALU-${targetRegs.map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase()}`;

  // Node 5: Unlabeled JTAG Boot-Fuse ROM
  const fuseToken = deriveSeed(teamId, 'fuse-token').subarray(0, 4).toString('hex');
  const jtagParams = {
    ivByte: rng.nextInt(0x15, 0xea),
    addKey: rng.nextInt(0x15, 0xea),
    rot: rng.pick([1, 2, 3, 5, 6, 7]),
  };

  // Node 6: 2-Layer Interactive PCB Via Jumper Board
  const pcb = buildPcbBoard(teamId);

  return {
    busCode,
    clkEdge,
    csPolarity,
    laneOrder,
    bitSlip,
    breadboard,
    gateTag,
    dieCode,
    thermalHotspots,
    microAlu: {
      initRegs,
      ops,
      secretOrder,
      targetRegs,
    },
    aluTag,
    fuseToken,
    jtagParams,
    pcb,
  };
}

// ============================================================================
// NODE 1 ARTIFACT: 4-Channel Logic Analyzer Capture (Zero Plaintext!)
// Packs 28x7=196 bitmap bits into 98 clock ticks (2 bits/tick on D1, D0) surrounded
// by CS idle frames + opposite-edge glitches. 4 samples per clock period!
// Each sample byte: bit0=CLK, bit1=CS, bit2=D0, bit3=D1
// ============================================================================
export function buildLogicAnalyzerCapture(teamId) {
  const sec = getSiliconBusTeamSecrets(teamId);
  const rng = makeRng(teamId, 'node1-la');

  const W = 28;
  const H = 7;
  const bmp = renderTextBitmap(sec.busCode, W, H, 1, 1, 2); // 196 bits -> 98 pairs

  const activeCs = sec.csPolarity === 'high' ? 1 : 0;
  const idleCs = 1 - activeCs;

  const totalTicks = 6 + sec.bitSlip + 98 + 6; // lead idle + active slip + 98 payload ticks + trail idle
  const samples = Buffer.alloc(totalTicks * 4);

  let off = 0;
  for (let tick = 0; tick < totalTicks; tick++) {
    const isIdle = tick < 6 || tick >= 6 + sec.bitSlip + 98;
    const cs = isIdle ? idleCs : activeCs;

    let bA, bB;
    if (isIdle || tick < 6 + sec.bitSlip) {
      bA = rng.nextU32() & 1;
      bB = rng.nextU32() & 1;
    } else {
      const pairIdx = tick - (6 + sec.bitSlip);
      const bitHi = bmp[pairIdx * 2] || 0;
      const bitLo = bmp[pairIdx * 2 + 1] || 0;
      if (sec.laneOrder === 'd1d0') {
        bA = bitHi; // D1
        bB = bitLo; // D0
      } else {
        bA = bitLo; // D1
        bB = bitHi; // D0
      }
    }

    // Glitch values on the INACTIVE clock half so wrong edge decodes pure noise!
    const gA = rng.nextU32() & 1;
    const gB = rng.nextU32() & 1;

    // 4 samples per clock cycle:
    //   s0: CLK=0 (before rising edge)
    //   s1: CLK=1 (RISING edge sample!)
    //   s2: CLK=1 (before falling edge)
    //   s3: CLK=0 (FALLING edge sample!)
    const riseD1 = sec.clkEdge === 'rising' ? bA : gA;
    const riseD0 = sec.clkEdge === 'rising' ? bB : gB;
    const fallD1 = sec.clkEdge === 'falling' ? bA : gA;
    const fallD0 = sec.clkEdge === 'falling' ? bB : gB;

    samples[off++] = (0) | (cs << 1) | (riseD0 << 2) | (riseD1 << 3);
    samples[off++] = (1) | (cs << 1) | (riseD0 << 2) | (riseD1 << 3);
    samples[off++] = (1) | (cs << 1) | (fallD0 << 2) | (fallD1 << 3);
    samples[off++] = (0) | (cs << 1) | (fallD0 << 2) | (fallD1 << 3);
  }

  return {
    sampleCount: samples.length,
    matrixWidth: W,
    matrixHeight: H,
    samplesB64: samples.toString('base64'),
  };
}

// ============================================================================
// NODE 3 ARTIFACT: Silicon Die IR Thermal Microscope (Zero Plaintext!)
// Sends 4 obfuscated 18x22 single-character bitmaps + pin-order dots at secret (x,y)
// ============================================================================
export function buildThermalDiePayload(teamId) {
  const sec = getSiliconBusTeamSecrets(teamId);
  const W = 20;
  const H = 24;

  const spots = sec.thermalHotspots.map((hs) => {
    const grid = new Uint8Array(W * H);
    // Draw 1 bold 2x2 character at top (10x14) centered horizontally
    const glyph = FONT_5X7[hs.char];
    if (glyph) {
      for (let r = 0; r < 7; r++) {
        for (let c = 0; c < 5; c++) {
          if (glyph[r][c] !== '1') continue;
          for (let dy = 0; dy < 2; dy++) {
            for (let dx = 0; dx < 2; dx++) {
              grid[(2 + r * 2 + dy) * W + (5 + c * 2 + dx)] = 1;
            }
          }
        }
      }
    }
    // Draw (charPos + 1) glowing pin-order dots at bottom row y=19..20 (1..4 dots!)
    const dotCount = hs.charPos + 1;
    const totalDotW = dotCount * 4 - 2;
    const dotStartX = Math.floor((W - totalDotW) / 2);
    for (let d = 0; d < dotCount; d++) {
      const dx0 = dotStartX + d * 4;
      grid[19 * W + dx0] = 1;
      grid[19 * W + dx0 + 1] = 1;
      grid[20 * W + dx0] = 1;
      grid[20 * W + dx0 + 1] = 1;
    }

    const packed = packBits(grid);
    let s = parseInt(hs.seedHex, 16) >>> 0;
    const masked = Buffer.alloc(packed.length);
    for (let i = 0; i < packed.length; i++) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      masked[i] = packed[i] ^ ((s >>> 24) & 0xff);
    }

    return {
      rail: hs.rail,
      x: hs.x,
      y: hs.y,
      w: W,
      h: H,
      seedHex: hs.seedHex,
      bitsB64: masked.toString('base64'),
    };
  });

  return {
    dieWidth: 640,
    dieHeight: 380,
    spots,
  };
}

// ============================================================================
// NODE 5 ARTIFACT: Unlabeled JTAG Boot-Fuse ROM (boot_fuse.rom, 144 bytes)
// ============================================================================
export function buildBootFusePlaintext(teamId) {
  const sec = getSiliconBusTeamSecrets(teamId);
  const netStr = sec.pcb.netlist.map((n) => `${n.net}:${n.from}->${n.to}`).join('\n');
  const text = [
    'SILICON-BUS // JTAG BOOT FUSE ROM',
    `FUSE_TOKEN=${sec.fuseToken}`,
    netStr,
    'END_FUSE_ROM',
  ].join('\n') + '\n';

  const raw = Buffer.from(text, 'ascii');
  const len = Math.max(144, raw.length);
  const padded = Buffer.alloc(len, 0x20);
  raw.copy(padded, 0);
  padded[len - 1] = 0x0a;
  return padded;
}

export function buildBootFuseRom(teamId) {
  const sec = getSiliconBusTeamSecrets(teamId);
  return scrambleJtagStream(buildBootFusePlaintext(teamId), sec.jtagParams);
}
