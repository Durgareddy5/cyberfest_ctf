/**
 * CyberFest 2027 CTF — Challenge 02: Phantom Mesh (Network Security · Medium · 500 pts)
 *
 * Pure Network Protocol Engineering, Timing Side-Channel DSP, Authentic Binary .pcap Synthesis,
 * Affine Linear Recurrence Cryptanalysis (mod 2^32 - 5), & Hop-Constrained BGP Shortest Path DP.
 *
 * 100% deterministic & stateless per teamId via HMAC-SHA256(FLAG_PEPPER).
 */
import crypto from 'node:crypto';

export const REC_PRIME = 4294967291n; // Largest 32-bit prime (2^32 - 5)

class DeterministicPrng {
  constructor(seedHex) {
    this.seed = Buffer.from(seedHex, 'hex');
    this.counter = 0;
    this.pool = Buffer.alloc(0);
    this.offset = 0;
  }

  nextBytes(n) {
    const out = Buffer.alloc(n);
    let pos = 0;
    while (pos < n) {
      if (this.offset >= this.pool.length) {
        const ctr = Buffer.alloc(4);
        ctr.writeUInt32BE(this.counter++, 0);
        this.pool = crypto.createHmac('sha256', this.seed).update(ctr).digest();
        this.offset = 0;
      }
      const take = Math.min(n - pos, this.pool.length - this.offset);
      this.pool.copy(out, pos, this.offset, this.offset + take);
      pos += take;
      this.offset += take;
    }
    return out;
  }

  nextUInt32() {
    return this.nextBytes(4).readUInt32BE(0);
  }

  nextInt(min, maxInclusive) {
    return min + (this.nextUInt32() % (maxInclusive - min + 1));
  }

  shuffle(arr) {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = this.nextUInt32() % (i + 1);
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }
}

export function modRec(x) {
  const r = BigInt(x) % REC_PRIME;
  return r < 0n ? r + REC_PRIME : r;
}

/* ============================================================================
 * NODE 1: Interactive 6x6 Optical Crossbar Switch Matrix
 *
 * Guarantees a valid solvable 6x6 non-overlapping dual-signal puzzle per team
 * by generating a clean path layout first, placing obstacles off-path, and
 * scrambling tile orientations so the player routes Signal A & Signal B cleanly
 * through all 3 checkpoints!
 *
 * Tile types:
 *  0 = Empty / Blocked ('#')
 *  1 = Straight ('I'): rot 0 = N-S, rot 1 = E-W
 *  2 = Corner ('L'):   rot 0 = N-E, rot 1 = E-S, rot 2 = S-W, rot 3 = W-N
 *  3 = Cross ('+'):    connects N-S and E-W independently (bridge!)
 * ========================================================================== */
const DIR = { N: 0, E: 1, S: 2, W: 3 };
const DR = [-1, 0, 1, 0];
const DC = [0, 1, 0, -1];
const OPP = [2, 3, 0, 1];

export function tileExit(type, rot, entryDir) {
  const r = ((rot % 4) + 4) % 4;
  if (type === 1) {
    // Straight: rot even => N<->S, rot odd => E<->W
    if (r % 2 === 0) return entryDir === DIR.N ? DIR.S : entryDir === DIR.S ? DIR.N : -1;
    return entryDir === DIR.E ? DIR.W : entryDir === DIR.W ? DIR.E : -1;
  }
  if (type === 2) {
    // Corner: connects r and (r+1)%4
    const a = r;
    const b = (r + 1) % 4;
    if (entryDir === a) return b;
    if (entryDir === b) return a;
    return -1;
  }
  if (type === 3) {
    // Bridge cross: passes straight through without mixing signals
    return OPP[entryDir];
  }
  return -1;
}

