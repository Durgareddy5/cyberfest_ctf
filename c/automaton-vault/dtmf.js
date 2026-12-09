import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ROW_HZ = [697, 770, 852, 941];
const COL_HZ = [1209, 1336, 1477];
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'];

function goertzelMag(pcm, start, len, freq, sr) {
  const w = (2 * Math.PI * freq) / sr;
  const coeff = 2 * Math.cos(w);
  let q1 = 0, q2 = 0;
  for (let i = 0; i < len && start + i < pcm.length; i++) {
    const q0 = coeff * q1 - q2 + pcm[start + i];
    q2 = q1; q1 = q0;
  }
  return Math.sqrt(Math.max(0, q1 * q1 + q2 * q2 - q1 * q2 * coeff)) / len;
}

const ctx = await createMissionContext({
  slug: 'automaton-vault',
  node: 'dtmf',
  entryLabel: 'Margolus Rewind',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'DTMF Keypad Intercept', 360);

  const canvas = document.getElementById('dtmf-canvas');
  const g = canvas.getContext('2d');
  const pinInput = document.getElementById('dtmf-pin-in');
  const hudState = document.getElementById('hud-dtmf-state');
  const hudBurst = document.getElementById('hud-burst');
  const keypad = document.getElementById('dtmf-keypad');

  let wavBlob = null;
  let audioUrlObj = null;
  let audioCtx = null;
  let burstScores = null; // 6 x 7 normalized Goertzel energies
  let activeBurst = 0;

  function playDualTone(rIdx, cIdx) {
    try {
      if (!audioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        audioCtx = new AC();
      }
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const now = audioCtx.currentTime;
      const gain = audioCtx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.14, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      gain.connect(audioCtx.destination);
      for (const hz of [ROW_HZ[rIdx], COL_HZ[cIdx]]) {
        const osc = audioCtx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = hz;
        osc.connect(gain);
        osc.start(now);
        osc.stop(now + 0.24);
      }
    } catch {}
  }

  keypad.innerHTML = KEYS.map(
    (k, i) => `<button type="button" class="av-key-btn" data-k="${k}" data-r="${Math.floor(i / 3)}" data-c="${i % 3}">${k}</button>`
  ).join('');

  keypad.querySelectorAll('button').forEach((btn) => {
    btn.addEventListener('click', () => {
      playDualTone(Number(btn.dataset.r), Number(btn.dataset.c));
      if (pinInput.value.length < 6) pinInput.value += btn.dataset.k;
    });
  });

  document.getElementById('btn-pin-back').addEventListener('click', () => {
    pinInput.value = pinInput.value.slice(0, -1);
  });

  function renderBars() {
    const W = canvas.width;
    const H = canvas.height;
    g.fillStyle = '#03060a';
    g.fillRect(0, 0, W, H);

    if (!burstScores) {
      g.fillStyle = 'rgba(240, 180, 90, 0.58)';
      g.font = '12px "IBM Plex Mono", monospace';
      g.textAlign = 'center';
      g.fillText('PRESS "CAPTURE & PLAY" TO ANALYZE DTMF BURSTS', W * 0.5, H * 0.5);
      return;
    }

    const freqs = [...ROW_HZ, ...COL_HZ];
    const labels = ['R1 697', 'R2 770', 'R3 852', 'R4 941', 'C1 1209', 'C2 1336', 'C3 1477'];
    const scores = burstScores[activeBurst];
    const padL = 24, padR = 24, padT = 26, padB = 42;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const slotW = plotW / 7;

    // Divider between Row group and Col group
    const divX = padL + 4 * slotW;
    g.strokeStyle = 'rgba(255,255,255,0.14)';
    g.setLineDash([4, 4]);
    g.beginPath(); g.moveTo(divX, padT); g.lineTo(divX, padT + plotH); g.stroke();
    g.setLineDash([]);

    for (let i = 0; i < 7; i++) {
      const val = scores[i];
      const bh = Math.max(3, val * plotH);
      const x = padL + i * slotW + 10;
      const bw = slotW - 20;
      const y = padT + plotH - bh;
      const isRow = i < 4;
      const hot = val > 0.6;

      g.fillStyle = hot ? (isRow ? '#F0B45A' : '#5CE1B8') : 'rgba(134, 190, 206, 0.25)';
      g.fillRect(x, y, bw, bh);

      g.fillStyle = hot ? '#ffffff' : 'rgba(134, 190, 206, 0.6)';
      g.font = '600 9.5px "IBM Plex Mono", monospace';
      g.textAlign = 'center';
      g.fillText(labels[i].split(' ')[0], x + bw * 0.5, H - 24);
      g.fillText(`${freqs[i]}`, x + bw * 0.5, H - 10);
    }
  }

  renderBars();

  document.querySelectorAll('#burst-selector .av-seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeBurst = Number(btn.dataset.b || 0);
      document.querySelectorAll('#burst-selector .av-seg-btn').forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      hudBurst.textContent = `${activeBurst + 1} / 6`;
      renderBars();
    });
  });

  async function ensureAnalyzed() {
    if (wavBlob && burstScores) return;
    wavBlob = await ctx.missionFetch(ctx.data.audioUrl, {
      passToken: ctx.passToken,
      binary: true,
    });
    const buf = await wavBlob.arrayBuffer();
    const view = new DataView(buf);
    const sr = view.getUint32(24, true) || 16000;
    const nSamples = Math.floor(view.getUint32(40, true) / 2);
    const pcm = new Float32Array(nSamples);
    for (let i = 0; i < nSamples; i++) pcm[i] = view.getInt16(44 + i * 2, true) / 32768;

    const lead = Math.round((sr * 180) / 1000);
    const toneLen = Math.round((sr * 260) / 1000);
    const stepLen = Math.round((sr * 400) / 1000);
    const allFreqs = [...ROW_HZ, ...COL_HZ];

    burstScores = [];
    for (let b = 0; b < 6; b++) {
      const start = lead + b * stepLen;
      const rawMags = allFreqs.map((f) => goertzelMag(pcm, start, toneLen, f, sr));
      const peak = Math.max(0.001, ...rawMags);
      burstScores.push(rawMags.map((m) => m / peak));
    }
  }

  document.getElementById('btn-play-dtmf').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    hudState.textContent = 'ANALYZING...';
    try {
      await ensureAnalyzed();
      hudState.textContent = '6 BURSTS CAPTURED';
      hudState.className = 'mint';
      renderBars();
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

  document.getElementById('btn-dl-dtmf').addEventListener('click', async () => {
    await ensureAnalyzed();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(wavBlob);
    a.download = 'keypad_intercept.wav';
    a.click();
  });

  document.getElementById('dtmf-verify-btn').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const fb = document.getElementById('node-feedback');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/automaton-vault?node=dtmf', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { pin: pinInput.value.trim() },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Dihedral Plaque');
      if (res.dtmfPin) ctx.setNote('DTMF PIN', res.dtmfPin);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Dihedral Quadrant Plaque →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
