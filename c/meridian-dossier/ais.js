import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'meridian-dossier',
  node: 'ais',
  entryLabel: 'RDF Chart',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Maritime AIS Bitstream', 360);
  document.getElementById('ais-count').textContent = String(ctx.data.totalSentences || '--');
  document.getElementById('ais-preview').textContent = (ctx.data.previewLines || []).join('\n');

  document.getElementById('btn-dl-ais').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Downloading maritime_ais.nmea...';
    try {
      const blob = await ctx.missionFetch(ctx.data.downloadUrl, {
        passToken: ctx.passToken,
        binary: true,
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'maritime_ais.nmea';
      a.click();
    } catch (err) {
      showToast({ title: 'DOWNLOAD ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
      btn.textContent = '⬇ Download maritime_ais.nmea';
    }
  });

  document.getElementById('ais-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const voyageCode = document.getElementById('ais-voyage').value.trim();
    const radioHex = document.getElementById('ais-radio').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('ais-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/meridian-dossier?node=ais', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { voyageCode, radioHex },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Dossier Seal');
      if (res.voyageCode) ctx.setNote('VOYAGE CODE', res.voyageCode);
      if (res.radioHex) ctx.setNote('RADIO HEX', res.radioHex);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Intelligence Dossier Seal →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
