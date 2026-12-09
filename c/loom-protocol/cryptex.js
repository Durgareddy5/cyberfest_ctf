import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
  escapeHtml,
} from '/c/_shared/mission-core.js';

// 8 bespoke non-ASCII procedural vector glyphs (zero Unicode/text identifiers!)
function drawVectorGlyph(g, id, cx, cy, r, color) {
  g.save();
  g.strokeStyle = color;
  g.fillStyle = color;
  g.lineWidth = 2.4;
  g.lineCap = 'round';
  g.lineJoin = 'round';

  switch (id % 8) {
    case 0: // Diamond-Dot
      g.beginPath();
      g.moveTo(cx, cy - r); g.lineTo(cx + r, cy); g.lineTo(cx, cy + r); g.lineTo(cx - r, cy); g.closePath();
      g.stroke();
      g.beginPath(); g.arc(cx, cy, r * 0.24, 0, Math.PI * 2); g.fill();
      break;
    case 1: // Split-Hex
      g.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3 - Math.PI / 6;
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.closePath(); g.stroke();
      g.beginPath(); g.moveTo(cx - r * 0.86, cy); g.lineTo(cx + r * 0.86, cy); g.stroke();
      break;
    case 2: // Trident-Arc
      g.beginPath(); g.arc(cx, cy - r * 0.15, r * 0.72, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
      g.beginPath();
      g.moveTo(cx, cy - r); g.lineTo(cx, cy + r);
      g.moveTo(cx - r * 0.65, cy - r * 0.7); g.lineTo(cx - r * 0.65, cy + r * 0.1);
      g.moveTo(cx + r * 0.65, cy - r * 0.7); g.lineTo(cx + r * 0.65, cy + r * 0.1);
      g.stroke();
      break;
    case 3: // Hollow-Delta with crossbar
      g.beginPath();
      g.moveTo(cx, cy - r); g.lineTo(cx + r * 0.92, cy + r * 0.82); g.lineTo(cx - r * 0.92, cy + r * 0.82); g.closePath();
      g.stroke();
      g.beginPath(); g.moveTo(cx - r * 0.55, cy + r * 0.15); g.lineTo(cx + r * 0.55, cy + r * 0.15); g.stroke();
      break;
    case 4: // Twin-Chevron
      g.beginPath();
      g.moveTo(cx - r * 0.8, cy + r * 0.25); g.lineTo(cx, cy - r * 0.65); g.lineTo(cx + r * 0.8, cy + r * 0.25);
      g.moveTo(cx - r * 0.8, cy + r * 0.85); g.lineTo(cx, cy - r * 0.05); g.lineTo(cx + r * 0.8, cy + r * 0.85);
      g.stroke();
      break;
    case 5: // Cross-Ring
      g.beginPath(); g.arc(cx, cy, r * 0.78, 0, Math.PI * 2); g.stroke();
      g.beginPath();
      g.moveTo(cx - r, cy); g.lineTo(cx + r, cy);
      g.moveTo(cx, cy - r); g.lineTo(cx, cy + r);
      g.stroke();
      break;
    case 6: // Orbital-Eye
      g.beginPath();
      g.moveTo(cx - r, cy);
      g.quadraticCurveTo(cx, cy - r * 1.05, cx + r, cy);
      g.quadraticCurveTo(cx, cy + r * 1.05, cx - r, cy);
      g.stroke();
      g.beginPath(); g.arc(cx, cy, r * 0.32, 0, Math.PI * 2); g.stroke();
      break;
    case 7: // Split-Gate
      g.beginPath();
      g.strokeRect(cx - r * 0.78, cy - r * 0.78, r * 1.56, r * 1.56);
      g.moveTo(cx - r * 0.78, cy - r * 0.78); g.lineTo(cx + r * 0.78, cy + r * 0.78);
      g.moveTo(cx + r * 0.78, cy - r * 0.78); g.lineTo(cx - r * 0.78, cy + r * 0.78);
      g.stroke();
      break;
  }
  g.restore();
}

const ctx = await createMissionContext({
  slug: 'loom-protocol',
  node: 'cryptex',
  entryLabel: 'Switchboard',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Mechanical Symbol Cryptex', 360);

  const rings = Array.isArray(ctx.data.rings) ? ctx.data.rings : [];
  const positions = rings.map((r) => Number(r.initPos || 0));
  const animPos = positions.slice();
  const relClicks = [0, 0, 0, 0, 0];

  const canvas = document.getElementById('cryptex-canvas');
  const g = canvas.getContext('2d');
  const hudPins = document.getElementById('hud-pins');
  const ctrlMount = document.getElementById('cryptex-controls');

  ctrlMount.innerHTML = rings
    .map(
      (_, i) => `
      <div class="lp-ring-ctrl">
        <div class="ring-title">RING ${i + 1}</div>
        <div class="ring-btns">
          <button type="button" data-ring="${i}" data-delta="-1" title="Step -1">−1</button>
          <button type="button" data-ring="${i}" data-delta="1" title="Step +1">+1</button>
        </div>
        <div style="margin-top:6px;font-size:0.65rem;color:var(--text-muted)">
          Δ <span id="rel-cnt-${i}" class="ice">0</span>
          <a href="#" data-zero="${i}" style="color:var(--text-muted);margin-left:4px;text-decoration:underline">zero</a>
        </div>
      </div>
    `
    )
    .join('');

  function stepRing(idx, delta) {
    positions[idx] = ((positions[idx] + delta) % 8 + 8) % 8;
    relClicks[idx] += delta;
    const relEl = document.getElementById(`rel-cnt-${idx}`);
    if (relEl) relEl.textContent = relClicks[idx] > 0 ? `+${relClicks[idx]}` : String(relClicks[idx]);
    soundFX.click?.();
  }

  ctrlMount.querySelectorAll('button[data-ring]').forEach((btn) => {
    btn.addEventListener('click', () => {
      stepRing(Number(btn.dataset.ring), Number(btn.dataset.delta));
    });
  });

  ctrlMount.querySelectorAll('a[data-zero]').forEach((lnk) => {
    lnk.addEventListener('click', (e) => {
      e.preventDefault();
      const idx = Number(lnk.dataset.zero);
      relClicks[idx] = 0;
      const relEl = document.getElementById(`rel-cnt-${idx}`);
      if (relEl) relEl.textContent = '0';
    });
  });

  document.getElementById('btn-reset-cryptex').addEventListener('click', () => {
    rings.forEach((r, i) => {
      positions[i] = Number(r.initPos || 0);
      relClicks[i] = 0;
      const relEl = document.getElementById(`rel-cnt-${i}`);
      if (relEl) relEl.textContent = '0';
    });
  });

  // Direct click on top/bottom half of any ring on canvas
  canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const my = ((e.clientY - rect.top) / rect.height) * canvas.height;
    const padX = 56;
    const drumW = (canvas.width - padX * 2) / 5;
    const idx = Math.floor((mx - padX) / drumW);
    if (idx < 0 || idx >= 5) return;
    stepRing(idx, my < canvas.height * 0.5 ? -1 : 1);
  });

  function renderCryptex() {
    const W = canvas.width;
    const H = canvas.height;
    g.fillStyle = '#030508';
    g.fillRect(0, 0, W, H);

    // Outer brass housing bar
    const padX = 56;
    const drumGap = 14;
    const totalDrumSpace = W - padX * 2;
    const slotW = totalDrumSpace / 5;
    const drumW = slotW - drumGap;
    const topY = 26;
    const drumH = H - 52;
    const midY = H * 0.5;

    // Axle bar behind drums
    g.fillStyle = '#14171f';
    g.fillRect(24, midY - 14, W - 48, 28);
    g.strokeStyle = 'rgba(240, 180, 90, 0.35)';
    g.strokeRect(24, midY - 14, W - 48, 28);

    // Smooth shortest-arc interpolation for visual polish
    for (let i = 0; i < rings.length; i++) {
      let diff = positions[i] - animPos[i];
      if (diff > 4) diff -= 8;
      if (diff < -4) diff += 8;
      animPos[i] = ((animPos[i] + diff * 0.24) % 8 + 8) % 8;
    }

    rings.forEach((ring, i) => {
      const dx = padX + i * slotW + drumGap * 0.5;
      const cx = dx + drumW * 0.5;

      // Cylindrical metallic drum gradient
      const grad = g.createLinearGradient(0, topY, 0, topY + drumH);
      grad.addColorStop(0, '#07090d');
      grad.addColorStop(0.24, '#151923');
      grad.addColorStop(0.5, '#1e2431');
      grad.addColorStop(0.76, '#151923');
      grad.addColorStop(1, '#07090d');

      g.fillStyle = grad;
      g.fillRect(dx, topY, drumW, drumH);
      g.strokeStyle = 'rgba(240, 180, 90, 0.42)';
      g.lineWidth = 1.5;
      g.strokeRect(dx, topY, drumW, drumH);

      // Draw facets around current animPos[i]
      g.save();
      g.beginPath();
      g.rect(dx + 1, topY + 1, drumW - 2, drumH - 2);
      g.clip();

      for (let f = 0; f < 8; f++) {
        let rel = f - animPos[i];
        if (rel > 4) rel -= 8;
        if (rel < -4) rel += 8;
        if (Math.abs(rel) > 1.75) continue;

        const fy = midY + rel * 86;
        const scale = Math.max(0.55, Math.cos(rel * 0.65));
        const alpha = Math.max(0.18, Math.cos(rel * 0.82));
        const isCenter = Math.abs(rel) < 0.35;

        // Facet divider grooves
        g.strokeStyle = `rgba(240, 180, 90, ${(alpha * 0.22).toFixed(2)})`;
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(dx + 6, fy - 42 * scale);
        g.lineTo(dx + drumW - 6, fy - 42 * scale);
        g.stroke();

        // Geometric non-ASCII glyph
        const glyphId = ring.glyphOrder[f];
        const col = isCenter
          ? `rgba(176, 232, 247, ${alpha.toFixed(2)})`
          : `rgba(134, 190, 206, ${(alpha * 0.62).toFixed(2)})`;
        drawVectorGlyph(g, glyphId, cx, fy, 20 * scale, col);

        // Engraved Brass Diamond Notch (◆) on the ring's single origin facet!
        if (f === ring.notchPos) {
          const nx = dx + drumW - 15;
          const ny = fy - 24 * scale;
          const nr = 6.2 * scale;
          g.fillStyle = `rgba(240, 180, 90, ${Math.min(1, alpha + 0.15).toFixed(2)})`;
          g.beginPath();
          g.moveTo(nx, ny - nr);
          g.lineTo(nx + nr, ny);
          g.lineTo(nx, ny + nr);
          g.lineTo(nx - nr, ny);
          g.closePath();
          g.fill();
        }
      }
      g.restore();

      // Ring number etched on top cap
      g.fillStyle = 'rgba(240, 180, 90, 0.72)';
      g.font = '600 10px "IBM Plex Mono", monospace';
      g.textAlign = 'center';
      g.fillText(`R${i + 1}`, cx, 17);
    });

    // Center alignment laser hairline & brass pointer triangles
    g.strokeStyle = 'rgba(92, 225, 184, 0.55)';
    g.lineWidth = 1.4;
    g.setLineDash([6, 4]);
    g.beginPath();
    g.moveTo(32, midY);
    g.lineTo(W - 32, midY);
    g.stroke();
    g.setLineDash([]);

    g.fillStyle = '#5CE1B8';
    g.beginPath(); g.moveTo(26, midY - 7); g.lineTo(42, midY); g.lineTo(26, midY + 7); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(W - 26, midY - 7); g.lineTo(W - 42, midY); g.lineTo(W - 26, midY + 7); g.closePath(); g.fill();

    requestAnimationFrame(renderCryptex);
  }

  requestAnimationFrame(renderCryptex);

  document.getElementById('cryptex-verify-btn').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const fb = document.getElementById('node-feedback');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/loom-protocol?node=cryptex', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { positions },
      });
      if (typeof res.lockedCount === 'number') {
        hudPins.textContent = `${res.lockedCount} / 5 LOCKED`;
        hudPins.className = res.lockedCount === 5 ? 'mint' : 'amber';
      }
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }

      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      soundFX.flagCorrect();
      triggerFlagBurst(btn, true);
      document.getElementById('direct-flag-input').value = res.flag;

      document.getElementById('flag-reveal-mount').innerHTML = `
        <div class="flag-reveal-box">
          <div class="font-mono gold" style="font-size:0.78rem;letter-spacing:0.18em">UNIQUE TEAM-BOUND FLAG</div>
          <div class="flag-reveal-code">${escapeHtml(res.flag)}</div>
          <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
            <button type="button" id="btn-instant-submit" class="cf-btn cf-ice-btn">Submit Flag Now →</button>
            <button type="button" id="btn-copy-flag" class="cf-btn cf-solid">Copy Flag</button>
          </div>
        </div>
      `;

      document.getElementById('btn-copy-flag').addEventListener('click', () => {
        navigator.clipboard?.writeText(res.flag);
        showToast({ title: 'COPIED', message: res.flag, severity: 'info' });
      });
      document.getElementById('btn-instant-submit').addEventListener('click', (e2) => {
        ctx.submitFlag(res.flag, e2.currentTarget);
      });
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
