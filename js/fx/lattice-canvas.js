/**
 * CyberFest 2027 — Interactive 3D-Projected Orbital Attack-Surface Lattice.
 * Inspired by cyberfest.in's `NET · 17 NODES · 1 FLAG` radar & elevated into a living 3D lattice.
 */

const DOMAIN_SLOTS = ['web', 'crypto', 'pwn', 'rev', 'forensics', 'network', 'osint'];

export class OrbitalLattice {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    if (!canvas) return;
    this.ctx = canvas.getContext('2d');
    this.mode = opts.mode || 'ambient'; // 'ambient' | 'hero'
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = 0;
    this.height = 0;

    this.mouse = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5, active: false };
    this.rotX = 0.25;
    this.rotY = 0;
    this.targetRotSpeed = 0.0022;
    this.focusedDomain = null;
    this.waves = [];
    this.packets = [];

    this.nodes = [];
    this.edges = [];
    this.stars = [];

    this.buildGeometry();
    this.resize();
    this.bindEvents();
    this.running = true;
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  buildGeometry() {
    // 1. Core DDC Nucleus
    this.nodes.push({ id: 'core', x: 0, y: 0, z: 0, radius: 5.2, kind: 'core', label: 'DDC//CORE' });

    // 2. Inner ring: 7 Domain Hubs arranged on a Fibonacci sphere
    const phi = Math.PI * (3 - Math.sqrt(5));
    DOMAIN_SLOTS.forEach((dom, i) => {
      const y = 1 - (i / (DOMAIN_SLOTS.length - 1)) * 1.4 - 0.3;
      const rAtY = Math.sqrt(Math.max(0.05, 1 - y * y));
      const theta = phi * i * 2.2;
      const R = 175;
      this.nodes.push({
        id: dom,
        domain: dom,
        x: Math.cos(theta) * rAtY * R,
        y: y * R * 0.72,
        z: Math.sin(theta) * rAtY * R,
        radius: 3.4,
        kind: 'domain',
        label: dom.toUpperCase(),
      });
    });

    // 3. Outer shell: 28 satellite challenge/telemetry nodes
    const outerCount = 28;
    for (let i = 0; i < outerCount; i++) {
      const y = 1 - (i / (outerCount - 1)) * 2;
      const rAtY = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = phi * i;
      const R = 290 + (i % 3) * 32;
      this.nodes.push({
        id: `sat-${i}`,
        domain: DOMAIN_SLOTS[i % DOMAIN_SLOTS.length],
        x: Math.cos(theta) * rAtY * R,
        y: y * R * 0.78,
        z: Math.sin(theta) * rAtY * R,
        radius: 1.7 + (i % 2) * 0.6,
        kind: 'sat',
      });
    }

    // 4. Edges: core -> domains, domain -> neighboring domains, satellites -> nearest domain + nearest neighbor
    for (let i = 1; i <= 7; i++) {
      this.edges.push([0, i, 'core']);
      this.edges.push([i, ((i) % 7) + 1, 'ring']);
    }

    for (let i = 8; i < this.nodes.length; i++) {
      const sat = this.nodes[i];
      const domIdx = 1 + DOMAIN_SLOTS.indexOf(sat.domain);
      this.edges.push([domIdx, i, 'branch']);

      // Connect to 2 nearest satellites for crisp geodesic lattice
      let nearest = [];
      for (let j = 8; j < this.nodes.length; j++) {
        if (i === j) continue;
        const dx = sat.x - this.nodes[j].x;
        const dy = sat.y - this.nodes[j].y;
        const dz = sat.z - this.nodes[j].z;
        nearest.push({ j, d: dx * dx + dy * dy + dz * dz });
      }
      nearest.sort((a, b) => a.d - b.d);
      nearest.slice(0, 2).forEach(({ j }) => {
        if (i < j) this.edges.push([i, j, 'mesh']);
      });
    }

    // 5. Ambient deep-space dust stars
    for (let i = 0; i < 90; i++) {
      this.stars.push({
        x: Math.random(),
        y: Math.random(),
        r: Math.random() * 1.25 + 0.3,
        a: Math.random() * 0.35 + 0.08,
        twinkle: Math.random() * Math.PI * 2,
      });
    }

    // Seed initial glowing data packets
    for (let i = 0; i < 16; i++) {
      this.spawnPacket();
    }
  }

  spawnPacket(preferDomain = null) {
    let candidates = this.edges;
    if (preferDomain) {
      const domEdges = this.edges.filter(([a, b]) => {
        const na = this.nodes[a];
        const nb = this.nodes[b];
        return na.domain === preferDomain || nb.domain === preferDomain;
      });
      if (domEdges.length) candidates = domEdges;
    }
    const edge = candidates[Math.floor(Math.random() * candidates.length)];
    if (!edge) return;
    this.packets.push({
      a: edge[0],
      b: edge[1],
      t: Math.random() * 0.3,
      speed: 0.006 + Math.random() * 0.011,
      reverse: Math.random() > 0.5,
      color: preferDomain ? '#B4E2EF' : '#86BECE',
    });
  }

  focusDomain(domainId) {
    this.focusedDomain = domainId || null;
    if (domainId) {
      this.targetRotSpeed = 0.0055;
      for (let i = 0; i < 4; i++) this.spawnPacket(domainId);
    } else {
      this.targetRotSpeed = 0.0022;
    }
  }

  pulse(color = '#86BECE') {
    this.waves.push({ r: 10, maxR: Math.max(this.width, this.height) * 0.55, alpha: 0.55, color });
    for (let i = 0; i < 6; i++) this.spawnPacket(this.focusedDomain);
  }

  resize() {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  bindEvents() {
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('mousemove', (e) => {
      this.mouse.tx = e.clientX / Math.max(1, this.width);
      this.mouse.ty = e.clientY / Math.max(1, this.height);
      this.mouse.active = true;
    });
  }

  project(node, cx, cy, scale) {
    const cosY = Math.cos(this.rotY);
    const sinY = Math.sin(this.rotY);
    const cosX = Math.cos(this.rotX);
    const sinX = Math.sin(this.rotX);

    // Rotate Y
    const x1 = node.x * cosY - node.z * sinY;
    const z1 = node.x * sinY + node.z * cosY;
    // Rotate X
    const y2 = node.y * cosX - z1 * sinX;
    const z2 = node.y * sinX + z1 * cosX;

    const fov = 760;
    const persp = fov / (fov + z2 + 320);
    return {
      x: cx + x1 * scale * persp,
      y: cy + y2 * scale * persp,
      z: z2,
      p: persp,
    };
  }

  loop(time) {
    if (!this.running) return;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    // Smooth mouse parallax
    this.mouse.x += (this.mouse.tx - this.mouse.x) * 0.045;
    this.mouse.y += (this.mouse.ty - this.mouse.y) * 0.045;

    this.rotY += this.targetRotSpeed + (this.mouse.x - 0.5) * 0.003;
    const desiredRotX = 0.22 + (this.mouse.y - 0.5) * 0.45;
    this.rotX += (desiredRotX - this.rotX) * 0.04;

    // 1. Subtle starfield
    for (const s of this.stars) {
      const a = s.a * (0.65 + 0.35 * Math.sin(time * 0.0012 + s.twinkle));
      ctx.fillStyle = `rgba(240, 240, 235, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(s.x * this.width, s.y * this.height, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Center slightly right on hero desktop for asymmetric editorial balance
    const cx = this.mode === 'hero' && this.width > 980 ? this.width * 0.68 : this.width * 0.52;
    const cy = this.mode === 'hero' ? this.height * 0.48 : this.height * 0.46;
    const scale = Math.min(this.width, this.height) / 760;

    // Subtle concentric tactical radar rings around projection center
    ctx.save();
    ctx.strokeStyle = 'rgba(134, 190, 206, 0.055)';
    ctx.lineWidth = 1;
    [130, 245, 360].forEach((r) => {
      ctx.beginPath();
      ctx.arc(cx, cy, r * scale, 0, Math.PI * 2);
      ctx.stroke();
    });
    ctx.restore();

    // Project all nodes
    const projected = this.nodes.map((n) => this.project(n, cx, cy, scale));

    // 2. Draw impulse shockwaves
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      w.r += 9;
      w.alpha *= 0.94;
      ctx.strokeStyle = w.color;
      ctx.globalAlpha = Math.max(0, w.alpha);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(cx, cy, w.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
      if (w.alpha < 0.015 || w.r > w.maxR) this.waves.splice(i, 1);
    }

    // 3. Draw edges
    for (const [ai, bi, kind] of this.edges) {
      const pa = projected[ai];
      const pb = projected[bi];
      const na = this.nodes[ai];
      const nb = this.nodes[bi];
      const isFocused =
        this.focusedDomain && (na.domain === this.focusedDomain || nb.domain === this.focusedDomain);

      const depthAlpha = Math.max(0.05, Math.min(1, (pa.p + pb.p) * 0.5));
      let alpha = kind === 'core' ? 0.18 : kind === 'ring' ? 0.14 : 0.08;
      if (isFocused) alpha = 0.46;

      ctx.strokeStyle = isFocused
        ? `rgba(180, 226, 239, ${(alpha * depthAlpha).toFixed(3)})`
        : `rgba(134, 190, 206, ${(alpha * depthAlpha).toFixed(3)})`;
      ctx.lineWidth = isFocused ? 1.25 : 0.8;
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.stroke();
    }

    // 4. Draw live packet pulses traveling along edges
    for (let i = this.packets.length - 1; i >= 0; i--) {
      const pkt = this.packets[i];
      pkt.t += pkt.speed;
      if (pkt.t >= 1) {
        this.packets.splice(i, 1);
        this.spawnPacket(this.focusedDomain);
        continue;
      }
      const prog = pkt.reverse ? 1 - pkt.t : pkt.t;
      const pa = projected[pkt.a];
      const pb = projected[pkt.b];
      const x = pa.x + (pb.x - pa.x) * prog;
      const y = pa.y + (pb.y - pa.y) * prog;
      const trailT = Math.max(0, Math.min(1, prog + (pkt.reverse ? 0.12 : -0.12)));
      const tx = pa.x + (pb.x - pa.x) * trailT;
      const ty = pa.y + (pb.y - pa.y) * trailT;

      const grad = ctx.createLinearGradient(tx, ty, x, y);
      grad.addColorStop(0, 'rgba(134, 190, 206, 0)');
      grad.addColorStop(1, pkt.color);
      ctx.strokeStyle = grad;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(x, y);
      ctx.stroke();

      ctx.fillStyle = '#F0F0EB';
      ctx.beginPath();
      ctx.arc(x, y, 2, 0, Math.PI * 2);
      ctx.fill();
    }

    // 5. Draw nodes sorted back-to-front
    const order = projected
      .map((p, idx) => ({ p, idx, node: this.nodes[idx] }))
      .sort((a, b) => b.p.z - a.p.z);

    for (const { p, node } of order) {
      const isFocused = this.focusedDomain && node.domain === this.focusedDomain;
      const r = node.radius * p.p * (isFocused ? 1.55 : 1);

      if (node.kind === 'core') {
        const g = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, 26);
        g.addColorStop(0, 'rgba(134, 190, 206, 0.55)');
        g.addColorStop(1, 'rgba(134, 190, 206, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 26, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#F0F0EB';
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
      } else if (node.kind === 'domain') {
        if (isFocused) {
          ctx.strokeStyle = 'rgba(180, 226, 239, 0.8)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r + 9 + Math.sin(time * 0.008) * 2.5, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = isFocused ? '#F0F0EB' : '#86BECE';
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();

        if (p.p > 0.72 || isFocused) {
          ctx.font = '500 10px "IBM Plex Mono", monospace';
          ctx.fillStyle = isFocused ? 'rgba(240, 240, 235, 0.96)' : 'rgba(134, 190, 206, 0.65)';
          ctx.fillText(node.label, p.x + r + 7, p.y + 3);
        }
      } else {
        ctx.fillStyle = isFocused
          ? 'rgba(180, 226, 239, 0.85)'
          : `rgba(240, 240, 235, ${(0.22 + p.p * 0.35).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    requestAnimationFrame(this.loop);
  }
}

export function initLattice(mode = 'ambient') {
  let canvas = document.getElementById('cf-lattice-canvas');
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.id = 'cf-lattice-canvas';
    document.body.prepend(canvas);
  }
  const instance = new OrbitalLattice(canvas, { mode });
  window.__cfLattice = instance;
  return instance;
}
