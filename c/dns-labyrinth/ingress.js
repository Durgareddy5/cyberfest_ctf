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
  node: 'ingress',
  entryLabel: 'CIDR LPM',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'CIDR Longest-Prefix Match', 360);

  const routes = ctx.data.routes || [];
  const probes = ctx.data.probes || [];
  const hopOptions = ctx.data.hopOptions || [];

  document.getElementById('lpm-routes-tbody').innerHTML = routes
    .map(
      (r) => `
        <tr>
          <td class="ice">${escapeHtml(r.cidr)}</td>
          <td class="mint">${escapeHtml(r.nextHop)}</td>
        </tr>
      `
    )
    .join('');

  const optsHtml = hopOptions
    .map((h) => `<option value="${escapeHtml(h)}">${escapeHtml(h)}</option>`)
    .join('');

  document.getElementById('lpm-probes-list').innerHTML = probes
    .map(
      (ip, idx) => `
        <div class="probe-row">
          <span class="ice">${escapeHtml(ip)}</span>
          <select id="probe-hop-${idx}" class="cf-input mono" style="width:155px;padding:6px 8px">
            ${optsHtml}
          </select>
        </div>
      `
    )
    .join('');

  document.getElementById('btn-copy-lpm').addEventListener('click', () => {
    navigator.clipboard?.writeText(JSON.stringify({ routes, probes }, null, 2));
    showToast({ title: 'COPIED', message: 'Copied CIDR FIB & probe IPs JSON.', severity: 'info' });
  });

  document.getElementById('lpm-verify-btn').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const fb = document.getElementById('node-feedback');
    const nextHops = probes.map((_, idx) => document.getElementById(`probe-hop-${idx}`).value);
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/dns-labyrinth?node=ingress', {
        method: 'POST',
        body: { nextHops },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'DNS Wire');
      if (res.zoneApex) ctx.setNote('ZONE APEX', res.zoneApex);
      if (res.dnsTxMaskHex) ctx.setNote('DNS TX MASK', `0x${res.dnsTxMaskHex}`);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter RFC 1035 DNS Wire Capture →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
