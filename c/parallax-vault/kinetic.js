import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'parallax-vault',
  node: 'kinetic',
  entryLabel: 'Starfield',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Kinetic Strobe Field', 360);

  const W = Number(ctx.data.width || 104);
  const H = Number(ctx.data.height || 40);
  const seedHex = String(ctx.data.seedHex || '00000000');
  const maskedB64 = String(ctx.data.maskedBitsB64 || '');

  // Decode opaque packed mask
  const rawStr = atob(maskedB64);
  const packed = new Uint8Array(rawStr.length);
  let lcg = parseInt(seedHex.slice(0, 8), 16) >>> 0;
  for (let i = 0; i < rawStr.length; i++) {
    lcg = (Math.imul(lcg, 1664525) + 1013904223) >>> 0;
    packed[i] = rawStr.charCodeAt(i) ^ ((lcg >>> 24) & 0xff);
  }

  const maskGrid = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    maskGrid[i] = (packed[i >> 3] >>> (7 - (i & 7))) & 1;
  }

  // Two statistically identical i.i.d. Bernoulli(0.5) white-noise textures
  const bgNoise = new Uint8Array(W * H);
  const fgNoise = new Uint8Array(W * H);

  function reseedNoise() {
    const rand = new Uint8Array(W * H * 2);
    crypto.getRandomValues(rand);
    for (let i = 0; i < W * H; i++) {
      bgNoise[i] = rand[i] & 1;
      fgNoise[i] = rand[W * H + i] & 1;
    }
  }
  reseedNoise();

  const canvas = document.getElementById('kinetic-canvas');
  const SCALE = 6;
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  const g = canvas.getContext('2d');
  const imgData = g.createImageData(canvas.width, canvas.height);
  const pixels = imgData.data;

  const driftSlider = document.getElementById('drift-speed');
  const hudDrift = document.getElementById('hud-drift');
  const hudState = document.getElementById('hud-state');
  const hudFps = document.getElementById('hud-fps');
  const btnFreeze = document.getElementById('btn-freeze');

  let paused = false;
  let axis = 'h';
  let phase = 0;
  let frameCount = 0;
  let lastFpsAt = performance.now();

  document.getElementById('btn-reseed').addEventListener('click', reseedNoise);
  btnFreeze.addEventListener('click', () => {
    paused = !paused;
    btnFreeze.textContent = paused ? 'Resume Strobe' : 'Freeze Frame';
    hudState.textContent = paused ? 'FROZEN (STATIC)' : 'RUNNING';
    hudState.className = paused ? 'amber' : 'mint';
  });

  document.querySelectorAll('#drift-axis-group .pv-seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      axis = btn.dataset.axis || 'h';
      document.querySelectorAll('#drift-axis-group .pv-seg-btn').forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
    });
  });

  function drawNoiseFrame(now) {
    frameCount++;
    if (now - lastFpsAt >= 500) {
      const fps = Math.round((frameCount * 1000) / (now - lastFpsAt));
      hudFps.textContent = `${fps} FPS`;
      frameCount = 0;
      lastFpsAt = now;
    }

    const speed = Number(driftSlider.value) / 75; // 0 .. 1.33 grid cells/frame
    hudDrift.textContent = `${speed.toFixed(2)} c/f`;

    if (!paused) {
      phase += speed;
    }

    const shift = Math.floor(phase);
    const bgDx = axis === 'v' ? 0 : ((-shift % W) + W) % W;
    const bgDy = axis === 'h' ? 0 : ((-shift % H) + H) % H;
    const fgDx = axis === 'v' ? 0 : ((shift % W) + W) % W;
    const fgDy = axis === 'h' ? 0 : ((shift % H) + H) % H;

    const cw = canvas.width;
    for (let y = 0; y < H; y++) {
      const bY = (y + bgDy) % H;
      const fY = (y + fgDy) % H;
      const rowOff = y * W;
      for (let x = 0; x < W; x++) {
        const isFg = maskGrid[rowOff + x] === 1;
        const bit = isFg
          ? fgNoise[fY * W + ((x + fgDx) % W)]
          : bgNoise[bY * W + ((x + bgDx) % W)];

        const r = bit ? 146 : 7;
        const gr = bit ? 210 : 10;
        const b = bit ? 228 : 15;

        const baseY = y * SCALE;
        const baseX = x * SCALE;
        for (let sy = 0; sy < SCALE; sy++) {
          let p = ((baseY + sy) * cw + baseX) * 4;
          for (let sx = 0; sx < SCALE; sx++) {
            pixels[p] = r;
            pixels[p + 1] = gr;
            pixels[p + 2] = b;
            pixels[p + 3] = 255;
            p += 4;
          }
        }
      }
    }

    g.putImageData(imgData, 0, 0);
    requestAnimationFrame(drawNoiseFrame);
  }

  requestAnimationFrame(drawNoiseFrame);

  document.getElementById('kinetic-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const code = document.getElementById('kinetic-code-in').value.trim().toUpperCase();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('kinetic-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/parallax-vault?node=kinetic', {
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
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Optics Bench');
      if (res.kineticCode) ctx.setNote('KINETIC CODE', res.kineticCode);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Dual-Beam Optics Bench →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
