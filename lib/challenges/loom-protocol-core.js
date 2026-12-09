/**
 * CyberFest 2027 CTF — Challenge 13: Loom Protocol (Core Engine)
 *
 * Pure Web-Protocol Logic / Flow Routing / Optical Scanimation / Lissajous Physics /
 * Affine Wireframe Serialization / 5-Ring Non-ASCII Mechanical Cryptex.
 * 100% deterministic per teamId via HMAC-SHA256(FLAG_PEPPER).
 *
 * Nodes:
 *   1. ingress   — 5x5 Fiber-Optic Flow Conduit Switchboard (3 required checksum repeaters + firewalls)
 *   2. moire     — Optical Barrier-Grid Scanimation Decoder (variable slit pitch 3..5 + phase alignment)
 *   3. headers   — Zero-Trust Edge Policy Sandbox (coupled header pairs + 4-bit trace Hamming oracle)
 *   4. waveform  — Dual-Oscillator CRT Lissajous Phase-Lock Scope (raw [x,y] trace, zero params leaked)
 *   5. wireframe — Unlabeled 16-bit Affine Little-Endian Config (loom_edge.cfg + live serializer port)
 *   6. cryptex   — 5-Ring Non-ASCII Geometric Mechanical Cryptex (zero timer, notch + signed step detents)
 */
import crypto from 'node:crypto';

export const CHALLENGE_SLUG = 'loom-protocol';
export const FLAG_BODY_PREFIX = 'loom_protocol';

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
// NODE 1: 5x5 Fiber-Optic Flow Conduit Switchboard
// Tile port masks (bits: 1=North, 2=East, 4=South, 8=West)
// Base types at rot=0:
//   'I' (straight): N+S (1|4 = 5)
//   'L' (elbow):    N+E (1|2 = 3)
//   'T' (tee):      N+E+S (1|2|4 = 7)
//   'X' (block):    0 (firewall obsidian block)
// ============================================================================
const BASE_MASK = { I: 5, L: 3, T: 7, X: 0 };

export function rotatedPortMask(type, rot) {
  let m = BASE_MASK[type] || 0;
  const r = ((rot % 4) + 4) % 4;
  for (let i = 0; i < r; i++) {
    // Rotate 90 deg CW: N(1)->E(2), E(2)->S(4), S(4)->W(8), W(8)->N(1)
    m = ((m << 1) & 0x0f) | ((m & 8) ? 1 : 0);
  }
  return m;
}

// Hand-crafted guaranteed-solvable 5x5 conduit topologies (each path visits IN -> 3 repeaters -> OUT with zero leaks!)
// Every tile on the main path uses exact 'I' or 'L' segments; off-path tiles are decoy conduits + 3 firewall 'X' blocks.
const CONDUIT_PATHS = [
  // Path 0: (1,0)W->(1,1)->(0,1)->(0,2)->(0,3)->(1,3)->(2,3)->(2,2)->(2,1)->(3,1)->(4,1)->(4,2)->(4,3)->(3,3)->(3,4)E
  {
    inRow: 1,
    outRow: 3,
    path: [
      [1, 0], [1, 1], [0, 1], [0, 2], [0, 3], [1, 3],
      [2, 3], [2, 2], [2, 1], [3, 1], [4, 1], [4, 2],
      [4, 3], [3, 3], [3, 4],
    ],
    repeaters: [[0, 2], [2, 2], [4, 2]],
    blocks: [[0, 0], [1, 4], [4, 4]],
  },
  // Path 1: (0,0)W->(0,1)->(1,1)->(2,1)->(2,0)->(3,0)->(4,0)->(4,1)->(4,2)->(3,2)->(2,2)->(1,2)->(1,3)->(1,4)->(2,4)E
  {
    inRow: 0,
    outRow: 2,
    path: [
      [0, 0], [0, 1], [1, 1], [2, 1], [2, 0], [3, 0],
      [4, 0], [4, 1], [4, 2], [3, 2], [2, 2], [1, 2],
      [1, 3], [1, 4], [2, 4],
    ],
    repeaters: [[2, 1], [4, 1], [1, 3]],
    blocks: [[0, 3], [3, 4], [4, 4]],
  },
  // Path 2: (2,0)W->(2,1)->(1,1)->(0,1)->(0,2)->(1,2)->(2,2)->(3,2)->(4,2)->(4,3)->(3,3)->(2,3)->(1,3)->(1,4)E
  {
    inRow: 2,
    outRow: 1,
    path: [
      [2, 0], [2, 1], [1, 1], [0, 1], [0, 2], [1, 2],
      [2, 2], [3, 2], [4, 2], [4, 3], [3, 3], [2, 3],
      [1, 3], [1, 4],
    ],
    repeaters: [[0, 2], [3, 2], [2, 3]],
    blocks: [[0, 0], [4, 0], [3, 4]],
  },
  // Path 3: (3,0)W->(3,1)->(2,1)->(1,1)->(1,2)->(0,2)->(0,3)->(0,4)->(1,4)->(2,4)->(2,3)->(3,3)->(4,3)->(4,4)E
  {
    inRow: 3,
    outRow: 4,
    path: [
      [3, 0], [3, 1], [2, 1], [1, 1], [1, 2], [0, 2],
      [0, 3], [0, 4], [1, 4], [2, 4], [2, 3], [3, 3],
      [4, 3], [4, 4],
    ],
    repeaters: [[1, 1], [0, 3], [3, 3]],
    blocks: [[0, 0], [4, 1], [2, 2]],
  },
];

