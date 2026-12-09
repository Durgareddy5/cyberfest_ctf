/**
 * CyberFest 2027 CTF — Challenge 16: Aether Mesh (Core Engine)
 *
 * Pure Network / RF Physical-Layer / Phased-Array Beamforming / Graph SLA Routing /
 * Blink-Comparator Forensics / 2nd-Order Bit-Reversed Wire Stream / Concentric Waveguide Labyrinth.
 * 100% deterministic per teamId via HMAC-SHA256(FLAG_PEPPER).
 *
 * Nodes:
 *   1. ingress  — 16-QAM IQ Constellation Demodulator & Carrier-Phase Lock (240 complex IQ samples)
 *   2. beamform — 5-Element Phased-Array Radar Beamforming Tank (coherent wave superposition)
 *   3. routing  — Weighted Mesh Min-Latency & Bandwidth-Bottleneck SLA Router (10-node backbone)
 *   4. blink    — Dual-Frame Micro-Jitter Blink-Comparator Starfield (noise-locked correlation)
 *   5. tunnel   — Unlabeled 2nd-Order Finite-Difference + Bit-Reversed Wire Tunnel (mesh_tunnel.pkt)
 *   6. aperture — 4-Ring Nested Concentric Optical Waveguide Labyrinth (zero timer, radial BFS)
 */
import crypto from 'node:crypto';

export const CHALLENGE_SLUG = 'aether-mesh';
export const FLAG_BODY_PREFIX = 'aether_mesh';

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
  function nextFloat() {
    return nextU32() / 0x100000000;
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
  return { nextU32, nextFloat, nextInt, pick, shuffle };
}

function randomSafeCode(rng, len) {
  let out = '';
  for (let i = 0; i < len; i++) {
    out += SAFE_ALPHABET[rng.nextU32() % SAFE_ALPHABET.length];
  }
  return out;
}

export function bitReverse8(b) {
  let x = b & 0xff;
  let out = 0;
  for (let i = 0; i < 8; i++) {
    out = (out << 1) | (x & 1);
    x >>>= 1;
  }
  return out & 0xff;
}

