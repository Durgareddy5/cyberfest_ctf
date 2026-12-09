import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'silicon-bus',
  node: 'ingress',
  entryLabel: 'Logic Analyzer',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Logic Analyzer Bus Capture', 360);

  const rawStr = atob(ctx.data.samplesB64 || '');
  const samples = new Uint8Array(rawStr.length);
  for (let i = 0; i < rawStr.length; i++) samples[i] = rawStr.charCodeAt(i);

  const MW = Number(ctx.data.matrixWidth || 28);
  const MH = Number(ctx.data.matrixHeight || 7);

  const scopeCv = document.getElementById('la-scope-canvas');
  const sg = scopeCv.getContext('2d');
  const matCv = document.getElementById('la-matrix-canvas');
  const mg = matCv.getContext('2d');

  const panSlider = document.getElementById('la-pan');
  const slipSlider = document.getElementById('la-slip');
  const valSlip = document.getElementById('val-slip');
  const hudSamples = document.getElementById('hud-samples');
  const hudTicks = document.getElementById('hud-ticks');

  hudSamples.textContent = String(samples.length);

  let clkEdge = 'rising';
  let csPolarity = 'low';
  let laneOrder = 'd1d0';
  let slip = 0;

  function wireSeg(groupId, onChange) {
    document.querySelectorAll(`#${groupId} .sb-seg-btn`).forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll(`#${groupId} .sb-seg-btn`).forEach((b) => b.classList.remove('is-active'));
        btn.classList.add('is-active');
        onChange(btn.dataset.val);
        soundFX.click?.();
        renderAll();
      });
    });
  }

  wireSeg('grp-edge', (v) => { clkEdge = v; });
  wireSeg('grp-cs', (v) => { csPolarity = v; });
  wireSeg('grp-lane', (v) => { laneOrder = v; });

  slipSlider.addEventListener('input', () => {
    slip = Number(slipSlider.value);
    valSlip.textContent = String(slip);
    renderAll();
  });
  panSlider.addEventListener('input', renderAll);

  function decodeSamples() {
    const activeCsVal = csPolarity === 'high' ? 1 : 0;
    const triggerIndices = [];
    const bits = [];

    for (let i = 1; i < samples.length; i++) {
      const prevClk = samples[i - 1] & 1;
      const curClk = samples[i] & 1;
      const isEdge = clkEdge === 'rising' ? (prevClk === 0 && curClk === 1) : (prevClk === 1 && curClk === 0);
      if (!isEdge) continue;

      const cs = (samples[i] >>> 1) & 1;
      if (cs !== activeCsVal) continue;

      triggerIndices.push(i);
      const d0 = (samples[i] >>> 2) & 1;
      const d1 = (samples[i] >>> 3) & 1;
      if (laneOrder === 'd1d0') {
        bits.push(d1, d0);
      } else {
        bits.push(d0, d1);
      }
    }

    return { triggerIndices, bits };
  }

  function renderAll() {
    const { triggerIndices, bits } = decodeSamples();
    hudTicks.textContent = String(triggerIndices.length);

    // 1. Render 4-channel Logic Analyzer Scope
    const W = scopeCv.width;
    const H = scopeCv.height;
    sg.fillStyle = '#030508';
    sg.fillRect(0, 0, W, H);

    const viewLen = 96; // visible samples
    const maxStart = Math.max(0, samples.length - viewLen);
    const startIdx = Math.floor((Number(panSlider.value) / 100) * maxStart);
    const leftPad = 56;
    const plotW = W - leftPad - 10;
    const dx = plotW / viewLen;

    const channels = [
      { name: 'CLK', bit: 0, color: '#86BECE' },
      { name: 'CS',  bit: 1, color: '#F0B45A' },
      { name: 'D1',  bit: 3, color: '#5CE1B8' },
      { name: 'D0',  bit: 2, color: '#c4a7ff' },
    ];
    const rowH = H / 4;

    // Trigger strobe lines
    const trigSet = new Set(triggerIndices);
    for (let k = 0; k < viewLen; k++) {
      if (trigSet.has(startIdx + k)) {
        const x = leftPad + k * dx;
        sg.strokeStyle = 'rgba(240, 180, 90, 0.22)';
        sg.lineWidth = 1;
        sg.beginPath();
        sg.moveTo(x, 0);
        sg.lineTo(x, H);
        sg.stroke();
      }
    }

    channels.forEach((ch, ci) => {
      const yTop = ci * rowH + 12;
      const yBot = (ci + 1) * rowH - 10;
      sg.fillStyle = ch.color;
      sg.font = '600 11px "IBM Plex Mono", monospace';
      sg.textAlign = 'right';
      sg.fillText(ch.name, leftPad - 10, (yTop + yBot) * 0.5 + 4);

      sg.strokeStyle = ch.color;
      sg.lineWidth = 1.8;
      sg.beginPath();
      for (let k = 0; k < viewLen && startIdx + k < samples.length; k++) {
        const v = (samples[startIdx + k] >>> ch.bit) & 1;
        const x0 = leftPad + k * dx;
        const x1 = leftPad + (k + 1) * dx;
        const y = v ? yTop : yBot;
        if (k === 0) sg.moveTo(x0, y);
        else sg.lineTo(x0, y);
        sg.lineTo(x1, y);
      }
      sg.stroke();
    });

    // 2. Render 28x7 Diagnostic LED Matrix
    const MWp = matCv.width;
    const MHp = matCv.height;
    mg.fillStyle = '#040609';
    mg.fillRect(0, 0, MWp, MHp);

    const padX = 14;
    const padY = 12;
    const cellW = (MWp - padX * 2) / MW;
    const cellH = (MHp - padY * 2) / MH;
    const bitStart = slip * 2;

    for (let r = 0; r < MH; r++) {
      for (let c = 0; c < MW; c++) {
        const idx = bitStart + r * MW + c;
        const on = idx < bits.length && bits[idx] === 1;
        const cx = padX + c * cellW + cellW * 0.5;
        const cy = padY + r * cellH + cellH * 0.5;
        const rad = Math.min(cellW, cellH) * 0.36;

        if (on) {
          mg.fillStyle = 'rgba(240, 180, 90, 0.25)';
          mg.beginPath(); mg.arc(cx, cy, rad * 1.65, 0, Math.PI * 2); mg.fill();
          mg.fillStyle = '#ffd27d';
        } else {
          mg.fillStyle = '#121720';
        }
        mg.beginPath();
        mg.arc(cx, cy, rad, 0, Math.PI * 2);
        mg.fill();
      }
    }
  }

  renderAll();

  document.getElementById('ingress-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const code = document.getElementById('bus-code-in').value.trim().toUpperCase();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('ingress-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/silicon-bus?node=ingress', {
        method: 'POST',
        body: { code },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Gate Breadboard');
      if (res.busCode) ctx.setNote('BUS CAPTURE', res.busCode);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Silicon Gate Breadboard →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
