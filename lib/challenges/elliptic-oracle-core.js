/**
 * CyberFest 2027 CTF — Challenge 08: Elliptic Oracle (Cryptography · Hard · 800 pts)
 *
 * Pure Modern Algebraic & Public-Key Cryptanalysis:
 *   Node 1 (ingress):  3x3 Hill Matrix Cipher Inversion over GF(29)
 *   Node 2 (ecdsa):    secp256k1 ECDSA Affine-Related Nonce Key Recovery (k2 = a*k1 + b mod n)
 *   Node 3 (rsa):      Batch-GCD Shared Prime Factorization + Hastad e=3 Broadcast CRT Attack
 *   Node 4 (dh):       Pohlig-Hellman Smooth-Order Discrete Logarithm over ~140-bit Prime
 *   Node 5 (shamir):   (5, 9) Shamir Secret Sharing over 2^127-1 with 2 Byzantine Cheater Shares
 *   Node 6 (cipher):   Cross-Node HMAC-SHA256 Master Oracle Key Verification
 *
 * 100% deterministic & stateless per teamId via HMAC-SHA256(FLAG_PEPPER).
 */
import crypto from 'node:crypto';

export const HILL_ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ_.?'; // length 29 (prime!)
export const SHAMIR_PRIME = (1n << 127n) - 1n; // Mersenne prime 2^127 - 1

// Real secp256k1 domain parameters
export const SECP_P = 0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2fn;
export const SECP_N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
export const SECP_GX = 0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n;
export const SECP_GY = 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n;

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

  nextBigIntBytes(numBytes) {
    return BigInt('0x' + this.nextBytes(numBytes).toString('hex'));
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

/* ============================================================================
 * BIGINT NUMBER THEORY & REAL SECP256K1 ARITHMETIC
 * ========================================================================== */
export function mod(a, m) {
  const r = a % m;
  return r < 0n ? r + m : r;
}

export function modPow(base, exp, m) {
  let res = 1n;
  let b = mod(base, m);
  let e = exp;
  while (e > 0n) {
    if (e & 1n) res = (res * b) % m;
    b = (b * b) % m;
    e >>= 1n;
  }
  return res;
}

export function modInv(a, m) {
  let t = 0n;
  let newT = 1n;
  let r = m;
  let newR = mod(a, m);
  while (newR !== 0n) {
    const q = r / newR;
    [t, newT] = [newT, t - q * newT];
    [r, newR] = [newR, r - q * newR];
  }
  if (r !== 1n) throw new Error('Value not invertible mod m');
  return t < 0n ? t + m : t;
}

export function gcd(a, b) {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) [x, y] = [y, x % y];
  return x;
}

const MR_BASES = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n];

export function isProbablePrime(n) {
  if (n < 2n) return false;
  for (const p of MR_BASES) {
    if (n === p) return true;
    if (n % p === 0n) return false;
  }
  let d = n - 1n;
  let s = 0;
  while ((d & 1n) === 0n) {
    d >>= 1n;
    s++;
  }
  for (const a of MR_BASES) {
    let x = modPow(a, d, n);
    if (x === 1n || x === n - 1n) continue;
    let composite = true;
    for (let r = 1; r < s; r++) {
      x = (x * x) % n;
      if (x === n - 1n) {
        composite = false;
        break;
      }
    }
    if (composite) return false;
  }
  return true;
}

function nextDeterministicPrime(prng, bits, requireMod3Not1 = false) {
  const numBytes = Math.ceil(bits / 8);
  const topMask = 1n << BigInt(bits - 1);
  const fullMask = (1n << BigInt(bits)) - 1n;
  while (true) {
    let cand = (prng.nextBigIntBytes(numBytes) & fullMask) | topMask | 1n;
    for (let step = 0; step < 512; step++) {
      if (requireMod3Not1 && cand % 3n === 1n) {
        cand += 2n;
        continue;
      }
      if (isProbablePrime(cand)) return cand;
      cand += 2n;
    }
  }
}

