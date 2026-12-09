import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  scrambleText,
} from '/c/_shared/mission-core.js';

const DIR = { N: 0, E: 1, S: 2, W: 3 };
const DR = [-1, 0, 1, 0];
const DC = [0, 1, 0, -1];
const OPP = [2, 3, 0, 1];

function tileExit(type, rot, entryDir) {
  const r = ((rot % 4) + 4) % 4;
  if (type === 1) {
    if (r % 2 === 0) return entryDir === DIR.N ? DIR.S : entryDir === DIR.S ? DIR.N : -1;
    return entryDir === DIR.E ? DIR.W : entryDir === DIR.W ? DIR.E : -1;
  }
  if (type === 2) {
    const a = r, b = (r + 1) % 4;
    if (entryDir === a) return b;
    if (entryDir === b) return a;
    return -1;
  }
  if (type === 3) return OPP[entryDir];
  return -1;
}

function trace(tiles, rots, start, sink) {
  let r = start.r, c = start.c, entryDir = start.entryDir;
  const segs = [];
  const seen = new Set();
  for (let i = 0; i < 64; i++) {
    if (r < 0 || r >= 6 || c < 0 || c >= 6) return { ok: false, segs };
    const k = `${r},${c},${entryDir}`;
    if (seen.has(k)) return { ok: false, segs };
    seen.add(k);
    const outDir = tileExit(tiles[r][c].type, rots[r][c], entryDir);
    if (outDir === -1) return { ok: false, segs };
    segs.push({ r, c, inDir: entryDir, outDir });
    if (r === sink.r && c === sink.c && outDir === sink.exitDir) return { ok: true, segs };
    r += DR[outDir];
    c += DC[outDir];
    entryDir = OPP[outDir];
  }
  return { ok: false, segs };
}

