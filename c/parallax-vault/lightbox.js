import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
  escapeHtml,
} from '/c/_shared/mission-core.js';

function unpackB64Plate(b64, bitCount) {
  const bin = atob(b64 || '');
  const grid = new Uint8Array(bitCount);
  for (let i = 0; i < bitCount; i++) {
    grid[i] = (bin.charCodeAt(i >> 3) >>> (7 - (i & 7))) & 1;
  }
  return grid;
}

function getRotBit(grid, size, rotDeg, x, y) {
  const r = ((rotDeg % 360) + 360) % 360;
  if (r === 0) return grid[y * size + x];
  if (r === 90) return grid[(size - 1 - x) * size + y];
  if (r === 180) return grid[(size - 1 - y) * size + (size - 1 - x)];
  if (r === 270) return grid[x * size + (size - 1 - y)];
  return grid[y * size + x];
}

const ctx = await createMissionContext({
  slug: 'parallax-vault',
  node: 'lightbox',
  entryLabel: 'Starfield',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Tri-Plate Optical Lightbox', 360);

  const N = Number(ctx.data.size || 80);
  const plateAlpha = unpackB64Plate(ctx.data.plateAlphaB64, N * N);
  const plateBeta = unpackB64Plate(ctx.data.plateBetaB64, N * N);
  const plateGamma = unpackB64Plate(ctx.data.plateGammaB64, N * N);

  let activePlate = 'alpha';
  let rot1 = 0;
  let dx1 = 0;
  let dy1 = 0;
  let dx2 = 0;
  let dy2 = 0;

  const canvas = document.getElementById('lightbox-canvas');
  const stage = document.getElementById('lightbox-stage');
  const SCALE = 6;
  canvas.width = N * SCALE;
  canvas.height = N * SCALE;
  const g = canvas.getContext('2d');
  const imgData = g.createImageData(canvas.width, canvas.height);
  const pixels = imgData.data;

  const hudActive = document.getElementById('hud-active-plate');
  const panelAlpha = document.getElementById('panel-alpha');
  const panelBeta = document.getElementById('panel-beta');
  const btnSelAlpha = document.getElementById('btn-select-alpha');
  const btnSelBeta = document.getElementById('btn-select-beta');
  const alphaRotVal = document.getElementById('alpha-rot-val');
  const inAlphaDx = document.getElementById('alpha-dx');
  const inAlphaDy = document.getElementById('alpha-dy');
  const inBetaDx = document.getElementById('beta-dx');
  const inBetaDy = document.getElementById('beta-dy');

  function clampShift(v) {
    const n = Math.round(Number(v) || 0);
    return Math.max(-20, Math.min(20, n));
  }

  function setActivePlate(which) {
    activePlate = which;
    panelAlpha.classList.toggle('is-selected', which === 'alpha');
    panelBeta.classList.toggle('is-selected', which === 'beta');
    btnSelAlpha.textContent = which === 'alpha' ? 'Active' : 'Select';
    btnSelBeta.textContent = which === 'beta' ? 'Active' : 'Select';
    hudActive.textContent = which === 'alpha' ? 'PLATE α' : 'PLATE β';
    hudActive.className = which === 'alpha' ? 'ice' : 'amber';
  }

  function syncInputsAndRender() {
    alphaRotVal.textContent = `${rot1}°`;
    inAlphaDx.value = String(dx1);
    inAlphaDy.value = String(dy1);
    inBetaDx.value = String(dx2);
    inBetaDy.value = String(dy2);
    renderLightbox();
  }

  function renderLightbox() {
    const cw = canvas.width;

    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const sx1 = x - dx1;
        const sy1 = y - dy1;
        const sx2 = x - dx2;
        const sy2 = y - dy2;

        const in1 = sx1 >= 0 && sx1 < N && sy1 >= 0 && sy1 < N;
        const in2 = sx2 >= 0 && sx2 < N && sy2 >= 0 && sy2 < N;

        const b1 = in1 ? getRotBit(plateAlpha, N, rot1, sx1, sy1) : 0;
        const b2 = in2 ? plateBeta[sy2 * N + sx2] : 0;
        const b3 = plateGamma[y * N + x];

        let r, gr, b;
        if (in1 && in2) {
          // True tri-plate optical XOR superposition
          const out = b1 ^ b2 ^ b3;
          if (out) {
            r = 242; gr = 229; b = 181; // Warm luminous gold-bone glyph light
          } else {
            r = 6; gr = 8; b = 12;      // Deep obsidian dark
          }
        } else {
          // Partial overlap outside one movable plate — subtle frosted noise edge
          const out = b1 ^ b2 ^ b3;
          if (out) {
            r = 46; gr = 64; b = 74;
          } else {
            r = 10; gr = 13; b = 18;
          }
        }

        const by = y * SCALE;
        const bx = x * SCALE;
        for (let sy = 0; sy < SCALE; sy++) {
          let p = ((by + sy) * cw + bx) * 4;
          for (let sx = 0; sx < SCALE; sx++) {
            pixels[p] = r;
            pixels[p + 1] = gr;
            pixels[p + 2] = b;
            pixels[p + 3] = 255;
            p += 4;
          }
        }
      }
    }

    g.putImageData(imgData, 0, 0);

    // Draw thin translucent physical glass rims for Plate Alpha (ice) & Plate Beta (amber)
    g.strokeStyle = 'rgba(134, 190, 206, 0.72)';
    g.lineWidth = 2;
    g.strokeRect(dx1 * SCALE + 1, dy1 * SCALE + 1, N * SCALE - 2, N * SCALE - 2);

    g.strokeStyle = 'rgba(240, 180, 90, 0.72)';
    g.lineWidth = 2;
    g.strokeRect(dx2 * SCALE + 1, dy2 * SCALE + 1, N * SCALE - 2, N * SCALE - 2);
  }

  renderLightbox();

  btnSelAlpha.addEventListener('click', () => setActivePlate('alpha'));
  btnSelBeta.addEventListener('click', () => setActivePlate('beta'));
  panelAlpha.addEventListener('click', () => setActivePlate('alpha'));
  panelBeta.addEventListener('click', () => setActivePlate('beta'));

  document.getElementById('btn-rotate-alpha').addEventListener('click', (e) => {
    e.stopPropagation();
    setActivePlate('alpha');
    rot1 = (rot1 + 90) % 360;
    soundFX.click?.();
    syncInputsAndRender();
  });

  document.getElementById('btn-reset-plates').addEventListener('click', () => {
    rot1 = 0;
    dx1 = 0;
    dy1 = 0;
    dx2 = 0;
    dy2 = 0;
    syncInputsAndRender();
  });

  document.querySelectorAll('.pv-dpad button').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const plate = btn.closest('.pv-dpad')?.dataset.plate || activePlate;
      setActivePlate(plate);
      if (btn.dataset.reset) {
        if (plate === 'alpha') { dx1 = 0; dy1 = 0; }
        else { dx2 = 0; dy2 = 0; }
      } else {
        const ddx = Number(btn.dataset.dx || 0);
        const ddy = Number(btn.dataset.dy || 0);
        if (plate === 'alpha') {
          dx1 = clampShift(dx1 + ddx);
          dy1 = clampShift(dy1 + ddy);
        } else {
          dx2 = clampShift(dx2 + ddx);
          dy2 = clampShift(dy2 + ddy);
        }
      }
      syncInputsAndRender();
    });
  });

  inAlphaDx.addEventListener('input', () => { dx1 = clampShift(inAlphaDx.value); renderLightbox(); });
  inAlphaDy.addEventListener('input', () => { dy1 = clampShift(inAlphaDy.value); renderLightbox(); });
  inBetaDx.addEventListener('input', () => { dx2 = clampShift(inBetaDx.value); renderLightbox(); });
  inBetaDy.addEventListener('input', () => { dy2 = clampShift(inBetaDy.value); renderLightbox(); });

  // Direct mouse / touch drag on the Lightbox Canvas
  let dragging = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let baseDx = 0;
  let baseDy = 0;

  stage.addEventListener('pointerdown', (e) => {
    dragging = true;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    baseDx = activePlate === 'alpha' ? dx1 : dx2;
    baseDy = activePlate === 'alpha' ? dy1 : dy2;
    stage.style.cursor = 'grabbing';
    stage.setPointerCapture?.(e.pointerId);
  });

  stage.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const rect = canvas.getBoundingClientRect();
    const pxPerCell = rect.width / N;
    const deltaX = Math.round((e.clientX - dragStartX) / Math.max(2, pxPerCell));
    const deltaY = Math.round((e.clientY - dragStartY) / Math.max(2, pxPerCell));
    if (activePlate === 'alpha') {
      const nx = clampShift(baseDx + deltaX);
      const ny = clampShift(baseDy + deltaY);
      if (nx !== dx1 || ny !== dy1) {
        dx1 = nx;
        dy1 = ny;
        syncInputsAndRender();
      }
    } else {
      const nx = clampShift(baseDx + deltaX);
      const ny = clampShift(baseDy + deltaY);
      if (nx !== dx2 || ny !== dy2) {
        dx2 = nx;
        dy2 = ny;
        syncInputsAndRender();
      }
    }
  });

  const endDrag = () => {
    dragging = false;
    stage.style.cursor = 'grab';
  };
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);

  window.addEventListener('keydown', (e) => {
    if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
    let ddx = 0;
    let ddy = 0;
    if (e.key === 'ArrowLeft') ddx = -1;
    else if (e.key === 'ArrowRight') ddx = 1;
    else if (e.key === 'ArrowUp') ddy = -1;
    else if (e.key === 'ArrowDown') ddy = 1;
    else return;
    e.preventDefault();
    if (activePlate === 'alpha') {
      dx1 = clampShift(dx1 + ddx);
      dy1 = clampShift(dy1 + ddy);
    } else {
      dx2 = clampShift(dx2 + ddx);
      dy2 = clampShift(dy2 + ddy);
    }
    syncInputsAndRender();
  });

  document.getElementById('lightbox-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const glyphCode = document.getElementById('lightbox-glyph-in').value.trim().toUpperCase();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('lightbox-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/parallax-vault?node=lightbox', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { glyphCode, rot1, dx1, dy1, dx2, dy2 },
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
