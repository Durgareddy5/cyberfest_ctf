import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'elliptic-oracle',
  node: 'ecdsa',
  entryLabel: 'Hill GF(29)',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'secp256k1 Affine-Nonce ECDSA', 360);
  document.getElementById('ecdsa-rel').textContent = ctx.data.nonceRelation || '';

  const payload = {
    curve: ctx.data.curve,
    pubKey: ctx.data.pubKey,
    nonceRelation: ctx.data.nonceRelation,
    signatures: ctx.data.signatures,
  };
  document.getElementById('ecdsa-dump').textContent = JSON.stringify(payload, null, 2);

  document.getElementById('btn-copy-ecdsa').addEventListener('click', () => {
    navigator.clipboard?.writeText(JSON.stringify(payload, null, 2));
    showToast({ title: 'COPIED', message: 'Copied secp256k1 signatures JSON.', severity: 'info' });
  });

  document.getElementById('btn-dl-ecdsa').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    try {
      const blob = await ctx.missionFetch(ctx.data.downloadUrl, {
        passToken: ctx.passToken,
        binary: true,
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'ecdsa_sigs.json';
      a.click();
    } catch (err) {
      showToast({ title: 'DOWNLOAD ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('ecdsa-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const privKeyHex = document.getElementById('ecdsa-priv').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('ecdsa-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/elliptic-oracle?node=ecdsa', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { privKeyHex },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Dual RSA');
      if (res.privKeyPrefix) ctx.setNote('ECDSA PRIV[:16]', res.privKeyPrefix);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Dual RSA Cryptanalysis →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
