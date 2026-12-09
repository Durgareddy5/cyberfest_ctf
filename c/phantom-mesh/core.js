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
  node: 'core',
  entryLabel: 'Crossbar Matrix',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Mesh Core Handshake', 360);
  document.getElementById('core-formula').textContent = ctx.data.handshakeFormula || '';

  document.getElementById('core-verify-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const handshake = document.getElementById('core-handshake').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('core-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/phantom-mesh?node=core', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { handshake },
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
      document.getElementById('btn-instant-submit').addEventListener('click', (ev) => {
        ctx.submitFlag(res.flag, ev.currentTarget);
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
