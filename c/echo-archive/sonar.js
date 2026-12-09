import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'echo-archive',
  node: 'sonar',
  entryLabel: 'Bit-Plane Lab',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Clock-Biased Acoustic Trilateration', 360);

  const N = Number(ctx.data.gridSize || 16);
  const COLORS = ['#56D9FF', '#F0B45A', '#5CE1B8'];
  const NAMES = ['ALPHA', 'BETA', 'GAMMA'];

  const canvas = document.getElementById('sonar-canvas');
  const g = canvas.getContext('2d');
  const PAD = 36;
  const STEP = (canvas.width - PAD * 2) / (N - 1);

  const hudTool = document.getElementById('hud-tool');
  const hudPings = document.getElementById('hud-pings');
  const hudCursor = document.getElementById('hud-cursor');
  const pingLogEl = document.getElementById('sonar-ping-log');
  const pinSummaryEl = document.getElementById('sonar-pin-summary');

  let activeTool = 'ping'; // 'ping' | 'pin-0' | 'pin-1' | 'pin-2'
  let visibleChannel = 'all'; // 'all' | '0' | '1' | '2'
  let hoverCell = null;
  let pingBusy = false;

  const pings = [];
  const comp = [0, 0, 0];
  const pins = [null, null, null];

  function toPx(coord) {
    return PAD + coord * STEP;
  }

  function updatePinLabels() {
    for (let k = 0; k < 3; k++) {
      const el = document.getElementById(`pin-lbl-${k}`);
      if (pins[k]) {
        el.textContent = `(${pins[k].x}, ${pins[k].y})`;
        el.style.color = COLORS[k];
      } else {
        el.textContent = 'UNPINNED';
        el.style.color = '';
      }
    }
    pinSummaryEl.textContent = [0, 1, 2]
      .map((k) => `${NAMES[k][0]}(${pins[k] ? `${pins[k].x},${pins[k].y}` : '--'})`)
      .join(' · ');
  }

  function renderLog() {
    if (!pings.length) {
      pingLogEl.innerHTML = '<div class="muted">Click lattice intersections in PING PROBE mode to record acoustic returns.</div>';
      return;
    }
    pingLogEl.innerHTML = pings
      .slice()
      .reverse()
      .map((p, idx) => {
        const num = pings.length - idx;
        const parts = p.channels
          .map((c, ci) => `<span style="color:${COLORS[ci]}">${NAMES[ci][0]}:${c.apparentRange.toFixed(2)}</span>`)
          .join(' ');
        return `<div>#${num} (${p.x},${p.y}) → ${parts}</div>`;
      })
      .join('');
  }

  function renderSonar() {
    const W = canvas.width;
    g.fillStyle = '#03060a';
    g.fillRect(0, 0, W, W);

    // Lattice grid lines + coordinates
    g.strokeStyle = 'rgba(134, 190, 206, 0.11)';
    g.lineWidth = 1;
    for (let i = 0; i < N; i++) {
      const p = toPx(i);
      g.beginPath();
      g.moveTo(p, PAD);
      g.lineTo(p, W - PAD);
      g.stroke();

      g.beginPath();
      g.moveTo(PAD, p);
      g.lineTo(W - PAD, p);
      g.stroke();

      if (i % 2 === 0 || i === N - 1) {
        g.fillStyle = 'rgba(134, 190, 206, 0.45)';
        g.font = '500 10px "IBM Plex Mono", monospace';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(String(i), p, PAD - 16);
        g.fillText(String(i), PAD - 18, p);
      }
    }

    // Lattice vertices
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        g.fillStyle = 'rgba(134, 190, 206, 0.25)';
        g.fillRect(toPx(x) - 1.5, toPx(y) - 1.5, 3, 3);
      }
    }

    // Draw compensated sonar echo rings
    for (const p of pings) {
      const cx = toPx(p.x);
      const cy = toPx(p.y);
      for (let k = 0; k < 3; k++) {
        if (visibleChannel !== 'all' && Number(visibleChannel) !== k) continue;
        const rUnits = Math.max(0, p.channels[k].apparentRange - comp[k]);
        const rPx = rUnits * STEP;
        g.save();
        g.strokeStyle = COLORS[k];
        g.globalAlpha = visibleChannel === 'all' ? 0.55 : 0.88;
        g.lineWidth = visibleChannel === 'all' ? 1.5 : 2.1;
        g.beginPath();
        g.arc(cx, cy, rPx, 0, Math.PI * 2);
        g.stroke();
        g.restore();
      }
      // Ping emitter dot
      g.fillStyle = '#F0F0EB';
      g.beginPath();
      g.arc(cx, cy, 4, 0, Math.PI * 2);
      g.fill();
    }

    // Draw placed beacon pins
    for (let k = 0; k < 3; k++) {
      if (!pins[k]) continue;
      if (visibleChannel !== 'all' && Number(visibleChannel) !== k) continue;
      const px = toPx(pins[k].x);
      const py = toPx(pins[k].y);
      g.strokeStyle = COLORS[k];
      g.lineWidth = 2.4;
      g.beginPath();
      g.moveTo(px - 9, py);
      g.lineTo(px + 9, py);
      g.moveTo(px, py - 9);
      g.lineTo(px, py + 9);
      g.stroke();
      g.beginPath();
      g.arc(px, py, 7, 0, Math.PI * 2);
      g.stroke();

      g.fillStyle = COLORS[k];
      g.font = '600 10px "IBM Plex Mono", monospace';
      g.textAlign = 'left';
      g.fillText(NAMES[k][0], px + 9, py - 9);
    }

    // Hover reticle
    if (hoverCell) {
      const hx = toPx(hoverCell.x);
      const hy = toPx(hoverCell.y);
      g.strokeStyle = 'rgba(240, 240, 235, 0.65)';
      g.lineWidth = 1.2;
      g.strokeRect(hx - 7, hy - 7, 14, 14);
    }
  }

  function pointerToCell(ev) {
    const rect = canvas.getBoundingClientRect();
    const mx = ((ev.clientX - rect.left) / rect.width) * canvas.width;
    const my = ((ev.clientY - rect.top) / rect.height) * canvas.height;
    const x = Math.round((mx - PAD) / STEP);
    const y = Math.round((my - PAD) / STEP);
    if (x < 0 || x >= N || y < 0 || y >= N) return null;
    return { x, y };
  }

  canvas.addEventListener('mousemove', (ev) => {
    hoverCell = pointerToCell(ev);
    hudCursor.textContent = hoverCell ? `(${hoverCell.x}, ${hoverCell.y})` : '(--, --)';
    renderSonar();
  });

  canvas.addEventListener('mouseleave', () => {
    hoverCell = null;
    hudCursor.textContent = '(--, --)';
    renderSonar();
  });

  canvas.addEventListener('click', async (ev) => {
    const cell = pointerToCell(ev);
    if (!cell) return;

    if (activeTool === 'ping') {
      if (pingBusy) return;
      pingBusy = true;
      try {
        const res = await ctx.missionFetch('/api/challenges/echo-archive?node=sonar&action=ping', {
          method: 'POST',
          passToken: ctx.passToken,
          body: { x: cell.x, y: cell.y },
        });
        if (res.ping) {
          pings.push(res.ping);
          hudPings.textContent = String(pings.length);
          soundFX.click?.();
          renderLog();
          renderSonar();
        }
      } catch (err) {
        document.getElementById('node-feedback').style.color = 'var(--crimson)';
        document.getElementById('node-feedback').textContent = `✕ ${err.message}`;
      } finally {
        pingBusy = false;
      }
    } else {
      const chIdx = Number(activeTool.split('-')[1]);
      pins[chIdx] = { x: cell.x, y: cell.y };
      soundFX.click?.();
      updatePinLabels();
      renderSonar();
    }
  });

  // Tool mode buttons
  document.querySelectorAll('#sonar-tool-grp .ea-seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTool = btn.dataset.tool;
      document.querySelectorAll('#sonar-tool-grp .ea-seg-btn').forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      hudTool.textContent = btn.textContent;
      // Highlight matching channel card if pinning
      document.querySelectorAll('.ea-channel-card').forEach((card) => {
        card.classList.toggle('is-selected', activeTool === `pin-${card.dataset.ch}`);
      });
      soundFX.click?.();
    });
  });

  // Channel visibility buttons
  document.querySelectorAll('#sonar-vis-grp .ea-seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      visibleChannel = btn.dataset.vis;
      document.querySelectorAll('#sonar-vis-grp .ea-seg-btn').forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      soundFX.click?.();
      renderSonar();
    });
  });

  // Delay compensation sliders
  for (let k = 0; k < 3; k++) {
    const sl = document.getElementById(`sl-comp-${k}`);
    const valEl = document.getElementById(`comp-val-${k}`);
    sl.addEventListener('input', () => {
      comp[k] = Number(sl.value);
      valEl.textContent = comp[k].toFixed(1);
      renderSonar();
    });
  }

  document.getElementById('btn-clear-pings').addEventListener('click', () => {
    pings.length = 0;
    hudPings.textContent = '0';
    renderLog();
    renderSonar();
  });

  updatePinLabels();
  renderSonar();

  document.getElementById('sonar-verify-btn').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const fb = document.getElementById('node-feedback');
    if (pins.some((p) => !p)) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = '✕ Pin all three beacons (ALPHA, BETA, GAMMA) before submitting.';
      return;
    }
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/echo-archive?node=sonar', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { pins },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Tape Deck');
      if (res.coordSummary) ctx.setNote('SONAR BEACONS', res.coordSummary);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Mount Reel-to-Reel Tape Deck →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
