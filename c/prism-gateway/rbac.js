import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'prism-gateway',
  node: 'rbac',
  entryLabel: 'Edge Pipeline',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Zero-Trust Policy Audit', 360);

  document.getElementById('btn-dl-policy').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Exporting policy_bundle.json...';
    try {
      const blob = await ctx.missionFetch(ctx.data.downloadUrl, {
        passToken: ctx.passToken,
        binary: true,
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'policy_bundle.json';
      a.click();
    } catch (err) {
      showToast({ title: 'DOWNLOAD ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
      btn.textContent = '⬇ Download policy_bundle.json';
    }
  });

  document.getElementById('rbac-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const allowedPrincipals = document.getElementById('rbac-principals').value.trim();
    const policyAuditHash = document.getElementById('rbac-hash').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('rbac-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/prism-gateway?node=rbac', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { allowedPrincipals, policyAuditHash },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'CSP Nonce');
      if (res.policyAuditHash) ctx.setNote('POLICY HASH', res.policyAuditHash);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter CSP Nonce State Recovery →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
