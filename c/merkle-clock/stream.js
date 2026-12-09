import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'merkle-clock',
  node: 'stream',
  entryLabel: 'Silent Transducer',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Raw Telemetry Stream', 360);

  document.getElementById('btn-dl-bin').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Generating & Downloading (~1.15 MB)...';
    try {
      const blob = await ctx.missionFetch(ctx.data.downloadUrl, {
        passToken: ctx.passToken,
        binary: true,
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'telemetry_dump.bin';
      a.click();
    } catch (err) {
      showToast({ title: 'DOWNLOAD ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
      btn.textContent = '⬇ Download telemetry_dump.bin (~1.15 MB)';
    }
  });

  document.getElementById('stream-verify-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const answer = document.getElementById('stream-answer').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('stream-verify-btn');
    if (!answer) return;
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/merkle-clock?node=stream', {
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
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Consensus Vault');
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Consensus Vault →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
