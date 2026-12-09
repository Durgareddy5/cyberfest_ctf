import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  scrambleText,
  escapeHtml,
  showToast,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'astrolabe-kernel',
  node: 'firmware',
  entryLabel: 'L1 Cache Lab',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Astrolabe Micro-Firmware Coprocessor Oracle', 360);

  document.getElementById('hud-size').textContent = `${Number(ctx.data.firmwareBytes || 0)} B`;
  document.getElementById('hud-preview-hex').textContent = `${ctx.data.firmwarePreviewHex || '--'}...`;

  const probeLog = document.getElementById('oracle-probe-log');
  const hudProbes = document.getElementById('hud-probes');
  const probeEntries = [];

  function renderProbes() {
    if (!probeEntries.length) {
      probeLog.innerHTML = '<div class="muted">No coprocessor probes sent yet. Test 2-byte and 4-byte patterns to characterize block linearity and counter drift.</div>';
      return;
    }
    probeLog.innerHTML = probeEntries
      .slice()
      .reverse()
      .map(
        (e) => `
          <div class="ak-probe-entry">
            <span class="muted">#${e.num}</span>
            <span>IN: <strong class="ice">${escapeHtml(e.inputHex)}</strong></span>
            <span>OUT: <strong class="mint">${escapeHtml(e.outputHex)}</strong></span>
          </div>
        `
      )
      .join('');
  }

  document.getElementById('btn-dl-fw').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Downloading...';
    try {
      const blob = await ctx.missionFetch(
        ctx.data.downloadUrl || '/api/challenges/astrolabe-kernel?node=firmware&download=bin',
        { passToken: ctx.passToken, binary: true }
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'astrolabe_fw.bin';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      soundFX.click?.();
    } catch (err) {
      showToast({ title: 'DOWNLOAD ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
      btn.textContent = '⬇ Download astrolabe_fw.bin';
    }
  });

  document.getElementById('oracle-probe-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const hexIn = document.getElementById('probe-hex-in').value.trim().replace(/\s+/g, '');
    const btn = document.getElementById('btn-probe-send');
    const fb = document.getElementById('node-feedback');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/astrolabe-kernel?node=firmware&action=encode', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { hex: hexIn },
      });
      probeEntries.push({
        num: probeEntries.length + 1,
        inputHex: res.inputHex,
        outputHex: res.outputHex,
      });
      hudProbes.textContent = String(probeEntries.length);
      renderProbes();
      soundFX.click?.();
      fb.textContent = '';
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('firmware-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const seal = document.getElementById('fw-seal-in').value.trim().toUpperCase();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('firmware-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/astrolabe-kernel?node=firmware', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { seal },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Astrolabe Vault');
      if (res.fwSeal) ctx.setNote('FIRMWARE SEAL', res.fwSeal);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Unlock Celestial Astrolabe Planisphere →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
