import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
  escapeHtml,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'silicon-bus',
  node: 'jtag',
  entryLabel: 'Logic Analyzer',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'JTAG Boundary-Scan Port', 360);

  const logEl = document.getElementById('jtag-scan-log');
  const countEl = document.getElementById('jtag-scan-count');
  let scans = 0;

  function fmtBytes(hex) {
    return hex.replace(/(.{2})/g, '$1 ').trim();
  }

  document.getElementById('btn-dl-rom').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Downloading...';
    try {
      const blob = await ctx.missionFetch(ctx.data.downloadUrl, {
        passToken: ctx.passToken,
        binary: true,
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'boot_fuse.rom';
      a.click();
    } catch (err) {
      showToast({ title: 'DOWNLOAD ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
      btn.textContent = '⬇ Download boot_fuse.rom';
    }
  });

  document.getElementById('btn-clear-jtag').addEventListener('click', () => {
    logEl.innerHTML = '<div class="muted">// Log cleared. Ready for scan vectors...</div>';
  });

  document.getElementById('jtag-scan-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const inputEl = document.getElementById('jtag-hex-in');
    const btn = document.getElementById('jtag-scan-btn');
    const cleanHex = inputEl.value.replace(/[^0-9a-fA-F]/g, '').toLowerCase();
    if (!cleanHex || cleanHex.length < 2 || cleanHex.length > 32 || cleanHex.length % 2 !== 0) {
      showToast({
        title: 'INVALID VECTOR',
        message: 'Provide 1 to 16 bytes (2 to 32 hex chars).',
        severity: 'error',
      });
      return;
    }

    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/silicon-bus?node=jtag&action=scan', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { inputHex: cleanHex },
      });
      if (scans === 0) logEl.innerHTML = '';
      scans++;
      countEl.textContent = String(scans);

      const row = document.createElement('div');
      row.className = 'sb-probe-entry';
      row.innerHTML = `
        <span class="muted">#${String(scans).padStart(2, '0')}</span>
        <span>TDI: <strong class="ice">${escapeHtml(fmtBytes(res.inputHex))}</strong></span>
        <span class="muted">→</span>
        <span>TDO: <strong class="mint">${escapeHtml(fmtBytes(res.outputHex))}</strong></span>
      `;
      logEl.prepend(row);
      soundFX.click?.();
    } catch (err) {
      showToast({ title: 'SCAN ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('jtag-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const fuseToken = document.getElementById('fuse-token-in').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('jtag-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/silicon-bus?node=jtag', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { fuseToken },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'PCB Board');
      if (res.fuseToken) ctx.setNote('FUSE TOKEN', res.fuseToken);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Dual-Layer PCB Jumper Board →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
