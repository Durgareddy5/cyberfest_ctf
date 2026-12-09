import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'wasm-labyrinth',
  node: 'huffman',
  entryLabel: 'Automaton',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Canonical Huffman Stream', 360);

  document.getElementById('btn-dl-huf').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Exporting packed_stream.bin...';
    try {
      const blob = await ctx.missionFetch(ctx.data.downloadUrl, {
        passToken: ctx.passToken,
        binary: true,
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'packed_stream.bin';
      a.click();
    } catch (err) {
      showToast({ title: 'DOWNLOAD ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
      btn.textContent = '⬇ Download packed_stream.bin';
    }
  });

  document.getElementById('huf-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const huffmanSecret = document.getElementById('huf-secret').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('huf-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/wasm-labyrinth?node=huffman', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { huffmanSecret },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'MBA AST');
      if (res.huffmanSecret) ctx.setNote('HUFFMAN SECRET', res.huffmanSecret);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter MBA Expression Deobfuscation →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
