import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  scrambleText,
} from '/c/_shared/mission-core.js';

function evalSat(sat, met) {
  const frac = met / 90;
  let lon = sat.lon0 + sat.lonRate * met;
  while (lon > 180) lon -= 360;
  while (lon < -180) lon += 360;
  const lat = sat.incDeg * Math.sin(2 * Math.PI * (sat.cycles * frac + sat.phase));
  return { lon, lat };
}

function angDist(a, b) {
  let dLon = Math.abs(a.lon - b.lon);
  if (dLon > 180) dLon = 360 - dLon;
  return Math.hypot(dLon, a.lat - b.lat);
}

function decodeAperture(ap, W, H) {
  const raw = atob(ap.bitsB64 || '');
  const packed = new Uint8Array(raw.length);
  let s = parseInt(ap.seedHex || '0', 16) >>> 0;
  for (let i = 0; i < raw.length; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    packed[i] = raw.charCodeAt(i) ^ ((s >>> 24) & 0xff);
  }
  const grid = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    grid[i] = (packed[i >> 3] >>> (7 - (i & 7))) & 1;
  }
  return grid;
}

const ctx = await createMissionContext({
  slug: 'helios-archive',
  node: 'orbit',
  entryLabel: 'Periscopes',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Orbital Ground-Track Conjunction', 360);

  const satA = ctx.data.satA;
  const satB = ctx.data.satB;
  const footprintDeg = Number(ctx.data.footprintDeg || 24);
  const apW = Number(ctx.data.apertureWidth || 92);
  const apH = Number(ctx.data.apertureHeight || 32);
  const stations = ctx.data.stations || [];

  const canvas = document.getElementById('orbit-canvas');
  const g = canvas.getContext('2d');
  const apCanvas = document.getElementById('aperture-canvas');
  const ag = apCanvas.getContext('2d');

  const metSlider = document.getElementById('met-slider');
  const hudMet = document.getElementById('hud-met');
  const hudLock = document.getElementById('hud-lock');
  const hudSelected = document.getElementById('hud-selected');
  const apStatus = document.getElementById('aperture-status');
  const btnPlay = document.getElementById('btn-orbit-play');

  let met = 0;
  let playing = false;
  let selectedStation = null;

  const CW = canvas.width;
  const CH = canvas.height;

  function toXY(lon, lat) {
    return {
      x: ((lon + 180) / 360) * CW,
      y: ((78 - lat) / 156) * CH,
    };
  }

  function renderAperture(station, isDualLocked) {
    ag.fillStyle = '#030508';
    ag.fillRect(0, 0, apCanvas.width, apCanvas.height);

    if (!station) return;
    const scale = 3;
    if (!isDualLocked) {
      // Static noise when single-sat or unlocked
      for (let y = 0; y < apH; y++) {
        for (let x = 0; x < apW; x++) {
          if (Math.random() > 0.52) {
            ag.fillStyle = 'rgba(134, 190, 206, 0.22)';
            ag.fillRect(x * scale, y * scale, scale, scale);
          }
        }
      }
      apStatus.textContent = `${station.id}: SIGNAL SCRAMBLED — DUAL-FOOTPRINT LOCK REQUIRED`;
      apStatus.style.color = 'var(--amber)';
      return;
    }

    const grid = decodeAperture(station.aperture, apW, apH);
    for (let y = 0; y < apH; y++) {
      for (let x = 0; x < apW; x++) {
        if (grid[y * apW + x]) {
          ag.fillStyle = '#5CE1B8';
          ag.fillRect(x * scale, y * scale, scale, scale);
        }
      }
    }
    apStatus.textContent = `${station.id}: DUAL-SATELLITE APERTURE LOCKED AT T+${met.toFixed(1)}m`;
    apStatus.style.color = 'var(--mint)';
  }

  // Precompute ground track polylines
  function drawTrack(sat, color) {
    g.strokeStyle = color;
    g.lineWidth = 1.4;
    g.beginPath();
    let prevX = null;
    for (let m = 0; m <= 90; m += 0.5) {
      const p = evalSat(sat, m);
      const xy = toXY(p.lon, p.lat);
      if (prevX === null || Math.abs(xy.x - prevX) > 200) {
        g.moveTo(xy.x, xy.y);
      } else {
        g.lineTo(xy.x, xy.y);
      }
      prevX = xy.x;
    }
    g.stroke();
  }

  function drawFootprint(pos, color, fillRgba) {
    const radX = (footprintDeg / 360) * CW;
    const radY = (footprintDeg / 156) * CH;
    for (const shift of [-CW, 0, CW]) {
      const xy = toXY(pos.lon, pos.lat);
      g.beginPath();
      g.ellipse(xy.x + shift, xy.y, radX, radY, 0, 0, Math.PI * 2);
      g.fillStyle = fillRgba;
      g.fill();
      g.strokeStyle = color;
      g.lineWidth = 1.5;
      g.stroke();
    }
    const xy = toXY(pos.lon, pos.lat);
    g.fillStyle = color;
    g.beginPath();
    g.arc(xy.x, xy.y, 5.5, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#040608';
    g.beginPath();
    g.arc(xy.x, xy.y, 2, 0, Math.PI * 2);
    g.fill();
  }

  function drawOrbitFrame() {
    if (playing) {
      met = (met + 0.14) % 90;
      metSlider.value = met.toFixed(1);
    }

    hudMet.textContent = `T+${met.toFixed(1).padStart(4, '0')}m`;

    g.fillStyle = '#03060a';
    g.fillRect(0, 0, CW, CH);

    // Lat/Lon Graticule
    g.strokeStyle = 'rgba(134, 190, 206, 0.09)';
    g.lineWidth = 1;
    for (let lon = -150; lon <= 150; lon += 30) {
      const xy = toXY(lon, 0);
      g.beginPath();
      g.moveTo(xy.x, 0);
      g.lineTo(xy.x, CH);
      g.stroke();
    }
    for (let lat = -60; lat <= 60; lat += 30) {
      const xy = toXY(0, lat);
      g.beginPath();
      g.moveTo(0, xy.y);
      g.lineTo(CW, xy.y);
      g.stroke();
    }

    drawTrack(satA, 'rgba(134, 190, 206, 0.34)');
    drawTrack(satB, 'rgba(240, 180, 90, 0.34)');

    const posA = evalSat(satA, met);
    const posB = evalSat(satB, met);

    drawFootprint(posA, '#86BECE', 'rgba(134, 190, 206, 0.12)');
    drawFootprint(posB, '#F0B45A', 'rgba(240, 180, 90, 0.12)');

    let dualStation = null;
    for (const st of stations) {
      const inA = angDist(posA, st) <= footprintDeg;
      const inB = angDist(posB, st) <= footprintDeg;
      const dual = inA && inB;
      if (dual) dualStation = st;

      const xy = toXY(st.lon, st.lat);
      const isSel = selectedStation && selectedStation.id === st.id;

      if (dual) {
        g.strokeStyle = '#5CE1B8';
        g.lineWidth = 2;
        g.beginPath();
        g.arc(xy.x, xy.y, 12, 0, Math.PI * 2);
        g.stroke();
      } else if (isSel) {
        g.strokeStyle = '#F0B45A';
        g.lineWidth = 1.6;
        g.beginPath();
        g.arc(xy.x, xy.y, 10, 0, Math.PI * 2);
        g.stroke();
      }

      g.fillStyle = dual ? '#5CE1B8' : inA ? '#86BECE' : inB ? '#F0B45A' : '#536270';
      g.beginPath();
      g.arc(xy.x, xy.y, dual ? 5 : 4, 0, Math.PI * 2);
      g.fill();

      g.fillStyle = dual ? '#5CE1B8' : 'rgba(220, 232, 240, 0.78)';
      g.font = '600 9.5px "IBM Plex Mono", monospace';
      g.textAlign = 'center';
      g.fillText(st.id, xy.x, xy.y - 9);
    }

    if (dualStation) {
      hudLock.textContent = `${dualStation.id} DUAL LOCK`;
      hudLock.className = 'mint';
    } else {
      hudLock.textContent = 'NONE';
      hudLock.className = 'muted';
    }

    if (selectedStation) {
      const inA = angDist(posA, selectedStation) <= footprintDeg;
      const inB = angDist(posB, selectedStation) <= footprintDeg;
      renderAperture(selectedStation, inA && inB);
    }

    requestAnimationFrame(drawOrbitFrame);
  }

  requestAnimationFrame(drawOrbitFrame);

  metSlider.addEventListener('input', () => {
    met = Number(metSlider.value);
    playing = false;
    btnPlay.textContent = '▶ Sweep Pass';
  });

  btnPlay.addEventListener('click', () => {
    playing = !playing;
    btnPlay.textContent = playing ? '⏸ Pause Pass' : '▶ Sweep Pass';
  });

  canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * CW;
    const my = ((e.clientY - rect.top) / rect.height) * CH;
    let best = null;
    let bestD = 26;
    for (const st of stations) {
      const xy = toXY(st.lon, st.lat);
      const d = Math.hypot(mx - xy.x, my - xy.y);
      if (d < bestD) { bestD = d; best = st; }
    }
    if (best) {
      selectedStation = best;
      hudSelected.textContent = best.id;
      soundFX.click?.();
    }
  });

  document.getElementById('orbit-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const code = document.getElementById('orbit-code-in').value.trim().toUpperCase();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('orbit-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/helios-archive?node=orbit', {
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
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'RF Waterfall');
      if (res.orbitCode) ctx.setNote('ORBITAL RELAY', res.orbitCode);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter RF Waterfall Spectrogram →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
