import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
  escapeHtml,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'merkle-clock',
  node: 'vm',
  entryLabel: 'Silent Transducer',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Undocumented Codec VM', 360);

  document.getElementById('vm-probe-hex').textContent = ctx.data.probeHex || '';
  const hexBytes = (ctx.data.vmHexPreview || '').match(/.{1,2}/g) || [];
  const lines = [];
  for (let i = 0; i < hexBytes.length; i += 16) {
    lines.push(`${i.toString(16).padStart(4, '0')}:  ${hexBytes.slice(i, i + 16).join(' ')}`);
  }
  document.getElementById('vm-hex-dump').textContent = lines.join('\n');

  const dlWrap = document.getElementById('vm-downloads');
  dlWrap.innerHTML = (ctx.data.downloads || [])
    .map(
      (d, i) =>
        `<button type="button" class="cf-btn cf-btn-sm ${i === 0 ? 'cf-ice-btn' : 'cf-ghost'}" data-dl-url="${escapeHtml(d.url)}" data-dl-name="${escapeHtml(d.name.split(' ')[0])}">⬇ ${escapeHtml(d.name)}</button>`
    )
    .join('');

  dlWrap.querySelectorAll('[data-dl-url]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        const blob = await ctx.missionFetch(btn.dataset.dlUrl, {
          passToken: ctx.passToken,
          binary: true,
        });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = btn.dataset.dlName;
        a.click();
      } catch (err) {
        showToast({ title: 'DOWNLOAD ERROR', message: err.message, severity: 'error' });
      }
    });
  });

  document.getElementById('vm-verify-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const calibrationDigest = document.getElementById('vm-digest').value.trim();
    const crcPoly = document.getElementById('vm-poly').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('vm-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/merkle-clock?node=vm', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { calibrationDigest, crcPoly },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Telemetry Stream');
      ctx.setNote('CRC POLY (R2)', crcPoly);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Telemetry Stream →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
