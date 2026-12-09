import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
  escapeHtml,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'prism-gateway',
  node: 'edge',
  entryLabel: 'Edge Pipeline',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Canonical Edge Signature', 360);
  document.getElementById('edge-formula').textContent = ctx.data.edgeFormula || '';

  document.getElementById('edge-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const edgeSig = document.getElementById('edge-sig').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('edge-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/prism-gateway?node=edge', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { edgeSig },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }

      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      soundFX.flagCorrect();
      triggerFlagBurst(btn, true);
      document.getElementById('direct-flag-input').value = res.flag;

      document.getElementById('flag-reveal-mount').innerHTML = `
        <div class="flag-reveal-box">
          <div class="font-mono gold" style="font-size:0.78rem;letter-spacing:0.18em">UNIQUE TEAM-BOUND FLAG</div>
          <div class="flag-reveal-code">${escapeHtml(res.flag)}</div>
          <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
            <button type="button" id="btn-instant-submit" class="cf-btn cf-ice-btn">Submit Flag Now →</button>
            <button type="button" id="btn-copy-flag" class="cf-btn cf-solid">Copy Flag</button>
          </div>
        </div>
      `;

      document.getElementById('btn-copy-flag').addEventListener('click', () => {
        navigator.clipboard?.writeText(res.flag);
        showToast({ title: 'COPIED', message: res.flag, severity: 'info' });
      });
      document.getElementById('btn-instant-submit').addEventListener('click', (e2) => {
        ctx.submitFlag(res.flag, e2.currentTarget);
      });
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
