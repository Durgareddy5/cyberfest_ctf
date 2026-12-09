import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  scrambleText,
} from '/c/_shared/mission-core.js';

function solarDeclDeg(dayOfYear) {
  return 23.44 * Math.sin(((2 * Math.PI) / 365) * (dayOfYear - 81));
}

function solarPos(latDeg, lonDeg, dayOfYear, utcHours) {
  const toRad = Math.PI / 180;
  const toDeg = 180 / Math.PI;
  const decl = solarDeclDeg(dayOfYear);
  const phi = latDeg * toRad;
  const dec = decl * toRad;
  const subLon = ((12 - utcHours) * 15 + 540) % 360 - 180;
  const H = (((lonDeg - subLon + 540) % 360) - 180) * toRad;

  const sinAlt = Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H);
  const altRad = Math.asin(Math.max(-1, Math.min(1, sinAlt)));
  const altDeg = altRad * toDeg;

  const cosAlt = Math.max(1e-6, Math.cos(altRad));
  const cosAz = (Math.sin(dec) - Math.sin(phi) * sinAlt) / (Math.cos(phi) * cosAlt);
  let azDeg = Math.acos(Math.max(-1, Math.min(1, cosAz))) * toDeg;
  if (Math.sin(H) > 0) azDeg = 360 - azDeg;

  const shadowAzDeg = (azDeg + 180) % 360;
  const shadowLen = altDeg > 2 ? Math.min(5.0, 1 / Math.tan(altRad)) : null;
  return { altDeg, azDeg, shadowAzDeg, shadowLen, subLat: decl, subLon };
}

function fmtUtc(h) {
  const hrs = Math.floor(h) % 24;
  const mins = Math.round((h - Math.floor(h)) * 60);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')} UTC`;
}

// Simplified stylized continent outlines (lon, lat) for crisp dark-mode map backdrop
const CONTINENTS = [
  [[-168,66],[-140,70],[-95,68],[-60,47],[-80,25],[-105,20],[-125,48],[-165,60]],
  [[-80,10],[-60,6],[-35,-8],[-52,-35],[-70,-54],[-76,-18],[-80,10]],
  [[-10,36],[30,36],[45,65],[10,70],[-10,50],[-10,36]],
  [[-16,15],[10,35],[36,30],[50,12],[34,-34],[18,-34],[10,4],[-16,15]],
  [[32,42],[65,70],[140,68],[145,42],[120,22],[100,10],[78,8],[60,25],[36,32]],
  [[114,-22],[135,-12],[153,-26],[146,-39],[115,-34],[114,-22]],
];