function buildSwitchboardPuzzle(prng) {
  // Deterministic 6x6 puzzle templates (guaranteed dual non-blocking solution using 1 bridge)
  // Path A: (0,0) enters from W -> exits (5,5) to E
  // Path B: (5,0) enters from W -> exits (0,5) to E
  const templates = [
    {
      pathA: [[0,0],[0,1],[1,1],[2,1],[2,2],[2,3],[3,3],[4,3],[4,4],[5,4],[5,5]],
      pathB: [[5,0],[5,1],[4,1],[4,2],[3,2],[2,2],[1,2],[1,3],[1,4],[0,4],[0,5]],
      checkpoints: [[1,1],[2,3],[1,4]],
    },
    {
      pathA: [[0,0],[1,0],[1,1],[1,2],[2,2],[3,2],[3,3],[3,4],[4,4],[5,4],[5,5]],
      pathB: [[5,0],[4,0],[4,1],[3,1],[3,2],[2,2],[2,3],[2,4],[1,4],[1,5],[0,5]],
      checkpoints: [[1,1],[3,4],[2,3]],
    },
    {
      pathA: [[0,0],[0,1],[0,2],[1,2],[2,2],[2,3],[2,4],[3,4],[4,4],[4,5],[5,5]],
      pathB: [[5,0],[5,1],[4,1],[3,1],[3,2],[3,3],[2,3],[1,3],[1,4],[0,4],[0,5]],
      checkpoints: [[0,2],[3,4],[3,2]],
    },
  ];

  const tpl = templates[prng.nextUInt32() % templates.length];
  const grid = Array.from({ length: 6 }, () =>
    Array.from({ length: 6 }, () => ({ type: 0, solRot: 0, initRot: 0 }))
  );

  // Record which directions each cell needs for Path A and Path B
  const cellPairs = Array.from({ length: 6 }, () => Array.from({ length: 6 }, () => []));

  function markPath(path, startEntry, endExit) {
    for (let i = 0; i < path.length; i++) {
      const [r, c] = path[i];
      const dIn = i === 0 ? startEntry : OPP[dirBetween(path[i - 1], path[i])];
      const dOut = i === path.length - 1 ? endExit : dirBetween(path[i], path[i + 1]);
      cellPairs[r][c].push([dIn, dOut]);
    }
  }

  function dirBetween([r1, c1], [r2, c2]) {
    if (r2 === r1 - 1) return DIR.N;
    if (c2 === c1 + 1) return DIR.E;
    if (r2 === r1 + 1) return DIR.S;
    return DIR.W;
  }

  markPath(tpl.pathA, DIR.W, DIR.E);
  markPath(tpl.pathB, DIR.W, DIR.E);

  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 6; c++) {
      const pairs = cellPairs[r][c];
      if (pairs.length === 2) {
        grid[r][c] = { type: 3, solRot: 0, initRot: 0 };
      } else if (pairs.length === 1) {
        const [a, b] = pairs[0];
        if (OPP[a] === b) {
          const solRot = a === DIR.N || a === DIR.S ? 0 : 1;
          grid[r][c] = { type: 1, solRot, initRot: (solRot + 1 + (prng.nextUInt32() % 2)) % 4 };
        } else {
          // Corner connecting a and b
          let solRot = 0;
          for (let rot = 0; rot < 4; rot++) {
            const x = rot, y = (rot + 1) % 4;
            if ((x === a && y === b) || (x === b && y === a)) {
              solRot = rot;
              break;
            }
          }
          grid[r][c] = { type: 2, solRot, initRot: (solRot + 1 + (prng.nextUInt32() % 3)) % 4 };
        }
      } else {
        // Fill unused cells with either obstacles or decoy rotatable waveguides
        const isWall = prng.nextUInt32() % 3 === 0;
        if (isWall) {
          grid[r][c] = { type: 0, solRot: 0, initRot: 0 };
        } else {
          const t = 1 + (prng.nextUInt32() % 2);
          grid[r][c] = { type: t, solRot: 0, initRot: prng.nextUInt32() % 4 };
        }
      }
    }
  }

  return {
    size: 6,
    sourceA: { r: 0, c: 0, entryDir: DIR.W },
    sinkA: { r: 5, c: 5, exitDir: DIR.E },
    sourceB: { r: 5, c: 0, entryDir: DIR.W },
    sinkB: { r: 0, c: 5, exitDir: DIR.E },
    checkpoints: tpl.checkpoints,
    tiles: grid.map((row) => row.map((cell) => ({ type: cell.type, rot: cell.initRot }))),
    solutionRots: grid.map((row) => row.map((cell) => cell.solRot)),
  };
}

