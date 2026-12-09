import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
} from '/c/_shared/mission-core.js';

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
      let curRe = 1, curIm = 0;
      const half = len >> 1;
      for (let j = 0; j < half; j++) {
        const uRe = re[i + j], uIm = im[i + j];
        const vRe = re[i + j + half] * curRe - im[i + j + half] * curIm;
        const vIm = re[i + j + half] * curIm + im[i + j + half] * curRe;
        re[i + j] = uRe + vRe; im[i + j] = uIm + vIm;
        re[i + j + half] = uRe - vRe; im[i + j + half] = uIm - vIm;
        const nRe = curRe * wRe - curIm * wIm;
        curIm = curRe * wIm + curIm * wRe;
        curRe = nRe;
      }
    }
  }
}

const ctx = await createMissionContext({
  slug: 'enigma-forge',
  node: 'chord',
  entryLabel: 'Cipher Disk',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Crystal Harmonic Chord Bench', 360);

  const forkFreqs = ctx.data.forkFreqs || [320, 410, 500, 590, 680, 770, 860, 950, 1040, 1130];
  const selectedForks = new Set();

  const canvas = document.getElementById('chord-canvas');
  const g = canvas.getContext('2d');
  const forkGrid = document.getElementById('fork-grid');
  const hudState = document.getElementById('hud-chord-state');
  const hudCount = document.getElementById('hud-fork-count');

  let wavBlob = null;
  let spectrum = null;
  let sampleRate = 16000;
  let audioUrlObj = null;
  let audioCtx = null;

  const MIN_HZ = 200;
  const MAX_HZ = 1300;
  const FFT_N = 4096;

  function renderForkButtons() {
    hudCount.textContent = `${selectedForks.size} / 4`;
    hudCount.className = selectedForks.size === 4 ? 'mint' : 'ice';
    forkGrid.innerHTML = forkFreqs
      .map(
        (hz, i) => `
        <button type="button" class="ef-fork-btn ${selectedForks.has(i) ? 'is-active' : ''}" data-fork="${i}">
          <strong>F${i}</strong>
          <span>${hz} Hz</span>
        </button>
      `
      )
      .join('');

    forkGrid.querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.fork);
        if (selectedForks.has(idx)) selectedForks.delete(idx);
        else if (selectedForks.size < 4) selectedForks.add(idx);
        else {
          showToast({ title: '4 FORKS MAX', message: 'Deselect one fork before adding another.', severity: 'info' });
          return;
        }
        playSingleFork(forkFreqs[idx], 0.25);
        renderForkButtons();
        renderSpectrum();
      });
    });
  }

  function ensureAudioCtx() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AC();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
  }

  function playSingleFork(hz, durSec = 0.35) {
    try {
      ensureAudioCtx();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = hz;
      const now = audioCtx.currentTime;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.14, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + durSec);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + durSec + 0.02);
    } catch {}
  }

  function renderSpectrum() {
    const W = canvas.width;
    const H = canvas.height;
    const padL = 24, padR = 24, padT = 22, padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    g.fillStyle = '#03060a';
    g.fillRect(0, 0, W, H);

    const hzToX = (hz) => padL + ((hz - MIN_HZ) / (MAX_HZ - MIN_HZ)) * plotW;

    // Frequency scale grid
    g.strokeStyle = 'rgba(134, 190, 206, 0.1)';
    g.fillStyle = 'rgba(134, 190, 206, 0.5)';
    g.font = '10px "IBM Plex Mono", monospace';
    g.textAlign = 'center';
    for (let hz = 300; hz <= 1200; hz += 100) {
      const x = hzToX(hz);
      g.beginPath(); g.moveTo(x, padT); g.lineTo(x, padT + plotH); g.stroke();
      g.fillText(`${hz}`, x, H - 12);
    }

    // Selected Tuning Fork Cyan Needles
    for (const idx of selectedForks) {
      const x = hzToX(forkFreqs[idx]);
      g.strokeStyle = 'rgba(134, 190, 206, 0.85)';
      g.lineWidth = 2;
      g.setLineDash([5, 4]);
      g.beginPath();
      g.moveTo(x, padT);
      g.lineTo(x, padT + plotH);
      g.stroke();
      g.setLineDash([]);
      g.fillStyle = '#86BECE';
      g.fillText(`F${idx}`, x, 14);
    }

    // Amber Vault Chord FFT Spectrum
    if (spectrum) {
      const binHz = sampleRate / FFT_N;
      const minB = Math.floor(MIN_HZ / binHz);
      const maxB = Math.ceil(MAX_HZ / binHz);
      g.beginPath();
      g.moveTo(padL, padT + plotH);
      for (let b = minB; b <= maxB; b++) {
        const x = hzToX(b * binHz);
        const y = padT + plotH - spectrum[b] * (plotH - 8);
        g.lineTo(x, y);
      }
      g.lineTo(padL + plotW, padT + plotH);
      g.closePath();
      g.fillStyle = 'rgba(240, 180, 90, 0.18)';
      g.fill();

      g.beginPath();
      for (let b = minB; b <= maxB; b++) {
        const x = hzToX(b * binHz);
        const y = padT + plotH - spectrum[b] * (plotH - 8);
        if (b === minB) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.strokeStyle = '#F0B45A';
      g.lineWidth = 2;
      g.stroke();
    } else {
      g.fillStyle = 'rgba(240, 180, 90, 0.55)';
      g.font = '12px "IBM Plex Mono", monospace';
      g.textAlign = 'center';
      g.fillText('PRESS "SOUND VAULT CHORD" TO CAPTURE REFERENCE SPECTRUM', W * 0.5, H * 0.5);
    }
  }

  renderForkButtons();
  renderSpectrum();

  async function ensureChordLoaded() {
    if (wavBlob && spectrum) return;
    wavBlob = await ctx.missionFetch(ctx.data.audioUrl, {
      passToken: ctx.passToken,
      binary: true,
    });
    const buf = await wavBlob.arrayBuffer();
    const view = new DataView(buf);
    sampleRate = view.getUint32(24, true) || 16000;
    const nSamples = Math.floor(view.getUint32(40, true) / 2);
    const midStart = Math.max(0, Math.floor((nSamples - FFT_N) / 2));

    const re = new Float32Array(FFT_N);
    const im = new Float32Array(FFT_N);
    for (let i = 0; i < FFT_N && midStart + i < nSamples; i++) {
      const hann = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (FFT_N - 1)));
      re[i] = (view.getInt16(44 + (midStart + i) * 2, true) / 32768) * hann;
    }
    fftRadix2(re, im);

    const mags = new Float32Array(FFT_N / 2);
    let peak = 0.001;
    for (let b = 0; b < FFT_N / 2; b++) {
      const m = Math.hypot(re[b], im[b]);
      mags[b] = m;
      if (m > peak) peak = m;
    }
    for (let b = 0; b < FFT_N / 2; b++) mags[b] /= peak;
    spectrum = mags;
  }

  document.getElementById('btn-sound-vault').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    hudState.textContent = 'CAPTURING...';
    try {
      await ensureChordLoaded();
      hudState.textContent = 'SPECTRUM CAPTURED';
      hudState.className = 'mint';
      renderSpectrum();
      if (!audioUrlObj) audioUrlObj = URL.createObjectURL(wavBlob);
      const audio = new Audio(audioUrlObj);
      audio.volume = 0.45;
      audio.play().catch(() => {});
    } catch (err) {
      showToast({ title: 'AUDIO ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('btn-audition-forks').addEventListener('click', () => {
    if (!selectedForks.size) return;
    for (const idx of selectedForks) playSingleFork(forkFreqs[idx], 0.9);
  });

  document.getElementById('btn-dl-chord').addEventListener('click', async () => {
    await ensureChordLoaded();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(wavBlob);
    a.download = 'vault_chord.wav';
    a.click();
  });

  document.getElementById('chord-verify-btn').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const fb = document.getElementById('node-feedback');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/enigma-forge?node=chord', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { forks: Array.from(selectedForks) },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Forge Oracle');
      if (res.chordTag) ctx.setNote('CHORD LOCK', res.chordTag);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Unmarked Forge Block Oracle →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
