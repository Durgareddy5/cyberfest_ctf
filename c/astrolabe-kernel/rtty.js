import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  scrambleText,
  showToast,
} from '/c/_shared/mission-core.js';

function decodeWavPcm16(b64) {
  const bin = atob(b64 || '');
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const dv = new DataView(bytes.buffer);
  const sampleRate = dv.getUint32(24, true);
  const dataLen = dv.getUint32(40, true);
  const count = Math.floor(dataLen / 2);
  const samples = new Float32Array(count);
  for (let i = 0; i < count; i++) samples[i] = dv.getInt16(44 + i * 2, true) / 32768;
  return { sampleRate, samples, bytes };
}

function toneEnergy(samples, start, len, sr, freq) {
  let cSum = 0;
  let sSum = 0;
  const end = Math.min(samples.length, start + len);
  const w = (2 * Math.PI * freq) / sr;
  for (let i = start; i < end; i++) {
    const ph = w * (i - start);
    cSum += samples[i] * Math.cos(ph);
    sSum += samples[i] * Math.sin(ph);
  }
  const n = Math.max(1, end - start);
  return Math.hypot(cSum, sSum) / n;
}

function demodulateRtty8N2(samples, sr, fMark, fSpace, baud) {
  const spb = sr / baud;
  const step = Math.max(8, Math.floor(spb / 10));
  const win = Math.max(24, Math.floor(spb * 0.7));

  // Build soft bit polarity curve sampled at fine step resolution
  const nSteps = Math.floor((samples.length - win) / step);
  const bits = new Uint8Array(nSteps);
  for (let k = 0; k < nSteps; k++) {
    const st = k * step;
    const eM = toneEnergy(samples, st, win, sr, fMark);
    const eS = toneEnergy(samples, st, win, sr, fSpace);
    bits[k] = eM >= eS ? 1 : 0;
  }

  // Asynchronous UART edge-triggered framing (idle MARK=1 -> falling edge START=0 -> 8 LSB bits -> 2 STOP=1)
  const chars = [];
  let goodFrames = 0;
  let idx = 0;
  while (idx < nSteps - 10) {
    // Wait for MARK idle then falling edge to SPACE (0)
    if (bits[idx] === 1 && idx + 1 < nSteps && bits[idx + 1] === 0) {
      const startEdge = idx + 1;
      const sampleBit = (bitOffset) => {
        const pos = Math.round(startEdge + (bitOffset + 0.5) * (spb / step));
        return pos >= 0 && pos < nSteps ? bits[pos] : 1;
      };
      if (sampleBit(0) === 0) {
        let byteVal = 0;
        for (let b = 0; b < 8; b++) {
          if (sampleBit(1 + b)) byteVal |= 1 << b;
        }
        const stop1 = sampleBit(9);
        const stop2 = sampleBit(10);
        if (stop1 === 1 && stop2 === 1) goodFrames += 1;
        if (byteVal >= 32 && byteVal <= 126) chars.push(String.fromCharCode(byteVal));
        else chars.push(`\\x${byteVal.toString(16).padStart(2, '0')}`);
        idx = Math.round(startEdge + 10.2 * (spb / step));
        continue;
      }
    }
    idx += 1;
  }
  return { text: chars.join(''), goodFrames, count: chars.length };
}

