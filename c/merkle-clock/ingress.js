import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
  escapeHtml,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'merkle-clock',
  node: 'ingress',
  entryLabel: 'Silent Transducer',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Silent Transducer', 360);

  const seqInput = document.getElementById('probe-seq');
  const probeLog = document.getElementById('probe-log');
  let firstLog = true;

  document.querySelectorAll('.pulse-add').forEach((btn) => {
    btn.addEventListener('click', () => {
      seqInput.value = `${seqInput.value}${btn.dataset.sym}`.slice(0, 12);
      soundFX.key();
    });
  });

  document.getElementById('probe-clear').addEventListener('click', () => {
    seqInput.value = '';
  });

  document.getElementById('probe-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const seq = seqInput.value.trim();
    if (!seq) return;
    try {
      const r = await ctx.missionFetch('/api/challenges/merkle-clock?node=ingress&action=probe', {
        method: 'POST',
        body: { sequence: seq },
      });
      if (!r.accepted) {
        showToast({ title: 'TRANSDUCER', message: r.error, severity: 'warning' });
        return;
      }
      document.getElementById('res-val').textContent = `${r.resonance}%`;
      document.getElementById('res-bar').style.width = `${r.resonance}%`;
      document.getElementById('res-status').textContent = `${r.status} · 0x${r.stateHash}`;

      if (firstLog) {
        probeLog.innerHTML = '';
        firstLog = false;
      }
      const row = document.createElement('div');
      row.className = 'probe-row';
      row.innerHTML = `
        <span>IN: <strong class="ice">${escapeHtml(seq)}</strong></span>
        <span style="color:${r.resonance === 100 ? 'var(--mint)' : r.resonance >= 16 ? 'var(--ice-bright)' : 'var(--crimson)'}">
          RES ${r.resonance}% · ${escapeHtml(r.status)}${r.stage1Key ? ` · KEY=${escapeHtml(r.stage1Key)}` : ''}
        </span>
      `;
      probeLog.prepend(row);

      if (r.stage1Key) {
        soundFX.flagCorrect();
        document.getElementById('ingress-answer').value = seq;
      } else {
        soundFX.click();
      }
    } catch (err) {
      showToast({ title: 'PROBE ERROR', message: err.message, severity: 'error' });
    }
  });

  document.getElementById('ingress-verify-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const answer = document.getElementById('ingress-answer').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('ingress-verify-btn');
    if (!answer) return;
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/merkle-clock?node=ingress', {
        method: 'POST',
        body: { answer },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Optical Lattice');
      if (res.stage1Key) ctx.setNote('TRANSDUCER KEY (s1)', res.stage1Key);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Optical Lattice →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
