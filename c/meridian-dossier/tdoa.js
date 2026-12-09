import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
  escapeHtml,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'meridian-dossier',
  node: 'tdoa',
  entryLabel: 'RDF Chart',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'RF TDOA Multilateration', 360);

  const towers = ctx.data.towers || [];
  document.getElementById('tdoa-tbody').innerHTML = towers
    .map(
      (t) => `
        <tr>
          <td class="ice">${escapeHtml(t.id)}</td>
          <td>${escapeHtml(String(t.x_km))}</td>
          <td>${escapeHtml(String(t.y_km))}</td>
          <td class="mint">${escapeHtml(String(t.arrival_us))}</td>
        </tr>
      `
    )
    .join('');

  document.getElementById('btn-copy-tdoa').addEventListener('click', () => {
    navigator.clipboard?.writeText(
      JSON.stringify({ speedOfLightKmPerUs: ctx.data.speedOfLightKmPerUs, towers }, null, 2)
    );
    showToast({ title: 'COPIED', message: 'Copied 5 TDOA receiver timestamps JSON.', severity: 'info' });
  });

  document.getElementById('tdoa-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const rogueTower = document.getElementById('tdoa-rogue').value;
    const emX = Number(document.getElementById('tdoa-x').value);
    const emY = Number(document.getElementById('tdoa-y').value);
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('tdoa-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/meridian-dossier?node=tdoa', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { rogueTower, emX, emY },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Entity Pivot');
      if (res.rogueTower) ctx.setNote('ROGUE TOWER', res.rogueTower);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter CT-Log & WHOIS Pivot →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
