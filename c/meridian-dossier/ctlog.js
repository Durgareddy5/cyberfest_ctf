import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'meridian-dossier',
  node: 'ctlog',
  entryLabel: 'RDF Chart',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'CT-Log & WHOIS Entity Pivot', 360);

  document.getElementById('btn-dl-corpus').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Exporting intel_corpus.json...';
    try {
      const blob = await ctx.missionFetch(ctx.data.downloadUrl, {
        passToken: ctx.passToken,
        binary: true,
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'intel_corpus.json';
      a.click();
    } catch (err) {
      showToast({ title: 'DOWNLOAD ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
      btn.textContent = '⬇ Download intel_corpus.json';
    }
  });

  document.getElementById('ctlog-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const originIp = document.getElementById('ct-ip').value.trim();
    const originAsn = document.getElementById('ct-asn').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('ctlog-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/meridian-dossier?node=ctlog', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { originIp, originAsn },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'AIS Stream');
      if (res.originIp) ctx.setNote('ORIGIN IP', res.originIp);
      if (res.originAsn) ctx.setNote('ORIGIN ASN', String(res.originAsn));
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Maritime AIS Bitstream →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
