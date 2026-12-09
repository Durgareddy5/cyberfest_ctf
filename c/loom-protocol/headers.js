import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
  escapeHtml,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'loom-protocol',
  node: 'headers',
  entryLabel: 'Switchboard',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Zero-Trust Edge Policy Sandbox', 360);

  const opts = ctx.data.options || {
    tier: ['EDGE', 'CORE', 'MESH', 'ROOT'],
    region: ['AP-SOUTH', 'EU-WEST', 'US-EAST', 'JP-EAST'],
    proto: ['H2', 'H3', 'QUIC', 'GRPC'],
    cache: ['BYPASS', 'STALE', 'REVALIDATE', 'PIN'],
  };

  const state = {
    tier: opts.tier[0],
    region: opts.region[0],
    proto: opts.proto[0],
    cache: opts.cache[0],
    traceMask: 0,
  };

  const fields = [
    { key: 'tier', label: 'X-LOOM-TIER' },
    { key: 'region', label: 'X-LOOM-REGION' },
    { key: 'proto', label: 'X-LOOM-PROTO' },
    { key: 'cache', label: 'X-LOOM-CACHE' },
  ];

  const rack = document.getElementById('policy-rack');
  rack.innerHTML = fields
    .map(
      (f) => `
      <div class="lp-policy-card">
        <div class="lp-policy-label">${f.label}</div>
        <div class="lp-seg-wrap" data-field="${f.key}">
          ${opts[f.key]
            .map(
              (v, idx) =>
                `<button type="button" class="lp-seg-btn ${idx === 0 ? 'is-active' : ''}" data-val="${escapeHtml(v)}">${escapeHtml(v)}</button>`
            )
            .join('')}
        </div>
      </div>
    `
    )
    .join('');

  rack.querySelectorAll('.lp-seg-wrap').forEach((wrap) => {
    const field = wrap.dataset.field;
    wrap.querySelectorAll('.lp-seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state[field] = btn.dataset.val;
        wrap.querySelectorAll('.lp-seg-btn').forEach((b) => b.classList.remove('is-active'));
        btn.classList.add('is-active');
        soundFX.click?.();
      });
    });
  });

  const bitBank = document.getElementById('trace-bit-bank');
  function renderBits() {
    bitBank.innerHTML = [3, 2, 1, 0]
      .map((bit) => {
        const on = Boolean((state.traceMask >>> bit) & 1);
        return `
          <button type="button" class="lp-bit-btn ${on ? 'is-on' : ''}" data-bit="${bit}">
            <span>B${bit}</span>
            ${on ? '1' : '0'}
          </button>
        `;
      })
      .join('') + `<span class="font-mono ice" style="font-size:0.78rem;margin-left:6px">MASK: 0b${state.traceMask.toString(2).padStart(4, '0')}</span>`;

    bitBank.querySelectorAll('.lp-bit-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const b = Number(btn.dataset.bit);
        state.traceMask ^= 1 << b;
        soundFX.click?.();
        renderBits();
      });
    });
  }
  renderBits();

  const ledRoute = document.getElementById('led-route');
  const ledWire = document.getElementById('led-wire');
  const ledTrace = document.getElementById('led-trace');
  const logEl = document.getElementById('policy-log');
  const countEl = document.getElementById('policy-probe-count');
  let probes = 0;

  function statusClass(s) {
    if (String(s).startsWith('200')) return 'mint';
    if (String(s).startsWith('307')) return 'amber';
    return 'crimson';
  }

  document.getElementById('btn-policy-probe').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/loom-protocol?node=headers&action=probe', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { ...state },
      });
      if (probes === 0) logEl.innerHTML = '';
      probes++;
      countEl.textContent = String(probes);

      ledRoute.textContent = res.routeStatus;
      ledRoute.className = statusClass(res.routeStatus);
      ledWire.textContent = res.wireStatus;
      ledWire.className = statusClass(res.wireStatus);
      ledTrace.textContent = res.traceStatus;
      ledTrace.className = statusClass(res.traceStatus);

      const row = document.createElement('div');
      row.className = 'lp-probe-entry';
      row.innerHTML = `
        <span class="muted">#${String(probes).padStart(2, '0')}</span>
        <span>${escapeHtml(state.tier)}/${escapeHtml(state.region)} · ${escapeHtml(state.proto)}/${escapeHtml(state.cache)} · 0b${state.traceMask.toString(2).padStart(4, '0')}</span>
        <span class="${statusClass(res.routeStatus)}">[${escapeHtml(res.routeStatus)}]</span>
        <span class="${statusClass(res.wireStatus)}">[${escapeHtml(res.wireStatus)}]</span>
        <span class="${statusClass(res.traceStatus)}">[${escapeHtml(res.traceStatus)}]</span>
      `;
      logEl.prepend(row);
      if (res.allMatch) soundFX.flagCorrect();
      else soundFX.click?.();
    } catch (err) {
      showToast({ title: 'SANDBOX ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('btn-policy-auth').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const fb = document.getElementById('node-feedback');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/loom-protocol?node=headers', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { ...state },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Lissajous Scope');
      if (res.policyToken) ctx.setNote('POLICY TOKEN', res.policyToken);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Lissajous Phase-Lock Scope →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
