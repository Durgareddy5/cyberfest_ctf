import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
  escapeHtml,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'elliptic-oracle',
  node: 'ingress',
  entryLabel: 'Hill GF(29)',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'GF(29) Hill Transducer', 360);

  const alpha = ctx.data.alphabet || 'ABCDEFGHIJKLMNOPQRSTUVWXYZ_.?';
  const pairs = ctx.data.knownPairs || [];
  const targetCt = ctx.data.targetCipher || '';

  document.getElementById('hill-target-ct').textContent = targetCt;
  document.getElementById('hill-pairs').innerHTML = pairs
    .map(
      (p, i) => `
        <div class="hill-card">
          <span class="muted">P${i}: <strong class="ice">${escapeHtml(p.pt)}</strong></span>
          <span class="muted">→</span>
          <span class="muted">C${i}: <strong class="mint">${escapeHtml(p.ct)}</strong></span>
        </div>
      `
    )
    .join('');

  // Interactive 3x3 scratchpad
  const matGrid = document.getElementById('mat3-grid');
  matGrid.innerHTML = Array.from({ length: 9 }, (_, i) => {
    const def = i === 0 || i === 4 || i === 8 ? 1 : 0;
    return `<input type="number" class="cf-input mono mat3-input" id="m3-${i}" min="0" max="28" value="${def}" />`;
  }).join('');

  function updateScratchpad() {
    const m = Array.from({ length: 9 }, (_, i) => ((Number(document.getElementById(`m3-${i}`).value) % 29) + 29) % 29);
    let out = '';
    for (let b = 0; b < targetCt.length; b += 3) {
      const v = [0, 1, 2].map((k) => alpha.indexOf(targetCt[b + k]));
      for (let r = 0; r < 3; r++) {
        const val = (m[r * 3] * v[0] + m[r * 3 + 1] * v[1] + m[r * 3 + 2] * v[2]) % 29;
        out += alpha[val] || '?';
      }
    }
    document.getElementById('mat3-preview').textContent = out;
  }

  for (let i = 0; i < 9; i++) {
    document.getElementById(`m3-${i}`).addEventListener('input', updateScratchpad);
  }
  updateScratchpad();

  document.getElementById('btn-copy-hill').addEventListener('click', () => {
    navigator.clipboard?.writeText(
      JSON.stringify({ alphabet: alpha, modulus: 29, knownPairs: pairs, targetCipher: targetCt }, null, 2)
    );
    showToast({ title: 'COPIED', message: 'Copied GF(29) Hill transducer JSON.', severity: 'info' });
  });

  document.getElementById('hill-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const phrase = document.getElementById('hill-phrase').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('hill-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/elliptic-oracle?node=ingress', {
        method: 'POST',
        body: { phrase },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'ECDSA Nonce');
      if (res.curveTag) ctx.setNote('CURVE TAG', res.curveTag);
      if (res.ecdsaNonceSalt) ctx.setNote('NONCE SALT', `0x${res.ecdsaNonceSalt}`);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter secp256k1 Affine-Nonce ECDSA →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
