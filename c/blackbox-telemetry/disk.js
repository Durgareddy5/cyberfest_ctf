import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'blackbox-telemetry',
  node: 'disk',
  entryLabel: 'Flash Sectors',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'MicroFS Disk Carving', 360);
  if (ctx.data.diskSizeBytes) {
    document.getElementById('disk-size').textContent = `${Number(ctx.data.diskSizeBytes).toLocaleString()} bytes`;
  }
  if (ctx.data.totalSectors && ctx.data.sectorSize) {
    document.getElementById('disk-geom').textContent = `${ctx.data.totalSectors} × ${ctx.data.sectorSize} B`;
  }

  document.getElementById('btn-dl-disk').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Exporting blackbox_fs.img...';
    try {
      const blob = await ctx.missionFetch(ctx.data.downloadUrl, {
        passToken: ctx.passToken,
        binary: true,
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'blackbox_fs.img';
      a.click();
    } catch (err) {
      showToast({ title: 'DOWNLOAD ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
      btn.textContent = '⬇ Download blackbox_fs.img';
    }
  });

  document.getElementById('disk-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const diskSecret = document.getElementById('disk-secret').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('disk-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/blackbox-telemetry?node=disk', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { diskSecret },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'WAL Audit');
      if (res.diskSecret) ctx.setNote('DISK SECRET', res.diskSecret);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Write-Ahead Log Audit →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
