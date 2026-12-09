import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  scrambleText,
} from '/c/_shared/mission-core.js';

function margolusInvStep(grid, W, H, rule, offset) {
  const out = new Uint8Array(grid.length);
  for (let y = 0; y < H; y += 2) {
    for (let x = 0; x < W; x += 2) {
      const r0 = (y + offset) % H;
      const r1 = (y + offset + 1) % H;
      const c0 = (x + offset) % W;
      const c1 = (x + offset + 1) % W;

      const tl = grid[r0 * W + c0];
      const tr = grid[r0 * W + c1];
      const br = grid[r1 * W + c1];
      const bl = grid[r1 * W + c0];

      let dirCW;
      if (rule === 0) dirCW = false;
      else if (rule === 1) dirCW = true;
      else dirCW = ((tl + tr + br + bl) & 1) === 0;

      if (dirCW) {
        out[r0 * W + c0] = bl;
        out[r0 * W + c1] = tl;
        out[r1 * W + c1] = tr;
        out[r1 * W + c0] = br;
      } else {
        out[r0 * W + c0] = tr;
        out[r0 * W + c1] = br;
        out[r1 * W + c1] = bl;
        out[r1 * W + c0] = tl;
      }
    }
  }
  return out;
}

const ctx = await createMissionContext({
  slug: 'automaton-vault',
  node: 'ingress',
  entryLabel: 'Margolus Rewind',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Margolus Lattice Rewind', 360);

  const W = Number(ctx.data.width || 56);
  const H = Number(ctx.data.height || 28);
  const bin = atob(ctx.data.bitsB64 || '');
  const initialGrid = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    initialGrid[i] = (bin.charCodeAt(i >> 3) >>> (7 - (i & 7))) & 1;
  }

  const canvas = document.getElementById('lattice-canvas');
  const SCALE = 12;
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  const g = canvas.getContext('2d');

  const slSteps = document.getElementById('sl-steps');
  const hudRule = document.getElementById('hud-rule');
  const hudSteps = document.getElementById('hud-steps');

  const RULE_NAMES = ['RULE α (CW)', 'RULE β (CCW)', 'RULE γ (PARITY)'];
  let rule = 0;
  let steps = 0;

  function renderLattice() {
    hudRule.textContent = RULE_NAMES[rule];
    hudSteps.textContent = String(steps);

    let cur = initialGrid;
    // All forward step counts are even, so reverse starts at parity 1 -> 0 -> 1 ...
    for (let k = 0; k < steps; k++) {
      cur = margolusInvStep(cur, W, H, rule, (1 + k) & 1);
    }

    g.fillStyle = '#03060a';
    g.fillRect(0, 0, canvas.width, canvas.height);

    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (cur[y * W + x]) {
          g.fillStyle = '#5CE1B8';
          g.fillRect(x * SCALE + 1, y * SCALE + 1, SCALE - 2, SCALE - 2);
        } else {
          g.fillStyle = '#0a0f16';
          g.fillRect(x * SCALE + 2, y * SCALE + 2, SCALE - 4, SCALE - 4);
        }
      }
    }
  }

  document.querySelectorAll('#margolus-rule-grp .av-seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      rule = Number(btn.dataset.rule || 0);
      document.querySelectorAll('#margolus-rule-grp .av-seg-btn').forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      soundFX.click?.();
      renderLattice();
    });
  });

  slSteps.addEventListener('input', () => {
    steps = Number(slSteps.value);
    renderLattice();
  });

  renderLattice();

  document.getElementById('ingress-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const code = document.getElementById('lattice-code-in').value.trim().toUpperCase();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('ingress-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/automaton-vault?node=ingress', {
        method: 'POST',
        body: { code },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Stack VM');
      if (res.latticeCode) ctx.setNote('LATTICE CODE', res.latticeCode);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Stack-Machine Tape Assembler →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
