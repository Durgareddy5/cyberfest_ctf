import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'wasm-labyrinth',
  node: 'ingress',
  entryLabel: 'Automaton',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Reversible Cellular Automaton', 360);

  const ruleNum = Number(ctx.data.ruleNum || 110);
  const row5Hex = ctx.data.row5Hex || '0000';
  const row6Hex = ctx.data.row6Hex || '0000';

  document.getElementById('ca-rule').textContent = `Rule ${ruleNum}`;
  document.getElementById('ca-r5').textContent = `0x${row5Hex}`;
  document.getElementById('ca-r6').textContent = `0x${row6Hex}`;

  const canvas = document.getElementById('ca-canvas');
  const g2d = canvas.getContext('2d');
  const r0In = document.getElementById('ca-r0-in');
  const r1In = document.getElementById('ca-r1-in');
  const liveStatus = document.getElementById('ca-live-status');

  function applyRule(cur) {
    let out = 0;
    for (let i = 0; i < 16; i++) {
      const l = (cur >>> ((i + 1) & 15)) & 1;
      const m = (cur >>> i) & 1;
      const r = (cur >>> ((i + 15) & 15)) & 1;
      if ((ruleNum >>> ((l << 2) | (m << 1) | r)) & 1) out |= 1 << i;
    }
    return out & 0xffff;
  }

  function drawLattice(r0, r1) {
    const rows = [r0 & 0xffff, r1 & 0xffff];
    for (let s = 0; s < 5; s++) {
      rows.push((rows[rows.length - 2] ^ applyRule(rows[rows.length - 1])) & 0xffff);
    }

    const w = canvas.width;
    const h = canvas.height;
    g2d.clearRect(0, 0, w, h);

    const padX = 72;
    const padY = 18;
    const cellW = (w - padX - 24) / 16;
    const cellH = (h - padY * 2) / 7;

    for (let y = 0; y < 7; y++) {
      g2d.font = '600 11px "IBM Plex Mono", monospace';
      g2d.fillStyle = y >= 5 ? '#5ce1b8' : '#86bece';
      g2d.fillText(`R${y} 0x${rows[y].toString(16).padStart(4, '0')}`, 8, padY + y * cellH + cellH * 0.65);

      for (let bit = 15; bit >= 0; bit--) {
        const col = 15 - bit;
        const on = (rows[y] >>> bit) & 1;
        const x = padX + col * cellW;
        const cy = padY + y * cellH;
        g2d.fillStyle = on ? (y >= 5 ? '#5ce1b8' : '#86bece') : 'rgba(255,255,255,0.04)';
        g2d.fillRect(x + 2, cy + 3, cellW - 4, cellH - 6);
      }
    }

    const got5 = rows[5].toString(16).padStart(4, '0');
    const got6 = rows[6].toString(16).padStart(4, '0');
    if (got5 === row5Hex && got6 === row6Hex) {
      liveStatus.innerHTML = '<span class="mint">● EXACT MATCH ON ROW 5 & ROW 6 — READY TO VERIFY</span>';
    } else {
      liveStatus.textContent = `Simulated Row 5 = 0x${got5}, Row 6 = 0x${got6} (target 0x${row5Hex}, 0x${row6Hex})`;
    }
  }

  const refresh = () => {
    const a = parseInt(r0In.value.trim().replace(/^0x/i, '') || '0', 16) || 0;
    const b = parseInt(r1In.value.trim().replace(/^0x/i, '') || '0', 16) || 0;
    drawLattice(a, b);
  };
  r0In.addEventListener('input', refresh);
  r1In.addEventListener('input', refresh);

  document.getElementById('btn-copy-ca').addEventListener('click', () => {
    navigator.clipboard?.writeText(JSON.stringify({ ruleNum, steps: 5, row5Hex, row6Hex }, null, 2));
    showToast({ title: 'COPIED', message: 'Copied cellular automaton parameters JSON.', severity: 'info' });
  });

  document.getElementById('ca-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const row0Hex = r0In.value.trim();
    const row1Hex = r1In.value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('ca-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/wasm-labyrinth?node=ingress', {
        method: 'POST',
        body: { row0Hex, row1Hex },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Weighted DFA');
      if (res.moduleId) ctx.setNote('MODULE ID', res.moduleId);
      if (res.vmSaltHex) ctx.setNote('VM SALT', res.vmSaltHex);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Weighted DFA License Verifier →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });

  drawLattice(0, 0);
}