export function traceSwitchSignal(tiles, rots, start, sink) {
  let r = start.r;
  let c = start.c;
  let entryDir = start.entryDir;
  const visited = [];
  const seenStates = new Set();

  for (let steps = 0; steps < 64; steps++) {
    if (r < 0 || r >= 6 || c < 0 || c >= 6) return { ok: false, path: visited };
    const stateKey = `${r},${c},${entryDir}`;
    if (seenStates.has(stateKey)) return { ok: false, path: visited };
    seenStates.add(stateKey);

    const tile = tiles[r][c];
    const outDir = tileExit(tile.type, rots[r][c], entryDir);
    if (outDir === -1) return { ok: false, path: visited };

    visited.push([r, c]);
    if (r === sink.r && c === sink.c && outDir === sink.exitDir) {
      return { ok: true, path: visited };
    }
    r += DR[outDir];
    c += DC[outDir];
    entryDir = OPP[outDir];
  }
  return { ok: false, path: visited };
}

export function verifySwitchboard(puzzle, userRots) {
  if (!Array.isArray(userRots) || userRots.length !== 6) return { ok: false, reason: 'Invalid 6x6 rotation matrix.' };
  for (let r = 0; r < 6; r++) {
    if (!Array.isArray(userRots[r]) || userRots[r].length !== 6) {
      return { ok: false, reason: 'Invalid row in rotation matrix.' };
    }
  }
  const traceA = traceSwitchSignal(puzzle.tiles, userRots, puzzle.sourceA, puzzle.sinkA);
  const traceB = traceSwitchSignal(puzzle.tiles, userRots, puzzle.sourceB, puzzle.sinkB);
  if (!traceA.ok || !traceB.ok) {
    return {
      ok: false,
      reason: `Signal routing incomplete (Channel A: ${traceA.ok ? 'LOCKED' : 'OPEN'}, Channel B: ${traceB.ok ? 'LOCKED' : 'OPEN'}).`,
    };
  }

  // Ensure both paths don't collide on non-bridge tiles
  const setA = new Set(traceA.path.map(([r, c]) => `${r},${c}`));
  for (const [r, c] of traceB.path) {
    if (setA.has(`${r},${c}`) && puzzle.tiles[r][c].type !== 3) {
      return { ok: false, reason: 'Channels collide on a non-bridge tile.' };
    }
  }

  // Ensure all 3 required relay checkpoints are traversed by at least one signal
  const union = new Set([...setA, ...traceB.path.map(([r, c]) => `${r},${c}`)]);
  for (const [cr, cc] of puzzle.checkpoints) {
    if (!union.has(`${cr},${cc}`)) {
      return { ok: false, reason: `Relay checkpoint (${cr},${cc}) is not energized.` };
    }
  }

  return { ok: true, hopsA: traceA.path.length, hopsB: traceB.path.length };
}

/* ============================================================================
 * NODE 4 & 5: Affine Linear Recurrence Keystream + Hop-Constrained BGP Graph
 * ========================================================================== */
export function generateKeystreamWords(init4, coeffs4, offsetD, count) {
  const words = init4.map((x) => modRec(x));
  const [c1, c2, c3, c4] = coeffs4.map(modRec);
  const d = modRec(offsetD);
  while (words.length < count) {
    const n = words.length;
    const next = modRec(
      c1 * words[n - 1] +
        c2 * words[n - 2] +
        c3 * words[n - 3] +
        c4 * words[n - 4] +
        d
    );
    words.push(next);
  }
  return words;
}

