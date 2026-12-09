import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  scrambleText,
} from '/c/_shared/mission-core.js';

const DR = [0, 1, 0, -1];
const DC = [1, 0, -1, 0];
const REFLECT_SLASH = [3, 2, 1, 0];
const REFLECT_BACKSLASH = [1, 0, 3, 2];

const ctx = await createMissionContext({
  slug: 'parallax-vault',
  node: 'optics',
  entryLabel: 'Starfield',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Dual-Beam Optics Bench', 360);

  const bench = ctx.data.bench;
  const N = bench.gridSize || 7;
  let states = bench.initialStates.slice();

  const canvas = document.getElementById('optics-canvas');
  const g = canvas.getContext('2d');
  const statusA = document.getElementById('status-beam-a');
  const statusB = document.getElementById('status-beam-b');
  const statusMounts = document.getElementById('status-mounts');
  const readyLabel = document.getElementById('optics-ready-label');
  const verifyBtn = document.getElementById('optics-verify-btn');

  statusMounts.textContent = `${bench.mounts.length} ROTATABLE`;

  const PAD = 38;
  const CELL = (canvas.width - PAD * 2) / N;

  function cellCenter(r, c) {
    return {
      x: PAD + c * CELL + CELL * 0.5,
      y: PAD + r * CELL + CELL * 0.5,
    };
  }

  function traceBeam(start, target) {
    const baffleSet = new Set(bench.baffles.map((b) => `${b.r},${b.c}`));
    const mountMap = new Map();
    bench.mounts.forEach((m, i) => mountMap.set(`${m.r},${m.c}`, states[i]));

    let r = start.r;
    let c = start.c;
    let dir = start.dir;
    const pts = [];
    // Entry point on outer rim of start cell
    const sc = cellCenter(r, c);
    pts.push({ x: sc.x - DC[dir] * CELL * 0.52, y: sc.y - DR[dir] * CELL * 0.52 });

    const seen = new Set();
    let hitTarget = false;
    let hitBaffle = false;
    let bounces = 0;

    for (let step = 0; step < 64; step++) {
      const key = `${r},${c},${dir}`;
      if (seen.has(key)) break;
      seen.add(key);

      const ctr = cellCenter(r, c);
      pts.push(ctr);

      if (baffleSet.has(`${r},${c}`)) {
        hitBaffle = true;
        break;
      }

      if (r === target.r && c === target.c && step > 0) {
        hitTarget = true;
        break;
      }

      const mState = mountMap.get(`${r},${c}`);
      if (mState === 0) {
        dir = REFLECT_SLASH[dir];
        bounces++;
      } else if (mState === 1) {
        dir = REFLECT_BACKSLASH[dir];
        bounces++;
      }

      const nr = r + DR[dir];
      const nc = c + DC[dir];
      if (nr < 0 || nr >= N || nc < 0 || nc >= N) {
        pts.push({ x: ctr.x + DC[dir] * CELL * 0.52, y: ctr.y + DR[dir] * CELL * 0.52 });
        break;
      }
      r = nr;
      c = nc;
    }

    return { pts, hitTarget, hitBaffle, bounces };
  }

  let latestA = null;
  let latestB = null;

  function updateStatus() {
    latestA = traceBeam(bench.beamA, bench.targetA);
    latestB = traceBeam(bench.beamB, bench.targetB);

    const aOk = latestA.hitTarget && !latestA.hitBaffle && latestA.bounces >= 2;
    const bOk = latestB.hitTarget && !latestB.hitBaffle && latestB.bounces >= 2;

    statusA.textContent = aOk
      ? `LOCKED (${latestA.bounces} BOUNCES)`
      : latestA.hitBaffle
        ? 'BLOCKED BY BAFFLE'
        : 'UNALIGNED';
    statusA.className = aOk ? 'mint' : latestA.hitBaffle ? 'crimson' : 'ice';

    statusB.textContent = bOk
      ? `LOCKED (${latestB.bounces} BOUNCES)`
      : latestB.hitBaffle
        ? 'BLOCKED BY BAFFLE'
        : 'UNALIGNED';
    statusB.className = bOk ? 'mint' : latestB.hitBaffle ? 'crimson' : 'amber';

    readyLabel.textContent = aOk && bOk
      ? 'Both cavities locked — ready to authenticate'
      : 'Align both receivers to engage cavity lock';
    readyLabel.style.color = aOk && bOk ? 'var(--mint)' : 'var(--text-muted)';
  }

  updateStatus();

  canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const my = ((e.clientY - rect.top) / rect.height) * canvas.height;
    const col = Math.floor((mx - PAD) / CELL);
    const row = Math.floor((my - PAD) / CELL);
    const idx = bench.mounts.findIndex((m) => m.r === row && m.c === col);
    if (idx >= 0) {
      states[idx] = (states[idx] + 1) % 3;
      soundFX.click?.();
      updateStatus();
    }
  });

  document.getElementById('btn-reset-optics').addEventListener('click', () => {
    states = bench.initialStates.slice();
    updateStatus();
  });

  function drawLaser(trace, colorHex, glowRgba, phaseOffset, now) {
    if (!trace || trace.pts.length < 2) return;
    g.save();
    g.lineCap = 'round';
    g.lineJoin = 'round';

    // Outer glow
    g.strokeStyle = glowRgba;
    g.lineWidth = 10;
    g.beginPath();
    g.moveTo(trace.pts[0].x, trace.pts[0].y);
    for (let i = 1; i < trace.pts.length; i++) g.lineTo(trace.pts[i].x, trace.pts[i].y);
    g.stroke();

    // Inner bright beam
    g.strokeStyle = colorHex;
    g.lineWidth = 2.6;
    g.stroke();

    // Animated traveling photons along beam
    g.setLineDash([6, 18]);
    g.lineDashOffset = -((now * 0.06 + phaseOffset) % 24);
    g.strokeStyle = '#ffffff';
    g.lineWidth = 1.6;
    g.stroke();

    // Impact spark on baffle
    if (trace.hitBaffle) {
      const end = trace.pts[trace.pts.length - 1];
      g.setLineDash([]);
      g.fillStyle = '#ff5a6e';
      g.beginPath();
      g.arc(end.x, end.y, 6, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  }

  function renderBench(now) {
    g.fillStyle = '#04060a';
    g.fillRect(0, 0, canvas.width, canvas.height);

    // Grid cells
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const x = PAD + c * CELL;
        const y = PAD + r * CELL;
        g.strokeStyle = 'rgba(134, 190, 206, 0.12)';
        g.lineWidth = 1;
        g.strokeRect(x, y, CELL, CELL);
      }
    }

    // Obsidian Baffles
    for (const b of bench.baffles) {
      const x = PAD + b.c * CELL + 7;
      const y = PAD + b.r * CELL + 7;
      const w = CELL - 14;
      g.fillStyle = '#151922';
      g.strokeStyle = 'rgba(255, 90, 110, 0.45)';
      g.lineWidth = 1.5;
      g.fillRect(x, y, w, w);
      g.strokeRect(x, y, w, w);

      // Diagonal hatch
      g.strokeStyle = 'rgba(255, 90, 110, 0.25)';
      g.beginPath();
      g.moveTo(x + 6, y + 6);
      g.lineTo(x + w - 6, y + w - 6);
      g.moveTo(x + w - 6, y + 6);
      g.lineTo(x + 6, y + w - 6);
      g.stroke();
    }

    // Beams underneath mounts
    drawLaser(latestA, '#86BECE', 'rgba(134, 190, 206, 0.28)', 0, now);
    drawLaser(latestB, '#F0B45A', 'rgba(240, 180, 90, 0.28)', 11, now);

    // Emitters
    function drawEmitter(beam, color, label) {
      const ctr = cellCenter(beam.r, beam.c);
      const ex = ctr.x - DC[beam.dir] * (CELL * 0.56);
      const ey = ctr.y - DR[beam.dir] * (CELL * 0.56);
      g.fillStyle = color;
      g.beginPath();
      g.arc(ex, ey, 11, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#060709';
      g.font = '700 10px "IBM Plex Mono", monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(label, ex, ey + 0.5);
    }
    drawEmitter(bench.beamA, '#86BECE', 'λ1');
    drawEmitter(bench.beamB, '#F0B45A', 'λ2');

    // Receivers
    function drawReceiver(target, color, locked, label) {
      const ctr = cellCenter(target.r, target.c);
      const pulse = locked ? 3 * Math.sin(now * 0.008) : 0;
      g.save();
      g.strokeStyle = locked ? '#5CE1B8' : color;
      g.lineWidth = locked ? 3 : 2;
      g.beginPath();
      g.arc(ctr.x, ctr.y, 17 + pulse, 0, Math.PI * 2);
      g.stroke();
      g.fillStyle = locked ? 'rgba(92, 225, 184, 0.26)' : 'rgba(16, 19, 24, 0.9)';
      g.fill();
      g.fillStyle = locked ? '#5CE1B8' : color;
      g.font = '700 11px "IBM Plex Mono", monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(label, ctr.x, ctr.y + 0.5);
      g.restore();
    }
    drawReceiver(bench.targetA, '#86BECE', latestA?.hitTarget && !latestA?.hitBaffle && latestA?.bounces >= 2, 'R1');
    drawReceiver(bench.targetB, '#F0B45A', latestB?.hitTarget && !latestB?.hitBaffle && latestB?.bounces >= 2, 'R2');

    // Clickable Optical Mounts
    bench.mounts.forEach((m, i) => {
      const ctr = cellCenter(m.r, m.c);
      const st = states[i];

      // Outer rotary ring
      g.strokeStyle = st === 2 ? 'rgba(134, 190, 206, 0.35)' : 'rgba(240, 240, 235, 0.65)';
      g.lineWidth = 1.4;
      g.beginPath();
      g.arc(ctr.x, ctr.y, CELL * 0.36, 0, Math.PI * 2);
      g.stroke();

      if (st === 0 || st === 1) {
        const d = CELL * 0.28;
        g.strokeStyle = '#F0F0EB';
        g.lineWidth = 4.2;
        g.lineCap = 'round';
        g.beginPath();
        if (st === 0) {
          // '/'
          g.moveTo(ctr.x - d, ctr.y + d);
          g.lineTo(ctr.x + d, ctr.y - d);
        } else {
          // '\'
          g.moveTo(ctr.x - d, ctr.y - d);
          g.lineTo(ctr.x + d, ctr.y + d);
        }
        g.stroke();
      } else {
        // Transparent glass lens indicator
        g.fillStyle = 'rgba(134, 190, 206, 0.1)';
        g.beginPath();
        g.arc(ctr.x, ctr.y, CELL * 0.22, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = 'rgba(134, 190, 206, 0.5)';
        g.setLineDash([3, 3]);
        g.lineWidth = 1.2;
        g.stroke();
        g.setLineDash([]);
      }
    });

    requestAnimationFrame(renderBench);
  }

  requestAnimationFrame(renderBench);

  verifyBtn.addEventListener('click', async () => {
    const fb = document.getElementById('node-feedback');
    verifyBtn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/parallax-vault?node=optics', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { mirrorStates: states },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Audio Deck');
      if (res.opticsRelayTag) ctx.setNote('OPTICS CAVITY', res.opticsRelayTag);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(verifyBtn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Phase-Locked Audio Deck →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      verifyBtn.disabled = false;
    }
  });
}
