import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
  escapeHtml,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'phantom-mesh',
  node: 'timing',
  entryLabel: 'Crossbar Matrix',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Jitter Timing Channel', 360);

  const tbody = document.getElementById('timing-preview-body');
  tbody.innerHTML = (ctx.data.samplePreview || [])
    .map(
      (r) => `
      <tr>
        <td>${r.seq}</td>
        <td>${escapeHtml(r.ts_us)}</td>
        <td class="ice">${r.vlan}</td>
        <td>${escapeHtml(r.src)}</td>
        <td>${r.len}</td>
      </tr>
    `
    )
    .join('');

  document.getElementById('btn-dl-csv').addEventListener('click', async () => {
    try {
      const blob = await ctx.missionFetch(ctx.data.downloadUrl, {
        passToken: ctx.passToken,
        binary: true,
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'jitter_capture.csv';
      a.click();
    } catch (err) {
      showToast({ title: 'DOWNLOAD ERROR', message: err.message, severity: 'error' });
    }
  });

  document.getElementById('timing-verify-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const answer = document.getElementById('timing-answer').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('timing-verify-btn');
    if (!answer) return;
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/phantom-mesh?node=timing', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { answer },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Backbone PCAP');
      if (res.sessionNonce) ctx.setNote('SESSION NONCE', res.sessionNonce);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Backbone Capture →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