export function keystreamWordsToBuffer(words, byteLen) {
  const buf = Buffer.alloc(words.length * 4);
  for (let i = 0; i < words.length; i++) {
    buf.writeUInt32BE(Number(words[i]), i * 4);
  }
  return buf.subarray(0, byteLen);
}

/**
 * Exact Hop-Constrained Minimum-Latency DP on the 14-router directed graph.
 */
export function solveConstrainedRouting(graph) {
  const { nodeCount, src, dst, maxHops, minBandwidth, blacklistedAsns, edges } = graph;
  const banned = new Set(blacklistedAsns);
  const INF = 1e12;

  // dp[h][u] = minimum latency to reach node u using exactly h hops
  const dp = Array.from({ length: maxHops + 1 }, () => Array(nodeCount).fill(INF));
  const parent = Array.from({ length: maxHops + 1 }, () => Array(nodeCount).fill(-1));
  dp[0][src] = 0;

  for (let h = 1; h <= maxHops; h++) {
    for (const e of edges) {
      if (e.bw < minBandwidth) continue;
      if (banned.has(e.asn)) continue;
      if (dp[h - 1][e.from] === INF) continue;
      const cand = dp[h - 1][e.from] + e.latency;
      if (cand < dp[h][e.to]) {
        dp[h][e.to] = cand;
        parent[h][e.to] = e.from;
      }
    }
  }

  let bestLat = INF;
  let bestH = -1;
  for (let h = 1; h <= maxHops; h++) {
    if (dp[h][dst] < bestLat) {
      bestLat = dp[h][dst];
      bestH = h;
    }
  }

  const path = [];
  let cur = dst;
  let ch = bestH;
  while (ch >= 0 && cur !== -1) {
    path.push(cur);
    cur = parent[ch][cur];
    ch -= 1;
  }
  path.reverse();

  return {
    totalLatency: bestLat,
    hops: bestH,
    pathNodes: path.map((id) => `R${String(id).padStart(2, '0')}`),
  };
}

function buildRoutingGraph(prng, verifyTag) {
  const nodeCount = 14;
  const src = 0;
  const dst = 13;
  const maxHops = 5;
  const minBandwidth = 400;
  const blacklistedAsns = [64518, 64523];
  const cleanAsns = [64512, 64513, 64514, 64515, 64516];

  const edges = [];
  const edgeSet = new Set();
  const addEdge = (from, to, latency, bw, asn) => {
    const key = `${from}->${to}`;
    if (edgeSet.has(key)) return;
    edgeSet.add(key);
    edges.push({ from, to, latency, bw, asn });
  };

  // 1. Decoy ultra-fast 7-hop path (violates maxHops = 5 -> traps naive Dijkstra!)
  const longChain = [0, 1, 2, 3, 4, 5, 6, 13];
  for (let i = 0; i < longChain.length - 1; i++) {
    addEdge(longChain[i], longChain[i + 1], 4 + (i % 2), 900, cleanAsns[i % cleanAsns.length]);
  }

  // 2. Decoy ultra-fast 3-hop path via blacklisted ASN (traps players who ignore BGP filter!)
  addEdge(0, 7, 6, 1000, blacklistedAsns[0]);
  addEdge(7, 11, 5, 1000, cleanAsns[0]);
  addEdge(11, 13, 6, 1000, cleanAsns[1]);

  // 3. Decoy low-bandwidth 3-hop path (violates minBandwidth = 400!)
  addEdge(0, 8, 7, 250, cleanAsns[2]);
  addEdge(8, 12, 7, 250, cleanAsns[2]);
  addEdge(12, 13, 7, 900, cleanAsns[2]);

  // 4. Guaranteed unique optimal valid 5-hop path (moderate latency, clean ASN, high BW)
  const optMid = prng.shuffle([2, 4, 6, 8, 9, 10, 11]).slice(0, 4);
  const optPath = [0, ...optMid, 13];
  for (let i = 0; i < optPath.length - 1; i++) {
    addEdge(optPath[i], optPath[i + 1], 14 + prng.nextInt(0, 5), 600 + prng.nextInt(0, 300), cleanAsns[i % cleanAsns.length]);
  }

  // 5. Additional realistic mesh links (higher latency so optimal path stays uniquely clean)
  for (let k = 0; k < 28; k++) {
    const u = prng.nextInt(0, 12);
    const v = prng.nextInt(u + 1, 13);
    const isBadAsn = prng.nextUInt32() % 5 === 0;
    const isLowBw = prng.nextUInt32() % 5 === 0;
    const lat = isBadAsn || isLowBw ? prng.nextInt(6, 14) : prng.nextInt(26, 65);
    const bw = isLowBw ? prng.nextInt(100, 350) : prng.nextInt(450, 1000);
    const asn = isBadAsn ? blacklistedAsns[prng.nextUInt32() % blacklistedAsns.length] : cleanAsns[prng.nextUInt32() % cleanAsns.length];
    addEdge(u, v, lat, bw, asn);
  }

  return {
    verifyTag,
    nodeCount,
    src,
    dst,
    maxHops,
    minBandwidth,
    blacklistedAsns,
    edges,
  };
}

