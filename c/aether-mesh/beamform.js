import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  scrambleText,
} from '/c/_shared/mission-core.js';

function arrayFactor(azDeg, dPhiDeg) {
  const th = (azDeg * Math.PI) / 180;
  const dp = (dPhiDeg * Math.PI) / 180;
  const psi = Math.PI * Math.sin(th) - dp;
  let re = 0, im = 0;
  for (let m = 0; m < 5; m++) {
    re += Math.cos(m * psi);
    im += Math.sin(m * psi);
  }
  return Math.hypot(re, im) / 5;
}

function decodeMask(b64, seedHex, W, H) {
  const raw = atob(b64 || '');
  const packed = new Uint8Array(raw.length);
  let s = parseInt(seedHex || '0', 16) >>> 0;
  for (let i = 0; i < raw.length; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    packed[i] = raw.charCodeAt(i) ^ ((s >>> 24) & 0xff);
  }
  const grid = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) grid[i] = (packed[i >> 3] >>> (7 - (i & 7))) & 1;
  return grid;
}

const ctx = await createMissionContext({
  slug: 'aether-mesh',
  node: 'beamform',
  entryLabel: '16-QAM Lock',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Phased-Array Wave Tank', 360);

  const targetAz = Number(ctx.data.targetAzDeg || 25);
  const apW = Number(ctx.data.apertureWidth || 92);
  const apH = Number(ctx.data.apertureHeight || 32);
  const squawkGrid = decodeMask(ctx.data.bitsB64, ctx.data.seedHex, apW, apH);

  const tankCv = document.getElementById('tank-canvas');
  const tg = tankCv.getContext('2d');
  const sqCv = document.getElementById('squawk-canvas');
  const sg = sqCv.getContext('2d');
  const slDphi = document.getElementById('sl-dphi');
  const hudDphi = document.getElementById('hud-dphi');
  const hudSnr = document.getElementById('hud-snr');
  const sqStatus = document.getElementById('squawk-status');

  // Render wave tank on an efficient 160x75 offscreen pixel buffer scaled smoothly onto 640x300
  const SW = 160, SH = 75;
  const offCv = document.createElement('canvas');
  offCv.width = SW; offCv.height = SH;
  const og = offCv.getContext('2d');
  const img = og.createImageData(SW, SH);
  const px = img.data;

  const antX = 14;
  const spacing = 5.5; // half-wavelength spacing (lambda = 11 px in offscreen coords)
  const kWave = (2 * Math.PI) / (spacing * 2);
  const antYs = [-2, -1, 0, 1, 2].map((m) => SH * 0.5 + m * spacing);

  // Transponder location in far-field (canvas coordinates)
  const radT = (targetAz * Math.PI) / 180;
  const tpDist = 470;
  const tpX = (antX * 4) + Math.cos(radT) * tpDist;
  const tpY = (tankCv.height * 0.5) + Math.sin(radT) * tpDist;

  function renderFrame(now) {
    const dPhiDeg = Number(slDphi.value);
    const dPhi = (dPhiDeg * Math.PI) / 180;
    const gain = arrayFactor(targetAz, dPhiDeg);
    const pct = Math.round(gain * 100);

    hudDphi.textContent = `${dPhiDeg >= 0 ? '+' : ''}${dPhiDeg}°`;
    hudSnr.textContent = `${pct}%`;
    hudSnr.className = gain >= 0.94 ? 'mint' : gain >= 0.65 ? 'amber' : 'muted';

    const omegaT = now * 0.0055;
    for (let y = 0; y < SH; y++) {
      for (let x = 0; x < SW; x++) {
        let sum = 0;
        for (let m = 0; m < 5; m++) {
          const r = Math.hypot(x - antX, y - antYs[m]);
          sum += Math.cos(kWave * r - omegaT + m * dPhi);
        }
        // Envelope-boosted constructive interference glow
        const amp = Math.abs(sum) / 5;
        const glow = Math.pow(amp, 1.35);
        const off = (y * SW + x) * 4;
        px[off] = Math.round(4 + glow * 92);
        px[off + 1] = Math.round(8 + glow * 188);
        px[off + 2] = Math.round(14 + glow * 218);
        px[off + 3] = 255;
      }
    }
    og.putImageData(img, 0, 0);
    tg.imageSmoothingEnabled = true;
    tg.drawImage(offCv, 0, 0, tankCv.width, tankCv.height);

    // 5 Coherent RF Antenna Elements
    for (let m = 0; m < 5; m++) {
      tg.fillStyle = '#F0B45A';
      tg.beginPath();
      tg.arc(antX * 4, antYs[m] * 4, 5, 0, Math.PI * 2);
      tg.fill();
    }

    // Passive Transponder Marker in Far-Field
    const locked = gain >= 0.94;
    tg.strokeStyle = locked ? '#5CE1B8' : '#F0B45A';
    tg.lineWidth = locked ? 2.6 : 1.6;
    tg.beginPath();
    tg.arc(tpX, tpY, locked ? 16 : 11, 0, Math.PI * 2);
    tg.stroke();
    tg.fillStyle = locked ? '#5CE1B8' : '#F0B45A';
    tg.beginPath();
    tg.arc(tpX, tpY, 4, 0, Math.PI * 2);
    tg.fill();
    tg.font = '700 10px "IBM Plex Mono", monospace';
    tg.textAlign = 'center';
    tg.fillText('XPDR', tpX, tpY - 19);

    // Squawk Aperture Rendering (clear only when gain >= 0.94!)
    sg.fillStyle = '#030508';
    sg.fillRect(0, 0, sqCv.width, sqCv.height);
    const sc = 3;
    if (locked) {
      sqStatus.textContent = `MAIN LOBE LOCKED (${pct}% GAIN) — SQUAWK CLEAR`;
      sqStatus.style.color = 'var(--mint)';
      sg.fillStyle = '#5CE1B8';
      for (let r = 0; r < apH; r++) {
        for (let c = 0; c < apW; c++) {
          if (squawkGrid[r * apW + c]) sg.fillRect(c * sc, r * sc, sc, sc);
        }
      }
    } else {
      sqStatus.textContent = `LOW GAIN (${pct}%) — STEER MAIN LOBE ONTO TRANSPONDER`;
      sqStatus.style.color = 'var(--amber)';
      sg.fillStyle = 'rgba(134, 190, 206, 0.25)';
      for (let i = 0; i < 420; i++) {
        sg.fillRect(Math.floor(Math.random() * apW) * sc, Math.floor(Math.random() * apH) * sc, sc, sc);
      }
    }

    requestAnimationFrame(renderFrame);
  }
  requestAnimationFrame(renderFrame);

  document.getElementById('beam-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const code = document.getElementById('beam-code-in').value.trim().toUpperCase();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('beam-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/aether-mesh?node=beamform', {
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
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'SLA Router');
      if (res.beamCode) ctx.setNote('SQUAWK CODE', res.beamCode);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Backbone SLA Path Router →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
