import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  scrambleText,
  showToast,
} from '/c/_shared/mission-core.js';

function decodeWavPcm16(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const dv = new DataView(bytes.buffer);
  const sampleRate = dv.getUint32(24, true);
  const dataLen = dv.getUint32(40, true);
  const count = Math.floor(dataLen / 2);
  const samples = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    samples[i] = dv.getInt16(44 + i * 2, true) / 32768;
  }
  return { sampleRate, samples, bytes };
}

function resampleAndDirect(src, reverse, speed) {
  const nSrc = src.length;
  const nOut = Math.max(256, Math.floor(nSrc / speed));
  const out = new Float32Array(nOut);
  for (let i = 0; i < nOut; i++) {
    const pos = i * speed;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = idx < nSrc ? src[reverse ? nSrc - 1 - idx : idx] : 0;
    const s1 = idx + 1 < nSrc ? src[reverse ? nSrc - 1 - (idx + 1) : idx + 1] : s0;
    out[i] = s0 + (s1 - s0) * frac;
  }
  return out;
}

// Fast Goertzel power at target frequency bin over a Hann-windowed slice
function slicePowerAtFreq(samples, start, winLen, sampleRate, freq) {
  const omega = (2 * Math.PI * freq) / sampleRate;
  const coeff = 2 * Math.cos(omega);
  let q0 = 0;
  let q1 = 0;
  let q2 = 0;
  const end = Math.min(samples.length, start + winLen);
  for (let i = start; i < end; i++) {
    const n = i - start;
    const w = 0.5 * (1 - Math.cos((2 * Math.PI * n) / (winLen - 1)));
    q0 = coeff * q1 - q2 + samples[i] * w;
    q2 = q1;
    q1 = q0;
  }
  const power = q1 * q1 + q2 * q2 - q1 * q2 * coeff;
  return Math.sqrt(Math.max(0, power)) / (winLen * 0.25);
}