/**
 * Derives all 6 nodes' deterministic secrets & artifacts for a team.
 */
export function getPhantomTeamSecrets(teamId) {
  const pepper = process.env.FLAG_PEPPER || 'cyberfest-2027-dev-pepper-change-me';
  const seedHex = crypto
    .createHmac('sha256', pepper)
    .update(`phantom-mesh:v1:${String(teamId).trim()}`)
    .digest('hex');

  const prng = new DeterministicPrng(seedHex);

  // Node 1: 6x6 switchboard + derived VLAN & UDP destination port
  const switchboard = buildSwitchboardPuzzle(prng);
  const ingressVlan = 100 + (prng.nextUInt32() % 700); // 100..799
  const covertUdpPort = 41000 + (prng.nextUInt32() % 4000); // 41000..44999

  // Node 2: 32-bit timing covert channel sessionNonce
  const sessionNonceBuf = prng.nextBytes(4);
  const sessionNonce = sessionNonceBuf.toString('hex');

  // Node 3 & 4: Affine Linear Recurrence over F_{2^32 - 5}
  const init4 = Array.from({ length: 4 }, () => BigInt(prng.nextInt(100000, 3500000000)));
  const coeffs4 = Array.from({ length: 4 }, () => BigInt(prng.nextInt(17, 999999)));
  const offsetD = BigInt(prng.nextInt(1000, 99999999));
  const blobIv = prng.nextBytes(8).toString('hex');
  const cipherVerifyTag = `PM-${prng.nextBytes(4).toString('hex').toUpperCase()}`;

  // Node 5: Build the 14-router routing graph (this exact JSON gets encrypted into mesh_blob.bin inside the .pcap!)
  const graph = buildRoutingGraph(prng, cipherVerifyTag);
  const routingSolution = solveConstrainedRouting(graph);

  // Serialize plaintext topology payload & encrypt with affine linear recurrence keystream (starting at word index 12!)
  const plainJsonBuf = Buffer.from(
    JSON.stringify({
      verifyTag: graph.verifyTag,
      src: 'R00',
      dst: 'R13',
      edges: graph.edges.map((e) => ({
        from: `R${String(e.from).padStart(2, '0')}`,
        to: `R${String(e.to).padStart(2, '0')}`,
        latency: e.latency,
        bw: e.bw,
        asn: e.asn,
      })),
    }),
    'utf8'
  );
  // Pad cleanly to multiple of 20 bytes so 20 equal UDP fragments reassemble cleanly!
  const fragCount = 20;
  const fragPayloadLen = Math.ceil(plainJsonBuf.length / fragCount);
  const totalPlainLen = fragCount * fragPayloadLen;
  const paddedPlain = Buffer.alloc(totalPlainLen, 0x20); // space padding is valid trailing JSON whitespace!
  plainJsonBuf.copy(paddedPlain, 0);

  const totalWordsNeeded = 12 + Math.ceil(totalPlainLen / 4);
  const allKsWords = generateKeystreamWords(init4, coeffs4, offsetD, totalWordsNeeded);
  const oracleKsWords = allKsWords.slice(0, 12);
  const blobKsBuf = keystreamWordsToBuffer(allKsWords.slice(12), totalPlainLen);

  const encryptedMeshBlob = Buffer.alloc(totalPlainLen);
  for (let i = 0; i < totalPlainLen; i++) {
    encryptedMeshBlob[i] = paddedPlain[i] ^ blobKsBuf[i];
  }
  const meshBlobSha256 = crypto.createHash('sha256').update(encryptedMeshBlob).digest('hex');

  // Node 6: Final Cross-Node HMAC-SHA256 Handshake
  const hsKey = crypto
    .createHash('sha256')
    .update(`PHANTOM:${ingressVlan}:${covertUdpPort}:${sessionNonce}:${blobIv}`)
    .digest();
  const hsMsg = `${coeffs4.map((c) => c.toString(10)).join(',')},${offsetD.toString(10)}|${routingSolution.pathNodes.join('->')}|${routingSolution.totalLatency}`;
  const finalHandshake = crypto.createHmac('sha256', hsKey).update(hsMsg).digest('hex');

  return {
    seedHex,
    switchboard,
    ingressVlan,
    covertUdpPort,
    sessionNonceBuf,
    sessionNonce,
    blobIv,
    init4,
    coeffs4,
    offsetD,
    oracleKsWords,
    cipherVerifyTag,
    encryptedMeshBlob,
    fragCount,
    fragPayloadLen,
    meshBlobSha256,
    graph,
    routingSolution,
    finalHandshake,
  };
}

