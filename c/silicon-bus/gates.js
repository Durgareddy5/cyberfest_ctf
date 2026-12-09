import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  scrambleText,
} from '/c/_shared/mission-core.js';

function evalOp(op, a, b) {
  const x = a ? 1 : 0;
  const y = b ? 1 : 0;
  if (op === 'AND') return x & y;
  if (op === 'OR') return x | y;
  if (op === 'XOR') return x ^ y;
  if (op === 'NAND') return (x & y) ^ 1;
  if (op === 'NOR') return (x | y) ^ 1;
  if (op === 'XNOR') return (x ^ y) ^ 1;
  return 0;
}

const ctx = await createMissionContext({
  slug: 'silicon-bus',
  node: 'gates',
  entryLabel: 'Logic Analyzer',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Silicon Gate Breadboard', 360);

  const circuit = ctx.data.circuit;
  let switchBits = 0;

  const canvas = document.getElementById('gates-canvas');
  const g = canvas.getContext('2d');
  const dipBar = document.getElementById('dip-switch-bar');
  const hudSw = document.getElementById('hud-sw-bin');
  const hudOut = document.getElementById('hud-out-bin');
  const statusLabel = document.getElementById('gates-status-label');

  // Fixed clean column coordinates for switches (0..5), Layer-1 gates (6..11), Layer-2 gates (12..15), and LEDs
  const nodePos = [];
  for (let i = 0; i < 6; i++) {
    nodePos.push({ x: 76, y: 50 + i * 62 });
  }
  for (let i = 0; i < 6; i++) {
    nodePos.push({ x: 300, y: 50 + i * 62 });
  }
  for (let i = 0; i < 4; i++) {
    nodePos.push({ x: 545, y: 76 + i * 86 });
  }

  function evaluate() {
    const vals = new Array(6 + circuit.gates.length).fill(0);
    for (let i = 0; i < 6; i++) vals[i] = (switchBits >>> i) & 1;
    for (let i = 0; i < circuit.gates.length; i++) {
      const gt = circuit.gates[i];
      vals[6 + i] = evalOp(gt.op, vals[gt.inA], vals[gt.inB]);
    }
    const outputs = circuit.outputNodes.map((n) => vals[n]);
    return { vals, outputs, allHigh: outputs.every((v) => v === 1) };
  }

  function renderDipBar() {
    dipBar.innerHTML = [0, 1, 2, 3, 4, 5]
      .map((i) => {
        const on = Boolean((switchBits >>> i) & 1);
        return `<button type="button" class="sb-dip-btn ${on ? 'is-on' : ''}" data-sw="${i}">SW${i} = ${on ? '1' : '0'}</button>`;
      })
      .join('');
    dipBar.querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        const i = Number(btn.dataset.sw);
        switchBits ^= 1 << i;
        soundFX.click?.();
        render();
      });
    });
  }

  function drawWire(x1, y1, x2, y2, high, laneOffset) {
    const midX = x1 + (x2 - x1) * 0.44 + laneOffset;
    g.strokeStyle = high ? '#86BECE' : '#26313d';
    g.lineWidth = high ? 2.4 : 1.4;
    g.beginPath();
    g.moveTo(x1, y1);
    g.lineTo(midX, y1);
    g.lineTo(midX, y2);
    g.lineTo(x2, y2);
    g.stroke();
  }

  function render() {
    const { vals, outputs, allHigh } = evaluate();
    const binSw = [0, 1, 2, 3, 4, 5].map((i) => (switchBits >>> i) & 1).join('');
    const binOut = outputs.join('');

    hudSw.textContent = binSw;
    hudOut.textContent = binOut;
    hudOut.className = allHigh ? 'mint' : 'amber';
    statusLabel.textContent = allHigh ? 'All outputs HIGH — ready to latch!' : 'Drive OUT0–OUT3 to 1111 to latch';
    statusLabel.style.color = allHigh ? 'var(--mint)' : 'var(--text-muted)';

    renderDipBar();

    const W = canvas.width;
    const H = canvas.height;
    g.fillStyle = '#04060a';
    g.fillRect(0, 0, W, H);

    // Wires from inputs to gates
    circuit.gates.forEach((gt, i) => {
      const dst = nodePos[6 + i];
      const srcA = nodePos[gt.inA];
      const srcB = nodePos[gt.inB];
      const laneA = (i - 3) * 9;
      const laneB = (i - 3) * 9 + 5;
      drawWire(srcA.x + 30, srcA.y, dst.x - 36, dst.y - 10, vals[gt.inA] === 1, laneA);
      drawWire(srcB.x + 30, srcB.y, dst.x - 36, dst.y + 10, vals[gt.inB] === 1, laneB);
    });

    // Wires from Layer-2 gates to output LEDs
    circuit.outputNodes.forEach((nodeIdx, oi) => {
      const p = nodePos[nodeIdx];
      const high = outputs[oi] === 1;
      g.strokeStyle = high ? '#5CE1B8' : '#26313d';
      g.lineWidth = high ? 2.6 : 1.5;
      g.beginPath();
      g.moveTo(p.x + 36, p.y);
      g.lineTo(682, p.y);
      g.stroke();

      // Output LED
      g.fillStyle = high ? 'rgba(92, 225, 184, 0.28)' : 'rgba(20, 24, 32, 0.9)';
      g.beginPath(); g.arc(694, p.y, 17, 0, Math.PI * 2); g.fill();
      g.strokeStyle = high ? '#5CE1B8' : '#3a4858';
      g.lineWidth = 2;
      g.stroke();
      g.fillStyle = high ? '#5CE1B8' : '#6c7a89';
      g.font = '700 11px "IBM Plex Mono", monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(`O${oi}`, 694, p.y + 0.5);
    });

    // DIP Switch blocks (0..5)
    for (let i = 0; i < 6; i++) {
      const p = nodePos[i];
      const on = vals[i] === 1;
      g.fillStyle = on ? 'rgba(134, 190, 206, 0.18)' : '#0d1118';
      g.strokeStyle = on ? '#86BECE' : '#3a4654';
      g.lineWidth = 1.6;
      g.fillRect(p.x - 30, p.y - 17, 60, 34);
      g.strokeRect(p.x - 30, p.y - 17, 60, 34);
      g.fillStyle = on ? '#d8f6ff' : '#8c9ba8';
      g.font = '700 11px "IBM Plex Mono", monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(`SW${i}:${on ? '1' : '0'}`, p.x, p.y + 0.5);
    }

    // Logic Gate Chips (6..15)
    circuit.gates.forEach((gt, i) => {
      const p = nodePos[6 + i];
      const high = vals[6 + i] === 1;
      g.fillStyle = high ? 'rgba(134, 190, 206, 0.14)' : '#0d1118';
      g.strokeStyle = high ? (gt.layer === 2 ? '#5CE1B8' : '#86BECE') : '#445262';
      g.lineWidth = 1.6;
      g.fillRect(p.x - 36, p.y - 18, 72, 36);
      g.strokeRect(p.x - 36, p.y - 18, 72, 36);

      g.fillStyle = high ? '#f0f5f7' : '#9aa8b6';
      g.font = '700 11px "IBM Plex Mono", monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(gt.op, p.x, p.y - 4);
      g.fillStyle = high ? '#5CE1B8' : '#647280';
      g.font = '500 9px "IBM Plex Mono", monospace';
      g.fillText(`${gt.id} → ${high ? '1' : '0'}`, p.x, p.y + 10);
    });
  }

  render();

  // Direct click on switches inside canvas
  canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const my = ((e.clientY - rect.top) / rect.height) * canvas.height;
    for (let i = 0; i < 6; i++) {
      const p = nodePos[i];
      if (Math.abs(mx - p.x) <= 34 && Math.abs(my - p.y) <= 22) {
        switchBits ^= 1 << i;
        soundFX.click?.();
        render();
        return;
      }
    }
  });

  document.getElementById('btn-reset-sw').addEventListener('click', () => {
    switchBits = 0;
    render();
  });

  document.getElementById('gates-verify-btn').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const fb = document.getElementById('node-feedback');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/silicon-bus?node=gates', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { switchBits },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'IR Microscope');
      if (res.gateTag) ctx.setNote('LOGIC LATCH', res.gateTag);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Infrared Die Microscope →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