// Fast Jacobian secp256k1 point arithmetic
function jacDouble([X1, Y1, Z1]) {
  if (Y1 === 0n || Z1 === 0n) return [0n, 1n, 0n];
  const S = mod(4n * X1 * Y1 * Y1, SECP_P);
  const M = mod(3n * X1 * X1, SECP_P);
  const X3 = mod(M * M - 2n * S, SECP_P);
  const Y1_4 = mod(Y1 * Y1, SECP_P);
  const Y3 = mod(M * (S - X3) - 8n * Y1_4 * Y1_4, SECP_P);
  const Z3 = mod(2n * Y1 * Z1, SECP_P);
  return [X3, Y3, Z3];
}

function jacAdd([X1, Y1, Z1], [X2, Y2, Z2]) {
  if (Z1 === 0n) return [X2, Y2, Z2];
  if (Z2 === 0n) return [X1, Y1, Z1];
  const Z1_2 = mod(Z1 * Z1, SECP_P);
  const Z2_2 = mod(Z2 * Z2, SECP_P);
  const U1 = mod(X1 * Z2_2, SECP_P);
  const U2 = mod(X2 * Z1_2, SECP_P);
  const S1 = mod(Y1 * Z2 * Z2_2, SECP_P);
  const S2 = mod(Y2 * Z1 * Z1_2, SECP_P);
  if (U1 === U2) {
    if (S1 !== S2) return [0n, 1n, 0n];
    return jacDouble([X1, Y1, Z1]);
  }
  const H = mod(U2 - U1, SECP_P);
  const R = mod(S2 - S1, SECP_P);
  const H2 = mod(H * H, SECP_P);
  const H3 = mod(H * H2, SECP_P);
  const U1H2 = mod(U1 * H2, SECP_P);
  const X3 = mod(R * R - H3 - 2n * U1H2, SECP_P);
  const Y3 = mod(R * (U1H2 - X3) - S1 * H3, SECP_P);
  const Z3 = mod(H * Z1 * Z2, SECP_P);
  return [X3, Y3, Z3];
}

export function secpMul(k, gx = SECP_GX, gy = SECP_GY) {
  let acc = [0n, 1n, 0n];
  let addend = [gx, gy, 1n];
  let n = mod(k, SECP_N);
  while (n > 0n) {
    if (n & 1n) acc = jacAdd(acc, addend);
    addend = jacDouble(addend);
    n >>= 1n;
  }
  const [X, Y, Z] = acc;
  if (Z === 0n) return [0n, 0n];
  const zInv = modInv(Z, SECP_P);
  const zInv2 = mod(zInv * zInv, SECP_P);
  const zInv3 = mod(zInv2 * zInv, SECP_P);
  return [mod(X * zInv2, SECP_P), mod(Y * zInv3, SECP_P)];
}

/* ============================================================================
 * NODE 1: 3x3 Hill Matrix Cipher over GF(29)
 * ========================================================================== */
function det3Mod29(m) {
  const d =
    m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) -
    m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) +
    m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  return ((d % 29) + 29) % 29;
}

function mulMatVec29(K, v) {
  return [0, 1, 2].map((r) => (((K[r][0] * v[0] + K[r][1] * v[1] + K[r][2] * v[2]) % 29) + 29) % 29);
}

function vecToStr29(v) {
  return v.map((x) => HILL_ALPHA[((x % 29) + 29) % 29]).join('');
}

function buildHillPuzzle(prng) {
  // Generate invertible 3x3 key matrix K mod 29
  let K;
  do {
    K = Array.from({ length: 3 }, () => Array.from({ length: 3 }, () => prng.nextInt(1, 28)));
  } while (det3Mod29(K) === 0);

  // Generate 3 linearly independent known plaintext vectors P0, P1, P2 mod 29
  let P;
  do {
    P = Array.from({ length: 3 }, () => Array.from({ length: 3 }, () => prng.nextInt(0, 25)));
  } while (det3Mod29(P) === 0);

  const knownPairs = [0, 1, 2].map((i) => {
    const pv = P[i];
    const cv = mulMatVec29(K, pv);
    return { pt: vecToStr29(pv), ct: vecToStr29(cv) };
  });

  // Target 9-char phrase (3 blocks of 3 uppercase letters)
  const targetVecs = Array.from({ length: 3 }, () =>
    Array.from({ length: 3 }, () => prng.nextInt(0, 25))
  );
  const targetPlain = targetVecs.map(vecToStr29).join('');
  const targetCipher = targetVecs.map((v) => vecToStr29(mulMatVec29(K, v))).join('');

  return {
    alphabet: HILL_ALPHA,
    modulus: 29,
    keyMatrix: K,
    knownPairs,
    targetPlain,
    targetCipher,
  };
}

