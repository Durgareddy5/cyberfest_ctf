import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'echo-archive',
  node: 'ingress',
  entryLabel: 'Bit-Plane Lab',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Bit-Plane Forensic Microscope', 360);

  const W = Number(ctx.data.width || 64);
  const H = Number(ctx.data.height || 32);
  const rawBin = atob(ctx.data.pixelsB64 || '');
  const pixels = new Uint8Array(W * H);
  for (let i = 0; i < pixels.length && i < rawBin.length; i++) {
    pixels[i] = rawBin.charCodeAt(i);
  }

  const canvas = document.getElementById('bitplane-canvas');
  const SCALE = 10;
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  const g = canvas.getContext('2d');

  const hudMode = document.getElementById('hud-mode');
  const hudPixel = document.getElementById('hud-pixel');
  const btnComp = document.getElementById('btn-view-composite');
  const btnSlice = document.getElementById('btn-view-slice');
  const btnInvert = document.getElementById('btn-invert-pol');

  let viewMode = 'composite'; // 'composite' | 'slice'
  let planeA = 0;
  let planeB = -1; // -1 = OFF
  let invert = false;

  function renderPlate() {
    if (viewMode === 'composite') {
      hudMode.textContent = invert ? 'COMPOSITE 8-BIT (INV)' : 'COMPOSITE 8-BIT';
    } else if (planeB >= 0) {
      hudMode.textContent = `BIT ${planeA} ⊕ BIT ${planeB}${invert ? ' (INV)' : ''}`;
    } else {
      hudMode.textContent = `BIT ${planeA} ISOLATED${invert ? ' (INV)' : ''}`;
    }

    g.fillStyle = '#030508';
    g.fillRect(0, 0, canvas.width, canvas.height);

    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const val = pixels[y * W + x];
        if (viewMode === 'composite') {
          const lum = invert ? 255 - val : val;
          const r = Math.round(lum * 0.65);
          const gr = Math.round(lum * 0.86);
          const b = Math.round(Math.min(255, lum * 0.98 + 8));
          g.fillStyle = `rgb(${r},${gr},${b})`;
          g.fillRect(x * SCALE, y * SCALE, SCALE, SCALE);
        } else {
          let bit = (val >>> planeA) & 1;
          if (planeB >= 0) bit ^= (val >>> planeB) & 1;
          if (invert) bit ^= 1;
          g.fillStyle = bit ? '#86BECE' : '#06090f';
          g.fillRect(x * SCALE, y * SCALE, SCALE, SCALE);
        }
      }
    }

    // Subtle forensic reticle overlay
    g.strokeStyle = 'rgba(134, 190, 206, 0.08)';
    g.lineWidth = 1;
    for (let x = 0; x <= W; x += 8) {
      g.beginPath();
      g.moveTo(x * SCALE, 0);
      g.lineTo(x * SCALE, canvas.height);
      g.stroke();
    }
    for (let y = 0; y <= H; y += 8) {
      g.beginPath();
      g.moveTo(0, y * SCALE);
      g.lineTo(canvas.width, y * SCALE);
      g.stroke();
    }
  }

  function setMode(mode) {
    viewMode = mode;
    btnComp.classList.toggle('is-active', mode === 'composite');
    btnSlice.classList.toggle('is-active', mode === 'slice');
    renderPlate();
  }

  btnComp.addEventListener('click', () => {
    soundFX.click?.();
    setMode('composite');
  });

  btnSlice.addEventListener('click', () => {
    soundFX.click?.();
    setMode('slice');
  });

  btnInvert.addEventListener('click', () => {
    invert = !invert;
    btnInvert.textContent = invert ? 'INVERT: ON' : 'INVERT: OFF';
    btnInvert.classList.toggle('is-active', invert);
    soundFX.click?.();
    renderPlate();
  });

  document.querySelectorAll('#plane-a-grp .ea-seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      planeA = Number(btn.dataset.bit);
      document.querySelectorAll('#plane-a-grp .ea-seg-btn').forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      soundFX.click?.();
      setMode('slice');
    });
  });

  document.querySelectorAll('#plane-b-grp .ea-seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      planeB = Number(btn.dataset.bit);
      document.querySelectorAll('#plane-b-grp .ea-seg-btn').forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      soundFX.click?.();
      setMode('slice');
    });
  });

  canvas.addEventListener('mousemove', (ev) => {
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor(((ev.clientX - rect.left) / rect.width) * W);
    const y = Math.floor(((ev.clientY - rect.top) / rect.height) * H);
    if (x >= 0 && x < W && y >= 0 && y < H) {
      const v = pixels[y * W + x];
      hudPixel.textContent = `(${x},${y}) 0x${v.toString(16).padStart(2, '0').toUpperCase()} [${v.toString(2).padStart(8, '0')}]`;
    }
  });

  renderPlate();

  document.getElementById('ingress-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const code = document.getElementById('plane-code-in').value.trim().toUpperCase();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('ingress-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/echo-archive?node=ingress', {
        method: 'POST',
        body: { code },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Sonar Chamber');
      if (res.planeCode) ctx.setNote('BIT-PLANE TOKEN', res.planeCode);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Acoustic Trilateration Chamber →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
