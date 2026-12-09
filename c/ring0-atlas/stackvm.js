import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
  escapeHtml,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'ring0-atlas',
  node: 'stackvm',
  entryLabel: 'AMD64 ABI',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Stack-VM Micro-Op Chain', 360);

  const initRegs = (ctx.data.initRegsHex || ['0000', '0000', '0000']).map((h) => parseInt(h, 16) & 0xffff);
  const targetHex = ctx.data.targetRegsHex || ['0000', '0000', '0000'];
  const consts = ctx.data.consts || { k1: 1, k2: 1, k3: 1 };
  const gadgets = ctx.data.gadgets || [];

  const fmtRegs = (arr) => arr.map((v) => v.toString(16).padStart(4, '0')).join(' · ');
  document.getElementById('vm-init').textContent = (ctx.data.initRegsHex || []).join(' · ');
  document.getElementById('vm-target').textContent = targetHex.join(' · ');

  let chain = [];

  function rol16(v, s) {
    const x = v & 0xffff;
    return (((x << s) | (x >>> (16 - s))) & 0xffff);
  }

  function stepLocal(regs, g) {
    let [r0, r1, r2] = regs;
    if (g === 'G0') r0 = (r0 ^ r1) & 0xffff;
    else if (g === 'G1') r1 = (r1 + consts.k1) & 0xffff;
    else if (g === 'G2') [r0, r2] = [r2, r0];
    else if (g === 'G3') r2 = rol16(r2, 5);
    else if (g === 'G4') r0 = (r0 + r2) & 0xffff;
    else if (g === 'G5') r1 = (r1 ^ consts.k2) & 0xffff;
    else if (g === 'G6') r2 = (r2 ^ r0) & 0xffff;
    else if (g === 'G7') r0 = Math.imul(r0, consts.k3 | 1) & 0xffff;
    return [r0, r1, r2];
  }

  function render() {
    let cur = [...initRegs];
    for (const g of chain) cur = stepLocal(cur, g);
    const liveStr = fmtRegs(cur);
    const liveEl = document.getElementById('vm-live');
    liveEl.textContent = liveStr;
    liveEl.style.color =
      chain.length === 6 && liveStr === targetHex.join(' · ') ? 'var(--mint)' : 'var(--text-primary)';

    const slotsEl = document.getElementById('vm-slots');
    slotsEl.innerHTML = Array.from({ length: 6 }, (_, i) => {
      const g = chain[i];
      if (!g) {
        return `<div class="vm-slot"><span class="muted">OP ${i + 1}</span><span class="muted" style="font-size:0.62rem">EMPTY</span></div>`;
      }
      return `
        <button type="button" class="vm-slot is-filled" data-rm="${i}">
          <span class="ice" style="font-weight:600">${escapeHtml(g)}</span>
          <span class="muted" style="font-size:0.62rem">STEP ${i + 1}</span>
        </button>
      `;
    }).join('');

    slotsEl.querySelectorAll('[data-rm]').forEach((btn) => {
      btn.addEventListener('click', () => {
        chain.splice(Number(btn.dataset.rm), 1);
        soundFX.click?.();
        render();
      });
    });
  }

  const gEl = document.getElementById('vm-gadgets');
  gEl.innerHTML = gadgets
    .map(
      (g) => `
        <button type="button" class="gadget-btn" data-g="${escapeHtml(g.id)}">
          <span class="ice" style="font-weight:600">${escapeHtml(g.id)}</span>
          <span class="muted" style="margin-left:8px">${escapeHtml(g.desc)}</span>
        </button>
      `
    )
    .join('');

  gEl.querySelectorAll('[data-g]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (chain.length >= 6) return;
      chain.push(btn.dataset.g);
      soundFX.click?.();
      render();
    });
  });

  document.getElementById('btn-clear-vm').addEventListener('click', () => {
    chain = [];
    soundFX.click?.();
    render();
  });

  document.getElementById('btn-copy-vm').addEventListener('click', () => {
    navigator.clipboard?.writeText(
      JSON.stringify(
        {
          chainLength: 6,
          initRegsHex: ctx.data.initRegsHex,
          targetRegsHex: targetHex,
          consts,
          gadgets,
        },
        null,
        2
      )
    );
    showToast({ title: 'COPIED', message: 'Copied Stack-VM spec JSON.', severity: 'info' });
  });

  document.getElementById('btn-apply-chain').addEventListener('click', () => {
    const raw = document.getElementById('vm-quick-chain').value.trim().toUpperCase();
    const parts = raw.split(/[\s,->]+/).filter((x) => /^G[0-7]$/.test(x));
    if (parts.length === 6) {
      chain = parts;
      soundFX.click?.();
      render();
    } else {
      showToast({ title: 'INVALID CHAIN', message: 'Provide exactly 6 micro-ops (G0..G7).', severity: 'error' });
    }
  });

  document.getElementById('btn-verify-vm').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const fb = document.getElementById('node-feedback');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/ring0-atlas?node=stackvm', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { chain },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Heap Arena');
      if (res.vmCheckpointHex) ctx.setNote('VM CHECKPOINT', res.vmCheckpointHex);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Coalescing Heap Arena →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });

  render();
}
