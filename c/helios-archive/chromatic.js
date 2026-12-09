import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'helios-archive',
  node: 'chromatic',
  entryLabel: 'Periscopes',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Multi-Band Spectral Table', 360);

  const W = Number(ctx.data.width || 128);
  const H = Number(ctx.data.height || 48);
  const bin = atob(ctx.data.rgbB64 || '');
  const rgb = new Uint8Array(W * H * 3);
  for (let i = 0; i < rgb.length; i++) rgb[i] = bin.charCodeAt(i);

  const canvas = document.getElementById('spectral-canvas');
  const SCALE = 5;
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  const g = canvas.getContext('2d');
  const img = g.createImageData(canvas.width, canvas.height);
  const px = img.data;

  const slR = document.getElementById('mix-r');
  const slG = document.getElementById('mix-g');
  const slB = document.getElementById('mix-b');
  const slBoost = document.getElementById('mix-boost');
  const valR = document.getElementById('val-r');
  const valG = document.getElementById('val-g');
  const valB = document.getElementById('val-b');
  const valBoost = document.getElementById('val-boost');
  const hudMode = document.getElementById('hud-spec-mode');
  const hudMix = document.getElementById('hud-spec-mix');
  const btnMode = document.getElementById('btn-spec-mode');

  let mixerMode = false; // false = raw full-color RGB composite, true = monochrome linear mixer
  let inverted = false;

  function fmtPct(v) {
    return `${v >= 0 ? '+' : ''}${v}%`;
  }

  function renderPlate() {
    const wr = Number(slR.value) / 100;
    const wg = Number(slG.value) / 100;
    const wb = Number(slB.value) / 100;
    const boost = Number(slBoost.value) / 10;

    valR.textContent = fmtPct(Number(slR.value));
    valG.textContent = fmtPct(Number(slG.value));
    valB.textContent = fmtPct(Number(slB.value));
    valBoost.textContent = `${boost.toFixed(1)}×`;
    hudMode.textContent = mixerMode ? 'SPECTRAL MIXER' : 'RAW COMPOSITE';
    hudMode.className = mixerMode ? 'mint' : 'ice';
    btnMode.textContent = mixerMode ? 'Show Raw RGB' : 'Switch to Channel Mixer';
    hudMix.textContent = `R:${fmtPct(Number(slR.value))} G:${fmtPct(Number(slG.value))} B:${fmtPct(Number(slB.value))}`;

    const cw = canvas.width;
    const sumW = wr + wg + wb;

    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 3;
        const r0 = rgb[i];
        const g0 = rgb[i + 1];
        const b0 = rgb[i + 2];

        let outR, outG, outB;
        if (!mixerMode) {
          outR = Math.max(0, Math.min(255, Math.round(r0 * Math.max(0, wr))));
          outG = Math.max(0, Math.min(255, Math.round(g0 * Math.max(0, wg))));
          outB = Math.max(0, Math.min(255, Math.round(b0 * Math.max(0, wb))));
        } else {
          // Linear spectral combination centered cleanly on 0 when opposing bands sum to 0
          const rawMix = wr * r0 + wg * g0 + wb * b0 - sumW * 112;
          let lum = Math.max(0, Math.min(255, Math.round(14 + Math.abs(rawMix) * boost * (rawMix >= 0 ? 1 : 0.15))));
          if (rawMix < 0 && Math.abs(sumW) < 0.01) {
            // Allow negative difference polarity too if user flipped order (e.g. G - R)
            lum = Math.max(0, Math.min(255, Math.round(14 + Math.max(0, rawMix) * boost)));
            if (inverted) {
              lum = Math.max(0, Math.min(255, Math.round(14 + Math.max(0, -rawMix) * boost)));
            }
          } else {
            lum = Math.max(0, Math.min(255, Math.round(12 + (inverted ? -rawMix : rawMix) * boost)));
          }
          outR = Math.round(lum * 0.78);
          outG = Math.round(lum * 0.94);
          outB = lum;
        }

        const by = y * SCALE;
        const bx = x * SCALE;
        for (let sy = 0; sy < SCALE; sy++) {
          let p = ((by + sy) * cw + bx) * 4;
          for (let sx = 0; sx < SCALE; sx++) {
            px[p] = outR;
            px[p + 1] = outG;
            px[p + 2] = outB;
            px[p + 3] = 255;
            p += 4;
          }
        }
      }
    }

    g.putImageData(img, 0, 0);
  }

  renderPlate();

  const onMixInput = () => {
    mixerMode = true;
    renderPlate();
  };
  slR.addEventListener('input', onMixInput);
  slG.addEventListener('input', onMixInput);
  slB.addEventListener('input', onMixInput);
  slBoost.addEventListener('input', renderPlate);

  btnMode.addEventListener('click', () => {
    mixerMode = !mixerMode;
    renderPlate();
  });

  document.getElementById('btn-spec-invert').addEventListener('click', () => {
    inverted = !inverted;
    mixerMode = true;
    renderPlate();
  });

  document.getElementById('btn-spec-reset').addEventListener('click', () => {
    slR.value = '100';
    slG.value = '100';
    slB.value = '100';
    slBoost.value = '35';
    inverted = false;
    mixerMode = false;
    renderPlate();
  });

  document.getElementById('chromatic-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const code = document.getElementById('spectral-code-in').value.trim().toUpperCase();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('chromatic-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/helios-archive?node=chromatic', {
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
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Orbital Pass');
      if (res.spectralCode) ctx.setNote('SPECTRAL ID', res.spectralCode);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Orbital Ground-Track Conjunction →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