const ctx = await createMissionContext({
  slug: 'solstice-relay',
  node: 'ingress',
  entryLabel: 'Solar Map',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Solar Terminator & Gnomon Geolocator', 360);

  const dayOfYear = Number(ctx.data.dayOfYear || 172);
  const pins = Array.isArray(ctx.data.pins) ? ctx.data.pins : [];
  const observations = Array.isArray(ctx.data.observations) ? ctx.data.observations : [];

  const mapCanvas = document.getElementById('world-map-canvas');
  const mg = mapCanvas.getContext('2d');
  const slUtc = document.getElementById('sl-utc');
  const hudDoy = document.getElementById('hud-doy');
  const hudUtc = document.getElementById('hud-utc');
  const hudPin = document.getElementById('hud-pin');
  const hudCoords = document.getElementById('hud-pin-coords');
  const summaryEl = document.getElementById('selected-pin-summary');
  const jumpGrp = document.getElementById('obs-jump-grp');
  const dialsGrid = document.getElementById('gnomon-dials-grid');

  hudDoy.textContent = `DAY ${dayOfYear} (δ ${solarDeclDeg(dayOfYear) >= 0 ? '+' : ''}${solarDeclDeg(dayOfYear).toFixed(1)}°)`;

  let utcHours = observations[0] ? observations[0].utcHours : 12;
  let selectedPin = null;
  let activeObsIdx = 0;

  slUtc.value = String(Math.round(utcHours * 4) / 4);

  // Build quick-jump UTC buttons & 3 gnomon sundial cards
  const dialCanvases = [];
  const dialReadouts = [];

  observations.forEach((obs, idx) => {
    const jBtn = document.createElement('button');
    jBtn.type = 'button';
    jBtn.className = `sr-seg-btn${idx === 0 ? ' is-active' : ''}`;
    jBtn.textContent = `${obs.label} (${fmtUtc(obs.utcHours)})`;
    jBtn.addEventListener('click', () => {
      activeObsIdx = idx;
      utcHours = obs.utcHours;
      slUtc.value = String(Math.round(utcHours * 4) / 4);
      document.querySelectorAll('#obs-jump-grp .sr-seg-btn').forEach((b, bi) => b.classList.toggle('is-active', bi === idx));
      document.querySelectorAll('.sr-dial-card').forEach((c, ci) => c.classList.toggle('is-active', ci === idx));
      soundFX.click?.();
      renderAll();
    });
    jumpGrp.appendChild(jBtn);

    const card = document.createElement('div');
    card.className = `sr-dial-card${idx === 0 ? ' is-active' : ''}`;
    card.innerHTML = `
      <div class="font-mono amber" style="font-size:0.72rem;letter-spacing:0.08em">${obs.label} · ${fmtUtc(obs.utcHours)}</div>
      <canvas width="144" height="144"></canvas>
      <div class="font-mono muted" style="font-size:0.66rem;text-align:center"></div>
    `;
    card.addEventListener('click', () => jBtn.click());
    dialsGrid.appendChild(card);
    dialCanvases.push(card.querySelector('canvas'));
    dialReadouts.push(card.querySelectorAll('div')[1]);
  });

  function lonToX(lon) { return ((lon + 180) / 360) * mapCanvas.width; }
  function latToY(lat) { return ((90 - lat) / 180) * mapCanvas.height; }

  function drawGnomonDial(canvas, obs, pin) {
    const g = canvas.getContext('2d');
    const W = canvas.width;
    const cx = W / 2;
    const cy = W / 2;
    const R = W * 0.41;

    g.fillStyle = '#04070b';
    g.fillRect(0, 0, W, W);

    // Compass rings
    g.strokeStyle = 'rgba(134, 190, 206, 0.22)';
    g.lineWidth = 1;
    g.beginPath();
    g.arc(cx, cy, R, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.arc(cx, cy, R * 0.5, 0, Math.PI * 2);
    g.stroke();

    // Cardinal axes
    g.strokeStyle = 'rgba(134, 190, 206, 0.14)';
    g.beginPath();
    g.moveTo(cx, cy - R); g.lineTo(cx, cy + R);
    g.moveTo(cx - R, cy); g.lineTo(cx + R, cy);
    g.stroke();

    g.fillStyle = 'rgba(134, 190, 206, 0.65)';
    g.font = '600 9px "IBM Plex Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('N', cx, cy - R - 7);
    g.fillText('S', cx, cy + R + 7);
    g.fillText('E', cx + R + 7, cy);
    g.fillText('W', cx - R - 7, cy);

    const drawVector = (shadowAzDeg, shadowLen, color, width, dashed) => {
      if (shadowLen === null || shadowLen === undefined) return;
      const rad = (shadowAzDeg - 90) * (Math.PI / 180);
      const normLen = Math.min(1, shadowLen / 3.2) * R;
      const ex = cx + Math.cos(rad) * normLen;
      const ey = cy + Math.sin(rad) * normLen;
      g.save();
      if (dashed) g.setLineDash([4, 3]);
      g.strokeStyle = color;
      g.lineWidth = width;
      g.beginPath();
      g.moveTo(cx, cy);
      g.lineTo(ex, ey);
      g.stroke();
      g.fillStyle = color;
      g.beginPath();
      g.arc(ex, ey, 3.5, 0, Math.PI * 2);
      g.fill();
      g.restore();
    };

    // Intercepted amber target shadow
    drawVector(obs.shadowAzDeg, obs.shadowLen, '#F0B45A', 3.0, false);

    // Selected pin live shadow overlay (cyan)
    let liveStatus = 'Select a pin to compare';
    if (pin) {
      const sp = solarPos(pin.lat, pin.lon, dayOfYear, obs.utcHours);
      if (sp.altDeg <= 2) {
        liveStatus = `${pin.id}: NIGHT (alt ${sp.altDeg.toFixed(1)}°)`;
        g.fillStyle = 'rgba(244, 63, 94, 0.2)';
        g.beginPath();
        g.arc(cx, cy, R, 0, Math.PI * 2);
        g.fill();
      } else {
        drawVector(sp.shadowAzDeg, sp.shadowLen, '#56D9FF', 2.2, true);
        liveStatus = `${pin.id}: alt ${sp.altDeg.toFixed(0)}° · shd ${sp.shadowAzDeg.toFixed(0)}°`;
      }
    }

    // Center gnomon pin
    g.fillStyle = '#F0F0EB';
    g.beginPath();
    g.arc(cx, cy, 3, 0, Math.PI * 2);
    g.fill();

    return liveStatus;
  }

  function renderMap() {
    const W = mapCanvas.width;
    const H = mapCanvas.height;
    hudUtc.textContent = fmtUtc(utcHours);

    // Base ocean + daylight/night terminator shading (6px block grid for ultra-fast smooth rendering)
    const step = 6;
    for (let py = 0; py < H; py += step) {
      const lat = 90 - ((py + step / 2) / H) * 180;
      for (let px = 0; px < W; px += step) {
        const lon = ((px + step / 2) / W) * 360 - 180;
        const alt = solarPos(lat, lon, dayOfYear, utcHours).altDeg;
        if (alt > 6) mg.fillStyle = '#122230';
        else if (alt > 0) mg.fillStyle = '#1d2b38';
        else if (alt > -12) mg.fillStyle = '#0c1522';
        else mg.fillStyle = '#05080e';
        mg.fillRect(px, py, step, step);
      }
    }

    // Graticule lines
    mg.strokeStyle = 'rgba(134, 190, 206, 0.1)';
    mg.lineWidth = 1;
    for (let lon = -150; lon <= 150; lon += 30) {
      const x = lonToX(lon);
      mg.beginPath(); mg.moveTo(x, 0); mg.lineTo(x, H); mg.stroke();
    }
    for (let lat = -60; lat <= 60; lat += 30) {
      const y = latToY(lat);
      mg.beginPath(); mg.moveTo(0, y); mg.lineTo(W, y); mg.stroke();
    }

    // Stylized continent outlines
    mg.strokeStyle = 'rgba(134, 190, 206, 0.28)';
    mg.fillStyle = 'rgba(134, 190, 206, 0.06)';
    mg.lineWidth = 1.1;
    for (const poly of CONTINENTS) {
      mg.beginPath();
      poly.forEach(([lon, lat], i) => {
        const x = lonToX(lon);
        const y = latToY(lat);
        if (i === 0) mg.moveTo(x, y);
        else mg.lineTo(x, y);
      });
      mg.closePath();
      mg.fill();
      mg.stroke();
    }

    // Subsolar sun icon
    const sub = solarPos(0, 0, dayOfYear, utcHours);
    const sx = lonToX(sub.subLon);
    const sy = latToY(sub.subLat);
    mg.fillStyle = 'rgba(240, 180, 90, 0.25)';
    mg.beginPath();
    mg.arc(sx, sy, 14, 0, Math.PI * 2);
    mg.fill();
    mg.fillStyle = '#F0B45A';
    mg.beginPath();
    mg.arc(sx, sy, 5, 0, Math.PI * 2);
    mg.fill();

    // 14 unnamed relay pins
    for (const p of pins) {
      const px = lonToX(p.lon);
      const py = latToY(p.lat);
      const isSel = selectedPin && selectedPin.id === p.id;
      const alt = solarPos(p.lat, p.lon, dayOfYear, utcHours).altDeg;
      const inDay = alt > 2;

      mg.fillStyle = isSel ? '#5CE1B8' : inDay ? '#86BECE' : '#536273';
      mg.beginPath();
      mg.arc(px, py, isSel ? 7 : 4.5, 0, Math.PI * 2);
      mg.fill();

      if (isSel) {
        mg.strokeStyle = '#5CE1B8';
        mg.lineWidth = 1.8;
        mg.beginPath();
        mg.arc(px, py, 12, 0, Math.PI * 2);
        mg.stroke();
      }

      mg.fillStyle = isSel ? '#5CE1B8' : 'rgba(240, 240, 235, 0.78)';
      mg.font = '600 9px "IBM Plex Mono", monospace';
      mg.textAlign = 'left';
      mg.textBaseline = 'middle';
      mg.fillText(p.id, px + 8, py - 6);
    }
  }

  function renderAll() {
    renderMap();
    observations.forEach((obs, idx) => {
      const status = drawGnomonDial(dialCanvases[idx], obs, selectedPin);
      dialReadouts[idx].textContent = status;
    });
  }

  mapCanvas.addEventListener('click', (ev) => {
    const rect = mapCanvas.getBoundingClientRect();
    const mx = ((ev.clientX - rect.left) / rect.width) * mapCanvas.width;
    const my = ((ev.clientY - rect.top) / rect.height) * mapCanvas.height;
    let closest = null;
    let bestD = 24;
    for (const p of pins) {
      const d = Math.hypot(lonToX(p.lon) - mx, latToY(p.lat) - my);
      if (d < bestD) {
        bestD = d;
        closest = p;
      }
    }
    if (closest) {
      selectedPin = closest;
      hudPin.textContent = closest.id;
      hudCoords.textContent = `${closest.id} · ${closest.lat >= 0 ? `${closest.lat}°N` : `${-closest.lat}°S`}, ${closest.lon >= 0 ? `${closest.lon}°E` : `${-closest.lon}°W`}`;
      summaryEl.textContent = `Selected relay: ${closest.id}`;
      soundFX.click?.();
      renderAll();
    }
  });

  slUtc.addEventListener('input', () => {
    utcHours = Number(slUtc.value);
    renderMap();
  });

  renderAll();

  document.getElementById('ingress-verify-btn').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const fb = document.getElementById('node-feedback');
    if (!selectedPin) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = '✕ Click a candidate relay pin on the world map first.';
      return;
    }
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/solstice-relay?node=ingress', {
        method: 'POST',
        body: { pinId: selectedPin.id },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Lenticular Lab');
      if (res.pinId) ctx.setNote('GEOLOCATED RELAY', res.pinId);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Lenticular Optical Loupe →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
