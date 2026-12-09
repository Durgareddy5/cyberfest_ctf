import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  scrambleText,
} from '/c/_shared/mission-core.js';

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  let t = lenSq ? ((px - x1) * dx + (py - y1) * dy) / lenSq : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

const ctx = await createMissionContext({
  slug: 'aether-mesh',
  node: 'routing',
  entryLabel: '16-QAM Lock',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Backbone SLA Path Router', 360);

  const nodes = ctx.data.nodes || [];
  const edges = ctx.data.edges || [];
  const minBw = Number(ctx.data.minBw || 40);
  document.getElementById('min-bw-lbl').textContent = `${minBw} Gbps`;

  const selected = new Set();
  const canvas = document.getElementById('mesh-canvas');
  const g = canvas.getContext('2d');
  const stHops = document.getElementById('st-hops');
  const stBw = document.getElementById('st-bw');
  const stLat = document.getElementById('st-lat');

  function updateHud() {
    let totalLat = 0;
    let bottleBw = Infinity;
    for (const id of selected) {
      const e = edges[id];
      if (!e) continue;
      totalLat += e.lat;
      if (e.bw < bottleBw) bottleBw = e.bw;
    }
    stHops.textContent = String(selected.size);
    stLat.textContent = `${totalLat} ms`;
    if (selected.size === 0) {
      stBw.textContent = '-- Gbps';
      stBw.className = 'muted';
    } else {
      stBw.textContent = `${bottleBw} Gbps`;
      stBw.className = bottleBw >= minBw ? 'mint' : 'crimson';
    }
  }

  function renderGraph(now) {
    const W = canvas.width;
    const H = canvas.height;
    g.fillStyle = '#03060a';
    g.fillRect(0, 0, W, H);

    // Draw edges
    for (const e of edges) {
      const a = nodes[e.u];
      const b = nodes[e.v];
      const isSel = selected.has(e.id);
      const lowBw = e.bw < minBw;

      g.save();
      if (isSel) {
        g.strokeStyle = lowBw ? 'rgba(255, 90, 110, 0.3)' : 'rgba(92, 225, 184, 0.28)';
        g.lineWidth = 10;
        g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
      }

      g.strokeStyle = isSel ? (lowBw ? '#ff5a6e' : '#5CE1B8') : 'rgba(134, 190, 206, 0.28)';
      g.lineWidth = isSel ? 3.2 : 1.5;
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();

      if (isSel && !lowBw) {
        g.setLineDash([5, 14]);
        g.lineDashOffset = -(now * 0.05) % 19;
        g.strokeStyle = '#ffffff';
        g.lineWidth = 1.6;
        g.stroke();
      }
      g.restore();

      // Label pill at midpoint
      const mx = (a.x + b.x) * 0.5;
      const my = (a.y + b.y) * 0.5;
      const txt = `${e.lat}m/${e.bw}G`;
      g.fillStyle = isSel ? '#081814' : '#090c12';
      g.strokeStyle = isSel ? (lowBw ? '#ff5a6e' : '#5CE1B8') : 'rgba(134, 190, 206, 0.25)';
      g.lineWidth = 1;
      g.fillRect(mx - 28, my - 9, 56, 18);
      g.strokeRect(mx - 28, my - 9, 56, 18);
      g.fillStyle = isSel ? (lowBw ? '#ff7c8c' : '#5CE1B8') : '#c2d6e0';
      g.font = '600 9.5px "IBM Plex Mono", monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(txt, mx, my + 0.5);
    }

    // Draw router nodes
    nodes.forEach((n, idx) => {
      const isEnd = idx === 0 || idx === nodes.length - 1;
      g.fillStyle = isEnd ? '#10242c' : '#0c1017';
      g.strokeStyle = isEnd ? '#5CE1B8' : '#86BECE';
      g.lineWidth = isEnd ? 2.4 : 1.6;
      g.beginPath();
      g.arc(n.x, n.y, isEnd ? 22 : 17, 0, Math.PI * 2);
      g.fill();
      g.stroke();

      g.fillStyle = isEnd ? '#5CE1B8' : '#e6eff5';
      g.font = '700 10.5px "IBM Plex Mono", monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(n.id, n.x, n.y + 0.5);
    });

    requestAnimationFrame(renderGraph);
  }
  updateHud();
  requestAnimationFrame(renderGraph);

  canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const my = ((e.clientY - rect.top) / rect.height) * canvas.height;
    let best = null;
    let bestD = 18;
    for (const edge of edges) {
      const a = nodes[edge.u];
      const b = nodes[edge.v];
      const d = distToSegment(mx, my, a.x, a.y, b.x, b.y);
      if (d < bestD) { bestD = d; best = edge; }
    }
    if (best) {
      if (selected.has(best.id)) selected.delete(best.id);
      else selected.add(best.id);
      soundFX.click?.();
      updateHud();
    }
  });

  document.getElementById('btn-clear-mesh').addEventListener('click', () => {
    selected.clear();
    updateHud();
  });

  document.getElementById('mesh-verify-btn').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const fb = document.getElementById('node-feedback');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/aether-mesh?node=routing', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { edgeIds: Array.from(selected) },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Blink Comparator');
      if (res.meshTag) ctx.setNote('SLA ROUTE', res.meshTag);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Dual-Frame Blink Comparator →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
