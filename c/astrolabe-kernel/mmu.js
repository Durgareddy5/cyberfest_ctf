import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  scrambleText,
} from '/c/_shared/mission-core.js';

function hex3(v) {
  return `0x${Number(v).toString(16).toUpperCase().padStart(3, '0')}`;
}

const ctx = await createMissionContext({
  slug: 'astrolabe-kernel',
  node: 'mmu',
  entryLabel: 'L1 Cache Lab',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), '2-Level Virtual-Memory MMU Patchboard', 360);

  const vectors = Array.isArray(ctx.data.vectors) ? ctx.data.vectors : [];
  let activePtFrame = 0;

  let pd = Array.from({ length: 8 }, () => ({ present: false, ptFrame: 0 }));
  let ptFrames = Array.from({ length: 4 }, () =>
    Array.from({ length: 8 }, () => ({ present: false, writable: false, exec: false, pfn: 0 }))
  );

  const vecGrid = document.getElementById('mmu-vectors-grid');
  const pdMount = document.getElementById('pd-rows-mount');
  const ptMount = document.getElementById('pt-rows-mount');
  const hudPass = document.getElementById('hud-mmu-pass');
  const hudWx = document.getElementById('hud-wx');

  function evalLocal() {
    let wxBad = false;
    for (let f = 0; f < 4; f++) {
      for (let i = 0; i < 8; i++) {
        const e = ptFrames[f][i];
        if (e.present && e.writable && e.exec) wxBad = true;
      }
    }
    const res = vectors.map((v) => {
      const pdeI = (v.va >>> 9) & 7;
      const pteI = (v.va >>> 6) & 7;
      const off = v.va & 0x3f;
      const pde = pd[pdeI];
      if (!pde.present) {
        return { status: 'PAGE_FAULT', pa: null, pass: !wxBad && v.expectStatus === 'PAGE_FAULT' };
      }
      const pte = ptFrames[pde.ptFrame][pteI];
      if (!pte.present) {
        return { status: 'PAGE_FAULT', pa: null, pass: !wxBad && v.expectStatus === 'PAGE_FAULT' };
      }
      if (v.access === 'W' && !pte.writable) {
        return { status: 'PERM_DENIED', pa: null, pass: !wxBad && v.expectStatus === 'PERM_DENIED' };
      }
      if (v.access === 'X' && !pte.exec) {
        return { status: 'PERM_DENIED', pa: null, pass: !wxBad && v.expectStatus === 'PERM_DENIED' };
      }
      const pa = ((pte.pfn & 7) << 6) | off;
      return { status: 'ALLOW', pa, pass: !wxBad && v.expectStatus === 'ALLOW' && pa === v.expectPa };
    });
    return { wxBad, res };
  }

  function renderVectors() {
    const { wxBad, res } = evalLocal();
    const passCnt = res.filter((r) => r.pass).length;
    hudPass.textContent = `${passCnt} / ${vectors.length}`;
    hudWx.textContent = wxBad ? 'VIOLATION (W+X)' : 'CLEAN';
    hudWx.style.color = wxBad ? 'var(--crimson)' : 'var(--mint)';

    vecGrid.innerHTML = vectors
      .map((v, i) => {
        const r = res[i];
        const expectTxt = v.expectStatus === 'ALLOW' ? `ALLOW → ${hex3(v.expectPa)}` : v.expectStatus;
        const gotTxt = r.status === 'ALLOW' ? `ALLOW → ${hex3(r.pa)}` : r.status;
        return `
          <div class="ak-vec-card ${r.pass ? 'is-pass' : 'is-fail'}">
            <div style="display:flex;justify-content:space-between">
              <strong class="ice">${v.id} · ${v.label}</strong>
              <span class="${r.pass ? 'mint' : 'crimson'}">${r.pass ? 'PASS' : 'FAIL'}</span>
            </div>
            <div>VA <strong>${hex3(v.va)}</strong> [${v.access}] · EXP: <span class="amber">${expectTxt}</span></div>
            <div class="muted">BUS: ${gotTxt}</div>
          </div>
        `;
      })
      .join('');
  }

  function renderPd() {
    pdMount.innerHTML = '';
    for (let i = 0; i < 8; i++) {
      const e = pd[i];
      const row = document.createElement('div');
      row.className = 'ak-mmu-row';
      row.innerHTML = `
        <span class="ice">PD[${i}]</span>
        <button type="button" class="ak-mini-btn ${e.present ? 'is-on' : ''}">${e.present ? 'P=1' : 'P=0'}</button>
        <select class="ak-mini-select">
          ${[0, 1, 2, 3].map((f) => `<option value="${f}" ${e.ptFrame === f ? 'selected' : ''}>PT${f}</option>`).join('')}
        </select>
      `;
      row.querySelector('button').addEventListener('click', () => {
        e.present = !e.present;
        soundFX.click?.();
        renderPd();
        renderVectors();
      });
      row.querySelector('select').addEventListener('change', (ev) => {
        e.ptFrame = Number(ev.target.value);
        soundFX.click?.();
        renderVectors();
      });
      pdMount.appendChild(row);
    }
  }

  function renderPt() {
    ptMount.innerHTML = '';
    const tbl = ptFrames[activePtFrame];
    for (let i = 0; i < 8; i++) {
      const e = tbl[i];
      const wxBad = e.present && e.writable && e.exec;
      const row = document.createElement('div');
      row.className = 'ak-mmu-row';
      row.innerHTML = `
        <span class="ice">PT${activePtFrame}[${i}]</span>
        <div style="display:flex;gap:5px;align-items:center">
          <button type="button" data-f="present" class="ak-mini-btn ${e.present ? 'is-on' : ''}">P:${e.present ? 1 : 0}</button>
          <button type="button" data-f="writable" class="ak-mini-btn ${wxBad ? 'is-warn' : e.writable ? 'is-on' : ''}">W:${e.writable ? 1 : 0}</button>
          <button type="button" data-f="exec" class="ak-mini-btn ${wxBad ? 'is-warn' : e.exec ? 'is-on' : ''}">X:${e.exec ? 1 : 0}</button>
          <select class="ak-mini-select">
            ${[0, 1, 2, 3, 4, 5, 6, 7].map((pfn) => `<option value="${pfn}" ${e.pfn === pfn ? 'selected' : ''}>PFN ${pfn}</option>`).join('')}
          </select>
        </div>
      `;
      row.querySelectorAll('button').forEach((b) => {
        b.addEventListener('click', () => {
          const field = b.dataset.f;
          e[field] = !e[field];
          soundFX.click?.();
          renderPt();
          renderVectors();
        });
      });
      row.querySelector('select').addEventListener('change', (ev) => {
        e.pfn = Number(ev.target.value);
        soundFX.click?.();
        renderVectors();
      });
      ptMount.appendChild(row);
    }
  }

  document.querySelectorAll('#pt-frame-grp .ak-seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      activePtFrame = Number(btn.dataset.frame || 0);
      document.querySelectorAll('#pt-frame-grp .ak-seg-btn').forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      soundFX.click?.();
      renderPt();
    });
  });

  document.getElementById('btn-reset-mmu').addEventListener('click', () => {
    pd = Array.from({ length: 8 }, () => ({ present: false, ptFrame: 0 }));
    ptFrames = Array.from({ length: 4 }, () =>
      Array.from({ length: 8 }, () => ({ present: false, writable: false, exec: false, pfn: 0 }))
    );
    soundFX.click?.();
    renderPd();
    renderPt();
    renderVectors();
  });

  renderPd();
  renderPt();
  renderVectors();

  document.getElementById('mmu-verify-btn').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const fb = document.getElementById('node-feedback');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/astrolabe-kernel?node=mmu', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { pd, ptFrames },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'RTTY Tuner');
      ctx.setNote('MMU W^X STATUS', '6/6 VECTORS LOCKED');
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Launch BFSK RTTY Demodulator →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
