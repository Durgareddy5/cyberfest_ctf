import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  scrambleText,
} from '/c/_shared/mission-core.js';

function fft1d(re, im, inverse = false) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >>> 1;
    for (; j & bit; bit >>>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i]; re[i] = re[j]; re[j] = t;
      t = im[i]; im[i] = im[j]; im[j] = t;
    }
  }
  const sign = inverse ? 1 : -1;
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (sign * 2 * Math.PI) / len;
    const wLenRe = Math.cos(ang);
    const wLenIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wRe = 1, wIm = 0;
      const half = len >>> 1;
      for (let j = 0; j < half; j++) {
        const uRe = re[i + j], uIm = im[i + j];
        const vRe = re[i + j + half] * wRe - im[i + j + half] * wIm;
        const vIm = re[i + j + half] * wIm + im[i + j + half] * wRe;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + half] = uRe - vRe;
        im[i + j + half] = uIm - vIm;
        const nW = wRe * wLenRe - wIm * wLenIm;
        wIm = wRe * wLenIm + wIm * wLenRe;
        wRe = nW;
      }
    }
  }
  if (inverse) {
    for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
  }
}

function fft2d(re, im, W, H, inverse = false) {
  const rRe = new Float64Array(W);
  const rIm = new Float64Array(W);
  for (let y = 0; y < H; y++) {
    const off = y * W;
    for (let x = 0; x < W; x++) { rRe[x] = re[off + x]; rIm[x] = im[off + x]; }
    fft1d(rRe, rIm, inverse);
    for (let x = 0; x < W; x++) { re[off + x] = rRe[x]; im[off + x] = rIm[x]; }
  }
  const cRe = new Float64Array(H);
  const cIm = new Float64Array(H);
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) { cRe[y] = re[y * W + x]; cIm[y] = im[y * W + x]; }
    fft1d(cRe, cIm, inverse);
    for (let y = 0; y < H; y++) { re[y * W + x] = cRe[y]; im[y * W + x] = cIm[y]; }
  }
}

const ctx = await createMissionContext({
  slug: 'astrolabe-kernel',
  node: 'slit',
  entryLabel: 'L1 Cache Lab',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), '2D Digital Fresnel Hologram Interferometer', 360);

  const W = Number(ctx.data.width || 64);
  const H = Number(ctx.data.height || 32);
  const bin = atob(ctx.data.complexI16B64 || '');
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const dv = new DataView(bytes.buffer);

  // Precompute forward 2D FFT of the complex hologram once -> sliders only apply conjugate phase + 2D IFFT!
  const specRe = new Float64Array(W * H);
  const specIm = new Float64Array(W * H);
  for (let i = 0; i < W * H; i++) {
    specRe[i] = dv.getInt16(i * 4, true) / 30000;
    specIm[i] = dv.getInt16(i * 4 + 2, true) / 30000;
  }
  fft2d(specRe, specIm, W, H, false);

  const canvas = document.getElementById('fresnel-canvas');
  const SCALE = 10;
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  const g = canvas.getContext('2d');

  const slZx = document.getElementById('sl-zx');
  const slZy = document.getElementById('sl-zy');
  const slAxy = document.getElementById('sl-axy');
  const hudZx = document.getElementById('hud-zx');
  const hudZy = document.getElementById('hud-zy');
  const hudAxy = document.getElementById('hud-axy');

  let zx = 0, zy = 0, axy = 0;
  const workRe = new Float64Array(W * H);
  const workIm = new Float64Array(W * H);

  function renderHologram() {
    hudZx.textContent = `${zx >= 0 ? '+' : ''}${zx}`;
    hudZy.textContent = `${zy >= 0 ? '+' : ''}${zy}`;
    hudAxy.textContent = `${axy >= 0 ? '+' : ''}${axy}`;

    // Multiply precomputed spectrum by conjugate Fresnel phase exp(-i * phi)
    for (let y = 0; y < H; y++) {
      const ky = y <= H / 2 ? y : y - H;
      const ny = ky / (H / 2);
      for (let x = 0; x < W; x++) {
        const kx = x <= W / 2 ? x : x - W;
        const nx = kx / (W / 2);
        const phi = -(zx * 3.1 * nx * nx + zy * 3.1 * ny * ny + axy * 3.4 * nx * ny);
        const c = Math.cos(phi);
        const s = Math.sin(phi);
        const idx = y * W + x;
        workRe[idx] = specRe[idx] * c - specIm[idx] * s;
        workIm[idx] = specRe[idx] * s + specIm[idx] * c;
      }
    }

    fft2d(workRe, workIm, W, H, true);

    let maxMag = 1e-6;
    const mags = new Float64Array(W * H);
    for (let i = 0; i < W * H; i++) {
      const m = Math.hypot(workRe[i], workIm[i]);
      mags[i] = m;
      if (m > maxMag) maxMag = m;
    }

    g.fillStyle = '#030508';
    g.fillRect(0, 0, canvas.width, canvas.height);

    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const norm = Math.pow(mags[y * W + x] / maxMag, 1.35);
        const r = Math.round(norm > 0.65 ? (norm - 0.65) * 650 : norm * 55);
        const gr = Math.round(Math.min(255, norm * 255));
        const b = Math.round(Math.min(255, 16 + norm * 235));
        g.fillStyle = `rgb(${r},${gr},${b})`;
        g.fillRect(x * SCALE, y * SCALE, SCALE, SCALE);
      }
    }
  }

  slZx.addEventListener('input', () => { zx = Number(slZx.value); renderHologram(); });
  slZy.addEventListener('input', () => { zy = Number(slZy.value); renderHologram(); });
  slAxy.addEventListener('input', () => { axy = Number(slAxy.value); renderHologram(); });

  document.getElementById('btn-reset-holo').addEventListener('click', () => {
    zx = 0; zy = 0; axy = 0;
    slZx.value = '0'; slZy.value = '0'; slAxy.value = '0';
    soundFX.click?.();
    renderHologram();
  });

  renderHologram();

  document.getElementById('slit-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const code = document.getElementById('holo-code-in').value.trim().toUpperCase();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('slit-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/astrolabe-kernel?node=slit', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { code },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Firmware Oracle');
      if (res.holoCode) ctx.setNote('FRESNEL CODE', res.holoCode);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Open Micro-Firmware Coprocessor Oracle →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
