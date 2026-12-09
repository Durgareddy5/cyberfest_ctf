import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'meridian-dossier',
  node: 'solar',
  entryLabel: 'RDF Chart',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Solar Shadow Chronolocation', 360);
  const t = ctx.data.telemetry || {};
  document.getElementById('solar-date').textContent = ctx.data.interceptDate || '--';
  document.getElementById('sol-h').textContent = `${t.mastHeightM} m`;
  document.getElementById('sol-l').textContent = `${t.shadowLengthM} m`;
  document.getElementById('sol-dir').textContent = `DUE ${t.shadowDirection || 'NORTH'}`;
  document.getElementById('sol-utc').textContent = `${t.solarNoonUtc} UTC`;
  document.getElementById('sol-dec').textContent = `${t.solarDeclinationDeg}°`;
  document.getElementById('sol-eot').textContent = `${t.equationOfTimeMin} min`;

  document.getElementById('solar-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const lat = Number(document.getElementById('sol-lat').value);
    const lon = Number(document.getElementById('sol-lon').value);
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('solar-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/meridian-dossier?node=solar', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { lat, lon },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'RF TDOA');
      if (res.lat !== undefined && res.lon !== undefined) ctx.setNote('SOLAR FIX', `${res.lat}°N, ${res.lon}°E`);
      if (res.gridCell) ctx.setNote('GRID CELL', res.gridCell);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter RF TDOA Multilateration →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
