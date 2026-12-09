import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'elliptic-oracle',
  node: 'dh',
  entryLabel: 'Hill GF(29)',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Pohlig-Hellman Subgroup DLP', 360);

  const payload = {
    pHex: ctx.data.pHex,
    g: ctx.data.g,
    pubAHex: ctx.data.pubAHex,
    pubBHex: ctx.data.pubBHex,
  };
  document.getElementById('dh-dump').textContent = JSON.stringify(payload, null, 2);

  document.getElementById('btn-copy-dh').addEventListener('click', () => {
    navigator.clipboard?.writeText(JSON.stringify(payload, null, 2));
    showToast({ title: 'COPIED', message: 'Copied Diffie-Hellman parameters JSON.', severity: 'info' });
  });

  document.getElementById('btn-dl-dh').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    try {
      const blob = await ctx.missionFetch(ctx.data.downloadUrl, {
        passToken: ctx.passToken,
        binary: true,
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'dh_params.json';
      a.click();
    } catch (err) {
      showToast({ title: 'DOWNLOAD ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('dh-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const dhSecretHash = document.getElementById('dh-hash').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('dh-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/elliptic-oracle?node=dh', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { dhSecretHash },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Shamir Vault');
      if (res.dhSecretHash) ctx.setNote('DH SECRET HASH', res.dhSecretHash);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Byzantine Shamir Threshold →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
