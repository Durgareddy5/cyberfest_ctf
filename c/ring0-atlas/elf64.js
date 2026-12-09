import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'ring0-atlas',
  node: 'elf64',
  entryLabel: 'AMD64 ABI',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'ELF64 Relocation Audit', 360);

  document.getElementById('btn-dl-elf').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Exporting atlas_mod.elf...';
    try {
      const blob = await ctx.missionFetch(ctx.data.downloadUrl, {
        passToken: ctx.passToken,
        binary: true,
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'atlas_mod.elf';
      a.click();
    } catch (err) {
      showToast({ title: 'DOWNLOAD ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
      btn.textContent = '⬇ Download atlas_mod.elf';
    }
  });

  document.getElementById('elf-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const elfResolvedHash = document.getElementById('elf-hash').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('elf-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/ring0-atlas?node=elf64', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { elfResolvedHash },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Stack-VM');
      if (res.elfResolvedHash) ctx.setNote('ELF HASH', res.elfResolvedHash);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Stack-VM Micro-Op Chain →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