function dirBit(r1, c1, r2, c2) {
  if (r2 === r1 - 1 && c2 === c1) return 1; // N
  if (r2 === r1 && c2 === c1 + 1) return 2; // E
  if (r2 === r1 + 1 && c2 === c1) return 4; // S
  if (r2 === r1 && c2 === c1 - 1) return 8; // W
  return 0;
}

function maskToTypeAndRot(mask) {
  for (const type of ['I', 'L']) {
    for (let rot = 0; rot < 4; rot++) {
      if (rotatedPortMask(type, rot) === mask) return { type, rot };
    }
  }
  return { type: 'I', rot: 0 };
}

export function buildConduitSwitchboard(teamId) {
  const rng = makeRng(teamId, 'node1-conduit');
  const tpl = CONDUIT_PATHS[rng.nextU32() % CONDUIT_PATHS.length];
  const flipV = rng.nextInt(0, 1) === 1;

  const mapR = (r) => (flipV ? 4 - r : r);
  const inRow = mapR(tpl.inRow);
  const outRow = mapR(tpl.outRow);
  const path = tpl.path.map(([r, c]) => [mapR(r), c]);
  const repeaters = tpl.repeaters.map(([r, c]) => ({ r: mapR(r), c }));
  const blockSet = new Set(tpl.blocks.map(([r, c]) => `${mapR(r)},${c}`));

  const tiles = Array.from({ length: 25 }, () => ({ type: 'L', solRot: 0 }));

  // Fill decoy tiles first
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 5; c++) {
      if (blockSet.has(`${r},${c}`)) {
        tiles[r * 5 + c] = { type: 'X', solRot: 0 };
      } else {
        tiles[r * 5 + c] = { type: rng.pick(['I', 'L', 'T']), solRot: rng.nextInt(0, 3) };
      }
    }
  }

  // Carve exact path tiles
  for (let i = 0; i < path.length; i++) {
    const [r, c] = path[i];
    const bPrev = i === 0 ? 8 : dirBit(r, c, path[i - 1][0], path[i - 1][1]);
    const bNext = i === path.length - 1 ? 2 : dirBit(r, c, path[i + 1][0], path[i + 1][1]);
    const { type, rot } = maskToTypeAndRot(bPrev | bNext);
    tiles[r * 5 + c] = { type, solRot: rot };
  }

  const solutionRotations = tiles.map((t) => t.solRot);
  // Scramble every non-block tile by +1..+3 turns (straight 'I' always rotated +1 so it breaks!)
  const initialRotations = tiles.map((t) => {
    if (t.type === 'X') return 0;
    if (t.type === 'I') return (t.solRot + 1) % 4;
    return (t.solRot + rng.nextInt(1, 3)) % 4;
  });

  return {
    puzzle: {
      size: 5,
      inRow,
      outRow,
      types: tiles.map((t) => t.type),
      repeaters,
      initialRotations,
    },
    solutionRotations,
  };
}