/* ============================================================================
 * NODE 2: secp256k1 ECDSA Affine-Related Nonce Key Recovery
 * ========================================================================== */
function buildEcdsaPuzzle(prng, ecdsaNonceSaltHex) {
  const privKey = mod(prng.nextBigIntBytes(32), SECP_N - 2n) + 1n;
  const [qx, qy] = secpMul(privKey);

  const k1 = mod(prng.nextBigIntBytes(32), SECP_N - 2n) + 1n;
  const affineA = 3n;
  const affineB = BigInt('0x' + ecdsaNonceSaltHex);
  const k2 = mod(affineA * k1 + affineB, SECP_N);

  const msg1 = `CYBERFEST27:ORACLE:EPOCH-1:${prng.nextBytes(4).toString('hex')}`;
  const msg2 = `CYBERFEST27:ORACLE:EPOCH-2:${prng.nextBytes(4).toString('hex')}`;
  const z1 = BigInt('0x' + crypto.createHash('sha256').update(msg1).digest('hex'));
  const z2 = BigInt('0x' + crypto.createHash('sha256').update(msg2).digest('hex'));

  const [r1x] = secpMul(k1);
  const [r2x] = secpMul(k2);
  const r1 = mod(r1x, SECP_N);
  const r2 = mod(r2x, SECP_N);
  const s1 = mod(modInv(k1, SECP_N) * (z1 + r1 * privKey), SECP_N);
  const s2 = mod(modInv(k2, SECP_N) * (z2 + r2 * privKey), SECP_N);

  return {
    curve: 'secp256k1',
    privKeyHex: privKey.toString(16).padStart(64, '0'),
    pubKey: {
      x: qx.toString(16).padStart(64, '0'),
      y: qy.toString(16).padStart(64, '0'),
    },
    nonceRelation: 'k2 = (3 * k1 + int(ecdsaNonceSalt, 16)) mod n',
    affineA: 3,
    signatures: [
      { msg: msg1, zHex: z1.toString(16).padStart(64, '0'), rHex: r1.toString(16).padStart(64, '0'), sHex: s1.toString(16).padStart(64, '0') },
      { msg: msg2, zHex: z2.toString(16).padStart(64, '0'), rHex: r2.toString(16).padStart(64, '0'), sHex: s2.toString(16).padStart(64, '0') },
    ],
  };
}

/* ============================================================================
 * NODE 3: Batch-GCD Shared Prime + Hastad e=3 Broadcast RSA Bundle
 * ========================================================================== */
function buildRsaPuzzle(prng) {
  // 256-bit primes -> 512-bit RSA moduli (fast to generate deterministically, impossible to factor naively!)
  const pShared = nextDeterministicPrime(prng, 256);
  const qGcd1 = nextDeterministicPrime(prng, 256);
  const qGcd2 = nextDeterministicPrime(prng, 256);
  const nGcd1 = pShared * qGcd1;
  const nGcd2 = pShared * qGcd2;

  const rsaFactorToken = prng.nextBytes(8).toString('hex');
  const mFactor = BigInt('0x' + rsaFactorToken);
  const eGcd = 65537n;
  const ctGcd = modPow(mFactor, eGcd, nGcd1);

  // 3 pairwise-coprime 512-bit moduli for Hastad e=3 broadcast
  const nBroad = [];
  for (let i = 0; i < 3; i++) {
    const pa = nextDeterministicPrime(prng, 256);
    const pb = nextDeterministicPrime(prng, 256);
    nBroad.push(pa * pb);
  }
  const rsaBroadcastToken = prng.nextBytes(8).toString('hex');
  // Pad to ~384 bits with a fixed known prefix so M^3 > N_i individually (prevents trivial single-modulus cube root!)
  // while M^3 < N0 * N1 * N2 (~1536 bits)!
  const broadcastPrefixHex = '434632375f4841535441445f5253415f53455353494f4e5f3a3a'; // 26 bytes -> total 34 bytes = 272 bits, M^3 ~ 816 bits > 512 bits!
  const mBroad = BigInt('0x' + broadcastPrefixHex + rsaBroadcastToken);
  const ctBroad = nBroad.map((N) => modPow(mBroad, 3n, N));

  return {
    rsaFactorToken,
    rsaBroadcastToken,
    broadcastPrefixHex,
    gcdPair: {
      e: '65537',
      targetCiphertextHex: ctGcd.toString(16),
      moduliHex: prng.shuffle([
        nGcd1.toString(16),
        nGcd2.toString(16),
        ...nBroad.map((N) => N.toString(16)),
      ]),
      targetModulusHex: nGcd1.toString(16),
    },
    broadcast: {
      e: '3',
      entries: nBroad.map((N, i) => ({
        nHex: N.toString(16),
        ctHex: ctBroad[i].toString(16),
      })),
    },
  };
}

