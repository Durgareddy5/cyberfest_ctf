import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'parallax-vault',
  node: 'signal',
  entryLabel: 'Starfield',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Phase-Locked Audio Deck', 360);

  const canvas = document.getElementById('signal-canvas');
  const g = canvas.getContext('2d');
  const btnPlay = document.getElementById('btn-play-audio');
  const btnDl = document.getElementById('btn-dl-wav');
  const btnBp = document.getElementById('btn-bp-toggle');
  const freqSlider = document.getElementById('bp-freq');
  const qSlider = document.getElementById('bp-q');
  const freqVal = document.getElementById('bp-freq-val');
  const qVal = document.getElementById('bp-q-val');
  const hudState = document.getElementById('hud-audio-state');
  const hudMatrix = document.getElementById('hud-matrix');
  const hudFilter = document.getElementById('hud-filter');

  let rawWavBlob = null;
  let audioCtx = null;
  let decodedBuf = null;
  let sourceNode = null;
  let gainL = null;
  let gainR = null;
  let gainLtoR = null;
  let gainRtoL = null;
  let bandpass = null;
  let bypassGain = null;
  let filterGain = null;
  let analyser = null;
  let playing = false;
  let matrixMode = 'stereo'; // 'stereo' | 'sum' | 'diff'
  let bpEnabled = false;

  const envHistory = new Float32Array(380);
  let envWrite = 0;

  async function ensureWavBlob() {
    if (rawWavBlob) return rawWavBlob;
    rawWavBlob = await ctx.missionFetch(ctx.data.audioUrl, {
      passToken: ctx.passToken,
      binary: true,
    });
    return rawWavBlob;
  }

  function applyMatrixGains() {
    if (!gainL || !gainR || !audioCtx) return;
    const t = audioCtx.currentTime;
    if (matrixMode === 'stereo') {
      // Standard L->L, R->R
      gainL.gain.setTargetAtTime(0.85, t, 0.015);
      gainR.gain.setTargetAtTime(0.85, t, 0.015);
      gainLtoR.gain.setTargetAtTime(0.0, t, 0.015);
      gainRtoL.gain.setTargetAtTime(0.0, t, 0.015);
      hudMatrix.textContent = 'STEREO (L, R)';
    } else if (matrixMode === 'sum') {
      // Mono sum: 0.5*(L + R) on both ears
      gainL.gain.setTargetAtTime(0.5, t, 0.015);
      gainR.gain.setTargetAtTime(0.5, t, 0.015);
      gainLtoR.gain.setTargetAtTime(0.5, t, 0.015);
      gainRtoL.gain.setTargetAtTime(0.5, t, 0.015);
      hudMatrix.textContent = 'MONO SUM (L + R)';
    } else {
      // Phase difference: 0.9*(L - R) on both ears
      gainL.gain.setTargetAtTime(0.9, t, 0.015);
      gainR.gain.setTargetAtTime(-0.9, t, 0.015);
      gainLtoR.gain.setTargetAtTime(0.9, t, 0.015);
      gainRtoL.gain.setTargetAtTime(-0.9, t, 0.015);
      hudMatrix.textContent = 'PHASE DIFF (L − R)';
    }
  }

  function applyFilterState() {
    const f = Number(freqSlider.value);
    const q = Number(qSlider.value);
    freqVal.textContent = `${f} Hz`;
    qVal.textContent = q.toFixed(1);
    btnBp.textContent = bpEnabled ? 'Bandpass: ON' : 'Bandpass: OFF';
    hudFilter.textContent = bpEnabled ? `BP ${f} Hz (Q ${q.toFixed(1)})` : 'BYPASS';
    hudFilter.className = bpEnabled ? 'mint' : 'amber';
    if (!bandpass || !audioCtx) return;
    const t = audioCtx.currentTime;
    bandpass.frequency.setTargetAtTime(f, t, 0.015);
    bandpass.Q.setTargetAtTime(q, t, 0.015);
    bypassGain.gain.setTargetAtTime(bpEnabled ? 0.0 : 1.0, t, 0.015);
    filterGain.gain.setTargetAtTime(bpEnabled ? 1.8 : 0.0, t, 0.015);
  }

  function buildAudioGraph() {
    if (audioCtx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AC();

    const splitter = audioCtx.createChannelSplitter(2);
    const merger = audioCtx.createChannelMerger(2);

    gainL = audioCtx.createGain();
    gainR = audioCtx.createGain();
    gainLtoR = audioCtx.createGain();
    gainRtoL = audioCtx.createGain();

    // L -> L (gainL), L -> R (gainLtoR), R -> R (gainR), R -> L (gainRtoL)
    splitter.connect(gainL, 0);
    splitter.connect(gainLtoR, 0);
    splitter.connect(gainR, 1);
    splitter.connect(gainRtoL, 1);

    gainL.connect(merger, 0, 0);
    gainRtoL.connect(merger, 0, 0);
    gainR.connect(merger, 0, 1);
    gainLtoR.connect(merger, 0, 1);

    bandpass = audioCtx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.value = Number(freqSlider.value);
    bandpass.Q.value = Number(qSlider.value);

    bypassGain = audioCtx.createGain();
    filterGain = audioCtx.createGain();
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.65;

    const masterGain = audioCtx.createGain();
    masterGain.gain.value = 0.55;

    merger.connect(bypassGain);
    merger.connect(bandpass);
    bandpass.connect(filterGain);

    bypassGain.connect(analyser);
    filterGain.connect(analyser);
    analyser.connect(masterGain);
    masterGain.connect(audioCtx.destination);

    audioCtx._cfSplitter = splitter;
    applyMatrixGains();
    applyFilterState();
  }

  function stopPlayback() {
    if (sourceNode) {
      try { sourceNode.stop(); } catch {}
      try { sourceNode.disconnect(); } catch {}
      sourceNode = null;
    }
    playing = false;
    btnPlay.textContent = '▶ Play Loop';
    hudState.textContent = 'STANDBY';
    hudState.className = '';
  }

  async function startPlayback() {
    btnPlay.disabled = true;
    hudState.textContent = 'DECODING...';
    try {
      buildAudioGraph();
      if (audioCtx.state === 'suspended') await audioCtx.resume();
      if (!decodedBuf) {
        const blob = await ensureWavBlob();
        const arr = await blob.arrayBuffer();
        decodedBuf = await audioCtx.decodeAudioData(arr);
      }
      sourceNode = audioCtx.createBufferSource();
      sourceNode.buffer = decodedBuf;
      sourceNode.loop = true;
      sourceNode.connect(audioCtx._cfSplitter);
      sourceNode.start(0);
      playing = true;
      btnPlay.textContent = '■ Stop Deck';
      hudState.textContent = 'LOOPING LIVE';
      hudState.className = 'mint';
    } catch (err) {
      showToast({ title: 'AUDIO ERROR', message: err.message, severity: 'error' });
      hudState.textContent = 'ERROR';
      hudState.className = 'crimson';
    } finally {
      btnPlay.disabled = false;
    }
  }

  btnPlay.addEventListener('click', () => {
    if (playing) stopPlayback();
    else startPlayback();
  });

  btnDl.addEventListener('click', async () => {
    btnDl.disabled = true;
    btnDl.textContent = 'Fetching...';
    try {
      const blob = await ensureWavBlob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'carrier_capture.wav';
      a.click();
    } catch (err) {
      showToast({ title: 'DOWNLOAD ERROR', message: err.message, severity: 'error' });
    } finally {
      btnDl.disabled = false;
      btnDl.textContent = '⬇ Download .wav';
    }
  });

  document.querySelectorAll('#phase-matrix-group .pv-seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      matrixMode = btn.dataset.mode || 'stereo';
      document.querySelectorAll('#phase-matrix-group .pv-seg-btn').forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      applyMatrixGains();
    });
  });

  btnBp.addEventListener('click', () => {
    bpEnabled = !bpEnabled;
    applyFilterState();
  });

  freqSlider.addEventListener('input', applyFilterState);
  qSlider.addEventListener('input', applyFilterState);

  const freqBins = new Uint8Array(1024);
  const timeBins = new Float32Array(2048);

  function renderScope() {
    const W = canvas.width;
    const H = canvas.height;
    const splitY = 178;

    g.fillStyle = '#030508';
    g.fillRect(0, 0, W, H);

    // Top Panel: FFT Spectrum (0 .. 2000 Hz)
    g.strokeStyle = 'rgba(134, 190, 206, 0.1)';
    g.lineWidth = 1;
    for (let hz = 400; hz <= 1600; hz += 400) {
      const x = (hz / 2000) * W;
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, splitY);
      g.stroke();
      g.fillStyle = 'rgba(134, 190, 206, 0.45)';
      g.font = '10px "IBM Plex Mono", monospace';
      g.fillText(`${hz}Hz`, x + 4, 14);
    }

    // Center frequency marker line
    const selHz = Number(freqSlider.value);
    const selX = (selHz / 2000) * W;
    g.strokeStyle = bpEnabled ? 'rgba(92, 225, 184, 0.7)' : 'rgba(240, 180, 90, 0.35)';
    g.setLineDash([4, 4]);
    g.beginPath();
    g.moveTo(selX, 0);
    g.lineTo(selX, splitY);
    g.stroke();
    g.setLineDash([]);

    if (analyser && playing) {
      analyser.getByteFrequencyData(freqBins);
      analyser.getFloatTimeDomainData(timeBins);

      const sampleRate = audioCtx.sampleRate || 48000;
      const maxBin = Math.min(freqBins.length - 1, Math.ceil((2000 / (sampleRate / 2)) * freqBins.length));

      g.beginPath();
      g.moveTo(0, splitY);
      for (let i = 0; i <= maxBin; i++) {
        const x = (i / Math.max(1, maxBin)) * W;
        const mag = freqBins[i] / 255;
        const y = splitY - mag * (splitY - 22);
        g.lineTo(x, y);
      }
      g.lineTo(W, splitY);
      g.closePath();
      g.fillStyle = 'rgba(134, 190, 206, 0.16)';
      g.fill();

      g.beginPath();
      for (let i = 0; i <= maxBin; i++) {
        const x = (i / Math.max(1, maxBin)) * W;
        const mag = freqBins[i] / 255;
        const y = splitY - mag * (splitY - 22);
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.strokeStyle = '#86BECE';
      g.lineWidth = 2;
      g.stroke();

      // Compute RMS envelope for scrolling Morse tape strip
      let sumSq = 0;
      for (let i = 0; i < timeBins.length; i++) sumSq += timeBins[i] * timeBins[i];
      const rms = Math.sqrt(sumSq / timeBins.length);
      envHistory[envWrite] = Math.min(1, rms * 4.5);
      envWrite = (envWrite + 1) % envHistory.length;
    }

    // Divider line
    g.strokeStyle = 'rgba(134, 190, 206, 0.25)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(0, splitY);
    g.lineTo(W, splitY);
    g.stroke();

    // Bottom Panel: Scrolling Demodulated Keying Envelope Strip
    g.fillStyle = 'rgba(134, 190, 206, 0.5)';
    g.font = '10px "IBM Plex Mono", monospace';
    g.fillText('ENVELOPE STRIP (LIVE KEYING)', 10, splitY + 16);

    const stripTop = splitY + 26;
    const stripH = H - stripTop - 12;
    const barW = W / envHistory.length;

    for (let i = 0; i < envHistory.length; i++) {
      const idx = (envWrite + i) % envHistory.length;
      const val = envHistory[idx];
      const bh = Math.max(2, val * stripH);
      const x = i * barW;
      const y = stripTop + (stripH - bh) * 0.5;
      g.fillStyle = val > 0.22 ? '#5CE1B8' : 'rgba(134, 190, 206, 0.25)';
      g.fillRect(x, y, Math.max(1.5, barW - 0.3), bh);
    }

    requestAnimationFrame(renderScope);
  }
  requestAnimationFrame(renderScope);

  window.addEventListener('beforeunload', stopPlayback);

  document.getElementById('signal-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const code = document.getElementById('signal-code-in').value.trim().toUpperCase();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('signal-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/parallax-vault?node=signal', {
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
      stopPlayback();
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Transducer');
      if (res.signalCode) ctx.setNote('SIGNAL CALLSIGN', res.signalCode);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Unmarked Hardware Transducer →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
