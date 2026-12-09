import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
} from '/c/_shared/mission-core.js';

// Fast in-place Radix-2 Cooley-Tukey FFT
function fftRadix2(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wRe = Math.cos(ang);
    const wIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let curRe = 1;
      let curIm = 0;
      const half = len >> 1;
      for (let j = 0; j < half; j++) {
        const uRe = re[i + j];
        const uIm = im[i + j];
        const vRe = re[i + j + half] * curRe - im[i + j + half] * curIm;
        const vIm = re[i + j + half] * curIm + im[i + j + half] * curRe;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + half] = uRe - vRe;
        im[i + j + half] = uIm - vIm;
        const nRe = curRe * wRe - curIm * wIm;
        curIm = curRe * wIm + curIm * wRe;
        curRe = nRe;
      }
    }
  }
}

const ctx = await createMissionContext({
  slug: 'helios-archive',
  node: 'waterfall',
  entryLabel: 'Periscopes',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'RF Waterfall Spectrogram', 360);

  const canvas = document.getElementById('waterfall-canvas');
  const g = canvas.getContext('2d');
  const slBase = document.getElementById('wf-base');
  const slFloor = document.getElementById('wf-floor');
  const slGain = document.getElementById('wf-gain');
  const valBase = document.getElementById('val-base-hz');
  const valFloor = document.getElementById('val-floor');
  const valGain = document.getElementById('val-gain');
  const hudBand = document.getElementById('hud-band');
  const hudFloor = document.getElementById('hud-floor');
  const hudStatus = document.getElementById('hud-wf-status');
  const btnPlay = document.getElementById('btn-play-rf');
  const btnDl = document.getElementById('btn-dl-wf');

  const BAND_SPAN_HZ = 1750;
  const FFT_SIZE = 512;
  const HOP = 256;

  let wavBlob = null;
  let sampleRate = 16000;
  let frames = []; // Array of Float32Array(FFT_SIZE/2)
  let maxMag = 1;
  let audioUrlObj = null;
  let audioEl = null;

  function renderWaterfall() {
    const W = canvas.width;
    const H = canvas.height;
    const fMin = Number(slBase.value);
    const fMax = fMin + BAND_SPAN_HZ;
    const floorNorm = Number(slFloor.value) / 100;
    const gain = Number(slGain.value) / 10;

    valBase.textContent = `${fMin} Hz`;
    valFloor.textContent = `${slFloor.value}%`;
    valGain.textContent = `${gain.toFixed(1)}×`;
    hudBand.textContent = `${fMin} – ${fMax} Hz`;
    hudFloor.textContent = `${slFloor.value}%`;

    g.fillStyle = '#030508';
    g.fillRect(0, 0, W, H);

    if (!frames.length) return;

    const plotLeft = 56;
    const plotW = W - plotLeft - 12;
    const plotTop = 14;
    const plotH = H - plotTop - 22;

    const binHz = sampleRate / FFT_SIZE;
    const minBin = Math.max(0, Math.floor(fMin / binHz));
    const maxBin = Math.min(FFT_SIZE / 2 - 1, Math.ceil(fMax / binHz));
    const binSpan = Math.max(1, maxBin - minBin);

    const img = g.createImageData(plotW, plotH);
    const data = img.data;

    for (let px = 0; px < plotW; px++) {
      const fi = Math.min(frames.length - 1, Math.floor((px / plotW) * frames.length));
      const spec = frames[fi];
      for (let py = 0; py < plotH; py++) {
        // High frequency at top (py=0), low frequency at bottom (py=plotH-1)
        const binF = maxBin - (py / plotH) * binSpan;
        const b0 = Math.floor(binF);
        const b1 = Math.min(FFT_SIZE / 2 - 1, b0 + 1);
        const frac = binF - b0;
        const mag = (spec[b0] * (1 - frac) + spec[b1] * frac) / maxMag;

        let norm = Math.max(0, (mag - floorNorm * 0.45) * gain);
        norm = Math.min(1, norm);

        // Obsidian -> Ice Cyan -> Warm Gold thermal palette
        let r, gr, b;
        if (norm < 0.35) {
          const t = norm / 0.35;
          r = Math.round(4 + t * 22);
          gr = Math.round(7 + t * 62);
          b = Math.round(12 + t * 92);
        } else if (norm < 0.72) {
          const t = (norm - 0.35) / 0.37;
          r = Math.round(26 + t * 130);
          gr = Math.round(69 + t * 126);
          b = Math.round(104 + t * 105);
        } else {
          const t = (norm - 0.72) / 0.28;
          r = Math.round(156 + t * 96);
          gr = Math.round(195 + t * 38);
          b = Math.round(209 - t * 65);
        }

        const off = (py * plotW + px) * 4;
        data[off] = r;
        data[off + 1] = gr;
        data[off + 2] = b;
        data[off + 3] = 255;
      }
    }

    g.putImageData(img, plotLeft, plotTop);

    // Frequency axis labels
    g.strokeStyle = 'rgba(134, 190, 206, 0.28)';
    g.strokeRect(plotLeft, plotTop, plotW, plotH);
    g.fillStyle = 'rgba(134, 190, 206, 0.72)';
    g.font = '10px "IBM Plex Mono", monospace';
    g.textAlign = 'right';
    for (let i = 0; i <= 4; i++) {
      const hz = Math.round(fMax - (i / 4) * BAND_SPAN_HZ);
      const y = plotTop + (i / 4) * plotH + 3;
      g.fillText(`${hz}`, plotLeft - 6, y);
    }
    g.textAlign = 'center';
    g.fillStyle = 'rgba(134, 190, 206, 0.5)';
    g.fillText('TIME (0.0s → 3.8s)', plotLeft + plotW * 0.5, H - 5);
  }

  // Load WAV and compute STFT immediately
  try {
    wavBlob = await ctx.missionFetch(ctx.data.audioUrl, {
      passToken: ctx.passToken,
      binary: true,
    });
    const buf = await wavBlob.arrayBuffer();
    const view = new DataView(buf);
    sampleRate = view.getUint32(24, true) || 16000;
    const dataBytes = view.getUint32(40, true);
    const nSamples = Math.floor(dataBytes / 2);
    const pcm = new Float32Array(nSamples);
    for (let i = 0; i < nSamples; i++) {
      pcm[i] = view.getInt16(44 + i * 2, true) / 32768;
    }

    const hann = new Float32Array(FFT_SIZE);
    for (let i = 0; i < FFT_SIZE; i++) {
      hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (FFT_SIZE - 1)));
    }

    const re = new Float32Array(FFT_SIZE);
    const im = new Float32Array(FFT_SIZE);
    frames = [];
    maxMag = 0.001;

    for (let start = 0; start + FFT_SIZE <= nSamples; start += HOP) {
      for (let i = 0; i < FFT_SIZE; i++) {
        re[i] = pcm[start + i] * hann[i];
        im[i] = 0;
      }
      fftRadix2(re, im);
      const mags = new Float32Array(FFT_SIZE / 2);
      for (let b = 0; b < FFT_SIZE / 2; b++) {
        const m = Math.hypot(re[b], im[b]);
        mags[b] = m;
        if (m > maxMag) maxMag = m;
      }
      frames.push(mags);
    }

    hudStatus.textContent = `CAPTURED (${frames.length} FRAMES)`;
    hudStatus.className = 'mint';
    renderWaterfall();
  } catch (err) {
    hudStatus.textContent = 'DECODE ERROR';
    hudStatus.className = 'crimson';
    showToast({ title: 'RF CAPTURE ERROR', message: err.message, severity: 'error' });
  }

  slBase.addEventListener('input', renderWaterfall);
  slFloor.addEventListener('input', renderWaterfall);
  slGain.addEventListener('input', renderWaterfall);

  btnPlay.addEventListener('click', () => {
    if (!wavBlob) return;
    if (!audioUrlObj) audioUrlObj = URL.createObjectURL(wavBlob);
    if (audioEl && !audioEl.paused) {
      audioEl.pause();
      audioEl.currentTime = 0;
      btnPlay.textContent = '▶ Listen Raw RF';
      return;
    }
    audioEl = new Audio(audioUrlObj);
    audioEl.volume = 0.45;
    audioEl.onended = () => { btnPlay.textContent = '▶ Listen Raw RF'; };
    audioEl.play();
    btnPlay.textContent = '■ Stop RF';
  });

  btnDl.addEventListener('click', () => {
    if (!wavBlob) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(wavBlob);
    a.download = 'beacon_waterfall.wav';
    a.click();
  });

  document.getElementById('waterfall-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const code = document.getElementById('wf-code-in').value.trim().toUpperCase();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('waterfall-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/helios-archive?node=waterfall', {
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
      if (audioEl) audioEl.pause();
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Telemetry Bus');
      if (res.waterfallCode) ctx.setNote('RF CALLSIGN', res.waterfallCode);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Unmarked Telemetry Bus →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