/* ============================================================================
 * NODE 4: Pohlig-Hellman Smooth-Order Discrete Logarithm (~135-bit Prime)
 * ========================================================================== */
const SMOOTH_PRIMES_POOL = [
  65537n, 65539n, 65543n, 65551n, 65557n, 65563n, 65579n, 65581n,
  65587n, 65599n, 65609n, 65617n, 65629n, 65633n, 65647n, 65651n,
  65657n, 65677n, 65687n, 65699n, 65701n, 65707n, 65713n, 65717n,
];

function buildPohligHellmanPuzzle(prng) {
  // Choose 8 distinct 17-bit primes (product ~ 2^130) and find small cofactor k (also smooth!) so p = 2 * k * prod + 1 is prime!
  const smallSmoothCofactors = [
    2n, 4n, 6n, 8n, 10n, 12n, 14n, 16n, 18n, 20n, 22n, 24n, 26n, 28n, 30n, 32n,
    36n, 40n, 42n, 44n, 48n, 50n, 52n, 54n, 56n, 60n, 64n, 66n, 70n, 72n, 78n,
    80n, 84n, 88n, 90n, 96n, 98n, 100n, 108n, 110n, 112n, 120n, 126n, 128n, 132n,
    140n, 144n, 150n, 156n, 160n, 162n, 168n, 176n, 180n, 192n, 196n, 200n, 210n,
    216n, 220n, 224n, 240n, 252n, 256n, 264n, 270n, 280n, 288n, 300n, 312n, 320n,
    330n, 336n, 360n, 384n, 400n, 420n, 440n, 450n, 480n, 504n, 512n, 540n, 560n,
    600n, 630n, 660n, 720n, 756n, 840n, 900n, 960n, 1008n, 1080n, 1200n, 1260n,
  ];

  let p = 0n;
  let factors = [];
  while (p === 0n) {
    const picked = prng.shuffle(SMOOTH_PRIMES_POOL).slice(0, 8);
    let prod = 1n;
    for (const q of picked) prod *= q;
    for (const k of smallSmoothCofactors) {
      const cand = k * prod + 1n;
      if (isProbablePrime(cand)) {
        p = cand;
        factors = picked;
        break;
      }
    }
  }

  // Find a genuine primitive root g mod p (check g^((p-1)/q) != 1 for all distinct prime factors q of p-1)
  const primeDivs = new Set(factors);
  let rem = p - 1n;
  for (const q of factors) rem /= q;
  for (let d = 2n; d * d <= rem; d++) {
    while (rem % d === 0n) {
      primeDivs.add(d);
      rem /= d;
    }
  }
  if (rem > 1n) primeDivs.add(rem);

  let g = 2n;
  while (true) {
    let ok = true;
    for (const q of primeDivs) {
      if (modPow(g, (p - 1n) / q, p) === 1n) {
        ok = false;
        break;
      }
    }
    if (ok) break;
    g++;
  }

  const secretA = mod(prng.nextBigIntBytes(16), p - 3n) + 2n;
  const secretB = mod(prng.nextBigIntBytes(16), p - 3n) + 2n;
  const pubA = modPow(g, secretA, p);
  const pubB = modPow(g, secretB, p);
  const sharedS = modPow(pubB, secretA, p);
  const dhSecretHash = crypto.createHash('sha256').update(sharedS.toString(16)).digest('hex').slice(0, 16);

  return {
    pHex: p.toString(16),
    gDec: g.toString(10),
    pubAHex: pubA.toString(16),
    pubBHex: pubB.toString(16),
    secretA,
    dhSecretHash,
  };
}

