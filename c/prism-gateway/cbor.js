import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'prism-gateway',
  node: 'cbor',
  entryLabel: 'Edge Pipeline',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'WebAuthn CBOR Attestation', 360);

  document.getElementById('btn-dl-cbor').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Exporting webauthn_attest.cbor...';
    try {
      const blob = await ctx.missionFetch(ctx.data.downloadUrl, {
        passToken: ctx.passToken,
        binary: true,
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'webauthn_attest.cbor';
      a.click();
    } catch (err) {
      showToast({ title: 'DOWNLOAD ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
      btn.textContent = '⬇ Download webauthn_attest.cbor';
    }
  });

  document.getElementById('cbor-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const credIdHex = document.getElementById('cbor-cred').value.trim();
    const coseXPrefix = document.getElementById('cbor-x').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('cbor-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/prism-gateway?node=cbor', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { credIdHex, coseXPrefix },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Policy Audit');
      if (res.credIdHex) ctx.setNote('CRED ID', res.credIdHex);
      if (res.coseXPrefix) ctx.setNote('COSE X PREFIX', res.coseXPrefix);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Zero-Trust Policy Audit →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