const ctx = await createMissionContext({
  slug: 'echo-archive',
  node: 'tape',
  entryLabel: 'Bit-Plane Lab',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Reel-to-Reel Magnetic Tape Deck', 360);

  const decoded = decodeWavPcm16(ctx.data.wavB64 || '');
  const sampleRate = decoded.sampleRate || Number(ctx.data.sampleRate || 12000);
  const fskTracks = ctx.data.fskTracksHz || [500, 650, 800, 950, 1100, 1250, 1400, 1550];

  const canvas = document.getElementById('tape-scope-canvas');
  const g = canvas.getContext('2d');
  const hudDir = document.getElementById('hud-dir');
  const hudSpeed = document.getElementById('hud-speed');
  const hudMeta = document.getElementById('hud-tape-meta');
  const reelL = document.getElementById('reel-left');
  const reelR = document.getElementById('reel-right');

  let reversed = false;
  let speed = 1;
  let processed = resampleAndDirect(decoded.samples, reversed, speed);
  let audioCtx = null;
  let activeSrc = null;

  function setReelsSpinning(on) {
    reelL.classList.remove('spin-fwd', 'spin-rev');
    reelR.classList.remove('spin-fwd', 'spin-rev');
    if (on) {
      const cls = reversed ? 'spin-rev' : 'spin-fwd';
      reelL.classList.add(cls);
      reelR.classList.add(cls);
    }
  }

  function renderScope() {
    processed = resampleAndDirect(decoded.samples, reversed, speed);
    const dur = processed.length / sampleRate;
    hudDir.textContent = reversed ? 'REVERSED' : 'FORWARD';
    hudSpeed.textContent = `${speed.toFixed(2)}×`;
    hudMeta.textContent = `${sampleRate.toLocaleString()} Hz PCM · PLAYBACK ${dur.toFixed(2)}s`;

    const W = canvas.width;
    const H = canvas.height;
    const PAD_L = 56;
    const PAD_R = 18;
    const PAD_T = 22;
    const PAD_B = 26;
    const plotW = W - PAD_L - PAD_R;
    const plotH = H - PAD_T - PAD_B;

    const fMin = 250;
    const fMax = 1850;
    const freqToY = (f) => PAD_T + plotH * (1 - (f - fMin) / (fMax - fMin));

    g.fillStyle = '#03060a';
    g.fillRect(0, 0, W, H);

    // Draw spectrogram heatmap across time slices x 64 frequency rows (250..1850 Hz)
    const cols = 128;
    const rows = 64;
    const winLen = 320; // ~26.7 ms window
    const cellW = plotW / cols;
    const cellH = plotH / rows;

    for (let c = 0; c < cols; c++) {
      const start = Math.floor((c / cols) * Math.max(1, processed.length - winLen));
      for (let r = 0; r < rows; r++) {
        const f = fMin + ((r + 0.5) / rows) * (fMax - fMin);
        const mag = slicePowerAtFreq(processed, start, winLen, sampleRate, f);
        const norm = Math.min(1, mag * 2.4);
        if (norm < 0.08) continue;
        // Phosphor ice -> mint -> bright white palette
        const red = Math.round(norm > 0.6 ? (norm - 0.6) * 580 : norm * 65);
        const grn = Math.round(Math.min(255, norm * 275));
        const blu = Math.round(Math.min(255, 110 + norm * 165));
        g.fillStyle = `rgba(${red},${grn},${blu},${Math.min(0.96, norm * 1.15).toFixed(2)})`;
        const y = PAD_T + plotH - (r + 1) * cellH;
        g.fillRect(PAD_L + c * cellW, y, Math.ceil(cellW), Math.ceil(cellH));
      }
    }

    // Sync chirp bounds (400 Hz & 1600 Hz amber dashed rails)
    g.save();
    g.setLineDash([5, 5]);
    g.strokeStyle = 'rgba(240, 180, 90, 0.55)';
    g.lineWidth = 1;
    for (const sf of [400, 1600]) {
      const y = freqToY(sf);
      g.beginPath();
      g.moveTo(PAD_L, y);
      g.lineTo(W - PAD_R, y);
      g.stroke();
    }
    g.restore();

    // 8 Octal FSK track rails (0..7)
    g.font = '600 10px "IBM Plex Mono", monospace';
    g.textBaseline = 'middle';
    for (let d = 0; d < fskTracks.length; d++) {
      const f = fskTracks[d];
      const y = freqToY(f);
      g.strokeStyle = 'rgba(134, 190, 206, 0.28)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(PAD_L, y);
      g.lineTo(W - PAD_R, y);
      g.stroke();

      g.fillStyle = '#86BECE';
      g.textAlign = 'right';
      g.fillText(`${d} · ${f}`, PAD_L - 8, y);
    }

    // Frame border & legend
    g.strokeStyle = 'rgba(134, 190, 206, 0.35)';
    g.strokeRect(PAD_L, PAD_T, plotW, plotH);

    g.fillStyle = 'rgba(240, 180, 90, 0.85)';
    g.textAlign = 'left';
    g.fillText('SYNC REF: 400→1600 Hz ↑', PAD_L + 8, PAD_T - 9);
    g.fillStyle = 'rgba(134, 190, 206, 0.72)';
    g.textAlign = 'right';
    g.fillText('OCTAL TRACKS 0–7 (Hz)', W - PAD_R, PAD_T - 9);
  }

  function stopAudio() {
    if (activeSrc) {
      try {
        activeSrc.stop();
      } catch {
        // ignore
      }
      activeSrc = null;
    }
    setReelsSpinning(false);
  }

  document.getElementById('btn-play-tape').addEventListener('click', async () => {
    stopAudio();
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') await audioCtx.resume();
      const buf = audioCtx.createBuffer(1, processed.length, sampleRate);
      buf.copyToChannel(processed, 0);
      const src = audioCtx.createBufferSource();
      src.buffer = buf;
      src.connect(audioCtx.destination);
      src.onended = () => setReelsSpinning(false);
      activeSrc = src;
      setReelsSpinning(true);
      src.start();
    } catch (err) {
      showToast({ title: 'AUDIO ERROR', message: err.message, severity: 'error' });
    }
  });

  document.getElementById('btn-stop-tape').addEventListener('click', () => {
    stopAudio();
  });

  document.getElementById('btn-dl-wav').addEventListener('click', () => {
    const blob = new Blob([decoded.bytes], { type: 'audio/wav' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'echo_tape.wav';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });

  document.querySelectorAll('#tape-dir-grp .ea-seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      reversed = btn.dataset.dir === 'rev';
      document.querySelectorAll('#tape-dir-grp .ea-seg-btn').forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      stopAudio();
      soundFX.click?.();
      renderScope();
    });
  });

  document.querySelectorAll('#tape-speed-grp .ea-seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      speed = Number(btn.dataset.speed || 1);
      document.querySelectorAll('#tape-speed-grp .ea-seg-btn').forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      stopAudio();
      soundFX.click?.();
      renderScope();
    });
  });

  renderScope();

  document.getElementById('tape-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const pin = document.getElementById('tape-pin-in').value.trim().replace(/[^0-7]/g, '');
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('tape-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/echo-archive?node=tape', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { pin },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Stereo Lab');
      if (res.tapePin) ctx.setNote('TAPE FSK PIN', res.tapePin);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Stereo-Disparity Microscope →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
