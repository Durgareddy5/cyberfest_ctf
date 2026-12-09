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

function goertzelMag(samples, start, winLen, sr, freq) {
  const omega = (2 * Math.PI * freq) / sr;
  const coeff = 2 * Math.cos(omega);
  let q0 = 0, q1 = 0, q2 = 0;
  const end = Math.min(samples.length, start + winLen);
  for (let i = start; i < end; i++) {
    const n = i - start;
    const w = 0.5 * (1 - Math.cos((2 * Math.PI * n) / (winLen - 1)));
    q0 = coeff * q1 - q2 + samples[i] * w;
    q2 = q1;
    q1 = q0;
  }
  const p = q1 * q1 + q2 * q2 - q1 * q2 * coeff;
  return Math.sqrt(Math.max(0, p)) / (winLen * 0.25);
}

const ctx = await createMissionContext({
  slug: 'solstice-relay',
  node: 'fhss',
  entryLabel: 'Solar Map',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Wideband FHSS De-Hopper Receiver', 360);

  const decoded = decodeWavPcm16(ctx.data.wavB64);
  const sr = decoded.sampleRate || Number(ctx.data.sampleRate || 12000);
  const numSlots = Number(ctx.data.numSlots || 8);
  const slotDur = Number(ctx.data.slotDurSec || 0.28);
  const baseFreq = Number(ctx.data.baseFreqHz || 450);
  const stepFreq = Number(ctx.data.stepFreqHz || 140);
  const chFreq = (ch) => baseFreq + ch * stepFreq;

  // Precompute 16 channels x (8 slots * 24 fine time steps) power tensor for instant 60fps de-hopping!
  const SUB_PER_SLOT = 24;
  const TOTAL_COLS = numSlots * SUB_PER_SLOT;
  const WIN_LEN = 220; // ~18.3 ms crisp pulse resolution
  const powerGrid = Array.from({ length: 16 }, () => new Float32Array(TOTAL_COLS));

  for (let ch = 0; ch < 16; ch++) {
    const f = chFreq(ch);
    for (let t = 0; t < numSlots; t++) {
      const slotStart = t * slotDur * sr;
      const slotLen = slotDur * sr;
      for (let sub = 0; sub < SUB_PER_SLOT; sub++) {
        const center = Math.floor(slotStart + ((sub + 0.5) / SUB_PER_SLOT) * slotLen);
        const start = Math.max(0, Math.min(decoded.samples.length - WIN_LEN, center - (WIN_LEN >> 1)));
        powerGrid[ch][t * SUB_PER_SLOT + sub] = goertzelMag(decoded.samples, start, WIN_LEN, sr, f);
      }
    }
  }

  const wfCanvas = document.getElementById('fhss-waterfall-canvas');
  const wg = wfCanvas.getContext('2d');
  const envCanvas = document.getElementById('fhss-envelope-canvas');
  const eg = envCanvas.getContext('2d');

  const slCh0 = document.getElementById('sl-ch0');
  const hudCh0 = document.getElementById('hud-ch0');
  const hudStride = document.getElementById('hud-stride');
  const hudTrack = document.getElementById('hud-track');

  let ch0 = 0;
  let stride = 3;
  let audioCtx = null;
  let activeSrc = null;

  function renderReceiver() {
    const hopSeq = Array.from({ length: numSlots }, (_, t) => (ch0 + t * stride) & 15);
    hudCh0.textContent = String(ch0);
    hudStride.textContent = `+${stride}`;
    hudTrack.textContent = hopSeq.join('→');

    // --- 1. Wideband Waterfall ---
    const W = wfCanvas.width;
    const H = wfCanvas.height;
    const PAD_L = 56;
    const PAD_R = 14;
    const PAD_T = 20;
    const PAD_B = 22;
    const plotW = W - PAD_L - PAD_R;
    const plotH = H - PAD_T - PAD_B;
    const colW = plotW / TOTAL_COLS;
    const rowH = plotH / 16;

    wg.fillStyle = '#03060a';
    wg.fillRect(0, 0, W, H);

    for (let ch = 0; ch < 16; ch++) {
      const y = PAD_T + (15 - ch) * rowH;
      for (let c = 0; c < TOTAL_COLS; c++) {
        const val = Math.min(1, powerGrid[ch][c] * 3.8);
        if (val < 0.08) continue;
        const r = Math.round(val > 0.65 ? (val - 0.65) * 600 : val * 80);
        const gr = Math.round(Math.min(255, val * 260));
        const b = Math.round(Math.min(255, 110 + val * 160));
        wg.fillStyle = `rgba(${r},${gr},${b},${Math.min(0.95, val * 1.15).toFixed(2)})`;
        wg.fillRect(PAD_L + c * colW, y, Math.ceil(colW), Math.ceil(rowH));
      }
      if (ch % 2 === 0) {
        wg.fillStyle = 'rgba(134, 190, 206, 0.55)';
        wg.font = '500 9px "IBM Plex Mono", monospace';
        wg.textAlign = 'right';
        wg.textBaseline = 'middle';
        wg.fillText(`CH${String(ch).padStart(2, '0')}`, PAD_L - 6, y + rowH * 0.5);
      }
    }

    // Slot dividers & labels
    const slotW = plotW / numSlots;
    wg.strokeStyle = 'rgba(134, 190, 206, 0.16)';
    wg.lineWidth = 1;
    for (let t = 0; t <= numSlots; t++) {
      const sx = PAD_L + t * slotW;
      wg.beginPath(); wg.moveTo(sx, PAD_T); wg.lineTo(sx, PAD_T + plotH); wg.stroke();
      if (t < numSlots) {
        wg.fillStyle = 'rgba(134, 190, 206, 0.62)';
        wg.font = '600 9px "IBM Plex Mono", monospace';
        wg.textAlign = 'center';
        wg.fillText(`T${t}`, sx + slotW * 0.5, PAD_T + plotH + 11);
      }
    }

    // Highlight active hopping reticle boxes
    for (let t = 0; t < numSlots; t++) {
      const ch = hopSeq[t];
      const sx = PAD_L + t * slotW;
      const sy = PAD_T + (15 - ch) * rowH;
      wg.strokeStyle = '#F0B45A';
      wg.lineWidth = 2;
      wg.strokeRect(sx + 1, sy + 1, slotW - 2, rowH - 2);
    }

    // --- 2. Bottom De-Hopped Baseband Envelope Oscilloscope ---
    const EW = envCanvas.width;
    const EH = envCanvas.height;
    const EP_T = 22;
    const EP_B = 18;
    const epH = EH - EP_T - EP_B;

    eg.fillStyle = '#03060a';
    eg.fillRect(0, 0, EW, EH);

    eg.fillStyle = 'rgba(240, 180, 90, 0.85)';
    eg.font = '600 10px "IBM Plex Mono", monospace';
    eg.textAlign = 'left';
    eg.fillText('DE-HOPPED BASEBAND ENVELOPE (COUNT PULSES 1–4 PER SLOT)', PAD_L, 12);

    // Slot separators
    for (let t = 0; t <= numSlots; t++) {
      const sx = PAD_L + t * slotW;
      eg.strokeStyle = 'rgba(134, 190, 206, 0.2)';
      eg.lineWidth = 1;
      eg.beginPath(); eg.moveTo(sx, EP_T); eg.lineTo(sx, EP_T + epH); eg.stroke();
    }

    // Draw envelope polyline strictly along the hopped channel sequence
    eg.strokeStyle = '#5CE1B8';
    eg.fillStyle = 'rgba(92, 225, 184, 0.16)';
    eg.lineWidth = 2;
    eg.beginPath();
    eg.moveTo(PAD_L, EP_T + epH);
    for (let t = 0; t < numSlots; t++) {
      const ch = hopSeq[t];
      for (let sub = 0; sub < SUB_PER_SLOT; sub++) {
        const mag = Math.min(1, powerGrid[ch][t * SUB_PER_SLOT + sub] * 3.1);
        const x = PAD_L + (t * SUB_PER_SLOT + sub + 0.5) * colW;
        const y = EP_T + epH * (1 - mag);
        eg.lineTo(x, y);
      }
    }
    eg.lineTo(PAD_L + plotW, EP_T + epH);
    eg.closePath();
    eg.fill();
    eg.stroke();
  }

  function stopAudio() {
    if (activeSrc) {
      try { activeSrc.stop(); } catch { /* ignore */ }
      activeSrc = null;
    }
  }

  async function playBuffer(floatSamples) {
    stopAudio();
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') await audioCtx.resume();
      const buf = audioCtx.createBuffer(1, floatSamples.length, sr);
      buf.copyToChannel(floatSamples, 0);
      const src = audioCtx.createBufferSource();
      src.buffer = buf;
      src.connect(audioCtx.destination);
      activeSrc = src;
      src.start();
    } catch (err) {
      showToast({ title: 'AUDIO ERROR', message: err.message, severity: 'error' });
    }
  }

  document.getElementById('btn-play-dehop').addEventListener('click', () => {
    // Synthesize crisp 880 Hz audio monitor modulated by the exact de-hopped channel envelope!
    const out = new Float32Array(decoded.samples.length);
    const hopSeq = Array.from({ length: numSlots }, (_, t) => (ch0 + t * stride) & 15);
    for (let i = 0; i < out.length; i++) {
      const tSec = i / sr;
      const slot = Math.min(numSlots - 1, Math.floor(tSec / slotDur));
      const sub = Math.min(SUB_PER_SLOT - 1, Math.floor(((tSec - slot * slotDur) / slotDur) * SUB_PER_SLOT));
      const env = Math.min(1, powerGrid[hopSeq[slot]][slot * SUB_PER_SLOT + sub] * 2.6);
      out[i] = env * 0.45 * Math.sin(2 * Math.PI * 880 * tSec);
    }
    playBuffer(out);
  });

  document.getElementById('btn-play-raw').addEventListener('click', () => {
    playBuffer(decoded.samples);
  });

  document.getElementById('btn-dl-fhss').addEventListener('click', () => {
    const blob = new Blob([decoded.bytes], { type: 'audio/wav' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'fhss_intercept.wav';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });

  slCh0.addEventListener('input', () => {
    ch0 = Number(slCh0.value);
    renderReceiver();
  });

  document.querySelectorAll('#fhss-stride-grp .sr-seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      stride = Number(btn.dataset.stride || 3);
      document.querySelectorAll('#fhss-stride-grp .sr-seg-btn').forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      soundFX.click?.();
      renderReceiver();
    });
  });

  renderReceiver();

  document.getElementById('fhss-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const code = document.getElementById('fhss-code-in').value.trim().replace(/[^1-4]/g, '');
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('fhss-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/solstice-relay?node=fhss', {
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
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Trust Graph');
      if (res.fhssCode) ctx.setNote('FHSS PULSE CODE', res.fhssCode);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Audit Byzantine Relay Trust Graph →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
