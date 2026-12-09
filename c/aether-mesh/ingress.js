import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  scrambleText,
} from '/c/_shared/mission-core.js';

function iqToSym(iVal, qVal) {
  const col = iVal < -2 ? 0 : iVal < 0 ? 1 : iVal < 2 ? 2 : 3;
  const rowFromBot = qVal < -2 ? 0 : qVal < 0 ? 1 : qVal < 2 ? 2 : 3;
  const row = 3 - rowFromBot;
  return (row << 2) | col;
}

const ctx = await createMissionContext({
  slug: 'aether-mesh',
  node: 'ingress',
  entryLabel: '16-QAM Lock',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), '16-QAM Constellation Lock', 360);

  const cloud = ctx.data.cloud || [];
  const frameSamples = ctx.data.frameSamples || [];

  const canvas = document.getElementById('qam-canvas');
  const g = canvas.getContext('2d');
  const slRot = document.getElementById('qam-rot');
  const slI = document.getElementById('qam-dci');
  const slQ = document.getElementById('qam-dcq');
  const hudRot = document.getElementById('hud-qam-rot');
  const hudDc = document.getElementById('hud-qam-dc');
  const hudSync = document.getElementById('hud-qam-sync');
  const strip = document.getElementById('qam-decoded-strip');

  function correctIQ(pt, rotDeg, dcI, dcQ) {
    const x = pt[0] - dcI;
    const y = pt[1] - dcQ;
    const rad = (-rotDeg * Math.PI) / 180;
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    return [x * c - y * s, x * s + y * c];
  }

  function renderQam() {
    const rotDeg = Number(slRot.value);
    const dcI = Number(slI.value) / 100;
    const dcQ = Number(slQ.value) / 100;

    hudRot.textContent = `${rotDeg}°`;
    hudDc.textContent = `${dcI.toFixed(2)}, ${dcQ.toFixed(2)}`;

    const W = canvas.width;
    const H = canvas.height;
    const cx = W * 0.5;
    const cy = H * 0.5;
    const scale = W / 9.2; // -4.6 .. +4.6

    g.fillStyle = '#03060a';
    g.fillRect(0, 0, W, H);

    // 4x4 16-QAM Decision Lattice Cells (-4..4)
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        const iCtr = -3 + c * 2;
        const qCtr = 3 - r * 2;
        const x0 = cx + (iCtr - 1) * scale;
        const y0 = cy - (qCtr + 1) * scale;
        const sz = 2 * scale;
        g.strokeStyle = 'rgba(134, 190, 206, 0.16)';
        g.lineWidth = 1;
        g.strokeRect(x0, y0, sz, sz);

        // Ideal symbol crosshair & hex nibble label
        const sym = ((r << 2) | c).toString(16).toUpperCase();
        const px = cx + iCtr * scale;
        const py = cy - qCtr * scale;
        g.strokeStyle = 'rgba(134, 190, 206, 0.25)';
        g.beginPath();
        g.moveTo(px - 6, py); g.lineTo(px + 6, py);
        g.moveTo(px, py - 6); g.lineTo(px, py + 6);
        g.stroke();

        g.fillStyle = 'rgba(134, 190, 206, 0.42)';
        g.font = '600 11px "IBM Plex Mono", monospace';
        g.textAlign = 'left';
        g.textBaseline = 'top';
        g.fillText(sym, x0 + 6, y0 + 5);
      }
    }

    // I/Q Axes
    g.strokeStyle = 'rgba(240, 240, 235, 0.22)';
    g.beginPath();
    g.moveTo(0, cy); g.lineTo(W, cy);
    g.moveTo(cx, 0); g.lineTo(cx, H);
    g.stroke();

    // Background 16-QAM Constellation Cluster Dots
    g.fillStyle = 'rgba(134, 190, 206, 0.72)';
    for (const pt of cloud) {
      const [ci, cq] = correctIQ(pt, rotDeg, dcI, dcQ);
      g.beginPath();
      g.arc(cx + ci * scale, cy - cq * scale, 2.3, 0, Math.PI * 2);
      g.fill();
    }

    // 8 Highlighted Frame Samples
    const decoded = [];
    frameSamples.forEach((pt, idx) => {
      const [ci, cq] = correctIQ(pt, rotDeg, dcI, dcQ);
      const sym = iqToSym(ci, cq).toString(16).toUpperCase();
      decoded.push(sym);

      const px = cx + ci * scale;
      const py = cy - cq * scale;
      g.fillStyle = idx < 2 ? '#F0B45A' : '#5CE1B8';
      g.beginPath();
      g.arc(px, py, 4.4, 0, Math.PI * 2);
      g.fill();
    });

    const syncOk = decoded[0] === 'A' && decoded[1] === '5';
    hudSync.textContent = syncOk ? 'A5 LOCKED' : 'UNLOCKED';
    hudSync.className = syncOk ? 'mint' : 'muted';

    strip.innerHTML = decoded
      .map((ch, idx) => {
        const cls = idx < 2 ? (syncOk ? 'is-sync-ok' : 'is-sync') : 'ice';
        return `<div class="am-qam-cell ${cls}">${ch}</div>`;
      })
      .join('');
  }

  renderQam();
  slRot.addEventListener('input', renderQam);
  slI.addEventListener('input', renderQam);
  slQ.addEventListener('input', renderQam);
  document.getElementById('btn-qam-reset').addEventListener('click', () => {
    slRot.value = '0'; slI.value = '0'; slQ.value = '0'; renderQam();
  });

  document.getElementById('ingress-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const code = document.getElementById('qam-code-in').value.trim().toUpperCase();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('ingress-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/aether-mesh?node=ingress', {
        method: 'POST',
        body: { code },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Phased Array');
      if (res.qamCode) ctx.setNote('QAM BURST', res.qamCode);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Phased-Array Wave Tank →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