export function verifyConduitSwitchboard(puzzle, rotations) {
  if (!Array.isArray(rotations) || rotations.length !== 25) {
    return { solved: false, energized: [], reachedOut: false, repeatersHit: 0 };
  }
  const rots = rotations.map((v) => ((Math.round(Number(v) || 0) % 4) + 4) % 4);
  const masks = puzzle.types.map((t, i) => rotatedPortMask(t, rots[i]));

  // Ingress enters (inRow, 0) from West (bit 8)
  const startIdx = puzzle.inRow * 5 + 0;
  if (!(masks[startIdx] & 8)) {
    return { solved: false, energized: [], reachedOut: false, repeatersHit: 0 };
  }

  const visited = new Set([startIdx]);
  const queue = [startIdx];
  const dirs = [
    { bit: 1, opp: 4, dr: -1, dc: 0 },
    { bit: 2, opp: 8, dr: 0, dc: 1 },
    { bit: 4, opp: 1, dr: 1, dc: 0 },
    { bit: 8, opp: 2, dr: 0, dc: -1 },
  ];

  while (queue.length > 0) {
    const idx = queue.shift();
    const r = Math.floor(idx / 5);
    const c = idx % 5;
    const m = masks[idx];
    for (const d of dirs) {
      if (!(m & d.bit)) continue;
      const nr = r + d.dr;
      const nc = c + d.dc;
      if (nr < 0 || nr >= 5 || nc < 0 || nc >= 5) continue;
      const nIdx = nr * 5 + nc;
      if ((masks[nIdx] & d.opp) && !visited.has(nIdx)) {
        visited.add(nIdx);
        queue.push(nIdx);
      }
    }
  }

  const outIdx = puzzle.outRow * 5 + 4;
  const reachedOut = visited.has(outIdx) && Boolean(masks[outIdx] & 2);
  let repeatersHit = 0;
  for (const rep of puzzle.repeaters) {
    if (visited.has(rep.r * 5 + rep.c)) repeatersHit++;
  }

  // Also ensure zero energized tiles have open leaks into a firewall block or off-board (except IN & OUT)
  let cleanCircuit = true;
  for (const idx of visited) {
    const r = Math.floor(idx / 5);
    const c = idx % 5;
    const m = masks[idx];
    for (const d of dirs) {
      if (!(m & d.bit)) continue;
      if (idx === startIdx && d.bit === 8) continue;
      if (idx === outIdx && d.bit === 2) continue;
      const nr = r + d.dr;
      const nc = c + d.dc;
      if (nr < 0 || nr >= 5 || nc < 0 || nc >= 5) {
        cleanCircuit = false;
        break;
      }
      const nIdx = nr * 5 + nc;
      if (!(masks[nIdx] & d.opp)) {
        cleanCircuit = false;
        break;
      }
    }
    if (!cleanCircuit) break;
  }

  const solved = reachedOut && repeatersHit === puzzle.repeaters.length && cleanCircuit;
  return {
    solved,
    energized: Array.from(visited),
    reachedOut,
    repeatersHit,
    cleanCircuit,
  };
}

// ============================================================================
// NODE 3: Zero-Trust Edge Policy Sandbox Constants & Evaluator
// ============================================================================
export const POLICY_OPTIONS = {
  tier: ['EDGE', 'CORE', 'MESH', 'ROOT'],
  region: ['AP-SOUTH', 'EU-WEST', 'US-EAST', 'JP-EAST'],
  proto: ['H2', 'H3', 'QUIC', 'GRPC'],
  cache: ['BYPASS', 'STALE', 'REVALIDATE', 'PIN'],
};

export function evaluatePolicyProbe(targetPolicy, probe) {
  const p1 = (probe.tier === targetPolicy.tier ? 1 : 0) + (probe.region === targetPolicy.region ? 1 : 0);
  const p2 = (probe.proto === targetPolicy.proto ? 1 : 0) + (probe.cache === targetPolicy.cache ? 1 : 0);
  const traceVal = Number(probe.traceMask) & 0x0f;
  let diff = traceVal ^ targetPolicy.traceMask;
  let hamming = 0;
  for (let b = 0; b < 4; b++) if ((diff >>> b) & 1) hamming++;

  const routeStatus = p1 === 2 ? '200 ROUTE_OK' : p1 === 1 ? '307 PARTIAL_MATCH' : '403 DENY';
  const wireStatus = p2 === 2 ? '200 WIRE_OK' : p2 === 1 ? '307 PARTIAL_MATCH' : '403 DENY';
  const traceStatus = hamming === 0 ? '200 TRACE_OK' : `412 DELTA_${hamming}`;
  const allMatch = p1 === 2 && p2 === 2 && hamming === 0;

  return { routeStatus, wireStatus, traceStatus, hamming, allMatch };
}

// ============================================================================
// NODE 5: Unlabeled 16-bit Affine Little-Endian Config Serializer/Deserializer
//   Word w = big-endian uint16 of input (b0 << 8 | b1)
//   outW   = (w * oddMul + addConst) & 0xFFFF
//   Stored little-endian in output buffer: [outW & 0xFF, (outW >>> 8) & 0xFF]
// ============================================================================
export function modInverse65536(a) {
  // Extended Euclid for odd a mod 65536
  let t = 0, newT = 1;
  let r = 65536, newR = a & 0xffff;
  while (newR !== 0) {
    const q = Math.floor(r / newR);
    [t, newT] = [newT, t - q * newT];
    [r, newR] = [newR, r - q * newR];
  }
  if (r !== 1) throw new Error('Multiplier not invertible mod 65536');
  return ((t % 65536) + 65536) % 65536;
}

