import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'wasm-labyrinth',
  node: 'automaton',
  entryLabel: 'Automaton',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Weighted DFA License Verifier', 360);
  document.getElementById('dfa-states').textContent = `${ctx.data.startState || 'S00'} → ${ctx.data.acceptState || 'S41'}`;
  document.getElementById('dfa-weight').textContent = String(ctx.data.targetWeight ?? '--');

  document.getElementById('btn-dl-dfa').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Exporting license_dfa.json...';
    try {
      const blob = await ctx.missionFetch(ctx.data.downloadUrl, {
        passToken: ctx.passToken,
        binary: true,
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'license_dfa.json';
      a.click();
    } catch (err) {
      showToast({ title: 'DOWNLOAD ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
      btn.textContent = '⬇ Download license_dfa.json';
    }
  });

  document.getElementById('dfa-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const licenseKey = document.getElementById('dfa-key').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('dfa-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/wasm-labyrinth?node=automaton', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { licenseKey },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'WASM Binary');
      if (res.licenseKey) ctx.setNote('LICENSE KEY', res.licenseKey);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter WebAssembly Binary Verifier →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