/* ============================================================================
 * NODE 2: Synthesize 900-Packet Microsecond Timing Capture (Bimodal Jitter Channel)
 * ========================================================================== */
export function buildTimingCapture(teamId) {
  const sec = getPhantomTeamSecrets(teamId);
  const prng = new DeterministicPrng(
    crypto.createHash('sha256').update(`${sec.seedHex}:timing`).digest('hex')
  );

  // 48-bit covert payload: [0xD7 sync (8b)] + [sessionNonce (32b)] + [XOR check (8b)]
  const frame = Buffer.alloc(6);
  frame[0] = 0xd7;
  sec.sessionNonceBuf.copy(frame, 1);
  frame[5] = frame[1] ^ frame[2] ^ frame[3] ^ frame[4] ^ 0x3c;

  const bits = [];
  for (let bi = 0; bi < 6; bi++) {
    for (let k = 7; k >= 0; k--) bits.push((frame[bi] >> k) & 1);
  }

  const decoyVlans = [10, 20, 42, 88, 212, 305, 512, 777].filter((v) => v !== sec.ingressVlan);
  const rows = [];
  let timestampUs = 1_738_146_600_000_000n; // Jan 29 2027 epoch in us
  let bitCursor = 0;
  let prevTargetTs = timestampUs;

  // Emit 780 packets: 49 target-VLAN packets (1 reference + 48 differential timing bits) mixed in noise
  const targetPositions = new Set();
  for (let b = 0; b <= 48; b++) {
    targetPositions.add(12 + b * 15);
  }

  for (let i = 0; i < 780; i++) {
    if (targetPositions.has(i)) {
      if (i === 12) {
        // First reference packet on ingressVlan
        timestampUs += BigInt(prng.nextInt(900, 1400));
        prevTargetTs = timestampUs;
      } else {
        const bit = bits[bitCursor++];
        // Bimodal differential inter-arrival time strictly between consecutive ingressVlan packets:
        // bit 0 => ~14,200 us (±90 us), bit 1 => ~18,600 us (±90 us)
        const desiredDelta = (bit ? 18600 : 14200) + prng.nextInt(-85, 85);
        const targetTs = prevTargetTs + BigInt(desiredDelta);
        timestampUs = targetTs > timestampUs ? targetTs : timestampUs + 100n;
        prevTargetTs = timestampUs;
      }
      rows.push({
        seq: i,
        ts_us: timestampUs.toString(10),
        vlan: sec.ingressVlan,
        src: `10.27.${sec.ingressVlan % 250}.14`,
        len: 64 + (prng.nextUInt32() % 48),
      });
    } else {
      timestampUs += BigInt(prng.nextInt(400, 950));
      const v = decoyVlans[prng.nextUInt32() % decoyVlans.length];
      rows.push({
        seq: i,
        ts_us: timestampUs.toString(10),
        vlan: v,
        src: `10.27.${v % 250}.${prng.nextInt(2, 240)}`,
        len: 64 + (prng.nextUInt32() % 1100),
      });
    }
  }

  return rows;
}

