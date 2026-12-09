import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
  escapeHtml,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'enigma-forge',
  node: 'gears',
  entryLabel: 'Cipher Disk',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Epicyclic Planetary Gear Vault', 360);

  const initPos = (ctx.data.initPos || [0, 0, 0]).slice();
  const cranks = ctx.data.cranks || [[1, 1, 0], [0, 1, 1], [1, 2, 2]];
  const crankCounts = [0, 0, 0];

  const curPos = initPos.slice();
  const animAngle = initPos.slice(); // continuous tooth angle for smooth visual rotation

  const canvas = document.getElementById('gears-canvas');
  const g = canvas.getContext('2d');
  const hudA = document.getElementById('hud-ga');
  const hudB = document.getElementById('hud-gb');
  const hudC = document.getElementById('hud-gc');
  const ctrlMount = document.getElementById('crank-controls');

  function recomputeGears() {
    for (let gi = 0; gi < 3; gi++) {
      let v = initPos[gi];
      for (let k = 0; k < 3; k++) v += crankCounts[k] * cranks[k][gi];
      curPos[gi] = ((v % 12) + 12) % 12;
    }
    hudA.textContent = String(curPos[0]);
    hudB.textContent = String(curPos[1]);
    hudC.textContent = String(curPos[2]);
    for (let k = 0; k < 3; k++) {
      const el = document.getElementById(`crank-val-${k}`);
      if (el) el.textContent = crankCounts[k] > 0 ? `+${crankCounts[k]}` : String(crankCounts[k]);
    }
  }

  ctrlMount.innerHTML = [0, 1, 2]
    .map(
      (k) => `
      <div class="ef-crank-card">
        <div class="amber" style="font-size:0.72rem;letter-spacing:0.1em">CRANK ${k + 1}</div>
        <div style="margin-top:4px;font-size:0.72rem;color:var(--text-muted)">TURNS: <strong id="crank-val-${k}" class="ice">0</strong></div>
        <div class="ef-crank-btns">
          <button type="button" data-crank="${k}" data-delta="-1">⟲ −1</button>
          <button type="button" data-crank="${k}" data-delta="1">+1 ⟳</button>
        </div>
      </div>
    `
    )
    .join('');

  ctrlMount.querySelectorAll('button[data-crank]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const k = Number(btn.dataset.crank);
      const d = Number(btn.dataset.delta);
      crankCounts[k] += d;
      soundFX.click?.();
      recomputeGears();
    });
  });

  document.getElementById('btn-reset-gears').addEventListener('click', () => {
    crankCounts[0] = 0; crankCounts[1] = 0; crankCounts[2] = 0;
    recomputeGears();
  });

  recomputeGears();

  function drawGearWheel(cx, cy, outerR, toothVal, label, color) {
    const teeth = 12;
    const rotRad = -(toothVal * Math.PI * 2) / teeth;

    // Top pointer indicator
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(cx, cy - outerR - 18);
    g.lineTo(cx - 7, cy - outerR - 29);
    g.lineTo(cx + 7, cy - outerR - 29);
    g.closePath();
    g.fill();

    g.save();
    g.translate(cx, cy);
    g.rotate(rotRad);

    // Gear teeth silhouette
    g.beginPath();
    const innerR = outerR - 11;
    for (let i = 0; i < teeth; i++) {
      const a0 = -Math.PI / 2 + (i * Math.PI * 2) / teeth - 0.13;
      const a1 = -Math.PI / 2 + (i * Math.PI * 2) / teeth + 0.13;
      const a2 = -Math.PI / 2 + ((i + 0.5) * Math.PI * 2) / teeth - 0.11;
      const a3 = -Math.PI / 2 + ((i + 0.5) * Math.PI * 2) / teeth + 0.11;
      if (i === 0) g.moveTo(Math.cos(a0) * outerR, Math.sin(a0) * outerR);
      else g.lineTo(Math.cos(a0) * outerR, Math.sin(a0) * outerR);
      g.lineTo(Math.cos(a1) * outerR, Math.sin(a1) * outerR);
      g.lineTo(Math.cos(a2) * innerR, Math.sin(a2) * innerR);
      g.lineTo(Math.cos(a3) * innerR, Math.sin(a3) * innerR);
    }
    g.closePath();
    g.fillStyle = '#14171f';
    g.fill();
    g.strokeStyle = color;
    g.lineWidth = 1.8;
    g.stroke();

    // Inner spokes & tooth index labels 0..11
    g.beginPath();
    g.arc(0, 0, innerR - 22, 0, Math.PI * 2);
    g.strokeStyle = 'rgba(255,255,255,0.14)';
    g.lineWidth = 1;
    g.stroke();

    g.fillStyle = color;
    g.font = '700 11px "IBM Plex Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let i = 0; i < teeth; i++) {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / teeth;
      const tx = Math.cos(a) * (innerR - 11);
      const ty = Math.sin(a) * (innerR - 11);
      g.save();
      g.translate(tx, ty);
      g.rotate(a + Math.PI / 2);
      g.fillText(String(i), 0, 0);
      g.restore();
    }

    g.restore();

    // Fixed center label
    g.fillStyle = '#07090e';
    g.beginPath(); g.arc(cx, cy, 24, 0, Math.PI * 2); g.fill();
    g.strokeStyle = color; g.lineWidth = 1.4; g.stroke();
    g.fillStyle = color;
    g.font = '700 12px "IBM Plex Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(label, cx, cy);
  }

  function renderVault() {
    const W = canvas.width;
    const H = canvas.height;
    g.fillStyle = '#030508';
    g.fillRect(0, 0, W, H);

    // Smooth shortest-arc gear rotation
    for (let i = 0; i < 3; i++) {
      let diff = curPos[i] - animAngle[i];
      if (diff > 6) diff -= 12;
      if (diff < -6) diff += 12;
      animAngle[i] = ((animAngle[i] + diff * 0.22) % 12 + 12) % 12;
    }

    // Connecting drive shaft behind gears
    g.strokeStyle = 'rgba(232, 197, 107, 0.2)';
    g.lineWidth = 8;
    g.beginPath();
    g.moveTo(120, 165);
    g.lineTo(520, 165);
    g.stroke();

    drawGearWheel(128, 165, 82, animAngle[0], 'A', '#F0B45A');
    drawGearWheel(320, 165, 82, animAngle[1], 'B', '#86BECE');
    drawGearWheel(512, 165, 82, animAngle[2], 'C', '#5CE1B8');

    requestAnimationFrame(renderVault);
  }
  requestAnimationFrame(renderVault);

  document.getElementById('gears-verify-btn').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const fb = document.getElementById('node-feedback');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/enigma-forge?node=gears', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { crankCounts },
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
