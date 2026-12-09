/**
 * CyberFest 2027 CTF — Challenge 06: Prism Gateway (Web Security · Medium · 500 pts)
 *
 * Pure Modern Web Protocol Engineering, Binary Encodings & Cryptographic Auditing:
 *   Node 1 (ingress):  7-Stage Edge Middleware Pipeline Ordering (Interactive Trace Simulator)
 *   Node 2 (hpack):    Authentic RFC 7540/7541 HTTP/2 Binary HPACK Dynamic Table Decoding
 *   Node 3 (cbor):     Authentic RFC 8949 CBOR WebAuthn / COSE Attestation Envelope Verification
 *   Node 4 (rbac):     Transitive Deny-Overrides-Allow IAM / GraphQL Policy Graph Evaluator
 *   Node 5 (prng):     52-Bit Truncated-LCG CSP Nonce State Recovery & Prediction
 *   Node 6 (edge):     Cross-Node HMAC-SHA256 Canonical Edge Request Signature
 *
 * 100% deterministic & stateless per teamId via HMAC-SHA256(FLAG_PEPPER).
 */
import crypto from 'node:crypto';

export const LCG_MOD = 1n << 52n;
export const LCG_MASK = LCG_MOD - 1n;
export const LCG_A = 25214903917n;
export const LCG_C = 11n;
export const LCG_SHIFT = 20n;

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

/* ============================================================================
 * NODE 1: 7-Stage Edge Middleware Pipeline Ordering
 *
 * Each middleware transforms a 32-bit state word deterministically via an
 * affine/rotate/xor operation. Only the exact 7-stage ordering transforms
 * seedState -> targetState (out of 7! = 5040 permutations).
 * ========================================================================== */
function rotl32(x, r) {
  const s = r & 31;
  return (((x << s) | (x >>> (32 - s))) >>> 0);
}

export function applyMiddlewareStep(state, mw) {
  let v = state >>> 0;
  switch (mw.op) {
    case 'ADD': return (v + mw.arg) >>> 0;
    case 'XOR': return (v ^ mw.arg) >>> 0;
    case 'MUL': return Math.imul(v, mw.arg | 1) >>> 0;
    case 'ROL': return rotl32(v, mw.arg);
    case 'SWAP16': return (((v & 0xffff) << 16) | (v >>> 16)) >>> 0;
    case 'AFFINE': return (Math.imul(v, mw.arg | 1) + mw.arg2) >>> 0;
    case 'MIX': return ((v ^ (v >>> 11)) + mw.arg) >>> 0;
    default: return v;
  }
}

export function runMiddlewarePipeline(seedState, modulesById, orderIds) {
  let state = seedState >>> 0;
  const trace = [];
  for (const id of orderIds) {
    const mw = modulesById[id];
    if (!mw) throw new Error(`Unknown middleware ${id}`);
    state = applyMiddlewareStep(state, mw);
    trace.push({ id, name: mw.name, stateHex: state.toString(16).padStart(8, '0') });
  }
  return { finalStateHex: state.toString(16).padStart(8, '0'), trace };
}

function buildMiddlewarePuzzle(prng) {
  const specs = [
    { id: 'MW0', name: 'NormalizePath', op: 'ADD', arg: prng.nextInt(0x1111, 0x99999), desc: 's = (s + arg) mod 2^32' },
    { id: 'MW1', name: 'TagTenant', op: 'XOR', arg: prng.nextUInt32() >>> 0, desc: 's = s ^ arg' },
    { id: 'MW2', name: 'FoldHeader', op: 'MUL', arg: (prng.nextInt(0x101, 0xfffd) | 1) >>> 0, desc: 's = (s * arg) mod 2^32' },
    { id: 'MW3', name: 'RotateTrace', op: 'ROL', arg: prng.nextInt(3, 13), desc: 's = ROL32(s, arg)' },
    { id: 'MW4', name: 'SwapFrame', op: 'SWAP16', arg: 16, desc: 's = SWAP_HALFWORDS_16(s)' },
    { id: 'MW5', name: 'SignEdge', op: 'AFFINE', arg: (prng.nextInt(0x21, 0x7ff) | 1) >>> 0, arg2: prng.nextInt(0x100, 0x9999), desc: 's = (s * arg + arg2) mod 2^32' },
    { id: 'MW6', name: 'CompressTag', op: 'MIX', arg: prng.nextInt(0x1000, 0xffff), desc: 's = ((s ^ (s >>> 11)) + arg) mod 2^32' },
  ];

  const byId = Object.fromEntries(specs.map((m) => [m.id, m]));
  const seedState = prng.nextUInt32() >>> 0;
  const solutionOrder = prng.shuffle(specs.map((m) => m.id));
  const { finalStateHex } = runMiddlewarePipeline(seedState, byId, solutionOrder);

  return {
    seedState,
    seedStateHex: seedState.toString(16).padStart(8, '0'),
    targetStateHex: finalStateHex,
    modules: specs,
    byId,
    solutionOrder,
  };
}

