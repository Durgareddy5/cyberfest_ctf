import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  scrambleText,
} from '/c/_shared/mission-core.js';

function decodeSpot(sp) {
  const raw = atob(sp.bitsB64 || '');
  const packed = new Uint8Array(raw.length);
  let s = parseInt(sp.seedHex || '0', 16) >>> 0;
  for (let i = 0; i < raw.length; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    packed[i] = raw.charCodeAt(i) ^ ((s >>> 24) & 0xff);
  }
  const grid = new Uint8Array(sp.w * sp.h);
  for (let i = 0; i < sp.w * sp.h; i++) {
    grid[i] = (packed[i >> 3] >>> (7 - (i & 7))) & 1;
  }
  return grid;
}

const ctx = await createMissionContext({
  slug: 'silicon-bus',
  node: 'thermal',
  entryLabel: 'Logic Analyzer',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Infrared Die Microscope', 360);

  const spots = (ctx.data.spots || []).map((sp) => ({
    ...sp,
    grid: decodeSpot(sp),
  }));

  const canvas = document.getElementById('die-canvas');
  const stage = document.getElementById('die-stage');
  const g = canvas.getContext('2d');
  const hudRail = document.getElementById('hud-rail');
  const hudTemp = document.getElementById('hud-temp');

  let activeRail = 0;
  let probeX = 320;
  let probeY = 190;
  const LENS_R = 66;

  document.querySelectorAll('#rail-selector .sb-seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeRail = Number(btn.dataset.rail || 0);
      document.querySelectorAll('#rail-selector .sb-seg-btn').forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      hudRail.textContent = `VDD_${activeRail}`;
      soundFX.click?.();
    });
  });

  function updatePointer(e) {
    const rect = canvas.getBoundingClientRect();
    probeX = ((e.clientX - rect.left) / rect.width) * canvas.width;
    probeY = ((e.clientY - rect.top) / rect.height) * canvas.height;
  }
  stage.addEventListener('pointermove', updatePointer);
  stage.addEventListener('pointerdown', updatePointer);

  function renderDie(now) {
    const W = canvas.width;
    const H = canvas.height;

    // Cold unpowered silicon die substrate
    g.fillStyle = '#06090e';
    g.fillRect(0, 0, W, H);

    // Subtle metallic floorplan traces & die macro boundaries
    g.strokeStyle = 'rgba(134, 190, 206, 0.11)';
    g.lineWidth = 1;
    g.strokeRect(20, 20, W - 40, H - 40);
    for (let x = 20; x <= W - 20; x += 60) {
      g.beginPath(); g.moveTo(x, 20); g.lineTo(x, H - 20); g.stroke();
    }
    for (let y = 20; y <= H - 20; y += 56) {
      g.beginPath(); g.moveTo(20, y); g.lineTo(W - 20, y); g.stroke();
    }
    // Bond pads along perimeter
    g.fillStyle = 'rgba(240, 180, 90, 0.28)';
    for (let x = 40; x < W - 40; x += 26) {
      g.fillRect(x, 7, 10, 8);
      g.fillRect(x, H - 15, 10, 8);
    }

    const spot = spots.find((s) => s.rail === activeRail);
    const dist = spot ? Math.hypot(probeX - spot.x, probeY - spot.y) : 999;
    const proximity = Math.max(0, 1 - dist / 180);
    const tempC = 26.4 + proximity * 58.6 + Math.sin(now * 0.006) * 0.2;
    hudTemp.textContent = `${tempC.toFixed(1)} °C`;
    hudTemp.className = tempC > 62 ? 'crimson' : tempC > 42 ? 'amber' : 'ice';

    // Clip thermal infrared view strictly inside the movable circular IR lens
    g.save();
    g.beginPath();
    g.arc(probeX, probeY, LENS_R, 0, Math.PI * 2);
    g.clip();

    // Thermal camera purple-blue cold floor inside lens
    g.fillStyle = '#0d1024';
    g.fillRect(probeX - LENS_R, probeY - LENS_R, LENS_R * 2, LENS_R * 2);

    if (spot) {
      // Soft radiant heat aura around the active hot-spot
      const aura = g.createRadialGradient(spot.x, spot.y, 6, spot.x, spot.y, 92);
      aura.addColorStop(0, 'rgba(255, 118, 42, 0.58)');
      aura.addColorStop(0.45, 'rgba(176, 36, 98, 0.34)');
      aura.addColorStop(1, 'rgba(13, 16, 36, 0)');
      g.fillStyle = aura;
      g.fillRect(probeX - LENS_R, probeY - LENS_R, LENS_R * 2, LENS_R * 2);

      // Render molten thermal micro-glyph + 1..4 pin-order dots
      const scale = 3;
      const ox = spot.x - (spot.w * scale) * 0.5;
      const oy = spot.y - (spot.h * scale) * 0.5;
      for (let r = 0; r < spot.h; r++) {
        for (let c = 0; c < spot.w; c++) {
          if (spot.grid[r * spot.w + c]) {
            g.fillStyle = r >= 18 ? '#86f2ff' : '#fff0b8';
            g.fillRect(ox + c * scale, oy + r * scale, scale, scale);
          }
        }
      }
    }
    g.restore();

    // IR Probe Lens Rim & Reticle
    g.strokeStyle = tempC > 60 ? '#ff8a4c' : '#86BECE';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(probeX, probeY, LENS_R, 0, Math.PI * 2);
    g.stroke();

    g.strokeStyle = 'rgba(240, 240, 235, 0.32)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(probeX - LENS_R - 8, probeY); g.lineTo(probeX - LENS_R + 8, probeY);
    g.moveTo(probeX + LENS_R - 8, probeY); g.lineTo(probeX + LENS_R + 8, probeY);
    g.moveTo(probeX, probeY - LENS_R - 8); g.lineTo(probeX, probeY - LENS_R + 8);
    g.moveTo(probeX, probeY + LENS_R - 8); g.lineTo(probeX, probeY + LENS_R + 8);
    g.stroke();

    requestAnimationFrame(renderDie);
  }
  requestAnimationFrame(renderDie);

  document.getElementById('thermal-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const code = document.getElementById('die-code-in').value.trim().toUpperCase();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('thermal-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/silicon-bus?node=thermal', {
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
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Micro-ALU');
      if (res.dieCode) ctx.setNote('THERMAL DIE', res.dieCode);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Micro-ALU Pipeline Debugger →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