const ctx = await createMissionContext({
  slug: 'astrolabe-kernel',
  node: 'rtty',
  entryLabel: 'L1 Cache Lab',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Asynchronous BFSK RTTY Demodulator', 360);

  const decoded = decodeWavPcm16(ctx.data.wavB64);
  const sr = decoded.sampleRate || 12000;

  // Precompute averaged wideband spectrum (400..2350 Hz in 10 Hz bins) once for instant rendering
  const specMin = 400;
  const specMax = 2350;
  const specStep = 10;
  const specBins = [];
  let maxSpec = 1e-6;
  const segLen = 1024;
  const numSegs = Math.min(18, Math.floor(decoded.samples.length / segLen));
  for (let f = specMin; f <= specMax; f += specStep) {
    let acc = 0;
    for (let s = 0; s < numSegs; s++) {
      acc += toneEnergy(decoded.samples, s * segLen, segLen, sr, f);
    }
    const avg = acc / Math.max(1, numSegs);
    specBins.push({ f, mag: avg });
    if (avg > maxSpec) maxSpec = avg;
  }

  const canvas = document.getElementById('rtty-spec-canvas');
  const g = canvas.getContext('2d');
  const hudMark = document.getElementById('hud-mark');
  const hudSpace = document.getElementById('hud-space');
  const hudBaud = document.getElementById('hud-baud');
  const rxOut = document.getElementById('rtty-decoded-out');
  const frameStat = document.getElementById('rtty-frame-stat');

  let centerHz = 1000;
  let shiftHz = 170;
  let invert = false;
  let baud = 50;
  let audioCtx = null;
  let activeSrc = null;

  function renderRtty() {
    const fMark = invert ? centerHz - shiftHz / 2 : centerHz + shiftHz / 2;
    const fSpace = invert ? centerHz + shiftHz / 2 : centerHz - shiftHz / 2;

    hudMark.textContent = `${fMark.toFixed(1)} Hz`;
    hudSpace.textContent = `${fSpace.toFixed(1)} Hz`;
    hudBaud.textContent = `${baud} Bd (${invert ? 'INV' : 'NORM'})`;

    const W = canvas.width;
    const H = canvas.height;
    const PAD_L = 44;
    const PAD_R = 160; // Reserve right side for Crossed-Ellipse Tuning Scope!
    const PAD_T = 22;
    const PAD_B = 26;
    const plotW = W - PAD_L - PAD_R;
    const plotH = H - PAD_T - PAD_B;
    const fToX = (f) => PAD_L + ((f - specMin) / (specMax - specMin)) * plotW;

    g.fillStyle = '#03060a';
    g.fillRect(0, 0, W, H);

    // Frequency gridlines
    g.font = '500 9px "IBM Plex Mono", monospace';
    for (let f = 500; f <= 2300; f += 200) {
      const x = fToX(f);
      g.strokeStyle = 'rgba(134, 190, 206, 0.12)';
      g.lineWidth = 1;
      g.beginPath(); g.moveTo(x, PAD_T); g.lineTo(x, PAD_T + plotH); g.stroke();
      g.fillStyle = 'rgba(134, 190, 206, 0.55)';
      g.textAlign = 'center';
      g.fillText(`${f}`, x, PAD_T + plotH + 14);
    }

    // Spectrum curve
    g.strokeStyle = '#86BECE';
    g.fillStyle = 'rgba(134, 190, 206, 0.16)';
    g.lineWidth = 1.8;
    g.beginPath();
    g.moveTo(PAD_L, PAD_T + plotH);
    for (const bin of specBins) {
      const x = fToX(bin.f);
      const y = PAD_T + plotH * (1 - (bin.mag / maxSpec) * 0.92);
      g.lineTo(x, y);
    }
    g.lineTo(PAD_L + plotW, PAD_T + plotH);
    g.closePath();
    g.fill();
    g.stroke();

    // Mark & Space vertical tuning rails
    const drawRail = (freq, color, label) => {
      const x = fToX(freq);
      g.strokeStyle = color;
      g.lineWidth = 2;
      g.beginPath(); g.moveTo(x, PAD_T); g.lineTo(x, PAD_T + plotH); g.stroke();
      g.fillStyle = color;
      g.font = '600 9px "IBM Plex Mono", monospace';
      g.textAlign = 'center';
      g.fillText(label, x, PAD_T - 7);
    };
    drawRail(fMark, '#5CE1B8', 'MARK');
    drawRail(fSpace, '#F0B45A', 'SPACE');

    // Crossed-Ellipse RTTY Tuning Scope on right
    const cx = W - PAD_R / 2;
    const cy = H / 2;
    const R = 56;
    g.strokeStyle = 'rgba(134, 190, 206, 0.35)';
    g.lineWidth = 1.2;
    g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.stroke();

    const mPower = Math.min(1, toneEnergy(decoded.samples, 0, Math.min(4096, decoded.samples.length), sr, fMark) / (maxSpec * 0.85));
    const sPower = Math.min(1, toneEnergy(decoded.samples, Math.floor(decoded.samples.length * 0.3), Math.min(4096, decoded.samples.length), sr, fSpace) / (maxSpec * 0.85));

    // Horizontal Mark ellipse + Vertical Space ellipse
    g.strokeStyle = '#5CE1B8';
    g.lineWidth = 2;
    g.beginPath();
    g.ellipse(cx, cy, Math.max(8, R * 0.86 * mPower), 9, 0, 0, Math.PI * 2);
    g.stroke();

    g.strokeStyle = '#F0B45A';
    g.beginPath();
    g.ellipse(cx, cy, 9, Math.max(8, R * 0.86 * sPower), 0, 0, Math.PI * 2);
    g.stroke();

    g.fillStyle = 'rgba(134, 190, 206, 0.65)';
    g.font = '600 9px "IBM Plex Mono", monospace';
    g.textAlign = 'center';
    g.fillText('XY TUNING SCOPE', cx, cy + R + 16);

    // Live UART 8N2 decode
    const dec = demodulateRtty8N2(decoded.samples, sr, fMark, fSpace, baud);
    rxOut.textContent = dec.text || '[NO SYNC]';
    frameStat.textContent = `${dec.goodFrames}/${dec.count} VALID STOP FRAMES`;
  }

  document.querySelectorAll('#rtty-center-grp .ak-seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      centerHz = Number(btn.dataset.center);
      document.querySelectorAll('#rtty-center-grp .ak-seg-btn').forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      soundFX.click?.();
      renderRtty();
    });
  });

  document.querySelectorAll('#rtty-shift-grp .ak-seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      shiftHz = Number(btn.dataset.shift);
      document.querySelectorAll('#rtty-shift-grp .ak-seg-btn').forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      soundFX.click?.();
      renderRtty();
    });
  });

  document.querySelectorAll('#rtty-pol-grp .ak-seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      invert = btn.dataset.pol === 'inv';
      document.querySelectorAll('#rtty-pol-grp .ak-seg-btn').forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      soundFX.click?.();
      renderRtty();
    });
  });

  document.querySelectorAll('#rtty-baud-grp .ak-seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      baud = Number(btn.dataset.baud);
      document.querySelectorAll('#rtty-baud-grp .ak-seg-btn').forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      soundFX.click?.();
      renderRtty();
    });
  });

  document.getElementById('btn-play-rtty').addEventListener('click', async () => {
    if (activeSrc) { try { activeSrc.stop(); } catch { /* ignore */ } activeSrc = null; }
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') await audioCtx.resume();
      const buf = audioCtx.createBuffer(1, decoded.samples.length, sr);
      buf.copyToChannel(decoded.samples, 0);
      const src = audioCtx.createBufferSource();
      src.buffer = buf;
      src.connect(audioCtx.destination);
      activeSrc = src;
      src.start();
    } catch (err) {
      showToast({ title: 'AUDIO ERROR', message: err.message, severity: 'error' });
    }
  });

  document.getElementById('btn-dl-rtty').addEventListener('click', () => {
    const blob = new Blob([decoded.bytes], { type: 'audio/wav' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'kernel_rtty.wav';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });

  renderRtty();

  document.getElementById('rtty-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const code = document.getElementById('rtty-code-in').value.trim().toUpperCase();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('rtty-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/astrolabe-kernel?node=rtty', {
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
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Fresnel Lab');
      if (res.rttyCode) ctx.setNote('RTTY PASSKEY', res.rttyCode);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter 2D Fresnel Hologram Interferometer →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
