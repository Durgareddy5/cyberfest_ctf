import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
  escapeHtml,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'aether-mesh',
  node: 'aperture',
  entryLabel: '16-QAM Lock',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Concentric Waveguide Core', 360);

  const ingressSec = Number(ctx.data.ingressSector || 0);
  const terminals = ctx.data.terminals || [];
  const rings = ctx.data.rings || [];
  const angles = rings.map((r) => Number(r.initAngle || 0));

  const canvas = document.getElementById('waveguide-canvas');
  const g = canvas.getContext('2d');
  const hudHaz = document.getElementById('hud-wg-hazard');
  const hudTerm = document.getElementById('hud-wg-term');
  const ctrlMount = document.getElementById('wg-ring-controls');

  function traceLocal() {
    const localOf = (r, w) => (((w - angles[r]) % 12) + 12) % 12;
    const secOf = (r, w) => rings[r].sectors[localOf(r, w)];
    const energized = new Set();
    const queue = [];
    let hitTrap = false;
    const hitTerms = new Set();

    if (secOf(0, ingressSec).outerOpen) {
      energized.add(`0:${ingressSec}`);
      queue.push({ r: 0, w: ingressSec });
    }
    while (queue.length) {
      const { r, w } = queue.shift();
      const s = secOf(r, w);
      if (s.trap) hitTrap = true;
      const wCW = (w + 1) % 12;
      if (!s.wallCW && !energized.has(`${r}:${wCW}`)) {
        energized.add(`${r}:${wCW}`); queue.push({ r, w: wCW });
      }
      const wCCW = (w + 11) % 12;
      if (!secOf(r, wCCW).wallCW && !energized.has(`${r}:${wCCW}`)) {
        energized.add(`${r}:${wCCW}`); queue.push({ r, w: wCCW });
      }
      if (s.innerOpen) {
        if (r < 3 && secOf(r + 1, w).outerOpen && !energized.has(`${r + 1}:${w}`)) {
          energized.add(`${r + 1}:${w}`); queue.push({ r: r + 1, w });
        } else if (r === 3) {
          const t = terminals.find((tm) => tm.sector === w);
          if (t) hitTerms.add(t.id);
        }
      }
      if (s.outerOpen && r > 0 && secOf(r - 1, w).innerOpen && !energized.has(`${r - 1}:${w}`)) {
        energized.add(`${r - 1}:${w}`); queue.push({ r: r - 1, w });
      }
    }
    return { energized, hitTrap, hitTerms: Array.from(hitTerms) };
  }

  let sim = traceLocal();

  function refresh() {
    sim = traceLocal();
    hudHaz.textContent = sim.hitTrap ? 'SHORTED (TRAP!)' : 'CLEAN';
    hudHaz.className = sim.hitTrap ? 'crimson' : 'mint';
    hudTerm.textContent = sim.hitTerms.length ? sim.hitTerms.join(', ') : 'NONE';
    hudTerm.className = sim.hitTerms.length && !sim.hitTrap ? 'mint' : 'amber';
    for (let i = 0; i < 4; i++) {
      const el = document.getElementById(`wg-ang-${i}`);
      if (el) el.textContent = `${angles[i] * 30}°`;
    }
    renderLab();
  }

  ctrlMount.innerHTML = [0, 1, 2, 3]
    .map(
      (i) => `
      <div class="am-ring-card">
        <div class="ice" style="font-size:0.72rem;letter-spacing:0.08em">RING R${i}</div>
        <div style="font-size:0.68rem;color:var(--text-muted);margin-top:3px">ANGLE: <strong id="wg-ang-${i}" class="amber">0°</strong></div>
        <div class="am-ring-btns">
          <button type="button" data-r="${i}" data-d="-1">⟲</button>
          <button type="button" data-r="${i}" data-d="1">⟳</button>
        </div>
      </div>
    `
    )
    .join('');

  ctrlMount.querySelectorAll('button[data-r]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const r = Number(btn.dataset.r);
      const d = Number(btn.dataset.d);
      angles[r] = (((angles[r] + d) % 12) + 12) % 12;
      soundFX.click?.();
      refresh();
    });
  });

  document.getElementById('btn-reset-wg').addEventListener('click', () => {
    rings.forEach((r, i) => { angles[i] = Number(r.initAngle || 0); });
    refresh();
  });

  function renderLab() {
    const W = canvas.width;
    const H = canvas.height;
    const cx = W * 0.5;
    const cy = H * 0.5;
    const secAng = (Math.PI * 2) / 12;
    const baseOffset = -Math.PI / 2 - secAng * 0.5; // Sector 0 centered at 12 o'clock

    g.fillStyle = '#03060a';
    g.fillRect(0, 0, W, H);

    // Outer RF Ingress Feed Arrow at 12 o'clock
    g.fillStyle = '#5CE1B8';
    g.beginPath();
    g.moveTo(cx, 26); g.lineTo(cx - 8, 12); g.lineTo(cx + 8, 12); g.closePath();
    g.fill();
    g.font = '700 10px "IBM Plex Mono", monospace';
    g.textAlign = 'center';
    g.fillText('RF IN', cx, 42);

    // Ring radii: R0 (outer) -> R3 (inner)
    const radii = [
      { rOut: 196, rIn: 162 },
      { rOut: 162, rIn: 128 },
      { rOut: 128, rIn: 94 },
      { rOut: 94, rIn: 60 },
    ];

    for (let r = 0; r < 4; r++) {
      const { rOut, rIn } = radii[r];
      const rMid = (rOut + rIn) * 0.5;

      for (let w = 0; w < 12; w++) {
        const local = (((w - angles[r]) % 12) + 12) % 12;
        const sec = rings[r].sectors[local];
        const a0 = baseOffset + w * secAng;
        const a1 = a0 + secAng;
        const aMid = (a0 + a1) * 0.5;
        const lit = sim.energized.has(`${r}:${w}`);

        // Fill energized sector arc
        g.beginPath();
        g.arc(cx, cy, rOut - 1, a0, a1);
        g.arc(cx, cy, rIn + 1, a1, a0, true);
        g.closePath();
        if (lit) {
          g.fillStyle = sim.hitTrap ? 'rgba(255, 90, 110, 0.28)' : 'rgba(134, 190, 206, 0.26)';
        } else {
          g.fillStyle = '#080c13';
        }
        g.fill();

        // Draw outer circular boundary wall (gap if outerOpen!)
        if (!sec.outerOpen) {
          g.strokeStyle = 'rgba(134, 190, 206, 0.55)';
          g.lineWidth = 2.6;
          g.beginPath();
          g.arc(cx, cy, rOut, a0, a1);
          g.stroke();
        } else {
          // Subtle glowing portal ticks
          g.strokeStyle = lit ? '#5CE1B8' : 'rgba(92, 225, 184, 0.35)';
          g.lineWidth = 2;
          g.beginPath();
          g.arc(cx, cy, rOut, a0 + 0.14, a1 - 0.14);
          g.stroke();
        }

        // Draw inner circular boundary wall on R3 (or gaps for innerOpen)
        if (!sec.innerOpen) {
          g.strokeStyle = 'rgba(134, 190, 206, 0.45)';
          g.lineWidth = 2.4;
          g.beginPath();
          g.arc(cx, cy, rIn, a0, a1);
          g.stroke();
        }

        // Draw radial baffle wall on CW edge
        if (sec.wallCW) {
          g.strokeStyle = '#d4a94e';
          g.lineWidth = 3;
          g.beginPath();
          g.moveTo(cx + Math.cos(a1) * rIn, cy + Math.sin(a1) * rIn);
          g.lineTo(cx + Math.cos(a1) * rOut, cy + Math.sin(a1) * rOut);
          g.stroke();
        }

        // Crimson hazard trap icon
        if (sec.trap) {
          const tx = cx + Math.cos(aMid) * rMid;
          const ty = cy + Math.sin(aMid) * rMid;
          g.fillStyle = '#ff5a6e';
          g.beginPath();
          g.arc(tx, ty, 6, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = '#060709';
          g.font = '700 9px "IBM Plex Mono", monospace';
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText('!', tx, ty + 0.5);
        }
      }
    }

    // Central Core Hub + 4 Terminals (T0, T1, T2, T3)
    g.fillStyle = '#070b11';
    g.beginPath(); g.arc(cx, cy, 58, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(134, 190, 206, 0.35)'; g.lineWidth = 1.6; g.stroke();

    for (const tm of terminals) {
      const aMid = baseOffset + (tm.sector + 0.5) * secAng;
      const tx = cx + Math.cos(aMid) * 40;
      const ty = cy + Math.sin(aMid) * 40;
      const hit = sim.hitTerms.includes(tm.id);
      g.fillStyle = hit ? (sim.hitTrap ? '#ff5a6e' : '#5CE1B8') : '#121a24';
      g.strokeStyle = hit ? '#ffffff' : '#86BECE';
      g.lineWidth = 1.6;
      g.beginPath(); g.arc(tx, ty, 13, 0, Math.PI * 2); g.fill(); g.stroke();
      g.fillStyle = hit ? '#05080c' : '#cde6f0';
      g.font = '700 10px "IBM Plex Mono", monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(tm.id, tx, ty + 0.5);
    }
  }

  refresh();

  document.getElementById('aperture-verify-btn').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const fb = document.getElementById('node-feedback');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/aether-mesh?node=aperture', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { ringAngles: angles },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }

      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      soundFX.flagCorrect();
      triggerFlagBurst(btn, true);
      document.getElementById('direct-flag-input').value = res.flag;

      document.getElementById('flag-reveal-mount').innerHTML = `
        <div class="flag-reveal-box">
          <div class="font-mono gold" style="font-size:0.78rem;letter-spacing:0.18em">UNIQUE TEAM-BOUND FLAG</div>
          <div class="flag-reveal-code">${escapeHtml(res.flag)}</div>
          <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
            <button type="button" id="btn-instant-submit" class="cf-btn cf-ice-btn">Submit Flag Now →</button>
            <button type="button" id="btn-copy-flag" class="cf-btn cf-solid">Copy Flag</button>
          </div>
        </div>
      `;

      document.getElementById('btn-copy-flag').addEventListener('click', () => {
        navigator.clipboard?.writeText(res.flag);
        showToast({ title: 'COPIED', message: res.flag, severity: 'info' });
      });
      document.getElementById('btn-instant-submit').addEventListener('click', (e2) => {
        ctx.submitFlag(res.flag, e2.currentTarget);
      });
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
