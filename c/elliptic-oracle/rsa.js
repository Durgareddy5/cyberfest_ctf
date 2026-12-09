import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'elliptic-oracle',
  node: 'rsa',
  entryLabel: 'Hill GF(29)',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Dual RSA Cryptanalysis', 360);
  document.getElementById('rsa-prefix').textContent = ctx.data.broadcastPrefixHex || '--';

  document.getElementById('btn-dl-rsa').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Exporting rsa_bundle.json...';
    try {
      const blob = await ctx.missionFetch(ctx.data.downloadUrl, {
        passToken: ctx.passToken,
        binary: true,
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'rsa_bundle.json';
      a.click();
    } catch (err) {
      showToast({ title: 'DOWNLOAD ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
      btn.textContent = '⬇ Download rsa_bundle.json';
    }
  });

  document.getElementById('rsa-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const rsaFactorToken = document.getElementById('rsa-factor').value.trim();
    const rsaBroadcastToken = document.getElementById('rsa-broad').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('rsa-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/elliptic-oracle?node=rsa', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { rsaFactorToken, rsaBroadcastToken },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Pohlig-Hellman');
      if (res.rsaFactorToken) ctx.setNote('RSA FACTOR', res.rsaFactorToken);
      if (res.rsaBroadcastToken) ctx.setNote('RSA BROADCAST', res.rsaBroadcastToken);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Pohlig-Hellman Subgroup DLP →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
