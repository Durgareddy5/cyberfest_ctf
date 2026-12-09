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
  node: 'vault',
  entryLabel: 'Silent Transducer',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Consensus Vault', 360);
  document.getElementById('vault-prime').textContent = ctx.data.prime || '';
  document.getElementById('vault-formula').textContent = ctx.data.merkleFormula || '';

  document.getElementById('vault-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const stateVector = [0, 1, 2, 3, 4, 5].map((i) => document.getElementById(`v6-${i}`).value.trim());
    const faultyFrameIds = [
      Number(document.getElementById('f6-0').value),
      Number(document.getElementById('f6-1').value),
    ];
    const merkleRoot = document.getElementById('r6-root').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('vault-submit');

    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/merkle-clock?node=vault', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { stateVector, faultyFrameIds, merkleRoot },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        const d = res.diagnostics
          ? ` [vec:${res.diagnostics.vecOk} faults:${res.diagnostics.faultsOk} merkle:${res.diagnostics.rootOk}]`
          : '';
        fb.textContent = `✕ ${res.message}${d}`;
        return;
      }

      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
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
