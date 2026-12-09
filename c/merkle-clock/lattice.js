import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'merkle-clock',
  node: 'lattice',
  entryLabel: 'Silent Transducer',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Optical Phase Lattice', 360);

  const canvas = document.getElementById('optical-canvas');
  const g = canvas.getContext('2d');
  const points = ctx.data.pointCloud?.points || [];
  const slAz = document.getElementById('sl-az');
  const slEl = document.getElementById('sl-el');
  const slFo = document.getElementById('sl-fo');

  function draw() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(300, rect.width);
    const h = Math.max(260, rect.height);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);

    const azDeg = Number(slAz.value);
    const elDeg = Number(slEl.value);
    const foPct = Number(slFo.value);
    document.getElementById('val-az').textContent = `${azDeg}°`;
    document.getElementById('val-el').textContent = `${elDeg}°`;
    document.getElementById('val-fo').textContent = `${foPct}%`;

    g.strokeStyle = 'rgba(134, 190, 206, 0.08)';
    g.beginPath();
    g.moveTo(w / 2, 0); g.lineTo(w / 2, h);
    g.moveTo(0, h / 2); g.lineTo(w, h / 2);
    g.stroke();

    const az = (azDeg * Math.PI) / 180;
    const el = (elDeg * Math.PI) / 180;
    const shear = (foPct - 50) * 0.04;
    const cosY = Math.cos(az), sinY = Math.sin(az);
    const cosX = Math.cos(el), sinX = Math.sin(el);
    const scale = Math.min(w / 46, h / 24);

    for (const [px, py, pz] of points) {
      const x1 = px * cosY + pz * sinY;
      const z1 = -px * sinY + pz * cosY;
      const y2 = py * cosX - z1 * sinX;
      const z2 = py * sinX + z1 * cosX;
      const fx = x1 + z2 * shear;
      const fy = y2 + z2 * shear * 0.45;
      const sx = w / 2 + fx * scale;
      const sy = h / 2 + fy * scale;
      g.fillStyle = Math.abs(z2) < 12 ? '#B4E2EF' : 'rgba(240, 240, 235, 0.72)';
      g.beginPath();
      g.arc(sx, sy, 2.5, 0, Math.PI * 2);
      g.fill();
    }
  }

  [slAz, slEl, slFo].forEach((s) => s.addEventListener('input', draw));
  window.addEventListener('resize', draw);
  draw();

  document.getElementById('lattice-verify-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const answer = document.getElementById('lattice-answer').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('lattice-verify-btn');
    if (!answer) return;
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/merkle-clock?node=lattice', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { answer },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Audio Lab');
      if (res.stage2Glyph) ctx.setNote('OPTICAL GLYPH (s2)', res.stage2Glyph);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Sub-Carrier Audio Lab →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
