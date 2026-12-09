import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'enigma-forge',
  node: 'polarizer',
  entryLabel: 'Cipher Disk',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Malus Optical Polarizer', 360);

  const W = Number(ctx.data.width || 96);
  const H = Number(ctx.data.height || 36);
  const raw = atob(ctx.data.anglesB64 || '');
  const angles = new Uint8Array(W * H);
  for (let i = 0; i < angles.length; i++) angles[i] = raw.charCodeAt(i);

  const canvas = document.getElementById('polar-canvas');
  const SCALE = 6;
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  const g = canvas.getContext('2d');
  const img = g.createImageData(canvas.width, canvas.height);
  const px = img.data;

  const slTheta = document.getElementById('sl-theta');
  const hudTheta = document.getElementById('hud-theta');
  const hudState = document.getElementById('hud-pol-state');
  const btnToggle = document.getElementById('btn-pol-toggle');

  let thetaDeg = Number(ctx.data.initWheelDeg ?? 45) % 180;
  let analyzerOn = true;
  slTheta.value = String(thetaDeg);

  function renderPlate() {
    hudTheta.textContent = `${thetaDeg}°`;
    hudState.textContent = analyzerOn ? 'ENGAGED (MALUS)' : 'REMOVED (UNPOLARIZED)';
    hudState.className = analyzerOn ? 'mint' : 'amber';
    btnToggle.textContent = analyzerOn ? 'Remove Analyzer' : 'Engage Analyzer';

    const cw = canvas.width;
    const radFactor = Math.PI / 180;

    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        let inten = 0.52;
        if (analyzerOn) {
          const c = Math.cos((thetaDeg - angles[y * W + x]) * radFactor);
          inten = c * c; // Malus's Law I = cos^2(theta - alpha)
        }
        const r = Math.round(6 + inten * 188);
        const gr = Math.round(10 + inten * 224);
        const b = Math.round(16 + inten * 238);

        const by = y * SCALE;
        const bx = x * SCALE;
        for (let sy = 0; sy < SCALE; sy++) {
          let p = ((by + sy) * cw + bx) * 4;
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
  }

  renderPlate();

  slTheta.addEventListener('input', () => {
    thetaDeg = Number(slTheta.value) % 180;
    renderPlate();
  });
  btnToggle.addEventListener('click', () => {
    analyzerOn = !analyzerOn;
    renderPlate();
  });

  document.getElementById('polar-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const code = document.getElementById('polar-code-in').value.trim().toUpperCase();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('polar-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/enigma-forge?node=polarizer', {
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
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Steckerbrett');
      if (res.polarCode) ctx.setNote('POLARIZER', res.polarCode);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Steckerbrett Patch Switchboard →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
