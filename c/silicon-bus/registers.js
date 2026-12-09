import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  scrambleText,
  escapeHtml,
} from '/c/_shared/mission-core.js';

function rotl8(v, r) {
  const s = r & 7;
  return (((v << s) | (v >>> (8 - s))) & 0xff) >>> 0;
}

function stepOp(regs, op) {
  const r = regs.slice();
  const d = op.dst;
  const s = op.src;
  const imm = op.imm || 0;
  if (op.kind === 'ADD_R') r[d] = (r[d] + r[s]) & 0xff;
  else if (op.kind === 'SUB_R') r[d] = (r[d] - r[s] + 256) & 0xff;
  else if (op.kind === 'XOR_R') r[d] = (r[d] ^ r[s]) & 0xff;
  else if (op.kind === 'ROTL') r[d] = rotl8(r[d], imm);
  else if (op.kind === 'ADD_I') r[d] = (r[d] + imm) & 0xff;
  else if (op.kind === 'XOR_I') r[d] = (r[d] ^ imm) & 0xff;
  return r;
}

function hex2(n) {
  return `0x${(n & 0xff).toString(16).toUpperCase().padStart(2, '0')}`;
}

const ctx = await createMissionContext({
  slug: 'silicon-bus',
  node: 'registers',
  entryLabel: 'Logic Analyzer',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Micro-ALU Pipeline Debugger', 360);

  const initRegs = ctx.data.initRegs || [0, 0, 0, 0];
  const targetRegs = ctx.data.targetRegs || [0, 0, 0, 0];
  const ops = ctx.data.ops || [];
  let order = [0, 1, 2, 3, 4, 5];

  document.getElementById('hud-init-regs').textContent = initRegs.map(hex2).join(' · ');

  const regStrip = document.getElementById('reg-strip');
  const opList = document.getElementById('op-list');
  const hudMatch = document.getElementById('hud-reg-match');
  const statusLabel = document.getElementById('alu-status-label');

  function render() {
    let regs = initRegs.slice();
    const snapshots = [];
    for (const idx of order) {
      regs = stepOp(regs, ops[idx]);
      snapshots.push(regs.slice());
    }

    let matched = 0;
    regStrip.innerHTML = [0, 1, 2, 3]
      .map((i) => {
        const ok = regs[i] === targetRegs[i];
        if (ok) matched++;
        return `
          <div class="sb-reg-card" style="border-color:${ok ? 'var(--mint-border)' : 'var(--hairline)'}">
            <span>REGISTER R${i}</span>
            <strong class="${ok ? 'mint' : 'ice'}">${hex2(regs[i])}</strong>
            <div class="reg-target">TARGET: ${hex2(targetRegs[i])}</div>
          </div>
        `;
      })
      .join('');

    hudMatch.textContent = `${matched} / 4`;
    hudMatch.className = matched === 4 ? 'mint' : 'amber';
    statusLabel.textContent = matched === 4
      ? 'All 4 registers locked on target — ready to commit!'
      : 'Align all 4 halted registers to target hex';
    statusLabel.style.color = matched === 4 ? 'var(--mint)' : 'var(--text-muted)';

    opList.innerHTML = order
      .map((opIdx, slot) => {
        const op = ops[opIdx];
        const snap = snapshots[slot].map(hex2).join(' ');
        return `
          <div class="sb-op-row">
            <div>
              <span class="muted" style="margin-right:10px">${slot + 1}.</span>
              <strong class="ice">${escapeHtml(op.label)}</strong>
            </div>
            <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap">
              <span class="muted" style="font-size:0.7rem">[${snap}]</span>
              <div class="op-btns">
                <button type="button" data-slot="${slot}" data-dir="-1" ${slot === 0 ? 'disabled' : ''}>▲</button>
                <button type="button" data-slot="${slot}" data-dir="1" ${slot === 5 ? 'disabled' : ''}>▼</button>
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    opList.querySelectorAll('button[data-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slot = Number(btn.dataset.slot);
        const dir = Number(btn.dataset.dir);
        const swap = slot + dir;
        if (swap < 0 || swap >= 6) return;
        [order[slot], order[swap]] = [order[swap], order[slot]];
        soundFX.click?.();
        render();
      });
    });
  }

  render();

  document.getElementById('btn-reset-ops').addEventListener('click', () => {
    order = [0, 1, 2, 3, 4, 5];
    render();
  });

  document.getElementById('alu-verify-btn').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const fb = document.getElementById('node-feedback');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/silicon-bus?node=registers', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { order },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'JTAG Port');
      if (res.aluTag) ctx.setNote('MICRO-ALU', res.aluTag);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter JTAG Boundary-Scan Port →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
