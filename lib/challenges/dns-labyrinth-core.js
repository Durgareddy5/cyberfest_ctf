/**
 * CyberFest 2027 CTF — Challenge 09: DNS Labyrinth (Network Security · Easy · 300 pts)
 *
 * Pure Internet Infrastructure & RFC Wire-Protocol Engineering:
 *   Node 1 (ingress):  IPv4 Longest-Prefix-Match (LPM) CIDR Routing Table Classifier
 *   Node 2 (wire):     Authentic RFC 1035 Binary DNS Capture with 0xC0 Name Compression Pointers
 *   Node 3 (tls):      Authentic RFC 8446 Binary TLS 1.3 ClientHello Record Parser
 *   Node 4 (subnet):   VLSM Contiguous Subnet Allocation & RFC 4291 IPv6 Modified EUI-64
 *   Node 5 (dnssec):   RFC 4034 DNSSEC KeyTag (Appendix B) & DS SHA-256 Digest Computation
 *   Node 6 (resolver): Cross-Node HMAC-SHA256 Root Resolver Trust-Anchor Attestation
 *
 * 100% deterministic & stateless per teamId via HMAC-SHA256(FLAG_PEPPER).
 */
import crypto from 'node:crypto';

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
 * IPv4 / CIDR HELPERS
 * ========================================================================== */
