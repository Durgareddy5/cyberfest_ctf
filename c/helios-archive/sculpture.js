import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
  escapeHtml,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'helios-archive',
  node: 'sculpture',
  entryLabel: 'Periscopes',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Dichroic Shadow Gallery', 360);

  const shards = Array.isArray(ctx.data.shards) ? ctx.data.shards : [];
  const initAzA = Number(ctx.data.initAzA ?? 30);
  const initElA = Number(ctx.data.initElA ?? -15);
  const initAzB = Number(ctx.data.initAzB ?? 210);
  const initElB = Number(ctx.data.initElB ?? 15);

  let azA = initAzA;
  let elA = initElA;
  let azB = initAzB;
  let elB = initElB;

  document.getElementById('hud-shards').textContent = String(shards.length);

  const chamberCv = document.getElementById('chamber-canvas');
  const cg = chamberCv.getContext('2d');
  const wallACv = document.getElementById('wall-a-canvas');
  const ag = wallACv.getContext('2d');
  const wallBCv = document.getElementById('wall-b-canvas');
  const bg = wallBCv.getContext('2d');

  const slAzA = document.getElementById('sl-az-a');
  const numAzA = document.getElementById('num-az-a');
  const slElA = document.getElementById('sl-el-a');
  const numElA = document.getElementById('num-el-a');
  const slAzB = document.getElementById('sl-az-b');
  const numAzB = document.getElementById('num-az-b');
  const slElB = document.getElementById('sl-el-b');
  const numElB = document.getElementById('num-el-b');
  const hudA = document.getElementById('hud-lamp-a');
  const hudB = document.getElementById('hud-lamp-b');

  function syncControls() {
    slAzA.value = numAzA.value = String(azA);
    slElA.value = numElA.value = String(elA);
    slAzB.value = numAzB.value = String(azB);
    slElB.value = numElB.value = String(elB);
    hudA.textContent = `${azA}°, ${elA >= 0 ? '+' : ''}${elA}°`;
    hudB.textContent = `${azB}°, ${elB >= 0 ? '+' : ''}${elB}°`;
    renderWalls();
  }

  function basisFor(azDeg, elDeg) {
    const az = (azDeg * Math.PI) / 180;
    const el = (elDeg * Math.PI) / 180;
    return {
      f: [Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)],
      r: [Math.cos(az), 0, -Math.sin(az)],
      u: [-Math.sin(el) * Math.sin(az), Math.cos(el), -Math.sin(el) * Math.cos(az)],
    };
  }

  function drawShadowWall(g, W, H, azDeg, elDeg, targetMat, wallTint, glowTint) {
    // Illuminated gallery projection screen backlit by the colored spotlight
    const grad = g.createRadialGradient(W * 0.5, H * 0.5, 16, W * 0.5, H * 0.5, W * 0.58);
    grad.addColorStop(0, wallTint);
    grad.addColorStop(1, glowTint);
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);

    // Subtle registration frame
    g.strokeStyle = 'rgba(6, 8, 12, 0.25)';
    g.lineWidth = 1;
    g.strokeRect(14, 14, W - 28, H - 28);

    const { r, u } = basisFor(azDeg, elDeg);
    const cx = W * 0.5;
    const cy = H * 0.5;
    const scale = 112;

    // Cast crisp dark shadow squares for every dichroic shard opaque to this spotlight
    g.fillStyle = 'rgba(5, 7, 11, 0.92)';
    for (let i = 0; i < shards.length; i++) {
      const s = shards[i];
      if (s[3] !== targetMat) continue;
      const sx = s[0] * r[0] + s[2] * r[2];
      const sy = s[0] * u[0] + s[1] * u[1] + s[2] * u[2];
      const px = cx + sx * scale;
      const py = cy - sy * scale;
      g.fillRect(px - 7, py - 7, 14, 14);
    }
  }

  function renderWalls() {
    drawShadowWall(ag, wallACv.width, wallACv.height, azA, elA, 0, '#c6ecf7', '#2b5563');
    drawShadowWall(bg, wallBCv.width, wallBCv.height, azB, elB, 1, '#f9dfa8', '#5e4419');
  }

  function clampAz(v) {
    const n = Math.round(Number(v) || 0);
    return ((n % 360) + 360) % 360;
  }
  function clampEl(v) {
    return Math.max(-50, Math.min(50, Math.round(Number(v) || 0)));
  }

  slAzA.addEventListener('input', () => { azA = clampAz(slAzA.value); syncControls(); });
  numAzA.addEventListener('input', () => { azA = clampAz(numAzA.value); syncControls(); });
  slElA.addEventListener('input', () => { elA = clampEl(slElA.value); syncControls(); });
  numElA.addEventListener('input', () => { elA = clampEl(numElA.value); syncControls(); });

  slAzB.addEventListener('input', () => { azB = clampAz(slAzB.value); syncControls(); });
  numAzB.addEventListener('input', () => { azB = clampAz(numAzB.value); syncControls(); });
  slElB.addEventListener('input', () => { elB = clampEl(slElB.value); syncControls(); });
  numElB.addEventListener('input', () => { elB = clampEl(numElB.value); syncControls(); });

  document.getElementById('btn-reset-lamps').addEventListener('click', () => {
    azA = initAzA; elA = initElA; azB = initAzB; elB = initElB;
    syncControls();
  });

  syncControls();

  // Live slowly orbiting 3D museum chamber preview
  function renderChamber(now) {
    const W = chamberCv.width;
    const H = chamberCv.height;
    const cx = W * 0.5;
    const cy = H * 0.52;
    const scale = 68;

    cg.fillStyle = '#030508';
    cg.fillRect(0, 0, W, H);

    // Subtle floor ring
    cg.strokeStyle = 'rgba(134, 190, 206, 0.14)';
    cg.lineWidth = 1;
    cg.beginPath();
    cg.ellipse(cx, cy + 54, 180, 32, 0, 0, Math.PI * 2);
    cg.stroke();

    const camAz = (now * 0.00028) % (Math.PI * 2);
    const camEl = 0.28;
    const cr = [Math.cos(camAz), 0, -Math.sin(camAz)];
    const cu = [-Math.sin(camEl) * Math.sin(camAz), Math.cos(camEl), -Math.sin(camEl) * Math.cos(camAz)];
    const cf = [Math.cos(camEl) * Math.sin(camAz), Math.sin(camEl), Math.cos(camEl) * Math.cos(camAz)];

    function proj(p) {
      return {
        x: cx + (p[0] * cr[0] + p[2] * cr[2]) * scale,
        y: cy - (p[0] * cu[0] + p[1] * cu[1] + p[2] * cu[2]) * scale,
        z: p[0] * cf[0] + p[1] * cf[1] + p[2] * cf[2],
      };
    }

    // Spotlight beam vectors
    const bA = basisFor(azA, elA).f;
    const bB = basisFor(azB, elB).f;
    const lampA3 = proj([bA[0] * 2.1, bA[1] * 2.1, bA[2] * 2.1]);
    const lampB3 = proj([bB[0] * 2.1, bB[1] * 2.1, bB[2] * 2.1]);

    cg.strokeStyle = 'rgba(134, 190, 206, 0.35)';
    cg.lineWidth = 2;
    cg.beginPath();
    cg.moveTo(lampA3.x, lampA3.y);
    cg.lineTo(cx, cy);
    cg.stroke();
    cg.fillStyle = '#86BECE';
    cg.beginPath();
    cg.arc(lampA3.x, lampA3.y, 6, 0, Math.PI * 2);
    cg.fill();

    cg.strokeStyle = 'rgba(240, 180, 90, 0.35)';
    cg.beginPath();
    cg.moveTo(lampB3.x, lampB3.y);
    cg.lineTo(cx, cy);
    cg.stroke();
    cg.fillStyle = '#F0B45A';
    cg.beginPath();
    cg.arc(lampB3.x, lampB3.y, 6, 0, Math.PI * 2);
    cg.fill();

    // Depth-sorted 3D dichroic shards
    const pts = shards.map((s) => ({ ...proj(s), mat: s[3] }));
    pts.sort((a, b) => a.z - b.z);
    for (const pt of pts) {
      const a = Math.max(0.28, Math.min(0.92, (pt.z + 2.2) / 4.2));
      cg.fillStyle = pt.mat === 0
        ? `rgba(240, 180, 90, ${a.toFixed(2)})`
        : `rgba(134, 190, 206, ${a.toFixed(2)})`;
      cg.fillRect(pt.x - 2.6, pt.y - 2.6, 5.2, 5.2);
    }

    requestAnimationFrame(renderChamber);
  }
  requestAnimationFrame(renderChamber);

  document.getElementById('sculpture-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const vaultSeal = document.getElementById('vault-seal-in').value.trim().toUpperCase();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('sculpture-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/helios-archive?node=sculpture', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { vaultSeal, azA, elA, azB, elB },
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