/* ============================================================================
 * NODE 5: (5, 9) Shamir Secret Sharing over 2^127-1 with 2 Byzantine Cheaters
 * ========================================================================== */
function evalPolyMod(coeffs, x, p) {
  let acc = 0n;
  for (let i = coeffs.length - 1; i >= 0; i--) {
    acc = mod(acc * x + coeffs[i], p);
  }
  return acc;
}

function buildShamirPuzzle(prng) {
  const secret = mod(prng.nextBigIntBytes(16), SHAMIR_PRIME - 2n) + 1n;
  const coeffs = [secret];
  for (let i = 1; i < 5; i++) {
    coeffs.push(mod(prng.nextBigIntBytes(16), SHAMIR_PRIME - 1n) + 1n);
  }

  const cheaterIds = prng.shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]).slice(0, 2).sort((a, b) => a - b);
  const cheaterSet = new Set(cheaterIds);

  const shares = [];
  for (let x = 1; x <= 9; x++) {
    let y = evalPolyMod(coeffs, BigInt(x), SHAMIR_PRIME);
    if (cheaterSet.has(x)) {
      const delta = mod(prng.nextBigIntBytes(16), SHAMIR_PRIME - 2n) + 1n;
      y = mod(y + delta, SHAMIR_PRIME);
    }
    shares.push({ id: x, yHex: y.toString(16).padStart(32, '0') });
  }

  return {
    primeHex: SHAMIR_PRIME.toString(16),
    threshold: 5,
    totalShares: 9,
    cheaterCount: 2,
    cheaterIds,
    shamirSecretHex: secret.toString(16).padStart(32, '0'),
    shares,
  };
}

/* ============================================================================
 * MASTER PER-TEAM DERIVATION (with tiny bounded LRU memoization for speed!)
 * ========================================================================== */
const SECRET_CACHE = new Map();

export function getEllipticTeamSecrets(teamId) {
  const pepper = process.env.FLAG_PEPPER || 'cyberfest-2027-dev-pepper-change-me';
  const cacheKey = `${pepper.slice(0, 8)}:${String(teamId).trim()}`;
  if (SECRET_CACHE.has(cacheKey)) return SECRET_CACHE.get(cacheKey);

  const seedHex = crypto
    .createHmac('sha256', pepper)
    .update(`elliptic-oracle:v1:${String(teamId).trim()}`)
    .digest('hex');

  const prng = new DeterministicPrng(seedHex);

  // Node 1: Hill matrix mod 29 + curveTag & ecdsaNonceSalt
  const hill = buildHillPuzzle(prng);
  const curveTag = `E27-${prng.nextBytes(2).toString('hex').toUpperCase()}`;
  const ecdsaNonceSalt = prng.nextBytes(4).toString('hex');

  // Node 2: secp256k1 affine-nonce ECDSA
  const ecdsa = buildEcdsaPuzzle(prng, ecdsaNonceSalt);

  // Node 3: Batch-GCD + Hastad e=3 RSA
  const rsa = buildRsaPuzzle(prng);

  // Node 4: Pohlig-Hellman DH
  const dh = buildPohligHellmanPuzzle(prng);

  // Node 5: (5, 9) Shamir with 2 Byzantine cheaters
  const shamir = buildShamirPuzzle(prng);

  // Node 6: Cross-Node Master Oracle HMAC-SHA256
  const oracleKey = crypto
    .createHash('sha256')
    .update(`ELLIPTIC:${curveTag}:${ecdsa.privKeyHex.slice(0, 16)}:${rsa.rsaFactorToken}:${rsa.rsaBroadcastToken}`)
    .digest();
  const oracleMsg = `${dh.dhSecretHash}|${shamir.cheaterIds.join(',')}|${shamir.shamirSecretHex}`;
  const finalOracleMac = crypto.createHmac('sha256', oracleKey).update(oracleMsg).digest('hex');

  const result = {
    seedHex,
    hill,
    curveTag,
    ecdsaNonceSalt,
    ecdsa,
    rsa,
    dh,
    shamir,
    finalOracleMac,
  };

  if (SECRET_CACHE.size >= 64) {
    const oldestKey = SECRET_CACHE.keys().next().value;
    SECRET_CACHE.delete(oldestKey);
  }
  SECRET_CACHE.set(cacheKey, result);
  return result;
}
