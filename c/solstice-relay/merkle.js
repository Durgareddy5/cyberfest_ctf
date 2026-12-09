import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'solstice-relay',
  node: 'merkle',
  entryLabel: 'Solar Map',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Byzantine Relay Trust-Graph Auditor', 360);

  const nodes = Array.isArray(ctx.data.nodes) ? ctx.data.nodes : [];
  const edges = Array.isArray(ctx.data.edges) ? ctx.data.edges : [];

  const canvas = document.getElementById('byz-graph-canvas');
  const g = canvas.getContext('2d');
  const hudSelected = document.getElementById('hud-selected');
  const hudQuarantine = document.getElementById('hud-quarantine');
  const inspId = document.getElementById('insp-node-id');
  const inspFp = document.getElementById('insp-node-fp');
  const inspList = document.getElementById('insp-edge-list');
  const btnToggleQ = document.getElementById('btn-toggle-quarantine');
  const chipBar = document.getElementById('suspect-chip-bar');
  const summaryEl = document.getElementById('merkle-summary');

  let selectedIdx = 0;
  let edgeFilter = 'selected'; // 'selected' | 'distrust' | 'all'
  const suspects = new Set();

  function nodePos(n) {
    return {
      x: n.x * canvas.width,
      y: n.y * canvas.height,
    };
  }

  function drawArrow(x1, y1, x2, y2, color, alpha, width) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 1) return;
    const ux = dx / len;
    const uy = dy / len;
    const sx = x1 + ux * 20;
    const sy = y1 + uy * 20;
    const ex = x2 - ux * 22;
    const ey = y2 - uy * 22;

    g.save();
    g.globalAlpha = alpha;
    g.strokeStyle = color;
    g.fillStyle = color;
    g.lineWidth = width;
    g.beginPath();
    g.moveTo(sx, sy);
    g.lineTo(ex, ey);
    g.stroke();

    const head = 7;
    const ang = Math.atan2(ey - sy, ex - sx);
    g.beginPath();
    g.moveTo(ex, ey);
    g.lineTo(ex - head * Math.cos(ang - 0.42), ey - head * Math.sin(ang - 0.42));
    g.lineTo(ex - head * Math.cos(ang + 0.42), ey - head * Math.sin(ang + 0.42));
    g.closePath();
    g.fill();
    g.restore();
  }

  function renderGraph() {
    const W = canvas.width;
    const H = canvas.height;
    g.fillStyle = '#03060a';
    g.fillRect(0, 0, W, H);

    // Subtle concentric radar rings
    g.strokeStyle = 'rgba(134, 190, 206, 0.08)';
    g.lineWidth = 1;
    for (const r of [90, 155, 205]) {
      g.beginPath();
      g.arc(W / 2, H / 2, r, 0, Math.PI * 2);
      g.stroke();
    }

    // Draw edges according to filter
    for (const e of edges) {
      const isTrust = e.verdict === 'TRUST';
      const touchesSel = e.from === selectedIdx || e.to === selectedIdx;
      let show = false;
      let alpha = 0.25;
      let lw = 1.1;

      if (edgeFilter === 'all') {
        show = true;
        alpha = touchesSel ? 0.85 : 0.22;
        lw = touchesSel ? 2.0 : 1.0;
      } else if (edgeFilter === 'distrust') {
        show = !isTrust || touchesSel;
        alpha = !isTrust ? 0.8 : 0.35;
        lw = !isTrust ? 1.8 : 1.1;
      } else {
        show = touchesSel;
        alpha = e.from === selectedIdx ? 0.92 : 0.45;
        lw = e.from === selectedIdx ? 2.2 : 1.3;
      }
      if (!show) continue;

      const p1 = nodePos(nodes[e.from]);
      const p2 = nodePos(nodes[e.to]);
      drawArrow(p1.x, p1.y, p2.x, p2.y, isTrust ? '#5CE1B8' : '#F43F5E', alpha, lw);
    }

    // Draw 12 relay nodes
    for (const n of nodes) {
      const p = nodePos(n);
      const isSel = n.idx === selectedIdx;
      const isSusp = suspects.has(n.id);

      g.fillStyle = isSusp ? 'rgba(244, 63, 94, 0.26)' : isSel ? 'rgba(134, 190, 206, 0.24)' : '#0a1019';
      g.strokeStyle = isSusp ? '#F43F5E' : isSel ? '#86BECE' : 'rgba(134, 190, 206, 0.38)';
      g.lineWidth = isSel || isSusp ? 2.4 : 1.3;
      g.beginPath();
      g.arc(p.x, p.y, 18, 0, Math.PI * 2);
      g.fill();
      g.stroke();

      g.fillStyle = isSusp ? '#fda4af' : isSel ? '#e6f7fc' : '#c8d6df';
      g.font = '600 11px "IBM Plex Mono", monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(n.id, p.x, p.y);
    }
  }

  function syncInspector() {
    const n = nodes[selectedIdx];
    hudSelected.textContent = n ? n.id : 'NONE';
    hudQuarantine.textContent = `${suspects.size} / 3`;

    const arr = Array.from(suspects).sort();
    chipBar.innerHTML = arr.map((id) => `<span class="sr-suspect-chip">${id}</span>`).join('');
    summaryEl.textContent = arr.length ? `Quarantined: ${arr.join(', ')}` : 'Quarantined: none';

    if (!n) return;
    inspId.textContent = `RELAY ${n.id}`;
    inspFp.textContent = `FP ${n.fingerprint}`;
    btnToggleQ.disabled = false;
    btnToggleQ.textContent = suspects.has(n.id) ? `Unflag ${n.id}` : `Flag ${n.id} Compromised`;

    const outE = edges.filter((e) => e.from === n.idx);
    const inE = edges.filter((e) => e.to === n.idx);

    const rows = [
      ...outE.map((e) => {
        const peer = nodes[e.to].id;
        const cls = e.verdict === 'TRUST' ? 'mint' : 'crimson';
        return `<div class="sr-edge-pill"><span>${n.id} → ${peer}</span><strong class="${cls}">${e.verdict}</strong></div>`;
      }),
      ...inE.map((e) => {
        const peer = nodes[e.from].id;
        const cls = e.verdict === 'TRUST' ? 'mint' : 'crimson';
        return `<div class="sr-edge-pill" style="opacity:0.78"><span>${peer} → ${n.id}</span><strong class="${cls}">${e.verdict}</strong></div>`;
      }),
    ];
    inspList.innerHTML = rows.join('');
  }

  function findHitNode(ev) {
    const rect = canvas.getBoundingClientRect();
    const mx = ((ev.clientX - rect.left) / rect.width) * canvas.width;
    const my = ((ev.clientY - rect.top) / rect.height) * canvas.height;
    for (const n of nodes) {
      const p = nodePos(n);
      if (Math.hypot(p.x - mx, p.y - my) <= 22) return n;
    }
    return null;
  }

  canvas.addEventListener('click', (ev) => {
    const hit = findHitNode(ev);
    if (!hit) return;
    selectedIdx = hit.idx;
    soundFX.click?.();
    syncInspector();
    renderGraph();
  });

  canvas.addEventListener('contextmenu', (ev) => {
    ev.preventDefault();
    const hit = findHitNode(ev);
    if (!hit) return;
    selectedIdx = hit.idx;
    if (suspects.has(hit.id)) suspects.delete(hit.id);
    else if (suspects.size < 3) suspects.add(hit.id);
    soundFX.click?.();
    syncInspector();
    renderGraph();
  });

  btnToggleQ.addEventListener('click', () => {
    const n = nodes[selectedIdx];
    if (!n) return;
    if (suspects.has(n.id)) suspects.delete(n.id);
    else if (suspects.size < 3) suspects.add(n.id);
    soundFX.click?.();
    syncInspector();
    renderGraph();
  });

  document.getElementById('btn-clear-quarantine').addEventListener('click', () => {
    suspects.clear();
    soundFX.click?.();
    syncInspector();
    renderGraph();
  });

  document.querySelectorAll('#edge-filter-grp .sr-seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      edgeFilter = btn.dataset.filter;
      document.querySelectorAll('#edge-filter-grp .sr-seg-btn').forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      soundFX.click?.();
      renderGraph();
    });
  });

  syncInspector();
  renderGraph();

  document.getElementById('merkle-verify-btn').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const fb = document.getElementById('node-feedback');
    if (suspects.size !== 3) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = '✕ Flag exactly 3 compromised relays before verifying.';
      return;
    }
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/solstice-relay?node=merkle', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { suspects: Array.from(suspects).sort() },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Telemetry Oracle');
      if (res.liarSummary) ctx.setNote('COMPROMISED RELAYS', res.liarSummary);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Open Orbital Telemetry Frame Oracle →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
