import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
  escapeHtml,
} from '/c/_shared/mission-core.js';

function computeRuns(bits) {
  const out = [];
  let cur = 0;
  for (let i = 0; i < bits.length; i++) {
    if (bits[i]) cur += 1;
    else if (cur > 0) {
      out.push(cur);
      cur = 0;
    }
  }
  if (cur > 0) out.push(cur);
  return out.length ? out : [0];
}

function sameRuns(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

const ctx = await createMissionContext({
  slug: 'echo-archive',
  node: 'tomography',
  entryLabel: 'Bit-Plane Lab',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'X-Ray Tomography Cross-Section Vault', 360);

  const spec = ctx.data.spec || {};
  const N = Number(spec.gridSize || 7);
  const colRuns = spec.colRuns || Array.from({ length: N }, () => [0]);
  const rowRunsVisible = spec.rowRunsVisible || [];

  // Cell states: 0 = empty, 1 = metal, 2 = air-mark (x)
  const cells = Array.from({ length: N }, () => new Array(N).fill(0));
  let paintMode = 'metal'; // 'metal' | 'air'

  const boardEl = document.getElementById('tomo-board');
  const hudMetal = document.getElementById('hud-metal');
  const hudPaint = document.getElementById('hud-paint');
  const hudDiagMain = document.getElementById('hud-diag-main');
  const hudDiagAnti = document.getElementById('hud-diag-anti');

  const colClueEls = [];
  const rowClueEls = [];
  const cellBtns = Array.from({ length: N }, () => new Array(N));

  // Build corner + 7 column clue headers
  const corner = document.createElement('div');
  corner.className = 'ea-tomo-corner';
  corner.innerHTML = '<span>RADON</span><span class="ice">7×7 CORE</span>';
  boardEl.appendChild(corner);

  for (let c = 0; c < N; c++) {
    const el = document.createElement('div');
    el.className = 'ea-tomo-col-clue';
    el.innerHTML = `<div class="muted" style="font-size:0.6rem;margin-bottom:auto">C${c}</div>` +
      colRuns[c].map((v) => `<span>${v}</span>`).join('');
    boardEl.appendChild(el);
    colClueEls.push(el);
  }

  // Build 7 rows: left clue + 7 voxel buttons
  for (let r = 0; r < N; r++) {
    const rEl = document.createElement('div');
    if (r < rowRunsVisible.length) {
      rEl.className = 'ea-tomo-row-clue';
      rEl.innerHTML = `<span class="muted" style="font-size:0.62rem;margin-right:auto">R${r}</span><span>${rowRunsVisible[r].join(' ')}</span>`;
    } else {
      rEl.className = 'ea-tomo-row-clue is-offline';
      rEl.innerHTML = `<span>R${r} · OFFLINE</span>`;
    }
    boardEl.appendChild(rEl);
    rowClueEls.push(rEl);

    for (let c = 0; c < N; c++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ea-tomo-cell';
      btn.dataset.r = String(r);
      btn.dataset.c = String(c);

      btn.addEventListener('click', () => {
        if (paintMode === 'metal') {
          cells[r][c] = cells[r][c] === 1 ? 0 : 1;
        } else {
          cells[r][c] = cells[r][c] === 2 ? 0 : 2;
        }
        soundFX.click?.();
        syncBoardUI();
      });

      btn.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        cells[r][c] = cells[r][c] === 2 ? 0 : 2;
        soundFX.click?.();
        syncBoardUI();
      });

      boardEl.appendChild(btn);
      cellBtns[r][c] = btn;
    }
  }

  function syncBoardUI() {
    let metalTotal = 0;
    let mainDiag = 0;
    let antiDiag = 0;

    for (let r = 0; r < N; r++) {
      const rowBits = [];
      for (let c = 0; c < N; c++) {
        const st = cells[r][c];
        const btn = cellBtns[r][c];
        btn.classList.toggle('is-metal', st === 1);
        btn.classList.toggle('is-air', st === 2);
        btn.textContent = st === 1 ? '■' : st === 2 ? '×' : '';
        const bit = st === 1 ? 1 : 0;
        rowBits.push(bit);
        metalTotal += bit;
        if (r === c) mainDiag += bit;
        if (r + c === N - 1) antiDiag += bit;
      }
      if (r < rowRunsVisible.length) {
        rowClueEls[r].classList.toggle('is-sat', sameRuns(computeRuns(rowBits), rowRunsVisible[r]));
      }
    }

    for (let c = 0; c < N; c++) {
      const colBits = [];
      for (let r = 0; r < N; r++) colBits.push(cells[r][c] === 1 ? 1 : 0);
      colClueEls[c].classList.toggle('is-sat', sameRuns(computeRuns(colBits), colRuns[c]));
    }

    hudMetal.textContent = String(metalTotal);
    hudDiagMain.textContent = String(mainDiag);
    hudDiagAnti.textContent = String(antiDiag);
  }

  document.querySelectorAll('#tomo-mode-grp .ea-seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      paintMode = btn.dataset.paint;
      document.querySelectorAll('#tomo-mode-grp .ea-seg-btn').forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      hudPaint.textContent = paintMode === 'metal' ? 'FILL METAL (■)' : 'MARK AIR (×)';
      soundFX.click?.();
    });
  });

  document.getElementById('btn-clear-tomo').addEventListener('click', () => {
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) cells[r][c] = 0;
    }
    soundFX.click?.();
    syncBoardUI();
  });

  syncBoardUI();

  document.getElementById('tomo-verify-btn').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const fb = document.getElementById('node-feedback');
    btn.disabled = true;
    const grid = cells.map((row) => row.map((st) => (st === 1 ? 1 : 0)));
    try {
      const res = await ctx.missionFetch('/api/challenges/echo-archive?node=tomography', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { grid },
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