/* ============================================================================
 * NODE 3: Synthesize Authentic Wireshark-Readable Binary .pcap (Ethernet/IPv4/UDP)
 * ========================================================================== */
function ipv4Checksum(hdr) {
  let sum = 0;
  for (let i = 0; i < hdr.length; i += 2) {
    sum += hdr.readUInt16BE(i);
    while (sum > 0xffff) sum = (sum & 0xffff) + (sum >>> 16);
  }
  return (~sum) & 0xffff;
}

function buildEthIpv4UdpPacket({ srcIp, dstIp, srcPort, dstPort, ttl, payload }) {
  const eth = Buffer.alloc(14);
  Buffer.from([0x02, 0x27, 0x00, 0x00, 0x00, 0x02]).copy(eth, 0); // dst MAC
  Buffer.from([0x02, 0x27, 0x00, 0x00, 0x00, 0x01]).copy(eth, 6); // src MAC
  eth.writeUInt16BE(0x0800, 12); // IPv4

  const udpLen = 8 + payload.length;
  const udp = Buffer.alloc(8);
  udp.writeUInt16BE(srcPort & 0xffff, 0);
  udp.writeUInt16BE(dstPort & 0xffff, 2);
  udp.writeUInt16BE(udpLen, 4);
  udp.writeUInt16BE(0, 6); // UDP checksum optional in IPv4

  const ip = Buffer.alloc(20);
  ip[0] = 0x45; // IPv4, IHL=5
  ip[1] = 0x00;
  ip.writeUInt16BE(20 + udpLen, 2);
  ip.writeUInt16BE(0x2027, 4);
  ip.writeUInt16BE(0x4000, 6); // DF
  ip[8] = ttl & 0xff;
  ip[9] = 17; // UDP
  ip.writeUInt16BE(0, 10);
  for (let i = 0; i < 4; i++) ip[12 + i] = srcIp[i];
  for (let i = 0; i < 4; i++) ip[16 + i] = dstIp[i];
  ip.writeUInt16BE(ipv4Checksum(ip), 10);

  return Buffer.concat([eth, ip, udp, payload]);
}