/* ============================================================================
 * NODE 2: Authentic RFC 7540 / RFC 7541 HTTP/2 Binary HPACK Frame Stream
 * ========================================================================== */
function encodeHpackInt(value, prefixBits, firstMask) {
  const maxPrefix = (1 << prefixBits) - 1;
  if (value < maxPrefix) {
    return Buffer.from([firstMask | value]);
  }
  const bytes = [firstMask | maxPrefix];
  let rem = value - maxPrefix;
  while (rem >= 128) {
    bytes.push((rem & 0x7f) | 0x80);
    rem = Math.floor(rem / 128);
  }
  bytes.push(rem);
  return Buffer.from(bytes);
}

function encodeHpackStr(str) {
  const buf = Buffer.from(str, 'utf8');
  return Buffer.concat([encodeHpackInt(buf.length, 7, 0x00), buf]);
}

function hpackLiteralIndex(name, value) {
  return Buffer.concat([Buffer.from([0x40]), encodeHpackStr(name), encodeHpackStr(value)]);
}

function hpackIndexed(index) {
  return encodeHpackInt(index, 7, 0x80);
}

function makeH2Frame(type, flags, streamId, payloadBuf) {
  const hdr = Buffer.alloc(9);
  const len = payloadBuf.length;
  hdr[0] = (len >>> 16) & 0xff;
  hdr[1] = (len >>> 8) & 0xff;
  hdr[2] = len & 0xff;
  hdr[3] = type & 0xff;
  hdr[4] = flags & 0xff;
  hdr.writeUInt32BE(streamId & 0x7fffffff, 5);
  return Buffer.concat([hdr, payloadBuf]);
}

