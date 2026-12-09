import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
  escapeHtml,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'astrolabe-kernel',
  node: 'astrolabe',
  entryLabel: 'L1 Cache Lab',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Celestial Astrolabe Planisphere Vault', 360);

  const spec = ctx.data.spec || {};
  const TICKS = Number(spec.ticks || 24);
  const outerGlyphs = Array.isArray(spec.outerGlyphTicks) ? spec.outerGlyphTicks : [];
  const outerStars = Array.isArray(spec.outerStars) ? spec.outerStars : [];
  const midApertures = Array.isArray(spec.midApertures) ? spec.midApertures : [];

  const canvas = document.getElementById('astrolabe-canvas');
  const g = canvas.getContext('2d');

  const hudOuter = document.getElementById('hud-outer');
  const hudMid = document.getElementById('hud-mid');
  const hudInner = document.getElementById('hud-inner');
  const hudSum = document.getElementById('hud-sum');
  const lblOuter = document.getElementById('lbl-outer-deg');
  const lblMid = document.getElementById('lbl-mid-deg');
  const lblInner = document.getElementById('lbl-inner-deg');
  const statusEl = document.getElementById('astro-conj-status');

  let posOuter = 0;
  let posMid = 0;
  let posInner = 0;

  function tickAngle(tick) {
    // Tick 0 = 12 o'clock Zenith (-PI/2), increasing clockwise
    return (tick / TICKS) * Math.PI * 2 - Math.PI / 2;
  }

  function renderAstrolabe() {
    const sumMod = (posOuter + posMid + posInner) % TICKS;
    hudOuter.textContent = String(posOuter);
    hudMid.textContent = String(posMid);
    hudInner.textContent = String(posInner);
    hudSum.textContent = String(sumMod);

    lblOuter.textContent = `${posOuter * 15}° (T${String(posOuter).padStart(2, '0')})`;
    lblMid.textContent = `${posMid * 15}° (T${String(posMid).padStart(2, '0')})`;
    lblInner.textContent = `${posInner * 15}° (T${String(posInner).padStart(2, '0')})`;

    const W = canvas.width;
    const cx = W / 2;
    const cy = W / 2;

    g.fillStyle = '#03060a';
    g.fillRect(0, 0, W, W);

    // Subtle radial celestial glow
    const bgGrad = g.createRadialGradient(cx, cy, 18, cx, cy, 240);
    bgGrad.addColorStop(0, 'rgba(232, 197, 107, 0.10)');
    bgGrad.addColorStop(0.55, 'rgba(134, 190, 206, 0.05)');
    bgGrad.addColorStop(1, 'rgba(3, 6, 10, 0)');
    g.fillStyle = bgGrad;
    g.beginPath();
    g.arc(cx, cy, 240, 0, Math.PI * 2);
    g.fill();

    // 1. Fixed Horizon Mater Rim + 24 tick marks
    const R_HORIZON = 236;
    g.strokeStyle = 'rgba(232, 197, 107, 0.32)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(cx, cy, R_HORIZON, 0, Math.PI * 2);
    g.stroke();

    for (let t = 0; t < TICKS; t++) {
      const a = tickAngle(t);
      const rIn = t % 3 === 0 ? R_HORIZON - 10 : R_HORIZON - 5;
      g.strokeStyle = t === 0 ? '#F0B45A' : 'rgba(134, 190, 206, 0.25)';
      g.lineWidth = t === 0 ? 2.5 : 1;
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * rIn, cy + Math.sin(a) * rIn);
      g.lineTo(cx + Math.cos(a) * R_HORIZON, cy + Math.sin(a) * R_HORIZON);
      g.stroke();
    }

    // Zenith Crown Marker at 12 o'clock
    g.fillStyle = '#F0B45A';
    g.beginPath();
    g.moveTo(cx, cy - R_HORIZON - 14);
    g.lineTo(cx - 8, cy - R_HORIZON - 2);
    g.lineTo(cx + 8, cy - R_HORIZON - 2);
    g.closePath();
    g.fill();
    g.font = '600 9px "IBM Plex Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'bottom';
    g.fillText('ZENITH', cx, cy - R_HORIZON - 15);

    // 2. Outer Rete Ring (R = 198..154)
    const R_OUTER_GLYPH = 204;
    const R_OUTER_STAR = 166;
    g.strokeStyle = 'rgba(240, 180, 90, 0.48)';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(cx, cy, 184, 0, Math.PI * 2);
    g.stroke();

    let zenithName = '--';
    for (const gl of outerGlyphs) {
      const wt = (gl.localTick + posOuter) % TICKS;
      if (wt === 0) zenithName = gl.name;
      const a = tickAngle(wt);
      const gx = cx + Math.cos(a) * R_OUTER_GLYPH;
      const gy = cy + Math.sin(a) * R_OUTER_GLYPH;

      g.fillStyle = wt === 0 ? '#F0B45A' : 'rgba(240, 180, 90, 0.72)';
      g.font = wt === 0 ? '700 10px "IBM Plex Mono", monospace' : '500 9px "IBM Plex Mono", monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(gl.name, gx, gy);
    }

    // 3. Middle Tympanum Disc (R = 128)
    const R_MID = 128;
    g.strokeStyle = 'rgba(134, 190, 206, 0.45)';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(cx, cy, R_MID, 0, Math.PI * 2);
    g.stroke();

    // Check star-aperture conjunctions
    const activeConjs = [];
    const starWorld = outerStars.map((st) => ({
      ...st,
      worldTick: (st.localTick + posOuter) % TICKS,
    }));
    const apWorld = midApertures.map((ap) => ({
      ...ap,
      worldTick: (ap.localTick + posMid) % TICKS,
    }));

    for (const st of starWorld) {
      for (const ap of apWorld) {
        if (st.worldTick === ap.worldTick) {
          activeConjs.push(`${ap.name} ∩ ${st.name}`);
          // Draw luminous conjunction beam
          const a = tickAngle(st.worldTick);
          g.save();
          g.strokeStyle = 'rgba(92, 225, 184, 0.75)';
          g.lineWidth = 3;
          g.beginPath();
          g.moveTo(cx + Math.cos(a) * R_MID, cy + Math.sin(a) * R_MID);
          g.lineTo(cx + Math.cos(a) * R_OUTER_STAR, cy + Math.sin(a) * R_OUTER_STAR);
          g.stroke();
          g.restore();
        }
      }
    }

    // Draw Outer Stars
    for (const st of starWorld) {
      const a = tickAngle(st.worldTick);
      const sx = cx + Math.cos(a) * R_OUTER_STAR;
      const sy = cy + Math.sin(a) * R_OUTER_STAR;
      g.fillStyle = '#F0B45A';
      g.beginPath();
      g.arc(sx, sy, 6.5, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#fde68a';
      g.font = '600 9px "IBM Plex Mono", monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(st.name, cx + Math.cos(a) * (R_OUTER_STAR - 17), cy + Math.sin(a) * (R_OUTER_STAR - 17));
    }

    // Draw Mid Apertures
    let sightedAp = 'NONE';
    for (const ap of apWorld) {
      const a = tickAngle(ap.worldTick);
      const ax = cx + Math.cos(a) * R_MID;
      const ay = cy + Math.sin(a) * R_MID;
      const isSighted = ap.worldTick === posInner;
      if (isSighted) sightedAp = ap.name;

      g.fillStyle = isSighted ? 'rgba(92, 225, 184, 0.35)' : '#05090f';
      g.strokeStyle = isSighted ? '#5CE1B8' : '#86BECE';
      g.lineWidth = 2.2;
      g.beginPath();
      g.arc(ax, ay, 8.5, 0, Math.PI * 2);
      g.fill();
      g.stroke();

      g.fillStyle = isSighted ? '#5CE1B8' : '#86BECE';
      g.font = '600 9px "IBM Plex Mono", monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(ap.name, cx + Math.cos(a) * (R_MID - 22), cy + Math.sin(a) * (R_MID - 22));
    }

    // 4. Inner Meridian Alidade Rule (primary needle points at posInner)
    const R_INNER = 84;
    g.strokeStyle = 'rgba(92, 225, 184, 0.25)';
    g.lineWidth = 1.2;
    g.beginPath();
    g.arc(cx, cy, R_INNER, 0, Math.PI * 2);
    g.stroke();

    const angIn = tickAngle(posInner);
    const tipX = cx + Math.cos(angIn) * (R_MID - 10);
    const tipY = cy + Math.sin(angIn) * (R_MID - 10);
    const tailX = cx - Math.cos(angIn) * (R_INNER - 8);
    const tailY = cy - Math.sin(angIn) * (R_INNER - 8);

    g.strokeStyle = '#5CE1B8';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(tailX, tailY);
    g.lineTo(tipX, tipY);
    g.stroke();

    // Golden primary arrowhead
    g.fillStyle = '#F0B45A';
    g.beginPath();
    g.moveTo(tipX, tipY);
    g.lineTo(tipX - 11 * Math.cos(angIn - 0.35), tipY - 11 * Math.sin(angIn - 0.35));
    g.lineTo(tipX - 11 * Math.cos(angIn + 0.35), tipY - 11 * Math.sin(angIn + 0.35));
    g.closePath();
    g.fill();

    // Central brass pivot boss
    g.fillStyle = '#0a0f16';
    g.strokeStyle = '#F0B45A';
    g.lineWidth = 2.4;
    g.beginPath();
    g.arc(cx, cy, 12, 0, Math.PI * 2);
    g.fill();
    g.stroke();

    statusEl.innerHTML =
      `ZENITH: <strong class="amber">${zenithName}</strong><br>` +
      `CONJUNCTION: <strong class="ice">${activeConjs.length ? activeConjs.join(', ') : 'NONE'}</strong><br>` +
      `ALIDADE SIGHT: <strong class="mint">${sightedAp}</strong>`;
  }

  document.querySelectorAll('[data-ring]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ring = btn.dataset.ring;
      const delta = Number(btn.dataset.delta || 0);
      if (ring === 'outer') posOuter = (posOuter + delta + TICKS) % TICKS;
      else if (ring === 'mid') posMid = (posMid + delta + TICKS) % TICKS;
      else if (ring === 'inner') posInner = (posInner + delta + TICKS) % TICKS;
      soundFX.click?.();
      renderAstrolabe();
    });
  });

  document.getElementById('btn-reset-astro').addEventListener('click', () => {
    posOuter = 0;
    posMid = 0;
    posInner = 0;
    soundFX.click?.();
    renderAstrolabe();
  });

  renderAstrolabe();

  document.getElementById('astrolabe-verify-btn').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const fb = document.getElementById('node-feedback');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/astrolabe-kernel?node=astrolabe', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { posOuter, posMid, posInner },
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
          <div class="font-mono gold" style="font-size:0.78rem;letter-spacing:0.18em">GRAND FINALE · UNIQUE TEAM-BOUND FLAG</div>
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
