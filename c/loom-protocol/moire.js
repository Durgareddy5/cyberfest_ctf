import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'loom-protocol',
  node: 'moire',
  entryLabel: 'Switchboard',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Barrier-Grid Scanimation Plate', 360);

  const W = Number(ctx.data.width || 232);
  const H = Number(ctx.data.height || 36);
  const bin = atob(ctx.data.bitsB64 || '');
  const grid = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    grid[i] = (bin.charCodeAt(i >> 3) >>> (7 - (i & 7))) & 1;
  }

  const canvas = document.getElementById('moire-canvas');
  const stage = document.getElementById('moire-stage');
  const g = canvas.getContext('2d');
  const slPitch = document.getElementById('moire-pitch');
  const slPhase = document.getElementById('moire-phase');
  const hudPitch = document.getElementById('hud-pitch');
  const hudPhase = document.getElementById('hud-phase');
  const hudGrating = document.getElementById('hud-grating');
  const btnToggle = document.getElementById('btn-toggle-grating');

  let gratingOn = true;

  function renderMoire() {
    const pitch = Number(slPitch.value);
    const phase = Number(slPhase.value) % pitch;
    slPhase.max = String(pitch - 1);
    slPhase.value = String(phase);

    hudPitch.textContent = `${pitch} px`;
    hudPhase.textContent = `${phase} px`;
    hudGrating.textContent = gratingOn ? 'ENGAGED' : 'LIFTED (RAW)';
    hudGrating.className = gratingOn ? 'mint' : 'amber';
    btnToggle.textContent = gratingOn ? 'Lift Grating' : 'Engage Grating';

    const CW = canvas.width;
    const CH = canvas.height;
    const cellW = CW / W;
    const cellH = CH / H;

    g.fillStyle = '#040609';
    g.fillRect(0, 0, CW, CH);

    // Draw underlying interlaced barcode strips
    for (let y = 0; y < H; y++) {
      const py = y * cellH;
      for (let x = 0; x < W; x++) {
        const isSlit = !gratingOn || (x % pitch === phase);
        if (!isSlit) continue;
        if (grid[y * W + x]) {
          g.fillStyle = gratingOn ? '#9ee2f5' : '#6c99a8';
          // Slightly widen slit visual width when grating is engaged for crisp human legibility
          const drawW = gratingOn ? Math.max(cellW * 1.45, 2.2) : Math.ceil(cellW);
          g.fillRect(x * cellW, py, drawW, Math.ceil(cellH));
        }
      }
    }

    // Draw translucent subtle brass edges on the opaque barrier bars
    if (gratingOn) {
      g.fillStyle = 'rgba(2, 3, 5, 0.92)';
      for (let x = 0; x < W; x++) {
        if (x % pitch !== phase) {
          g.fillRect(x * cellW, 0, Math.ceil(cellW), CH);
        }
      }
    }
  }

  renderMoire();

  slPitch.addEventListener('input', renderMoire);
  slPhase.addEventListener('input', renderMoire);
  btnToggle.addEventListener('click', () => {
    gratingOn = !gratingOn;
    renderMoire();
  });

  // Allow direct horizontal drag across canvas to slide slit phase
  let dragging = false;
  let dragX = 0;
  let basePhase = 0;
  stage.addEventListener('pointerdown', (e) => {
    dragging = true;
    dragX = e.clientX;
    basePhase = Number(slPhase.value);
    stage.setPointerCapture?.(e.pointerId);
  });
  stage.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const pitch = Number(slPitch.value);
    const delta = Math.round((e.clientX - dragX) / 22);
    const next = ((basePhase + delta) % pitch + pitch) % pitch;
    if (next !== Number(slPhase.value)) {
      slPhase.value = String(next);
      renderMoire();
    }
  });
  const stopDrag = () => { dragging = false; };
  stage.addEventListener('pointerup', stopDrag);
  stage.addEventListener('pointercancel', stopDrag);

  document.getElementById('moire-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const code = document.getElementById('moire-code-in').value.trim().toUpperCase();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('moire-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/loom-protocol?node=moire', {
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
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Policy Sandbox');
      if (res.slitCode) ctx.setNote('MOIRE CODE', res.slitCode);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Zero-Trust Edge Policy Sandbox →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