export function buildH2HpackCapture(teamId) {
  const sec = getPrismTeamSecrets(teamId);
  const prng = new DeterministicPrng(
    crypto.createHash('sha256').update(`${sec.seedHex}:h2`).digest('hex')
  );

  // Split XOR-masked hpackToken (8 bytes = 16 hex) into 4 x 4-hex shards
  const rawTok = Buffer.from(sec.hpackToken, 'hex');
  const saltBuf = Buffer.from(sec.headerSalt + sec.headerSalt, 'hex');
  const masked = Buffer.alloc(8);
  for (let i = 0; i < 8; i++) masked[i] = rawTok[i] ^ saltBuf[i];
  const maskedHex = masked.toString('hex');
  const shards = [
    maskedHex.slice(0, 4),
    maskedHex.slice(4, 8),
    maskedHex.slice(8, 12),
    maskedHex.slice(12, 16),
  ];

  // Track HPACK Dynamic Table (index 62 is newest entry, prepend on insert!)
  const dynTable = [];
  const insertDyn = (k, v) => {
    dynTable.unshift([k, v]);
    return hpackLiteralIndex(k, v);
  };
  const findDynIndex = (k, v) => {
    const pos = dynTable.findIndex(([dk, dv]) => dk === k && dv === v);
    if (pos < 0) throw new Error(`Dynamic table entry missing: ${k}=${v}`);
    return 62 + pos;
  };

  const frames = [];
  // RFC 7540 HTTP/2 Client Connection Preface (24 bytes)
  const preface = Buffer.from('PRI * HTTP/2.0\r\n\r\nSM\r\n\r\n', 'ascii');
  // SETTINGS frame (type 0x04)
  frames.push(makeH2Frame(0x04, 0x00, 0, Buffer.from([0x00, 0x01, 0x00, 0x00, 0x10, 0x00])));
  // PING frame (type 0x06)
  frames.push(makeH2Frame(0x06, 0x00, 0, prng.nextBytes(8)));

  // Stream 1 (Target Tenant): insert x-tenant + x-shard-a + decoy header into Dynamic Table
  const s1Block = Buffer.concat([
    hpackIndexed(2), // Static :method GET
    insertDyn('x-tenant', sec.edgeTenant),
    insertDyn('x-edge-region', 'ap-south-1'),
    insertDyn('x-shard-0', shards[0]),
  ]);
  frames.push(makeH2Frame(0x01, 0x04, 1, s1Block));

  // Stream 3 (Decoy Tenant): inserts decoy headers shifting dynamic table indices!
  const decoyTenant1 = `PRISM-${prng.nextBytes(2).toString('hex').toUpperCase()}`;
  const s3Block = Buffer.concat([
    hpackIndexed(2),
    insertDyn('x-tenant', decoyTenant1),
    insertDyn('x-shard-0', prng.nextBytes(2).toString('hex')),
    insertDyn('x-shard-1', prng.nextBytes(2).toString('hex')),
  ]);
  frames.push(makeH2Frame(0x01, 0x04, 3, s3Block));
  frames.push(makeH2Frame(0x00, 0x01, 3, Buffer.from('{"status":"decoy"}', 'utf8')));

  // Stream 5 (Target Tenant): references x-tenant dynamically via shifted index!
  const s5Block = Buffer.concat([
    hpackIndexed(3), // Static :method POST
    hpackIndexed(findDynIndex('x-tenant', sec.edgeTenant)),
    insertDyn('x-trace-hop', 'edge-02'),
    insertDyn('x-shard-1', shards[1]),
  ]);
  frames.push(makeH2Frame(0x01, 0x04, 5, s5Block));

  // WINDOW_UPDATE (type 0x08)
  frames.push(makeH2Frame(0x08, 0x00, 0, Buffer.from([0x00, 0x01, 0x00, 0x00])));

  // Stream 7 (Decoy Tenant 2): shifts dynamic table further
  const decoyTenant2 = `PRISM-${prng.nextBytes(2).toString('hex').toUpperCase()}`;
  const s7Block = Buffer.concat([
    hpackIndexed(2),
    insertDyn('x-tenant', decoyTenant2),
    insertDyn('x-shard-2', prng.nextBytes(2).toString('hex')),
    insertDyn('x-shard-3', prng.nextBytes(2).toString('hex')),
  ]);
  frames.push(makeH2Frame(0x01, 0x04, 7, s7Block));

  // Stream 9 (Target Tenant): references x-tenant via shifted dynamic table index + carries x-shard-2
  const s9Block = Buffer.concat([
    hpackIndexed(2),
    hpackIndexed(findDynIndex('x-tenant', sec.edgeTenant)),
    insertDyn('x-shard-2', shards[2]),
  ]);
  frames.push(makeH2Frame(0x01, 0x04, 9, s9Block));

  // Stream 11 (Target Tenant): references x-tenant via shifted dynamic table index + carries x-shard-3
  const s11Block = Buffer.concat([
    hpackIndexed(2),
    hpackIndexed(findDynIndex('x-tenant', sec.edgeTenant)),
    insertDyn('x-shard-3', shards[3]),
  ]);
  frames.push(makeH2Frame(0x01, 0x05, 11, s11Block));

  return Buffer.concat([preface, ...frames]);
}

/* ============================================================================
 * NODE 3: Authentic RFC 8949 CBOR Encoder & WebAuthn / COSE Attestation File
 * ========================================================================== */
function cborHead(major, n) {
  const m = (major & 7) << 5;
  if (n < 24) return Buffer.from([m | n]);
  if (n < 256) return Buffer.from([m | 24, n]);
  if (n < 65536) {
    const b = Buffer.alloc(3);
    b[0] = m | 25;
    b.writeUInt16BE(n, 1);
    return b;
  }
  const b = Buffer.alloc(5);
  b[0] = m | 26;
  b.writeUInt32BE(n >>> 0, 1);
  return b;
}

export function encodeCbor(val) {
  if (typeof val === 'number' && Number.isInteger(val)) {
    if (val >= 0) return cborHead(0, val);
    return cborHead(1, -1 - val);
  }
  if (Buffer.isBuffer(val)) {
    return Buffer.concat([cborHead(2, val.length), val]);
  }
  if (typeof val === 'string') {
    const b = Buffer.from(val, 'utf8');
    return Buffer.concat([cborHead(3, b.length), b]);
  }
  if (Array.isArray(val)) {
    return Buffer.concat([cborHead(4, val.length), ...val.map((item) => encodeCbor(item))]);
  }
  if (val instanceof Map) {
    const parts = [cborHead(5, val.size)];
    for (const [k, v] of val.entries()) {
      parts.push(encodeCbor(k), encodeCbor(v));
    }
    return Buffer.concat(parts);
  }
  if (val && typeof val === 'object') {
    const entries = Object.entries(val);
    const parts = [cborHead(5, entries.length)];
    for (const [k, v] of entries) {
      parts.push(encodeCbor(k), encodeCbor(v));
    }
    return Buffer.concat(parts);
  }
  throw new Error('Unsupported CBOR type');
}

