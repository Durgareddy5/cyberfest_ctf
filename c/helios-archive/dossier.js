import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
  escapeHtml,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'helios-archive',
  node: 'dossier',
  entryLabel: 'Periscopes',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Unmarked Telemetry Bus', 360);

  const probeLog = document.getElementById('bus-probe-log');
  const countEl = document.getElementById('bus-probe-count');
  let probeCount = 0;

  function fmtFrame(hex) {
    return hex.replace(/(.{8})/g, '$1 ').trim();
  }

  document.getElementById('btn-dl-tlm').addEventListener('click', async (ev) => {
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
      a.download = 'helios_pass.tlm';
      a.click();
    } catch (err) {
      showToast({ title: 'DOWNLOAD ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
      btn.textContent = '⬇ Download helios_pass.tlm';
    }
  });

  document.getElementById('btn-clear-bus').addEventListener('click', () => {
    probeLog.innerHTML = '<div class="muted">// Log cleared. Ready for test payloads...</div>';
  });

  document.getElementById('bus-probe-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const inputEl = document.getElementById('bus-hex-in');
    const btn = document.getElementById('bus-probe-btn');
    const cleanHex = inputEl.value.replace(/[^0-9a-fA-F]/g, '').toLowerCase();
    if (!cleanHex || cleanHex.length < 2 || cleanHex.length > 32 || cleanHex.length % 2 !== 0) {
      showToast({
        title: 'INVALID PAYLOAD',
        message: 'Provide 1 to 16 bytes (2 to 32 hex chars).',
        severity: 'error',
      });
      return;
    }

    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/helios-archive?node=dossier&action=encode', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { inputHex: cleanHex },
      });
      if (probeCount === 0) probeLog.innerHTML = '';
      probeCount++;
      countEl.textContent = String(probeCount);

      const row = document.createElement('div');
      row.className = 'ha-probe-entry';
      row.innerHTML = `
        <div><span class="muted">#${String(probeCount).padStart(2, '0')} IN :</span> <strong class="ice">${escapeHtml(fmtFrame(res.inputHex))}</strong></div>
        <div><span class="muted">    OUT:</span> <strong class="mint">${escapeHtml(fmtFrame(res.frameHex))}</strong></div>
      `;
      probeLog.prepend(row);
      soundFX.click?.();
    } catch (err) {
      showToast({ title: 'ENCODER ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('dossier-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const dossierKey = document.getElementById('dossier-key-in').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('dossier-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/helios-archive?node=dossier', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { dossierKey },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Shadow Gallery');
      if (res.dossierKey) ctx.setNote('DOSSIER KEY', res.dossierKey);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Dichroic Shadow Gallery →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
