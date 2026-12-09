import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
  escapeHtml,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'automaton-vault',
  node: 'matrix',
  entryLabel: 'Margolus Rewind',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Lights-Out Automaton Matrix', 360);

  const initBoard = (ctx.data.initBoard || new Array(25).fill(0)).slice();
  // Store active toggle parity per cell (mod 2)
  const clickSet = new Set();

  const canvas = document.getElementById('matrix-canvas');
  const g = canvas.getContext('2d');
  const hudClicks = document.getElementById('hud-clicks');
  const hudRows = document.getElementById('hud-rows');

  const PAD = 32;
  const CELL = (canvas.width - PAD * 2) / 5;

  function computeBoard() {
    const b = initBoard.slice();
    const dirs = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]];
    for (const key of clickSet) {
      const [r, c] = key.split(',').map(Number);
      for (const [dr, dc] of dirs) {
        const nr = r + dr, nc = c + dc;
        if (nr >= 0 && nr < 5 && nc >= 0 && nc < 5) b[nr * 5 + nc] ^= 1;
      }
    }
    return b;
  }

  function renderMatrix() {
    const board = computeBoard();
    hudClicks.textContent = String(clickSet.size);
    const rowStrs = [0, 1, 2, 3, 4].map((r) => board.slice(r * 5, r * 5 + 5).join(''));
    hudRows.textContent = rowStrs.join(' · ');

    const W = canvas.width;
    g.fillStyle = '#03060a';
    g.fillRect(0, 0, W, W);

    for (let r = 0; r < 5; r++) {
      // Row label on left rim
      g.fillStyle = 'rgba(134, 190, 206, 0.55)';
      g.font = '600 10px "IBM Plex Mono", monospace';
      g.textAlign = 'right';
      g.textBaseline = 'middle';
      g.fillText(`R${r}`, PAD - 8, PAD + r * CELL + CELL * 0.5);

      for (let c = 0; c < 5; c++) {
        const x = PAD + c * CELL;
        const y = PAD + r * CELL;
        const on = board[r * 5 + c] === 1;
        const clicked = clickSet.has(`${r},${c}`);

        g.fillStyle = on ? 'rgba(92, 225, 184, 0.24)' : '#090d14';
        g.strokeStyle = on ? '#5CE1B8' : 'rgba(134, 190, 206, 0.22)';
        g.lineWidth = on ? 2.2 : 1.2;
        g.fillRect(x + 5, y + 5, CELL - 10, CELL - 10);
        g.strokeRect(x + 5, y + 5, CELL - 10, CELL - 10);

        // Glowing center diode
        g.fillStyle = on ? '#5CE1B8' : '#1b2430';
        g.beginPath();
        g.arc(x + CELL * 0.5, y + CELL * 0.5, on ? 12 : 6, 0, Math.PI * 2);
        g.fill();

        // Subtle amber corner dot if player toggled this cell
        if (clicked) {
          g.fillStyle = '#F0B45A';
          g.beginPath();
          g.arc(x + CELL - 13, y + 13, 3.2, 0, Math.PI * 2);
          g.fill();
        }
      }
    }
  }

  renderMatrix();

  canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const my = ((e.clientY - rect.top) / rect.height) * canvas.height;
    const c = Math.floor((mx - PAD) / CELL);
    const r = Math.floor((my - PAD) / CELL);
    if (r < 0 || r >= 5 || c < 0 || c >= 5) return;
    const key = `${r},${c}`;
    if (clickSet.has(key)) clickSet.delete(key);
    else clickSet.add(key);
    soundFX.click?.();
    renderMatrix();
  });

  document.getElementById('btn-reset-mat').addEventListener('click', () => {
    clickSet.clear();
    renderMatrix();
  });

  document.getElementById('matrix-verify-btn').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const fb = document.getElementById('node-feedback');
    btn.disabled = true;
    const clicks = Array.from(clickSet).map((k) => {
      const [r, c] = k.split(',').map(Number);
      return { r, c };
    });
    try {
      const res = await ctx.missionFetch('/api/challenges/automaton-vault?node=matrix', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { clicks },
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