export function buildWebAuthnCbor(teamId) {
  const sec = getPrismTeamSecrets(teamId);
  const prng = new DeterministicPrng(
    crypto.createHash('sha256').update(`${sec.seedHex}:cbor`).digest('hex')
  );

  const validRpHash = crypto.createHash('sha256').update('prism.cyberfest.in').digest();

  const makeRecord = ({ badRp, badFlags, badSig, credIdBuf, coseXBuf }) => {
    const rpHash = badRp ? crypto.createHash('sha256').update('decoy.cyberfest.in').digest() : validRpHash;
    const flags = badFlags ? 0x41 : 0x45; // valid requires UP(0x01) | UV(0x04) | AT(0x40) = 0x45!
    const signCount = Buffer.alloc(4);
    signCount.writeUInt32BE(prng.nextInt(10, 900), 0);
    const aaguid = prng.nextBytes(16);
    const credLen = Buffer.alloc(2);
    credLen.writeUInt16BE(credIdBuf.length, 0);

    // Real COSE_Key CBOR map with standard integer keys: 1=kty(2 EC2), 3=alg(-7 ES256), -1=crv(1 P-256), -2=x, -3=y
    const coseKeyMap = new Map([
      [1, 2],
      [3, -7],
      [-1, 1],
      [-2, coseXBuf],
      [-3, prng.nextBytes(32)],
    ]);
    const coseKeyBytes = encodeCbor(coseKeyMap);
    const authData = Buffer.concat([rpHash, Buffer.from([flags]), signCount, aaguid, credLen, credIdBuf, coseKeyBytes]);
    const clientDataHash = prng.nextBytes(32);

    const sigKey = badSig ? 'wrong-key-decoy' : sec.hpackToken;
    const sig = crypto
      .createHmac('sha256', sigKey)
      .update(Buffer.concat([authData, clientDataHash]))
      .digest();

    return {
      fmt: 'prism-hmac-v1',
      clientDataHash,
      authData,
      attStmt: { alg: -7, sig },
    };
  };

  const records = [];
  // 1 Authentic Record
  records.push(
    makeRecord({
      badRp: false,
      badFlags: false,
      badSig: false,
      credIdBuf: Buffer.from(sec.credIdHex, 'hex'),
      coseXBuf: sec.coseXBuf,
    })
  );

  // 11 Decoy Records failing distinct WebAuthn checks
  for (let i = 0; i < 11; i++) {
    records.push(
      makeRecord({
        badRp: i % 3 === 0,
        badFlags: i % 3 === 1,
        badSig: i % 3 === 2,
        credIdBuf: prng.nextBytes(8),
        coseXBuf: prng.nextBytes(32),
      })
    );
  }

  return encodeCbor({
    schema: 'cf27-webauthn-batch-v1',
    rpId: 'prism.cyberfest.in',
    records: prng.shuffle(records),
  });
}

/* ============================================================================
 * NODE 4: Transitive Deny-Overrides-Allow IAM / Policy Graph Bundle
 * ========================================================================== */
export const POLICY_CURRENT_EPOCH = 1790700000;