export function buildBackbonePcap(teamId) {
  const sec = getPhantomTeamSecrets(teamId);
  const prng = new DeterministicPrng(
    crypto.createHash('sha256').update(`${sec.seedHex}:pcap`).digest('hex')
  );

  const ivBuf = Buffer.from(sec.blobIv, 'hex'); // 8 bytes
  const packets = [];

  // 1. Real 20 covert fragments on covertUdpPort with magic 0x504D ('PM'), TTL = 64
  for (let seq = 0; seq < sec.fragCount; seq++) {
    const chunk = sec.encryptedMeshBlob.subarray(
      seq * sec.fragPayloadLen,
      (seq + 1) * sec.fragPayloadLen
    );
    // Covert payload header (12 bytes): [0..1] 'PM' | [2..3] UInt16BE seq | [4..11] 8B blobIv | [12..] chunk
    const hdr = Buffer.alloc(12);
    hdr[0] = 0x50;
    hdr[1] = 0x4d;
    hdr.writeUInt16BE(seq, 2);
    ivBuf.copy(hdr, 4);

    packets.push(
      buildEthIpv4UdpPacket({
        srcIp: [10, 27, 1, 10],
        dstIp: [10, 27, 99, 27],
        srcPort: 53000 + seq,
        dstPort: sec.covertUdpPort,
        ttl: 64,
        payload: Buffer.concat([hdr, chunk]),
      })
    );
  }

  // 2. 6 Spoofed decoy fragments on the SAME covertUdpPort + magic 'PM', but abnormal TTL != 64 (TTL = 37 or 119)!
  for (let d = 0; d < 6; d++) {
    const fakeSeq = d * 3;
    const hdr = Buffer.alloc(12);
    hdr[0] = 0x50;
    hdr[1] = 0x4d;
    hdr.writeUInt16BE(fakeSeq, 2);
    ivBuf.copy(hdr, 4);
    packets.push(
      buildEthIpv4UdpPacket({
        srcIp: [10, 27, 1, 10],
        dstIp: [10, 27, 99, 27],
        srcPort: 53900 + d,
        dstPort: sec.covertUdpPort,
        ttl: d % 2 === 0 ? 37 : 119,
        payload: Buffer.concat([hdr, prng.nextBytes(sec.fragPayloadLen)]),
      })
    );
  }

  // 3. 900 realistic background campus UDP noise packets on other ports
  const noisePorts = [53, 123, 161, 443, 514, 1812, 5353, 8443, sec.covertUdpPort + 1, sec.covertUdpPort - 1];
  for (let n = 0; n < 900; n++) {
    const pLen = 28 + (prng.nextUInt32() % 220);
    packets.push(
      buildEthIpv4UdpPacket({
        srcIp: [10, 27, prng.nextInt(2, 60), prng.nextInt(1, 250)],
        dstIp: [10, 27, prng.nextInt(2, 60), prng.nextInt(1, 250)],
        srcPort: prng.nextInt(10000, 60000),
        dstPort: noisePorts[prng.nextUInt32() % noisePorts.length],
        ttl: 64,
        payload: prng.nextBytes(pLen),
      })
    );
  }

  const shuffled = prng.shuffle(packets);

  // Standard little-endian libpcap 2.4 Global Header (24 bytes)
  const globalHdr = Buffer.alloc(24);
  globalHdr.writeUInt32LE(0xa1b2c3d4, 0);
  globalHdr.writeUInt16LE(2, 4);
  globalHdr.writeUInt16LE(4, 6);
  globalHdr.writeInt32LE(0, 8);
  globalHdr.writeUInt32LE(0, 12);
  globalHdr.writeUInt32LE(65535, 16);
  globalHdr.writeUInt32LE(1, 20); // LINKTYPE_ETHERNET

  const parts = [globalHdr];
  let tsSec = 1790677800;
  let tsUsec = 100000;
  for (const pkt of shuffled) {
    tsUsec += 1200 + (prng.nextUInt32() % 4500);
    if (tsUsec >= 1_000_000) {
      tsSec += Math.floor(tsUsec / 1_000_000);
      tsUsec %= 1_000_000;
    }
    const recHdr = Buffer.alloc(16);
    recHdr.writeUInt32LE(tsSec, 0);
    recHdr.writeUInt32LE(tsUsec, 4);
    recHdr.writeUInt32LE(pkt.length, 8);
    recHdr.writeUInt32LE(pkt.length, 12);
    parts.push(recHdr, pkt);
  }

  return Buffer.concat(parts);
}
