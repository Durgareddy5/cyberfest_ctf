import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
  escapeHtml,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'parallax-vault',
  node: 'probe',
  entryLabel: 'Starfield',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Unmarked Hardware Transducer', 360);

  const probeLog = document.getElementById('probe-log');
  const probeCountEl = document.getElementById('probe-count');
  let probeCount = 0;

  function fmtHexBlocks(hex) {
    return hex.replace(/(.{8})/g, '$1 ').trim();
  }

  document.getElementById('btn-dl-specimen').addEventListener('click', async (ev) => {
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
      a.download = 'specimen.bin';
      a.click();
    } catch (err) {
      showToast({ title: 'DOWNLOAD ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
      btn.textContent = '⬇ Download specimen.bin';
    }
  });

  document.getElementById('btn-clear-log').addEventListener('click', () => {
    probeLog.innerHTML = '<div class="muted">// Log cleared. Ready for test vectors...</div>';
  });

  document.getElementById('probe-send-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const inputEl = document.getElementById('probe-hex-in');
    const btn = document.getElementById('probe-send-btn');
    const cleanHex = inputEl.value.replace(/[^0-9a-fA-F]/g, '').toLowerCase();
    if (!cleanHex || cleanHex.length < 8 || cleanHex.length > 32 || cleanHex.length % 8 !== 0) {
      showToast({
        title: 'INVALID VECTOR',
        message: 'Provide 4, 8, 12, or 16 bytes (8, 16, 24, or 32 hex chars).',
        severity: 'error',
      });
      return;
    }

    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/parallax-vault?node=probe&action=test', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { inputHex: cleanHex },
      });
      if (probeCount === 0) probeLog.innerHTML = '';
      probeCount++;
      probeCountEl.textContent = String(probeCount);

      const row = document.createElement('div');
      row.className = 'pv-probe-entry';
      row.innerHTML = `
        <span class="muted">#${String(probeCount).padStart(2, '0')}</span>
        <span>IN: <strong class="ice">${escapeHtml(fmtHexBlocks(res.inputHex))}</strong></span>
        <span class="muted">→</span>
        <span>OUT: <strong class="mint">${escapeHtml(fmtHexBlocks(res.outputHex))}</strong></span>
      `;
      probeLog.prepend(row);
      soundFX.click?.();
    } catch (err) {
      showToast({ title: 'PROBE ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('probe-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const specimenKey = document.getElementById('specimen-key-in').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('probe-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/parallax-vault?node=probe', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { specimenKey },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Optical Lightbox');
      if (res.specimenKey) ctx.setNote('SPECIMEN KEY', res.specimenKey);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Tri-Plate Optical Lightbox →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
