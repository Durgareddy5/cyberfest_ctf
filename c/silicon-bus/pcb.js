import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
  escapeHtml,
} from '/c/_shared/mission-core.js';

const NET_NAMES = ['NET_A', 'NET_B', 'NET_C', 'NET_D'];

const ctx = await createMissionContext({
  slug: 'silicon-bus',
  node: 'pcb',
  entryLabel: 'Logic Analyzer',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Dual-Layer PCB Jumper Board', 360);

  const ROWS = Number(ctx.data.rows || 6);
  const COLS = Number(ctx.data.cols || 7);
  const sources = ctx.data.sources || [];
  const targets = ctx.data.targets || [];
  const vias = ctx.data.vias || [];
  const keepouts = ctx.data.keepouts || [];

  const viaSet = new Set(vias.map((v) => `${v.r},${v.c}`));
  const keepSet = new Set(keepouts.map((k) => `${k.r},${k.c}`));

  // Initialize each net anchored at its Top Copper source pin P1..P4
  const traces = sources.map((s) => [{ r: s.r, c: s.c, layer: 0 }]);
  let activeNet = 0;

  const canvas = document.getElementById('pcb-canvas');
  const g = canvas.getContext('2d');
  const hudNet = document.getElementById('hud-net');
  const hudLayer = document.getElementById('hud-layer');
  const netsMount = document.getElementById('pcb-nets-mount');

  const PAD = 34;
  const CELL_W = (canvas.width - PAD * 2) / COLS;
  const CELL_H = (canvas.height - PAD * 2) / ROWS;

  function cellCenter(r, c) {
    return {
      x: PAD + c * CELL_W + CELL_W * 0.5,
      y: PAD + r * CELL_H + CELL_H * 0.5,
    };
  }

  function activeTip() {
    const path = traces[activeNet];
    return path[path.length - 1];
  }

  function renderNetCards() {
    const tip = activeTip();
    hudNet.textContent = `${NET_NAMES[activeNet]} (P${activeNet + 1})`;
    hudLayer.textContent = tip.layer === 0 ? 'TOP COPPER (L0)' : 'BOTTOM COPPER (L1)';
    hudLayer.className = tip.layer === 0 ? 'amber' : 'ice';

    netsMount.innerHTML = traces
      .map((path, i) => {
        const last = path[path.length - 1];
        const hitPad = targets.find((t) => t.r === last.r && t.c === last.c && last.layer === 0);
        const status = hitPad ? `→ ${hitPad.id} (L0)` : `${path.length} pts (L${last.layer})`;
        return `
          <div class="sb-net-card ${i === activeNet ? 'is-selected' : ''}" data-net="${i}">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <strong class="${i === activeNet ? 'ice' : ''}">${NET_NAMES[i]} (P${i + 1})</strong>
              <span class="${hitPad ? 'mint' : 'muted'}">${escapeHtml(status)}</span>
            </div>
          </div>
        `;
      })
      .join('');

    netsMount.querySelectorAll('.sb-net-card').forEach((card) => {
      card.addEventListener('click', () => {
        activeNet = Number(card.dataset.net);
        soundFX.click?.();
        renderAll();
      });
    });
  }

  function renderBoard() {
    const W = canvas.width;
    const H = canvas.height;

    // Dark emerald PCB soldermask substrate
    g.fillStyle = '#061210';
    g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(92, 225, 184, 0.25)';
    g.lineWidth = 2;
    g.strokeRect(12, 12, W - 24, H - 24);

    // Subtle PCB grid
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const x = PAD + c * CELL_W;
        const y = PAD + r * CELL_H;
        g.strokeStyle = 'rgba(92, 225, 184, 0.1)';
        g.lineWidth = 1;
        g.strokeRect(x, y, CELL_W, CELL_H);
      }
    }

    // SMD Resistor Keep-Out Zones
    for (const k of keepouts) {
      const x = PAD + k.c * CELL_W + 6;
      const y = PAD + k.r * CELL_H + 6;
      const w = CELL_W - 12;
      const h = CELL_H - 12;
      g.fillStyle = '#18141a';
      g.strokeStyle = 'rgba(255, 90, 110, 0.55)';
      g.lineWidth = 1.5;
      g.fillRect(x, y, w, h);
      g.strokeRect(x, y, w, h);
      g.fillStyle = 'rgba(255, 90, 110, 0.72)';
      g.font = '700 9px "IBM Plex Mono", monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('SMD', x + w * 0.5, y + h * 0.5);
    }

    // Through-Hole Vias (gold ring with dark drill hole)
    for (const v of vias) {
      const ctr = cellCenter(v.r, v.c);
      g.fillStyle = '#d4a94e';
      g.beginPath(); g.arc(ctr.x, ctr.y, 11, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#050b09';
      g.beginPath(); g.arc(ctr.x, ctr.y, 5, 0, Math.PI * 2); g.fill();
    }

    // Draw Bottom Copper (L1 — Cyan) traces first so Top Copper visually crosses over them!
    function drawLayerTraces(layerNum, colorHex, glowRgba) {
      traces.forEach((path, ni) => {
        const isAct = ni === activeNet;
        g.save();
        g.lineCap = 'round';
        g.lineJoin = 'round';
        for (let i = 1; i < path.length; i++) {
          const a = path[i - 1];
          const b = path[i];
          if (a.layer !== layerNum || b.layer !== layerNum) continue;
          const pa = cellCenter(a.r, a.c);
          const pb = cellCenter(b.r, b.c);
          g.strokeStyle = glowRgba;
          g.lineWidth = isAct ? 11 : 8;
          g.beginPath(); g.moveTo(pa.x, pa.y); g.lineTo(pb.x, pb.y); g.stroke();
          g.strokeStyle = colorHex;
          g.lineWidth = isAct ? 4.4 : 3.2;
          g.beginPath(); g.moveTo(pa.x, pa.y); g.lineTo(pb.x, pb.y); g.stroke();
        }
        g.restore();
      });
    }

    drawLayerTraces(1, '#66d9f2', 'rgba(102, 217, 242, 0.22)');
    drawLayerTraces(0, '#f0a35e', 'rgba(240, 163, 94, 0.24)');

    // Source Pins (P1..P4) & Target Pads (T1..T4)
    function drawPad(pad, isSource, netIdx) {
      const ctr = cellCenter(pad.r, pad.c);
      const isAct = isSource && netIdx === activeNet;
      g.fillStyle = isAct ? '#5CE1B8' : '#e6c57a';
      g.strokeStyle = isAct ? '#ffffff' : '#081310';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(ctr.x, ctr.y, 16, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.fillStyle = '#050a08';
      g.font = '700 11px "IBM Plex Mono", monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(pad.id, ctr.x, ctr.y + 0.5);
    }

    sources.forEach((s, i) => drawPad(s, true, i));
    targets.forEach((t) => drawPad(t, false, -1));

    // Active Net Tip Pulse Marker
    const tip = activeTip();
    const tc = cellCenter(tip.r, tip.c);
    g.strokeStyle = tip.layer === 0 ? '#ffd89b' : '#9eefff';
    g.lineWidth = 2.4;
    g.setLineDash([4, 3]);
    g.beginPath();
    g.arc(tc.x, tc.y, 20, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
  }

  function renderAll() {
    renderNetCards();
    renderBoard();
  }
  renderAll();

  function flipViaAtTip() {
    const path = traces[activeNet];
    const tip = path[path.length - 1];
    if (!viaSet.has(`${tip.r},${tip.c}`)) {
      showToast({
        title: 'NO VIA HERE',
        message: 'Route to a golden through-hole via (◉) before flipping copper layers.',
        severity: 'error',
      });
      return;
    }
    const nextLayer = tip.layer === 0 ? 1 : 0;
    // If previous step was already the opposite layer at this same via, pop instead of bouncing
    if (path.length >= 2) {
      const prev = path[path.length - 2];
      if (prev.r === tip.r && prev.c === tip.c && prev.layer === nextLayer) {
        path.pop();
        soundFX.click?.();
        renderAll();
        return;
      }
    }
    path.push({ r: tip.r, c: tip.c, layer: nextLayer });
    soundFX.click?.();
    renderAll();
  }

  document.getElementById('btn-via-flip').addEventListener('click', flipViaAtTip);

  document.getElementById('btn-undo-step').addEventListener('click', () => {
    const path = traces[activeNet];
    if (path.length > 1) {
      path.pop();
      soundFX.click?.();
      renderAll();
    }
  });

  document.getElementById('btn-clear-net').addEventListener('click', () => {
    const s = sources[activeNet];
    traces[activeNet] = [{ r: s.r, c: s.c, layer: 0 }];
    soundFX.click?.();
    renderAll();
  });

  canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const my = ((e.clientY - rect.top) / rect.height) * canvas.height;
    const col = Math.floor((mx - PAD) / CELL_W);
    const row = Math.floor((my - PAD) / CELL_H);
    if (row < 0 || row >= ROWS || col < 0 || col >= COLS) return;

    // Clicking another source pin selects that net
    const srcIdx = sources.findIndex((s) => s.r === row && s.c === col);
    if (srcIdx >= 0 && srcIdx !== activeNet) {
      activeNet = srcIdx;
      soundFX.click?.();
      renderAll();
      return;
    }

    const path = traces[activeNet];
    const tip = path[path.length - 1];

    // Clicking current tip on a via flips layers!
    if (row === tip.r && col === tip.c) {
      if (viaSet.has(`${row},${col}`)) flipViaAtTip();
      return;
    }

    // Clicking immediate previous cell backtracks
    if (path.length >= 2) {
      const prev = path[path.length - 2];
      if (prev.r === row && prev.c === col && prev.layer === tip.layer) {
        path.pop();
        soundFX.click?.();
        renderAll();
        return;
      }
    }

    // Otherwise must be orthogonally adjacent and not a keep-out
    if (Math.abs(row - tip.r) + Math.abs(col - tip.c) !== 1) return;
    if (keepSet.has(`${row},${col}`)) {
      showToast({ title: 'KEEP-OUT ZONE', message: 'Cannot route copper through SMD resistor.', severity: 'error' });
      return;
    }
    if (col === 0 && row !== sources[activeNet].r) return;

    path.push({ r: row, c: col, layer: tip.layer });
    soundFX.click?.();
    renderAll();
  });

  document.getElementById('pcb-verify-btn').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const fb = document.getElementById('node-feedback');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/silicon-bus?node=pcb', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { traces },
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
