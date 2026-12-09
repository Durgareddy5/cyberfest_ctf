import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
  escapeHtml,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'elliptic-oracle',
  node: 'shamir',
  entryLabel: 'Hill GF(29)',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Byzantine Shamir Threshold', 360);

  const shares = ctx.data.shares || [];
  document.getElementById('shamir-tbody').innerHTML = shares
    .map(
      (s) => `
        <tr>
          <td class="ice">x = ${escapeHtml(String(s.id))}</td>
          <td class="mint">0x${escapeHtml(s.yHex)}</td>
        </tr>
      `
    )
    .join('');

  document.getElementById('btn-copy-shamir').addEventListener('click', () => {
    navigator.clipboard?.writeText(
      JSON.stringify(
        {
          primeHex: ctx.data.primeHex,
          threshold: ctx.data.threshold,
          cheaterCount: ctx.data.cheaterCount,
          shares,
        },
        null,
        2
      )
    );
    showToast({ title: 'COPIED', message: 'Copied 9 Shamir shares JSON.', severity: 'info' });
  });

  document.getElementById('shamir-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const cheaterIds = document.getElementById('sh-cheaters').value.trim();
    const shamirSecretHex = document.getElementById('sh-secret').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('shamir-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/elliptic-oracle?node=shamir', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { cheaterIds, shamirSecretHex },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Master Oracle');
      if (Array.isArray(res.cheaterIds)) ctx.setNote('CHEATERS', res.cheaterIds.join(','));
      if (res.shamirSecretHex) ctx.setNote('SHAMIR SECRET', res.shamirSecretHex);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Master Oracle Attestation →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
