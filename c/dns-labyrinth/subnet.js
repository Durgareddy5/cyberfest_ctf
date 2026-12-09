import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  scrambleText,
  escapeHtml,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'dns-labyrinth',
  node: 'subnet',
  entryLabel: 'CIDR LPM',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'VLSM & IPv6 EUI-64', 360);
  document.getElementById('sub-parent').textContent = ctx.data.parentCidr || '--';
  document.getElementById('sub-mac').textContent = ctx.data.macAddress || '--';

  const reqs = ctx.data.requirements || [];
  document.getElementById('sub-reqs-tbody').innerHTML = reqs
    .map(
      (r) => `
        <tr>
          <td class="ice">${escapeHtml(r.dept)}</td>
          <td>${escapeHtml(String(r.hosts))} hosts</td>
        </tr>
      `
    )
    .join('');

  document.getElementById('subnet-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const deptDCidr = document.getElementById('sub-cidr').value.trim();
    const eui64Hex = document.getElementById('sub-eui').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('subnet-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/dns-labyrinth?node=subnet', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { deptDCidr, eui64Hex },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'DNSSEC');
      if (res.deptDCidr) ctx.setNote('DEPT-D CIDR', res.deptDCidr);
      if (res.eui64Hex) ctx.setNote('EUI-64 HEX', res.eui64Hex);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter RFC 4034 DNSSEC Validation →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
