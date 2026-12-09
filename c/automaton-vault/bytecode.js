import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
  escapeHtml,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'automaton-vault',
  node: 'bytecode',
  entryLabel: 'Margolus Rewind',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Unmarked VM ROM Oracle', 360);

  const logEl = document.getElementById('rom-log');
  const countEl = document.getElementById('rom-probe-count');
  let probes = 0;

  function fmtBytes(hex) {
    return hex.replace(/(.{2})/g, '$1 ').trim();
  }

  document.getElementById('btn-dl-vmrom').addEventListener('click', async (ev) => {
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
      a.download = 'vm_rom.bin';
      a.click();
    } catch (err) {
      showToast({ title: 'DOWNLOAD ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
      btn.textContent = '⬇ Download vm_rom.bin';
    }
  });

  document.getElementById('btn-clear-rom').addEventListener('click', () => {
    logEl.innerHTML = '<div class="muted">// Log cleared. Ready for test sequences...</div>';
  });

  document.getElementById('rom-probe-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const inputEl = document.getElementById('rom-hex-in');
    const btn = document.getElementById('rom-probe-btn');
    const cleanHex = inputEl.value.replace(/[^0-9a-fA-F]/g, '').toLowerCase();
    if (!cleanHex || cleanHex.length < 2 || cleanHex.length > 32 || cleanHex.length % 2 !== 0) {
      showToast({
        title: 'INVALID INPUT',
        message: 'Provide 1 to 16 bytes (2 to 32 hex chars).',
        severity: 'error',
      });
      return;
    }

    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/automaton-vault?node=bytecode&action=scramble', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { inputHex: cleanHex },
      });
      if (probes === 0) logEl.innerHTML = '';
      probes++;
      countEl.textContent = String(probes);

      const row = document.createElement('div');
      row.className = 'av-probe-entry';
      row.innerHTML = `
        <span class="muted">#${String(probes).padStart(2, '0')}</span>
        <span>IN: <strong class="ice">${escapeHtml(fmtBytes(res.inputHex))}</strong></span>
        <span class="muted">→</span>
        <span>OUT: <strong class="mint">${escapeHtml(fmtBytes(res.outputHex))}</strong></span>
      `;
      logEl.prepend(row);
      soundFX.click?.();
    } catch (err) {
      showToast({ title: 'ORACLE ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('bytecode-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const romKey = document.getElementById('rom-key-in').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('bytecode-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/automaton-vault?node=bytecode', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { romKey },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Lights-Out Matrix');
      if (res.romKey) ctx.setNote('VM ROM KEY', res.romKey);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Lights-Out Automaton Matrix →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
