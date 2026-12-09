import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'ring0-atlas',
  node: 'paging',
  entryLabel: 'AMD64 ABI',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'x86-64 Page Table Walk', 360);
  document.getElementById('pg-cr3').textContent = `0x${ctx.data.cr3PhysicalHex || '--'}`;
  document.getElementById('pg-va').textContent = `0x${ctx.data.targetVaddrHex || '--'}`;

  document.getElementById('btn-dl-mem').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Exporting phys_mem.bin...';
    try {
      const blob = await ctx.missionFetch(ctx.data.downloadUrl, {
        passToken: ctx.passToken,
        binary: true,
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'phys_mem.bin';
      a.click();
    } catch (err) {
      showToast({ title: 'DOWNLOAD ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
      btn.textContent = '⬇ Download phys_mem.bin';
    }
  });

  document.getElementById('paging-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const physAddrHex = document.getElementById('pg-phys-addr').value.trim();
    const physWordHex = document.getElementById('pg-phys-word').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('paging-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/ring0-atlas?node=paging', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { physAddrHex, physWordHex },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'ELF64 Audit');
      if (res.physAddrHex) ctx.setNote('PHYS ADDR', res.physAddrHex);
      if (res.physWordHex) ctx.setNote('PHYS WORD', res.physWordHex);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter ELF64 Relocation Audit →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
