import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'wasm-labyrinth',
  node: 'ast',
  entryLabel: 'Automaton',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'MBA Expression Deobfuscation', 360);
  const eqs = ctx.data.equations || [];
  document.getElementById('mba-eqs').textContent = eqs.map((e) => `${e.id}: ${e.expr}`).join('\n\n');

  document.getElementById('btn-copy-mba').addEventListener('click', () => {
    navigator.clipboard?.writeText(JSON.stringify({ modulus: ctx.data.modulus, equations: eqs }, null, 2));
    showToast({ title: 'COPIED', message: 'Copied 4 MBA equations JSON.', severity: 'info' });
  });

  document.getElementById('ast-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const mbaSolutionHash = document.getElementById('ast-hash').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('ast-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/wasm-labyrinth?node=ast', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { mbaSolutionHash },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Engine Seal');
      if (res.mbaSolutionHash) ctx.setNote('MBA HASH', res.mbaSolutionHash);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Runtime Engine Seal →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
