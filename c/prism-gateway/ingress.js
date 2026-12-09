import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
  escapeHtml,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'prism-gateway',
  node: 'ingress',
  entryLabel: 'Edge Pipeline',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Edge Middleware Pipeline', 360);

  const seedState = parseInt(ctx.data.seedStateHex, 16) >>> 0;
  const targetHex = ctx.data.targetStateHex;
  const modules = ctx.data.modules || [];
  const byId = Object.fromEntries(modules.map((m) => [m.id, m]));

  document.getElementById('mw-seed').textContent = `0x${ctx.data.seedStateHex}`;
  document.getElementById('mw-target').textContent = `0x${targetHex}`;

  let pipeOrder = [];

  function stepLocal(state, mw) {
    const v = state >>> 0;
    if (mw.op === 'ADD') return (v + mw.arg) >>> 0;
    if (mw.op === 'XOR') return (v ^ mw.arg) >>> 0;
    if (mw.op === 'MUL') return Math.imul(v, mw.arg | 1) >>> 0;
    if (mw.op === 'ROL') return (((v << (mw.arg & 31)) | (v >>> (32 - (mw.arg & 31)))) >>> 0);
    if (mw.op === 'SWAP16') return (((v & 0xffff) << 16) | (v >>> 16)) >>> 0;
    if (mw.op === 'AFFINE') return (Math.imul(v, mw.arg | 1) + mw.arg2) >>> 0;
    if (mw.op === 'MIX') return ((v ^ (v >>> 11)) + mw.arg) >>> 0;
    return v;
  }

  function render() {
    let st = seedState;
    const stepHex = [];
    for (const id of pipeOrder) {
      st = stepLocal(st, byId[id]);
      stepHex.push(st.toString(16).padStart(8, '0'));
    }
    const liveHex = st.toString(16).padStart(8, '0');
    const liveEl = document.getElementById('mw-live');
    liveEl.textContent = `0x${liveHex}`;
    liveEl.style.color =
      pipeOrder.length === 7 && liveHex === targetHex ? 'var(--mint)' : 'var(--text-primary)';

    const slotsEl = document.getElementById('pipe-slots');
    slotsEl.innerHTML = Array.from({ length: 7 }, (_, i) => {
      const id = pipeOrder[i];
      if (!id) {
        return `<div class="pipe-slot"><span class="muted">HOP ${i + 1}</span><span class="muted" style="font-size:0.62rem">EMPTY</span></div>`;
      }
      return `
        <button type="button" class="pipe-slot is-filled" data-rm="${i}">
          <span class="ice" style="font-weight:600">${escapeHtml(id)}</span>
          <span class="muted" style="font-size:0.62rem">0x${stepHex[i]}</span>
        </button>
      `;
    }).join('');

    slotsEl.querySelectorAll('[data-rm]').forEach((btn) => {
      btn.addEventListener('click', () => {
        pipeOrder.splice(Number(btn.dataset.rm), 1);
        soundFX.click?.();
        render();
      });
    });

    const used = new Set(pipeOrder);
    const poolEl = document.getElementById('mw-pool');
    poolEl.innerHTML = modules
      .map((m) => {
        const argInfo =
          m.op === 'AFFINE'
            ? `arg=0x${(m.arg >>> 0).toString(16)}, arg2=0x${(m.arg2 >>> 0).toString(16)}`
            : `arg=0x${(m.arg >>> 0).toString(16)}`;
        return `
          <button type="button" class="mw-card" data-mw="${escapeHtml(m.id)}" ${used.has(m.id) ? 'disabled' : ''}>
            <div style="display:flex;justify-content:space-between;align-items:center">
              <span class="font-mono ice" style="font-size:0.8rem;font-weight:600">${escapeHtml(m.id)} · ${escapeHtml(m.name)}</span>
              <span class="font-mono muted" style="font-size:0.68rem">${escapeHtml(m.op)}</span>
            </div>
            <div class="font-mono muted" style="font-size:0.71rem;margin-top:5px">${escapeHtml(m.desc)} (${escapeHtml(argInfo)})</div>
          </button>
        `;
      })
      .join('');

    poolEl.querySelectorAll('[data-mw]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (pipeOrder.length >= 7) return;
        pipeOrder.push(btn.dataset.mw);
        soundFX.click?.();
        render();
      });
    });
  }

  document.getElementById('btn-clear-pipe').addEventListener('click', () => {
    pipeOrder = [];
    soundFX.click?.();
    render();
  });

  document.getElementById('btn-copy-pipe').addEventListener('click', () => {
    navigator.clipboard?.writeText(
      JSON.stringify({ seedStateHex: ctx.data.seedStateHex, targetStateHex: targetHex, modules }, null, 2)
    );
    showToast({ title: 'COPIED', message: 'Copied 7-stage middleware spec JSON.', severity: 'info' });
  });

  document.getElementById('btn-apply-order').addEventListener('click', () => {
    const raw = document.getElementById('mw-quick-order').value.trim().toUpperCase();
    const ids = raw.split(/[\s,->]+/).filter((x) => byId[x]);
    if (ids.length === 7 && new Set(ids).size === 7) {
      pipeOrder = ids;
      soundFX.click?.();
      render();
    } else {
      showToast({ title: 'INVALID ORDER', message: 'Provide all 7 unique IDs MW0..MW6.', severity: 'error' });
    }
  });

  document.getElementById('btn-verify-pipe').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const fb = document.getElementById('node-feedback');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/prism-gateway?node=ingress', {
        method: 'POST',
        body: { order: pipeOrder },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'HPACK Stream');
      if (res.edgeTenant) ctx.setNote('EDGE TENANT', res.edgeTenant);
      if (res.headerSalt) ctx.setNote('HEADER SALT', res.headerSalt);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter HTTP/2 HPACK Stream →');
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
