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
  node: 'prng',
  entryLabel: 'Edge Pipeline',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'CSP Nonce State Recovery', 360);
  const spec = ctx.data.lcgSpec || {};
  document.getElementById('lcg-a').textContent = spec.multiplier || '25214903917';
  document.getElementById('lcg-cs').textContent = `C=${spec.increment || '11'} / >>${spec.outputShiftBits || 20}`;

  const captured = [];
  const tbody = document.getElementById('csp-tbody');
  const copyBtn = document.getElementById('btn-copy-csp');

  function renderTable() {
    if (!captured.length) return;
    copyBtn.disabled = false;
    tbody.innerHTML = captured
      .map(
        (s) => `
          <tr>
            <td class="ice">seq ${escapeHtml(String(s.seq))}</td>
            <td class="mint">0x${escapeHtml(s.nonceHex)}</td>
            <td>${escapeHtml(s.header)}</td>
          </tr>
        `
      )
      .join('');
  }

  document.getElementById('btn-fetch-all').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    captured.length = 0;
    try {
      for (let seq = 0; seq < 4; seq++) {
        btn.textContent = `Capturing CSP Header ${seq + 1}/4...`;
        const res = await ctx.missionFetch('/api/challenges/prism-gateway?node=prng&action=sample', {
          method: 'POST',
          passToken: ctx.passToken,
          body: { seq },
        });
        captured.push(res);
        renderTable();
      }
      soundFX.flagCorrect();
    } catch (err) {
      soundFX.flagWrong();
      showToast({ title: 'CAPTURE ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
      btn.textContent = 'Capture Live CSP Headers (seq 0..3)';
    }
  });

  copyBtn.addEventListener('click', () => {
    navigator.clipboard?.writeText(JSON.stringify({ lcgSpec: spec, samples: captured }, null, 2));
    showToast({ title: 'COPIED', message: 'Copied LCG spec and 4 CSP nonce samples.', severity: 'info' });
  });

  document.getElementById('prng-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const predictedNonces = document.getElementById('prng-pred').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('prng-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/prism-gateway?node=prng', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { predictedNonces },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Edge Signature');
      if (res.predictedNonces) ctx.setNote('PREDICTED NONCES', res.predictedNonces);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Canonical Edge Signature →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
