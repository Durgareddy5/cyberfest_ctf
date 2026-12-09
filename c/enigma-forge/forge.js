import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
  escapeHtml,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'enigma-forge',
  node: 'forge',
  entryLabel: 'Cipher Disk',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Unmarked Forge Block Oracle', 360);

  const logEl = document.getElementById('forge-log');
  const countEl = document.getElementById('forge-query-count');
  let queries = 0;

  function fmtBlocks(hex) {
    return hex.replace(/(.{4})/g, '$1 ').trim();
  }

  document.getElementById('btn-dl-blk').addEventListener('click', async (ev) => {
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
      a.download = 'forge_key.blk';
      a.click();
    } catch (err) {
      showToast({ title: 'DOWNLOAD ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
      btn.textContent = '⬇ Download forge_key.blk';
    }
  });

  document.getElementById('btn-clear-forge').addEventListener('click', () => {
    logEl.innerHTML = '<div class="muted">// Log cleared. Ready for chosen blocks...</div>';
  });

  document.getElementById('forge-eval-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const inputEl = document.getElementById('forge-hex-in');
    const btn = document.getElementById('forge-eval-btn');
    const cleanHex = inputEl.value.replace(/[^0-9a-fA-F]/g, '').toLowerCase();
    if (!cleanHex || cleanHex.length < 8 || cleanHex.length > 32 || cleanHex.length % 8 !== 0) {
      showToast({
        title: 'INVALID BLOCK',
        message: 'Provide 4, 8, 12, or 16 bytes (8, 16, 24, or 32 hex chars).',
        severity: 'error',
      });
      return;
    }

    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/enigma-forge?node=forge&action=eval', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { inputHex: cleanHex },
      });
      if (queries === 0) logEl.innerHTML = '';
      queries++;
      countEl.textContent = String(queries);

      const row = document.createElement('div');
      row.className = 'ef-probe-entry';
      row.innerHTML = `
        <span class="muted">#${String(queries).padStart(2, '0')}</span>
        <span>PT: <strong class="ice">${escapeHtml(fmtBlocks(res.inputHex))}</strong></span>
        <span class="muted">→</span>
        <span>CT: <strong class="mint">${escapeHtml(fmtBlocks(res.outputHex))}</strong></span>
      `;
      logEl.prepend(row);
      soundFX.click?.();
    } catch (err) {
      showToast({ title: 'ORACLE ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('forge-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const forgeKey = document.getElementById('forge-key-in').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('forge-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/enigma-forge?node=forge', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { forgeKey },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Gear Vault');
      if (res.forgeKey) ctx.setNote('FORGE KEY', res.forgeKey);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Epicyclic Planetary Gear Vault →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
