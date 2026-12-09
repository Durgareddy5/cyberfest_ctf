import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
  escapeHtml,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'chronos-foundry',
  node: 'sbox',
  entryLabel: 'Wafer Reticle',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Galois S-Box Co-Processor', 360);

  const samples = ctx.data.samples || [];
  const evalPoints = ctx.data.evalPoints || [];
  const hex2 = (n) => Number(n).toString(16).padStart(2, '0');

  document.getElementById('gf-eval-points').textContent = evalPoints
    .map((x) => `0x${hex2(x)}`)
    .join(', ');

  document.getElementById('gf-samples-grid').innerHTML = samples
    .map(
      (s) => `
        <div class="gf-cell">
          <span class="muted">#${escapeHtml(String(s.index).padStart(2, '0'))}</span>
          <span>x=<span class="ice">0x${hex2(s.x)}</span></span>
          <span>y=<span class="mint">0x${hex2(s.y)}</span></span>
        </div>
      `
    )
    .join('');

  document.getElementById('btn-copy-gf').addEventListener('click', () => {
    const payload = JSON.stringify(
      {
        degree: ctx.data.degree || 6,
        faultCount: ctx.data.faultCount || 4,
        evalPoints,
        samples,
      },
      null,
      2
    );
    navigator.clipboard?.writeText(payload);
    showToast({ title: 'COPIED', message: 'Copied 24 GF(2^8) samples & eval points JSON.', severity: 'info' });
  });

  document.getElementById('sbox-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const polyHex = document.getElementById('sbox-poly').value.trim();
    const polyDigest = document.getElementById('sbox-digest').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('sbox-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/chronos-foundry?node=sbox', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { polyHex, polyDigest },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Die Vault');
      if (res.polyHex) ctx.setNote('GF POLY', `0x${res.polyHex}`);
      if (res.polyDigest) ctx.setNote('POLY DIGEST', res.polyDigest);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Silicon Die Attestation →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
