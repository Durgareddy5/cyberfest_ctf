import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'dns-labyrinth',
  node: 'tls',
  entryLabel: 'CIDR LPM',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'TLS 1.3 ClientHello Parser', 360);
  document.getElementById('tls-sni').textContent = ctx.data.targetSni || '--';
  document.getElementById('tls-ver').textContent = ctx.data.requiredVersionHex || '0x0304';
  document.getElementById('tls-cipher').textContent = ctx.data.requiredCipherHex || '0x1302';

  document.getElementById('btn-dl-tls').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Exporting tls_handshake.bin...';
    try {
      const blob = await ctx.missionFetch(ctx.data.downloadUrl, {
        passToken: ctx.passToken,
        binary: true,
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'tls_handshake.bin';
      a.click();
    } catch (err) {
      showToast({ title: 'DOWNLOAD ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
      btn.textContent = '⬇ Download tls_handshake.bin';
    }
  });

  document.getElementById('tls-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const clientRandomPrefix = document.getElementById('tls-rand').value.trim();
    const x25519KeyPrefix = document.getElementById('tls-x25519').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('tls-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/dns-labyrinth?node=tls', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { clientRandomPrefix, x25519KeyPrefix },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'VLSM & IPv6');
      if (res.clientRandomPrefix) ctx.setNote('CLIENT RANDOM', res.clientRandomPrefix);
      if (res.x25519KeyPrefix) ctx.setNote('X25519 KEY', res.x25519KeyPrefix);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter VLSM & IPv6 EUI-64 →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