const ctx = await createMissionContext({
  slug: 'phantom-mesh',
  node: 'ingress',
  entryLabel: 'Crossbar Matrix',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Optical Crossbar Matrix', 360);

  const puzzle = ctx.data.puzzle;
  const initialRots = puzzle.tiles.map((row) => row.map((t) => t.rot));
  let rots = initialRots.map((r) => [...r]);

  const canvas = document.getElementById('crossbar-canvas');
  const g = canvas.getContext('2d');

  function edgePoint(cx, cy, half, dir) {
    if (dir === DIR.N) return [cx, cy - half];
    if (dir === DIR.E) return [cx + half, cy];
    if (dir === DIR.S) return [cx, cy + half];
    return [cx - half, cy];
  }

  function draw() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const size = Math.max(280, canvas.getBoundingClientRect().width);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, size, size);

    const pad = 22;
    const cell = (size - pad * 2) / 6;
    const half = cell / 2;

    const trA = trace(puzzle.tiles, rots, puzzle.sourceA, puzzle.sinkA);
    const trB = trace(puzzle.tiles, rots, puzzle.sourceB, puzzle.sinkB);
    const hitCells = new Set([
      ...trA.segs.map((s) => `${s.r},${s.c}`),
      ...trB.segs.map((s) => `${s.r},${s.c}`),
    ]);
    const chkHit = puzzle.checkpoints.filter(([r, c]) => hitCells.has(`${r},${c}`)).length;

    const elA = document.getElementById('status-ch-a');
    const elB = document.getElementById('status-ch-b');
    const elC = document.getElementById('status-chk');
    elA.textContent = `CH-A (ICE): ${trA.ok ? 'LOCKED' : 'OPEN'}`;
    elA.style.color = trA.ok ? 'var(--mint)' : 'var(--ice)';
    elB.textContent = `CH-B (GOLD): ${trB.ok ? 'LOCKED' : 'OPEN'}`;
    elB.style.color = trB.ok ? 'var(--mint)' : 'var(--gold)';
    elC.textContent = `CHECKPOINTS: ${chkHit} / ${puzzle.checkpoints.length}`;
    elC.style.color = chkHit === puzzle.checkpoints.length ? 'var(--mint)' : 'var(--text-muted)';

    // Draw grid cells & passive waveguides
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 6; c++) {
        const x = pad + c * cell;
        const y = pad + r * cell;
        const cx = x + half;
        const cy = y + half;
        const tile = puzzle.tiles[r][c];

        g.fillStyle = tile.type === 0 ? 'rgba(24, 26, 31, 0.92)' : 'rgba(12, 14, 18, 0.95)';
        g.strokeStyle = tile.type === 3 ? 'rgba(134, 190, 206, 0.5)' : 'rgba(240, 240, 235, 0.1)';
        g.lineWidth = 1;
        g.fillRect(x + 2, y + 2, cell - 4, cell - 4);
        g.strokeRect(x + 2, y + 2, cell - 4, cell - 4);

        if (tile.type === 0) {
          g.strokeStyle = 'rgba(255,255,255,0.06)';
          g.beginPath();
          g.moveTo(x + 8, y + 8); g.lineTo(x + cell - 8, y + cell - 8);
          g.stroke();
          continue;
        }

        // Passive guide groove
        g.strokeStyle = 'rgba(240, 240, 235, 0.22)';
        g.lineWidth = 5;
        g.lineCap = 'round';
        if (tile.type === 1) {
          const d1 = rots[r][c] % 2 === 0 ? DIR.N : DIR.E;
          const d2 = OPP[d1];
          const [x1, y1] = edgePoint(cx, cy, half - 4, d1);
          const [x2, y2] = edgePoint(cx, cy, half - 4, d2);
          g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
        } else if (tile.type === 2) {
          const d1 = rots[r][c] % 4;
          const d2 = (d1 + 1) % 4;
          const [x1, y1] = edgePoint(cx, cy, half - 4, d1);
          const [x2, y2] = edgePoint(cx, cy, half - 4, d2);
          g.beginPath(); g.moveTo(x1, y1); g.quadraticCurveTo(cx, cy, x2, y2); g.stroke();
        } else if (tile.type === 3) {
          g.beginPath();
          g.moveTo(cx, y + 4); g.lineTo(cx, y + cell - 4);
          g.moveTo(x + 4, cy); g.lineTo(x + cell - 4, cy);
          g.stroke();
        }
      }
    }

    // Draw live energized laser signals
    const drawTrace = (segs, color) => {
      g.save();
      g.strokeStyle = color;
      g.shadowColor = color;
      g.shadowBlur = 12;
      g.lineWidth = 4;
      g.lineCap = 'round';
      for (const s of segs) {
        const cx = pad + s.c * cell + half;
        const cy = pad + s.r * cell + half;
        const [x1, y1] = edgePoint(cx, cy, half, s.inDir);
        const [x2, y2] = edgePoint(cx, cy, half, s.outDir);
        g.beginPath();
        g.moveTo(x1, y1);
        if (OPP[s.inDir] === s.outDir) g.lineTo(x2, y2);
        else g.quadraticCurveTo(cx, cy, x2, y2);
        g.stroke();
      }
      g.restore();
    };

    drawTrace(trA.segs, '#86BECE');
    drawTrace(trB.segs, '#E8C56B');

    // Draw checkpoints
    for (const [cr, cc] of puzzle.checkpoints) {
      const cx = pad + cc * cell + half;
      const cy = pad + cr * cell + half;
      const active = hitCells.has(`${cr},${cc}`);
      g.save();
      g.translate(cx, cy);
      g.rotate(Math.PI / 4);
      g.fillStyle = active ? '#5CE1B8' : '#101113';
      g.strokeStyle = active ? '#5CE1B8' : '#86BECE';
      g.lineWidth = 2;
      g.fillRect(-6, -6, 12, 12);
      g.strokeRect(-6, -6, 12, 12);
      g.restore();
    }

    // Entry/Exit port markers
    const marker = (x, y, text, color) => {
      g.fillStyle = color;
      g.font = '700 11px "IBM Plex Mono", monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(text, x, y);
    };
    marker(11, pad + half, 'A▶', '#86BECE');
    marker(size - 11, pad + 5 * cell + half, '▶A', '#86BECE');
    marker(11, pad + 5 * cell + half, 'B▶', '#E8C56B');
    marker(size - 11, pad + half, '▶B', '#E8C56B');
  }

  canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    const pad = 22;
    const cell = (rect.width - pad * 2) / 6;
    const c = Math.floor((e.clientX - rect.left - pad) / cell);
    const r = Math.floor((e.clientY - rect.top - pad) / cell);
    if (r < 0 || r >= 6 || c < 0 || c >= 6) return;
    const t = puzzle.tiles[r][c].type;
    if (t === 0 || t === 3) return;
    rots[r][c] = (rots[r][c] + 1) % 4;
    soundFX.key();
    draw();
  });

  document.getElementById('btn-reset-crossbar').addEventListener('click', () => {
    rots = initialRots.map((r) => [...r]);
    draw();
  });

  document.getElementById('btn-lock-crossbar').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const fb = document.getElementById('node-feedback');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/phantom-mesh?node=ingress', {
        method: 'POST',
        body: { rotations: rots },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Jitter Channel');
      ctx.setNote('ASSIGNED VLAN', String(res.ingressVlan));
      ctx.setNote('COVERT UDP PORT', String(res.covertUdpPort));
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Jitter Timing Channel →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });

  window.addEventListener('resize', draw);
  draw();
}
