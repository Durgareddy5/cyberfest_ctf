import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'loom-protocol',
  node: 'waveform',
  entryLabel: 'Switchboard',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Lissajous Phase-Lock Scope', 360);

  const refTrace = Array.isArray(ctx.data.trace) ? ctx.data.trace : [];
  const N = refTrace.length || 240;

  const canvas = document.getElementById('scope-canvas');
  const g = canvas.getContext('2d');
  const slFx = document.getElementById('sl-fx');
  const slFy = document.getElementById('sl-fy');
  const slPhi = document.getElementById('sl-phi');
  const valFx = document.getElementById('val-fx');
  const valFy = document.getElementById('val-fy');
  const valPhi = document.getElementById('val-phi');
  const hudRatio = document.getElementById('hud-ratio');
  const hudPhi = document.getElementById('hud-phi');
  const hudCorr = document.getElementById('hud-corr');
  const readyLabel = document.getElementById('pll-ready-label');

  let userTrace = [];

  function recomputeUserTrace() {
    const fX = Number(slFx.value);
    const fY = Number(slFy.value);
    const phiDeg = Number(slPhi.value);
    const phi = (phiDeg * Math.PI) / 180;

    valFx.textContent = String(fX);
    valFy.textContent = String(fY);
    valPhi.textContent = `${phiDeg}°`;
    hudRatio.textContent = `${fX} : ${fY}`;
    hudPhi.textContent = `${phiDeg}°`;

    userTrace = new Array(N);
    let errSq = 0;
    for (let i = 0; i < N; i++) {
      const t = (i / N) * Math.PI * 2;
      const x = Math.sin(fX * t);
      const y = Math.sin(fY * t + phi);
      userTrace[i] = [x, y];
      if (refTrace[i]) {
        const dx = x - refTrace[i][0];
        const dy = y - refTrace[i][1];
        errSq += dx * dx + dy * dy;
      }
    }
    const rmsErr = Math.sqrt(errSq / Math.max(1, N));
    const corr = Math.max(0, Math.min(100, (1 - rmsErr / 1.4) * 100));
    hudCorr.textContent = `${corr.toFixed(1)}%`;
    hudCorr.className = corr >= 99.5 ? 'mint' : corr >= 80 ? 'amber' : 'muted';
    readyLabel.textContent = corr >= 99.5
      ? 'Phase-lock discriminator synchronized — ready to engage'
      : 'Synchronize cyan trace & traveling bead with amber reference';
    readyLabel.style.color = corr >= 99.5 ? 'var(--mint)' : 'var(--text-muted)';
  }

  recomputeUserTrace();
  slFx.addEventListener('input', recomputeUserTrace);
  slFy.addEventListener('input', recomputeUserTrace);
  slPhi.addEventListener('input', recomputeUserTrace);

  function renderScope(now) {
    const W = canvas.width;
    const H = canvas.height;
    const cx = W * 0.5;
    const cy = H * 0.5;
    const rx = W * 0.39;
    const ry = H * 0.40;

    g.fillStyle = '#03060a';
    g.fillRect(0, 0, W, H);

    // CRT Graticule
    g.strokeStyle = 'rgba(134, 190, 206, 0.1)';
    g.lineWidth = 1;
    for (let i = 1; i < 8; i++) {
      const x = (W / 8) * i;
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke();
    }
    for (let i = 1; i < 6; i++) {
      const y = (H / 6) * i;
      g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
    }
    g.strokeStyle = 'rgba(134, 190, 206, 0.22)';
    g.beginPath();
    g.moveTo(0, cy); g.lineTo(W, cy);
    g.moveTo(cx, 0); g.lineTo(cx, H);
    g.stroke();

    const beadIdx = Math.floor((now * 0.045) % N);

    // Amber Reference Trace (dashed)
    if (refTrace.length) {
      g.save();
      g.strokeStyle = 'rgba(240, 180, 90, 0.72)';
      g.lineWidth = 2.4;
      g.setLineDash([6, 5]);
      g.beginPath();
      for (let i = 0; i <= N; i++) {
        const pt = refTrace[i % N];
        const px = cx + pt[0] * rx;
        const py = cy - pt[1] * ry;
        if (i === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.stroke();
      g.setLineDash([]);

      // Amber traveling bead
      const rb = refTrace[beadIdx];
      g.fillStyle = '#F0B45A';
      g.beginPath();
      g.arc(cx + rb[0] * rx, cy - rb[1] * ry, 7, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }

    // Cyan Tunable Oscillator Trace
    if (userTrace.length) {
      g.save();
      g.strokeStyle = 'rgba(134, 190, 206, 0.22)';
      g.lineWidth = 7;
      g.beginPath();
      for (let i = 0; i <= N; i++) {
        const pt = userTrace[i % N];
        const px = cx + pt[0] * rx;
        const py = cy - pt[1] * ry;
        if (i === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.stroke();

      g.strokeStyle = '#86BECE';
      g.lineWidth = 2.2;
      g.stroke();

      // Cyan traveling bead
      const ub = userTrace[beadIdx];
      g.fillStyle = '#d4f6ff';
      g.beginPath();
      g.arc(cx + ub[0] * rx, cy - ub[1] * ry, 4.5, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }

    requestAnimationFrame(renderScope);
  }

  requestAnimationFrame(renderScope);

  document.getElementById('waveform-verify-btn').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const fb = document.getElementById('node-feedback');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/loom-protocol?node=waveform', {
        method: 'POST',
        passToken: ctx.passToken,
        body: {
          fX: Number(slFx.value),
          fY: Number(slFy.value),
          phaseDeg: Number(slPhi.value),
        },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Config Serializer');
      if (res.lissajousTag) ctx.setNote('PHASE LOCK', res.lissajousTag);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Unmarked Config Serializer →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