export function serializeConfigStream(plainBuf, params) {
  const padLen = plainBuf.length % 2;
  const padded = padLen ? Buffer.concat([plainBuf, Buffer.from([0x20])]) : Buffer.from(plainBuf);
  const out = Buffer.alloc(padded.length);
  for (let off = 0; off < padded.length; off += 2) {
    const w = padded.readUInt16BE(off);
    const enc = (Math.imul(w, params.oddMul) + params.addConst) & 0xffff;
    out.writeUInt16LE(enc, off);
  }
  return out;
}

export function deserializeConfigStream(cipherBuf, params) {
  if (cipherBuf.length % 2 !== 0) throw new Error('Cipher length must be even.');
  const invMul = modInverse65536(params.oddMul);
  const out = Buffer.alloc(cipherBuf.length);
  for (let off = 0; off < cipherBuf.length; off += 2) {
    const enc = cipherBuf.readUInt16LE(off);
    const w = Math.imul((enc - params.addConst) & 0xffff, invMul) & 0xffff;
    out.writeUInt16BE(w, off);
  }
  return out;
}

// ============================================================================
// MASTER TEAM SECRETS GENERATOR
// ============================================================================
export function getLoomProtocolTeamSecrets(teamId) {
  const rng = makeRng(teamId, 'master-secrets');

  // Node 1: 5x5 Conduit Switchboard
  const conduit = buildConduitSwitchboard(teamId);
  const conduitTag = `SW-${deriveSeed(teamId, 'conduit-tag').subarray(0, 3).toString('hex').toUpperCase()}`;

  // Node 2: Optical Barrier-Grid Scanimation
  const slitCode = randomSafeCode(rng, 4);
  const slitPitch = rng.pick([3, 4, 5]);
  const slitPhase = rng.nextInt(0, slitPitch - 1);

  // Node 3: Zero-Trust Edge Policy Sandbox
  const policy = {
    tier: rng.pick(POLICY_OPTIONS.tier),
    region: rng.pick(POLICY_OPTIONS.region),
    proto: rng.pick(POLICY_OPTIONS.proto),
    cache: rng.pick(POLICY_OPTIONS.cache),
    traceMask: rng.nextInt(1, 14),
  };
  const policyToken = deriveSeed(teamId, 'policy-token').subarray(0, 4).toString('hex');

  // Node 4: Dual-Oscillator CRT Lissajous Phase-Lock Scope
  const ratioPairs = [
    [2, 3], [3, 2], [3, 4], [4, 3], [3, 5], [5, 3], [4, 5], [5, 4],
  ];
  const [fX, fY] = rng.pick(ratioPairs);
  const phaseDeg = rng.pick([20, 30, 45, 60, 75, 90, 120, 135]);
  const lissajousTag = `PLL-${fX}X${fY}-${phaseDeg}`;

  // Node 5: Unlabeled 16-bit Affine Little-Endian Config (loom_edge.cfg)
  const configToken = deriveSeed(teamId, 'config-token').subarray(0, 4).toString('hex');
  const oddMul = (rng.nextInt(1500, 31000) * 2 + 1) & 0xffff;
  const addConst = rng.nextInt(0x1111, 0xeeef);
  const affineParams = { oddMul, addConst };

  // Node 6: 5-Ring Non-ASCII Mechanical Cryptex (8 facets per ring: indices 0..7)
  // Each ring has a unique permuted sequence of the 8 geometric glyph IDs [0..7],
  // an engraved brass notch at one facet index `notchPos`, a signed step offset `step` (-3..-1 or +1..+3),
  // and a scrambled starting position `initPos`.
  const stepChoices = [-3, -2, -1, 1, 2, 3];
  const rings = Array.from({ length: 5 }, () => {
    const glyphOrder = rng.shuffle([0, 1, 2, 3, 4, 5, 6, 7]);
    const notchPos = rng.nextInt(0, 7);
    const step = rng.pick(stepChoices);
    const targetPos = ((notchPos + step) % 8 + 8) % 8;
    // Start away from BOTH notchPos and targetPos so player must rotate to discover notch!
    let initPos = (notchPos + rng.nextInt(2, 6)) % 8;
    if (initPos === targetPos) initPos = (initPos + 1) % 8;
    return {
      glyphOrder,
      notchPos,
      step,
      targetPos,
      targetGlyph: glyphOrder[targetPos],
      initPos,
    };
  });

  return {
    conduit,
    conduitTag,
    slitCode,
    slitPitch,
    slitPhase,
    policy,
    policyToken,
    lissajous: { fX, fY, phaseDeg },
    lissajousTag,
    configToken,
    affineParams,
    rings,
  };
}