export function buildPolicyBundle(teamId) {
  const sec = getPrismTeamSecrets(teamId);
  const prng = new DeterministicPrng(
    crypto.createHash('sha256').update(`${sec.seedHex}:rbac`).digest('hex')
  );

  const roles = [];
  // Build 28 roles:
  // ROLE_00..ROLE_04: Base leaf roles (ROLE_01 & ROLE_02 grant ALLOW on RES_17 vault:sign, ROLE_04 injects EXPLICIT DENY!)
  roles.push({ id: 'ROLE_00', inherits: [], statements: [{ effect: 'ALLOW', action: 'telemetry:read', resource: 'RES_01' }] });
  roles.push({ id: 'ROLE_01', inherits: ['ROLE_00'], statements: [{ effect: 'ALLOW', action: 'vault:sign', resource: 'RES_17', minClearance: 4 }] });
  roles.push({ id: 'ROLE_02', inherits: ['ROLE_00'], statements: [{ effect: 'ALLOW', action: 'vault:sign', resource: 'RES_17', minClearance: 3 }] });
  roles.push({ id: 'ROLE_03', inherits: [], statements: [{ effect: 'ALLOW', action: 'logs:write', resource: 'RES_08' }] });
  roles.push({ id: 'ROLE_04', inherits: [], statements: [{ effect: 'DENY', action: 'vault:sign', resource: 'RES_17' }] });

  // Intermediate roles inheriting from base roles (some silently inherit ROLE_04 DENY!)
  roles.push({ id: 'ROLE_05', inherits: ['ROLE_01'], statements: [] });
  roles.push({ id: 'ROLE_06', inherits: ['ROLE_02', 'ROLE_03'], statements: [] });
  roles.push({ id: 'ROLE_07', inherits: ['ROLE_01', 'ROLE_04'], statements: [] }); // TRAP: ALLOW + DENY!
  roles.push({ id: 'ROLE_08', inherits: ['ROLE_05'], statements: [] });
  roles.push({ id: 'ROLE_09', inherits: ['ROLE_06', 'ROLE_04'], statements: [] }); // TRAP: inherited DENY!
  roles.push({ id: 'ROLE_10', inherits: ['ROLE_07'], statements: [] });           // TRAP: transitive DENY!
  roles.push({ id: 'ROLE_11', inherits: ['ROLE_08', 'ROLE_03'], statements: [] });

  for (let r = 12; r < 24; r++) {
    const parent = `ROLE_${String(prng.nextInt(0, r - 1)).padStart(2, '0')}`;
    roles.push({
      id: `ROLE_${String(r).padStart(2, '0')}`,
      inherits: [parent],
      statements: [{ effect: 'ALLOW', action: 'metrics:view', resource: `RES_${String(r % 12).padStart(2, '0')}` }],
    });
  }

  // Build 24 service principals: exactly 3 pre-selected allowed indices pass EVERY check!
  const allowedSet = new Set(sec.allowedPrincipalIndices);
  const principals = [];
  for (let i = 0; i < 24; i++) {
    const pid = `SVC_${String(i).padStart(2, '0')}`;
    const auditTag = sec.principalAuditTags[i];

    if (allowedSet.has(i)) {
      // Legitimately allowed: inherits ROLE_08 or ROLE_11 or ROLE_06 (no ROLE_04!), right tenant, mfa=true, clearance>=4, not expired
      const cleanRoles = [['ROLE_08'], ['ROLE_11'], ['ROLE_06']][i % 3];
      principals.push({
        id: pid,
        auditTag,
        roles: cleanRoles,
        tenant: sec.edgeTenant,
        mfa: true,
        clearance: 5,
        expiresEpoch: POLICY_CURRENT_EPOCH + prng.nextInt(3600, 86400),
      });
    } else {
      // Various realistic policy-failure traps:
      const trap = i % 5;
      if (trap === 0) {
        // Trap A: Inherits transitive DENY (ROLE_10 or ROLE_07 or ROLE_09)
        principals.push({
          id: pid, auditTag, roles: [i % 2 === 0 ? 'ROLE_10' : 'ROLE_09'],
          tenant: sec.edgeTenant, mfa: true, clearance: 6, expiresEpoch: POLICY_CURRENT_EPOCH + 9000,
        });
      } else if (trap === 1) {
        // Trap B: Clean role but MFA disabled
        principals.push({
          id: pid, auditTag, roles: ['ROLE_08'],
          tenant: sec.edgeTenant, mfa: false, clearance: 6, expiresEpoch: POLICY_CURRENT_EPOCH + 9000,
        });
      } else if (trap === 2) {
        // Trap C: Clean role but expired credential
        principals.push({
          id: pid, auditTag, roles: ['ROLE_11'],
          tenant: sec.edgeTenant, mfa: true, clearance: 6, expiresEpoch: POLICY_CURRENT_EPOCH - prng.nextInt(60, 7200),
        });
      } else if (trap === 3) {
        // Trap D: Clean role (ROLE_01 needs clearance>=4) but clearance too low (2)
        principals.push({
          id: pid, auditTag, roles: ['ROLE_05'],
          tenant: sec.edgeTenant, mfa: true, clearance: 2, expiresEpoch: POLICY_CURRENT_EPOCH + 9000,
        });
      } else {
        // Trap E: Wrong tenant or dual role with ROLE_04 DENY
        principals.push({
          id: pid, auditTag, roles: ['ROLE_06', 'ROLE_04'],
          tenant: sec.edgeTenant, mfa: true, clearance: 5, expiresEpoch: POLICY_CURRENT_EPOCH + 9000,
        });
      }
    }
  }

  return {
    targetAction: 'vault:sign',
    targetResource: 'RES_17',
    requiredTenant: sec.edgeTenant,
    requireMfa: true,
    currentEpoch: POLICY_CURRENT_EPOCH,
    roles: prng.shuffle(roles),
    principals: prng.shuffle(principals),
  };
}

