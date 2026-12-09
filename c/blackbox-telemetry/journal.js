import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
  escapeHtml,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'blackbox-telemetry',
  node: 'journal',
  entryLabel: 'Flash Sectors',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Write-Ahead Log Audit', 360);
  document.getElementById('wal-count').textContent = String(ctx.data.totalEntries || 160);

  const preview = ctx.data.previewEntries || [];
  document.getElementById('wal-preview-tbody').innerHTML = preview
    .map(
      (e) => `
        <tr>
          <td class="ice">${escapeHtml(String(e.seq))}</td>
          <td>${escapeHtml(String(e.ts_ms))}</td>
          <td>${escapeHtml(e.subsystem)}</td>
          <td>${escapeHtml(e.event)}</td>
          <td>${escapeHtml(String(e.deltaScore))}</td>
          <td class="mint">${escapeHtml(e.mac)}</td>
        </tr>
      `
    )
    .join('');

  document.getElementById('btn-dl-wal').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Downloading flight_wal.jsonl...';
    try {
      const blob = await ctx.missionFetch(ctx.data.downloadUrl, {
        passToken: ctx.passToken,
        binary: true,
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'flight_wal.jsonl';
      a.click();
    } catch (err) {
      showToast({ title: 'DOWNLOAD ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
      btn.textContent = '⬇ Download flight_wal.jsonl';
    }
  });

  document.getElementById('wal-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const tamperedSeqs = document.getElementById('wal-seqs').value.trim();
    const chainTipMac = document.getElementById('wal-tip').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('wal-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/blackbox-telemetry?node=journal', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { tamperedSeqs, chainTipMac },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'RAM Heap');
      if (Array.isArray(res.tamperedSeqs)) ctx.setNote('TAMPERED SEQS', res.tamperedSeqs.join(','));
      if (res.chainTipMac) ctx.setNote('CHAIN TIP MAC', res.chainTipMac);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Volatile RAM Heap Dump →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
