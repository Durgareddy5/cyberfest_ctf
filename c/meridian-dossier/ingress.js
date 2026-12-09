import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
  escapeHtml,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'meridian-dossier',
  node: 'ingress',
  entryLabel: 'RDF Chart',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Naval RDF Triangulation', 360);

  const gridMax = Number(ctx.data.gridMax || 1000);
  const stations = ctx.data.stations || [];

  document.getElementById('rdf-tbody').innerHTML = stations
    .map(
      (s) => `
        <tr>
          <td class="ice">${escapeHtml(s.id)}</td>
          <td>(${escapeHtml(String(s.x))}, ${escapeHtml(String(s.y))})</td>
          <td>${escapeHtml(String(s.magneticBearingDeg))}°</td>
          <td class="amber">${s.declinationDeg >= 0 ? '+' : ''}${escapeHtml(String(s.declinationDeg))}°</td>
        </tr>
      `
    )
    .join('');

  const canvas = document.getElementById('rdf-canvas');
  const g2d = canvas.getContext('2d');
  const xInput = document.getElementById('rdf-x');
  const yInput = document.getElementById('rdf-y');
  const readout = document.getElementById('radar-cursor-readout');

  let pin = null;

  function toCanvas(x, y) {
    const pad = 28;
    const span = canvas.width - pad * 2;
    return [pad + (x / gridMax) * span, canvas.height - pad - (y / gridMax) * span];
  }

  function fromCanvas(cx, cy) {
    const pad = 28;
    const span = canvas.width - pad * 2;
    const x = Math.max(0, Math.min(gridMax, ((cx - pad) / span) * gridMax));
    const y = Math.max(0, Math.min(gridMax, ((canvas.height - pad - cy) / span) * gridMax));
    return [Math.round(x), Math.round(y)];
  }

  function draw() {
    const w = canvas.width;
    const h = canvas.height;
    g2d.clearRect(0, 0, w, h);

    // Grid & radar rings
    g2d.strokeStyle = 'rgba(134, 190, 206, 0.1)';
    g2d.lineWidth = 1;
    for (let v = 0; v <= 1000; v += 200) {
      const [gx] = toCanvas(v, 0);
      const [, gy] = toCanvas(0, v);
      g2d.beginPath(); g2d.moveTo(gx, 28); g2d.lineTo(gx, h - 28); g2d.stroke();
      g2d.beginPath(); g2d.moveTo(28, gy); g2d.lineTo(w - 28, gy); g2d.stroke();
    }

    // Draw stations & uncorrected dashed magnetic lines
    for (const s of stations) {
      const [sx, sy] = toCanvas(s.x, s.y);
      const rad = (s.magneticBearingDeg * Math.PI) / 180;
      const ex = s.x + Math.sin(rad) * 1400;
      const ey = s.y + Math.cos(rad) * 1400;
      const [tx, ty] = toCanvas(ex, ey);

      g2d.save();
      g2d.setLineDash([5, 5]);
      g2d.strokeStyle = 'rgba(240, 180, 90, 0.35)';
      g2d.lineWidth = 1.3;
      g2d.beginPath();
      g2d.moveTo(sx, sy);
      g2d.lineTo(tx, ty);
      g2d.stroke();
      g2d.restore();

      g2d.fillStyle = '#86bece';
      g2d.beginPath();
      g2d.arc(sx, sy, 5, 0, Math.PI * 2);
      g2d.fill();

      g2d.font = '600 10px "IBM Plex Mono", monospace';
      g2d.fillStyle = '#f0f0eb';
      g2d.fillText(s.id, sx + 8, sy - 6);
    }

    // Draw player crosshair
    if (pin) {
      const [px, py] = toCanvas(pin.x, pin.y);
      g2d.strokeStyle = '#5ce1b8';
      g2d.lineWidth = 1.6;
      g2d.beginPath();
      g2d.arc(px, py, 9, 0, Math.PI * 2);
      g2d.moveTo(px - 14, py); g2d.lineTo(px + 14, py);
      g2d.moveTo(px, py - 14); g2d.lineTo(px, py + 14);
      g2d.stroke();
    }

    g2d.font = '600 10px "IBM Plex Mono", monospace';
    g2d.fillStyle = '#86bece';
    g2d.fillText('N ▲', w / 2 - 10, 18);
  }

  canvas.addEventListener('click', (ev) => {
    const rect = canvas.getBoundingClientRect();
    const cx = ((ev.clientX - rect.left) / rect.width) * canvas.width;
    const cy = ((ev.clientY - rect.top) / rect.height) * canvas.height;
    const [x, y] = fromCanvas(cx, cy);
    pin = { x, y };
    xInput.value = String(x);
    yInput.value = String(y);
    readout.textContent = `Pinned crosshair: (${x}, ${y}) nm`;
    soundFX.click?.();
    draw();
  });

  [xInput, yInput].forEach((el) => {
    el.addEventListener('input', () => {
      const x = Number(xInput.value);
      const y = Number(yInput.value);
      if (Number.isFinite(x) && Number.isFinite(y)) {
        pin = { x, y };
        draw();
      }
    });
  });

  document.getElementById('btn-copy-rdf').addEventListener('click', () => {
    navigator.clipboard?.writeText(JSON.stringify({ gridMax, stations }, null, 2));
    showToast({ title: 'COPIED', message: 'Copied RDF stations JSON.', severity: 'info' });
  });

  document.getElementById('rdf-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const x = Number(xInput.value);
    const y = Number(yInput.value);
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('rdf-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/meridian-dossier?node=ingress', {
        method: 'POST',
        body: { x, y },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Solar Fix');
      if (res.vesselMmsi) ctx.setNote('VESSEL MMSI', res.vesselMmsi);
      if (res.interceptDate) ctx.setNote('INTERCEPT DATE', res.interceptDate);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Solar Shadow Chronolocation →');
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
