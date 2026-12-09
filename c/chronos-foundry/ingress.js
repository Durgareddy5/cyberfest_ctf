import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'chronos-foundry',
  node: 'ingress',
  entryLabel: 'Wafer Reticle',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Photolithography Reticle', 360);

  const puzzle = ctx.data.puzzle;
  const size = puzzle.size || 4;
  const initialGrid = [...puzzle.initialGrid];
  const stencilOffsets = puzzle.stencilOffsets || [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]];

  let clickCounts = new Array(size * size).fill(0);
  let hoverIdx = -1;

  const canvas = document.getElementById('reticle-canvas');
  const g2d = canvas.getContext('2d');
  const statusEl = document.getElementById('reticle-status');

  const PHASE_META = [
    { deg: '0°', color: '#5ce1b8', glow: 'rgba(92, 225, 184, 0.22)', angle: -Math.PI / 2 },
    { deg: '120°', color: '#86bece', glow: 'rgba(134, 190, 206, 0.24)', angle: -Math.PI / 2 + (2 * Math.PI) / 3 },
    { deg: '240°', color: '#f0b45a', glow: 'rgba(240, 180, 90, 0.26)', angle: -Math.PI / 2 + (4 * Math.PI) / 3 },
  ];

  function computeGrid() {
    const grid = [...initialGrid];
    for (let i = 0; i < size * size; i++) {
      const c = clickCounts[i] % 3;
      if (!c) continue;
      const r = Math.floor(i / size);
      const col = i % size;
      for (const [dr, dc] of stencilOffsets) {
        const nr = r + dr;
        const nc = col + dc;
        if (nr >= 0 && nr < size && nc >= 0 && nc < size) {
          const idx = nr * size + nc;
          grid[idx] = (grid[idx] + c) % 3;
        }
      }
    }
    return grid;
  }

  function draw() {
    const w = canvas.width;
    const h = canvas.height;
    const pad = 34;
    const cell = (w - pad * 2) / size;
    const grid = computeGrid();

    g2d.clearRect(0, 0, w, h);

    // Subtle silicon wafer circular die rings
    g2d.strokeStyle = 'rgba(134, 190, 206, 0.08)';
    g2d.lineWidth = 1;
    g2d.beginPath();
    g2d.arc(w / 2, h / 2, w * 0.47, 0, Math.PI * 2);
    g2d.stroke();

    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const idx = r * size + c;
        const x = pad + c * cell;
        const y = pad + r * cell;
        const state = grid[idx];
        const meta = PHASE_META[state];
        const isHover = idx === hoverIdx;

        // Cell tile
        g2d.fillStyle = isHover ? 'rgba(134, 190, 206, 0.14)' : 'rgba(16, 17, 19, 0.9)';
        g2d.fillRect(x + 5, y + 5, cell - 10, cell - 10);

        g2d.strokeStyle = isHover ? '#f0f0eb' : meta.color;
        g2d.lineWidth = isHover ? 2 : 1.25;
        g2d.strokeRect(x + 5, y + 5, cell - 10, cell - 10);

        // Phase vector dial
        const cx = x + cell / 2;
        const cy = y + cell / 2 - 4;
        const rad = cell * 0.25;

        g2d.fillStyle = meta.glow;
        g2d.beginPath();
        g2d.arc(cx, cy, rad + 4, 0, Math.PI * 2);
        g2d.fill();

        g2d.strokeStyle = meta.color;
        g2d.lineWidth = 2.4;
        g2d.beginPath();
        g2d.moveTo(cx, cy);
        g2d.lineTo(cx + Math.cos(meta.angle) * rad, cy + Math.sin(meta.angle) * rad);
        g2d.stroke();

        g2d.fillStyle = meta.color;
        g2d.beginPath();
        g2d.arc(cx, cy, 3.2, 0, Math.PI * 2);
        g2d.fill();

        // Phase label + pulse count badge
        g2d.font = '600 11px "IBM Plex Mono", monospace';
        g2d.fillStyle = meta.color;
        g2d.textAlign = 'center';
        g2d.fillText(meta.deg, cx, y + cell - 13);

        if (clickCounts[idx] > 0) {
          g2d.font = '600 10px "IBM Plex Mono", monospace';
          g2d.fillStyle = '#f0f0eb';
          g2d.textAlign = 'right';
          g2d.fillText(`×${clickCounts[idx]}`, x + cell - 11, y + 19);
        }
      }
    }

    const aligned = grid.filter((v) => v === 0).length;
    statusEl.innerHTML =
      aligned === 16
        ? '<span class="mint">● 16 / 16 DIE SECTORS AT 0° PHASE LOCK — READY TO VERIFY</span>'
        : `ALIGNED SECTORS: <strong class="ice">${aligned} / 16</strong> · PULSES APPLIED: <strong>${clickCounts.reduce((a, b) => a + b, 0)}</strong>`;
  }

  function eventToCell(ev) {
    const rect = canvas.getBoundingClientRect();
    const sx = ((ev.clientX - rect.left) / rect.width) * canvas.width;
    const sy = ((ev.clientY - rect.top) / rect.height) * canvas.height;
    const pad = 34;
    const cell = (canvas.width - pad * 2) / size;
    const col = Math.floor((sx - pad) / cell);
    const row = Math.floor((sy - pad) / cell);
    if (row < 0 || row >= size || col < 0 || col >= size) return -1;
    return row * size + col;
  }

  canvas.addEventListener('mousemove', (ev) => {
    const idx = eventToCell(ev);
    if (idx !== hoverIdx) {
      hoverIdx = idx;
      draw();
    }
  });

  canvas.addEventListener('mouseleave', () => {
    hoverIdx = -1;
    draw();
  });

  canvas.addEventListener('click', (ev) => {
    const idx = eventToCell(ev);
    if (idx < 0) return;
    clickCounts[idx] = (clickCounts[idx] + 1) % 3;
    soundFX.click?.();
    draw();
  });

  document.getElementById('btn-reset-reticle').addEventListener('click', () => {
    clickCounts = new Array(size * size).fill(0);
    soundFX.click?.();
    draw();
  });

  document.getElementById('btn-copy-matrix').addEventListener('click', () => {
    const out = JSON.stringify({ size, initialGrid }, null, 2);
    navigator.clipboard?.writeText(out);
    showToast({ title: 'COPIED', message: 'Copied 4x4 initialGrid JSON (mod 3).', severity: 'info' });
  });

  document.getElementById('btn-verify-reticle').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const fb = document.getElementById('node-feedback');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/chronos-foundry?node=ingress', {
        method: 'POST',
        body: { clickCounts },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Gate Netlist');
      if (res.dieSerial) ctx.setNote('DIE SERIAL', res.dieSerial);
      if (res.busMaskHex) ctx.setNote('BUS MASK', `0x${res.busMaskHex}`);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Combinational Gate Netlist →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });

  draw();
}
