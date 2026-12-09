import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
  escapeHtml,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'loom-protocol',
  node: 'wireframe',
  entryLabel: 'Switchboard',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Unmarked Config Serializer', 360);

  const probeLog = document.getElementById('cfg-probe-log');
  const countEl = document.getElementById('cfg-probe-count');
  let probes = 0;

  function fmtWords(hex) {
    return hex.replace(/(.{4})/g, '$1 ').trim();
  }

  document.getElementById('btn-dl-cfg').addEventListener('click', async (ev) => {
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
      a.download = 'loom_edge.cfg';
      a.click();
    } catch (err) {
      showToast({ title: 'DOWNLOAD ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
      btn.textContent = '⬇ Download loom_edge.cfg';
    }
  });

  document.getElementById('btn-clear-cfg').addEventListener('click', () => {
    probeLog.innerHTML = '<div class="muted">// Log cleared. Ready for test words...</div>';
  });

  document.getElementById('cfg-probe-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const inputEl = document.getElementById('cfg-hex-in');
    const btn = document.getElementById('cfg-probe-btn');
    const cleanHex = inputEl.value.replace(/[^0-9a-fA-F]/g, '').toLowerCase();
    if (!cleanHex || cleanHex.length < 4 || cleanHex.length > 32 || cleanHex.length % 4 !== 0) {
      showToast({
        title: 'INVALID INPUT',
        message: 'Provide an even number of bytes: 4, 8, 12, ... up to 32 hex chars.',
        severity: 'error',
      });
      return;
    }

    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/loom-protocol?node=wireframe&action=serialize', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { inputHex: cleanHex },
      });
      if (probes === 0) probeLog.innerHTML = '';
      probes++;
      countEl.textContent = String(probes);

      const row = document.createElement('div');
      row.className = 'lp-probe-entry';
      row.innerHTML = `
        <span class="muted">#${String(probes).padStart(2, '0')}</span>
        <span>IN: <strong class="ice">${escapeHtml(fmtWords(res.inputHex))}</strong></span>
        <span class="muted">→</span>
        <span>OUT: <strong class="mint">${escapeHtml(fmtWords(res.outputHex))}</strong></span>
      `;
      probeLog.prepend(row);
      soundFX.click?.();
    } catch (err) {
      showToast({ title: 'SERIALIZER ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('wireframe-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const configToken = document.getElementById('cfg-token-in').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('wireframe-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/loom-protocol?node=wireframe', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { configToken },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Mechanical Cryptex');
      if (res.configToken) ctx.setNote('CONFIG TOKEN', res.configToken);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Mechanical Symbol Cryptex →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
