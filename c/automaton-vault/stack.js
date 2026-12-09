import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  scrambleText,
  escapeHtml,
} from '/c/_shared/mission-core.js';

function evalTape(initStack, constVal, tape) {
  const st = initStack.slice();
  const rows = [{ op: 'INIT', stack: st.slice() }];
  for (const op of tape) {
    if (op === 'DUP') {
      if (st.length < 1) return { ok: false, error: 'UNDERFLOW on DUP', rows, stack: st };
      st.push(st[st.length - 1]);
    } else if (op === 'ADD') {
      if (st.length < 2) return { ok: false, error: 'UNDERFLOW on ADD', rows, stack: st };
      const b = st.pop(), a = st.pop();
      st.push((a + b) & 0xffff);
    } else if (op === 'SUB') {
      if (st.length < 2) return { ok: false, error: 'UNDERFLOW on SUB', rows, stack: st };
      const b = st.pop(), a = st.pop();
      st.push((a - b + 65536) & 0xffff);
    } else if (op === 'MUL3') {
      if (st.length < 1) return { ok: false, error: 'UNDERFLOW on MUL3', rows, stack: st };
      st[st.length - 1] = (st[st.length - 1] * 3) & 0xffff;
    } else if (op === 'XOR_C') {
      if (st.length < 1) return { ok: false, error: 'UNDERFLOW on XOR_C', rows, stack: st };
      st[st.length - 1] = (st[st.length - 1] ^ constVal) & 0xffff;
    } else if (op === 'SWAP') {
      if (st.length < 2) return { ok: false, error: 'UNDERFLOW on SWAP', rows, stack: st };
      const n = st.length;
      [st[n - 1], st[n - 2]] = [st[n - 2], st[n - 1]];
    }
    rows.push({ op, stack: st.slice() });
  }
  return { ok: true, rows, stack: st };
}

const ctx = await createMissionContext({
  slug: 'automaton-vault',
  node: 'stack',
  entryLabel: 'Margolus Rewind',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Stack-Machine Tape Assembler', 360);

  const initStack = ctx.data.initStack || [10, 20];
  const constVal = Number(ctx.data.constVal || 0);
  const targetTop = Number(ctx.data.targetTop || 0);
  const tapeLen = Number(ctx.data.tapeLen || 5);

  document.getElementById('st-init').textContent = `[ ${initStack.join(', ')} ]`;
  document.getElementById('st-const').textContent = `${constVal} (0x${constVal.toString(16).toUpperCase().padStart(2, '0')})`;
  document.getElementById('st-target').textContent = `${targetTop} (0x${targetTop.toString(16).toUpperCase().padStart(4, '0')})`;

  const tape = [];
  const slotsEl = document.getElementById('tape-slots');
  const traceEl = document.getElementById('vm-trace-log');
  const statusLbl = document.getElementById('stack-status-lbl');

  function render() {
    slotsEl.innerHTML = Array.from({ length: tapeLen }, (_, i) => {
      const op = tape[i];
      return `<div class="av-tape-slot ${op ? 'is-filled' : ''}" data-slot="${i}">${op ? escapeHtml(op) : `SLOT ${i + 1}`}</div>`;
    }).join('');

    slotsEl.querySelectorAll('.av-tape-slot').forEach((el) => {
      el.addEventListener('click', () => {
        const idx = Number(el.dataset.slot);
        if (idx < tape.length) {
          tape.splice(idx, 1);
          soundFX.click?.();
          render();
        }
      });
    });

    const res = evalTape(initStack, constVal, tape);
    traceEl.innerHTML = res.rows
      .map(
        (r, i) => `
        <div class="av-probe-entry">
          <span class="muted">T${i}</span>
          <strong class="amber" style="min-width:60px">${escapeHtml(r.op)}</strong>
          <span>→ [ <strong class="ice">${r.stack.join(', ')}</strong> ]</span>
        </div>
      `
      )
      .join('') + (res.ok ? '' : `<div class="crimson">✕ ${escapeHtml(res.error)}</div>`);

    const solved = res.ok && tape.length === tapeLen && res.stack.length === 1 && res.stack[0] === targetTop;
    statusLbl.textContent = solved
      ? `Target ${targetTop} reached at depth 1 — ready to commit!`
      : `Current top: ${res.stack.length ? res.stack[res.stack.length - 1] : 'EMPTY'} (depth ${res.stack.length})`;
    statusLbl.style.color = solved ? 'var(--mint)' : 'var(--text-muted)';
  }

  document.querySelectorAll('#opcode-bar .av-op-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (tape.length >= tapeLen) return;
      tape.push(btn.dataset.op);
      soundFX.click?.();
      render();
    });
  });

  document.getElementById('btn-clear-tape').addEventListener('click', () => {
    tape.length = 0;
    render();
  });

  render();

  document.getElementById('stack-verify-btn').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const fb = document.getElementById('node-feedback');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/automaton-vault?node=stack', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { tape },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'DTMF Keypad');
      if (res.stackTag) ctx.setNote('STACK TAPE', res.stackTag);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter DTMF Keypad Intercept →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
