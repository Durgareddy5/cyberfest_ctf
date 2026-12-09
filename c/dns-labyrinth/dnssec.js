import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
  escapeHtml,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'dns-labyrinth',
  node: 'dnssec',
  entryLabel: 'CIDR LPM',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'RFC 4034 DNSSEC Validation', 360);
  document.getElementById('ds-owner').textContent = ctx.data.ownerName || '--';
  document.getElementById('ds-hint').textContent = ctx.data.publishedDsHintPrefix || '--';

  const rrset = ctx.data.rrset || [];
  document.getElementById('dnssec-tbody').innerHTML = rrset
    .map(
      (k) => `
        <tr>
          <td class="${k.flags === 257 ? 'ice' : 'muted'}">${escapeHtml(String(k.flags))}</td>
          <td>${escapeHtml(String(k.protocol))}</td>
          <td>${escapeHtml(String(k.algorithm))}</td>
          <td style="font-size:0.68rem">${escapeHtml(k.publicKeyBase64)}</td>
        </tr>
      `
    )
    .join('');

  document.getElementById('btn-copy-rrset').addEventListener('click', () => {
    navigator.clipboard?.writeText(
      JSON.stringify(
        {
          ownerName: ctx.data.ownerName,
          publishedDsHintPrefix: ctx.data.publishedDsHintPrefix,
          rrset,
        },
        null,
        2
      )
    );
    showToast({ title: 'COPIED', message: 'Copied DNSKEY RRset JSON.', severity: 'info' });
  });

  document.getElementById('dnssec-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const keyTag = Number(document.getElementById('ds-keytag').value);
    const dsDigestPrefix = document.getElementById('ds-digest').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('dnssec-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/dns-labyrinth?node=dnssec', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { keyTag, dsDigestPrefix },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Trust Anchor');
      if (res.keyTag !== undefined) ctx.setNote('DNSSEC KEYTAG', String(res.keyTag));
      if (res.dsDigestPrefix) ctx.setNote('DS DIGEST', res.dsDigestPrefix);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Root Resolver Trust Anchor →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
