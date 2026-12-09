import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  scrambleText,
  escapeHtml,
} from '/c/_shared/mission-core.js';

const SCOPE_COLORS = ['#86BECE', '#F0B45A', '#5CE1B8'];

const ctx = await createMissionContext({
  slug: 'helios-archive',
  node: 'ingress',
  entryLabel: 'Periscopes',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Coastal Periscope Triangulation', 360);

  const scopes = (ctx.data.periscopes || []).map((p, idx) => ({
    ...p,
    color: SCOPE_COLORS[idx % SCOPE_COLORS.length],
    viewDeg: Number(p.initViewDeg ?? 0),
    beaconDeg: ((Number(p.encodedBearing) - Number(p.phaseShift)) % 360 + 360) % 360,
  }));
  const markers = ctx.data.markers || [];

  const mount = document.getElementById('periscopes-mount');
  mount.innerHTML = scopes
    .map(
      (s, i) => `
      <div class="ha-scope-card">
        <div class="ha-scope-head">
          <span style="color:${s.color}">● POST ${escapeHtml(s.id)}</span>
          <strong id="scope-deg-${i}" style="color:${s.color}">${String(Math.round(s.viewDeg)).padStart(3, '0')}°</strong>
        </div>
        <canvas class="ha-scope-canvas" id="scope-cv-${i}" width="260" height="82"></canvas>
        <input type="range" id="scope-sl-${i}" min="0" max="359" step="1" value="${Math.round(s.viewDeg)}" style="width:100%;margin-top:8px;accent-color:${s.color}" />
      </div>
    `
    )
    .join('');

  const scopeContexts = scopes.map((s, i) => {
    const cv = document.getElementById(`scope-cv-${i}`);
    const sl = document.getElementById(`scope-sl-${i}`);
    const degEl = document.getElementById(`scope-deg-${i}`);

    let dragging = false;
    let lastX = 0;

    function setDeg(d) {
      s.viewDeg = ((d % 360) + 360) % 360;
      sl.value = String(Math.round(s.viewDeg) % 360);
      degEl.textContent = `${String(Math.round(s.viewDeg) % 360).padStart(3, '0')}°`;
    }

    sl.addEventListener('input', () => setDeg(Number(sl.value)));

    cv.addEventListener('pointerdown', (e) => {
      dragging = true;
      lastX = e.clientX;
      cv.setPointerCapture?.(e.pointerId);
    });
    cv.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      lastX = e.clientX;
      setDeg(s.viewDeg - dx * 0.45);
    });
    const stop = () => { dragging = false; };
    cv.addEventListener('pointerup', stop);
    cv.addEventListener('pointercancel', stop);

    return { cv, g: cv.getContext('2d'), scope: s };
  });

  const chartCv = document.getElementById('chart-canvas');
  const cg = chartCv.getContext('2d');

  function wrapDeltaDeg(target, view) {
    let d = ((target - view + 540) % 360) - 180;
    return d;
  }

  function renderAll(now) {
    const pulse = 0.55 + 0.45 * Math.sin(now * 0.008);

    // 1. Render all 3 periscope horizons (FOV = 70 degrees)
    const FOV = 70;
    for (const { cv, g, scope } of scopeContexts) {
      const W = cv.width;
      const H = cv.height;
      const horizonY = Math.round(H * 0.68);

      // Night-sky & sea gradient
      g.fillStyle = '#04070c';
      g.fillRect(0, 0, W, horizonY);
      g.fillStyle = '#071018';
      g.fillRect(0, horizonY, W, H - horizonY);

      // Coastal terrain ridge silhouette
      g.fillStyle = '#0f1822';
      g.beginPath();
      g.moveTo(0, horizonY);
      for (let x = 0; x <= W; x += 4) {
        const degAtX = ((scope.viewDeg + ((x / W) - 0.5) * FOV) % 360 + 360) % 360;
        let h = 2;
        for (const pk of scope.peaks) {
          const dd = Math.abs(wrapDeltaDeg(pk.deg, degAtX));
          if (dd < pk.w) {
            h += pk.h * Math.cos((dd / pk.w) * (Math.PI / 2)) * 0.65;
          }
        }
        g.lineTo(x, horizonY - h);
      }
      g.lineTo(W, horizonY);
      g.closePath();
      g.fill();

      // Compass ticks along top
      g.strokeStyle = 'rgba(134, 190, 206, 0.25)';
      g.fillStyle = 'rgba(134, 190, 206, 0.55)';
      g.font = '9px "IBM Plex Mono", monospace';
      g.textAlign = 'center';
      const startDeg = Math.floor(scope.viewDeg - FOV / 2);
      for (let d = startDeg - (startDeg % 10); d <= startDeg + FOV + 10; d += 10) {
        const normD = ((d % 360) + 360) % 360;
        const delta = wrapDeltaDeg(normD, scope.viewDeg);
        const x = W * 0.5 + (delta / FOV) * W;
        if (x < -10 || x > W + 10) continue;
        const major = normD % 30 === 0;
        g.beginPath();
        g.moveTo(x, 0);
        g.lineTo(x, major ? 10 : 5);
        g.stroke();
        if (major) g.fillText(`${String(normD).padStart(3, '0')}`, x, 20);
      }

      // Lighthouse beacon spire on the horizon
      const bDelta = wrapDeltaDeg(scope.beaconDeg, scope.viewDeg);
      if (Math.abs(bDelta) <= FOV * 0.6) {
        const bx = W * 0.5 + (bDelta / FOV) * W;
        // Tower silhouette
        g.fillStyle = '#d6e3ea';
        g.fillRect(bx - 2.5, horizonY - 22, 5, 22);
        // Blinking beacon lamp
        g.beginPath();
        g.arc(bx, horizonY - 24, 9 * pulse + 3, 0, Math.PI * 2);
        g.fillStyle = `rgba(240, 180, 90, ${(0.22 * pulse).toFixed(3)})`;
        g.fill();
        g.beginPath();
        g.arc(bx, horizonY - 24, 3.2, 0, Math.PI * 2);
        g.fillStyle = '#fff5d6';
        g.fill();
      }

      // Center optical crosshair
      const locked = Math.abs(bDelta) <= 2.2;
      g.strokeStyle = locked ? 'rgba(92, 225, 184, 0.85)' : 'rgba(240, 240, 235, 0.35)';
      g.lineWidth = locked ? 1.5 : 1;
      g.beginPath();
      g.moveTo(W * 0.5, 22);
      g.lineTo(W * 0.5, H);
      g.moveTo(0, horizonY);
      g.lineTo(W, horizonY);
      g.stroke();
    }

    // 2. Render Tactical Maritime Chart with live compass rays
    const CW = chartCv.width;
    const CH = chartCv.height;
    cg.fillStyle = '#03060a';
    cg.fillRect(0, 0, CW, CH);

    // Subtle nautical grid
    cg.strokeStyle = 'rgba(134, 190, 206, 0.08)';
    cg.lineWidth = 1;
    for (let x = 40; x < CW; x += 60) {
      cg.beginPath();
      cg.moveTo(x, 0);
      cg.lineTo(x, CH);
      cg.stroke();
    }
    for (let y = 40; y < CH; y += 60) {
      cg.beginPath();
      cg.moveTo(0, y);
      cg.lineTo(CW, y);
      cg.stroke();
    }

    // Bearing rays from all 3 posts
    for (const s of scopes) {
      const rad = (s.viewDeg * Math.PI) / 180;
      const dx = Math.sin(rad);
      const dy = -Math.cos(rad);
      const len = 950;
      cg.save();
      cg.strokeStyle = s.color;
      cg.globalAlpha = 0.72;
      cg.lineWidth = 1.8;
      cg.setLineDash([7, 5]);
      cg.beginPath();
      cg.moveTo(s.x, s.y);
      cg.lineTo(s.x + dx * len, s.y + dy * len);
      cg.stroke();
      cg.restore();
    }

    // 16 Maritime Beacon Markers
    for (const m of markers) {
      cg.fillStyle = 'rgba(16, 22, 30, 0.92)';
      cg.strokeStyle = 'rgba(134, 190, 206, 0.45)';
      cg.lineWidth = 1.2;
      cg.beginPath();
      cg.arc(m.x, m.y, 5, 0, Math.PI * 2);
      cg.fill();
      cg.stroke();

      cg.fillStyle = '#cfe5ee';
      cg.font = '600 10.5px "IBM Plex Mono", monospace';
      cg.textAlign = 'center';
      cg.fillText(m.code, m.x, m.y - 10);
    }

    // 3 Coastal Observatory Posts
    for (const s of scopes) {
      cg.fillStyle = s.color;
      cg.beginPath();
      cg.arc(s.x, s.y, 8, 0, Math.PI * 2);
      cg.fill();
      cg.strokeStyle = 'rgba(255,255,255,0.4)';
      cg.lineWidth = 1.5;
      cg.stroke();

      cg.fillStyle = s.color;
      cg.font = '700 10px "IBM Plex Mono", monospace';
      cg.textAlign = 'center';
      cg.fillText(s.id, s.x, s.y + 20);
    }

    requestAnimationFrame(renderAll);
  }

  requestAnimationFrame(renderAll);

  document.getElementById('ingress-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const code = document.getElementById('bearing-code-in').value.trim().toUpperCase();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('ingress-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/helios-archive?node=ingress', {
        method: 'POST',
        body: { code },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Spectral Table');
      if (res.bearingCode) ctx.setNote('SECTOR FIX', res.bearingCode);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Multi-Band Spectral Table →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
