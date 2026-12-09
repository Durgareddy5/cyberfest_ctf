import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
  escapeHtml,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'aether-mesh',
  node: 'tunnel',
  entryLabel: '16-QAM Lock',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Unmarked Wire Tunnel Port', 360);

  const logEl = document.getElementById('tun-log');
  const countEl = document.getElementById('tun-probe-count');
  let probes = 0;

  function fmtBytes(hex) {
    return hex.replace(/(.{2})/g, '$1 ').trim();
  }

  document.getElementById('btn-dl-pkt').addEventListener('click', async (ev) => {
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
      a.download = 'mesh_tunnel.pkt';
      a.click();
    } catch (err) {
      showToast({ title: 'DOWNLOAD ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
      btn.textContent = '⬇ Download mesh_tunnel.pkt';
    }
  });

  document.getElementById('btn-clear-tun').addEventListener('click', () => {
    logEl.innerHTML = '<div class="muted">// Log cleared. Ready for probe payloads...</div>';
  });

  document.getElementById('tun-encap-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const inputEl = document.getElementById('tun-hex-in');
    const btn = document.getElementById('tun-encap-btn');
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
      const res = await ctx.missionFetch('/api/challenges/aether-mesh?node=tunnel&action=encap', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { inputHex: cleanHex },
      });
      if (probes === 0) logEl.innerHTML = '';
      probes++;
      countEl.textContent = String(probes);

      const row = document.createElement('div');
      row.className = 'am-probe-entry';
      row.innerHTML = `
        <span class="muted">#${String(probes).padStart(2, '0')}</span>
        <span>TX: <strong class="ice">${escapeHtml(fmtBytes(res.inputHex))}</strong></span>
        <span class="muted">→</span>
        <span>RX: <strong class="mint">${escapeHtml(fmtBytes(res.outputHex))}</strong></span>
      `;
      logEl.prepend(row);
      soundFX.click?.();
    } catch (err) {
      showToast({ title: 'TUNNEL ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('tunnel-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const tunnelKey = document.getElementById('tun-key-in').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('tunnel-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/aether-mesh?node=tunnel', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { tunnelKey },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Waveguide Core');
      if (res.tunnelKey) ctx.setNote('TUNNEL KEY', res.tunnelKey);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Concentric Waveguide Core →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