/* ============================================================================
 * NODE 5: 52-Bit Truncated-LCG CSP Nonce Generator
 * ========================================================================== */
function generateLcgNonces(seed52) {
  let state = BigInt(seed52) & LCG_MASK;
  const nonces = [];
  for (let i = 0; i < 6; i++) {
    state = (state * LCG_A + LCG_C) & LCG_MASK;
    const out32 = Number((state >> LCG_SHIFT) & 0xffffffffn) >>> 0;
    nonces.push(out32.toString(16).padStart(8, '0'));
  }
  return nonces; // 0..3 exposed via header oracle; 4..5 must be predicted!
}

/* ============================================================================
 * MASTER PER-TEAM DERIVATION
 * ========================================================================== */
export function getPrismTeamSecrets(teamId) {
  const pepper = process.env.FLAG_PEPPER || 'cyberfest-2027-dev-pepper-change-me';
  const seedHex = crypto
    .createHmac('sha256', pepper)
    .update(`prism-gateway:v1:${String(teamId).trim()}`)
    .digest('hex');

  const prng = new DeterministicPrng(seedHex);

  // Node 1: Middleware ordering + derived edgeTenant & headerSalt
  const middleware = buildMiddlewarePuzzle(prng);
  const edgeTenant = `PRISM-${prng.nextBytes(2).toString('hex').toUpperCase()}`;
  const headerSalt = prng.nextBytes(4).toString('hex');

  // Node 2: HPACK 16-hex token
  const hpackToken = prng.nextBytes(8).toString('hex');

  // Node 3: WebAuthn CBOR credId (16 hex) & COSE_Key x coordinate
  const credIdHex = prng.nextBytes(8).toString('hex');
  const coseXBuf = prng.nextBytes(32);
  const coseXPrefix = coseXBuf.subarray(0, 6).toString('hex');

  // Node 4: RBAC 3 allowed principal indices & audit hash
  const allIdx = Array.from({ length: 24 }, (_, i) => i);
  const allowedPrincipalIndices = prng.shuffle(allIdx).slice(0, 3).sort((a, b) => a - b);
  const principalAuditTags = Array.from({ length: 24 }, () => prng.nextBytes(3).toString('hex'));
  const allowedPrincipals = allowedPrincipalIndices.map((i) => `SVC_${String(i).padStart(2, '0')}`);
  const policyAuditHash = crypto
    .createHash('sha256')
    .update(allowedPrincipalIndices.map((i) => principalAuditTags[i]).join(':'))
    .digest('hex')
    .slice(0, 16);

  // Node 5: 52-bit LCG CSP nonces (0..3 observed, 4..5 predicted)
  const hi = BigInt(prng.nextUInt32() & 0xfffff);
  const lo = BigInt(prng.nextUInt32());
  const lcgSeed52 = ((hi << 32n) | lo) & LCG_MASK;
  const lcgNonces = generateLcgNonces(lcgSeed52);
  const observedNonces = lcgNonces.slice(0, 4);
  const predictedNonces = lcgNonces[4] + lcgNonces[5];

  // Node 6: Cross-Node Edge Request Signature HMAC-SHA256
  const edgeKey = crypto
    .createHash('sha256')
    .update(`PRISM:${edgeTenant}:${headerSalt}:${hpackToken}`)
    .digest();
  const edgeMsg = `${credIdHex}|${coseXPrefix}|${policyAuditHash}|${predictedNonces}`;
  const finalEdgeSig = crypto.createHmac('sha256', edgeKey).update(edgeMsg).digest('hex');

  return {
    seedHex,
    middleware,
    edgeTenant,
    headerSalt,
    hpackToken,
    credIdHex,
    coseXBuf,
    coseXPrefix,
    allowedPrincipalIndices,
    principalAuditTags,
    allowedPrincipals,
    policyAuditHash,
    lcgSeed52,
    observedNonces,
    predictedNonces,
    finalEdgeSig,
  };
}
