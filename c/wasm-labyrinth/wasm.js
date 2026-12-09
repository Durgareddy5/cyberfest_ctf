import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'wasm-labyrinth',
  node: 'wasm',
  entryLabel: 'Automaton',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'WebAssembly Binary Verifier', 360);

  let cachedWasmBlob = null;
  let wasmInstance = null;

  async function ensureWasm() {
    if (!cachedWasmBlob) {
      cachedWasmBlob = await ctx.missionFetch(ctx.data.downloadUrl, {
        passToken: ctx.passToken,
        binary: true,
      });
    }
    if (!wasmInstance) {
      const bytes = await cachedWasmBlob.arrayBuffer();
      const { instance } = await WebAssembly.instantiate(bytes);
      wasmInstance = instance;
    }
    return { blob: cachedWasmBlob, instance: wasmInstance };
  }

  document.getElementById('btn-dl-wasm').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Exporting verifier.wasm...';
    try {
      const { blob } = await ensureWasm();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'verifier.wasm';
      a.click();
    } catch (err) {
      showToast({ title: 'DOWNLOAD ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
      btn.textContent = '⬇ Download verifier.wasm';
    }
  });

  document.getElementById('wasm-sandbox-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const outEl = document.getElementById('wasm-sandbox-out');
    const aHex = document.getElementById('wasm-test-a').value.trim().replace(/^0x/i, '');
    const bHex = document.getElementById('wasm-test-b').value.trim().replace(/^0x/i, '');
    try {
      const { instance } = await ensureWasm();
      const a = parseInt(aHex, 16) | 0;
      const b = parseInt(bHex, 16) | 0;
      const ret = instance.exports.verify(a, b);
      soundFX.click?.();
      outEl.style.color = ret === 1 ? 'var(--mint)' : 'var(--ice-bright)';
      outEl.textContent = `verify(0x${(a >>> 0).toString(16).padStart(8, '0')}, 0x${(b >>> 0).toString(16).padStart(8, '0')})  ==>  ${ret} ${ret === 1 ? '[VALID KEY!]' : ''}`;
    } catch (err) {
      outEl.style.color = 'var(--crimson)';
      outEl.textContent = `✕ ${err.message}`;
    }
  });

  document.getElementById('wasm-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const wasmKeyHex = document.getElementById('wasm-key').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('wasm-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/wasm-labyrinth?node=wasm', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { wasmKeyHex },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Huffman');
      if (res.wasmKeyHex) ctx.setNote('WASM KEY', res.wasmKeyHex);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Canonical Huffman Stream →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
