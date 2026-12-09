import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  scrambleText,
} from '/c/_shared/mission-core.js';

const BASE_MASK = { I: 5, L: 3, T: 7, X: 0 };
function rotMask(type, rot) {
  let m = BASE_MASK[type] || 0;
  const r = ((rot % 4) + 4) % 4;
  for (let i = 0; i < r; i++) m = ((m << 1) & 0x0f) | ((m & 8) ? 1 : 0);
  return m;
}

const DIRS = [
  { bit: 1, opp: 4, dr: -1, dc: 0 },
  { bit: 2, opp: 8, dr: 0, dc: 1 },
  { bit: 4, opp: 1, dr: 1, dc: 0 },
  { bit: 8, opp: 2, dr: 0, dc: -1 },
];

const ctx = await createMissionContext({
  slug: 'loom-protocol',
  node: 'ingress',
  entryLabel: 'Switchboard',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Fiber Conduit Switchboard', 360);

  const board = ctx.data.switchboard;
  const N = board.size || 5;
  let rots = board.initialRotations.slice();
  const repMap = new Map();
  board.repeaters.forEach((rep, i) => repMap.set(`${rep.r},${rep.c}`, `R${i + 1}`));

  const canvas = document.getElementById('conduit-canvas');
  const g = canvas.getContext('2d');
  const stEgress = document.getElementById('st-egress');
  const stRep = document.getElementById('st-repeaters');
  const stInt = document.getElementById('st-integrity');
  const verifyBtn = document.getElementById('conduit-verify-btn');
  const hintLabel = document.getElementById('conduit-hint-label');

  const PAD = 50;
  const CELL = (canvas.width - PAD * 2) / N;

  let sim = { energized: new Set(), reachedOut: false, repeatersHit: 0, cleanCircuit: false };

  function simulate() {
    const masks = board.types.map((t, i) => rotMask(t, rots[i]));
    const startIdx = board.inRow * N + 0;
    const outIdx = board.outRow * N + (N - 1);
    const visited = new Set();

    if (masks[startIdx] & 8) {
      visited.add(startIdx);
      const q = [startIdx];
      while (q.length) {
        const idx = q.shift();
        const r = Math.floor(idx / N);
        const c = idx % N;
        const m = masks[idx];
        for (const d of DIRS) {
          if (!(m & d.bit)) continue;
          const nr = r + d.dr;
          const nc = c + d.dc;
          if (nr < 0 || nr >= N || nc < 0 || nc >= N) continue;
          const nIdx = nr * N + nc;
          if ((masks[nIdx] & d.opp) && !visited.has(nIdx)) {
            visited.add(nIdx);
            q.push(nIdx);
          }
        }
      }
    }

    const reachedOut = visited.has(outIdx) && Boolean(masks[outIdx] & 2);
    let repeatersHit = 0;
    for (const rep of board.repeaters) {
      if (visited.has(rep.r * N + rep.c)) repeatersHit++;
    }

    let cleanCircuit = visited.size > 0;
    for (const idx of visited) {
      const r = Math.floor(idx / N);
      const c = idx % N;
      const m = masks[idx];
      for (const d of DIRS) {
        if (!(m & d.bit)) continue;
        if (idx === startIdx && d.bit === 8) continue;
        if (idx === outIdx && d.bit === 2) continue;
        const nr = r + d.dr;
        const nc = c + d.dc;
        if (nr < 0 || nr >= N || nc < 0 || nc >= N || !(masks[nr * N + nc] & d.opp)) {
          cleanCircuit = false;
          break;
        }
      }
      if (!cleanCircuit) break;
    }

    sim = { energized: visited, reachedOut, repeatersHit, cleanCircuit };

    stEgress.textContent = reachedOut ? 'LINKED' : 'DISCONNECTED';
    stEgress.className = reachedOut ? 'mint' : 'amber';
    stRep.textContent = `${repeatersHit} / ${board.repeaters.length}`;
    stRep.className = repeatersHit === board.repeaters.length ? 'mint' : 'ice';
    stInt.textContent = !visited.size ? 'NO INGRESS' : cleanCircuit ? 'SEALED (NO LEAKS)' : 'OPEN LEAK';
    stInt.className = !visited.size ? 'muted' : cleanCircuit ? 'mint' : 'crimson';

    const ready = reachedOut && repeatersHit === board.repeaters.length && cleanCircuit;
    hintLabel.textContent = ready ? 'Circuit sealed — ready to energize' : 'Complete a clean path through all 3 repeaters';
    hintLabel.style.color = ready ? 'var(--mint)' : 'var(--text-muted)';
  }

  simulate();

  canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const my = ((e.clientY - rect.top) / rect.height) * canvas.height;
    const col = Math.floor((mx - PAD) / CELL);
    const row = Math.floor((my - PAD) / CELL);
    if (row < 0 || row >= N || col < 0 || col >= N) return;
    const idx = row * N + col;
    if (board.types[idx] === 'X') return;
    rots[idx] = (rots[idx] + 1) % 4;
    soundFX.click?.();
    simulate();
  });

  document.getElementById('btn-reset-conduit').addEventListener('click', () => {
    rots = board.initialRotations.slice();
    simulate();
  });

  function renderBoard(now) {
    g.fillStyle = '#04060a';
    g.fillRect(0, 0, canvas.width, canvas.height);

    // IN and OUT ports on outer rim
    const inY = PAD + board.inRow * CELL + CELL * 0.5;
    const outY = PAD + board.outRow * CELL + CELL * 0.5;

    g.strokeStyle = '#86BECE';
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(14, inY);
    g.lineTo(PAD, inY);
    g.stroke();
    g.fillStyle = '#86BECE';
    g.font = '700 11px "IBM Plex Mono", monospace';
    g.textAlign = 'center';
    g.fillText('IN', 24, inY - 12);

    g.strokeStyle = sim.reachedOut ? '#5CE1B8' : 'rgba(240, 180, 90, 0.5)';
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(PAD + N * CELL, outY);
    g.lineTo(canvas.width - 14, outY);
    g.stroke();
    g.fillStyle = sim.reachedOut ? '#5CE1B8' : '#F0B45A';
    g.fillText('OUT', canvas.width - 24, outY - 12);

    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const idx = r * N + c;
        const x = PAD + c * CELL;
        const y = PAD + r * CELL;
        const cx = x + CELL * 0.5;
        const cy = y + CELL * 0.5;
        const type = board.types[idx];
        const lit = sim.energized.has(idx);

        // Tile background
        g.fillStyle = type === 'X' ? '#141821' : lit ? 'rgba(134, 190, 206, 0.08)' : '#090c12';
        g.strokeStyle = type === 'X'
          ? 'rgba(255, 90, 110, 0.4)'
          : lit
            ? 'rgba(134, 190, 206, 0.45)'
            : 'rgba(134, 190, 206, 0.14)';
        g.lineWidth = 1.2;
        g.fillRect(x + 3, y + 3, CELL - 6, CELL - 6);
        g.strokeRect(x + 3, y + 3, CELL - 6, CELL - 6);

        if (type === 'X') {
          g.strokeStyle = 'rgba(255, 90, 110, 0.3)';
          g.beginPath();
          g.moveTo(x + 14, y + 14);
          g.lineTo(x + CELL - 14, y + CELL - 14);
          g.moveTo(x + CELL - 14, y + 14);
          g.lineTo(x + 14, y + CELL - 14);
          g.stroke();
          continue;
        }

        const m = rotMask(type, rots[idx]);
        const arm = CELL * 0.5;
        const drawArms = (stroke, width, dash = []) => {
          g.save();
          g.strokeStyle = stroke;
          g.lineWidth = width;
          g.lineCap = 'round';
          g.setLineDash(dash);
          if (dash.length) g.lineDashOffset = -(now * 0.05) % 20;
          g.beginPath();
          if (m & 1) { g.moveTo(cx, cy); g.lineTo(cx, cy - arm); }
          if (m & 2) { g.moveTo(cx, cy); g.lineTo(cx + arm, cy); }
          if (m & 4) { g.moveTo(cx, cy); g.lineTo(cx, cy + arm); }
          if (m & 8) { g.moveTo(cx, cy); g.lineTo(cx - arm, cy); }
          g.stroke();
          g.restore();
        };

        if (lit) {
          drawArms('rgba(134, 190, 206, 0.25)', 14);
          drawArms(sim.reachedOut && sim.cleanCircuit ? '#5CE1B8' : '#86BECE', 5.5);
          drawArms('#ffffff', 2, [4, 16]);
        } else {
          drawArms('#2f3c4b', 6);
        }

        // Center hub or Repeater badge
        const repLabel = repMap.get(`${r},${c}`);
        if (repLabel) {
          g.fillStyle = lit ? '#5CE1B8' : '#F0B45A';
          g.beginPath();
          g.arc(cx, cy, 13, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = '#060709';
          g.font = '700 10px "IBM Plex Mono", monospace';
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText(repLabel, cx, cy + 0.5);
        } else {
          g.fillStyle = lit ? '#d9f5fc' : '#4a5a6b';
          g.beginPath();
          g.arc(cx, cy, 4, 0, Math.PI * 2);
          g.fill();
        }
      }
    }

    requestAnimationFrame(renderBoard);
  }

  requestAnimationFrame(renderBoard);

  verifyBtn.addEventListener('click', async () => {
    const fb = document.getElementById('node-feedback');
    verifyBtn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/loom-protocol?node=ingress', {
        method: 'POST',
        body: { rotations: rots },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Scanimation');
      if (res.conduitTag) ctx.setNote('SWITCHBOARD', res.conduitTag);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(verifyBtn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Barrier-Grid Scanimation Plate →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      verifyBtn.disabled = false;
    }
  });
}