export function renderTextBitmap(text, width, height, scaleX = 2, scaleY = 2, charGap = 4) {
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
// NODE 1 HELPER: 16-QAM Constellation Symbol Map (4x4 lattice: col 0..3 -> -3,-1,+1,+3; row 0..3 -> +3,+1,-1,-3)
// Symbol index 0..15 ('0'..'F'): row = sym >> 2, col = sym & 3
// ============================================================================
export const QAM_LEVELS = [-3, -1, 1, 3];

export function qamSymbolToIQ(sym) {
  const row = (sym >>> 2) & 3;
  const col = sym & 3;
  return [QAM_LEVELS[col], QAM_LEVELS[3 - row]];
}

export function iqToQamSymbol(iVal, qVal) {
  const col = iVal < -2 ? 0 : iVal < 0 ? 1 : iVal < 2 ? 2 : 3;
  const rowFromBottom = qVal < -2 ? 0 : qVal < 0 ? 1 : qVal < 2 ? 2 : 3;
  const row = 3 - rowFromBottom;
  return (row << 2) | col;
}

// ============================================================================
// NODE 2 HELPER: 5-Element Phased-Array Array Factor (AF)
// Element spacing d = lambda / 2 -> k*d = pi
// AF(theta, deltaPhi) = | (1/5) * sum_{m=0..4} exp(j * m * (pi * sin(theta) - deltaPhi)) |
// Peak main lobe occurs at deltaPhi = pi * sin(theta)!
// ============================================================================
export function phasedArrayGain(azDeg, deltaPhiDeg) {
  const theta = (azDeg * Math.PI) / 180;
  const dPhi = (deltaPhiDeg * Math.PI) / 180;
  const psi = Math.PI * Math.sin(theta) - dPhi;
  let re = 0;
  let im = 0;
  for (let m = 0; m < 5; m++) {
    re += Math.cos(m * psi);
    im += Math.sin(m * psi);
  }
  return Math.hypot(re, im) / 5; // 0.0 .. 1.0
}

// ============================================================================
// NODE 3 HELPER: 10-Node Weighted Mesh Backbone SLA Graph
// Finds unique min-latency path from node 0 (SRC) to node 9 (DST) subject to bw >= minBw
// ============================================================================
const MESH_NODE_COORDS = [
  { id: 'SRC', x: 64, y: 195 },
  { id: 'N1', x: 205, y: 78 },
  { id: 'N2', x: 205, y: 195 },
  { id: 'N3', x: 205, y: 312 },
  { id: 'N4', x: 370, y: 68 },
  { id: 'N5', x: 370, y: 195 },
  { id: 'N6', x: 370, y: 322 },
  { id: 'N7', x: 535, y: 122 },
  { id: 'N8', x: 535, y: 268 },
  { id: 'DST', x: 676, y: 195 },
];

const MESH_BASE_EDGES = [
  [0, 1], [0, 2], [0, 3],
  [1, 4], [1, 5], [2, 4], [2, 5], [2, 6], [3, 5], [3, 6],
  [4, 7], [5, 7], [5, 8], [6, 8],
  [7, 9], [8, 9],
  [4, 5], [5, 6], [7, 8],
];

export function solveMinLatencyPath(edges, minBw) {
  // Dijkstra over 10 nodes keeping only edges with bw >= minBw
  const adj = Array.from({ length: 10 }, () => []);
  for (const e of edges) {
    if (e.bw < minBw) continue;
    adj[e.u].push({ to: e.v, lat: e.lat });
    adj[e.v].push({ to: e.u, lat: e.lat });
  }
  const dist = new Array(10).fill(Infinity);
  const parent = new Array(10).fill(-1);
  const used = new Array(10).fill(false);
  dist[0] = 0;

  for (let step = 0; step < 10; step++) {
    let u = -1;
    for (let i = 0; i < 10; i++) {
      if (!used[i] && (u === -1 || dist[i] < dist[u])) u = i;
    }
    if (u === -1 || dist[u] === Infinity) break;
    used[u] = true;
    for (const nb of adj[u]) {
      if (dist[u] + nb.lat < dist[nb.to]) {
        dist[nb.to] = dist[u] + nb.lat;
        parent[nb.to] = u;
      }
    }
  }
  if (dist[9] === Infinity) return null;
  const path = [];
  for (let cur = 9; cur !== -1; cur = parent[cur]) path.push(cur);
  path.reverse();
  return { latency: dist[9], path };
}

export function buildMeshRoutingPuzzle(teamId) {
  const rng = makeRng(teamId, 'node3-mesh');
  const minBw = 40; // Gbps SLA floor

  // Pick one clean 4-hop or 5-hop target path from SRC (0) -> DST (9)
  const candidatePaths = [
    [0, 1, 5, 8, 9],
    [0, 3, 5, 7, 9],
    [0, 2, 4, 7, 9],
    [0, 2, 6, 8, 9],
    [0, 1, 4, 5, 8, 9],
    [0, 3, 6, 5, 7, 9],
  ];
  const targetPath = rng.pick(candidatePaths);
  const targetEdgeSet = new Set();
  for (let i = 0; i < targetPath.length - 1; i++) {
    const a = Math.min(targetPath[i], targetPath[i + 1]);
    const b = Math.max(targetPath[i], targetPath[i + 1]);
    targetEdgeSet.add(`${a}-${b}`);
  }

  // Assign edge weights:
  //   - Target path edges: high bw (45..80 Gbps), tight low latency (7..12 ms)
  //   - Decoy shortcut edges: VERY tempting low latency (4..6 ms) BUT low bw (15..35 Gbps < 40 Gbps SLA!)
  //   - Alternate high-bw edges: bw (45..75 Gbps) BUT higher latency (19..28 ms) so targetPath is STRICTLY optimal!
  const edges = MESH_BASE_EDGES.map(([u, v], idx) => {
    const key = `${Math.min(u, v)}-${Math.max(u, v)}`;
    if (targetEdgeSet.has(key)) {
      return { id: idx, u, v, bw: rng.pick([45, 50, 60, 75, 80]), lat: rng.nextInt(7, 11) };
    }
    const isTrapShortcut = rng.nextInt(0, 1) === 1;
    if (isTrapShortcut) {
      return { id: idx, u, v, bw: rng.pick([15, 20, 25, 30, 35]), lat: rng.nextInt(4, 6) };
    }
    return { id: idx, u, v, bw: rng.pick([45, 55, 65]), lat: rng.nextInt(21, 31) };
  });

  const optimal = solveMinLatencyPath(edges, minBw);
  return {
    nodes: MESH_NODE_COORDS,
    edges,
    minBw,
    optimalLatency: optimal.latency,
    optimalPath: optimal.path,
  };
}

export function verifyMeshRoute(puzzle, selectedEdgeIds) {
  if (!Array.isArray(selectedEdgeIds) || selectedEdgeIds.length < 2) {
    return { valid: false, reason: 'Select connected edges forming a path from SRC to DST.' };
  }
  const edgeMap = new Map(puzzle.edges.map((e) => [e.id, e]));
  const chosen = [];
  const seen = new Set();
  for (const id of selectedEdgeIds) {
    const n = Number(id);
    if (!edgeMap.has(n) || seen.has(n)) continue;
    seen.add(n);
    chosen.push(edgeMap.get(n));
  }

  // Verify chosen edges form a simple path from 0 to 9 (degree 1 at 0 & 9, degree 2 at interior nodes, single connected component)
  const adj = new Map();
  let totalLat = 0;
  let minEdgeBw = Infinity;
  for (const e of chosen) {
    totalLat += e.lat;
    if (e.bw < minEdgeBw) minEdgeBw = e.bw;
    if (!adj.has(e.u)) adj.set(e.u, []);
    if (!adj.has(e.v)) adj.set(e.v, []);
    adj.get(e.u).push(e.v);
    adj.get(e.v).push(e.u);
  }
  if (!adj.has(0) || !adj.has(9) || adj.get(0).length !== 1 || adj.get(9).length !== 1) {
    return { valid: false, reason: 'Selected edges must form a single simple path from SRC to DST.' };
  }
  for (const [node, nbs] of adj.entries()) {
    if (node !== 0 && node !== 9 && nbs.length !== 2) {
      return { valid: false, reason: 'Eliminate branches or loops — select one simple path from SRC to DST.' };
    }
  }
  // Walk from 0 to 9 to verify connectedness
  const walked = new Set([0]);
  let cur = 0, prev = -1;
  while (cur !== 9) {
    const next = (adj.get(cur) || []).find((x) => x !== prev);
    if (next === undefined || walked.has(next)) {
      return { valid: false, reason: 'Path disconnected before reaching DST.' };
    }
    walked.add(next);
    prev = cur;
    cur = next;
  }
  if (walked.size !== adj.size) {
    return { valid: false, reason: 'Remove disconnected extra edges outside the SRC→DST path.' };
  }
  if (minEdgeBw < puzzle.minBw) {
    return { valid: false, reason: `Bandwidth SLA violated (${minEdgeBw} Gbps < ${puzzle.minBw} Gbps minimum).` };
  }
  if (totalLat > puzzle.optimalLatency) {
    return { valid: false, reason: `Suboptimal latency (${totalLat} ms). A faster SLA-compliant route exists.` };
  }
  return { valid: true, totalLat, minEdgeBw };
}

// ============================================================================
// NODE 5 HELPER: 2nd-Order Finite-Difference + Bit-Reversed Wire Tunnel Cipher
//   mask[i] = (k0 + i * k1 + ((i * (i - 1)) >> 1) * k2) & 0xFF
//   C[i]    = bitReverse8(P[i]) ^ mask[i]
// ============================================================================
export function tunnelMaskByte(i, params) {
  const tri = (i * (i - 1)) / 2;
  return (params.k0 + i * params.k1 + tri * params.k2) & 0xff;
}

export function encapsulateTunnelStream(plainBuf, params) {
  const out = Buffer.alloc(plainBuf.length);
  for (let i = 0; i < plainBuf.length; i++) {
    out[i] = (bitReverse8(plainBuf[i]) ^ tunnelMaskByte(i, params)) & 0xff;
  }
  return out;
}

export function decapsulateTunnelStream(cipherBuf, params) {
  const out = Buffer.alloc(cipherBuf.length);
  for (let i = 0; i < cipherBuf.length; i++) {
    out[i] = bitReverse8((cipherBuf[i] ^ tunnelMaskByte(i, params)) & 0xff);
  }
  return out;
}

// ============================================================================
// NODE 6 HELPER: 4-Ring Nested Concentric Optical Waveguide Labyrinth (12 sectors/ring)
// Each ring r in 0..3 has 12 local sectors (0..11) divided into 3 isolated chambers:
//   - Chamber A (clean, shift +dA): outerOpen at aIn, innerOpen at (aIn + dA) % 12
//   - Chamber B (clean, shift +dB): outerOpen at bIn, innerOpen at (bIn + dB) % 12
//   - Chamber T (trap):             outerOpen at tIn, trap = true!
// Rotating ring r by angle[r] maps local sector L -> world sector (L + angle[r]) % 12.
// Core has 4 distinct terminals: T0 (sector 0), T1 (sector 3), T2 (sector 6), T3 (sector 9).
// ============================================================================
export function buildWaveguideLabyrinth(teamId) {
  const rng = makeRng(teamId, 'node6-waveguide');

  // Target core terminal among T0(0), T1(3), T2(6), T3(9)
  const targetTerminalIdx = rng.nextInt(0, 3);
  const targetCoreSector = targetTerminalIdx * 3; // 0, 3, 6, or 9

  // Build 4 rings; each ring has:
  //   Chamber A: sectors [0..3] (length 4: aIn=0, aOut=2 -> shift +2)
  //   Chamber B: sectors [4..7] (length 4: bIn=4, bOut=7 -> shift +3)
  //   Chamber T: sectors [8..11] (length 4: trap chamber with outerOpen at 9 and trap at 10)
  // Wait: rotate each ring's internal layout by a random base orientation AND choose valid shifts so
  // Chamber A (+2 or +3) and Chamber B (+1 or -2) can cleanly sum to targetCoreSector!
  const shifts = [
    [2, 3],
    [3, 1],
    [2, 3],
    [1, 2],
  ];
  // Check sums: with 4 rings each offering shifts A or B, we can ALWAYS hit any world sector in {0, 3, 6, 9}
  // simply by choosing which chamber (0 or 1) each ring uses, OR choosing ring 3's Chamber A shift directly!
  // Let's make sure the target solution uses Chamber A on rings 0..2 (shifts +2, +3, +2 = +7) and
  // sets Ring 3's Chamber A shift = (targetCoreSector - 7 + 12) % 12 (Wait: 0->5, 3->8, 6->11, 9->2 — all clean inside 0..11!
  // Even cleaner: keep every chamber compact 3..4 sectors wide by setting Ring 0..3 Chamber A shifts in {1, 2, 3} summing to targetCoreSector mod 12!)
  const ringShiftsA = {
    0: [3, 3, 3, 3], // sum = 12 === 0 (mod 12)
    3: [1, 1, 0, 1], // wait: use non-zero shifts! 3+3+3+6? No, 15 === 3 (mod 12) -> [4, 4, 4, 3]? Let's use shifts in {1,2,3}:
    // Wait: sum of 4 numbers in {1,2,3} covers [4..12]:
    //   0 (mod 12) = 12 = 3+3+3+3
    //   6 (mod 12) = 6  = 1+2+1+2
    //   9 (mod 12) = 9  = 2+2+2+3
    //   3 (mod 12) = 3  -> use one negative (-1) or 15 = 4+4+4+3? Wait: negative (-2 = CCW 2 sectors!) is super natural on a circle!
    //   Let's check: 3 = 1+1+1+0 or (-1)+2+1+1 = 3! Even simpler: [2, 2, 2, -3] -> wait, -3 is CCW 3 sectors!
  };
  const targetShiftCombos = {
    0: [3, 3, 3, 3],   // sum = 12 === 0 (mod 12)
    3: [-2, 2, 2, 1],  // sum = 3
    6: [2, 1, 2, 1],   // sum = 6
    9: [2, 3, 2, 2],   // sum = 9
  };
  const chosenA = rng.shuffle(targetShiftCombos[targetCoreSector]);

  // Build each ring's 12 sectors cleanly from chosenA[r]
  const rings = [];
  const solutionAngles = [];
  let worldEntry = 0; // Ingress enters Ring 0 at world sector 0

  for (let r = 0; r < 4; r++) {
    const sA = chosenA[r]; // e.g. +2 or -2 (clean arc of |sA|+1 <= 4 sectors!)
    // Place Chamber A starting at local sector baseA (random 0..11)
    const baseA = rng.nextInt(0, 11);
    const sectors = Array.from({ length: 12 }, () => ({
      wallCW: false,
      outerOpen: false,
      innerOpen: false,
      trap: false,
    }));

    // Chamber A occupies 4 consecutive local sectors containing inA and outA
    const stepDir = sA >= 0 ? 1 : -1;
    const lenA = Math.abs(sA); // 1..3
    const inA = baseA;
    const outA = ((inA + sA) % 12 + 12) % 12;
    const chamASet = new Set();
    for (let k = 0; k <= lenA; k++) {
      chamASet.add(((inA + k * stepDir) % 12 + 12) % 12);
    }
    sectors[inA].outerOpen = true;
    sectors[outA].innerOpen = true;

    // Chamber B (alternate clean detour shifting by a different offset so puzzle isn't trivial!)
    // Place cleanly outside chamASet (4 sectors after Chamber A)
    const startB = (baseA + (stepDir > 0 ? lenA + 1 : 1)) % 12;
    const inB = startB;
    const outB = (startB + 2) % 12;
    const chamBSet = new Set([startB, (startB + 1) % 12, (startB + 2) % 12]);
    sectors[inB].outerOpen = true;
    sectors[outB].innerOpen = true;

    // Remaining sectors form Chamber T (crimson trap chamber!)
    const chamTList = [];
    for (let s = 0; s < 12; s++) {
      if (!chamASet.has(s) && !chamBSet.has(s)) chamTList.push(s);
    }
    if (chamTList.length >= 2) {
      sectors[chamTList[0]].outerOpen = true;
      sectors[chamTList[1]].trap = true;
    }

    // Erect radial baffle walls between distinct chambers (A, B, T)
    const chamberOf = (s) => (chamASet.has(s) ? 'A' : chamBSet.has(s) ? 'B' : 'T');
    for (let s = 0; s < 12; s++) {
      if (chamberOf(s) !== chamberOf((s + 1) % 12)) {
        sectors[s].wallCW = true;
      }
    }

    // Solution angle aligns local inA with current worldEntry: (inA + angle) % 12 == worldEntry
    const solAngle = ((worldEntry - inA) % 12 + 12) % 12;
    solutionAngles.push(solAngle);
    worldEntry = (outA + solAngle) % 12;

    rings.push({
      index: r,
      sectors,
      initAngle: (solAngle + rng.nextInt(2, 10)) % 12,
    });
  }

  return {
    ingressSector: 0,
    terminals: [
      { id: 'T0', sector: 0 },
      { id: 'T1', sector: 3 },
      { id: 'T2', sector: 6 },
      { id: 'T3', sector: 9 },
    ],
    targetTerminalId: `T${targetTerminalIdx}`,
    targetCoreSector,
    rings,
    solutionAngles,
  };
}

export function traceWaveguideLabyrinth(lab, ringAngles) {
  const angles = [0, 1, 2, 3].map((r) => (((Math.round(Number(ringAngles[r]) || 0) % 12) + 12) % 12));
  const localOf = (r, worldSec) => (((worldSec - angles[r]) % 12) + 12) % 12;
  const secOf = (r, worldSec) => lab.rings[r].sectors[localOf(r, worldSec)];

  const energized = new Set();
  const queue = [];
  let hitTrap = false;
  const hitTerminals = new Set();

  // Outer ingress enters ring 0 at ingressSector iff ring 0 has outerOpen there
  if (secOf(0, lab.ingressSector).outerOpen) {
    const startKey = `0:${lab.ingressSector}`;
    energized.add(startKey);
    queue.push({ r: 0, w: lab.ingressSector });
  }

  while (queue.length > 0) {
    const { r, w } = queue.shift();
    const curSec = secOf(r, w);
    if (curSec.trap) hitTrap = true;

    // Move CW along ring r (w -> (w+1)%12) if curSec.wallCW is false
    const wCW = (w + 1) % 12;
    if (!curSec.wallCW) {
      const k = `${r}:${wCW}`;
      if (!energized.has(k)) { energized.add(k); queue.push({ r, w: wCW }); }
    }

    // Move CCW along ring r (w -> (w+11)%12) if prevSec.wallCW is false
    const wCCW = (w + 11) % 12;
    if (!secOf(r, wCCW).wallCW) {
      const k = `${r}:${wCCW}`;
      if (!energized.has(k)) { energized.add(k); queue.push({ r, w: wCCW }); }
    }

    // Move radially inward (r -> r+1) or into Core Terminal if r === 3
    if (curSec.innerOpen) {
      if (r < 3) {
        if (secOf(r + 1, w).outerOpen) {
          const k = `${r + 1}:${w}`;
          if (!energized.has(k)) { energized.add(k); queue.push({ r: r + 1, w }); }
        }
      } else {
        const term = lab.terminals.find((t) => t.sector === w);
        if (term) hitTerminals.add(term.id);
      }
    }

    // Move radially outward (r -> r-1)
    if (curSec.outerOpen && r > 0) {
      if (secOf(r - 1, w).innerOpen) {
        const k = `${r - 1}:${w}`;
        if (!energized.has(k)) { energized.add(k); queue.push({ r: r - 1, w }); }
      }
    }
  }

  const solved = !hitTrap && hitTerminals.has(lab.targetTerminalId) && hitTerminals.size === 1;
  return {
    solved,
    hitTrap,
    hitTerminals: Array.from(hitTerminals),
    energized: Array.from(energized),
  };
}

// ============================================================================
// MASTER TEAM SECRETS GENERATOR
// ============================================================================
export function getAetherMeshTeamSecrets(teamId) {
  const rng = makeRng(teamId, 'master-secrets');

  // Node 1: 16-QAM IQ Constellation
  const qamCode = deriveSeed(teamId, 'qam-code').subarray(0, 3).toString('hex').toUpperCase(); // 6 hex chars
  const qamFullHex = `A5${qamCode}`; // 8 nibbles: A5 preamble + 6 hex secret
  const qamRotDeg = rng.nextInt(18, 342);
  const qamDcI = Math.round((rng.nextFloat() * 1.6 - 0.8) * 100) / 100;
  const qamDcQ = Math.round((rng.nextFloat() * 1.6 - 0.8) * 100) / 100;

  // Node 2: 5-Element Phased-Array Radar Beamforming Tank
  const beamCode = randomSafeCode(rng, 4);
  const targetAzDeg = rng.pick([
    rng.nextInt(-46, -16),
    rng.nextInt(16, 46),
  ]);
  const targetPhaseDeg = Math.round(180 * Math.sin((targetAzDeg * Math.PI) / 180));
  const beamSeedHex = deriveSeed(teamId, 'beam-mask-seed').subarray(0, 4).toString('hex');

  // Node 3: Weighted Mesh SLA Router
  const mesh = buildMeshRoutingPuzzle(teamId);
  const meshTag = `SLA-${mesh.optimalLatency}MS`;

  // Node 4: Dual-Frame Blink-Comparator Starfield
  const blinkCode = randomSafeCode(rng, 4);
  const blinkShiftX = rng.pick([-5, -4, -3, -2, 2, 3, 4, 5]);
  const blinkShiftY = rng.pick([-4, -3, -2, 2, 3, 4]);

  // Node 5: Unlabeled 2nd-Order Bit-Reversed Wire Tunnel
  const tunnelKey = deriveSeed(teamId, 'tunnel-key').subarray(0, 4).toString('hex');
  const tunnelParams = {
    k0: rng.nextInt(0x13, 0xec),
    k1: rng.nextInt(0x09, 0x7b),
    k2: rng.nextInt(0x05, 0x3d),
  };

  // Node 6: 4-Ring Nested Concentric Waveguide Labyrinth
  const waveguide = buildWaveguideLabyrinth(teamId);

  return {
    qamCode,
    qamFullHex,
    qamRotDeg,
    qamDcI,
    qamDcQ,
    beamCode,
    targetAzDeg,
    targetPhaseDeg,
    beamSeedHex,
    mesh,
    meshTag,
    blinkCode,
    blinkShiftX,
    blinkShiftY,
    tunnelKey,
    tunnelParams,
    waveguide,
  };
}

// ============================================================================
// NODE 1 ARTIFACT: Impaired 16-QAM IQ Sample Burst (Zero Plaintext!)
// Sends 8 symbol frames (first 2 = A5 preamble, next 6 = qamCode) + 192 background lattice cluster dots
// rotated by qamRotDeg and shifted by (qamDcI, qamDcQ).
// ============================================================================
export function buildQamSamples(teamId) {
  const sec = getAetherMeshTeamSecrets(teamId);
  const rng = makeRng(teamId, 'node1-qam');

  const rad = (sec.qamRotDeg * Math.PI) / 180;
  const cosR = Math.cos(rad);
  const sinR = Math.sin(rad);

  function impair(i0, q0, jitter = 0.14) {
    const ni = i0 + (rng.nextFloat() * 2 - 1) * jitter;
    const nq = q0 + (rng.nextFloat() * 2 - 1) * jitter;
    const ri = ni * cosR - nq * sinR + sec.qamDcI;
    const rq = ni * sinR + nq * cosR + sec.qamDcQ;
    return [Math.round(ri * 1000) / 1000, Math.round(rq * 1000) / 1000];
  }

  // Dense 16-cluster carrier constellation cloud (12 noisy samples per symbol = 192 background dots)
  const cloud = [];
  for (let sym = 0; sym < 16; sym++) {
    const [i0, q0] = qamSymbolToIQ(sym);
    for (let k = 0; k < 12; k++) cloud.push(impair(i0, q0, 0.16));
  }

  // The 8 ordered frame symbols (A, 5, + 6 secret hex nibbles)
  const frameSamples = sec.qamFullHex.split('').map((hexChar) => {
    const sym = parseInt(hexChar, 16);
    const [i0, q0] = qamSymbolToIQ(sym);
    return impair(i0, q0, 0.08);
  });

  return {
    cloud: rng.shuffle(cloud),
    frameSamples,
  };
}

// ============================================================================
// NODE 2 ARTIFACT: Phased-Array Radar Beamforming Payload (Zero Plaintext!)
// ============================================================================
export function buildBeamformPayload(teamId) {
  const sec = getAetherMeshTeamSecrets(teamId);
  const W = 92;
  const H = 32;
  const bmp = renderTextBitmap(sec.beamCode, W, H, 2, 2, 4);
  const packed = packBits(bmp);
  let s = parseInt(sec.beamSeedHex, 16) >>> 0;
  const masked = Buffer.alloc(packed.length);
  for (let i = 0; i < packed.length; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    masked[i] = packed[i] ^ ((s >>> 24) & 0xff);
  }

  return {
    targetAzDeg: sec.targetAzDeg,
    apertureWidth: W,
    apertureHeight: H,
    seedHex: sec.beamSeedHex,
    bitsB64: masked.toString('base64'),
  };
}

// ============================================================================
// NODE 4 ARTIFACT: Dual-Frame Micro-Jitter Blink-Comparator (Zero Plaintext!)
// ============================================================================
export function buildBlinkFrames(teamId) {
  const sec = getAetherMeshTeamSecrets(teamId);
  const rng = makeRng(teamId, 'node4-blink');
  const W = 104;
  const H = 40;

  const mask = renderTextBitmap(sec.blinkCode, W, H, 2, 2, 5);
  const frameA = new Uint8Array(W * H);
  const frameB = new Uint8Array(W * H);

  for (let i = 0; i < W * H; i++) {
    frameA[i] = rng.nextU32() & 1;
    frameB[i] = rng.nextU32() & 1;
  }

  // When Frame B is shifted by (+blinkShiftX, +blinkShiftY) over Frame A:
  //   frameB[y - shiftY][x - shiftX] == frameA[y][x] ^ mask[y][x]
  // So outside mask -> identical frozen starfield; inside mask -> inverted blinking characters!
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const bx = x - sec.blinkShiftX;
      const by = y - sec.blinkShiftY;
      if (bx >= 0 && bx < W && by >= 0 && by < H) {
        frameB[by * W + bx] = frameA[y * W + x] ^ mask[y * W + x];
      }
    }
  }

  return {
    width: W,
    height: H,
    frameAB64: packBits(frameA).toString('base64'),
    frameBB64: packBits(frameB).toString('base64'),
  };
}

// ============================================================================
// NODE 5 ARTIFACT: Unlabeled Wire-Tunnel Capture (mesh_tunnel.pkt, 144 bytes)
// ============================================================================
export function buildTunnelPlaintext(teamId) {
  const sec = getAetherMeshTeamSecrets(teamId);
  const lines = [
    'AETHER-MESH // WIRE TUNNEL CAPTURE',
    `TUNNEL_KEY=${sec.tunnelKey}`,
    `CORE_TARGET=${sec.waveguide.targetTerminalId}`,
    `CORE_SECTOR=${sec.waveguide.targetCoreSector}`,
    'END_TUNNEL',
  ].join('\n') + '\n';

  const raw = Buffer.from(lines, 'ascii');
  const len = Math.max(144, raw.length);
  const padded = Buffer.alloc(len, 0x20);
  raw.copy(padded, 0);
  padded[len - 1] = 0x0a;
  return padded;
}

export function buildTunnelPacketBin(teamId) {
  const sec = getAetherMeshTeamSecrets(teamId);
  return encapsulateTunnelStream(buildTunnelPlaintext(teamId), sec.tunnelParams);
}
