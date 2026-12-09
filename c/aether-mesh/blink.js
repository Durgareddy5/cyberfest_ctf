import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  scrambleText,
} from '/c/_shared/mission-core.js';

function unpackB64(b64, bitCount) {
  const bin = atob(b64 || '');
  const grid = new Uint8Array(bitCount);
  for (let i = 0; i < bitCount; i++) {
    grid[i] = (bin.charCodeAt(i >> 3) >>> (7 - (i & 7))) & 1;
  }
  return grid;
}

const ctx = await createMissionContext({
  slug: 'aether-mesh',
  node: 'blink',
  entryLabel: '16-QAM Lock',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Dual-Frame Blink Comparator', 360);

  const W = Number(ctx.data.width || 104);
  const H = Number(ctx.data.height || 40);
  const frameA = unpackB64(ctx.data.frameAB64, W * H);
  const frameB = unpackB64(ctx.data.frameBB64, W * H);

  const canvas = document.getElementById('blink-canvas');
  const SCALE = 6;
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  const g = canvas.getContext('2d');
  const img = g.createImageData(canvas.width, canvas.height);
  const px = img.data;

  const slX = document.getElementById('sl-bx');
  const slY = document.getElementById('sl-by');
  const slHz = document.getElementById('sl-bhz');
  const valX = document.getElementById('val-bx');
  const valY = document.getElementById('val-by');
  const valHz = document.getElementById('val-bhz');
  const hudOff = document.getElementById('hud-blink-off');
  const hudMode = document.getElementById('hud-blink-mode');

  let mode = 'blink';
  let dx = 0;
  let dy = 0;

  document.querySelectorAll('#blink-mode-grp .am-seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      mode = btn.dataset.mode || 'blink';
      document.querySelectorAll('#blink-mode-grp .am-seg-btn').forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      hudMode.textContent = mode === 'blink' ? 'BLINK A↔B' : mode === 'diff' ? 'DIFF A⊕B' : 'FRAME A';
      soundFX.click?.();
    });
  });

  function syncSliders() {
    slX.value = String(dx);
    slY.value = String(dy);
    valX.textContent = String(dx);
    valY.textContent = String(dy);
    hudOff.textContent = `(${dx}, ${dy})`;
  }

  slX.addEventListener('input', () => { dx = Number(slX.value); syncSliders(); });
  slY.addEventListener('input', () => { dy = Number(slY.value); syncSliders(); });
  slHz.addEventListener('input', () => { valHz.textContent = slHz.value; });

  window.addEventListener('keydown', (e) => {
    if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); dx = Math.max(-8, dx - 1); syncSliders(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); dx = Math.min(8, dx + 1); syncSliders(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); dy = Math.max(-6, dy - 1); syncSliders(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); dy = Math.min(6, dy + 1); syncSliders(); }
  });

  function renderFrame(now) {
    const hz = Number(slHz.value);
    const showB = mode === 'blink' && Math.floor((now / 1000) * hz * 2) % 2 === 1;
    const cw = canvas.width;

    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const aBit = frameA[y * W + x];
        const bx = x - dx;
        const by = y - dy;
        const inB = bx >= 0 && bx < W && by >= 0 && by < H;
        const bBit = inB ? frameB[by * W + bx] : 0;

        let lit = 0;
        if (mode === 'a') lit = aBit;
        else if (mode === 'diff') lit = inB ? (aBit ^ bBit) : 0;
        else lit = showB ? bBit : aBit;

        const r = lit ? (mode === 'diff' ? 92 : 168) : 6;
        const gr = lit ? (mode === 'diff' ? 225 : 220) : 9;
        const b = lit ? (mode === 'diff' ? 184 : 235) : 14;

        const baseY = y * SCALE;
        const baseX = x * SCALE;
        for (let sy = 0; sy < SCALE; sy++) {
          let p = ((baseY + sy) * cw + baseX) * 4;
          for (let sx = 0; sx < SCALE; sx++) {
            px[p] = r;
            px[p + 1] = gr;
            px[p + 2] = b;
            px[p + 3] = 255;
            p += 4;
          }
        }
      }
    }
    g.putImageData(img, 0, 0);
    requestAnimationFrame(renderFrame);
  }
  requestAnimationFrame(renderFrame);

  document.getElementById('blink-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const code = document.getElementById('blink-code-in').value.trim().toUpperCase();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('blink-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/aether-mesh?node=blink', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { code },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Wire Tunnel');
      if (res.blinkCode) ctx.setNote('BLINK DELTA', res.blinkCode);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Unmarked Wire Tunnel Port →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
