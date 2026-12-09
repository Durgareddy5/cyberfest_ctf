import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'ring0-atlas',
  node: 'arena',
  entryLabel: 'AMD64 ABI',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Coalescing Heap Arena', 360);

  document.getElementById('btn-dl-ops').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Exporting arena_ops.json...';
    try {
      const blob = await ctx.missionFetch(ctx.data.downloadUrl, {
        passToken: ctx.passToken,
        binary: true,
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'arena_ops.json';
      a.click();
    } catch (err) {
      showToast({ title: 'DOWNLOAD ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
      btn.textContent = '⬇ Download arena_ops.json';
    }
  });

  document.getElementById('arena-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const freeCount = Number(document.getElementById('arena-free-cnt').value);
    const largestFreeSize = Number(document.getElementById('arena-largest').value);
    const arenaLayoutHash = document.getElementById('arena-hash').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('arena-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/ring0-atlas?node=arena', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { freeCount, largestFreeSize, arenaLayoutHash },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Ring-0 Vault');
      if (res.arenaLayoutHash) ctx.setNote('ARENA HASH', res.arenaLayoutHash);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Ring-0 Kernel Attestation →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
