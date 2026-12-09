import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'merkle-clock',
  node: 'carrier',
  entryLabel: 'Silent Transducer',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Sub-Carrier Audio Lab', 360);

  let cachedBlob = null;
  async function ensureWav() {
    if (cachedBlob) return cachedBlob;
    cachedBlob = await ctx.missionFetch(ctx.data.downloadUrl, {
      passToken: ctx.passToken,
      binary: true,
    });
    return cachedBlob;
  }

  document.getElementById('btn-dl-wav').addEventListener('click', async () => {
    try {
      const blob = await ensureWav();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'beacon_capture.wav';
      a.click();
    } catch (err) {
      showToast({ title: 'DOWNLOAD ERROR', message: err.message, severity: 'error' });
    }
  });

  document.getElementById('btn-play-wav').addEventListener('click', async () => {
    try {
      const blob = await ensureWav();
      const arrBuf = await blob.arrayBuffer();
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const audio = new AudioCtx();
      const decoded = await audio.decodeAudioData(arrBuf.slice(0));
      const src = audio.createBufferSource();
      src.buffer = decoded;
      const analyser = audio.createAnalyser();
      analyser.fftSize = 1024;
      src.connect(analyser);
      analyser.connect(audio.destination);
      src.start();

      const scope = document.getElementById('audio-scope');
      const sctx = scope.getContext('2d');
      const freqData = new Uint8Array(analyser.frequencyBinCount);
      let playing = true;
      src.onended = () => { playing = false; };

      function drawScope() {
        const rect = scope.getBoundingClientRect();
        scope.width = rect.width;
        scope.height = rect.height;
        analyser.getByteFrequencyData(freqData);
        sctx.clearRect(0, 0, scope.width, scope.height);
        const barW = scope.width / freqData.length;
        for (let i = 0; i < freqData.length; i++) {
          const bh = (freqData[i] / 255) * scope.height;
          sctx.fillStyle = i > freqData.length * 0.45 ? '#E8C56B' : '#86BECE';
          sctx.fillRect(i * barW, scope.height - bh, Math.max(1, barW), bh);
        }
        if (playing) requestAnimationFrame(drawScope);
      }
      drawScope();
    } catch (err) {
      showToast({ title: 'AUDIO ERROR', message: err.message, severity: 'error' });
    }
  });

  document.getElementById('carrier-verify-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const answer = document.getElementById('carrier-answer').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('carrier-verify-btn');
    if (!answer) return;
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/merkle-clock?node=carrier', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { answer },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Codec VM');
      if (res.stage3Key) ctx.setNote('ACOUSTIC KEY (r0 = upper 16b)', res.stage3Key);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Codec VM →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
