import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  scrambleText,
} from '/c/_shared/mission-core.js';

function unpackTile(b64, N) {
  const bin = atob(b64 || '');
  const grid = new Uint8Array(N * N);
  for (let i = 0; i < N * N; i++) {
    grid[i] = (bin.charCodeAt(i >> 3) >>> (7 - (i & 7))) & 1;
  }
  return grid;
}

function rotateTileCW(grid, N) {
  const out = new Uint8Array(N * N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      out[x * N + (N - 1 - y)] = grid[y * N + x];
    }
  }
  return out;
}

function flipTileH(grid, N) {
  const out = new Uint8Array(N * N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      out[y * N + (N - 1 - x)] = grid[y * N + x];
    }
  }
  return out;
}

const SLOT_NAMES = ['Q0 (TOP-LEFT)', 'Q1 (TOP-RIGHT)', 'Q2 (BOT-LEFT)', 'Q3 (BOT-RIGHT)'];

const ctx = await createMissionContext({
  slug: 'automaton-vault',
  node: 'mirror',
  entryLabel: 'Margolus Rewind',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Dihedral Quadrant Plaque', 360);

  const N = Number(ctx.data.tileSize || 32);
  const origTiles = (ctx.data.tiles || []).map((t) => unpackTile(t.bitsB64, N));
  let tiles = origTiles.map((t) => new Uint8Array(t));

  let selected = 0;
  let swapPending = false;

  const canvas = document.getElementById('plaque-canvas');
  const g = canvas.getContext('2d');
  const hudSlot = document.getElementById('hud-slot');
  const hudSwap = document.getElementById('hud-swap-mode');
  const btnSwap = document.getElementById('btn-q-swap');

  function renderPlaque() {
    hudSlot.textContent = SLOT_NAMES[selected];
    hudSwap.textContent = swapPending ? 'CLICK TARGET TO SWAP' : 'TRANSFORM';
    hudSwap.className = swapPending ? 'mint' : 'amber';
    btnSwap.textContent = swapPending ? 'Cancel Swap' : '⇅ Swap Slot';

    const W = canvas.width;
    const SCALE = W / (N * 2); // 6px per pixel

    g.fillStyle = '#03060a';
    g.fillRect(0, 0, W, W);

    for (let q = 0; q < 4; q++) {
      const qr = Math.floor(q / 2);
      const qc = q % 2;
      const ox = qc * N * SCALE;
      const oy = qr * N * SCALE;
      const grid = tiles[q];

      for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
          if (grid[y * N + x]) {
            g.fillStyle = '#9fe2f5';
            g.fillRect(ox + x * SCALE, oy + y * SCALE, SCALE, SCALE);
          }
        }
      }

      // Highlight selected quadrant rim
      g.strokeStyle = q === selected ? (swapPending ? '#5CE1B8' : '#F0B45A') : 'rgba(134, 190, 206, 0.18)';
      g.lineWidth = q === selected ? 2.6 : 1;
      g.strokeRect(ox + 1.5, oy + 1.5, N * SCALE - 3, N * SCALE - 3);
    }
  }

  renderPlaque();

  canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const my = ((e.clientY - rect.top) / rect.height) * canvas.height;
    const qc = mx < canvas.width * 0.5 ? 0 : 1;
    const qr = my < canvas.height * 0.5 ? 0 : 1;
    const q = qr * 2 + qc;

    if (swapPending && q !== selected) {
      [tiles[selected], tiles[q]] = [tiles[q], tiles[selected]];
      selected = q;
      swapPending = false;
    } else {
      selected = q;
      swapPending = false;
    }
    soundFX.click?.();
    renderPlaque();
  });

  document.getElementById('btn-q-rot').addEventListener('click', () => {
    tiles[selected] = rotateTileCW(tiles[selected], N);
    swapPending = false;
    soundFX.click?.();
    renderPlaque();
  });

  document.getElementById('btn-q-flip').addEventListener('click', () => {
    tiles[selected] = flipTileH(tiles[selected], N);
    swapPending = false;
    soundFX.click?.();
    renderPlaque();
  });

  btnSwap.addEventListener('click', () => {
    swapPending = !swapPending;
    renderPlaque();
  });

  document.getElementById('btn-q-reset').addEventListener('click', () => {
    tiles = origTiles.map((t) => new Uint8Array(t));
    swapPending = false;
    renderPlaque();
  });

  document.getElementById('mirror-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const code = document.getElementById('plaque-code-in').value.trim().toUpperCase();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('mirror-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/automaton-vault?node=mirror', {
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
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'VM ROM');
      if (res.plaqueCode) ctx.setNote('PLAQUE CODE', res.plaqueCode);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Unmarked VM ROM Oracle →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