export function ipToInt(ip) {
  const parts = ip.split('.').map(Number);
  return (((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0);
}

export function intToIp(n) {
  const u = n >>> 0;
  return `${(u >>> 24) & 255}.${(u >>> 16) & 255}.${(u >>> 8) & 255}.${u & 255}`;
}

export function cidrContains(cidr, ip) {
  const [net, lenStr] = cidr.split('/');
  const len = Number(lenStr);
  if (len === 0) return true;
  const mask = (0xffffffff << (32 - len)) >>> 0;
  return ((ipToInt(net) & mask) >>> 0) === ((ipToInt(ip) & mask) >>> 0);
}

export function lpmLookup(routes, ip) {
  let best = null;
  let bestLen = -1;
  for (const r of routes) {
    const len = Number(r.cidr.split('/')[1]);
    if (cidrContains(r.cidr, ip) && len > bestLen) {
      bestLen = len;
      best = r.nextHop;
    }
  }
  return best;
}

/* ============================================================================
 * NODE 1: IPv4 Longest-Prefix-Match (LPM) CIDR Routing Classifier
 * ========================================================================== */
function buildLpmPuzzle(prng) {
  const baseA = prng.nextInt(10, 90);
  const baseB = prng.nextInt(16, 120) & ~3; // /22 aligned third octet

  const hops = prng.shuffle(['NH-ALPHA', 'NH-BRAVO', 'NH-CHARLIE', 'NH-DELTA', 'NH-ECHO', 'NH-FOXTROT']);
  const routes = prng.shuffle([
    { cidr: '0.0.0.0/0', nextHop: hops[0] },
    { cidr: `10.${baseA}.0.0/16`, nextHop: hops[1] },
    { cidr: `10.${baseA}.${baseB}.0/22`, nextHop: hops[2] },
    { cidr: `10.${baseA}.${baseB + 2}.0/24`, nextHop: hops[3] },
    { cidr: `10.${baseA}.${baseB + 2}.128/25`, nextHop: hops[4] },
    { cidr: `10.${baseA}.${baseB + 2}.192/26`, nextHop: hops[5] },
    { cidr: `10.${baseA}.${baseB + 2}.224/28`, nextHop: hops[1] },
    { cidr: `10.${baseA}.${baseB + 1}.64/26`, nextHop: hops[4] },
    { cidr: `172.16.${baseB}.0/23`, nextHop: hops[3] },
    { cidr: `172.16.${baseB + 1}.128/25`, nextHop: hops[5] },
  ]);

  const probes = [
    `10.${baseA}.${baseB + 2}.231`,
    `10.${baseA}.${baseB + 2}.199`,
    `10.${baseA}.${baseB + 2}.140`,
    `10.${baseA}.${baseB + 1}.95`,
    `172.16.${baseB + 1}.200`,
    `198.51.100.${prng.nextInt(10, 240)}`,
  ];

  const expectedHops = probes.map((ip) => lpmLookup(routes, ip));
  return { routes, probes, hopOptions: [...hops].sort(), expectedHops };
}

/* ============================================================================
 * NODE 2: Authentic RFC 1035 Binary DNS Capture with 0xC0 Compression Pointers
 * ========================================================================== */
export function encodeDnsName(name) {
  const labels = name.replace(/\.$/, '').split('.').filter(Boolean);
  const parts = [];
  for (const lbl of labels) {
    const b = Buffer.from(lbl.toLowerCase(), 'ascii');
    parts.push(Buffer.from([b.length]), b);
  }
  parts.push(Buffer.from([0x00]));
  return Buffer.concat(parts);
}

function buildDnsPacket({ txid, isResponse, rcode, qname, qtype, answerText, usePointer }) {
  const hdr = Buffer.alloc(12);
  hdr.writeUInt16BE(txid & 0xffff, 0);
  const flags = (isResponse ? 0x8180 : 0x0100) | (rcode & 0x0f);
  hdr.writeUInt16BE(flags, 2);
  hdr.writeUInt16BE(1, 4); // QDCOUNT = 1
  hdr.writeUInt16BE(isResponse && answerText ? 1 : 0, 6); // ANCOUNT
  hdr.writeUInt16BE(0, 8);
  hdr.writeUInt16BE(0, 10);

  const qnameBuf = encodeDnsName(qname);
  const qTail = Buffer.alloc(4);
  qTail.writeUInt16BE(qtype, 0);
  qTail.writeUInt16BE(1, 2); // CLASS IN

  if (!isResponse || !answerText) {
    return Buffer.concat([hdr, qnameBuf, qTail]);
  }

  // Answer RR using genuine RFC 1035 0xC0 compression pointer to offset 12 (QNAME)!
  const ansName = usePointer ? Buffer.from([0xc0, 0x0c]) : qnameBuf;
  const txtBytes = Buffer.from(answerText, 'utf8');
  const rdata = qtype === 16 ? Buffer.concat([Buffer.from([txtBytes.length]), txtBytes]) : Buffer.from([10, 27, 0, 1]);
  const ansMeta = Buffer.alloc(10);
  ansMeta.writeUInt16BE(qtype, 0);
  ansMeta.writeUInt16BE(1, 2);
  ansMeta.writeUInt32BE(300, 4);
  ansMeta.writeUInt16BE(rdata.length, 8);

  return Buffer.concat([hdr, qnameBuf, qTail, ansName, ansMeta, rdata]);
}

export function buildDnsWireCapture(teamId) {
  const sec = getDnsLabTeamSecrets(teamId);
  const prng = new DeterministicPrng(
    crypto.createHash('sha256').update(`${sec.seedHex}:dnswire`).digest('hex')
  );

  const packets = [];
  // 5 authentic TXT responses for <shard>.<zoneApex> with txid = (dnsTxMask ^ idx)
  for (let idx = 0; idx < 5; idx++) {
    const shard = sec.dnsWireToken.slice(idx * 4, (idx + 1) * 4);
    const txid = (sec.dnsTxMask ^ idx) & 0xffff;
    packets.push(
      buildDnsPacket({
        txid,
        isResponse: true,
        rcode: 0,
        qname: `node${idx}.${sec.zoneApex}`,
        qtype: 16, // TXT
        answerText: `shard=${shard}`,
        usePointer: true,
      })
    );
  }

  // 3 decoy TXT packets for same zoneApex failing RCODE != 0 or QR == 0
  for (let d = 0; d < 3; d++) {
    packets.push(
      buildDnsPacket({
        txid: (sec.dnsTxMask ^ d) & 0xffff,
        isResponse: d !== 0, // d=0 is query (QR=0), d=1,2 have RCODE=3 (NXDOMAIN)!
        rcode: d === 0 ? 0 : 3,
        qname: `node${d}.${sec.zoneApex}`,
        qtype: 16,
        answerText: `shard=dead`,
        usePointer: true,
      })
    );
  }

  // 10 realistic background A / TXT decoy packets on other zones
  for (let n = 0; n < 10; n++) {
    packets.push(
      buildDnsPacket({
        txid: prng.nextUInt32() & 0xffff,
        isResponse: true,
        rcode: 0,
        qname: `svc${n}.decoy${n}.cf27.internal`,
        qtype: n % 2 === 0 ? 1 : 16,
        answerText: `shard=${prng.nextBytes(2).toString('hex')}`,
        usePointer: true,
      })
    );
  }

  const shuffled = prng.shuffle(packets);
  // TCP-DNS framing: uint16BE length || raw RFC 1035 packet
  const framed = shuffled.map((pkt) => {
    const l = Buffer.alloc(2);
    l.writeUInt16BE(pkt.length, 0);
    return Buffer.concat([l, pkt]);
  });
  return Buffer.concat(framed);
}

/* ============================================================================
 * NODE 3: Authentic RFC 8446 Binary TLS 1.3 ClientHello Record Stream
 * ========================================================================== */
function buildTlsExt(type, dataBuf) {
  const h = Buffer.alloc(4);
  h.writeUInt16BE(type, 0);
  h.writeUInt16BE(dataBuf.length, 2);
  return Buffer.concat([h, dataBuf]);
}

function buildTlsClientHello({ sniHost, clientRandom, ciphers, supportedVersions, x25519Key }) {
  // SNI extension (0x0000)
  const hostBuf = Buffer.from(sniHost, 'ascii');
  const sniEntry = Buffer.alloc(3 + hostBuf.length);
  sniEntry[0] = 0x00; // host_name
  sniEntry.writeUInt16BE(hostBuf.length, 1);
  hostBuf.copy(sniEntry, 3);
  const sniList = Buffer.alloc(2 + sniEntry.length);
  sniList.writeUInt16BE(sniEntry.length, 0);
  sniEntry.copy(sniList, 2);
  const extSni = buildTlsExt(0x0000, sniList);

  // supported_versions extension (0x002B)
  const svBuf = Buffer.alloc(1 + supportedVersions.length * 2);
  svBuf[0] = supportedVersions.length * 2;
  supportedVersions.forEach((v, i) => svBuf.writeUInt16BE(v, 1 + i * 2));
  const extSv = buildTlsExt(0x002b, svBuf);

  // key_share extension (0x0033) with X25519 (0x001D)
  const ksEntry = Buffer.alloc(4 + x25519Key.length);
  ksEntry.writeUInt16BE(0x001d, 0);
  ksEntry.writeUInt16BE(x25519Key.length, 2);
  x25519Key.copy(ksEntry, 4);
  const ksList = Buffer.alloc(2 + ksEntry.length);
  ksList.writeUInt16BE(ksEntry.length, 0);
  ksEntry.copy(ksList, 2);
  const extKs = buildTlsExt(0x0033, ksList);

  const allExts = Buffer.concat([extSni, extSv, extKs]);
  const extsLen = Buffer.alloc(2);
  extsLen.writeUInt16BE(allExts.length, 0);

  const csBuf = Buffer.alloc(2 + ciphers.length * 2);
  csBuf.writeUInt16BE(ciphers.length * 2, 0);
  ciphers.forEach((c, i) => csBuf.writeUInt16BE(c, 2 + i * 2));

  const chBody = Buffer.concat([
    Buffer.from([0x03, 0x03]), // legacy_version TLS 1.2
    clientRandom,              // 32 bytes
    Buffer.from([0x00]),       // empty session_id
    csBuf,                     // cipher_suites
    Buffer.from([0x01, 0x00]), // legacy_compression_methods = [null]
    extsLen,
    allExts,
  ]);

  const hsHdr = Buffer.alloc(4);
  hsHdr[0] = 0x01; // ClientHello
  hsHdr[1] = (chBody.length >>> 16) & 0xff;
  hsHdr[2] = (chBody.length >>> 8) & 0xff;
  hsHdr[3] = chBody.length & 0xff;
  const hs = Buffer.concat([hsHdr, chBody]);

  const recHdr = Buffer.alloc(5);
  recHdr[0] = 0x16; // Handshake
  recHdr.writeUInt16BE(0x0301, 1);
  recHdr.writeUInt16BE(hs.length, 3);
  return Buffer.concat([recHdr, hs]);
}

export function buildTlsCapture(teamId) {
  const sec = getDnsLabTeamSecrets(teamId);
  const prng = new DeterministicPrng(
    crypto.createHash('sha256').update(`${sec.seedHex}:tls`).digest('hex')
  );

  const targetSni = `edge.${sec.zoneApex}`;
  const records = [];

  // 1 Authentic TLS 1.3 ClientHello matching SNI + 0x0304 + cipher 0x1302
  records.push(
    buildTlsClientHello({
      sniHost: targetSni,
      clientRandom: sec.tlsClientRandom,
      ciphers: [0x1301, 0x1302, 0x1303],
      supportedVersions: [0x0304, 0x0303],
      x25519Key: sec.tlsX25519Key,
    })
  );

  // 7 Decoy ClientHello records failing SNI, TLS 1.3 version, or cipher 0x1302
  for (let i = 0; i < 7; i++) {
    records.push(
      buildTlsClientHello({
        sniHost: i % 3 === 0 ? `cdn${i}.${sec.zoneApex}` : targetSni,
        clientRandom: prng.nextBytes(32),
        ciphers: i % 3 === 1 ? [0x1301, 0x1303] : [0x1301, 0x1302],
        supportedVersions: i % 3 === 2 ? [0x0303, 0x0302] : [0x0304, 0x0303],
        x25519Key: prng.nextBytes(32),
      })
    );
  }

  return Buffer.concat(prng.shuffle(records));
}

/* ============================================================================
 * NODE 4: VLSM Contiguous Subnetting + RFC 4291 IPv6 Modified EUI-64
 * ========================================================================== */
function buildSubnetPuzzle(prng) {
  const oct2 = prng.nextInt(20, 220);
  const oct3 = prng.nextInt(4, 240) & ~3; // /22 aligned!
  const parentCidr = `10.${oct2}.${oct3}.0/22`;

  // 4 Dept sizes (presented shuffled; VLSM allocates largest-first!)
  // A: 200..240 -> /24 (256), B: 90..115 -> /25 (128), C: 40..55 -> /26 (64), D: 10..13 -> /28 (16)
  const reqs = [
    { dept: 'Dept-A', hosts: prng.nextInt(195, 245) },
    { dept: 'Dept-B', hosts: prng.nextInt(88, 118) },
    { dept: 'Dept-C', hosts: prng.nextInt(38, 56) },
    { dept: 'Dept-D', hosts: prng.nextInt(9, 13) },
  ];

  // Allocate largest-first:
  const sorted = [...reqs].sort((a, b) => b.hosts - a.hosts);
  let cursor = ipToInt(`10.${oct2}.${oct3}.0`);
  let deptDCidr = '';
  for (const r of sorted) {
    let bits = 2;
    while ((1 << bits) - 2 < r.hosts) bits++;
    const block = 1 << bits;
    const prefixLen = 32 - bits;
    const cidr = `${intToIp(cursor)}/${prefixLen}`;
    if (r.dept === 'Dept-D') deptDCidr = cidr;
    cursor = (cursor + block) >>> 0;
  }

  // RFC 4291 Modified EUI-64 from 48-bit MAC
  const mac = prng.nextBytes(6);
  const macStr = Array.from(mac, (b) => b.toString(16).padStart(2, '0')).join(':');
  const eui = Buffer.from([mac[0] ^ 0x02, mac[1], mac[2], 0xff, 0xfe, mac[3], mac[4], mac[5]]);
  const eui64Hex = eui.toString('hex');

  return {
    parentCidr,
    requirements: prng.shuffle(reqs),
    deptDCidr,
    macAddress: macStr,
    eui64Hex,
  };
}

/* ============================================================================
 * NODE 5: RFC 4034 DNSSEC KeyTag (Appendix B) & DS SHA-256 Digest
 * ========================================================================== */
export function computeDnssecKeyTag(rdataBuf) {
  let ac = 0;
  for (let i = 0; i < rdataBuf.length; i++) {
    ac += i & 1 ? rdataBuf[i] : rdataBuf[i] << 8;
  }
  ac += (ac >>> 16) & 0xffff;
  return ac & 0xffff;
}

export function computeDnssecDsSha256(ownerName, rdataBuf) {
  const wireOwner = encodeDnsName(ownerName.toLowerCase());
  return crypto.createHash('sha256').update(Buffer.concat([wireOwner, rdataBuf])).digest('hex');
}

function buildDnssecPuzzle(prng, zoneApex) {
  const makeKey = (flags) => {
    const pubKey = prng.nextBytes(64); // ECDSAP256SHA256 (alg 13) raw 64B key
    const rdata = Buffer.alloc(4 + pubKey.length);
    rdata.writeUInt16BE(flags, 0);
    rdata[2] = 3; // protocol = 3
    rdata[3] = 13; // algorithm = 13 (ECDSAP256SHA256)
    pubKey.copy(rdata, 4);
    const keyTag = computeDnssecKeyTag(rdata);
    const dsSha256 = computeDnssecDsSha256(zoneApex, rdata);
    return {
      flags,
      protocol: 3,
      algorithm: 13,
      publicKeyBase64: pubKey.toString('base64'),
      keyTag,
      dsSha256,
    };
  };

  const activeKsk = makeKey(257);
  const keys = prng.shuffle([activeKsk, makeKey(257), makeKey(256), makeKey(256)]);

  return {
    ownerName: zoneApex,
    publishedDsHintPrefix: activeKsk.dsSha256.slice(0, 8),
    activeKeyTag: activeKsk.keyTag,
    activeDsPrefix16: activeKsk.dsSha256.slice(0, 16),
    rrset: keys.map(({ flags, protocol, algorithm, publicKeyBase64 }) => ({
      flags,
      protocol,
      algorithm,
      publicKeyBase64,
    })),
  };
}

/* ============================================================================
 * MASTER PER-TEAM DERIVATION
 * ========================================================================== */
export function getDnsLabTeamSecrets(teamId) {
  const pepper = process.env.FLAG_PEPPER || 'cyberfest-2027-dev-pepper-change-me';
  const seedHex = crypto
    .createHmac('sha256', pepper)
    .update(`dns-labyrinth:v1:${String(teamId).trim()}`)
    .digest('hex');

  const prng = new DeterministicPrng(seedHex);

  // Node 1: LPM CIDR + zoneApex & dnsTxMask
  const lpm = buildLpmPuzzle(prng);
  const zoneApex = `z${prng.nextBytes(2).toString('hex')}.cf27.internal`;
  const dnsTxMask = prng.nextUInt32() & 0xffff;
  const dnsTxMaskHex = dnsTxMask.toString(16).padStart(4, '0');

  // Node 2: DNS wire 20-hex token
  const dnsWireToken = prng.nextBytes(10).toString('hex');

  // Node 3: TLS 1.3 ClientHello random & X25519 key
  const tlsClientRandom = prng.nextBytes(32);
  const tlsX25519Key = prng.nextBytes(32);
  const clientRandomPrefix = tlsClientRandom.subarray(0, 6).toString('hex');
  const x25519KeyPrefix = tlsX25519Key.subarray(0, 6).toString('hex');

  // Node 4: VLSM + IPv6 EUI-64
  const subnet = buildSubnetPuzzle(prng);

  // Node 5: DNSSEC KeyTag + DS SHA-256
  const dnssec = buildDnssecPuzzle(prng, zoneApex);

  // Node 6: Root Resolver Trust-Anchor HMAC-SHA256
  const resKey = crypto
    .createHash('sha256')
    .update(`DNSLAB:${zoneApex}:${dnsWireToken}:${clientRandomPrefix}`)
    .digest();
  const resMsg = `${x25519KeyPrefix}|${subnet.deptDCidr}|${subnet.eui64Hex}|${dnssec.activeKeyTag}|${dnssec.activeDsPrefix16}`;
  const finalResolverMac = crypto.createHmac('sha256', resKey).update(resMsg).digest('hex');

  return {
    seedHex,
    lpm,
    zoneApex,
    dnsTxMask,
    dnsTxMaskHex,
    dnsWireToken,
    tlsClientRandom,
    tlsX25519Key,
    clientRandomPrefix,
    x25519KeyPrefix,
    subnet,
    dnssec,
    finalResolverMac,
  };
}