// ============================================================================
// NODE 2 ARTIFACT: Interlaced Barrier-Grid Scanimation Bitmap (Zero Plaintext!)
// ============================================================================
export function buildScanimationPlate(teamId) {
  const sec = getLoomProtocolTeamSecrets(teamId);
  const rng = makeRng(teamId, 'node2-scanimation');

  const pitch = sec.slitPitch;
  // Logical bitmap width = 60 cols (scaled cleanly by pitch into interlaced strip image!)
  // At x = k * pitch + slitPhase: pixel equals true target bitmap at logical col k!
  // At all other phases (x % pitch !== slitPhase): pixels belong to independent decoy codes so raw image is pure zebra clutter!
  const logW = 58;
  const H = 36;
  const W = logW * pitch;

  const targetBmp = renderTextBitmap(sec.slitCode, logW, H, 2, 3, 4);
  const decoyBmps = Array.from({ length: pitch }, () =>
    renderTextBitmap(randomSafeCode(rng, 4), logW, H, 2, 3, 4)
  );

  const interlaced = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const ph = x % pitch;
      const lx = Math.floor(x / pitch);
      if (ph === sec.slitPhase) {
        interlaced[y * W + x] = targetBmp[y * logW + lx];
      } else {
        // Dense decoy stripes + high-frequency clutter on non-target phases
        const dec = decoyBmps[ph][y * logW + lx];
        const clutter = (rng.nextU32() % 100) < 28 ? 1 : 0;
        interlaced[y * W + x] = dec ^ clutter;
      }
    }
  }

  return {
    width: W,
    height: H,
    bitsB64: packBits(interlaced).toString('base64'),
  };
}

// ============================================================================
// NODE 4 ARTIFACT: Reference Lissajous Trace (Zero Frequency/Phase Numbers!)
// ============================================================================
export function buildLissajousReference(teamId) {
  const sec = getLoomProtocolTeamSecrets(teamId);
  const { fX, fY, phaseDeg } = sec.lissajous;
  const phi = (phaseDeg * Math.PI) / 180;
  const N = 240;
  const trace = [];
  for (let i = 0; i < N; i++) {
    const t = (i / N) * Math.PI * 2;
    const x = Math.sin(fX * t);
    const y = Math.sin(fY * t + phi);
    trace.push([Math.round(x * 10000) / 10000, Math.round(y * 10000) / 10000]);
  }
  return { trace };
}

// ============================================================================
// NODE 5 ARTIFACT: Unlabeled loom_edge.cfg (128 bytes Affine Little-Endian)
// ============================================================================
export function buildEdgeConfigPlaintext(teamId) {
  const sec = getLoomProtocolTeamSecrets(teamId);
  const fmtStep = (n) => (n >= 0 ? `+${n}` : `${n}`);
  const stepStr = sec.rings.map((r, i) => `R${i + 1}:${fmtStep(r.step)}`).join(',');
  const lines = [
    'LOOM-EDGE-CFG/3.1',
    `CONFIG_TOKEN=${sec.configToken}`,
    `CRYPTEX_STEPS=${stepStr}`,
    'NOTCH_ORIGIN=DIAMOND',
    'END_CFG',
  ].join('\n') + '\n';

  const raw = Buffer.from(lines, 'ascii');
  const len = Math.max(128, Math.ceil(raw.length / 2) * 2);
  const padded = Buffer.alloc(len, 0x20);
  raw.copy(padded, 0);
  padded[len - 1] = 0x0a;
  return padded;
}

export function buildEdgeConfigBin(teamId) {
  const sec = getLoomProtocolTeamSecrets(teamId);
  return serializeConfigStream(buildEdgeConfigPlaintext(teamId), sec.affineParams);
}

// ============================================================================
// NODE 6 ARTIFACT: 5-Ring Non-ASCII Mechanical Cryptex (Zero Target Leaked!)
// ============================================================================
export function buildCryptexRingsPayload(teamId) {
  const sec = getLoomProtocolTeamSecrets(teamId);
  return {
    rings: sec.rings.map((r, idx) => ({
      index: idx,
      glyphOrder: r.glyphOrder,
      notchPos: r.notchPos,
      initPos: r.initPos,
    })),
  };
}
