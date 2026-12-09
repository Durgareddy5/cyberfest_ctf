import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
  escapeHtml,
} from '/c/_shared/mission-core.js';

const CABLE_COLORS = ['#86BECE', '#F0B45A', '#5CE1B8', '#c8a6ff'];

const ctx = await createMissionContext({
  slug: 'enigma-forge',
  node: 'plugboard',
  entryLabel: 'Cipher Disk',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Steckerbrett Patch Switchboard', 360);

  const labels = ctx.data.socketLabels || ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  // Involution array partner[i] = j (initially A-B, C-D, E-F, G-H)
  let partner = [1, 0, 3, 2, 5, 4, 7, 6];
  let selectedSocket = -1;
  let pulseCount = 0;

  const canvas = document.getElementById('plugboard-canvas');
  const g = canvas.getContext('2d');
  const hudMatched = document.getElementById('hud-pb-matched');
  const hudPulses = document.getElementById('hud-pb-pulses');
  const logEl = document.getElementById('pb-log');

  // Arrange 8 sockets in a sleek arched switchboard row (4 top, 4 bottom)
  const sockets = [
    { x: 110, y: 74 }, { x: 265, y: 74 }, { x: 415, y: 74 }, { x: 570, y: 74 },
    { x: 110, y: 196 }, { x: 265, y: 196 }, { x: 415, y: 196 }, { x: 570, y: 196 },
  ];

  function currentPairs() {
    const out = [];
    const seen = new Set();
    for (let i = 0; i < 8; i++) {
      if (seen.has(i)) continue;
      const j = partner[i];
      seen.add(i); seen.add(j);
      out.push(i < j ? [i, j] : [j, i]);
    }
    return out;
  }

  function connectPair(a, b) {
    if (a === b || partner[a] === b) return;
    const oldA = partner[a];
    const oldB = partner[b];
    partner[a] = b;
    partner[b] = a;
    partner[oldA] = oldB;
    partner[oldB] = oldA;
  }

  function renderBoard() {
    const W = canvas.width;
    const H = canvas.height;
    g.fillStyle = '#04060a';
    g.fillRect(0, 0, W, H);

    // Subtle brass faceplate border
    g.strokeStyle = 'rgba(232, 197, 107, 0.25)';
    g.lineWidth = 1.5;
    g.strokeRect(16, 16, W - 32, H - 32);

    // Draw 4 braided bezier patch cables
    const pairs = currentPairs();
    pairs.forEach(([a, b], idx) => {
      const pa = sockets[a];
      const pb = sockets[b];
      const col = CABLE_COLORS[idx % CABLE_COLORS.length];
      const mx = (pa.x + pb.x) * 0.5;
      const sag = pa.y === pb.y ? (pa.y < 130 ? -42 : 42) : 0;
      const my = (pa.y + pb.y) * 0.5 + sag + (idx - 1.5) * 14;

      g.save();
      g.strokeStyle = col;
      g.globalAlpha = 0.22;
      g.lineWidth = 11;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(pa.x, pa.y);
      g.quadraticCurveTo(mx, my, pb.x, pb.y);
      g.stroke();

      g.globalAlpha = 0.92;
      g.lineWidth = 3.4;
      g.stroke();
      g.restore();
    });

    // Draw 8 brass sockets
    sockets.forEach((s, i) => {
      const isSel = i === selectedSocket;
      g.fillStyle = isSel ? 'rgba(92, 225, 184, 0.22)' : '#10141c';
      g.strokeStyle = isSel ? '#5CE1B8' : '#e0ba6c';
      g.lineWidth = isSel ? 3 : 2;
      g.beginPath();
      g.arc(s.x, s.y, 24, 0, Math.PI * 2);
      g.fill();
      g.stroke();

      // Inner plug jack
      g.fillStyle = '#05070b';
      g.beginPath();
      g.arc(s.x, s.y, 10, 0, Math.PI * 2);
      g.fill();

      g.fillStyle = isSel ? '#5CE1B8' : '#f0ece0';
      g.font = '700 13px "IBM Plex Mono", monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(labels[i], s.x, s.y + (i < 4 ? -36 : 36));
    });
  }

  renderBoard();

  canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const my = ((e.clientY - rect.top) / rect.height) * canvas.height;
    const hit = sockets.findIndex((s) => Math.hypot(mx - s.x, my - s.y) <= 30);
    if (hit < 0) return;

    if (selectedSocket < 0) {
      selectedSocket = hit;
    } else if (selectedSocket === hit) {
      selectedSocket = -1;
    } else {
      connectPair(selectedSocket, hit);
      selectedSocket = -1;
    }
    soundFX.click?.();
    renderBoard();
  });

  document.getElementById('btn-pb-reset').addEventListener('click', () => {
    partner = [1, 0, 3, 2, 5, 4, 7, 6];
    selectedSocket = -1;
    renderBoard();
  });

  document.getElementById('btn-pb-pulse').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const pairs = currentPairs();
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/enigma-forge?node=plugboard&action=test', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { pairs },
      });
      if (pulseCount === 0) logEl.innerHTML = '';
      pulseCount++;
      hudPulses.textContent = String(pulseCount);
      hudMatched.textContent = `${res.matched} / 4`;
      hudMatched.className = res.matched === 4 ? 'mint' : res.matched >= 2 ? 'ice' : 'amber';

      const pairStr = pairs.map(([a, b]) => `${labels[a]}↔${labels[b]}`).join('  ');
      const row = document.createElement('div');
      row.className = 'ef-probe-entry';
      row.innerHTML = `
        <span class="muted">#${String(pulseCount).padStart(2, '0')}</span>
        <span class="ice">${escapeHtml(pairStr)}</span>
        <span class="muted">→</span>
        <strong class="${res.matched === 4 ? 'mint' : 'amber'}">MATCHED ${res.matched}/4</strong>
      `;
      logEl.prepend(row);
      if (res.solved) soundFX.flagCorrect();
      else soundFX.click?.();
    } catch (err) {
      showToast({ title: 'PULSE ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('btn-pb-lock').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const fb = document.getElementById('node-feedback');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/enigma-forge?node=plugboard', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { pairs: currentPairs() },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Harmonic Chord');
      if (res.plugboardTag) ctx.setNote('STECKERBRETT', res.plugboardTag);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Crystal Harmonic Chord Bench →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
