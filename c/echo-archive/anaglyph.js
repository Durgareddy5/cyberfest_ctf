import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  scrambleText,
} from '/c/_shared/mission-core.js';

function unpackBits(b64, len) {
  const bin = atob(b64 || '');
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    const byteIdx = i >>> 3;
    const bitIdx = i & 7;
    if (byteIdx < bin.length) {
      out[i] = (bin.charCodeAt(byteIdx) >>> bitIdx) & 1;
    }
  }
  return out;
}

const ctx = await createMissionContext({
  slug: 'echo-archive',
  node: 'anaglyph',
  entryLabel: 'Bit-Plane Lab',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Chromatic Stereo-Disparity Microscope', 360);

  const W = Number(ctx.data.width || 72);
  const H = Number(ctx.data.height || 32);
  const left = unpackBits(ctx.data.leftBitsB64, W * H);
  const rightRaw = unpackBits(ctx.data.rightBitsB64, W * H);

  const canvas = document.getElementById('stereo-canvas');
  const SCALE = 10;
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  const g = canvas.getContext('2d');

  const slDx = document.getElementById('sl-dx');
  const slDy = document.getElementById('sl-dy');
  const hudComp = document.getElementById('hud-comp');
  const hudDx = document.getElementById('hud-dx');
  const hudDy = document.getElementById('hud-dy');

  const MODE_LABELS = {
    anaglyph: 'ANAGLYPH (CYAN/RED)',
    xor: 'XOR DIFFERENCE',
    left: 'LEFT PLATE ONLY',
    right: 'RIGHT PLATE ONLY',
  };

  let mode = 'anaglyph';
  let dx = 0;
  let dy = 0;

  function renderStereo() {
    hudComp.textContent = MODE_LABELS[mode];
    hudDx.textContent = `${dx >= 0 ? '+' : ''}${dx} px`;
    hudDy.textContent = `${dy >= 0 ? '+' : ''}${dy} px`;

    g.fillStyle = '#030508';
    g.fillRect(0, 0, canvas.width, canvas.height);

    for (let y = 0; y < H; y++) {
      const sy = (((y - dy) % H) + H) % H;
      for (let x = 0; x < W; x++) {
        const sx = (((x - dx) % W) + W) % W;
        const lv = left[y * W + x];
        const rv = rightRaw[sy * W + sx];

        let color = '#04060a';
        if (mode === 'anaglyph') {
          if (lv && rv) color = '#E8F4F8';
          else if (lv) color = '#22D3EE';
          else if (rv) color = '#F43F5E';
        } else if (mode === 'xor') {
          color = (lv ^ rv) ? '#F0F4F8' : '#030508';
        } else if (mode === 'left') {
          color = lv ? '#22D3EE' : '#04060a';
        } else {
          color = rv ? '#F43F5E' : '#04060a';
        }

        g.fillStyle = color;
        g.fillRect(x * SCALE, y * SCALE, SCALE, SCALE);
      }
    }
  }

  document.querySelectorAll('#stereo-mode-grp .ea-seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      mode = btn.dataset.mode;
      document.querySelectorAll('#stereo-mode-grp .ea-seg-btn').forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      soundFX.click?.();
      renderStereo();
    });
  });

  slDx.addEventListener('input', () => {
    dx = Number(slDx.value);
    renderStereo();
  });

  slDy.addEventListener('input', () => {
    dy = Number(slDy.value);
    renderStereo();
  });

  document.getElementById('btn-zero-shift').addEventListener('click', () => {
    dx = 0;
    dy = 0;
    slDx.value = '0';
    slDy.value = '0';
    soundFX.click?.();
    renderStereo();
  });

  renderStereo();

  document.getElementById('anaglyph-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const code = document.getElementById('stereo-code-in').value.trim().toUpperCase();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('anaglyph-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/echo-archive?node=anaglyph', {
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
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Disk Journal');
      if (res.stereoCode) ctx.setNote('STEREO CODE', res.stereoCode);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Inspect Forensic Disk Journal →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
