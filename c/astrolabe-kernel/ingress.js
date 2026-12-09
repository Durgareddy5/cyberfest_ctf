import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'astrolabe-kernel',
  node: 'ingress',
  entryLabel: 'L1 Cache Lab',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), '2-Way LRU Cache Latency Probe Bench', 360);

  const canvas = document.getElementById('cache-canvas');
  const g = canvas.getContext('2d');
  const stripEl = document.getElementById('cache-set-strip');
  const hudPhase = document.getElementById('hud-phase');
  const hudPrimed = document.getElementById('hud-primed');

  let activePhase = 0;
  const primedSets = new Set();
  const lastProbeByPhase = [null, null, null, null];

  const setBtns = [];
  for (let s = 0; s < 8; s++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ak-set-pill';
    btn.textContent = `SET ${s}`;
    btn.addEventListener('click', () => {
      if (primedSets.has(s)) primedSets.delete(s);
      else primedSets.add(s);
      soundFX.click?.();
      syncStrip();
    });
    stripEl.appendChild(btn);
    setBtns.push(btn);
  }

  function syncStrip() {
    for (let s = 0; s < 8; s++) setBtns[s].classList.toggle('is-primed', primedSets.has(s));
    hudPrimed.textContent = `${primedSets.size} / 8`;
    hudPhase.textContent = `Φ${activePhase}`;
  }

  function renderHistogram() {
    const W = canvas.width;
    const H = canvas.height;
    const PAD_L = 52;
    const PAD_R = 18;
    const PAD_T = 26;
    const PAD_B = 34;
    const plotW = W - PAD_L - PAD_R;
    const plotH = H - PAD_T - PAD_B;

    g.fillStyle = '#03060a';
    g.fillRect(0, 0, W, H);

    // Y-axis reference lines (0, 20, 40, 60 cycles)
    g.font = '500 10px "IBM Plex Mono", monospace';
    for (const cyc of [0, 20, 40, 60]) {
      const y = PAD_T + plotH * (1 - cyc / 64);
      g.strokeStyle = cyc === 20 ? 'rgba(240, 180, 90, 0.38)' : 'rgba(134, 190, 206, 0.12)';
      g.lineWidth = 1;
      g.beginPath(); g.moveTo(PAD_L, y); g.lineTo(W - PAD_R, y); g.stroke();
      g.fillStyle = 'rgba(134, 190, 206, 0.55)';
      g.textAlign = 'right';
      g.textBaseline = 'middle';
      g.fillText(`${cyc}c`, PAD_L - 8, y);
    }

    const probe = lastProbeByPhase[activePhase];
    if (!probe) {
      g.fillStyle = 'rgba(134, 190, 206, 0.55)';
      g.font = '500 12px "IBM Plex Mono", monospace';
      g.textAlign = 'center';
      g.fillText(`Phase Φ${activePhase}: Prime cache sets and click "Trigger Enclave & Probe Latencies".`, W / 2, H / 2);
      return;
    }

    const groupW = plotW / 8;
    const barW = Math.min(26, groupW * 0.34);

    for (let s = 0; s < 8; s++) {
      const info = probe.sets[s];
      const gx = PAD_L + s * groupW + groupW * 0.5;

      const bars = [
        { val: info.way0Cycles, dx: -barW - 2, tag: 'W0' },
        { val: info.way1Cycles, dx: 2, tag: 'W1' },
      ];

      for (const b of bars) {
        const isMiss = b.val >= 20;
        const bh = Math.min(plotH, (b.val / 64) * plotH);
        const by = PAD_T + plotH - bh;
        g.fillStyle = isMiss ? '#F43F5E' : '#5CE1B8';
        g.fillRect(gx + b.dx, by, barW, bh);

        g.fillStyle = isMiss ? '#fda4af' : '#aef4df';
        g.font = '600 9px "IBM Plex Mono", monospace';
        g.textAlign = 'center';
        g.fillText(String(b.val), gx + b.dx + barW * 0.5, by - 7);
      }

      g.fillStyle = '#c8d6df';
      g.font = '600 10px "IBM Plex Mono", monospace';
      g.textAlign = 'center';
      g.fillText(`SET ${s}`, gx, PAD_T + plotH + 16);
    }

    g.fillStyle = 'rgba(240, 180, 90, 0.85)';
    g.font = '600 10px "IBM Plex Mono", monospace';
    g.textAlign = 'left';
    g.fillText(`PHASE Φ${activePhase} LATENCY SPECTRUM (GREEN = L1 HIT · RED = DRAM MISS)`, PAD_L, 12);
  }

  document.querySelectorAll('#cache-phase-grp .ak-seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      activePhase = Number(btn.dataset.phase || 0);
      document.querySelectorAll('#cache-phase-grp .ak-seg-btn').forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      soundFX.click?.();
      syncStrip();
      renderHistogram();
    });
  });

  document.getElementById('btn-prime-all').addEventListener('click', () => {
    for (let s = 0; s < 8; s++) primedSets.add(s);
    soundFX.click?.();
    syncStrip();
  });

  document.getElementById('btn-flush-all').addEventListener('click', () => {
    primedSets.clear();
    soundFX.click?.();
    syncStrip();
  });

  document.getElementById('btn-run-probe').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/astrolabe-kernel?node=ingress&action=probe', {
        method: 'POST',
        body: {
          phase: activePhase,
          primedSets: Array.from(primedSets),
        },
      });
      if (res.probe) {
        lastProbeByPhase[activePhase] = res.probe;
        soundFX.click?.();
        renderHistogram();
      }
    } catch (err) {
      document.getElementById('node-feedback').style.color = 'var(--crimson)';
      document.getElementById('node-feedback').textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });

  syncStrip();
  renderHistogram();

  document.getElementById('ingress-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const footprint = document.getElementById('cache-fp-in').value.trim().replace(/[^0-7]/g, '');
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('ingress-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/astrolabe-kernel?node=ingress', {
        method: 'POST',
        body: { footprint },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'MMU Patchboard');
      if (res.cacheFootprint) ctx.setNote('CACHE FOOTPRINT', res.cacheFootprint);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Open Virtual-Memory MMU Patchboard →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
